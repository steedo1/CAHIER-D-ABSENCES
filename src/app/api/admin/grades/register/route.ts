import { epcPrimaryArabicClassSubjectLabel } from "@/lib/grades/epc-primary-arabic-subject-label";
import { loadClassComponentContext } from "@/lib/server/school-subject-components";
import { isPrimaryGradeRegisterClass } from "@/lib/grades/grade-register-scope";
import { primaryTitleScale } from "@/lib/grades/primary-storage-scale";
import { publishEvaluationOfficially, stagePublishedEvaluationCorrection } from "@/lib/grades/publication";
import { requiresDirectGradePublication, usesDirectGradePublication } from "@/lib/grades/franco-arabic-publication-policy";
import { selectProgramComponents } from "@/lib/school-subject-components";
import { NextRequest, NextResponse } from "next/server";
import { GET as readOfficialBulletin } from "../bulletin/route";
import { getSupabaseServerClient, getVerifiedServerUser } from "@/lib/supabase-server";
import { getSupabaseServiceClient } from "@/lib/supabaseAdmin";
import {
  getClassLevelCode,
  normalizeClassEducationType,
} from "@/lib/education-scope";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RoleRow = { role?: string | null; institution_id?: string | null };
type AdminContext = {
  srv: ReturnType<typeof getSupabaseServiceClient>;
  userId: string;
  institutionId: string;
  canPublish: boolean;
};

type EvalKind = "devoir" | "interro_ecrite" | "interro_orale";

type EvaluationRow = {
  id: string;
  class_id: string;
  subject_id: string | null;
  subject_component_id: string | null;
  grading_period_id: string | null;
  academic_year: string | null;
  title?: string | null;
  teacher_id: string | null;
  eval_date: string;
  eval_kind: EvalKind;
  scale: number;
  coeff: number;
  is_published: boolean;
  published_at: string | null;
  publication_status: string | null;
  submitted_at: string | null;
  reviewed_at: string | null;
};

type ScoreInput = {
  student_id?: string;
  score?: number | null;
};

type ScoreRow = {
  evaluation_id?: string | null;
  student_id?: string | null;
  score?: number | string | null;
};

type RosterItem = {
  id: string;
  full_name: string;
  matricule: string | null;
};

type PeriodRow = {
  id: string;
  institution_id?: string | null;
  academic_year?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  is_active?: boolean | null;
  label?: string | null;
  short_label?: string | null;
  code?: string | null;
};

function json(payload: Record<string, unknown>, status = 200) {
  return NextResponse.json(payload, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function bad(error: string, status = 400, extra?: Record<string, unknown>) {
  return json({ ok: false, error, ...(extra || {}) }, status);
}

function cleanName(...parts: Array<string | null | undefined>) {
  return parts
    .map((value) => String(value ?? "").trim())
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

function uniqueStrings(values: Array<string | null | undefined>) {
  return Array.from(
    new Set(values.map((value) => String(value ?? "").trim()).filter(Boolean)),
  );
}

function chunks<T>(values: T[], size = 400): T[][] {
  const result: T[][] = [];
  for (let index = 0; index < values.length; index += size) {
    result.push(values.slice(index, index + size));
  }
  return result;
}

async function requireAdmin(): Promise<
  | { ok: true; ctx: AdminContext }
  | { ok: false; response: NextResponse }
> {
  const supabase = await getSupabaseServerClient();
  const srv = getSupabaseServiceClient();
  const {
    data: { user },
  } = await getVerifiedServerUser(supabase);

  if (!user?.id) {
    return { ok: false, response: bad("UNAUTHENTICATED", 401) };
  }

  const { data: profile, error: profileError } = await srv
    .from("profiles")
    .select("id,institution_id")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || !profile?.institution_id) {
    return { ok: false, response: bad("NO_INSTITUTION", 403) };
  }

  const institutionId = String(profile.institution_id);
  const { data: roles, error: rolesError } = await srv
    .from("user_roles")
    .select("role,institution_id")
    .eq("profile_id", user.id);

  if (rolesError) {
    return { ok: false, response: bad(rolesError.message, 400) };
  }

  const canManage = ((roles || []) as RoleRow[]).some((row) => {
    const role = String(row.role || "");
    if (role === "super_admin") return true;
    if (role !== "admin" && role !== "file_correspondent") return false;
    const roleInstitution = String(row.institution_id || "").trim();
    return !roleInstitution || roleInstitution === institutionId;
  });

  if (!canManage) {
    return { ok: false, response: bad("ADMIN_REQUIRED", 403) };
  }

  return {
    ok: true,
    ctx: { srv, userId: user.id, institutionId, canPublish: ((roles || []) as RoleRow[]).some(row =>
      row.role === "super_admin" || (row.role === "admin" && String(row.institution_id || "") === institutionId)) },
  };
}

async function ensureClass(
  srv: ReturnType<typeof getSupabaseServiceClient>,
  institutionId: string,
  classId: string,
) {
  const { data, error } = await srv
    .from("classes")
    .select(
      "id,label,level,academic_year,institution_id,education_type,formation_code,formation_level_code",
    )
    .eq("id", classId)
    .eq("institution_id", institutionId)
    .maybeSingle();

  if (error) throw error;
  return data || null;
}

async function resolveSubjectIds(
  srv: ReturnType<typeof getSupabaseServiceClient>,
  institutionId: string,
  rawSubjectId: string,
) {
  const raw = String(rawSubjectId || "").trim();
  if (!raw) {
    return { raw: "", globalId: "", ids: [] as string[], label: "Matière" };
  }

  const ids = new Set<string>([raw]);
  let globalId = "";
  let label = "";

  const { data: direct, error: directError } = await srv
    .from("subjects")
    .select("id,name,code")
    .eq("id", raw)
    .maybeSingle();
  if (directError) throw directError;

  if (direct?.id) {
    globalId = String(direct.id);
    label = String(direct.name || direct.code || "");
  } else {
    const { data: inst, error: instError } = await srv
      .from("institution_subjects")
      .select("id,subject_id,custom_name")
      .eq("institution_id", institutionId)
      .eq("id", raw)
      .maybeSingle();
    if (instError) throw instError;

    if (inst?.subject_id) {
      globalId = String(inst.subject_id);
      label = String(inst.custom_name || "");
    }
  }

  if (!globalId) {
    return { raw, globalId: "", ids: Array.from(ids), label: "Matière" };
  }

  ids.add(globalId);

  const [{ data: links, error: linksError }, { data: baseSubject, error: baseError }] =
    await Promise.all([
      srv
        .from("institution_subjects")
        .select("id,subject_id,custom_name")
        .eq("institution_id", institutionId)
        .eq("subject_id", globalId),
      srv.from("subjects").select("id,name,code").eq("id", globalId).maybeSingle(),
    ]);

  if (linksError) throw linksError;
  if (baseError) throw baseError;

  for (const row of links || []) {
    if ((row as any).id) ids.add(String((row as any).id));
    if ((row as any).subject_id) ids.add(String((row as any).subject_id));
    if (!label && (row as any).custom_name) label = String((row as any).custom_name);
  }

  if (!label) {
    label = String((baseSubject as any)?.name || (baseSubject as any)?.code || "Matière");
  }

  return {
    raw,
    globalId,
    ids: Array.from(ids),
    label,
  };
}

async function ensureTeacherAssignment(
  srv: ReturnType<typeof getSupabaseServiceClient>,
  institutionId: string,
  classId: string,
  teacherId: string,
  subjectIds: string[],
) {
  if (!teacherId || !subjectIds.length) return false;

  const { data, error } = await srv
    .from("class_teachers")
    .select("id")
    .eq("institution_id", institutionId)
    .eq("class_id", classId)
    .eq("teacher_id", teacherId)
    .in("subject_id", subjectIds)
    .limit(1);

  if (error) throw error;
  return Array.isArray(data) && data.length > 0;
}

async function ensurePeriod(
  srv: ReturnType<typeof getSupabaseServiceClient>,
  institutionId: string,
  periodId: string,
): Promise<PeriodRow | null> {
  const { data, error } = await srv
    .from("grade_periods")
    .select("id,institution_id,academic_year,start_date,end_date,is_active,label,short_label,code")
    .eq("id", periodId)
    .eq("institution_id", institutionId)
    .maybeSingle();

  if (error) throw error;
  return (data as PeriodRow | null) || null;
}

async function readLocks(
  srv: ReturnType<typeof getSupabaseServiceClient>,
  evaluationIds: string[],
) {
  const result = new Map<string, boolean>();
  if (!evaluationIds.length) return result;

  const { data, error } = await srv
    .from("grade_evaluation_locks")
    .select("evaluation_id,is_locked")
    .in("evaluation_id", evaluationIds);

  if (error) {
    const message = String(error.message || "");
    const code = String((error as any).code || "");
    const missingTable = code === "42P01" || message.includes("does not exist");
    if (!missingTable) console.warn("[admin/grades/register] locks", error);
    return result;
  }

  for (const row of data || []) {
    result.set(String((row as any).evaluation_id), (row as any).is_locked === true);
  }
  return result;
}

function isEvaluationEditable(ev: EvaluationRow, locked: boolean, adminCorrection = false) {
  const status = String(ev.publication_status || "draft").toLowerCase();
  return (
    !locked && (adminCorrection || (
    ev.is_published !== true &&
    status !== "published" &&
    status !== "submitted"))
  );
}

function mergeScores(
  target: Map<string, { evaluation_id: string; student_id: string; score: number | null }>,
  rows: ScoreRow[] | null | undefined,
) {
  for (const row of rows || []) {
    const evaluationId = String(row.evaluation_id || "").trim();
    const studentId = String(row.student_id || "").trim();
    if (!evaluationId || !studentId) continue;

    const raw = row.score;
    const number = raw === null || raw === undefined ? null : Number(raw);
    target.set(`${evaluationId}:${studentId}`, {
      evaluation_id: evaluationId,
      student_id: studentId,
      score: number !== null && Number.isFinite(number) ? number : null,
    });
  }
}

async function loadRosterForPeriod(
  srv: ReturnType<typeof getSupabaseServiceClient>,
  classId: string,
  period: PeriodRow | null,
) {
  let query = srv
    .from("class_enrollments")
    .select("student_id,start_date,end_date,students:student_id(id,full_name,first_name,last_name,matricule)")
    .eq("class_id", classId);

  if (period?.end_date) {
    query = query.or(`start_date.lte.${period.end_date},start_date.is.null`);
  }
  if (period?.start_date) {
    query = query.or(`end_date.gte.${period.start_date},end_date.is.null`);
  }

  const { data, error } = await query;
  if (error) throw error;

  const rosterMap = new Map<string, RosterItem>();
  for (const row of data || []) {
    const student = Array.isArray((row as any).students)
      ? (row as any).students[0]
      : (row as any).students || {};
    const id = String(student?.id || (row as any).student_id || "").trim();
    if (!id) continue;

    const fullName =
      cleanName(student?.last_name, student?.first_name) ||
      cleanName(student?.full_name) ||
      "Élève";

    rosterMap.set(id, {
      id,
      full_name: fullName,
      matricule: student?.matricule ? String(student.matricule) : null,
    });
  }

  return rosterMap;
}

function buildPeriodScope(periodId: string, period: PeriodRow) {
  const alternatives = [`grading_period_id.eq.${periodId}`];
  const legacyDateScope = ["grading_period_id.is.null"];

  if (period.start_date) legacyDateScope.push(`eval_date.gte.${period.start_date}`);
  if (period.end_date) legacyDateScope.push(`eval_date.lte.${period.end_date}`);

  if (legacyDateScope.length > 1) {
    alternatives.push(`and(${legacyDateScope.join(",")})`);
  }

  return alternatives.join(",");
}

async function includeStudentsReferencedByScores(
  srv: ReturnType<typeof getSupabaseServiceClient>,
  rosterMap: Map<string, RosterItem>,
  scores: Array<{ evaluation_id: string; student_id: string; score: number | null }>,
) {
  const missingIds = uniqueStrings(
    scores
      .map((row) => row.student_id)
      .filter((studentId) => !rosterMap.has(String(studentId || ""))),
  );

  if (!missingIds.length) return 0;

  let added = 0;
  for (const part of chunks(missingIds)) {
    const { data, error } = await srv
      .from("students")
      .select("id,full_name,first_name,last_name,matricule")
      .in("id", part);
    if (error) throw error;

    for (const student of data || []) {
      const id = String((student as any).id || "").trim();
      if (!id || rosterMap.has(id)) continue;
      const fullName =
        cleanName((student as any).last_name, (student as any).first_name) ||
        cleanName((student as any).full_name) ||
        "Élève";
      rosterMap.set(id, {
        id,
        full_name: fullName,
        matricule: (student as any).matricule ? String((student as any).matricule) : null,
      });
      added += 1;
    }
  }

  return added;
}

async function loadRegisterScores(
  srv: ReturnType<typeof getSupabaseServiceClient>,
  evaluations: EvaluationRow[],
  showPendingCorrections = false,
) {
  const evaluationIds = uniqueStrings(evaluations.map((ev) => ev.id));
  const publishedEvaluationIds = evaluations
    .filter((ev) => {
      const status = String(ev.publication_status || "").toLowerCase();
      return ev.is_published === true || status === "published";
    })
    .map((ev) => ev.id);
  const publishedSet = new Set(publishedEvaluationIds);
  const pendingIds = new Set(showPendingCorrections ? evaluations.filter(ev => ev.is_published && ev.publication_status === "changes_requested").map(ev => ev.id) : []);
  const workingEvaluationIds = evaluationIds.filter((id) => !publishedSet.has(id) || pendingIds.has(id));

  const scoreMap = new Map<
    string,
    { evaluation_id: string; student_id: string; score: number | null }
  >();

  for (const part of chunks(workingEvaluationIds)) {
    for (let offset = 0; ; offset += 1000) {
      const { data: workingRows, error: workingError } = await srv
        .from("student_grades")
        .select("evaluation_id,student_id,score")
        .in("evaluation_id", part)
        .order("evaluation_id", { ascending: true })
        .order("student_id", { ascending: true })
        .range(offset, offset + 999);
      if (workingError) throw workingError;
      mergeScores(scoreMap, workingRows as ScoreRow[] | null);
      if ((workingRows || []).length < 1000) break;
    }
  }

  for (const part of chunks(publishedEvaluationIds.filter(id => !pendingIds.has(id)))) {
    for (let offset = 0; ; offset += 1000) {
      const { data: officialRows, error: officialError } = await srv
        .from("v_grade_scores_official_for_reports")
        .select("evaluation_id,student_id,score")
        .in("evaluation_id", part)
        .order("evaluation_id", { ascending: true })
        .order("student_id", { ascending: true })
        .range(offset, offset + 999);
      if (officialError) throw officialError;
      mergeScores(scoreMap, officialRows as ScoreRow[] | null);
      if ((officialRows || []).length < 1000) break;
    }
  }

  const scores = Array.from(scoreMap.values());
  return { scores, publishedEvaluationIds, workingEvaluationIds };
}


async function loadRegisterOverview(
  srv: ReturnType<typeof getSupabaseServiceClient>,
  institutionId: string,
  classId: string,
  periodId: string,
  period: PeriodRow | null,
  academicYear: string,
  displaySubjectLabel: (subjectId: string, label: string) => string,
) {
  const evaluations: EvaluationRow[] = [];
  for (let offset = 0; ; offset += 1000) {
    const baseQuery = srv
      .from("grade_evaluations")
      .select("id,class_id,subject_id,teacher_id,eval_date,is_published,publication_status")
      .eq("class_id", classId);
    const scopedQuery = period
      ? baseQuery.or(buildPeriodScope(periodId, period))
      : baseQuery.eq("academic_year", academicYear);
    const { data, error } = await scopedQuery
      .order("eval_date", { ascending: true })
      .order("id", { ascending: true })
      .range(offset, offset + 999);
    if (error) throw error;
    evaluations.push(...((data || []) as EvaluationRow[]));
    if ((data || []).length < 1000) break;
  }

  const { scores, publishedEvaluationIds } = await loadRegisterScores(srv, evaluations);
  const countsByEvaluation = new Map<string, number>();
  for (const score of scores) {
    if (score.score === null) continue;
    countsByEvaluation.set(score.evaluation_id, (countsByEvaluation.get(score.evaluation_id) || 0) + 1);
  }
  const withNotes = evaluations.filter((ev) =>
    ev.teacher_id && ev.subject_id && (countsByEvaluation.get(ev.id) || 0) > 0,
  );
  if (!withNotes.length) return [];

  // Teaching assignments are independent of evaluation ownership. An admin or
  // former teacher associated with a grade must never become the assigned teacher.
  const [{ data: links, error: linkError }, { data: assignments, error: assignmentError }] = await Promise.all([
    srv.from("institution_subjects").select("id,subject_id,custom_name")
      .eq("institution_id", institutionId).order("id", { ascending: true }),
    srv.from("class_teachers").select("teacher_id,subject_id")
      .eq("institution_id", institutionId).eq("class_id", classId).is("end_date", null),
  ]);
  if (linkError) throw linkError;
  if (assignmentError) throw assignmentError;
  const teacherIds = uniqueStrings([...withNotes.map(ev => ev.teacher_id), ...(assignments || []).map(row => row.teacher_id)]);
  const teacherNames = new Map<string, string>();
  for (const part of chunks(teacherIds)) {
    const { data: teachers, error: teacherError } = await srv.from("profiles").select("id,display_name").in("id", part);
    if (teacherError) throw teacherError;
    for (const row of teachers || []) teacherNames.set(String(row.id), String(row.display_name || "").trim());
  }
  const subjectLinks = links || [];
  const linkFor = (id: string) => subjectLinks.find((row) => row.id === id)
    || subjectLinks.find((row) => row.subject_id === id);
  const assignedBySubject = new Map<string, Map<string, string>>();
  for (const row of assignments || []) {
    if (!row.subject_id || !row.teacher_id) continue;
    const globalId = String(linkFor(String(row.subject_id))?.subject_id || row.subject_id);
    const id = String(row.teacher_id);
    const names = assignedBySubject.get(globalId) || new Map<string, string>();
    names.set(id, teacherNames.get(id) || "Nom non renseigné");
    assignedBySubject.set(globalId, names);
  }
  const globalIds = uniqueStrings(withNotes.map((ev) => linkFor(String(ev.subject_id))?.subject_id || ev.subject_id));
  const { data: subjects, error: subjectError } = await srv.from("subjects").select("id,name,code").in("id", globalIds);
  if (subjectError) throw subjectError;
  const subjectNames = new Map((subjects || []).map((row) => [String(row.id), String(row.name || row.code || "Discipline")]));
  const publishedSet = new Set(publishedEvaluationIds);
  const groups = new Map<string, {
    teacher_id: string; teacher_name: string; subject_id: string; subject_label: string;
    assigned_teacher_names: string[];
    notes_count: number; published_notes_count: number; unpublished_notes_count: number;
    evaluations_count: number; published_evaluations_count: number; unpublished_evaluations_count: number;
    last_eval_date: string;
  }>();
  for (const ev of withNotes) {
    const link = linkFor(String(ev.subject_id));
    const globalId = String(link?.subject_id || ev.subject_id);
    const teacherId = String(ev.teacher_id);
    const key = `${teacherId}:${globalId}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        teacher_id: teacherId,
        teacher_name: teacherNames.get(teacherId) || "Enseignant",
        subject_id: String(link?.id || globalId),
        subject_label: displaySubjectLabel(globalId, String(link?.custom_name || subjectNames.get(globalId) || "Discipline")),
        assigned_teacher_names: [...new Set(assignedBySubject.get(globalId)?.values() || [])].sort((a, b) => a.localeCompare(b, "fr")),
        notes_count: 0, published_notes_count: 0, unpublished_notes_count: 0,
        evaluations_count: 0, published_evaluations_count: 0, unpublished_evaluations_count: 0,
        last_eval_date: ev.eval_date,
      };
      groups.set(key, group);
    }
    const count = countsByEvaluation.get(ev.id) || 0;
    const published = publishedSet.has(ev.id);
    group.notes_count += count;
    group.evaluations_count += 1;
    group[published ? "published_notes_count" : "unpublished_notes_count"] += count;
    group[published ? "published_evaluations_count" : "unpublished_evaluations_count"] += 1;
    if (ev.eval_date > group.last_eval_date) group.last_eval_date = ev.eval_date;
  }
  return Array.from(groups.values()).sort((a, b) =>
    a.teacher_name.localeCompare(b.teacher_name, "fr", { sensitivity: "base" })
    || a.subject_label.localeCompare(b.subject_label, "fr", { sensitivity: "base" }),
  );
}

// Same official, read-only calculation as the bulletin. Never derive an official
// average from a teacher or publication filter, and never issue a QR.
async function readRegisterOfficialAverages(req: NextRequest, classId: string, academicYear: string, period: PeriodRow | null, subjectId: string) {
  const averages: Record<string, number | null> = {};
  if (!period?.start_date || !period?.end_date) return { status: "not_applicable", averages };
  try {
    const url = new URL("/api/admin/grades/bulletin", req.url);
    url.search = new URLSearchParams({
      class_id: classId, academic_year: academicYear, grading_period_id: period.id,
      from: period.start_date, to: period.end_date, export_light: "1",
    }).toString();
    const response = await readOfficialBulletin(new NextRequest(url, { headers: req.headers }));
    const data = await response.json();
    if (!response.ok || !data?.ok) return { status: "unavailable", averages };
    const asAverage = (v: unknown) => typeof v === "number" && Number.isFinite(v) ? v : null;
    if (data.specialized) {
      if (data.specialized.cycle === "primary" || !Array.isArray(data.specialized.documents)) {
        return { status: "not_applicable", averages };
      }
      let found = false;
      for (const row of data.specialized.documents) {
        const matches = [row.document?.french, row.document?.arabic].flatMap(program =>
          Array.isArray(program?.subjects) ? program.subjects.filter((s: any) => s.id === subjectId) : []);
        if (matches.length > 1 || (matches[0]?.denominator != null && Number(matches[0].denominator) !== 20)) {
          return { status: "not_applicable", averages: {} };
        }
        if (matches.length) found = true;
        if (row.studentId) averages[String(row.studentId)] = asAverage(matches[0]?.average);
      }
      return { status: found ? "ok" : "not_applicable", averages };
    }
    if (data.period?.from !== period.start_date || data.period?.to !== period.end_date ||
        !Array.isArray(data.items) || !Array.isArray(data.subjects)) {
      return { status: "unavailable", averages };
    }
    if (!data.subjects.some((s: any) => s.subject_id === subjectId)) {
      return { status: "not_applicable", averages };
    }
    for (const row of data.items) {
      if (!row.student_id || !Array.isArray(row.per_subject)) return { status: "unavailable", averages: {} };
      averages[String(row.student_id)] = asAverage(row.per_subject.find((s: any) => s.subject_id === subjectId)?.avg20);
    }
    return { status: "ok", averages };
  } catch (error) {
    console.warn("[grade-register] official averages unavailable", error);
    return { status: "unavailable", averages: {} };
  }
}

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return auth.response;

    const { srv, institutionId, canPublish } = auth.ctx;
    const classId = String(req.nextUrl.searchParams.get("class_id") || "").trim();
    const rawSubjectId = String(req.nextUrl.searchParams.get("subject_id") || "").trim();
    const teacherId = String(req.nextUrl.searchParams.get("teacher_id") || "").trim();
    const periodId = String(req.nextUrl.searchParams.get("grading_period_id") || "").trim();
    const requestedYear = String(req.nextUrl.searchParams.get("academic_year") || "").trim();
    const overview = req.nextUrl.searchParams.get("view") === "overview";

    if (!classId || (!overview && (!rawSubjectId || !teacherId))) {
      return bad("MISSING_FILTERS", 400);
    }

    const classRow = await ensureClass(srv, institutionId, classId);
    if (!classRow) return bad("CLASS_NOT_FOUND", 404);
    const primaryClass = isPrimaryGradeRegisterClass(classRow);
    if (!periodId && !primaryClass) return bad("MISSING_FILTERS", 400);

    const academicYear = String(classRow.academic_year || "").trim();
    if (requestedYear && requestedYear !== academicYear) {
      return bad("ACADEMIC_YEAR_MISMATCH", 400);
    }
    if (!periodId && !/^\d{4}-\d{4}$/.test(academicYear)) {
      return bad("INVALID_ACADEMIC_YEAR", 400);
    }

    const period = periodId ? await ensurePeriod(srv, institutionId, periodId) : null;
    if (periodId && !period) return bad("GRADE_PERIOD_NOT_FOUND", 404);

    if (
      period?.academic_year &&
      academicYear &&
      String(period.academic_year) !== academicYear
    ) {
      return bad("ACADEMIC_YEAR_MISMATCH", 400);
    }

    const { data: schoolSettings } = await srv.from("institutions")
      .select("code,code_unique,settings_json").eq("id", institutionId).maybeSingle();
    const displaySubjectLabel = (subjectId: string, label: string) => epcPrimaryArabicClassSubjectLabel({
      institutionCode: String(schoolSettings?.code_unique || schoolSettings?.code || ""),
      settings: schoolSettings?.settings_json, classId, academicYear, level: classRow.level,
      subjectId, label,
    });
    if (overview) {
      const items = await loadRegisterOverview(srv, institutionId, classId, periodId, period, academicYear, displaySubjectLabel);
      return json({ ok: true, items, class: classRow, period });
    }

    const subject = await resolveSubjectIds(srv, institutionId, rawSubjectId);
    if (!subject.globalId || !subject.ids.length) return bad("SUBJECT_NOT_FOUND", 404);

    // La lecture admin reste limitée à la classe de son établissement.
    // Les notes restent consultables après un changement d'affectation.

    const rosterMap = await loadRosterForPeriod(srv, classId, period);

    const evaluationBase = srv
      .from("grade_evaluations")
      .select(
        "id,class_id,subject_id,subject_component_id,grading_period_id,academic_year,teacher_id,title,eval_date,eval_kind,scale,coeff,is_published,published_at,publication_status,submitted_at,reviewed_at",
      )
      .eq("class_id", classId)
      .in("subject_id", subject.ids);
    const teacherScoped = teacherId === "__all__" ? evaluationBase : evaluationBase.eq("teacher_id", teacherId);
    const evaluationQuery = period
      ? teacherScoped.or(buildPeriodScope(periodId, period))
      : teacherScoped.eq("academic_year", academicYear);

    const evaluations: EvaluationRow[] = [];
    for (let offset = 0; ; offset += 1000) {
      const { data: page, error: evalError } = await evaluationQuery
        .order("eval_date", { ascending: true }).order("id", { ascending: true })
        .range(offset, offset + 999);
      if (evalError) throw evalError;
      evaluations.push(...((page || []) as unknown as EvaluationRow[]));
      if ((page || []).length < 1000) break;
    }
    const evaluationIds = uniqueStrings(evaluations.map((ev) => ev.id));

    const { scores, publishedEvaluationIds, workingEvaluationIds } =
      await loadRegisterScores(srv, evaluations, canPublish);
    const recoveredStudents = await includeStudentsReferencedByScores(srv, rosterMap, scores);
    const roster = Array.from(rosterMap.values()).sort((a, b) =>
      a.full_name.localeCompare(b.full_name, "fr", {
        sensitivity: "base",
        numeric: true,
      }),
    );

    const componentIds = uniqueStrings(evaluations.map((ev) => ev.subject_component_id));
    const componentLabels = new Map<string, string>();
    if (componentIds.length) {
      const { data: componentRows, error: componentError } = await srv
        .from("grade_subject_components")
        .select("id,label,short_label")
        .in("id", componentIds);
      if (componentError) throw componentError;

      for (const row of componentRows || []) {
        componentLabels.set(
          String((row as any).id),
          String((row as any).short_label || (row as any).label || ""),
        );
      }
    }

    const { data: componentsRaw, error: componentsError } = await srv
      .from("grade_subject_components")
      .select("id,label,short_label,coeff_in_subject,order_index,level,is_active")
      .eq("institution_id", institutionId)
      .eq("subject_id", subject.globalId)
      .eq("is_active", true)
      .order("order_index", { ascending: true });
    if (componentsError) throw componentsError;
    const classLevelCode = getClassLevelCode(classRow);
    const componentContext = await loadClassComponentContext(srv, institutionId, classRow, subject.globalId);
    if (componentContext === "invalid") return bad("CLASS_SUBJECT_PROGRAM_INVALID", 409);
    const components = componentContext !== "legacy" ? selectProgramComponents(componentsRaw || [], componentContext) : (componentsRaw || []).filter((row: any) => {
      const componentLevel = String(row?.level || "").trim();
      return !componentLevel || componentLevel === classLevelCode;
    });

    const locks = await readLocks(srv, evaluationIds);
    const legacyPeriodEvaluations = evaluations.filter((ev) => !ev.grading_period_id).length;
    // Un seul accès léger pour l'en-tête du PDF ; toutes les notes proviennent du registre déjà chargé.
    const { data: institution } = await srv
      .from("institutions")
      .select("name,settings_json")
      .eq("id", institutionId)
      .maybeSingle();

    const official = await readRegisterOfficialAverages(req, classId, academicYear, period, subject.globalId);
    const teachersById = new Map<string, string>();
    const evaluationTeacherIds = uniqueStrings(evaluations.map(ev => ev.teacher_id));
    for (const part of chunks(evaluationTeacherIds)) {
      const { data: rows, error } = await srv.from("profiles").select("id,display_name").in("id", part);
      if (error) throw error;
      for (const row of rows || []) teachersById.set(String(row.id), String(row.display_name || "Enseignant"));
    }

    return json({
      ok: true,
      can_publish: canPublish && Boolean(institution) && !usesDirectGradePublication(institution?.settings_json),
      can_republish: canPublish && Boolean(institution),
      official_averages: official.averages,
      official_average_status: official.status,
      institution_name: String(institution?.name || "").trim() || null,
      meta: {
        subject_ids_used: subject.ids,
        evaluations_count: evaluations.length,
        published_evaluations_count: publishedEvaluationIds.length,
        working_evaluations_count: workingEvaluationIds.length,
        legacy_period_evaluations_count: legacyPeriodEvaluations,
        recovered_students_from_scores: recoveredStudents,
        education_scope: {
          education_type: normalizeClassEducationType(classRow),
          formation_code: classRow.formation_code || null,
          formation_level_code: classRow.formation_level_code || null,
          class_id: classRow.id,
        },
      },
      class: {
        id: classRow.id,
        label: classRow.label || "Classe",
        level: classLevelCode || null,
        education_type: normalizeClassEducationType(classRow),
        formation_code: classRow.formation_code || null,
        formation_level_code: classRow.formation_level_code || null,
        academic_year: classRow.academic_year || null,
      },
      period,
      subject: {
        id: subject.globalId,
        raw_id: rawSubjectId,
        ids_used: subject.ids,
        label: displaySubjectLabel(subject.globalId, subject.label || "Matière"),
      },
      teacher_id: teacherId,
      roster,
      evaluations: evaluations.map((ev, index) => ({
        ...ev,
        teacher_name: teachersById.get(String(ev.teacher_id || "")) || null,
        scale: primaryTitleScale(ev.title) ?? ev.scale,
        column_label: `Note ${index + 1}`,
        component_label: ev.subject_component_id
          ? componentLabels.get(ev.subject_component_id) || null
          : null,
        is_locked: locks.get(ev.id) === true,
        editable: isEvaluationEditable(ev, locks.get(ev.id) === true, canPublish),
      })),
      scores,
      components,
    });
  } catch (error: any) {
    console.error("[admin/grades/register] GET", error);
    return bad(error?.message || "REGISTER_LOAD_FAILED", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return auth.response;

    const { srv, userId, institutionId } = auth.ctx;
    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || "").trim();

    if (action === "publish_evaluations") {
      if (!auth.ctx.canPublish) return bad("PUBLICATION_ADMIN_REQUIRED", 403);
      const directPublication = await requiresDirectGradePublication(srv, institutionId);

      const classId = String(body.class_id || "").trim();
      const subjectId = String(body.subject_id || "").trim();
      const teacherId = String(body.teacher_id || "").trim();
      const periodId = String(body.grading_period_id || "").trim();
      const year = String(body.academic_year || "").trim();
      if (!Array.isArray(body.evaluation_ids) || body.evaluation_ids.some((id: unknown) => typeof id !== "string")) {
        return bad("INVALID_EVALUATION_IDS", 400);
      }
      const ids = uniqueStrings(body.evaluation_ids);
      if (!classId || !subjectId || !teacherId || !year || !ids.length || ids.length > 50) {
        return bad("INVALID_PUBLICATION_SCOPE", 400);
      }
      const classRow = await ensureClass(srv, institutionId, classId);
      if (!classRow) return bad("CLASS_NOT_FOUND", 404);
      if (String(classRow.academic_year || "") !== year) return bad("ACADEMIC_YEAR_MISMATCH", 400);
      if (!periodId && !isPrimaryGradeRegisterClass(classRow)) return bad("MISSING_FILTERS", 400);
      const period = periodId ? await ensurePeriod(srv, institutionId, periodId) : null;
      if (periodId && !period) return bad("GRADE_PERIOD_NOT_FOUND", 404);
      if (period?.academic_year && period.academic_year !== year) return bad("ACADEMIC_YEAR_MISMATCH", 400);
      const subject = await resolveSubjectIds(srv, institutionId, subjectId);
      if (!subject.globalId || !subject.ids.length) return bad("SUBJECT_NOT_FOUND", 404);

      // Validate the entire selection before making any official publication.
      const baseQuery = srv.from("grade_evaluations")
        .select("id,class_id,subject_id,teacher_id,grading_period_id,academic_year,eval_date,title,scale,coeff,is_published,publication_status")
        .eq("class_id", classId).in("subject_id", subject.ids).in("id", ids);
      const scoped = teacherId === "__all__" ? baseQuery : baseQuery.eq("teacher_id", teacherId);
      const { data: rows, error: scopeError } = await (period
        ? scoped.or(buildPeriodScope(periodId, period))
        : scoped.eq("academic_year", year));
      if (scopeError) throw scopeError;
      if ((rows || []).length !== ids.length) return bad("EVALUATION_OUTSIDE_REGISTER_SCOPE", 403);
      const selected = (rows || []) as unknown as EvaluationRow[];
      const alreadyPublished = (ev: EvaluationRow) => ev.is_published === true || String(ev.publication_status || "").toLowerCase() === "published";
      const needsCorrection = (ev: EvaluationRow) => alreadyPublished(ev) && ev.publication_status === "changes_requested";
      const pending = selected.filter(ev => !alreadyPublished(ev) || needsCorrection(ev));
      if (directPublication && pending.some(ev => !needsCorrection(ev))) return bad("DIRECT_PUBLICATION_NO_ADMIN_APPROVAL", 403);
      const pendingIds = pending.map(ev => ev.id);
      if (pendingIds.length) {
        const { data: lockRows, error: lockError } = await srv.from("grade_evaluation_locks")
          .select("evaluation_id,is_locked").in("evaluation_id", pendingIds);
        if (lockError) throw lockError;
        if ((lockRows || []).some(row => row.is_locked === true)) return bad("EVALUATION_LOCKED", 423);
      }
      if (pending.some(ev => !["draft", "submitted", "changes_requested"].includes(String(ev.publication_status || "draft").toLowerCase()))) {
        return bad("INVALID_PUBLICATION_STATUS", 409);
      }
      const { scores } = await loadRegisterScores(srv, pending, true);
      const countByEvaluation = new Map<string, number>();
      for (const row of scores) {
        if (row.score !== null && Number.isFinite(row.score)) {
          countByEvaluation.set(row.evaluation_id, (countByEvaluation.get(row.evaluation_id) || 0) + 1);
        }
      }
      const empty = pending.filter(ev => !countByEvaluation.has(ev.id));
      if (empty.length) return bad("EVALUATION_WITHOUT_SCORES", 409, { evaluation_ids: empty.map(ev => ev.id) });

      const results: Array<{ evaluation_id: string; status: "published" | "already_published" | "failed"; error?: string }> = [];
      for (const id of ids) {
        const ev = selected.find(row => row.id === id)!;
        if (alreadyPublished(ev) && !needsCorrection(ev)) {
          results.push({ evaluation_id: id, status: "already_published" });
          continue;
        }
        try {
          const result = await publishEvaluationOfficially({
            evaluationId: id, actorProfileId: userId,
            comment: "Publication administrative depuis le registre des notes",
            forceNewVersion: needsCorrection(ev), queuePush: true,
          });
          if (!result.ok) {
            results.push({ evaluation_id: id, status: "failed", error: result.error });
          } else {
            results.push({ evaluation_id: id, status: result.action === "already_published" ? "already_published" : "published" });
          }
        } catch (error) {
          console.error("[admin/grades/register] publication failed", id, error);
          results.push({ evaluation_id: id, status: "failed", error: "PUBLICATION_FAILED" });
        }
      }
      return json({ ok: true, results, published_count: results.filter(row => row.status === "published").length,
        already_published_count: results.filter(row => row.status === "already_published").length,
        failed_count: results.filter(row => row.status === "failed").length });
    }

    if (action === "create_evaluation") {
      const classId = String(body.class_id || "").trim();
      const rawSubjectId = String(body.subject_id || "").trim();
      const teacherId = String(body.teacher_id || "").trim();
      const periodId = String(body.grading_period_id || "").trim();
      const evalDate = String(body.eval_date || "").trim();
      const evalKind = String(body.eval_kind || "devoir") as EvalKind;
      const scale = Number(body.scale || 20);
      const coeff = Number(body.coeff || 1);
      const componentId = String(body.subject_component_id || "").trim() || null;

      if (!classId || !rawSubjectId || !teacherId || !evalDate) {
        return bad("MISSING_FIELDS", 400);
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(evalDate)) return bad("INVALID_DATE", 400);
      if (!["devoir", "interro_ecrite", "interro_orale"].includes(evalKind)) {
        return bad("INVALID_EVAL_KIND", 400);
      }
      if (![5, 10, 20, 40, 60].includes(scale)) return bad("INVALID_SCALE", 400);
      if (!Number.isFinite(coeff) || coeff <= 0 || coeff > 20) return bad("INVALID_COEFF", 400);

      const classRow = await ensureClass(srv, institutionId, classId);
      if (!classRow) return bad("CLASS_NOT_FOUND", 404);
      if (!periodId && !isPrimaryGradeRegisterClass(classRow)) {
        return bad("MISSING_FIELDS", 400);
      }
      const period = periodId ? await ensurePeriod(srv, institutionId, periodId) : null;
      if (periodId && !period) return bad("GRADE_PERIOD_NOT_FOUND", 404);
      if (
        period?.academic_year &&
        classRow.academic_year &&
        String(period.academic_year) !== String(classRow.academic_year)
      ) {
        return bad("ACADEMIC_YEAR_MISMATCH", 400);
      }
      if (period?.start_date && evalDate < period.start_date) return bad("DATE_OUTSIDE_PERIOD", 400);
      if (period?.end_date && evalDate > period.end_date) return bad("DATE_OUTSIDE_PERIOD", 400);
      if (!period) {
        const yearMatch = String(classRow.academic_year || "").match(/^(\d{4})-(\d{4})$/);
        if (!yearMatch || Number(yearMatch[2]) !== Number(yearMatch[1]) + 1) {
          return bad("INVALID_ACADEMIC_YEAR", 400);
        }
        if (evalDate < `${yearMatch[1]}-08-01` || evalDate > `${yearMatch[2]}-07-31`) {
          return bad("DATE_OUTSIDE_ACADEMIC_YEAR", 400);
        }
      }

      const subject = await resolveSubjectIds(srv, institutionId, rawSubjectId);
      if (!subject.globalId || !subject.ids.length) return bad("SUBJECT_NOT_FOUND", 404);
      const assigned = await ensureTeacherAssignment(
        srv,
        institutionId,
        classId,
        teacherId,
        subject.ids,
      );
      if (!assigned) return bad("TEACHER_NOT_ASSIGNED", 403);

      if (componentId) {
        const { data: component, error: componentError } = await srv
          .from("grade_subject_components")
          .select("id,subject_id,institution_id,is_active,level")
          .eq("id", componentId)
          .eq("institution_id", institutionId)
          .eq("subject_id", subject.globalId)
          .maybeSingle();
        if (componentError) throw componentError;
        if (!component || component.is_active === false) return bad("INVALID_COMPONENT", 400);
        const componentContext = await loadClassComponentContext(srv, institutionId, classRow, subject.globalId);
        if (componentContext !== "legacy") {
          if (componentContext === "invalid" || selectProgramComponents([component], componentContext).length !== 1)
            return bad("COMPONENT_CLASS_CONTEXT_MISMATCH", 400);
        }
        const componentLevel = String(component.level || "").trim();
        if (
          componentContext === "legacy" && componentLevel &&
          componentLevel !== getClassLevelCode(classRow)
        ) {
          return bad("COMPONENT_CLASS_CONTEXT_MISMATCH", 400);
        }
      }

      const { data, error } = await srv
        .from("grade_evaluations")
        .insert({
          class_id: classId,
          subject_id: subject.globalId,
          subject_component_id: componentId,
          grading_period_id: period?.id || null,
          academic_year: period?.academic_year || classRow.academic_year || null,
          teacher_id: teacherId,
          eval_date: evalDate,
          eval_kind: evalKind,
          scale,
          coeff,
          is_published: false,
          published_at: null,
          publication_status: "draft",
          publication_version: 0,
        })
        .select("id")
        .single();

      if (error) throw error;
      return json({ ok: true, evaluation_id: data.id });
    }

    if (action === "save_scores") {
      const evaluationId = String(body.evaluation_id || "").trim();
      const items = Array.isArray(body.items) ? (body.items as ScoreInput[]) : [];
      if (!evaluationId) return bad("MISSING_EVALUATION", 400);

      const { data: evaluation, error: evalError } = await srv
        .from("grade_evaluations")
        .select("id,class_id,title,scale,is_published,publication_status")
        .eq("id", evaluationId)
        .maybeSingle();
      if (evalError) throw evalError;
      if (!evaluation) return bad("EVALUATION_NOT_FOUND", 404);

      const classRow = await ensureClass(srv, institutionId, String(evaluation.class_id));
      if (!classRow) return bad("FORBIDDEN", 403);

      const status = String(evaluation.publication_status || "draft").toLowerCase();
      const published = evaluation.is_published === true || status === "published";
      if (!auth.ctx.canPublish && (published || status === "submitted")) {
        return bad("EVALUATION_READ_ONLY", 423);
      }

      const locks = await readLocks(srv, [evaluationId]);
      if (locks.get(evaluationId) === true) return bad("EVALUATION_LOCKED", 423);

      const { data: enrollmentRows, error: enrollmentError } = await srv
        .from("class_enrollments")
        .select("student_id")
        .eq("class_id", evaluation.class_id);
      if (enrollmentError) throw enrollmentError;
      const allowedStudents = new Set(
        (enrollmentRows || []).map((row: any) => String(row.student_id)),
      );

      const scale = primaryTitleScale(evaluation.title) ?? Number(evaluation.scale || 20);
      const upserts: Array<{
        evaluation_id: string;
        student_id: string;
        score: number;
        comment: null;
        updated_by: string;
      }> = [];
      const deletes: string[] = [];

      for (const item of items) {
        const studentId = String(item?.student_id || "").trim();
        if (!studentId || !allowedStudents.has(studentId)) continue;
        if (item.score === null || item.score === undefined || item.score === ("" as any)) {
          deletes.push(studentId);
          continue;
        }
        const score = Number(item.score);
        if (!Number.isFinite(score) || score < 0 || score > scale) {
          return bad("INVALID_SCORE", 422, { student_id: studentId, scale });
        }
        upserts.push({
          evaluation_id: evaluationId,
          student_id: studentId,
          score: Math.round(score * 100) / 100,
          comment: null,
          updated_by: userId,
        });
      }

      // Never replace an official snapshot with an unrelated or stale working copy.
      if (published && status !== "changes_requested" && (upserts.length || deletes.length)) {
        const [official, working] = await Promise.all([
          srv.from("grade_published_scores").select("student_id,score").eq("evaluation_id", evaluationId).eq("is_current", true),
          srv.from("student_grades").select("student_id,score").eq("evaluation_id", evaluationId),
        ]);
        if (official.error || working.error) return bad("CORRECTION_BASELINE_UNAVAILABLE", 503);
        const signature = (rows: any[]) => JSON.stringify(rows.map(row => [String(row.student_id), row.score == null ? null : Number(row.score)]).sort((a,b) => String(a[0]).localeCompare(String(b[0]))));
        if (!official.data?.length || signature(official.data || []) !== signature(working.data || [])) return bad("CORRECTION_BASELINE_MISMATCH", 409);
      }
      if (published && (upserts.length || deletes.length)) {
        const staged = await stagePublishedEvaluationCorrection({ evaluationId, actorProfileId: userId });
        if (!staged.ok) return bad(staged.error, staged.status);
      }
      if (upserts.length) {
        const { error } = await srv
          .from("student_grades")
          .upsert(upserts, { onConflict: "evaluation_id,student_id" });
        if (error) throw error;
      }

      if (deletes.length) {
        const { error } = await srv
          .from("student_grades")
          .delete()
          .eq("evaluation_id", evaluationId)
          .in("student_id", deletes);
        if (error) throw error;
      }

      return json({
        ok: true,
        evaluation_id: evaluationId,
        upserted: upserts.length,
        deleted: deletes.length,
        correction_pending: published && Boolean(upserts.length || deletes.length),
      });
    }

    return bad("UNSUPPORTED_ACTION", 400);
  } catch (error: any) {
    console.error("[admin/grades/register] POST", error);
    return bad(error?.message || "REGISTER_WRITE_FAILED", 500);
  }
}
