import { gradeEntryClosed, type GradeEntryState } from "@/lib/grade-entry-state";
import { withGradeEntryState } from "@/lib/server/grade-entry-controls";
import { teacherHasGradeAssignment } from "@/lib/server/teacher-grade-assignments";
import { DIRECT_AVERAGES_PREFIX } from "@/lib/grades/direct-subject-averages";
// src/app/api/teacher/grades/adjustments/bulk/route.ts
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase-server";
import { getSupabaseServiceClient } from "@/lib/supabaseAdmin";
import { computeAcademicYear } from "@/lib/academicYear";
import { getApplicableGradePeriodById } from "@/lib/education-grading-periods";
import type { SupabaseClient } from "@supabase/supabase-js";
import { classDeviceMayAccessClass } from "@/lib/class-device-identity";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LOG_PREFIX = "[teacher/grades/adjustments]";

function bad(error: string, status = 400, extra?: Record<string, unknown>) {
  return NextResponse.json({ ok: false, error, ...(extra ?? {}) }, { status });
}

function toNullishSubjectId(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  if (s === "" || s.toLowerCase() === "null") return null;
  return s;
}

function toNullishId(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  if (s === "" || s.toLowerCase() === "null") return null;
  return s;
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

function serverTodayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

type Item = {
  student_id: string;
  bonus?: number | string | null;
};

type AccessMode = "admin" | "teacher" | "class_device";

type GradePeriodRow = {
  id: string;
  institution_id: string;
  academic_year: string;
  start_date: string | null;
  end_date: string | null;
  entry_state?: GradeEntryState;
  is_active: boolean | null;
  order_index: number | null;
};

function isClosedByEndDate(period: GradePeriodRow | null): boolean {
  return gradeEntryClosed(period, serverTodayIsoDate());
}

/**
 * Même logique que dans /api/teacher/grades/evaluations :
 * vérifie comment l'utilisateur accède à la classe.
 */
async function getAccessModeForClass(
  svc: SupabaseClient,
  userId: string,
  classId: string
): Promise<AccessMode | null> {
  const { data: profile, error: pErr } = await svc
    .from("profiles")
    .select("id,institution_id,phone")
    .eq("id", userId)
    .maybeSingle();

  if (pErr || !profile?.institution_id) {
    console.error(LOG_PREFIX, "profile error in getAccessModeForClass", pErr);
    return null;
  }

  const { data: cls, error: cErr } = await svc
    .from("classes")
    .select("id,institution_id,class_phone_e164,device_phone_e164")
    .eq("id", classId)
    .maybeSingle();

  if (cErr || !cls) {
    console.error(LOG_PREFIX, "class error in getAccessModeForClass", cErr);
    return null;
  }

  if (cls.institution_id !== profile.institution_id) {
    return null;
  }

  const { data: roles, error: rErr } = await svc
    .from("user_roles")
    .select("role")
    .eq("profile_id", profile.id)
    .eq("institution_id", profile.institution_id);

  if (rErr) {
    console.error(LOG_PREFIX, "roles error in getAccessModeForClass", rErr);
  }

  const roleSet = new Set<string>(
    (roles ?? []).map((r: any) => r.role as string)
  );

  if (roleSet.has("super_admin") || roleSet.has("admin")) {
    return "admin";
  }

  if (roleSet.has("teacher")) return "teacher";

  if (roleSet.has("class_device")) {
    if (await classDeviceMayAccessClass({
      service: svc,
      userId: profile.id,
      userPhone: profile.phone,
      classId,
    })) {
      return "class_device";
    }
  }

  return null;
}

async function getInstitutionIdForClass(
  svc: SupabaseClient,
  classId: string
): Promise<string | null> {
  const { data, error } = await svc
    .from("classes")
    .select("institution_id")
    .eq("id", classId)
    .maybeSingle();

  if (error) {
    console.error(LOG_PREFIX, "getInstitutionIdForClass error", error);
    return null;
  }

  return (data?.institution_id as string | null) ?? null;
}

async function getGradePeriodById(
  svc: SupabaseClient,
  institutionId: string,
  gradingPeriodId: string
): Promise<GradePeriodRow | null> {
  const { data, error } = await svc
    .from("grade_periods")
    .select(
      "id,institution_id,academic_year,start_date,end_date,is_active,order_index"
    )
    .eq("id", gradingPeriodId)
    .eq("institution_id", institutionId)
    .maybeSingle();

  if (error) {
    console.error(LOG_PREFIX, "getGradePeriodById error", {
      institutionId,
      gradingPeriodId,
      error,
    });
    return null;
  }

  return withGradeEntryState(svc, (data as unknown as GradePeriodRow | null) ?? null);
}

/**
 * grade_adjustments.subject_id référence subjects.id.
 * Les affectations de cours peuvent porter un institution_subjects.id :
 * le convertir en identifiant canonique avant tout INSERT/UPDATE.
 */
async function resolveCanonicalSubjectId(
  svc: SupabaseClient,
  institutionId: string,
  rawSubjectId: string | null,
): Promise<string | null> {
  if (!rawSubjectId) return null;
  // Ne jamais transmettre un identifiant invalide à une comparaison uuid.
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawSubjectId)) {
    return null;
  }

  const { data: subject, error: subjectError } = await svc
    .from("subjects")
    .select("id")
    .eq("id", rawSubjectId)
    .maybeSingle();
  if (subjectError) throw subjectError;
  if (subject?.id) return String(subject.id);

  const { data: institutionSubject, error: institutionSubjectError } = await svc
    .from("institution_subjects")
    .select("subject_id")
    .eq("id", rawSubjectId)
    .eq("institution_id", institutionId)
    .maybeSingle();
  if (institutionSubjectError) throw institutionSubjectError;
  return institutionSubject?.subject_id
    ? String(institutionSubject.subject_id)
    : null;
}

function applyNullishEq<T extends { eq: Function; is: Function }>(
  query: T,
  column: string,
  value: string | null
): T {
  return value === null
    ? (query.is(column, null) as T)
    : (query.eq(column, value) as T);
}

/* ==========================================
   POST : upsert manuel des bonus par élève

   Règle métier retenue :
   - la publication verrouille les notes brutes ;
   - la publication ne verrouille pas les bonus pédagogiques ;
   - l’enseignant / compte-classe peut modifier les bonus tant que la période n’est pas close ;
   - l’admin reste autorisé selon ses droits.
========================================== */

export async function POST(req: NextRequest) {
  try {
    const supabase = await getSupabaseServerClient();

    const { data: auth } = await supabase.auth.getUser();
    if (!auth?.user) return bad("UNAUTHENTICATED", 401);

    const body = (await req.json().catch(() => ({}))) as {
      class_id?: string;
      subject_id?: string | null;
      academic_year?: string;
      grading_period_id?: string | null;
      gradingPeriodId?: string | null;
      items?: Item[];
    };

    const class_id = String(body.class_id || "").trim();
    const subject_id_raw = toNullishSubjectId(body.subject_id);

    const requested_period_id =
      toNullishId(body.gradingPeriodId) ?? toNullishId(body.grading_period_id);

    let academic_year =
      String(body.academic_year || "").trim() || computeAcademicYear(new Date());

    const items = Array.isArray(body.items) ? body.items : [];

    if (!class_id) return bad("class_id requis");
    if (!items.length) return bad("items vide");

    const svc = getSupabaseServiceClient();

    const mode = await getAccessModeForClass(svc, auth.user.id, class_id);

    if (!mode) {
      return bad("FORBIDDEN", 403, { class_id });
    }

    const institutionId = await getInstitutionIdForClass(svc, class_id);

    if (!institutionId) {
      return bad("CLASS_OR_INSTITUTION_NOT_FOUND", 400, { class_id });
    }

    const subject_id = await resolveCanonicalSubjectId(
      svc,
      institutionId,
      subject_id_raw,
    );
    if (subject_id_raw && !subject_id) {
      return bad("SUBJECT_NOT_FOUND", 400, { class_id });
    }

    let grading_period_id: string | null = null;
    let period: GradePeriodRow | null = null;

    if (requested_period_id) {
      const rawPeriod = await getGradePeriodById(
        svc,
        institutionId,
        requested_period_id,
      );
      period = rawPeriod
        ? ((await getApplicableGradePeriodById(
            svc as any,
            institutionId,
            rawPeriod.academic_year,
            class_id,
            requested_period_id,
          )) as GradePeriodRow | null)
        : null;

      if (!period) {
        return bad("INVALID_GRADING_PERIOD", 400, {
          grading_period_id: requested_period_id,
        });
      }

      if (period.is_active === false) {
        return bad("GRADING_PERIOD_INACTIVE", 400, {
          grading_period_id: requested_period_id,
        });
      }

      period = { ...period, entry_state: rawPeriod?.entry_state };
      academic_year = period.academic_year;
      grading_period_id = period.id;
    }

    // ✅ Seul vrai verrou métier ici :
    // les enseignants / comptes-classe ne peuvent plus modifier les bonus
    // si la période configurée est déjà close.
    if (mode === "teacher") {
      const { data: classroom, error } = await svc.from("classes").select("academic_year")
        .eq("id", class_id).eq("institution_id", institutionId).maybeSingle();
      if (error || classroom?.academic_year !== academic_year ||
          !await teacherHasGradeAssignment(svc, institutionId, auth.user.id, class_id, subject_id)) {
        return bad("FORBIDDEN", 403);
      }
    }

    if (
      (mode === "teacher" || mode === "class_device") &&
      period &&
      isClosedByEndDate(period)
    ) {
      return bad("GRADING_PERIOD_CLOSED", 423, {
        class_id,
        grading_period_id: period.id,
        period_end_date: period.end_date,
        today: serverTodayIsoDate(),
      });
    }

    let upserted = 0;

    for (const it of items) {
      const student_id = String(it?.student_id || "").trim();

      if (!student_id) continue;

      const rawBonus = it?.bonus;

      const n =
        rawBonus === "" || rawBonus === null || rawBonus === undefined
          ? 0
          : Number(rawBonus);

      if (!Number.isFinite(n)) {
        return bad("bonus invalide", 422, { student_id, bonus: rawBonus });
      }

      const bonus = round2(n);

      // 1) Chercher une ligne existante exactement sur
      //    class_id + subject_id + student_id + academic_year + grading_period_id
      let lookup = svc
        .from("grade_adjustments")
        .select("id")
        .eq("class_id", class_id)
        .eq("student_id", student_id)
        .eq("academic_year", academic_year)
        .limit(1);

      lookup = applyNullishEq(lookup, "subject_id", subject_id);
      lookup = applyNullishEq(lookup, "grading_period_id", grading_period_id);

      const { data: existingRows, error: lookupErr } = await lookup;

      if (lookupErr) {
        console.error(LOG_PREFIX, "lookup error", lookupErr, {
          student_id,
          class_id,
          subject_id,
          academic_year,
          grading_period_id,
        });

        return bad(lookupErr.message || "LOOKUP_FAILED", 400, { student_id });
      }

      let existingId =
        Array.isArray(existingRows) && existingRows.length > 0
          ? ((existingRows[0] as any).id as string)
          : null;

      // A source-only average row must not prevent the first pedagogical
      // bonus from being saved under the existing annual unique constraint.
      if (!existingId) {
        let sourceLookup = svc.from("grade_adjustments").select("id")
          .eq("class_id", class_id).eq("student_id", student_id).eq("academic_year", academic_year)
          .eq("bonus", 0).is("grading_period_id", null).like("reason", `${DIRECT_AVERAGES_PREFIX}%`).limit(1);
        sourceLookup = applyNullishEq(sourceLookup, "subject_id", subject_id);
        const source = await sourceLookup;
        if (source.error) return bad(source.error.message || "LOOKUP_FAILED", 400);
        existingId = source.data?.[0]?.id ?? null;
      }

      if (existingId) {
        // 2) Update ciblé si trouvé
        const { error: updErr } = await svc
          .from("grade_adjustments")
          .update({
            bonus,
            subject_id,
            grading_period_id,
            academic_year,
          })
          .eq("id", existingId);

        if (updErr) {
          console.error(LOG_PREFIX, "update error", updErr, {
            existingId,
            student_id,
            class_id,
            subject_id,
            academic_year,
            grading_period_id,
          });

          return bad(updErr.message || "UPDATE_FAILED", 400, { student_id });
        }
      } else {
        // 3) Insert si absent
        const { error: insErr } = await svc
          .from("grade_adjustments")
          .insert({
            class_id,
            subject_id,
            student_id,
            academic_year,
            grading_period_id,
            bonus,
          });

        if (insErr) {
          console.error(LOG_PREFIX, "insert error", insErr, {
            student_id,
            class_id,
            subject_id,
            academic_year,
            grading_period_id,
          });

          return bad(insErr.message || "INSERT_FAILED", 400, { student_id });
        }
      }

      upserted += 1;
    }

    return NextResponse.json({
      ok: true,
      upserted,
      academic_year,
      grading_period_id,
      publication_workflow_locked: false,
      locked_by_publication_workflow: false,
    });
  } catch (e: any) {
    console.error(LOG_PREFIX, "unexpected error", e);
    return bad(e?.message || "INTERNAL_ERROR", 500);
  }
}
