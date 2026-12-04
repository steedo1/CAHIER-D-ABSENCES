import { overlayDirectConductSubjects } from "@/lib/server/direct-conduct-subject-averages";
import { directConductSource, directConductAttendance } from "@/lib/manual-conduct-absences";
import { deductManualSanctions, MANUAL_ABSENCE_REASON_PREFIX, manualConductForRange, parseManualAbsenceReason } from "@/lib/manual-conduct-absences";
//src/app/api/conduite/averages/route.ts
import { NextRequest, NextResponse } from "next/server";
import { educatorNeedsAssignedClasses, educatorAssignmentCoversClass, loadEducatorAssignments } from "@/lib/auth/educator-class-scope";
import { requireInstitutionAccess } from "../../_helpers/institutionAccess";
import { getSupabaseServiceClient } from "@/lib/supabaseAdmin";

/* ───────── Réglages par défaut + loader depuis conduct_settings ───────── */

const clamp = (n: number, min: number, max: number) =>
  Math.max(min, Math.min(max, n));

type LatenessMode = "ignore" | "as_hours" | "direct_points";

type ConductSettings = {
  rubric_max: {
    assiduite: number;
    tenue: number;
    moralite: number;
    discipline: number;
  };
  rules: {
    assiduite: {
      penalty_per_hour: number;
      max_hours_before_zero: number;
      note_after_threshold: number;
      lateness_mode: LatenessMode;
      lateness_minutes_per_absent_hour: number;
      lateness_points_per_late: number;
    };
    tenue: {
      warning_penalty: number;
    };
    moralite: {
      event_penalty: number;
    };
    discipline: {
      offense_penalty: number;
      council_cap: number;
    };
  };
};

const DEFAULT_CONDUCT_SETTINGS: ConductSettings = {
  rubric_max: { assiduite: 6, tenue: 3, moralite: 4, discipline: 7 },
  rules: {
    assiduite: {
      penalty_per_hour: 0.5,
      max_hours_before_zero: 10,
      note_after_threshold: 0,
      lateness_mode: "as_hours",
      lateness_minutes_per_absent_hour: 60,
      lateness_points_per_late: 0.25,
    },
    tenue: {
      warning_penalty: 0.5,
    },
    moralite: {
      event_penalty: 1,
    },
    discipline: {
      offense_penalty: 1,
      council_cap: 5,
    },
  },
};

const num = (v: unknown, fallback: number): number => {
  // Supabase peut renvoyer un numeric PostgreSQL sous forme de chaîne :
  // conserver les zéros configurés plutôt que les remplacer par les barèmes par défaut.
  if (v === null || v === undefined || v === "") return fallback;
  const value = typeof v === "number" ? v : Number(String(v).replace(",", "."));
  return Number.isFinite(value) && value >= 0 ? value : fallback;
};


type InstitutionMeta = {
  id: string;
  name?: string | null;
  code_unique?: string | null;
  acronym?: string | null;
};

const CSCA_INSTITUTION_IDS = new Set([
  // Sécurité : garde-fou pour la base actuelle du Cours Secondaire Catholique d'Aboisso.
  "ee34ab2a-8033-4e0b-acf0-05979cce1697",
]);

function normalizePolicyToken(value?: string | null): string {
  return String(value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .trim();
}

function isCSCAInstitution(meta: InstitutionMeta | null | undefined): boolean {
  if (!meta) return false;
  const id = String(meta.id || "").trim();
  if (CSCA_INSTITUTION_IDS.has(id)) return true;

  const name = normalizePolicyToken(meta.name);
  const code = normalizePolicyToken(meta.code_unique);
  const acronym = normalizePolicyToken(meta.acronym);
  const all = `${name} ${code} ${acronym}`;

  return (
    acronym === "csca" ||
    code === "csca" ||
    all.includes("csca") ||
    (name.includes("courssecondairecatholique") && name.includes("aboisso"))
  );
}

function isCSCALatinOrReligionLabel(value?: string | null): boolean {
  const compact = normalizePolicyToken(value);
  if (!compact) return false;
  return (
    compact.includes("latin") ||
    compact.includes("religion") ||
    compact.includes("religieux") ||
    compact === "reg" ||
    compact === "rel"
  );
}

function isCSCAConductLabel(value?: string | null): boolean {
  const compact = normalizePolicyToken(value);
  return compact.includes("discipline") || compact.includes("conduite") || compact.includes("conduct");
}

async function loadInstitutionMeta(
  srv: any,
  institution_id: string,
): Promise<InstitutionMeta> {
  try {
    const { data } = await srv
      .from("institutions")
      .select("id,name,code_unique,acronym")
      .eq("id", institution_id)
      .maybeSingle();

    const row = (data || {}) as any;
    return {
      id: String(row.id || institution_id),
      name: row.name ?? null,
      code_unique: row.code_unique ?? null,
      acronym: row.acronym ?? null,
    };
  } catch {
    return { id: institution_id };
  }
}

async function loadCSCAConductResponsible(
  srv: any,
  opts: { institution_id: string; class_id: string },
): Promise<{ id: string | null; name: string | null } | null> {
  try {
    const { data: instSubjects, error: instErr } = await srv
      .from("institution_subjects")
      .select("id, subject_id")
      .eq("institution_id", opts.institution_id);

    if (instErr || !Array.isArray(instSubjects) || instSubjects.length === 0) {
      return null;
    }

    const subjectIds = Array.from(
      new Set(
        (instSubjects as any[])
          .map((row) => String(row.subject_id || ""))
          .filter(Boolean),
      ),
    );

    if (subjectIds.length === 0) return null;

    const { data: subjectsRows, error: subErr } = await srv
      .from("subjects")
      .select("id, name, code")
      .in("id", subjectIds);

    if (subErr || !Array.isArray(subjectsRows) || subjectsRows.length === 0) {
      return null;
    }

    const conductSubjectIds = new Set<string>();
    for (const subject of subjectsRows as any[]) {
      const id = String(subject.id || "");
      const label = `${subject.name || ""} ${subject.code || ""}`;
      if (id && isCSCAConductLabel(label)) conductSubjectIds.add(id);
    }

    if (conductSubjectIds.size === 0) return null;

    const instIds = (instSubjects as any[])
      .filter((row) => conductSubjectIds.has(String(row.subject_id || "")))
      .map((row) => String(row.id || ""))
      .filter(Boolean);

    if (instIds.length === 0) return null;

    const { data: classTeachers, error: ctErr } = await srv
      .from("class_teachers")
      .select("teacher_id, start_date, end_date")
      .eq("institution_id", opts.institution_id)
      .eq("class_id", opts.class_id)
      .in("subject_id", instIds);

    if (ctErr || !Array.isArray(classTeachers) || classTeachers.length === 0) {
      return null;
    }

    const teacherId = String(
      (classTeachers as any[])
        .slice()
        .sort((a, b) => String(b.start_date || "").localeCompare(String(a.start_date || "")))
        .find((row) => !!row.teacher_id)?.teacher_id || "",
    );

    if (!teacherId) return null;

    const { data: profile } = await srv
      .from("profiles")
      .select("id, display_name, email, phone")
      .eq("id", teacherId)
      .maybeSingle();

    const name = String(
      (profile as any)?.display_name ||
        (profile as any)?.email ||
        (profile as any)?.phone ||
        "",
    ).trim();

    return name ? { id: teacherId, name } : { id: teacherId, name: null };
  } catch {
    return null;
  }
}

function mergeConductSubjectPolicies(
  configured: ConductSubjectPolicy[],
  builtin: ConductSubjectPolicy[],
): ConductSubjectPolicy[] {
  const byId = new Map<string, ConductSubjectPolicy>();

  for (const row of [...configured, ...builtin]) {
    const subjectId = String(row.subject_id || "");
    if (!subjectId || byId.has(subjectId)) continue;
    byId.set(subjectId, row);
  }

  return Array.from(byId.values()).sort((a, b) =>
    a.subject_name.localeCompare(b.subject_name, "fr", {
      sensitivity: "base",
      numeric: true,
    }),
  );
}

async function loadCSCABuiltinConductSubjectPolicies(
  srv: any,
  institution_id: string,
): Promise<ConductSubjectPolicy[]> {
  try {
    const { data: instSubjects, error: instErr } = await srv
      .from("institution_subjects")
      .select("subject_id")
      .eq("institution_id", institution_id);

    if (instErr || !Array.isArray(instSubjects) || instSubjects.length === 0) {
      return [];
    }

    const subjectIds = Array.from(
      new Set(
        (instSubjects as any[])
          .map((row) => String(row.subject_id || ""))
          .filter(Boolean),
      ),
    );

    if (subjectIds.length === 0) return [];

    const { data: subjectRows, error: subErr } = await srv
      .from("subjects")
      .select("id, name, code")
      .in("id", subjectIds);

    if (subErr || !Array.isArray(subjectRows) || subjectRows.length === 0) {
      return [];
    }

    return (subjectRows as any[])
      .map((subject) => {
        const subject_id = String(subject.id || "");
        const label = String(subject.name || subject.code || "Matière").trim();
        const key = `${subject.name || ""} ${subject.code || ""}`;
        if (!subject_id || !isCSCALatinOrReligionLabel(key)) return null;
        return {
          subject_id,
          subject_name: label || "Matière",
          conduct_weight: 1,
        } satisfies ConductSubjectPolicy;
      })
      .filter((row): row is ConductSubjectPolicy => !!row);
  } catch {
    return [];
  }
}

async function loadConductSettings(
  srv: any,
  institution_id: string,
): Promise<ConductSettings> {
  try {
    const { data, error } = await srv
      .from("conduct_settings")
      .select(
        `
        assiduite_max,
        tenue_max,
        moralite_max,
        discipline_max,
        points_per_absent_hour,
        absent_hours_zero_threshold,
        absent_hours_note_after_threshold,
        lateness_mode,
        lateness_minutes_per_absent_hour,
        lateness_points_per_late
      `,
      )
      .eq("institution_id", institution_id)
      .maybeSingle();

    if (error || !data) {
      return DEFAULT_CONDUCT_SETTINGS;
    }

    const raw = data as any;

    const modeRaw = String(
      raw.lateness_mode ?? DEFAULT_CONDUCT_SETTINGS.rules.assiduite.lateness_mode,
    )
      .normalize("NFKC")
      .trim()
      .toLowerCase();

    const allowedModes: LatenessMode[] = ["ignore", "as_hours", "direct_points"];
    const lateness_mode: LatenessMode = allowedModes.includes(modeRaw as LatenessMode)
      ? (modeRaw as LatenessMode)
      : DEFAULT_CONDUCT_SETTINGS.rules.assiduite.lateness_mode;

    return {
      rubric_max: {
        assiduite: num(
          raw.assiduite_max,
          DEFAULT_CONDUCT_SETTINGS.rubric_max.assiduite,
        ),
        tenue: num(
          raw.tenue_max,
          DEFAULT_CONDUCT_SETTINGS.rubric_max.tenue,
        ),
        moralite: num(
          raw.moralite_max,
          DEFAULT_CONDUCT_SETTINGS.rubric_max.moralite,
        ),
        discipline: num(
          raw.discipline_max,
          DEFAULT_CONDUCT_SETTINGS.rubric_max.discipline,
        ),
      },
      rules: {
        assiduite: {
          penalty_per_hour: num(
            raw.points_per_absent_hour,
            DEFAULT_CONDUCT_SETTINGS.rules.assiduite.penalty_per_hour,
          ),
          max_hours_before_zero: num(
            raw.absent_hours_zero_threshold,
            DEFAULT_CONDUCT_SETTINGS.rules.assiduite.max_hours_before_zero,
          ),
          note_after_threshold: num(
            raw.absent_hours_note_after_threshold,
            DEFAULT_CONDUCT_SETTINGS.rules.assiduite.note_after_threshold,
          ),
          lateness_mode,
          lateness_minutes_per_absent_hour: num(
            raw.lateness_minutes_per_absent_hour,
            DEFAULT_CONDUCT_SETTINGS.rules.assiduite
              .lateness_minutes_per_absent_hour,
          ),
          lateness_points_per_late: num(
            raw.lateness_points_per_late,
            DEFAULT_CONDUCT_SETTINGS.rules.assiduite.lateness_points_per_late,
          ),
        },
        tenue: {
          warning_penalty:
            DEFAULT_CONDUCT_SETTINGS.rules.tenue.warning_penalty,
        },
        moralite: {
          event_penalty:
            DEFAULT_CONDUCT_SETTINGS.rules.moralite.event_penalty,
        },
        discipline: {
          offense_penalty:
            DEFAULT_CONDUCT_SETTINGS.rules.discipline.offense_penalty,
          council_cap:
            DEFAULT_CONDUCT_SETTINGS.rules.discipline.council_cap,
        },
      },
    };
  } catch {
    return DEFAULT_CONDUCT_SETTINGS;
  }
}

async function loadDefaultSessionMinutes(
  srv: any,
  institution_id: string,
): Promise<number> {
  try {
    const { data, error } = await srv
      .from("institutions")
      .select("default_session_minutes")
      .eq("id", institution_id)
      .maybeSingle();

    if (error || !data) return 60;

    const n = Number((data as any).default_session_minutes);
    if (!Number.isFinite(n) || n <= 0) return 60;

    return n;
  } catch {
    return 60;
  }
}

/* ───────── Helpers temporels + appréciation ───────── */

function startISO(d?: string) {
  return d
    ? new Date(`${d}T00:00:00.000Z`).toISOString()
    : "0001-01-01T00:00:00.000Z";
}

function endISO(d?: string) {
  return d
    ? new Date(`${d}T23:59:59.999Z`).toISOString()
    : "9999-12-31T23:59:59.999Z";
}

function appreciationFromTotal(total: number): string {
  if (total <= 5) return "Blâme";
  if (total < 8) return "Mauvaise conduite";
  if (total < 10) return "Conduite médiocre";
  if (total < 12) return "Conduite passable";
  if (total < 16) return "Bonne conduite";
  if (total < 18) return "Très bonne conduite";
  return "Excellente conduite";
}

type MinutesRec = {
  absenceMinutes: number;
  absenceCount: number;
  totalAbsenceHours: number;
  justifiedAbsenceHours: number;
  tardyMinutes: number;
  tardyCount: number;
};

type ConductOverride = {
  student_id: string;
  override_total: number;
  calculated_total: number | null;
  reason: string | null;
  updated_at: string | null;
  edited_by: string | null;
};

type ConductRubricKey = "assiduite" | "tenue" | "moralite" | "discipline";

type ConductRubricOverride = {
  student_id: string;
  rubric_key: ConductRubricKey;
  override_value: number;
  calculated_value: number | null;
  updated_at: string | null;
  edited_by: string | null;
};

const CONDUCT_RUBRIC_KEYS: ConductRubricKey[] = [
  "assiduite",
  "tenue",
  "moralite",
  "discipline",
];

function isConductRubricKey(value: unknown): value is ConductRubricKey {
  return CONDUCT_RUBRIC_KEYS.includes(String(value) as ConductRubricKey);
}


type InstitutionConductPolicy = {
  mode: "standard" | "conduct_plus_subjects";
  classic_conduct_weight: number;
  missing_subject_strategy: "ignore_missing" | "count_as_zero";
  is_active: boolean;
  display_label: "Conduite" | "Discipline";
  is_csca: boolean;
};

type ConductSubjectPolicy = {
  subject_id: string;
  subject_name: string;
  conduct_weight: number;
};

type ConductPolicyComponent = {
  kind: "classic_conduct" | "subject";
  label: string;
  subject_id: string | null;
  avg20: number | null;
  weight: number;
  included: boolean;
  missing: boolean;
};

type ConductPolicyResult = {
  total: number;
  avg20: number;
  policy_applied: boolean;
  mode: InstitutionConductPolicy["mode"];
  classic_total: number;
  classic_avg20: number;
  components: ConductPolicyComponent[];
};

function clean2(v: any): number | null {
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return Number(n.toFixed(2));
}

function normalizeScoreTo20(score: number, totalMax: number): number {
  const max = Number(totalMax);
  if (!Number.isFinite(max) || max <= 0 || max === 20) {
    return clamp(score, 0, 20);
  }
  return clamp((score * 20) / max, 0, 20);
}

function normalizeScoreFrom20(avg20: number, totalMax: number): number {
  const max = Number(totalMax);
  if (!Number.isFinite(max) || max <= 0 || max === 20) {
    return clamp(avg20, 0, 20);
  }
  return clamp((avg20 * max) / 20, 0, max);
}

async function loadInstitutionConductPolicy(
  srv: any,
  institution_id: string,
): Promise<InstitutionConductPolicy> {
  const fallback: InstitutionConductPolicy = {
    mode: "standard",
    classic_conduct_weight: 1,
    missing_subject_strategy: "ignore_missing",
    is_active: false,
    display_label: "Conduite",
    is_csca: false,
  };

  try {
    const { data, error } = await srv
      .from("institution_conduct_policies")
      .select(
        "mode, classic_conduct_weight, missing_subject_strategy, is_active",
      )
      .eq("institution_id", institution_id)
      .maybeSingle();

    if (error || !data || (data as any).is_active === false) return fallback;

    const modeRaw = String((data as any).mode || "standard");
    const mode: InstitutionConductPolicy["mode"] =
      modeRaw === "conduct_plus_subjects" ? "conduct_plus_subjects" : "standard";

    const strategyRaw = String(
      (data as any).missing_subject_strategy || "ignore_missing",
    );
    const missing_subject_strategy: InstitutionConductPolicy["missing_subject_strategy"] =
      strategyRaw === "count_as_zero" ? "count_as_zero" : "ignore_missing";

    const weight = Number((data as any).classic_conduct_weight ?? 1);

    return {
      mode,
      classic_conduct_weight:
        Number.isFinite(weight) && weight >= 0 ? weight : 1,
      missing_subject_strategy,
      is_active: true,
      display_label: "Conduite",
      is_csca: false,
    };
  } catch {
    return fallback;
  }
}

async function loadConductSubjectPolicies(
  srv: any,
  institution_id: string,
): Promise<ConductSubjectPolicy[]> {
  try {
    const { data, error } = await srv
      .from("institution_subject_grade_policies")
      .select("subject_id, conduct_weight, include_in_conduct_average, is_active")
      .eq("institution_id", institution_id)
      .eq("include_in_conduct_average", true)
      .eq("is_active", true);

    if (error || !Array.isArray(data) || data.length === 0) return [];

    const rows = (data as any[])
      .map((row) => ({
        subject_id: String(row.subject_id || ""),
        conduct_weight: Number(row.conduct_weight ?? 1),
      }))
      .filter((row) => !!row.subject_id);

    const subjectIds = Array.from(new Set(rows.map((row) => row.subject_id)));
    const nameBySubject = new Map<string, string>();

    if (subjectIds.length > 0) {
      const { data: subjectRows } = await srv
        .from("subjects")
        .select("id, name, code")
        .in("id", subjectIds);

      for (const s of (subjectRows || []) as any[]) {
        const id = String(s.id || "");
        const label = String(s.name || s.code || "Matière").trim();
        if (id) nameBySubject.set(id, label || "Matière");
      }
    }

    return rows.map((row) => ({
      subject_id: row.subject_id,
      subject_name: nameBySubject.get(row.subject_id) || "Matière",
      conduct_weight:
        Number.isFinite(row.conduct_weight) && row.conduct_weight >= 0
          ? row.conduct_weight
          : 1,
    }));
  } catch {
    return [];
  }
}

async function loadSubjectAveragesForConductPolicy(
  srv: any,
  opts: {
    class_id: string;
    subject_ids: string[];
    student_ids: string[];
    from: string;
    to: string;
  },
): Promise<Map<string, Map<string, number>>> {
  const out = new Map<string, Map<string, number>>();

  const subjectIds = Array.from(new Set(opts.subject_ids.filter(Boolean)));
  const studentIds = Array.from(new Set(opts.student_ids.filter(Boolean)));

  if (!opts.class_id || subjectIds.length === 0 || studentIds.length === 0) {
    return out;
  }

  try {
    let evalQuery = srv
      .from("grade_evaluations")
      .select("id, subject_id, scale, coeff, eval_date, is_published")
      .eq("class_id", opts.class_id)
      .eq("is_published", true)
      .in("subject_id", subjectIds);

    if (opts.from) evalQuery = evalQuery.gte("eval_date", opts.from);
    if (opts.to) evalQuery = evalQuery.lte("eval_date", opts.to);

    const { data: evalRows, error: evalErr } = await evalQuery;
    if (evalErr || !Array.isArray(evalRows) || evalRows.length === 0) return out;

    const evalById = new Map<
      string,
      { subject_id: string; scale: number; coeff: number }
    >();

    for (const ev of evalRows as any[]) {
      const id = String(ev.id || "");
      const subject_id = String(ev.subject_id || "");
      if (!id || !subject_id) continue;

      const scaleRaw = Number(ev.scale ?? 20);
      const coeffRaw = Number(ev.coeff ?? 1);

      evalById.set(id, {
        subject_id,
        scale: Number.isFinite(scaleRaw) && scaleRaw > 0 ? scaleRaw : 20,
        coeff: Number.isFinite(coeffRaw) && coeffRaw > 0 ? coeffRaw : 1,
      });
    }

    const evalIds = Array.from(evalById.keys());
    if (evalIds.length === 0) return out;

    /*
     * Point crucial CSCA : la conduite composite doit utiliser exactement
     * les mêmes notes officielles que le bulletin. On ne lit donc pas
     * student_grades ici, car cette table peut contenir des notes brouillon
     * ou non publiées. La source officielle est la vue utilisée pour les
     * bulletins.
     */
    const { data: scoreRows, error: scoreErr } = await srv
      .from("v_grade_scores_official_for_reports")
      .select("evaluation_id, student_id, score")
      .in("evaluation_id", evalIds)
      .in("student_id", studentIds);

    if (scoreErr || !Array.isArray(scoreRows) || scoreRows.length === 0) {
      return out;
    }

    const acc = new Map<string, { sum: number; coeff: number }>();

    for (const grade of scoreRows as any[]) {
      const evaluationId = String(grade.evaluation_id || "");
      const studentId = String(grade.student_id || "");
      const ev = evalById.get(evaluationId);
      if (!ev || !studentId) continue;

      if (grade.score === null || grade.score === undefined) continue;
      const score = Number(grade.score);
      if (!Number.isFinite(score)) continue;

      const mark20 = clamp((score * 20) / ev.scale, 0, 20);
      const key = `${ev.subject_id}|${studentId}`;
      const cur = acc.get(key) || { sum: 0, coeff: 0 };
      cur.sum += mark20 * ev.coeff;
      cur.coeff += ev.coeff;
      acc.set(key, cur);
    }

    for (const [key, value] of acc.entries()) {
      if (!value.coeff) continue;
      const [subjectId, studentId] = key.split("|");
      if (!subjectId || !studentId) continue;

      const avg = clean2(value.sum / value.coeff);
      if (avg === null) continue;

      const byStudent = out.get(subjectId) || new Map<string, number>();
      byStudent.set(studentId, avg);
      out.set(subjectId, byStudent);
    }

    return out;
  } catch {
    return out;
  }
}

function applyInstitutionConductPolicyToStudent(opts: {
  student_id: string;
  classic_total: number;
  total_max: number;
  conduct_policy: InstitutionConductPolicy;
  subject_policies: ConductSubjectPolicy[];
  subject_averages: Map<string, Map<string, number>>;
}): ConductPolicyResult {
  const classicTotal = clean2(opts.classic_total) ?? 0;
  const classicAvg20 = clean2(normalizeScoreTo20(classicTotal, opts.total_max)) ?? 0;

  const classicWeight = Math.max(
    0,
    Number(opts.conduct_policy.classic_conduct_weight ?? 1),
  );

  const components: ConductPolicyComponent[] = [
    {
      kind: "classic_conduct",
      label: opts.conduct_policy.display_label || "Conduite",
      subject_id: null,
      avg20: classicAvg20,
      weight: classicWeight,
      included: classicWeight > 0,
      missing: false,
    },
  ];

  if (
    opts.conduct_policy.mode !== "conduct_plus_subjects" ||
    opts.subject_policies.length === 0
  ) {
    return {
      total: classicTotal,
      avg20: classicAvg20,
      policy_applied: false,
      mode: opts.conduct_policy.mode,
      classic_total: classicTotal,
      classic_avg20: classicAvg20,
      components,
    };
  }

  let weightedSum = classicWeight > 0 ? classicAvg20 * classicWeight : 0;
  let totalWeight = classicWeight > 0 ? classicWeight : 0;

  for (const subjectPolicy of opts.subject_policies) {
    const weight = Math.max(0, Number(subjectPolicy.conduct_weight ?? 1));
    const rawAvg = opts.subject_averages
      .get(subjectPolicy.subject_id)
      ?.get(opts.student_id);

    const hasAvg = typeof rawAvg === "number" && Number.isFinite(rawAvg);
    const shouldCountMissing =
      opts.conduct_policy.missing_subject_strategy === "count_as_zero";

    const included = weight > 0 && (hasAvg || shouldCountMissing);
    const avg20 = hasAvg ? clamp(rawAvg, 0, 20) : shouldCountMissing ? 0 : null;

    components.push({
      kind: "subject",
      label: subjectPolicy.subject_name,
      subject_id: subjectPolicy.subject_id,
      avg20: avg20 === null ? null : clean2(avg20),
      weight,
      included,
      missing: !hasAvg,
    });

    if (included && avg20 !== null) {
      weightedSum += avg20 * weight;
      totalWeight += weight;
    }
  }

  if (totalWeight <= 0) {
    return {
      total: classicTotal,
      avg20: classicAvg20,
      policy_applied: false,
      mode: opts.conduct_policy.mode,
      classic_total: classicTotal,
      classic_avg20: classicAvg20,
      components,
    };
  }

  const finalAvg20 = clean2(weightedSum / totalWeight) ?? classicAvg20;
  const finalTotal =
    clean2(normalizeScoreFrom20(finalAvg20, opts.total_max)) ?? classicTotal;

  return {
    total: finalTotal,
    avg20: finalAvg20,
    policy_applied: true,
    mode: opts.conduct_policy.mode,
    classic_total: classicTotal,
    classic_avg20: classicAvg20,
    components,
  };
}

export async function GET(req: NextRequest) {
  const access = await requireInstitutionAccess({
    allowedRoles: ["admin", "super_admin", "educator", "founder", "file_correspondent", "finance_manager"],
  });
  if ("error" in access) return access.error;
  const { srv, institutionId: institution_id } = access;
  const educatorScoped = educatorNeedsAssignedClasses(access.roles);

  const { searchParams } = new URL(req.url);

  const class_id = String(searchParams.get("class_id") || "");
  const from = searchParams.get("from") || "";
  const to = searchParams.get("to") || "";

  // ✅ Nouveaux paramètres, sans casser l’ancien fonctionnement.
  // Si la page ne les envoie pas encore, on garde le calcul automatique classique.
  const academic_year = String(searchParams.get("academic_year") || "").trim();
  const period_code = String(
    searchParams.get("period_code") || searchParams.get("period") || "",
  ).trim();


  if (!class_id) {
    return NextResponse.json({ error: "class_id_required" }, { status: 400 });
  }

  const institutionMeta = await loadInstitutionMeta(srv, institution_id);
  const isCSCA = isCSCAInstitution(institutionMeta);

  // Classe
  const { data: cls, error: clsErr } = await srv
    .from("classes")
    .select("id,label,institution_id,academic_year,level,education_type")
    .eq("id", class_id)
    .maybeSingle();

  if (clsErr) {
    return NextResponse.json({ error: clsErr.message }, { status: 400 });
  }

  if (!cls || (cls as any).institution_id !== institution_id) {
    return NextResponse.json({ error: "invalid_class" }, { status: 400 });
  }

  if (educatorScoped) {
    try {
      const assignments = await loadEducatorAssignments(srv, institution_id, access.user.id);
      if (!educatorAssignmentCoversClass(cls, assignments)) {
        return NextResponse.json({ error: "educator_class_forbidden" }, { status: 403 });
      }
    } catch {
      return NextResponse.json({ error: "educator_class_scope_unavailable" }, { status: 503 });
    }
  }

  // Chargement des réglages de conduite
  const conductSettings = await loadConductSettings(srv, institution_id);
  const RUBRIC_MAX = conductSettings.rubric_max;

  const totalMax =
    RUBRIC_MAX.assiduite +
    RUBRIC_MAX.tenue +
    RUBRIC_MAX.moralite +
    RUBRIC_MAX.discipline;

  // Durée de séance
  const defaultSessionMinutes = await loadDefaultSessionMinutes(
    srv,
    institution_id,
  );

  // ───────────────── Roster ─────────────────
  // Les dates de calcul ne définissent pas l'effectif de la classe.
  // Pour une période terminée, conserver l'effectif à sa clôture.
  // Pour une période en cours (ou future), afficher l'effectif d'aujourd'hui.
  // Une inscription clôturée à cette date n'est plus active : lors d'un
  // transfert, l'ancienne classe ne doit pas afficher l'élève.
  const today = new Date().toISOString().slice(0, 10);
  const rosterDate = /^\d{4}-\d{2}-\d{2}$/.test(to) && to < today ? to : today;

  const { data: enroll, error: eErr } = await srv
    .from("class_enrollments")
    .select(
      `student_id, start_date, end_date, students:student_id ( id, first_name, last_name )`,
    )
    .eq("class_id", class_id)
    .eq("institution_id", institution_id)
    .lte("start_date", rosterDate)
    .or(`end_date.gt.${rosterDate},end_date.is.null`);

  if (eErr) {
    return NextResponse.json({ error: eErr.message }, { status: 400 });
  }

  const rosterByStudent = new Map<string, { student_id: string; full_name: string; last_name: string; first_name: string }>();
  for (const r of enroll ?? []) {
    const s = (r as any).students;
    if (!s?.id || rosterByStudent.has(s.id)) continue;
    rosterByStudent.set(s.id, {
      student_id: s.id,
      last_name: String(s.last_name ?? "").trim(),
      first_name: String(s.first_name ?? "").trim(),
      full_name: `${String(s.last_name ?? "").trim()} ${String(s.first_name ?? "").trim()}`.trim() || "—",
    });
  }
  const nameCollator = new Intl.Collator("fr", { sensitivity: "base", numeric: true });
  const roster = Array.from(rosterByStudent.values()).sort((a, b) =>
    nameCollator.compare(a.last_name, b.last_name) ||
    nameCollator.compare(a.first_name, b.first_name) ||
    a.student_id.localeCompare(b.student_id),
  );

  const studentIds = roster
    .map((r) => r.student_id)
    .filter((id): id is string => !!id);


  // ───────────────── Politique spéciale de conduite par établissement ─────────────────
  // CSCA : la conduite classique des autres établissements s'affiche comme DISCIPLINE,
  // puis la moyenne finale de conduite est composée avec Latin et Religion.
  // Hors CSCA, l'ancien comportement reste strictement inchangé.
  let conductPolicy = await loadInstitutionConductPolicy(srv, institution_id);

  if (isCSCA) {
    conductPolicy = {
      ...conductPolicy,
      mode: "conduct_plus_subjects",
      classic_conduct_weight: 1,
      missing_subject_strategy: "ignore_missing",
      is_active: true,
      display_label: "Discipline",
      is_csca: true,
    };
  }

  const cscaConductResponsible = isCSCA
    ? await loadCSCAConductResponsible(srv, { institution_id, class_id })
    : null;

  let conductSubjectPolicies: ConductSubjectPolicy[] = [];
  if (conductPolicy.mode === "conduct_plus_subjects") {
    const configuredPolicies = await loadConductSubjectPolicies(srv, institution_id);
    const cscaBuiltinPolicies = isCSCA
      ? await loadCSCABuiltinConductSubjectPolicies(srv, institution_id)
      : [];

    conductSubjectPolicies = isCSCA
      ? mergeConductSubjectPolicies(
          configuredPolicies.filter((p) =>
            isCSCALatinOrReligionLabel(`${p.subject_name || ""} ${p.subject_id || ""}`),
          ),
          cscaBuiltinPolicies,
        )
      : configuredPolicies;
  }

  const conductSubjectAverageBySubject =
    conductPolicy.mode === "conduct_plus_subjects" && conductSubjectPolicies.length > 0
      ? await loadSubjectAveragesForConductPolicy(srv, {
          class_id,
          subject_ids: conductSubjectPolicies.map((p) => p.subject_id),
          student_ids: studentIds,
          from,
          to,
        })
      : new Map<string, Map<string, number>>();

  if (conductPolicy.mode === "conduct_plus_subjects") {
    try {
      await overlayDirectConductSubjects(srv, conductSubjectAverageBySubject, {
        institutionId: institution_id, classId: class_id,
        academicYear: academic_year || String(cls.academic_year || ""), periodCode: period_code,
        from, to, subjectIds: conductSubjectPolicies.map(row => row.subject_id), studentIds,
      });
    } catch { return NextResponse.json({ error: "conduct_sources_read_failed" }, { status: 503 }); }
  }

  // ✅ Total officiel affiché/modifiable.
  // En mode standard, il suit le total des rubriques.
  // En mode conduite composite (CSCA : Discipline + Religion + Latin), la moyenne officielle
  // est toujours une moyenne sur /20.
  const officialTotalMax =
    conductPolicy.mode === "conduct_plus_subjects" ? 20 : totalMax;

  // ───────────────── Corrections officielles admin ─────────────────
  //
  // ✅ Une correction n’est appliquée que si elle est clairement rattachée à :
  // institution + classe + élève + année scolaire + période.
  //
  // ✅ Si academic_year / period_code ne sont pas encore envoyés,
  // aucun override n’est appliqué : l’ancien comportement reste intact.
  const overridesByStudent = new Map<string, ConductOverride>();

  if (academic_year && period_code && studentIds.length > 0) {
    try {
      const { data: overrideRows, error: overrideErr } = await srv
        .from("conduct_average_overrides")
        .select(
          `
          student_id,
          override_total,
          calculated_total,
          reason,
          updated_at,
          edited_by
        `,
        )
        .eq("institution_id", institution_id)
        .eq("class_id", class_id)
        .eq("academic_year", academic_year)
        .eq("period_code", period_code)
        .in("student_id", studentIds);

      if (overrideErr) return NextResponse.json({ error: "conduct_sources_read_failed" }, { status: 503 });
      if (Array.isArray(overrideRows)) {
        for (const row of overrideRows as any[]) {
          const sid = String(row.student_id || "");
          const overrideTotal = Number(row.override_total);

          if (!sid || !Number.isFinite(overrideTotal)) continue;

          overridesByStudent.set(sid, {
            student_id: sid,
            override_total: Number(overrideTotal.toFixed(2)),
            calculated_total:
              row.calculated_total === null || row.calculated_total === undefined
                ? null
                : Number(row.calculated_total),
            reason: row.reason ?? null,
            updated_at: row.updated_at ?? null,
            edited_by: row.edited_by ?? null,
          });
        }
      }
    } catch {
      return NextResponse.json({ error: "conduct_sources_read_failed" }, { status: 503 });
    }
  }

  // ───────────────── Corrections officielles par rubrique ─────────────────
  //
  // Nouveau fonctionnement privilégié : l'administration modifie Assiduité,
  // Tenue, Moralité ou Discipline. Ces valeurs remplacent les rubriques
  // calculées, puis la conduite classique et la conduite finale sont recalculées.
  const rubricOverridesByStudent = new Map<
    string,
    Partial<Record<ConductRubricKey, ConductRubricOverride>>
  >();

  if (academic_year && period_code && studentIds.length > 0) {
    try {
      const { data: rubricRows, error: rubricErr } = await srv
        .from("conduct_rubric_overrides")
        .select(
          `
          student_id,
          rubric_key,
          override_value,
          calculated_value,
          updated_at,
          edited_by
        `,
        )
        .eq("institution_id", institution_id)
        .eq("class_id", class_id)
        .eq("academic_year", academic_year)
        .eq("period_code", period_code)
        .in("student_id", studentIds);

      if (!rubricErr && Array.isArray(rubricRows)) {
        for (const row of rubricRows as any[]) {
          const sid = String(row.student_id || "");
          const keyRaw = row.rubric_key;
          const overrideValue = Number(row.override_value);

          if (!sid || !isConductRubricKey(keyRaw) || !Number.isFinite(overrideValue)) {
            continue;
          }

          const current = rubricOverridesByStudent.get(sid) || {};
          current[keyRaw] = {
            student_id: sid,
            rubric_key: keyRaw,
            override_value: Number(overrideValue.toFixed(2)),
            calculated_value:
              row.calculated_value === null || row.calculated_value === undefined
                ? null
                : Number(row.calculated_value),
            updated_at: row.updated_at ?? null,
            edited_by: row.edited_by ?? null,
          };
          rubricOverridesByStudent.set(sid, current);
        }
      }
    } catch {
      // Sécurité : si la table n'existe pas encore, on garde l'ancien calcul.
    }
  }

  const manualHoursByStudent = new Map<string, number>();
  const manualSanctionsByStudent = new Map<string, number>();
  for (const [studentId, row] of overridesByStudent) {
    const source = parseManualAbsenceReason(row.reason);
    if (source) {
      if (!source.useDigitalAbsences) manualHoursByStudent.set(studentId, source.hours);
      manualSanctionsByStudent.set(studentId, source.sanctionPoints ?? 0);
    }
  }
  // Date-only consultation can use the period totals; ordinary fixed-grade corrections still require a period.
  if ((!academic_year || !period_code) && studentIds.length) {
    let query = srv.from("conduct_average_overrides")
      .select("student_id,reason,period_code,from_date,to_date,updated_at")
      .eq("institution_id", institution_id).eq("class_id", class_id)
      .like("reason", `${MANUAL_ABSENCE_REASON_PREFIX}%`).in("student_id", studentIds);
    const sourceYear = academic_year || String((cls as any).academic_year || "");
    if (sourceYear) query = query.eq("academic_year", sourceYear);
    const { data: sources, error: sourceError } = await query;
    if (sourceError) return NextResponse.json({ error: "manual_absences_read_failed" }, { status: 503 });
    for (const studentId of studentIds) {
      const source = manualConductForRange((sources || []).filter(row => row.student_id === studentId), from, to);
      if (source !== null) {
        if (source.hours !== null) manualHoursByStudent.set(studentId, source.hours);
        manualSanctionsByStudent.set(studentId, source.sanctionPoints);
      }
    }
  }

  // Minutes d'absences + retards via route centralisée
  const minutesMap = new Map<string, MinutesRec>();

  try {
    const url = new URL("/api/admin/absences/by-class", req.url);
    url.searchParams.set("class_id", class_id);
    if (from) url.searchParams.set("from", from);
    if (to) url.searchParams.set("to", to);
    url.searchParams.set("unjustified", "1");

    const cookie = req.headers.get("cookie");

    const r = await fetch(url.toString(), {
      headers: cookie ? { cookie } : undefined,
      cache: "no-store",
    });

    const j = await r.json().catch(() => ({}));

    if (r.ok && Array.isArray(j.items)) {
      for (const it of j.items) {
        const abs = Number((it as any).absence_minutes ?? 0);
        const absCount = Number((it as any).absence_count ?? 0);
        const totalHours = Number((it as any).absence_total_hours ?? absCount);
        const justifiedHours = Number((it as any).absence_justified_hours ?? 0);
        const tar = Number((it as any).tardy_minutes ?? 0);
        const tardyCount = Number((it as any).tardy_count ?? 0);
        const sid = String((it as any).student_id);

        if (!sid) continue;

        minutesMap.set(sid, {
          absenceMinutes: Number.isFinite(abs) ? abs : 0,
          absenceCount: Number.isFinite(absCount) ? absCount : 0,
          totalAbsenceHours: Number.isFinite(totalHours) ? totalHours : 0,
          justifiedAbsenceHours: Number.isFinite(justifiedHours) ? justifiedHours : 0,
          tardyMinutes: Number.isFinite(tar) ? tar : 0,
          tardyCount: Number.isFinite(tardyCount) ? tardyCount : 0,
        });
      }
    }
  } catch {
    /* silencieux */
  }

  // Évènements
  type Ev = {
    student_id: string;
    rubric: "assiduite" | "tenue" | "moralite" | "discipline";
    event_type:
      | "uniform_warning"
      | "cheating"
      | "alcohol_or_drug"
      | "discipline_warning"
      | "discipline_offense"
      | "discipline_council";
    occurred_at: string;
  };

  let events: Ev[] = [];

  try {
    let q = srv
      .from("conduct_events")
      .select("student_id,rubric,event_type,occurred_at")
      .eq("institution_id", institution_id)
      .eq("class_id", class_id);

    if (from) q = q.gte("occurred_at", startISO(from));
    if (to) q = q.lte("occurred_at", endISO(to));

    const { data: ev } = await q;
    events = (ev ?? []) as Ev[];
  } catch {
    events = [];
  }

  const byStudent = new Map<string, Ev[]>();

  for (const ev of events) {
    const arr = byStudent.get(ev.student_id) ?? [];
    arr.push(ev);
    byStudent.set(ev.student_id, arr);
  }

  for (const [, arr] of byStudent) {
    arr.sort((a, b) => a.occurred_at.localeCompare(b.occurred_at));
  }

  // Pénalités libres
  type Pen = {
    student_id: string;
    rubric: "tenue" | "moralite" | "discipline";
    points: number;
    occurred_at: string;
  };

  let penalties: Pen[] = [];

  try {
    let qpen = srv
      .from("conduct_penalties")
      .select("student_id,rubric,points,occurred_at")
      .eq("institution_id", institution_id)
      .eq("class_id", class_id);

    if (from) qpen = qpen.gte("occurred_at", startISO(from));
    if (to) qpen = qpen.lte("occurred_at", endISO(to));

    const { data: pen } = await qpen;

    const raw = (pen || []) as Array<{
      student_id: string;
      rubric: string;
      points: number;
      occurred_at: string;
    }>;

    penalties = raw
      .filter(
        (p) =>
          p.rubric === "tenue" ||
          p.rubric === "moralite" ||
          p.rubric === "discipline",
      )
      .map((p) => ({
        student_id: p.student_id,
        rubric: p.rubric as Pen["rubric"],
        points: Number(p.points || 0),
        occurred_at: p.occurred_at,
      }));
  } catch {
    penalties = [];
  }

  const penByStudent = new Map<
    string,
    { tenue: number; moralite: number; discipline: number }
  >();

  for (const p of penalties) {
    const cur =
      penByStudent.get(p.student_id) || {
        tenue: 0,
        moralite: 0,
        discipline: 0,
      };

    (cur as any)[p.rubric] =
      Number((cur as any)[p.rubric] || 0) + Number(p.points || 0);

    penByStudent.set(p.student_id, cur);
  }

  // Calcul par élève
  const items = roster
    .map(({ student_id, full_name }) => {
      const evs = byStudent.get(student_id) ?? [];

      const minutesRec = minutesMap.get(student_id) || {
        absenceMinutes: 0,
        absenceCount: 0,
        totalAbsenceHours: 0,
        justifiedAbsenceHours: 0,
        tardyMinutes: 0,
        tardyCount: 0,
      };

      const manualAbsences = parseManualAbsenceReason(overridesByStudent.get(student_id)?.reason);
      const manualHours = manualHoursByStudent.get(student_id);
      const manualSanctions = manualSanctionsByStudent.get(student_id) ?? 0;
      const absenceMinutes = manualHours !== undefined ? manualHours * 60 : Number(minutesRec.absenceMinutes || 0);
      const absenceCount = manualHours !== undefined ? manualHours : Number(minutesRec.absenceCount || 0);
      const tardyMinutes = Number(minutesRec.tardyMinutes || 0);
      const tardyCount = Number(minutesRec.tardyCount || 0);

      const { rubric_max, rules } = conductSettings;
      const assRules = rules.assiduite;

      const absenceUnits = Math.max(0, absenceCount);

      const latenessDivisor = Math.max(
        1,
        assRules.lateness_minutes_per_absent_hour ||
          defaultSessionMinutes ||
          60,
      );

      let effectiveHours = 0;

      if (assRules.lateness_mode === "ignore") {
        effectiveHours = absenceUnits;
      } else if (assRules.lateness_mode === "as_hours") {
        const tardyUnits = Math.floor(tardyMinutes / latenessDivisor);
        effectiveHours = absenceUnits + tardyUnits;
      } else {
        effectiveHours = absenceUnits;
      }

      // Assiduité
      let assiduite: number;

      if (effectiveHours >= assRules.max_hours_before_zero) {
        const cap = clamp(
          assRules.note_after_threshold,
          0,
          rubric_max.assiduite,
        );
        assiduite = cap;
      } else {
        assiduite = clamp(
          rubric_max.assiduite -
            assRules.penalty_per_hour * effectiveHours,
          0,
          rubric_max.assiduite,
        );

        if (
          assRules.lateness_mode === "direct_points" &&
          tardyCount > 0 &&
          assRules.lateness_points_per_late > 0
        ) {
          assiduite = clamp(
            assiduite -
              assRules.lateness_points_per_late * tardyCount,
            0,
            rubric_max.assiduite,
          );
        }
      }

      // Tenue
      const tenueWarn = evs.filter(
        (e) => e.event_type === "uniform_warning",
      ).length;

      let tenue = clamp(
        rubric_max.tenue -
          rules.tenue.warning_penalty * tenueWarn,
        0,
        rubric_max.tenue,
      );

      // Moralité
      const moralN = evs.filter(
        (e) =>
          e.event_type === "cheating" ||
          e.event_type === "alcohol_or_drug",
      ).length;

      let moralite = clamp(
        rubric_max.moralite -
          rules.moralite.event_penalty * moralN,
        0,
        rubric_max.moralite,
      );

      // Discipline
      const firstWarn = evs.find(
        (e) => e.event_type === "discipline_warning",
      );

      let discN = 0;

      if (firstWarn) {
        discN = evs.filter(
          (e) =>
            e.event_type === "discipline_offense" &&
            e.occurred_at >= firstWarn.occurred_at,
        ).length;
      }

      let discipline = clamp(
        rubric_max.discipline -
          rules.discipline.offense_penalty * discN,
        0,
        rubric_max.discipline,
      );

      // Pénalités libres
      const p =
        penByStudent.get(student_id) || {
          tenue: 0,
          moralite: 0,
          discipline: 0,
        };

      tenue = clamp(tenue - p.tenue, 0, rubric_max.tenue);

      moralite = clamp(
        moralite - p.moralite,
        0,
        rubric_max.moralite,
      );

      discipline = clamp(
        discipline - p.discipline,
        0,
        rubric_max.discipline,
      );

      const calculatedBreakdown = {
        assiduite: Number(assiduite.toFixed(2)),
        tenue: Number(tenue.toFixed(2)),
        moralite: Number(moralite.toFixed(2)),
        discipline: Number(discipline.toFixed(2)),
      };

      // ✅ Application des corrections par rubrique avant le total classique.
      const rubricOverrides = rubricOverridesByStudent.get(student_id) || {};

      assiduite = rubricOverrides.assiduite
        ? clamp(rubricOverrides.assiduite.override_value, 0, rubric_max.assiduite)
        : assiduite;

      tenue = rubricOverrides.tenue
        ? clamp(rubricOverrides.tenue.override_value, 0, rubric_max.tenue)
        : tenue;

      moralite = rubricOverrides.moralite
        ? clamp(rubricOverrides.moralite.override_value, 0, rubric_max.moralite)
        : moralite;

      discipline = rubricOverrides.discipline
        ? clamp(rubricOverrides.discipline.override_value, 0, rubric_max.discipline)
        : discipline;

      const finalBreakdown = {
        assiduite: Number(assiduite.toFixed(2)),
        tenue: Number(tenue.toFixed(2)),
        moralite: Number(moralite.toFixed(2)),
        discipline: Number(discipline.toFixed(2)),
      };

      // Total automatique après éventuelles corrections de rubriques
      let automaticTotal = assiduite + tenue + moralite + discipline;

      const hasCouncil = evs.some(
        (e) => e.event_type === "discipline_council",
      );

      if (hasCouncil) {
        automaticTotal = Math.min(
          automaticTotal,
          conductSettings.rules.discipline.council_cap,
        );
      }

      const classicCalculatedTotal = Number(automaticTotal.toFixed(2));
      const disciplineCalculatedRaw = isCSCA ? deductManualSanctions(classicCalculatedTotal, manualSanctions) : classicCalculatedTotal;

      // ✅ 1) On calcule d'abord la conduite officielle automatique.
      // En mode standard : c'est la conduite classique.
      // En mode CSCA / conduite composite : c'est Discipline + Religion + Latin,
      // avec les matières manquantes ignorées si la stratégie est ignore_missing.
      const automaticConduct = applyInstitutionConductPolicyToStudent({
        student_id,
        classic_total: disciplineCalculatedRaw,
        total_max: totalMax,
        conduct_policy: conductPolicy,
        subject_policies: conductSubjectPolicies,
        subject_averages: conductSubjectAverageBySubject,
      });

      const calculatedTotalBeforeSanctions = Number(
        (conductPolicy.mode === "conduct_plus_subjects"
          ? automaticConduct.avg20
          : automaticConduct.total
        ).toFixed(2),
      );

      // Deduct after the institution's calculation, preserving CSCA Religion/Latin composition.
      const calculatedTotal = isCSCA ? calculatedTotalBeforeSanctions : deductManualSanctions(calculatedTotalBeforeSanctions, manualSanctions);

      // CSCA : toute saisie manuelle historique représente la discipline.
      // Les autres établissements conservent leur correction directe habituelle.
      const override = overridesByStudent.get(student_id);
      const rawOverrideTotal = Number(override?.override_total);
      const isOverridden = !!override && (isCSCA || !manualAbsences || !!directConductSource(override.reason)) && Number.isFinite(rawOverrideTotal);
      const disciplineCalculated20 = automaticConduct.classic_avg20;
      const disciplineFinal20 = isCSCA && isOverridden
        ? Number(clamp(rawOverrideTotal, 0, 20).toFixed(2))
        : disciplineCalculated20;
      const officialConduct = isCSCA && isOverridden
        ? applyInstitutionConductPolicyToStudent({
            student_id,
            classic_total: normalizeScoreFrom20(disciplineFinal20, totalMax),
            total_max: totalMax,
            conduct_policy: conductPolicy,
            subject_policies: conductSubjectPolicies,
            subject_averages: conductSubjectAverageBySubject,
          })
        : automaticConduct;
      const finalTotal = isCSCA
        ? Number(officialConduct.avg20.toFixed(2))
        : isOverridden
          ? Number(clamp(rawOverrideTotal, 0, officialTotalMax).toFixed(2))
          : calculatedTotal;
      // Values for the printed report are informational; never feed them into
      // assiduité penalties, sanctions or the CSCA composite score.
      const directAttendance = directConductAttendance(override?.reason);
      const bulletinAbsences = directAttendance?.total ??
        (manualHours !== undefined ? manualHours : minutesRec.totalAbsenceHours);
      const justifiedAbsences = directAttendance?.justified ??
        (manualHours !== undefined ? 0 : minutesRec.justifiedAbsenceHours);

      const finalAvg20 =
        officialTotalMax === 20
          ? finalTotal
          : normalizeScoreTo20(finalTotal, officialTotalMax);

      const appreciation = appreciationFromTotal(finalAvg20);

      return {
        student_id,
        full_name,
        conduct_label: conductPolicy.display_label,
        conduct_teacher_id: cscaConductResponsible?.id ?? null,
        conduct_teacher_name: cscaConductResponsible?.name ?? null,

        breakdown: finalBreakdown,
        calculated_breakdown: calculatedBreakdown,
        rubric_overrides: rubricOverrides,
        has_rubric_overrides: Object.keys(rubricOverrides).length > 0,

        // ✅ total reste le champ principal utilisé par les bulletins/exportations.
        // Désormais : total = moyenne finale officielle.
        total: finalTotal,

        // ✅ Champs supplémentaires utiles pour la page admin.
        calculated_total: calculatedTotal,
        override_total: isOverridden ? Number(clamp(rawOverrideTotal, 0, officialTotalMax).toFixed(2)) : null,
        discipline_calculated_avg20: isCSCA ? disciplineCalculated20 : null,
        discipline_final_avg20: isCSCA ? disciplineFinal20 : null,
        is_overridden: isOverridden,
        override_reason: override?.reason ?? null,
        override_updated_at: override?.updated_at ?? null,
        override_edited_by: override?.edited_by ?? null,
        is_direct_conduct: !!directConductSource(override?.reason),
        manual_report_absence_total: directAttendance?.total ?? null,
        manual_report_absence_justified: directAttendance?.justified ?? null,
        bulletin_absences: bulletinAbsences,
        justified_absences: justifiedAbsences,

        // ✅ Politique spéciale éventuelle : total reste le champ officiel final.
        // Les champs ci-dessous permettent de contrôler le détail sans casser l'ancien front.
        classic_total: automaticConduct.classic_total,
        classic_total_avg20: automaticConduct.classic_avg20,
        conduct_policy_mode: automaticConduct.mode,
        conduct_policy_applied: automaticConduct.policy_applied,
        conduct_final_avg20: Number(finalAvg20.toFixed(2)),
        automatic_conduct_final_avg20: automaticConduct.avg20,
        conduct_policy_components: officialConduct.components,

        appreciation,

        manual_absence_hours: manualHours ?? null,
        manual_sanction_points: manualSanctions,
        manual_conduct_base_total: calculatedTotalBeforeSanctions,
        manual_absence_updated_at: manualAbsences ? override?.updated_at ?? null : null,
        conduct_has_council: hasCouncil,
        conduct_council_cap: conductSettings.rules.discipline.council_cap,

        // Infos absences/retards existantes
        absence_count: absenceCount,
        tardy_count: tardyCount,
        absence_minutes: Number(absenceMinutes.toFixed(0)),
        tardy_minutes: Number(tardyMinutes.toFixed(0)),
      };
    });

  const class_label = (cls as any).label ?? "";

  // ───────────────── CSV branch ─────────────────
  const wantsCSV =
    (searchParams.get("format") || "").toLowerCase() === "csv" ||
    (req.headers.get("accept") || "")
      .toLowerCase()
      .includes("text/csv");

  if (wantsCSV) {
    const sep = ";";
    const CRLF = "\r\n";
    const fmt = (n: number) => n.toFixed(2).replace(".", ",");

    const q = (s: string) => {
      const str = String(s ?? "");
      return `"${str.replace(/"/g, '""')}"`;
    };

    const headers = [
      "Classe",
      "Élève",
      `Assiduité (/${RUBRIC_MAX.assiduite})`,
      `Tenue (/${RUBRIC_MAX.tenue})`,
      `Moralité (/${RUBRIC_MAX.moralite})`,
      `Discipline (/${RUBRIC_MAX.discipline})`,
      ...(isCSCA ? ["Discipline retenue (/20)", "Religion (/20)", "Latin (/20)", "Conduite définitive (/20)"] : [`Moyenne (/${officialTotalMax})`]),
      "Appréciation",
    ];

    const rows = [headers.join(sep)];

    for (const it of items) {
      rows.push(
        [
          q(class_label),
          q(it.full_name),
          fmt(it.breakdown.assiduite),
          fmt(it.breakdown.tenue),
          fmt(it.breakdown.moralite),
          fmt(it.breakdown.discipline),
          ...(isCSCA ? [
            fmt(it.discipline_final_avg20 ?? it.total),
            (() => { const v = it.conduct_policy_components.find(p => p.kind === "subject" && normalizePolicyToken(p.label).includes("religion"))?.avg20; return v == null ? "" : fmt(v); })(),
            (() => { const v = it.conduct_policy_components.find(p => p.kind === "subject" && normalizePolicyToken(p.label).includes("latin"))?.avg20; return v == null ? "" : fmt(v); })(),
            fmt(it.total),
          ] : [fmt(it.total)]),
          q(it.appreciation),
        ].join(sep),
      );
    }

    const bom = "\uFEFF";
    const body = bom + rows.join(CRLF) + CRLF;

    const labelSafe =
      (class_label || "classe")
        .replace(/[^\p{L}\p{N}_-]+/gu, "_")
        .replace(/_+/g, "_")
        .replace(/^_|_$/g, "") || "classe";

    const rangePart =
      from && to
        ? `${from}_au_${to}`
        : from
          ? `depuis_${from}`
          : to
            ? `jusqua_${to}`
            : "toutes_dates";

    const filename = `conduite_${labelSafe}_${rangePart}.csv`;

    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  }

  return NextResponse.json({
    class_label: class_label ?? "",
    conduct_label: conductPolicy.display_label,
    conduct_teacher_id: cscaConductResponsible?.id ?? null,
    conduct_teacher_name: cscaConductResponsible?.name ?? null,
    is_csca: conductPolicy.is_csca,
    institution_policy_code: conductPolicy.is_csca ? "CSCA" : null,
    rubric_max: RUBRIC_MAX,
    assiduite_rules: conductSettings.rules.assiduite,
    total_max: officialTotalMax,

    // Infos utiles pour vérifier que la page envoie bien la période.
    academic_year: academic_year || null,
    period_code: period_code || null,
    overrides_enabled: !!academic_year && !!period_code,
    conduct_policy: {
      mode: conductPolicy.mode,
      is_active: conductPolicy.is_active,
      classic_conduct_weight: conductPolicy.classic_conduct_weight,
      missing_subject_strategy: conductPolicy.missing_subject_strategy,
      subjects: conductSubjectPolicies.map((p) => ({
        subject_id: p.subject_id,
        subject_name: p.subject_name,
        conduct_weight: p.conduct_weight,
      })),
    },

    items,
  });
}
