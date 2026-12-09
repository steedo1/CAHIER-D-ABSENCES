import { gradeEntryClosed, type GradeEntryState } from "@/lib/grade-entry-state";
import { withGradeEntryState } from "@/lib/server/grade-entry-controls";
import { gradeClassAccess } from "@/lib/server/teacher-grade-assignments";
import { withPrimaryDisplayScale } from "@/lib/grades/primary-storage-scale";
import { parsePrimaryEventTitle } from "@/lib/grades/primary-evaluation-events";
import { specializedGradeStudentsAllowed } from "@/lib/server/school-linked-class-roster";
import { classDeviceMayAccessClass } from "@/lib/class-device-identity";
import { parseSchoolCyclesSettings, resolveSchoolCycleForClass } from "@/lib/school-cycles";
import { publishEvaluationOfficially, stagePublishedEvaluationCorrection } from "@/lib/grades/publication";
// src/app/api/grades/scores/bulk/route.ts
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase-server";
import { getSupabaseServiceClient } from "@/lib/supabaseAdmin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Item = {
  student_id: string;
  score: number | null; // null ⇒ suppression si delete_if_null = true
  comment?: string | null;
};

type Violation = { student_id: string; reason: string };

type UpsertRow = {
  evaluation_id: string;
  student_id: string;
  score: number | null;
  comment: string | null;
  updated_by: string;
};

type PublicationStatus =
  | "draft"
  | "submitted"
  | "changes_requested"
  | "published"
  | string
  | null;

type GradePeriodRow = {
  id: string;
  end_date: string | null;
  entry_state?: GradeEntryState;
  is_active: boolean | null;
};

type EvaluationRow = {
  title: string | null;
  id: string;
  scale: number | null;
  class_id: string;
  subject_id: string | null;
  teacher_id: string | null;
  grading_period_id: string | null;
  is_published: boolean | null;
  published_at: string | null;
  publication_status: string | null;
  submitted_at: string | null;
  submitted_by: string | null;
  reviewed_at: string | null;
  reviewed_by: string | null;
  review_comment: string | null;
  publication_version: number | null;
};

function bad(error: string, status = 400, extra?: Record<string, unknown>) {
  return NextResponse.json({ ok: false, error, ...(extra ?? {}) }, { status });
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

function serverTodayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

function isClosedByEndDate(period: GradePeriodRow | null): boolean {
  return gradeEntryClosed(period, serverTodayIsoDate());
}

function normalizePublicationStatus(value: unknown): PublicationStatus {
  const v = String(value ?? "").trim();

  if (!v) return "draft";

  if (
    v === "draft" ||
    v === "submitted" ||
    v === "changes_requested" ||
    v === "published"
  ) {
    return v;
  }

  return v;
}

function isMissingTableError(error: any, tableName: string) {
  const msg = String(error?.message || "");
  const code = String(error?.code || "");

  return (
    code === "42P01" ||
    msg.includes(`relation "${tableName}" does not exist`) ||
    msg.includes("does not exist")
  );
}

function isPrivilegedRole(role: string) {
  return role === "super_admin" || role === "admin" || role === "educator";
}

/* -------- Contexte user + profil + service client -------- */
async function getContext() {
  const supa = await getSupabaseServerClient();
  const {
    data: { user },
  } = await supa.auth.getUser();

  if (!user) {
    console.warn("[grades/scores/bulk] no user in context");
    return { supa, user: null as any, profile: null as any, srv: null as any };
  }

  const { data: profile, error } = await supa
    .from("profiles")
    .select("id,institution_id")
    .eq("id", user.id)
    .maybeSingle();

  if (error || !profile?.institution_id) {
    console.error("[grades/scores/bulk] profile error", error);
    return { supa, user, profile: null as any, srv: null as any };
  }

  const srv = getSupabaseServiceClient();

  return { supa, user, profile, srv };
}

/**
 * Vérifie que la classe appartient bien à l'établissement de l'utilisateur.
 * Même logique que sur /api/grades/evaluations.
 */
async function ensureClassAccess(
  srv: ReturnType<typeof getSupabaseServiceClient>,
  classId: string,
  institutionId: string
): Promise<boolean> {
  if (!classId || !institutionId) return false;

  const { data: cls, error } = await srv
    .from("classes")
    .select("id,institution_id")
    .eq("id", classId)
    .maybeSingle();

  if (error) {
    console.error("[grades/scores/bulk] class check error", error);
    return false;
  }

  return !!cls && cls.institution_id === institutionId;
}

async function isPrivilegedUser(
  srv: ReturnType<typeof getSupabaseServiceClient>,
  profileId: string,
  institutionId: string
): Promise<boolean> {
  const { data, error } = await srv
    .from("user_roles")
    .select("role")
    .eq("profile_id", profileId)
    .eq("institution_id", institutionId);

  if (error) {
    console.error("[grades/scores/bulk] user_roles error", {
      profile_id: profileId,
      institution_id: institutionId,
      error,
    });

    return false;
  }

  const roles = Array.isArray(data)
    ? data.map((r: any) => String(r.role || ""))
    : [];

  return roles.some(isPrivilegedRole);
}

/**
 * Verrou métier publication.
 *
 * Règle :
 * - draft : saisie autorisée
 * - changes_requested : correction autorisée
 * - submitted : bloqué, car l’admin doit d’abord traiter la demande
 * - published : bloqué, car la note officielle existe déjà
 */
function assertEvaluationEditable(ge: EvaluationRow) {
  const publicationStatus = normalizePublicationStatus(ge?.publication_status);
  const isPublished = ge?.is_published === true;

  if (isPublished || publicationStatus === "published") {
    return {
      ok: false as const,
      error: "EVALUATION_ALREADY_PUBLISHED",
      status: 423,
      extra: {
        editable: false,
        is_published: !!ge?.is_published,
        publication_status: publicationStatus,
        published_at: ge?.published_at ?? null,
        publication_version: ge?.publication_version ?? null,
        message:
          "Cette évaluation est déjà publiée officiellement. Utiliser le workflow de correction/republication.",
      },
    };
  }

  if (publicationStatus === "submitted") {
    return {
      ok: false as const,
      error: "EVALUATION_SUBMITTED_FOR_PUBLICATION",
      status: 423,
      extra: {
        editable: false,
        is_published: !!ge?.is_published,
        publication_status: publicationStatus,
        submitted_at: ge?.submitted_at ?? null,
        submitted_by: ge?.submitted_by ?? null,
        message:
          "Cette évaluation est soumise à publication. L’administration doit valider ou demander une correction avant toute modification.",
      },
    };
  }

  return {
    ok: true as const,
    publication_status: publicationStatus,
  };
}

/* ==========================================
   POST : upsert des notes pour une évaluation
   compte-classe / admin, aligné sur la route prof

   Règle :
   - notes publiées/soumises : bloquées ;
   - évaluation verrouillée par PIN : bloquée ;
   - période clôturée : bloquée pour les non privilégiés ;
   - admin / super_admin / educator : autorisés selon rôle.
========================================== */
export async function POST(req: NextRequest) {
  try {
    const { supa, user, profile, srv } = await getContext();

    if (!user || !profile || !srv) {
      return bad("UNAUTHENTICATED", 401);
    }

    const body = (await req.json().catch(() => ({}))) as {
      evaluation_id?: string;
      items?: Item[];
      delete_if_null?: boolean;
      strict?: boolean;
    };

    const evaluation_id = String(body.evaluation_id || "").trim();
    const items: Item[] = Array.isArray(body.items) ? body.items : [];
    const delete_if_null = body.delete_if_null ?? true;
    const strict = body.strict ?? true;

    console.log("[grades/scores/bulk] POST body", {
      evaluation_id,
      items_count: items.length,
      delete_if_null,
      strict,
      profile_id: profile?.id,
      institution_id: profile?.institution_id,
    });

    if (!evaluation_id) return bad("evaluation_id requis");

    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json({
        ok: true,
        evaluation_id,
        upserted: 0,
        deleted: 0,
        warnings: [],
      });
    }

    // Lire l'évaluation pour récupérer scale + class_id + état publication + période.
    const { data: geRaw, error: geErr } = await srv
      .from("grade_evaluations")
      .select(
        [
          "id",
          "title",
          "scale",
          "class_id",
          "subject_id",
          "teacher_id",
          "grading_period_id",
          "is_published",
          "published_at",
          "publication_status",
          "submitted_at",
          "submitted_by",
          "reviewed_at",
          "reviewed_by",
          "review_comment",
          "publication_version",
        ].join(",")
      )
      .eq("id", evaluation_id)
      .maybeSingle();

    if (geErr || !geRaw) {
      console.error("[grades/scores/bulk] grade_evaluations error", geErr, {
        evaluation_id,
      });

      return bad(geErr?.message || "EVALUATION_NOT_FOUND_OR_FORBIDDEN", 404);
    }

    const ge = withPrimaryDisplayScale(geRaw as unknown as EvaluationRow);

    // Vérifier que la classe de cette évaluation appartient bien à l'établissement.
    const allowed = await ensureClassAccess(
      srv,
      ge.class_id,
      profile.institution_id
    );

    if (!allowed) {
      console.warn("[grades/scores/bulk] forbidden for class", {
        evaluation_id,
        class_id: ge.class_id,
        institution_id: profile.institution_id,
      });

      return bad("FORBIDDEN", 403);
    }

    if (!await gradeClassAccess(supa, srv, user.id, profile.institution_id, ge.class_id, ge.subject_id, { evaluationOwner: ge.teacher_id })) {
      return bad("FORBIDDEN", 403);
    }

    // Tous les comptes classe du primaire rendent les notes officielles à la
    // sauvegarde, avec contrôle de l'établissement, de la classe et de la matière.
    const { data: roleRows, error: roleError } = await srv.from("user_roles")
      .select("role").eq("profile_id", profile.id).eq("institution_id", profile.institution_id);
    if (roleError) return bad("CLASS_ROLE_LOOKUP_FAILED", 503);
    const ownRoles = new Set((roleRows || []).map((r: any) => String(r.role || "")));
    const classDeviceOnly = ownRoles.has("class_device") && !ownRoles.has("teacher") &&
      !ownRoles.has("admin") && !ownRoles.has("super_admin") && !ownRoles.has("educator");
    let autoPublishPrimary = false;
    if (classDeviceOnly) {
      const { data: inst, error: instErr } = await srv.from("institutions")
        .select("settings_json").eq("id", profile.institution_id).maybeSingle();
      const { data: cls, error: clsErr } = await srv.from("classes")
        .select("id,level").eq("id", ge.class_id).eq("institution_id", profile.institution_id).maybeSingle();
      if (instErr || clsErr || !inst || !cls) return bad("SCHOOL_SCOPE_UNAVAILABLE", 503);
      const school = parseSchoolCyclesSettings(inst.settings_json);
      autoPublishPrimary = school.enabled &&
        resolveSchoolCycleForClass(cls, school) === "primary";
      if (autoPublishPrimary) {
        if (!await classDeviceMayAccessClass({ service: srv, userId: profile.id,
          classId: ge.class_id })) return bad("CLASS_DEVICE_CLASS_FORBIDDEN", 403);
        if (!ge.subject_id) return bad("CLASS_DEVICE_SUBJECT_REQUIRED", 403);
        const { data: aliases, error: aliasErr } = await srv.from("institution_subjects")
          .select("id").eq("institution_id", profile.institution_id)
          .eq("subject_id", ge.subject_id);
        if (aliasErr) return bad("CLASS_DEVICE_SUBJECT_LOOKUP_FAILED", 503);
        const subjectIds = [ge.subject_id, ...(aliases || []).map((row: { id: string }) => row.id)];
        const { data: assigned, error: assignErr } = await srv.from("class_teachers")
          .select("id").eq("institution_id", profile.institution_id)
          .eq("class_id", ge.class_id).in("subject_id", subjectIds)
          .is("end_date", null).limit(1);
        if (assignErr || !assigned?.length) return bad("CLASS_DEVICE_SUBJECT_FORBIDDEN", 403);
      }
    }

    // ✅ Verrou période avant toute écriture.
    // On bloque seulement les non privilégiés.
    const privileged = await isPrivilegedUser(
      srv,
      profile.id,
      profile.institution_id
    );

    if (!privileged && ge.grading_period_id) {
      const { data: periodRow, error: periodErr } = await srv
        .from("grade_periods")
        .select("id, end_date, is_active")
        .eq("id", ge.grading_period_id)
        .maybeSingle();

      if (periodErr) {
        console.error("[grades/scores/bulk] period fetch error", {
          evaluation_id,
          grading_period_id: ge.grading_period_id,
          error: periodErr,
        });

        return bad(periodErr.message || "GRADE_PERIOD_FETCH_FAILED", 500);
      }

      const period = await withGradeEntryState(srv, (periodRow ?? null) as unknown as GradePeriodRow | null);

      if (isClosedByEndDate(period)) {
        return bad("GRADING_PERIOD_CLOSED", 423, {
          evaluation_id,
          grading_period_id: ge.grading_period_id,
          period_end_date: period?.end_date ?? null,
          today: serverTodayIsoDate(),
        });
      }
    }

    // ✅ Verrou métier publication AVANT toute écriture.
    const editable = assertEvaluationEditable(ge);

    const isPublished = ge.is_published === true || ge.publication_status === "published";
    // Ne pas étendre le droit de correction du secondaire au primaire classique.
    let classicPrimaryPublished = false;
    if (isPublished && !autoPublishPrimary) {
      const { data: targetClass, error: levelErr } = await srv.from("classes")
        .select("level").eq("id", ge.class_id)
        .eq("institution_id", profile.institution_id).maybeSingle();
      if (levelErr || !targetClass) return bad("GRADE_CLASS_SCOPE_UNAVAILABLE", 503);
      classicPrimaryPublished = /^(CP[12]|CE[12]|CM[12])(?:\b|$)/i
        .test(String(targetClass.level || "").trim());
    }
    const mayRepublish = isPublished &&
      ge.publication_status !== "submitted" && !classicPrimaryPublished;
    if (!editable.ok && !autoPublishPrimary && !mayRepublish) {
      console.warn("[grades/scores/bulk] evaluation not editable", {
        evaluation_id,
        error: editable.error,
        publication_status: ge.publication_status,
        is_published: ge.is_published,
      });

      return bad(editable.error, editable.status, editable.extra);
    }

    // Les corrections déjà publiées exigent l'identité de la classe sur compte-classe.
    if (isPublished && classDeviceOnly &&
        !await classDeviceMayAccessClass({ service: srv, userId: profile.id, classId: ge.class_id })) {
      return bad("CLASS_DEVICE_CLASS_FORBIDDEN", 403);
    }

    // ✅ Bloquer l'écriture si l'évaluation est verrouillée par PIN.
    try {
      const { data: lockRow, error: lockErr } = await srv
        .from("grade_evaluation_locks")
        .select("is_locked, locked_at, teacher_id")
        .eq("evaluation_id", evaluation_id)
        .maybeSingle();

      // Si la table n'existe pas encore, on ne casse rien.
      if (lockErr) {
        if (!isMissingTableError(lockErr, "grade_evaluation_locks")) {
          console.error("[grades/scores/bulk] lock check error", lockErr);
          return bad("LOCK_CHECK_FAILED", 500);
        }
      }

      if (lockRow?.is_locked) {
        return bad("EVALUATION_LOCKED", 423, {
          locked: true,
          locked_at: lockRow.locked_at,
          teacher_id: lockRow.teacher_id,
        });
      }
    } catch (e) {
      console.error("[grades/scores/bulk] lock check unexpected", e);
      return bad("LOCK_CHECK_FAILED", 500);
    }

    if (!await specializedGradeStudentsAllowed(srv, profile.id, ge.class_id,
      items.map(item => String(item?.student_id || "").trim()).filter(Boolean), undefined, parsePrimaryEventTitle(ge.title)?.track)) {
      return bad("STUDENT_OUTSIDE_AUTHORIZED_CLASS", 403);
    }

    const scale = Number(ge.scale || 20);
    const violations: Violation[] = [];

    // Valider & préparer.
    let upserts: UpsertRow[] = [];
    let toDelete: string[] = [];

    for (const it of items) {
      const student_id = String(it?.student_id || "").trim();
      const hasScore = it?.score !== null && it?.score !== undefined;

      const comment =
        it?.comment === null || it?.comment === undefined
          ? null
          : String(it.comment);

      if (!student_id) {
        violations.push({ student_id: "", reason: "student_id manquant" });
        continue;
      }

      if (!hasScore) {
        if (delete_if_null) toDelete.push(student_id);
        continue;
      }

      const n = Number(it.score);

      if (!Number.isFinite(n) || n < 0 || n > scale) {
        violations.push({ student_id, reason: `score invalide (0..${scale})` });
        continue;
      }

      upserts.push({
        evaluation_id,
        student_id,
        score: round2(n),
        comment,
        updated_by: user.id,
      });
    }

    if (strict && violations.length > 0) {
      console.warn("[grades/scores/bulk] validation failed", {
        evaluation_id,
        violations,
      });

      return bad("VALIDATION_FAILED", 422, { violations });
    }

    // Comparaison serveur anti-doublon avant toute écriture.
    const touchedIds = [...new Set([...upserts.map((row) => row.student_id), ...toDelete])];
    if (touchedIds.length > 0) {
      const { data: existing, error: existingError } = await srv.from("student_grades")
        .select("student_id,score,comment").eq("evaluation_id", evaluation_id)
        .in("student_id", touchedIds);
      if (existingError) return bad("GRADE_COMPARISON_FAILED", 503);
      const before = new Map((existing || []).map((row: any) => [String(row.student_id), row]));
      upserts = upserts.filter((row) => {
        const old: any = before.get(row.student_id);
        return !old || Number(old.score) !== Number(row.score) ||
          String(old.comment ?? "") !== String(row.comment ?? "");
      });
      toDelete = toDelete.filter((studentId) => before.has(studentId));
    }

    let upserted = 0;
    let deleted = 0;
    const warnings: string[] = [];

    // 🔁 Upsert dans student_grades.
    if (upserts.length > 0) {
      const { data: upData, error: upErr } = await srv
        .from("student_grades")
        .upsert(upserts, { onConflict: "evaluation_id,student_id" })
        .select("evaluation_id, student_id");

      if (upErr) {
        console.error("[grades/scores/bulk] upsert error", upErr);
        return bad(upErr.message || "UPSERT_FAILED", 400);
      }

      upserted = upData?.length ?? 0;
    }

    // 🗑 Suppression des scores null si demandé.
    if (toDelete.length > 0) {
      const { count, error: delErr } = await srv
        .from("student_grades")
        .delete({ count: "exact" })
        .eq("evaluation_id", evaluation_id)
        .in("student_id", toDelete);

      if (delErr) {
        console.error("[grades/scores/bulk] delete error", delErr);
        return bad(delErr.message || "DELETE_FAILED", 400);
      }

      deleted = count ?? 0;
    }

    // Confirm the exact saved scores once per user-initiated save, not by polling.
    // Never tell the teacher that a correction succeeded if the database kept
    // the old score (e.g. 10 instead of 4). A failed verification is not a
    // reason to overwrite an official published snapshot.
    const modifiedIds = [...new Set([...upserts.map(row => row.student_id), ...toDelete])];
    if (modifiedIds.length > 0) {
      if (upserted !== upserts.length) {
        return bad("GRADE_WRITE_NOT_CONFIRMED", 503, { saved: upserted > 0 || deleted > 0 });
      }
      const { data: confirmedRows, error: confirmationError } = await srv.from("student_grades")
        .select("student_id,score").eq("evaluation_id", evaluation_id).in("student_id", modifiedIds);
      if (confirmationError || !confirmedRows) {
        return bad("GRADE_VERIFICATION_UNAVAILABLE", 503, { saved: upserted > 0 || deleted > 0 });
      }
      const savedByStudent = new Map(confirmedRows.map((row: { student_id: string; score: number | null }) => [String(row.student_id), Number(row.score)]));
      const unmatched = upserts.some(row =>
        !savedByStudent.has(row.student_id) || savedByStudent.get(row.student_id) !== Number(row.score))
        || toDelete.some(studentId => savedByStudent.has(studentId));
      if (unmatched) {
        return bad("GRADE_WRITE_NOT_CONFIRMED", 503, { saved: true });
      }
    }

    if (!strict && violations.length > 0) {
      warnings.push(`${violations.length} ligne(s) ignorée(s) (validation)`);
    }

    let publication: Awaited<ReturnType<typeof publishEvaluationOfficially>> | null = null;
    let correctionPendingAdmin = false;
    if (upserted > 0 || deleted > 0) {
      if (autoPublishPrimary) {
        // Primaire : première saisie et corrections alimentent le bulletin.
        publication = await publishEvaluationOfficially({
          evaluationId: evaluation_id, actorProfileId: profile.id,
          forceNewVersion: isPublished, queuePush: true,
          notifyStudentIds: [...new Set([...upserts.map(item => item.student_id), ...toDelete])],
        });
      } else if (isPublished) {
        // « Enregistrer » met la correction en attente, jamais en publication.
        // Le dernier snapshot officiel reste intact jusqu'au clic « Publier ».
        const staged = await stagePublishedEvaluationCorrection({
          evaluationId: evaluation_id, actorProfileId: profile.id,
        });
        if (!staged.ok) return bad(staged.error, staged.status, { saved: true });
        correctionPendingAdmin = true;
      }
      if (publication && !publication.ok) {
        return bad("CORRECTION_PUBLICATION_PENDING", publication.status || 503,
          { message: "Notes enregistrées, publication à reprendre.",
            saved: true, publication_error: publication.error });
      }
    }

    console.log("[grades/scores/bulk] done", {
      evaluation_id,
      upserted,
      deleted,
      violations: violations.length,
      publication_status: editable.publication_status,
      grading_period_id: ge.grading_period_id,
      scores_verified: true,
    });

    return NextResponse.json({
      ok: true,
      evaluation_id,
      upserted,
      deleted,
      warnings,
      scores_verified: true,
      publication_status: publication?.ok ? "published" : correctionPendingAdmin ? "changes_requested" : editable.publication_status,
      publication: publication?.ok ? { is_published: true,
        publication_version: publication.publication_version,
        push_queued: publication.push_queued } : null,
      grading_period_id: ge.grading_period_id,
    });
  } catch (e: any) {
    console.error("[grades/scores/bulk] unexpected error", e);
    return bad(e?.message || "INTERNAL_ERROR", 500);
  }
}
