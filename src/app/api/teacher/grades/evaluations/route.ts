import { gradeEntryClosed, type GradeEntryState } from "@/lib/grade-entry-state";
import { withGradeEntryState } from "@/lib/server/grade-entry-controls";
import { teacherHasGradeAssignment } from "@/lib/server/teacher-grade-assignments";
import { primaryScaleTitle, primaryStorageScale, withPrimaryDisplayScale } from "@/lib/grades/primary-storage-scale";
import { createHash } from "node:crypto";
import { loadClassComponentContext } from "@/lib/server/school-subject-components";
import { selectProgramComponents } from "@/lib/school-subject-components";
// src/app/api/teacher/grades/evaluations/route.ts
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase-server";
import { getSupabaseServiceClient } from "@/lib/supabaseAdmin";
import { requiresDirectGradePublication } from "@/lib/grades/franco-arabic-publication-policy";
import { classDeviceMayAccessClass } from "@/lib/class-device-identity";
import {
  getGradePublicationSettings,
  handleTeacherPublicationIntent,
  unpublishEvaluationOfficially,
} from "@/lib/grades/publication";
import { computeAcademicYear } from "@/lib/academicYear";
import { parseSchoolCyclesSettings, resolveSchoolCycleForClass } from "@/lib/school-cycles";
import { primarySubjectScale, primarySubjectTeachingTrack } from "@/lib/grades/primary-subject-scale";

import { encodePrimaryEvaluation, isPrimaryComposition } from "@/lib/grades/primary-evaluation-kind";
import { readPrimaryEventsCatalog, primaryHomeworkTitle, primaryEventsForClass, primaryEventTitle, parsePrimaryEventTitle } from "@/lib/grades/primary-evaluation-events";
import { classSubjectIds } from "@/lib/school-class-subjects";

import {
  autoDetectApplicableGradePeriod,
  getApplicableGradePeriodById,
} from "@/lib/education-grading-periods";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type EvalKind = "devoir" | "composition" | "interro_ecrite" | "interro_orale";
type Role =
  | "super_admin"
  | "admin"
  | "educator"
  | "teacher"
  | "parent"
  | "class_device"
  | string;

type PublicationStatus =
  | "draft"
  | "submitted"
  | "changes_requested"
  | "published"
  | string;

type EvalRow = {
  id: string;
  class_id: string;
  subject_id: string | null;
  subject_component_id: string | null;
  grading_period_id: string | null;
  academic_year?: string | null;
  teacher_id: string | null;
  eval_date: string;
  eval_kind: EvalKind;
  title?: string | null;
  scale: number;
  coeff: number;
  is_published: boolean;
  published_at?: string | null;
  publication_status?: PublicationStatus | null;
  submitted_at?: string | null;
  submitted_by?: string | null;
  reviewed_at?: string | null;
  reviewed_by?: string | null;
  review_comment?: string | null;
  publication_version?: number | null;
};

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

type Ctx =
  | {
      ok: true;
      supa: any;
      srv: ReturnType<typeof getSupabaseServiceClient>;
      userId: string;
      profileId: string;
      institutionId: string;
      roles: Set<Role>;
    }
  | {
      ok: false;
      supa: any;
      status: 401 | 403;
      error: string;
    };

async function getContext(): Promise<Ctx> {
  const supa = await getSupabaseServerClient();
  const {
    data: { user },
    error: authErr,
  } = await supa.auth.getUser();

  if (authErr || !user?.id) {
    return { ok: false, supa, status: 401, error: "unauthorized" };
  }

  const { data: profile, error: profErr } = await supa
    .from("profiles")
    .select("id,institution_id")
    .eq("id", user.id)
    .maybeSingle();

  if (profErr) {
    console.error("[teacher/grades/evaluations] profile error", profErr);
    return { ok: false, supa, status: 401, error: "profile_error" };
  }

  if (!profile) {
    return { ok: false, supa, status: 403, error: "no_institution" };
  }

  const profileRow = profile as unknown as {
    id: string;
    institution_id: string | null;
  };

  if (!profileRow.id || !profileRow.institution_id) {
    return { ok: false, supa, status: 403, error: "no_institution" };
  }

  const srv = getSupabaseServiceClient();

  const roles = new Set<Role>();
  const { data: roleRows, error: rolesErr } = await srv
    .from("user_roles")
    .select("role")
    .eq("profile_id", profileRow.id)
    .eq("institution_id", profileRow.institution_id);

  if (rolesErr) {
    console.error("[teacher/grades/evaluations] user_roles error", rolesErr);
  } else if (Array.isArray(roleRows)) {
    for (const r of roleRows) roles.add(String((r as any).role) as Role);
  }

  return {
    ok: true,
    supa,
    srv,
    userId: user.id,
    profileId: profileRow.id,
    institutionId: profileRow.institution_id,
    roles,
  };
}

function isPrivileged(roles: Set<Role>) {
  return (
    roles.has("super_admin") || roles.has("admin") || roles.has("educator")
  );
}

function normalizeUuidLike(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim();
  return v ? v : null;
}

function computeAcademicYearFromEvalDate(evalDate: string): string {
  const safe = /^\d{4}-\d{2}-\d{2}$/.test(evalDate)
    ? new Date(`${evalDate}T12:00:00.000Z`)
    : new Date(evalDate);

  if (Number.isNaN(safe.getTime())) {
    throw new Error("invalid_eval_date");
  }

  return computeAcademicYear(safe);
}

function serverTodayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function isGradePeriodClosed(period: GradePeriodRow | null): boolean {
  return gradeEntryClosed(period, serverTodayIsoDate());
}

function closedPeriodResponse(period: GradePeriodRow) {
  return NextResponse.json(
    {
      ok: false,
      error: "grading_period_closed",
      grading_period_id: period.id,
      period_end_date: period.end_date,
      today: serverTodayIsoDate(),
    },
    { status: 423 }
  );
}

async function ensureClassInInstitution(
  srv: ReturnType<typeof getSupabaseServiceClient>,
  classId: string,
  institutionId: string
) {
  const { data: cls, error } = await srv
    .from("classes")
    .select("id,institution_id")
    .eq("id", classId)
    .maybeSingle();

  if (error) {
    console.error("[teacher/grades/evaluations] class check error", error, {
      classId,
      institutionId,
    });
    return false;
  }

  if (!cls) return false;

  const classRow = cls as unknown as {
    id: string;
    institution_id: string | null;
  };

  return classRow.institution_id === institutionId;
}

async function resolveSubjectIds(
  srv: ReturnType<typeof getSupabaseServiceClient>,
  institutionId: string,
  rawSubjectId?: string | null
): Promise<{ raw: string | null; globalId: string | null; instId: string | null }> {
  if (!rawSubjectId || rawSubjectId.trim() === "") {
    return { raw: null, globalId: null, instId: null };
  }

  const raw = rawSubjectId;

  const { data: subj } = await srv
    .from("subjects")
    .select("id")
    .eq("id", raw)
    .maybeSingle();

  const subjRow = subj as unknown as { id?: string } | null;

  if (subjRow?.id) {
    const { data: instSub } = await srv
      .from("institution_subjects")
      .select("id,subject_id")
      .eq("institution_id", institutionId)
      .eq("subject_id", subjRow.id)
      .maybeSingle();

    const instSubRow = instSub as unknown as {
      id?: string;
      subject_id?: string | null;
    } | null;

    return { raw, globalId: subjRow.id, instId: instSubRow?.id ?? null };
  }

  const { data: instSub2 } = await srv
    .from("institution_subjects")
    .select("id,subject_id")
    .eq("institution_id", institutionId)
    .eq("id", raw)
    .maybeSingle();

  const instSub2Row = instSub2 as unknown as {
    id?: string;
    subject_id?: string | null;
  } | null;

  if (instSub2Row?.id) {
    return {
      raw,
      globalId: instSub2Row.subject_id ?? raw,
      instId: instSub2Row.id,
    };
  }

  return { raw, globalId: raw, instId: null };
}

/** Only the assigned subject of the authenticated primary class-device can be accessed. */
async function primaryClassDeviceAccess(
  srv: ReturnType<typeof getSupabaseServiceClient>,
  roles: Set<Role>, institutionId: string, profileId: string,
  classId: string, subjectIds: string[], schoolCtx: Awaited<ReturnType<typeof primarySchoolContext>>,
): Promise<boolean> {
  if (!roles.has("class_device") || roles.has("teacher") || !schoolCtx.isPrimary ||
      !subjectIds.length) return false;
  if (!await classDeviceMayAccessClass({ service: srv, userId: profileId, classId })) return false;
  const { data, error } = await srv.from("class_teachers").select("id")
    .eq("institution_id", institutionId).eq("class_id", classId)
    .in("subject_id", subjectIds).is("end_date", null).limit(1);
  return !error && Array.isArray(data) && data.length > 0;
}

async function getGradePeriodById(
  srv: ReturnType<typeof getSupabaseServiceClient>,
  institutionId: string,
  gradingPeriodId: string
): Promise<GradePeriodRow | null> {
  const { data, error } = await srv
    .from("grade_periods")
    .select(
      "id,institution_id,academic_year,start_date,end_date,is_active,order_index"
    )
    .eq("id", gradingPeriodId)
    .eq("institution_id", institutionId)
    .maybeSingle();

  if (error) {
    console.error("[teacher/grades/evaluations] getGradePeriodById error", {
      gradingPeriodId,
      institutionId,
      error,
    });
    return null;
  }

  return withGradeEntryState(srv, (data as unknown as GradePeriodRow | null) ?? null);
}

async function autoDetectGradePeriodId(
  srv: ReturnType<typeof getSupabaseServiceClient>,
  institutionId: string,
  academicYear: string,
  evalDate: string,
  classId: string,
): Promise<string | null> {
  try {
    const period = await autoDetectApplicableGradePeriod(
      srv as any,
      institutionId,
      academicYear,
      classId,
      evalDate,
    );
    return period?.id || null;
  } catch (error) {
    console.error("[teacher/grades/evaluations] autoDetectGradePeriodId error", {
      institutionId,
      academicYear,
      evalDate,
      classId,
      error,
    });
    return null;
  }
}

async function validateExplicitGradePeriod(
  srv: ReturnType<typeof getSupabaseServiceClient>,
  institutionId: string,
  gradingPeriodId: string,
  evalDate: string,
  academicYear: string,
  classId: string,
): Promise<{ ok: true; period: GradePeriodRow } | { ok: false; error: string }> {
  const period = (await getApplicableGradePeriodById(
    srv as any,
    institutionId,
    academicYear,
    classId,
    gradingPeriodId,
  )) as GradePeriodRow | null;

  if (!period) {
    return { ok: false, error: "invalid_grading_period" };
  }

  if (period.is_active === false) {
    return { ok: false, error: "grading_period_inactive" };
  }

  if (period.academic_year !== academicYear) {
    return { ok: false, error: "grading_period_academic_year_mismatch" };
  }

  if (period.start_date && evalDate < period.start_date) {
    return { ok: false, error: "eval_date_outside_grading_period" };
  }

  if (period.end_date && evalDate > period.end_date) {
    return { ok: false, error: "eval_date_outside_grading_period" };
  }

  return { ok: true, period: (await withGradeEntryState(srv, period))! };
}

async function getClosedPeriodResponseIfNeeded(
  srv: ReturnType<typeof getSupabaseServiceClient>,
  institutionId: string,
  roles: Set<Role>,
  gradingPeriodId: string | null
): Promise<NextResponse | null> {
  if (isPrivileged(roles) || !gradingPeriodId) return null;

  const period = await getGradePeriodById(srv, institutionId, gradingPeriodId);
  if (!period) return null;

  if (isGradePeriodClosed(period)) {
    return closedPeriodResponse(period);
  }

  return null;
}


function normalizeLevelKey(value: unknown): string | null {
  const raw = String(value ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\s_\-.]/g, "");

  if (!raw) return null;

  if (["6", "6e", "6eme", "sixieme"].includes(raw)) return "6e";
  if (["5", "5e", "5eme", "cinquieme"].includes(raw)) return "5e";
  if (["4", "4e", "4eme", "quatrieme"].includes(raw)) return "4e";
  if (["3", "3e", "3eme", "troisieme"].includes(raw)) return "3e";

  return raw;
}

async function validateSubjectComponentForClass(
  srv: ReturnType<typeof getSupabaseServiceClient>,
  institutionId: string,
  classId: string,
  resolvedSubjectId: string | null,
  subjectComponentId: string | null
): Promise<{ ok: true } | { ok: false; error: string; details?: Record<string, unknown> }> {
  if (!subjectComponentId) return { ok: true };

  if (!resolvedSubjectId) {
    return {
      ok: false,
      error: "INVALID_SUBJECT_COMPONENT",
      details: { reason: "missing_subject_id", subjectComponentId },
    };
  }

  const { data: cls, error: classError } = await srv
    .from("classes")
    .select("id,institution_id,level,academic_year")
    .eq("id", classId)
    .eq("institution_id", institutionId)
    .maybeSingle();

  if (classError || !cls) {
    console.error("[teacher/grades/evaluations] validate component -> class error", {
      classId,
      institutionId,
      classError,
    });
    return { ok: false, error: "INVALID_CLASS_FOR_COMPONENT" };
  }

  const { data: component, error: componentError } = await srv
    .from("grade_subject_components")
    .select("id,institution_id,subject_id,level,code,label,is_active")
    .eq("id", subjectComponentId)
    .eq("institution_id", institutionId)
    .maybeSingle();

  if (componentError || !component) {
    console.error("[teacher/grades/evaluations] validate component -> component error", {
      classId,
      institutionId,
      subjectComponentId,
      componentError,
    });
    return { ok: false, error: "INVALID_SUBJECT_COMPONENT" };
  }

  const componentRow = component as any;
  const classRow = cls as any;

  if (componentRow.is_active === false) {
    return {
      ok: false,
      error: "INACTIVE_SUBJECT_COMPONENT",
      details: { subjectComponentId },
    };
  }

  if (String(componentRow.subject_id || "") !== resolvedSubjectId) {
    return {
      ok: false,
      error: "SUBJECT_COMPONENT_SUBJECT_MISMATCH",
      details: {
        subjectComponentId,
        component_subject_id: componentRow.subject_id,
        resolvedSubjectId,
      },
    };
  }

  const context = await loadClassComponentContext(srv, institutionId, classRow, resolvedSubjectId);
  if (context !== "legacy") {
    if (context === "invalid") return { ok: false, error: "CLASS_SUBJECT_PROGRAM_INVALID" };
    const available = await srv.from("grade_subject_components")
      .select("id,level,is_active").eq("institution_id", institutionId).eq("subject_id", resolvedSubjectId);
    if (available.error || !selectProgramComponents(available.data || [], context).some(row => row.id === subjectComponentId))
      return { ok: false, error: "SUBJECT_COMPONENT_PROGRAM_MISMATCH" };
    return { ok: true };
  }

  const classLevel = normalizeLevelKey(classRow.level);
  const componentLevel = normalizeLevelKey(componentRow.level);

  if (classLevel && componentLevel && classLevel !== componentLevel) {
    return {
      ok: false,
      error: "SUBJECT_COMPONENT_LEVEL_MISMATCH",
      details: {
        classLevel: classRow.level,
        componentLevel: componentRow.level,
        componentLabel: componentRow.label,
      },
    };
  }

  if (classLevel && !componentLevel) {
    const { data: exactRows, error: exactError } = await srv
      .from("grade_subject_components")
      .select("id")
      .eq("institution_id", institutionId)
      .eq("subject_id", resolvedSubjectId)
      .eq("level", String(classRow.level || ""))
      .limit(1);

    if (!exactError && Array.isArray(exactRows) && exactRows.length > 0) {
      return {
        ok: false,
        error: "SUBJECT_COMPONENT_LEVEL_REQUIRED",
        details: {
          classLevel: classRow.level,
          subjectComponentId,
          componentLabel: componentRow.label,
        },
      };
    }
  }

  return { ok: true };
}

const EVALUATION_SELECT = [
  "id",
  "class_id",
  "subject_id",
  "subject_component_id",
  "grading_period_id",
  "academic_year",
  "teacher_id",
  "eval_date",
  "eval_kind",
  "title",
  "scale",
  "coeff",
  "is_published",
  "published_at",
  "publication_status",
  "submitted_at",
  "submitted_by",
  "reviewed_at",
  "reviewed_by",
  "review_comment",
  "publication_version",
].join(",");

/**
 * Uses only school and class settings already configured by the school.
 * Historical schools retain the original evaluation contract.
 */
async function primarySchoolContext(
  srv: ReturnType<typeof getSupabaseServiceClient>, institutionId: string, classId: string,
): Promise<{ isPrimary: boolean; settings: unknown; level: string; year: string }> {
  const [institution, schoolClass] = await Promise.all([
    srv.from("institutions").select("settings_json").eq("id", institutionId).maybeSingle(),
    srv.from("classes").select("id,level,academic_year").eq("id", classId).eq("institution_id", institutionId).maybeSingle(),
  ]);
  if (institution.error || schoolClass.error || !institution.data || !schoolClass.data) {
    throw Error("primary_school_context_unavailable");
  }
  const settings = institution.data.settings_json;
  const school = parseSchoolCyclesSettings(settings);
  const isPrimary = school.enabled && resolveSchoolCycleForClass(schoolClass.data, school) === "primary";
  return { isPrimary, settings, level: String(schoolClass.data.level || ""), year: String(schoolClass.data.academic_year || "") };
}

export async function GET(req: NextRequest) {
  try {
    const url = new URL(req.url);

    const classId = url.searchParams.get("class_id") || "";
    const rawSubjectId = url.searchParams.get("subject_id");
    const subjectParam =
      rawSubjectId && rawSubjectId !== "" ? rawSubjectId : null;

    const subjectComponentRaw =
      url.searchParams.get("subject_component_id") ??
      url.searchParams.get("subjectComponentId");

    const subjectComponentId =
      subjectComponentRaw && subjectComponentRaw !== ""
        ? subjectComponentRaw
        : null;

    const gradingPeriodId =
      normalizeUuidLike(url.searchParams.get("grading_period_id")) ??
      normalizeUuidLike(url.searchParams.get("gradingPeriodId"));

    if (!classId) {
      return NextResponse.json({ items: [] as EvalRow[] }, { status: 200 });
    }

    const ctx = await getContext();

    if (!ctx.ok) {
      return NextResponse.json({ items: [] as EvalRow[] }, { status: ctx.status });
    }

    const { srv, institutionId, profileId, roles } = ctx;

    const classOk = await ensureClassInInstitution(srv, classId, institutionId);

    if (!classOk) {
      return NextResponse.json({ items: [] as EvalRow[] }, { status: 403 });
    }

    const { raw, globalId, instId } = await resolveSubjectIds(
      srv,
      institutionId,
      subjectParam
    );

    const subjectCandidates = [raw, globalId, instId].filter(
      (x): x is string => !!x
    );

    const schoolCtx = await primarySchoolContext(srv, institutionId, classId);
    const classDeviceAccess = await primaryClassDeviceAccess(
      srv, roles, institutionId, profileId, classId, subjectCandidates, schoolCtx,
    );
    const accessOk = isPrivileged(roles) || classDeviceAccess ||
      (roles.has("teacher") && await teacherHasGradeAssignment(srv, institutionId, profileId, classId, globalId));

    if (!accessOk) {
      return NextResponse.json({ items: [] as EvalRow[] }, { status: 403 });
    }

    const catalogEnabled = schoolCtx.isPrimary;
    const subjectTrack = schoolCtx.isPrimary && globalId
      ? primarySubjectTeachingTrack(schoolCtx.settings, schoolCtx.year, classId, globalId, url.searchParams.get("teaching_track")) : null;
    if (schoolCtx.isPrimary && url.searchParams.has("teaching_track") && !subjectTrack) {
      return NextResponse.json({ error: "primary_subject_teaching_unconfigured" }, { status: 403 });
    }
    const primaryEvents = catalogEnabled && subjectTrack
      ? primaryEventsForClass(schoolCtx.settings, schoolCtx.year, schoolCtx.level, subjectTrack) : [];

    // Calendrier primaire : le filtre d'une ancienne période ne doit jamais
    // masquer les événements ponctuels du nouveau cahier.
    if (gradingPeriodId) {
      const rawPeriod = await getGradePeriodById(srv, institutionId, gradingPeriodId);
      const period = rawPeriod
        ? await getApplicableGradePeriodById(
            srv as any,
            institutionId,
            rawPeriod.academic_year,
            classId,
            gradingPeriodId,
          )
        : null;
      if (!period) return NextResponse.json({ items: [] as EvalRow[] }, { status: 200 });
    }

    let q = srv
      .from("grade_evaluations")
      .select(EVALUATION_SELECT)
      .eq("class_id", classId);

    if (roles.has("teacher") && !isPrivileged(roles)) q = q.eq("academic_year", schoolCtx.year);
    if (!isPrivileged(roles) && !classDeviceAccess) {
      q = q.eq("teacher_id", profileId);
    }

    if (gradingPeriodId) {
      q = q.eq("grading_period_id", gradingPeriodId);
    }

    if (subjectParam === null) {
      q = q.is("subject_id", null);
    } else {
      q = q.eq("subject_id", globalId as string);
    }

    if (subjectComponentId) q = q.eq("subject_component_id", subjectComponentId);

    const { data, error } = await q.order("eval_date", { ascending: true });

    if (error) {
      console.error("[teacher/grades/evaluations] GET error", error);
      return NextResponse.json({ items: [] as EvalRow[] }, { status: 200 });
    }

    const items = ((data ?? []) as unknown as EvalRow[]).filter(item => {
      const marker = parsePrimaryEventTitle(item.title);
      return !schoolCtx.isPrimary || !marker?.track || marker.track === subjectTrack;
    }).map(withPrimaryDisplayScale).map(item =>
      schoolCtx.isPrimary && isPrimaryComposition(item)
        ? { ...item, eval_kind: "composition" as const } : item
    );

    const direct_publication = await requiresDirectGradePublication(srv, institutionId);
    const publication_requires_admin_validation = !direct_publication && (await getGradePublicationSettings(institutionId)).require_admin_validation;
    return NextResponse.json({ items, direct_publication, publication_requires_admin_validation, primary_events: primaryEvents,
      primary_event_catalog_enabled: catalogEnabled }, { status: 200 });
  } catch (e) {
    console.error("[teacher/grades/evaluations] unexpected GET", e);
    return NextResponse.json({ items: [] as EvalRow[] }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);

    if (!body) {
      return NextResponse.json(
        { ok: false, error: "invalid_body" },
        { status: 400 }
      );
    }

    const {
      class_id,
      subject_id,
      subject_component_id: subject_component_id_raw,
      subjectComponentId,
      grading_period_id: grading_period_id_raw,
      gradingPeriodId,
      eval_date: supplied_eval_date,
      eval_kind,
      scale,
      coeff,
      primary_event_code, teaching_track,
    } = body as {
      class_id: string;
      subject_id?: string | null;
      subject_component_id?: string | null;
      subjectComponentId?: string | null;
      grading_period_id?: string | null;
      gradingPeriodId?: string | null;
      eval_date: string;
      eval_kind: EvalKind;
      scale: number;
      coeff: number;
      primary_event_code?: string | null; teaching_track?: string | null;
    };
    let eval_date = supplied_eval_date;

    if (!class_id || !eval_kind || typeof scale !== "number") {
      return NextResponse.json(
        { ok: false, error: "missing_fields" },
        { status: 400 }
      );
    }

    const ctx = await getContext();

    if (!ctx.ok) {
      return NextResponse.json(
        { ok: false, error: ctx.error },
        { status: ctx.status }
      );
    }

    const { srv, institutionId, profileId, roles } = ctx;

    const classOk = await ensureClassInInstitution(srv, class_id, institutionId);

    if (!classOk) {
      return NextResponse.json(
        { ok: false, error: "forbidden" },
        { status: 403 }
      );
    }

    const subjRaw = subject_id && subject_id !== "" ? subject_id : null;

    const subjectComponentIdNorm =
      typeof subjectComponentId === "string" && subjectComponentId.trim() !== ""
        ? subjectComponentId.trim()
        : typeof subject_component_id_raw === "string" &&
            subject_component_id_raw.trim() !== ""
          ? subject_component_id_raw.trim()
          : null;

    const { raw, globalId, instId } = await resolveSubjectIds(
      srv,
      institutionId,
      subjRaw
    );
    const schoolCtx = await primarySchoolContext(srv, institutionId, class_id);
    const eventCatalogEnabled = schoolCtx.isPrimary && Boolean(
      (primary_event_code || readPrimaryEventsCatalog(schoolCtx.settings).years[schoolCtx.year]?.events.length));
    let chosenEvent: ReturnType<typeof primaryEventsForClass>[number] | null = null;
    if (eventCatalogEnabled) {
      const eventCode = String(primary_event_code || "").trim().toUpperCase();
      const track = globalId
        ? primarySubjectTeachingTrack(schoolCtx.settings, schoolCtx.year, class_id, globalId, teaching_track) : null;
      if (!track || !eventCode) {
        return NextResponse.json({ ok: false, error: "primary_event_required" }, { status: 400 });
      }
      if (eventCode !== "DEVOIR") {
        chosenEvent = primaryEventsForClass(schoolCtx.settings, schoolCtx.year,
          schoolCtx.level, track).find(event => event.code === eventCode) || null;
        if (!chosenEvent) return NextResponse.json({ ok: false, error: "primary_event_not_allowed" }, { status: 403 });
        eval_date = chosenEvent.date;
      }
      try {
        if (computeAcademicYearFromEvalDate(eval_date) !== schoolCtx.year) {
          return NextResponse.json({ ok: false, error: "primary_event_wrong_year" }, { status: 400 });
        }
      } catch {
        return NextResponse.json({ ok: false, error: "invalid_eval_date" }, { status: 400 });
      }
    }
    let storedKind: "devoir" | "interro_ecrite" | "interro_orale" = "devoir";
    let storedTitle: string | null = null;
    let primaryScale: number | null = null;
    if (schoolCtx.isPrimary) {
      const primaryKind = eventCatalogEnabled
        ? (chosenEvent?.kind === "official" || chosenEvent?.kind === "passage" ? "composition" : "devoir")
        : eval_kind;
      if (primaryKind !== "devoir" && primaryKind !== "composition") {
        return NextResponse.json({ ok: false, error: "primary_eval_kind_not_allowed" }, { status: 400 });
      }
      const track = globalId
        ? primarySubjectTeachingTrack(schoolCtx.settings, schoolCtx.year, class_id, globalId, teaching_track) : null;
      if (!track || !globalId) {
        return NextResponse.json({ ok: false, error: "primary_subject_teaching_unconfigured" }, { status: 409 });
      }
      const selectedSubjects = classSubjectIds(schoolCtx.settings, schoolCtx.year, class_id);
      if (selectedSubjects !== null && !selectedSubjects.includes(globalId)) {
        return NextResponse.json({ ok: false, error: "primary_subject_outside_class" }, { status: 403 });
      }
      const { data: primarySubject, error: primarySubjectError } = await srv.from("institution_subjects")
        .select("custom_name,subjects:subject_id(name)")
        .eq("institution_id", institutionId).eq("subject_id", globalId)
        .eq("is_active", true).maybeSingle();
      if (primarySubjectError || !primarySubject) {
        return NextResponse.json({ ok: false, error: "primary_subject_unavailable" }, { status: 409 });
      }
      const relation = Array.isArray(primarySubject.subjects) ? primarySubject.subjects[0] : primarySubject.subjects;
      primaryScale = primarySubjectScale(schoolCtx.settings, {
        year: schoolCtx.year, classId: class_id, level: schoolCtx.level, track,
        subjectId: globalId, subjectName: primarySubject.custom_name || relation?.name || "",
      });
      if (primaryScale === null) {
        return NextResponse.json({ ok: false, error: "primary_scale_not_configured" }, { status: 409 });
      }
      if (!Number.isInteger(scale) || scale < 1 || scale > 100 || coeff !== 1) {
        return NextResponse.json({ ok: false, error: "primary_scale_or_weight_mismatch" }, { status: 400 });
      }
      const encoded = encodePrimaryEvaluation(primaryKind);
      storedKind = encoded.eval_kind;
      if (scale >= 10000) return NextResponse.json({ok:false,error:"primary_scale_exceeds_existing_storage"},{status:409});
      storedTitle = primaryScaleTitle(chosenEvent ? primaryEventTitle(chosenEvent, track) : eventCatalogEnabled ? primaryHomeworkTitle(track) : encoded.title, scale);
    } else {
      if (eval_kind !== "devoir" && eval_kind !== "interro_ecrite" && eval_kind !== "interro_orale") {
        return NextResponse.json({ ok: false, error: "invalid_eval_kind" }, { status: 400 });
      }
      storedKind = eval_kind;
    }

    const componentValidation = await validateSubjectComponentForClass(
      srv,
      institutionId,
      class_id,
      globalId,
      subjectComponentIdNorm
    );

    if (!componentValidation.ok) {
      const invalidComponent = componentValidation as {
        ok: false;
        error: string;
        details?: Record<string, unknown>;
      };

      console.warn("[teacher/grades/evaluations] POST invalid subject component", {
        class_id,
        subjectComponentIdNorm,
        globalId,
        error: invalidComponent.error,
        details: invalidComponent.details,
      });

      return NextResponse.json(
        {
          ok: false,
          error: invalidComponent.error,
          details: invalidComponent.details ?? null,
        },
        { status: 400 }
      );
    }

    const subjectCandidates = [raw, globalId, instId].filter(
      (x): x is string => !!x
    );

    const classDeviceAccess = await primaryClassDeviceAccess(
      srv, roles, institutionId, profileId, class_id, subjectCandidates, schoolCtx,
    );
    const accessOk = isPrivileged(roles) || classDeviceAccess ||
      (roles.has("teacher") && await teacherHasGradeAssignment(srv, institutionId, profileId, class_id, globalId));

    if (!accessOk) {
      return NextResponse.json(
        { ok: false, error: "forbidden" },
        { status: 403 }
      );
    }


    const explicitGradingPeriodId =
      normalizeUuidLike(gradingPeriodId) ??
      normalizeUuidLike(grading_period_id_raw);
    if (schoolCtx.isPrimary && !eventCatalogEnabled && !explicitGradingPeriodId) {
      return NextResponse.json({ ok: false, error: "primary_grading_period_required" }, { status: 400 });
    }

    let academic_year: string;

    try {
      academic_year = computeAcademicYearFromEvalDate(eval_date);
    } catch {
      return NextResponse.json(
        { ok: false, error: "invalid_eval_date" },
        { status: 400 }
      );
    }

    if (roles.has("teacher") && !isPrivileged(roles) && academic_year !== schoolCtx.year) {
      return NextResponse.json({ ok: false, error: "evaluation_year_mismatch" }, { status: 400 });
    }

    let grading_period_id: string | null = null;
    let resolvedPeriod: GradePeriodRow | null = null;

    if (explicitGradingPeriodId && !eventCatalogEnabled) {
      const validated = await validateExplicitGradePeriod(
        srv,
        institutionId,
        explicitGradingPeriodId,
        eval_date,
        academic_year,
        class_id,
      );

      if (!validated.ok) {
        return NextResponse.json(
          { ok: false, error: validated.error },
          { status: 400 }
        );
      }

      grading_period_id = validated.period.id;
      resolvedPeriod = validated.period;
    } else if (!eventCatalogEnabled) {
      grading_period_id = await autoDetectGradePeriodId(
        srv,
        institutionId,
        academic_year,
        eval_date,
        class_id,
      );

      if (grading_period_id) {
        resolvedPeriod = await getGradePeriodById(
          srv,
          institutionId,
          grading_period_id
        );
      }
    }

    if (!isPrivileged(roles) && resolvedPeriod && isGradePeriodClosed(resolvedPeriod)) {
      return closedPeriodResponse(resolvedPeriod);
    }

    const eventEvaluationId = chosenEvent ? (() => {
      const eventTrack = parsePrimaryEventTitle(storedTitle)?.track;
      const hex = createHash("sha256").update(JSON.stringify([institutionId, academic_year, class_id, globalId, primaryEventTitle(chosenEvent, eventTrack)])).digest("hex").slice(0, 32);
      return `${hex.slice(0,8)}-${hex.slice(8,12)}-5${hex.slice(13,16)}-a${hex.slice(17,20)}-${hex.slice(20)}`;
    })() : null;
    const visibleItem = (rawItem: EvalRow) => {
      const item = withPrimaryDisplayScale(rawItem);
      return schoolCtx.isPrimary && isPrimaryComposition(item) ? { ...item, eval_kind: "composition" as const } : item;
    };
    if (eventEvaluationId && chosenEvent) {
      const existing = await srv.from("grade_evaluations").select(EVALUATION_SELECT)
        .eq("class_id", class_id).eq("subject_id", globalId as string)
        .eq("academic_year", academic_year).like("title", "MCPE:%").limit(2001);
      if (existing.error) return NextResponse.json({ ok: false, error: "primary_event_lookup_failed" }, { status: 503 });
      const items = ((existing.data || []) as unknown as EvalRow[]).filter(item => {
        const marker = parsePrimaryEventTitle(item.title), expected = parsePrimaryEventTitle(storedTitle);
        return marker?.code === chosenEvent.code && marker.kind === chosenEvent.kind &&
          (!marker.track || marker.track === expected?.track);
      });
      if (items.length > 1) return NextResponse.json({ ok: false, error: "primary_event_duplicate_subject" }, { status: 409 });
      if (items[0]) {
        if (items[0].teacher_id !== profileId && !isPrivileged(roles) && !classDeviceAccess) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
        return NextResponse.json({ ok: true, reused: true, item: visibleItem(items[0]) });
      }
    }
    // Staff and class devices act on behalf of the assigned teacher.
    let evaluationTeacherId = profileId;
    if (classDeviceAccess || isPrivileged(roles)) {
      if (!globalId || !subjectCandidates.length) {
        return NextResponse.json({ ok: false, error: "evaluation_subject_required" }, { status: 400 });
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(eval_date)) {
        return NextResponse.json({ ok: false, error: "invalid_eval_date" }, { status: 400 });
      }
      const { data: assignments, error: assignmentError } = await srv.from("class_teachers")
        .select("teacher_id").eq("institution_id", institutionId)
        .eq("class_id", class_id).in("subject_id", subjectCandidates)
        .lte("start_date", eval_date).or(`end_date.is.null,end_date.gt.${eval_date}`);
      if (assignmentError) throw assignmentError;
      let candidates = [...new Set((assignments || []).map(row => row.teacher_id).filter((id): id is string => typeof id === "string" && !!id))];
      // Staff may record earlier assessments when the sole assignment was
      // entered late in the same school year; keep device/teacher rules intact.
      if (!candidates.length && isPrivileged(roles) && !classDeviceAccess && academic_year === schoolCtx.year) {
        const { data: history, error: historyError } = await srv.from("class_teachers")
          .select("teacher_id,start_date,end_date").eq("institution_id", institutionId)
          .eq("class_id", class_id).in("subject_id", subjectCandidates);
        if (historyError) throw historyError;
        const all = history || [];
        if (all.length && all.every(row => row.start_date && row.start_date > eval_date &&
          computeAcademicYearFromEvalDate(row.start_date) === academic_year &&
          (!row.end_date || row.end_date > row.start_date))) {
          candidates = [...new Set(all.map(row => row.teacher_id).filter((id): id is string => typeof id === "string" && !!id))];
          if (candidates.length > 1) return NextResponse.json({ ok: false, error: "class_subject_teacher_ambiguous" }, { status: 409 });
        }
      }
      if (!candidates.length) {
        return NextResponse.json({ ok: false, error: "class_subject_teacher_missing" }, { status: 409 });
      }
      const requestedTeacherId = isPrivileged(roles) && !classDeviceAccess ? normalizeUuidLike(body.teacher_id) : null;
      if (requestedTeacherId && !candidates.includes(requestedTeacherId)) {
        return NextResponse.json({ ok: false, error: "teacher_not_assigned" }, { status: 409 });
      }
      if (!requestedTeacherId && candidates.length !== 1) {
        return NextResponse.json({ ok: false, error: "class_subject_teacher_ambiguous" }, { status: 409 });
      }
      evaluationTeacherId = requestedTeacherId || candidates[0];
    }
    const { data, error } = await srv
      .from("grade_evaluations")
      .insert({
        ...(eventEvaluationId ? {id:eventEvaluationId} : {}),
        class_id,
        subject_id: subjRaw ? (globalId as string) : null,
        subject_component_id: subjectComponentIdNorm,
        grading_period_id,
        academic_year,
        teacher_id: evaluationTeacherId,
        eval_date,
        eval_kind: storedKind,
        title: storedTitle,
        scale: schoolCtx.isPrimary ? primaryStorageScale(scale) : scale,
        coeff: schoolCtx.isPrimary ? 1 : (typeof coeff === "number" ? coeff : 1),
        is_published: false,
        published_at: null,
        publication_status: "draft",
        publication_version: 0,
      })
      .select(EVALUATION_SELECT)
      .single();

    if (error) {
      if (eventEvaluationId && error.code === "23505") {
        const existing = await srv.from("grade_evaluations").select(EVALUATION_SELECT).eq("id",eventEvaluationId).maybeSingle();
        const item = existing.data as unknown as EvalRow | null;
        if (item && (item.teacher_id === profileId || isPrivileged(roles) || classDeviceAccess))
          return NextResponse.json({ ok: true, reused: true, item: visibleItem(item) });
      }
      console.error("[teacher/grades/evaluations] POST error", error);

      return NextResponse.json(
        { ok: false, error: error.message },
        { status: 400 }
      );
    }

    const item = withPrimaryDisplayScale(data as unknown as EvalRow);
    const visible = schoolCtx.isPrimary && isPrimaryComposition(item)
      ? { ...item, eval_kind: "composition" as const } : item;

    return NextResponse.json({ ok: true, item: visible }, { status: 200 });
  } catch (e: any) {
    console.error("[teacher/grades/evaluations] unexpected POST", e);

    return NextResponse.json(
      { ok: false, error: e?.message || "eval_create_failed" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);

    if (!body) {
      return NextResponse.json(
        { ok: false, error: "invalid_body" },
        { status: 400 }
      );
    }

    const { evaluation_id, is_published } = body as {
      evaluation_id: string;
      is_published?: boolean;
    };

    if (!evaluation_id) {
      return NextResponse.json(
        { ok: false, error: "missing_id" },
        { status: 400 }
      );
    }

    const ctx = await getContext();

    if (!ctx.ok) {
      return NextResponse.json(
        { ok: false, error: ctx.error },
        { status: ctx.status }
      );
    }

    const { srv, institutionId, profileId, roles } = ctx;

    const { data: evalRow, error: evErr } = await srv
      .from("grade_evaluations")
      .select(
        "id,class_id,subject_id,teacher_id,is_published,publication_status,grading_period_id"
      )
      .eq("id", evaluation_id)
      .maybeSingle();

    if (evErr || !evalRow) {
      return NextResponse.json(
        { ok: false, error: "evaluation_not_found" },
        { status: 404 }
      );
    }

    const ev = evalRow as unknown as {
      id: string;
      class_id: string;
      subject_id: string | null;
      teacher_id: string | null;
      is_published: boolean;
      publication_status: string | null;
      grading_period_id: string | null;
    };

    const classOk = await ensureClassInInstitution(
      srv,
      ev.class_id,
      institutionId
    );

    if (!classOk) {
      return NextResponse.json(
        { ok: false, error: "forbidden" },
        { status: 403 }
      );
    }

    if (!isPrivileged(roles) && (!roles.has("teacher") || ev.teacher_id !== profileId ||
        !await teacherHasGradeAssignment(srv, institutionId, profileId, ev.class_id, ev.subject_id))) {
      return NextResponse.json(
        { ok: false, error: "forbidden" },
        { status: 403 }
      );
    }

    const closedResp = await getClosedPeriodResponseIfNeeded(
      srv,
      institutionId,
      roles,
      normalizeUuidLike(ev.grading_period_id)
    );

    if (closedResp) return closedResp;

    if (typeof is_published !== "boolean") {
      return NextResponse.json(
        { ok: false, error: "no_supported_patch_field" },
        { status: 400 }
      );
    }

    let publicationResult;

    if (is_published) {
      publicationResult = await handleTeacherPublicationIntent({
        evaluationId: evaluation_id,
        actorProfileId: profileId,
        comment: null,
      });
    } else {
      const settings = await getGradePublicationSettings(institutionId);

      if (
        settings.require_admin_validation &&
        !isPrivileged(roles) &&
        ev.is_published === true
      ) {
        return NextResponse.json(
          {
            ok: false,
            error: "teacher_cannot_unpublish_admin_validated_grade",
          },
          { status: 403 }
        );
      }

      publicationResult = await unpublishEvaluationOfficially({
        evaluationId: evaluation_id,
        actorProfileId: profileId,
        comment: "Évaluation repassée en brouillon depuis l’interface enseignant.",
      });
    }

    if (!publicationResult.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: publicationResult.error,
          details: publicationResult.details ?? null,
        },
        { status: publicationResult.status ?? 400 }
      );
    }

    const { data, error } = await srv
      .from("grade_evaluations")
      .select(EVALUATION_SELECT)
      .eq("id", evaluation_id)
      .maybeSingle();

    if (error || !data) {
      return NextResponse.json(
        { ok: false, error: error?.message || "reload_failed" },
        { status: 400 }
      );
    }

    const item = withPrimaryDisplayScale(data as unknown as EvalRow);

    return NextResponse.json(
      {
        ok: true,
        item,
        publication: publicationResult,
      },
      { status: 200 }
    );
  } catch (e: any) {
    console.error("[teacher/grades/evaluations] unexpected PATCH", e);

    return NextResponse.json(
      { ok: false, error: e?.message || "eval_update_failed" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);

    if (!body) {
      return NextResponse.json(
        { ok: false, error: "invalid_body" },
        { status: 400 }
      );
    }

    const { evaluation_id } = body as { evaluation_id: string };

    if (!evaluation_id) {
      return NextResponse.json(
        { ok: false, error: "missing_id" },
        { status: 400 }
      );
    }

    const ctx = await getContext();

    if (!ctx.ok) {
      return NextResponse.json(
        { ok: false, error: ctx.error },
        { status: ctx.status }
      );
    }

    const { srv, institutionId, profileId, roles } = ctx;

    const { data: evalRow, error: evErr } = await srv
      .from("grade_evaluations")
      .select(
        [
          "id",
          "class_id",
          "subject_id",
          "teacher_id",
          "grading_period_id",
          "is_published",
          "publication_status",
          "published_at",
          "publication_version",
        ].join(",")
      )
      .eq("id", evaluation_id)
      .maybeSingle();

    if (evErr || !evalRow) {
      return NextResponse.json(
        { ok: false, error: "evaluation_not_found" },
        { status: 404 }
      );
    }

    const ev = evalRow as unknown as {
      id: string;
      class_id: string;
      subject_id: string | null;
      teacher_id: string | null;
      grading_period_id: string | null;
      is_published: boolean;
      publication_status: string | null;
      published_at: string | null;
      publication_version: number | null;
    };

    const publicationStatus = String(ev.publication_status || "draft").trim();

    if (
      ev.is_published === true ||
      publicationStatus === "published" ||
      publicationStatus === "submitted"
    ) {
      return NextResponse.json(
        {
          ok: false,
          error: "evaluation_not_deletable_after_submission_or_publication",
          publication_status: publicationStatus,
          is_published: ev.is_published === true,
          published_at: ev.published_at ?? null,
          publication_version: ev.publication_version ?? null,
          message:
            "Cette évaluation est soumise ou publiée. Elle ne peut plus être supprimée directement.",
        },
        { status: 423 }
      );
    }

    const classOk = await ensureClassInInstitution(
      srv,
      ev.class_id,
      institutionId
    );

    if (!classOk) {
      return NextResponse.json(
        { ok: false, error: "forbidden" },
        { status: 403 }
      );
    }

    if (!isPrivileged(roles) && (!roles.has("teacher") || ev.teacher_id !== profileId ||
        !await teacherHasGradeAssignment(srv, institutionId, profileId, ev.class_id, ev.subject_id))) {
      return NextResponse.json(
        { ok: false, error: "forbidden" },
        { status: 403 }
      );
    }

    const closedResp = await getClosedPeriodResponseIfNeeded(
      srv,
      institutionId,
      roles,
      normalizeUuidLike(ev.grading_period_id)
    );

    if (closedResp) return closedResp;

    const { error: delScoresErr } = await srv
      .from("student_grades")
      .delete()
      .eq("evaluation_id", evaluation_id);

    if (delScoresErr) {
      return NextResponse.json(
        { ok: false, error: delScoresErr.message },
        { status: 400 }
      );
    }

    const { error } = await srv
      .from("grade_evaluations")
      .delete()
      .eq("id", evaluation_id);

    if (error) {
      return NextResponse.json(
        { ok: false, error: error.message },
        { status: 400 }
      );
    }

    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (e: any) {
    console.error("[teacher/grades/evaluations] unexpected DELETE", e);

    return NextResponse.json(
      { ok: false, error: e?.message || "eval_delete_failed" },
      { status: 500 }
    );
  }
}
