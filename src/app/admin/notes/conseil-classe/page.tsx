// src/app/admin/notes/conseil-classe/page.tsx
"use client";
import { computeCouncilAppreciationText } from "@/lib/grades/council-appreciation";
import { specializedCouncilRows } from "@/lib/grades/specialized-council";
import type { SpecializedBulletinPayload } from "@/lib/server/specialized-bulletin";
import type { TeachingTrack } from "@/lib/school-cycles";
import type { PrimaryEvent } from "@/lib/grades/primary-evaluation-events";
import SchoolReportObservationsPanel from "@/components/admin/SchoolReportObservationsPanel";
import { useBilingualCorrespondentMode } from "@/hooks/useBilingualCorrespondentMode";


import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Printer, RefreshCw, FileText, X } from "lucide-react";
import EducationScopeFilter from "@/components/admin/EducationScopeFilter";
import {
  DEFAULT_EDUCATION_SCOPE,
  type EducationScopedClass,
  type EducationScopeValue,
} from "@/lib/education-scope";
import {
  canManageEndOfYearDecision,
  COUNCIL_YEAR_DECISION_CONTRACT,
  proposeEndOfYearDecision,
  readCouncilYearDecision,
  resolveEndOfYearDecision,
} from "@/lib/end-of-year-decisions.mjs";

/* ───────── UI helpers ───────── */

function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={[
        "w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm",
        "shadow-sm outline-none transition",
        "focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/20",
        "disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400",
        props.className ?? "",
      ].join(" ")}
    />
  );
}

function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={[
        "w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm",
        "shadow-sm outline-none transition",
        "focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/20",
        "disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400",
        props.className ?? "",
      ].join(" ")}
    />
  );
}

function Textarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...props}
      className={[
        "w-full rounded-2xl border border-slate-200 bg-white px-3 py-3 text-sm",
        "shadow-sm outline-none transition",
        "focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/20",
        "disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400",
        props.className ?? "",
      ].join(" ")}
    />
  );
}

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "ghost";
};

function Button({ variant = "primary", ...props }: ButtonProps) {
  const base =
    "inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition focus:outline-none focus:ring-4";
  const variants: Record<NonNullable<ButtonProps["variant"]>, string> = {
    primary:
      "bg-emerald-500 text-white hover:bg-emerald-600 focus:ring-emerald-500/30 disabled:bg-emerald-300",
    ghost:
      "bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 focus:ring-slate-400/30 disabled:opacity-60",
  };
  return (
    <button
      {...props}
      className={[base, variants[variant], props.className ?? ""].join(" ")}
    />
  );
}

/* ───────── Types ───────── */

type ClassRow = EducationScopedClass & {
  id: string;
  name?: string;
  label?: string | null;
  level?: string | null;
  academic_year?: string | null;
  official_track_code?: string | null;
};

type GradePeriod = {
  id: string;
  academic_year: string | null;
  code: string | null;
  label: string | null;
  short_label: string | null;
  start_date: string;
  end_date: string;
  coeff: number | null;
  primary_event_code?: string;
};

type InstitutionSettings = {
  institution_name?: string | null;
  institution_logo_url?: string | null;
  institution_phone?: string | null;
  institution_email?: string | null;
  institution_region?: string | null;
  institution_postal_address?: string | null;
  institution_status?: string | null;
  institution_head_name?: string | null;
  institution_head_title?: string | null;
  country_name?: string | null;
  country_motto?: string | null;
  ministry_name?: string | null;
  institution_code?: string | null;
  bulletin_signatures_enabled?: boolean | null;
};

type BulletinSubject = {
  subject_id: string;
  subject_name: string;
  coeff_bulletin: number;
  include_in_average?: boolean;
};

type PerSubjectAvg = {
  subject_id: string;
  avg20: number | null;
  subject_rank?: number | null;
  teacher_name?: string | null;
  teacher_signature_png?: string | null;

  // API bulletin NC : 0 = vraie note, null = non classé / pas de moyenne publiée.
  has_grade?: boolean | null;
  is_nc?: boolean | null;
  is_assigned?: boolean | null;
};

type BulletinMissingSubject = {
  subject_id: string;
  subject_name: string;
};

type BulletinCoverage = {
  expected_subjects?: number;
  covered_subjects?: number;
  missing_subjects?: BulletinMissingSubject[];
  is_complete?: boolean;
  has_academic_grade?: boolean;
  status?: "complete" | "partial" | "empty" | string;
};

type BulletinMissingPeriod = {
  from?: string | null;
  to?: string | null;
  code?: string | null;
  label?: string | null;
  short_label?: string | null;
};

type BulletinAnnualCoverage = {
  expected_periods?: number;
  covered_periods?: number;
  missing_periods?: BulletinMissingPeriod[];
  is_complete?: boolean;
  status?: "complete" | "partial" | "empty" | "not_last_period" | string;
};

type BulletinItemBase = {
  student_id: string;
  official_track_code?: string | null;
  ranking_series?: string | null;
  per_subject_components?: { subject_id: string; component_id: string; avg20: number | null }[];
  full_name: string;
  matricule: string | null;
  photo_url?: string | null;

  sex?: string | null;
  gender?: string | null;
  birthdate?: string | null;
  birth_date?: string | null;
  birth_place?: string | null;
  nationality?: string | null;
  regime?: string | null;
  is_boarder?: boolean | null;
  is_scholarship?: boolean | null;
  is_repeater?: boolean | null;
  is_assigned?: boolean | null;
  is_affecte?: boolean | null;

  per_subject: PerSubjectAvg[];
  general_avg: number | null;
  source_rank?: number | null;

  // Couverture officielle renvoyée par l’API bulletin.
  // Nouvelle règle :
  // - moyenne calculable = rang autorisé ;
  // - admin_forced_nc = moyenne générale NC + rang NC ;
  // - les moyennes par matière restent visibles.
  coverage?: BulletinCoverage | null;
  general_avg_is_complete?: boolean | null;
  general_avg_status?: "complete" | "partial" | "empty" | "admin_nc" | string | null;

  // Décision NC admin centralisée via public.bulletin_nc_overrides.
  admin_forced_nc?: boolean | null;
  general_avg_before_admin_nc?: number | null;
  rank_before_admin_nc?: number | null;
  admin_nc_reason?: string | null;
  admin_nc_missing_subjects_snapshot?: BulletinMissingSubject[] | null;

  annual_avg?: number | null;
  annual_rank?: number | null;
  annual_coverage?: BulletinAnnualCoverage | null;
  annual_avg_is_complete?: boolean | null;
  annual_avg_status?: "complete" | "partial" | "empty" | "not_last_period" | "admin_nc" | string | null;

  // Réservé au cas où l’admin force NC sur l’annuel.
  admin_annual_forced_nc?: boolean | null;
  annual_avg_before_admin_nc?: number | null;
  annual_rank_before_admin_nc?: number | null;
  admin_annual_nc_reason?: string | null;
};

type BulletinItemWithRank = BulletinItemBase & {
  rank: number | null;
};

type BulletinResponse = {
  ok: boolean;
  is_csca?: boolean;
  specializedTrack?: TeachingTrack;
  specialized?: SpecializedBulletinPayload;
  subject_components?: { id: string; subject_id: string; label: string; short_label?: string | null }[];
  class: {
    id: string;
    label: string;
    code?: string | null;
    level?: string | null;
    bulletin_level?: string | null;
    official_track_code?: string | null;
    academic_year?: string | null;
    head_teacher?: {
      id: string;
      display_name: string | null;
      phone: string | null;
      email: string | null;
    } | null;
  };
  period: {
    from: string | null;
    to: string | null;
    code?: string | null;
    label?: string | null;
    short_label?: string | null;
    academic_year?: string | null;
    coeff?: number | null;
  };
  subjects: BulletinSubject[];
  items: BulletinItemBase[];
};

type ConductRubricMax = {
  assiduite: number;
  tenue: number;
  moralite: number;
  discipline: number;
};

type ConductItem = {
  student_id: string;
  full_name: string;
  breakdown: {
    assiduite: number;
    tenue: number;
    moralite: number;
    discipline: number;
  };
  total: number;
  conduct_label?: string | null;
  conduct_teacher_id?: string | null;
  conduct_teacher_name?: string | null;
  appreciation: string;
  absence_count?: number;
  tardy_count?: number;
  absence_minutes?: number;
  tardy_minutes?: number;
};

type ConductSummaryResponse = {
  class_label: string;
  conduct_label?: string | null;
  conduct_teacher_id?: string | null;
  conduct_teacher_name?: string | null;
  is_csca?: boolean;
  rubric_max: ConductRubricMax;
  total_max: number;
  items: ConductItem[];
};

type CouncilMentions = {
  distinction: "excellence" | "honour" | "encouragement" | null;
  sanction:
    | "warningWork"
    | "warningConduct"
    | "blameWork"
    | "blameConduct"
    | null;
};

type ClassStats = {
  highest: number | null;
  lowest: number | null;
  classAvg: number | null;
};

type EnrichedBulletin = {
  response: BulletinResponse;
  items: BulletinItemWithRank[];
  stats: ClassStats;
};

type CouncilStudentRow = BulletinItemWithRank & {
  conduct: ConductItem | null;
  conductOn20: number | null;
  mentions: CouncilMentions;
  appreciation: string;
};

type StoredYearDecisionRow = {
  id?: string | null;
  student_id: string;
  decision_type?: string | null;
  decision_label?: string | null;
  decided_at?: string | null;
  decided_by?: string | null;
  notes?: string | null;
  metadata_json?: Record<string, unknown> | null;
  updated_at?: string | null;
};

type CouncilDecisionDraft = {
  enabled: boolean;
  decision: "ADMIS" | "REDOUBLE";
  reason: string;
  state: "draft" | "validated";
  dirty: boolean;
};

type SubjectCouncilStat = {
  subject_id: string;
  subject_name: string;
  coeff: number;
  teacher_name: string | null;
  teacher_signature_png?: string | null;
  noted_count: number;
  not_noted_count: number;
  avg20: number | null;
  gte10: number;
  between85And10: number;
  lt85: number;
};


type CurrentAffectationItem = {
  teacher: {
    id: string;
    display_name: string | null;
    email: string | null;
    phone: string | null;
  };
  subject: {
    id: string | null;
    label: string;
  };
  classes: Array<{
    id: string;
    name: string | null;
    level: string | null;
  }>;
};

type AdminStudentPayloadRow = {
  id?: string | null;
  student_id?: string | null;
  class_id?: string | null;
  current_class_id?: string | null;
  enrollment_class_id?: string | null;
  end_date?: string | null;
  enrollment_end_date?: string | null;
  is_active?: boolean | null;
  active?: boolean | null;
  status?: string | null;
  student?: {
    id?: string | null;
    end_date?: string | null;
    is_active?: boolean | null;
  } | null;
  enrollment?: {
    class_id?: string | null;
    end_date?: string | null;
  } | null;
  class_enrollment?: {
    class_id?: string | null;
    end_date?: string | null;
  } | null;
};

/* ───────── Helpers ───────── */

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function formatNumber(n: number | null | undefined, digits = 2): string {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return "—";
  return Number(n).toFixed(digits);
}

function formatCouncilAdjustment(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return "—";
  const value = Number(n);
  return `${value > 0 ? "+" : ""}${value.toFixed(2)}`;
}

function formatRankNC(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return "NC";
  return String(Number(n));
}

function isAdminForcedNc(item: Partial<BulletinItemBase> | null | undefined): boolean {
  if (!item) return false;
  return item.admin_forced_nc === true || item.general_avg_status === "admin_nc";
}

function isAdminAnnualForcedNc(item: Partial<BulletinItemBase> | null | undefined): boolean {
  if (!item) return false;
  return item.admin_annual_forced_nc === true || item.annual_avg_status === "admin_nc";
}

function formatPercent(part: number, total: number): string {
  if (!total) return "0.00%";
  return `${formatNumber((part * 100) / total)}%`;
}

function formatDateFR(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString("fr-FR");
}

function todayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = `${d.getMonth() + 1}`.padStart(2, "0");
  const day = `${d.getDate()}`.padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function normalizeSex(v?: string | null): "M" | "F" | null {
  const x = String(v ?? "").trim().toLowerCase();
  if (!x) return null;
  if (["m", "masculin", "male", "garçon", "garcon", "homme"].includes(x)) return "M";
  if (["f", "féminin", "feminin", "female", "fille", "femme"].includes(x)) return "F";
  return null;
}

function periodTitle(
  period:
    | {
        code?: string | null;
        label?: string | null;
        short_label?: string | null;
      }
    | null
    | undefined
) {
  if (!period) return "Période";
  const t = (period.label || period.short_label || period.code || "").trim();
  return t || "Période";
}

function normalizePlainText(value: string | null | undefined): string {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function isCscaInstitution(institution: InstitutionSettings | null | undefined): boolean {
  const haystack = normalizePlainText(
    [
      institution?.institution_name,
      institution?.institution_code,
      institution?.institution_status,
    ]
      .filter(Boolean)
      .join(" ")
  );

  return (
    haystack.includes("csca") ||
    (haystack.includes("cours secondaire catholique") && haystack.includes("aboisso"))
  );
}

function getDistinctionFromAverage(
  avg: number | null | undefined,
  isCsca = false
): CouncilMentions["distinction"] {
  if (avg === null || avg === undefined || !Number.isFinite(Number(avg))) return null;
  const g = Number(avg);
  const felicitationMin = isCsca ? 15 : 14;
  const encouragementMin = isCsca ? 14 : 12;

  if (g >= 16) return "excellence";
  if (g >= felicitationMin) return "honour";
  if (g >= encouragementMin) return "encouragement";
  return null;
}

function clampTo20(value: number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  if (n < 0) return 0;
  if (n > 20) return 20;
  return n;
}

function computeCouncilMentions(
  generalAvg: number | null | undefined,
  conductOn20: number | null | undefined,
  isCsca = false
): CouncilMentions {
  let distinction: CouncilMentions["distinction"] = null;
  let sanction: CouncilMentions["sanction"] = null;

  if (generalAvg !== null && generalAvg !== undefined && Number.isFinite(generalAvg)) {
    const g = Number(generalAvg);
    const felicitationMin = isCsca ? 15 : 14;
    const encouragementMin = isCsca ? 14 : 12;

    if (g >= 16) distinction = "excellence";
    else if (g >= felicitationMin) distinction = "honour";
    else if (g >= encouragementMin) distinction = "encouragement";
    else if (g < 8) sanction = "blameWork";
    else if (g < 10) sanction = "warningWork";
  }

  if (conductOn20 !== null && conductOn20 !== undefined && Number.isFinite(conductOn20)) {
    const ratio = Number(conductOn20) / 20;
    if (ratio <= 0.4) sanction = "blameConduct";
    else if (ratio <= 0.6 && !sanction) sanction = "warningConduct";
  }

  return { distinction, sanction };
}


function computeRanksAndStats(res: BulletinResponse | null): EnrichedBulletin | null {
  if (!res) return null;

  // L’API bulletin est la source de vérité.
  // 0 = vraie note publiée ; null = NC.
  // Si admin_forced_nc=true, l’élève reste NC au général, même si les matières sont visibles.
  const itemsWithAvg: BulletinItemWithRank[] = (res.items ?? []).map((it) => {
    const forcedNc = isAdminForcedNc(it);
    const apiAvg =
      !forcedNc && it.general_avg !== null && it.general_avg !== undefined
        ? Number(it.general_avg)
        : null;

    return {
      ...it,
      general_avg:
        apiAvg !== null && Number.isFinite(apiAvg) ? round2(apiAvg) : null,
      rank: null,
    };
  });

  const withAvg = itemsWithAvg.filter(
    (it) => typeof it.general_avg === "number" && Number.isFinite(it.general_avg)
  );

  const stats: ClassStats = { highest: null, lowest: null, classAvg: null };

  if (withAvg.length) {
    const sortedForStats = [...withAvg].sort(
      (a, b) => (b.general_avg ?? 0) - (a.general_avg ?? 0)
    );
    const sumAll = withAvg.reduce((acc, it) => acc + Number(it.general_avg ?? 0), 0);

    stats.highest = sortedForStats[0]?.general_avg ?? null;
    stats.lowest = sortedForStats[sortedForStats.length - 1]?.general_avg ?? null;
    stats.classAvg = res.specializedTrack && withAvg.length !== itemsWithAvg.length ? null : round2(sumAll / withAvg.length);
  }

  // Nouvelle règle : une moyenne calculable, même partielle, est classable.
  // Seuls les élèves sans moyenne générale restent NC.
  const rankable = withAvg;
  const sortedForRank = [...rankable].sort(
    (a, b) => (b.general_avg ?? 0) - (a.general_avg ?? 0)
  );

  let lastScore: number | null = null;
  let lastRank = 0;
  const rankByStudent = new Map<string, number>();

  sortedForRank.forEach((it, idx) => {
    const g = it.general_avg ?? 0;
    if (lastScore === null || g !== lastScore) {
      lastRank = idx + 1;
      lastScore = g;
    }
    rankByStudent.set(it.student_id, lastRank);
  });

  return {
    response: res,
    items: itemsWithAvg.map((it) => ({
      ...it,
      rank: res.specializedTrack ? it.source_rank ?? null : rankByStudent.get(it.student_id) ?? null,
    })),
    stats,
  };
}

function comparePeriods(a: GradePeriod, b: GradePeriod): number {
  const aStart = a.start_date || "";
  const bStart = b.start_date || "";
  if (aStart !== bStart) return aStart.localeCompare(bStart);
  const aEnd = a.end_date || "";
  const bEnd = b.end_date || "";
  if (aEnd !== bEnd) return aEnd.localeCompare(bEnd);
  return (a.label || a.short_label || a.code || "").localeCompare(
    b.label || b.short_label || b.code || "",
    undefined,
    { sensitivity: "base", numeric: true }
  );
}

function shortPeriodLabel(
  period:
    | {
        code?: string | null;
        label?: string | null;
        short_label?: string | null;
      }
    | null
    | undefined,
  fallbackIndex = 0
): string {
  const raw = (period?.short_label || period?.code || period?.label || "").trim();
  if (!raw) return `T${fallbackIndex + 1}`;
  const compact = raw
    .replace(/trimestre/gi, "T")
    .replace(/semestre/gi, "S")
    .replace(/période/gi, "P")
    .replace(/periode/gi, "P")
    .replace(/\s+/g, " ")
    .trim();
  return compact;
}

function annualDistinctionLabel(
  avg: number | null | undefined,
  _complete = true,
  isCsca = false
): string {
  const distinction = getDistinctionFromAverage(avg, isCsca);
  if (distinction === "excellence") return "TH + Excellence";
  if (distinction === "honour") return "TH + Félicitations";
  if (distinction === "encouragement") return "TH + Encouragement";
  return "—";
}

function normalizeLabelForMatch(value: string | null | undefined): string {
  return String(value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function subjectAliasesForMatch(value: string | null | undefined): Set<string> {
  const normalized = normalizeLabelForMatch(value);
  const aliases = new Set<string>();
  if (!normalized) return aliases;

  const compact = normalized.replace(/\s+/g, "");
  aliases.add(normalized);
  aliases.add(compact);

  const stopWords = new Set(["a", "au", "aux", "d", "de", "des", "du", "et", "la", "le", "les", "l", "education", "enseignement", "science", "sciences"]);
  const tokens = normalized.split(/\s+/).filter(Boolean);
  const usefulTokens = tokens.filter((token) => !stopWords.has(token));
  usefulTokens.forEach((token) => {
    if (token.length >= 3) aliases.add(token);
  });

  const acronym = usefulTokens.map((token) => token[0]).join("");
  if (acronym.length >= 2) aliases.add(acronym);

  if (normalized.includes("mathem")) {
    aliases.add("math");
    aliases.add("maths");
    aliases.add("mathematique");
    aliases.add("mathematiques");
  }
  if (normalized.includes("francais")) aliases.add("francais");
  if (normalized.includes("anglais")) aliases.add("anglais");
  if (normalized.includes("espagnol")) aliases.add("espagnol");
  if (normalized.includes("allemand")) aliases.add("allemand");
  if (normalized.includes("histoire") && (normalized.includes("geo") || normalized.includes("geographie"))) {
    aliases.add("hg");
    aliases.add("histoire geographie");
  }
  if (normalized.includes("physique") && normalized.includes("chimie")) {
    aliases.add("pc");
    aliases.add("pct");
    aliases.add("physique chimie");
  }
  if (
    normalized === "svt" ||
    (normalized.includes("science") && normalized.includes("vie") && normalized.includes("terre"))
  ) {
    aliases.add("svt");
    aliases.add("science vie terre");
    aliases.add("sciences vie terre");
  }
  if (normalized === "eps" || (normalized.includes("education") && normalized.includes("physique"))) {
    aliases.add("eps");
  }
  if (
    normalized === "edhc" ||
    normalized.includes("droits humains") ||
    normalized.includes("citoyennete")
  ) {
    aliases.add("edhc");
  }
  if (normalized.includes("art") && normalized.includes("plastique")) {
    aliases.add("arts plastiques");
    aliases.add("art plastique");
  }
  if (normalized.includes("musique")) aliases.add("musique");
  if (normalized.includes("conduite")) aliases.add("conduite");
  if (normalized.includes("discipline")) aliases.add("discipline");

  return aliases;
}

function subjectLabelsMatch(a: string | null | undefined, b: string | null | undefined): boolean {
  const aliasesA = subjectAliasesForMatch(a);
  const aliasesB = subjectAliasesForMatch(b);
  if (aliasesA.size === 0 || aliasesB.size === 0) return false;

  for (const alias of aliasesA) {
    if (aliasesB.has(alias)) return true;
  }

  const normalizedA = normalizeLabelForMatch(a);
  const normalizedB = normalizeLabelForMatch(b);
  if (!normalizedA || !normalizedB) return false;

  const compactA = normalizedA.replace(/\s+/g, "");
  const compactB = normalizedB.replace(/\s+/g, "");
  if (compactA.length >= 4 && compactB.length >= 4) {
    if (compactA.includes(compactB) || compactB.includes(compactA)) return true;
  }

  return false;
}


function isConductDisplaySubjectLabel(
  subjectLabel: string | null | undefined,
  conductLabel: string | null | undefined,
): boolean {
  const label = normalizeLabelForMatch(subjectLabel);
  const wanted = normalizeLabelForMatch(conductLabel || "Conduite");
  if (!label) return false;

  if (label.includes("conduite") || label.includes("conduct")) return true;
  if (wanted.includes("discipline") && label.includes("discipline")) return true;
  return label === wanted;
}

function extractRowsFromPayload(payload: any): any[] {
  if (Array.isArray(payload)) return payload;

  const directKeys = ["items", "students", "rows", "results", "data"];
  for (const key of directKeys) {
    const value = payload?.[key];
    if (Array.isArray(value)) return value;
  }

  const nestedKeys = ["items", "students", "rows", "results"];
  for (const parentKey of ["data", "payload"]) {
    const parent = payload?.[parentKey];
    if (!parent || typeof parent !== "object") continue;
    for (const key of nestedKeys) {
      const value = parent?.[key];
      if (Array.isArray(value)) return value;
    }
  }

  return [];
}

function readStudentIdFromAdminRow(row: AdminStudentPayloadRow | any): string {
  return String(row?.student_id || row?.student?.id || row?.id || "").trim();
}

function adminStudentRowMatchesClass(row: AdminStudentPayloadRow | any, classId: string): boolean {
  const classValues = [
    row?.class_id,
    row?.current_class_id,
    row?.enrollment_class_id,
    row?.enrollment?.class_id,
    row?.class_enrollment?.class_id,
  ]
    .map((value) => String(value || "").trim())
    .filter(Boolean);

  // Si l'API /api/admin/students filtre déjà par class_id et ne renvoie pas la classe
  // dans chaque ligne, on fait confiance à la réponse.
  if (classValues.length === 0) return true;

  return classValues.includes(classId);
}

function adminStudentRowIsActive(row: AdminStudentPayloadRow | any): boolean {
  const endDate =
    row?.end_date ??
    row?.enrollment_end_date ??
    row?.student?.end_date ??
    row?.enrollment?.end_date ??
    row?.class_enrollment?.end_date ??
    null;

  if (endDate !== null && endDate !== undefined && String(endDate).trim() !== "") {
    return false;
  }

  if (row?.is_active === false || row?.active === false || row?.student?.is_active === false) {
    return false;
  }

  const status = normalizeLabelForMatch(row?.status);
  if (status.includes("retire") || status.includes("transfere") || status.includes("archive")) {
    return false;
  }

  return true;
}

function extractActiveStudentIds(payload: any, classId: string): string[] {
  const rows = extractRowsFromPayload(payload);
  const ids = rows
    .filter((row) => adminStudentRowMatchesClass(row, classId))
    .filter(adminStudentRowIsActive)
    .map(readStudentIdFromAdminRow)
    .filter(Boolean);

  return Array.from(new Set(ids));
}

async function fetchActiveStudentIdsForClass(classId: string): Promise<Set<string> | null> {
  const encodedClassId = encodeURIComponent(classId);
  const urls = [
    `/api/admin/students?class_id=${encodedClassId}&page=1&page_size=5000&pageSize=5000&limit=5000&per_page=5000`,
    `/api/admin/students?classId=${encodedClassId}&page=1&page_size=5000&pageSize=5000&limit=5000&per_page=5000`,
    `/api/admin/classes/${encodedClassId}/students?active=true&page=1&page_size=5000&pageSize=5000&limit=5000&per_page=5000`,
  ];

  for (const url of urls) {
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) continue;

      const payload = await res.json().catch(() => null);
      if (!payload) continue;

      const rows = extractRowsFromPayload(payload);
      if (!Array.isArray(rows)) continue;

      const ids = extractActiveStudentIds(payload, classId);
      return new Set(ids);
    } catch (err) {
      console.warn("[ConseilClasse] lecture roster actif impossible", url, err);
    }
  }

  return null;
}

function filterBulletinByActiveStudents(
  bulletin: BulletinResponse,
  activeStudentIds: Set<string> | null
): BulletinResponse {
  if (!activeStudentIds) return bulletin;

  return {
    ...bulletin,
    items: (bulletin.items ?? []).filter((item) =>
      activeStudentIds.has(String(item.student_id || ""))
    ),
  };
}

// Les séries sont des cohortes pédagogiques du PV, jamais de nouvelles classes physiques.
const COUNCIL_SERIES_LABELS: Record<string, string> = {
  "1ereA1": "Première A1", "1ereA2": "Première A2",
  "tleA1": "Terminale A1", "tleA2": "Terminale A2",
};

function councilSeriesOptions(classTrack: string | null | undefined): string[] {
  if (classTrack === "1ereA1" || classTrack === "1ereA2") return ["1ereA1", "1ereA2"];
  if (classTrack === "tleA1" || classTrack === "tleA2") return ["tleA1", "tleA2"];
  return [];
}

function possibleCouncilSeries(cls: ClassRow | undefined): string[] {
  if (!cls) return [];
  const explicit = councilSeriesOptions(cls.official_track_code);
  if (explicit.length) return explicit;
  const candidates = [cls.level, cls.label, cls.name].map(value => normalizePlainText(value).replace(/[\s.-]/g, ""));
  if (candidates.some(value => /^(1a|1erea|1rea|premierea)([12])?$/.test(value))) return ["1ereA1", "1ereA2"];
  if (candidates.some(value => /^(ta|tlea|terminalea)([12])?$/.test(value))) return ["tleA1", "tleA2"];
  return [];
}

type CouncilSeriesRoster = { classId: string; tracks: Record<string, string | null>; error?: string };

function filterCouncilSeries(bulletin: BulletinResponse, series: string): BulletinResponse {
  if (!series) return bulletin;
  return {
    ...bulletin,
    class: { ...bulletin.class, label: COUNCIL_SERIES_LABELS[series] || bulletin.class.label },
    items: (bulletin.items ?? []).filter(item => (item.ranking_series || item.official_track_code) === series),
  };
}

function filterConductByActiveStudents(
  conduct: ConductSummaryResponse,
  activeStudentIds: Set<string> | null
): ConductSummaryResponse {
  if (!activeStudentIds) return conduct;

  return {
    ...conduct,
    items: (conduct.items ?? []).filter((item) =>
      activeStudentIds.has(String(item.student_id || ""))
    ),
  };
}


/* ───────── Page ───────── */

export default function ConseilClassePage() {
  const { isBilingual, loading, error } = useBilingualCorrespondentMode();
  if (loading) return <p className="rounded-xl border p-5" role="status">Vérification du type d’établissement…</p>;
  if (error) return <p className="rounded-xl border border-red-200 bg-red-50 p-5 text-red-800" role="alert">
    Le type de l’établissement n’a pas pu être vérifié : {error}
  </p>;
  if (isBilingual) {
    return <LegacyConseilClassePage bilingual />;
  }
  return <LegacyConseilClassePage />;
}

function LegacyConseilClassePage({ bilingual = false }: { bilingual?: boolean }) {
  const [councilTrack, setCouncilTrack] = useState<TeachingTrack>("french");
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [classesLoading, setClassesLoading] = useState(false);

  const [institution, setInstitution] = useState<InstitutionSettings | null>(null);
  const [periods, setPeriods] = useState<GradePeriod[]>([]);
  const [periodsLoading, setPeriodsLoading] = useState(false);

  const [selectedAcademicYear, setSelectedAcademicYear] = useState("");
  const [selectedPeriodId, setSelectedPeriodId] = useState("");
  const [educationScope, setEducationScope] =
    useState<EducationScopeValue>(DEFAULT_EDUCATION_SCOPE);
  const selectedClassId = educationScope.classId;
  const [selectedCouncilSeries, setSelectedCouncilSeries] = useState("");
  const [councilSeriesRoster, setCouncilSeriesRoster] = useState<CouncilSeriesRoster | null>(null);

  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [bulletinRaw, setBulletinRaw] = useState<BulletinResponse | null>(null);
  const [conductSummary, setConductSummary] = useState<ConductSummaryResponse | null>(null);
  const [currentAffectations, setCurrentAffectations] = useState<CurrentAffectationItem[]>([]);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [councilDate, setCouncilDate] = useState(todayISO());
  const [chairName, setChairName] = useState("");
  const [headTeacherName, setHeadTeacherName] = useState("");
  const [generalObservation, setGeneralObservation] = useState("");
  const [problemsText, setProblemsText] = useState("");
  const [solutionsText, setSolutionsText] = useState("");
  const [previewOpen, setPreviewOpen] = useState(false);
  const [yearPeriodBulletins, setYearPeriodBulletins] = useState<Record<string, EnrichedBulletin>>({});
  const [yearRecapLoading, setYearRecapLoading] = useState(false);
  const [activeStudentIds, setActiveStudentIds] = useState<string[]>([]);
  const [storedYearDecisions, setStoredYearDecisions] = useState<
    Record<string, StoredYearDecisionRow>
  >({});
  const [councilDecisionDrafts, setCouncilDecisionDrafts] = useState<
    Record<string, CouncilDecisionDraft>
  >({});
  const [decisionStorageAvailable, setDecisionStorageAvailable] = useState<
    boolean | null
  >(null);
  const [decisionStorageMessage, setDecisionStorageMessage] = useState<string | null>(null);
  const [decisionSaving, setDecisionSaving] = useState(false);

  const isCscaSchool = useMemo(
    () => Boolean(conductSummary?.is_csca) || isCscaInstitution(institution),
    [conductSummary?.is_csca, institution]
  );
  // Détecter les cohortes réellement inscrites, indépendamment de l'établissement.
  const candidateSeries = useMemo(() => bilingual ? [] : possibleCouncilSeries(classes.find(c => c.id === selectedClassId)), [classes, selectedClassId, bilingual]);
  const rosterReady = councilSeriesRoster?.classId === selectedClassId;
  const seriesRosterLoading = candidateSeries.length > 0 && !rosterReady;
  const seriesRosterError = candidateSeries.length > 0 && rosterReady ? councilSeriesRoster?.error : undefined;
  const councilSeriesChoices = useMemo(() => {
    if (!rosterReady || councilSeriesRoster?.error) return [];
    const tracks = new Set(Object.values(councilSeriesRoster?.tracks ?? {}));
    const present = candidateSeries.filter(track => tracks.has(track));
    return present.length > 1 ? present : [];
  }, [rosterReady, councilSeriesRoster, candidateSeries]);

  useEffect(() => {
    if (!selectedClassId || !candidateSeries.length) {
      setCouncilSeriesRoster(null);
      return;
    }
    const controller = new AbortController();
    const classId = selectedClassId;
    setCouncilSeriesRoster(null);
    (async () => {
      try {
        const res = await fetch(`/api/admin/classes/${encodeURIComponent(classId)}/roster?academic_year=all`, { cache: "no-store", signal: controller.signal });
        const data = await res.json();
        if (!res.ok || !data?.ok || !Array.isArray(data.students)) throw new Error("Effectif pédagogique indisponible.");
        const tracks: Record<string, string | null> = {};
        for (const student of data.students) {
          if (student?.id) tracks[String(student.id)] = student.official_track_code || null;
        }
        if (!controller.signal.aborted) setCouncilSeriesRoster({ classId, tracks });
      } catch {
        if (!controller.signal.aborted) setCouncilSeriesRoster({ classId, tracks: {}, error: "Impossible de vérifier les séries. Sélectionnez de nouveau la classe." });
      }
    })();
    return () => controller.abort();
  }, [selectedClassId, candidateSeries]);

  function resetCouncilPreview() {
    setActiveStudentIds([]);
    setBulletinRaw(null);
    setConductSummary(null);
    setCurrentAffectations([]);
    setYearPeriodBulletins({});
    setStoredYearDecisions({});
    setCouncilDecisionDrafts({});
    setDecisionStorageAvailable(null);
    setDecisionStorageMessage(null);
    setPreviewOpen(false);
    setGeneralObservation("");
    setProblemsText("");
    setSolutionsText("");
    setHeadTeacherName("");
    setErrorMsg(null);
  }

  function changeCouncilSeries(series: string) {
    resetCouncilPreview();
    setSelectedCouncilSeries(series);
  }

  useEffect(() => {
    const run = async () => {
      try {
        setClassesLoading(true);
        const res = await fetch(
          "/api/admin/classes?academic_year=all&education_type=all&limit=5000",
          { cache: "no-store" },
        );
        if (!res.ok) throw new Error(`Erreur classes: ${res.status}`);
        const json = await res.json();
        const items: ClassRow[] = Array.isArray(json)
          ? json
          : Array.isArray(json.items)
          ? json.items
          : [];
        setClasses(items);
        const years = Array.from(
          new Set(
            items
              .map((row) => row.academic_year)
              .filter((value): value is string => Boolean(value)),
          ),
        ).sort().reverse();
        setSelectedAcademicYear((current) => current || years[0] || "");
      } catch (e: any) {
        setErrorMsg(e?.message || "Erreur lors du chargement des classes.");
      } finally {
        setClassesLoading(false);
      }
    };
    run();
  }, []);

  useEffect(() => {
    const run = async () => {
      try {
        const res = await fetch("/api/admin/institution/settings", { cache: "no-store" });
        if (!res.ok) return;
        const json = await res.json();
        setInstitution(json as InstitutionSettings);
      } catch (e) {
        console.error(e);
      }
    };
    run();
  }, []);

  useEffect(() => {
    const cls = classes.find((c) => c.id === selectedClassId);
    if (cls?.academic_year) {
      setSelectedAcademicYear(cls.academic_year);
      setSelectedPeriodId("");
      setDateFrom("");
      setDateTo("");
    }
  }, [selectedClassId, classes]);

  useEffect(() => {
    const controller = new AbortController();
    const run = async () => {
      try {
        setPeriodsLoading(true);
        setPeriods([]);
        const params = new URLSearchParams();
        if (selectedAcademicYear) params.set("academic_year", selectedAcademicYear);
        if (selectedClassId) params.set("class_id", selectedClassId);
        const qs = params.toString();
        const url = "/api/admin/institution/grading-periods" + (qs ? `?${qs}` : "");
        const res = await fetch(url, { cache: "no-store", signal: controller.signal });
        if (controller.signal.aborted) return;

        if (!res.ok) {
          setPeriods([]);
          return;
        }

        const json = await res.json();
        const items: GradePeriod[] = Array.isArray(json)
          ? json
          : Array.isArray(json.items)
          ? json.items
          : [];
        // Primary schools may use compositions instead of the secondary
        // period calendar. Use only server-configured printable events.
        const cls = classes.find(c => c.id === selectedClassId);
        const level = String(cls?.level || cls?.label || "").replace(/[\s.-]/g, "").toUpperCase();
        if (bilingual && selectedClassId && selectedAcademicYear &&
            !items.length && /^(CP[12]|CE[12]|CM[12])$/.test(level)) {
          const eventParams = new URLSearchParams({ academic_year: selectedAcademicYear, class_id: selectedClassId });
          const eventsRes = await fetch("/api/admin/institution/primary-evaluation-events?" + eventParams, { cache: "no-store", signal: controller.signal });
          if (!eventsRes.ok) throw new Error("Calendrier des compositions indisponible.");
          const { events } = await eventsRes.json() as { events?: PrimaryEvent[] };
          if (controller.signal.aborted) return;
          setPeriods((events || []).filter(event => event.printBulletin && event.levels.some(item => item === level))
            .map(event => ({ id: "MCPE:" + event.code, academic_year: selectedAcademicYear,
              code: event.code, label: event.label, short_label: event.label, start_date: event.date,
              end_date: event.date, coeff: null, primary_event_code: event.code })));
        } else setPeriods(items);
      } catch (e) {
        if (controller.signal.aborted) return;
        console.error(e);
        setPeriods([]);
      } finally {
        if (!controller.signal.aborted) setPeriodsLoading(false);
      }
    };
    run();
    return () => controller.abort();
  }, [selectedAcademicYear, selectedClassId, bilingual, classes]);

  const academicYears = useMemo(() => {
    const s = new Set<string>();
    classes.forEach((c) => c.academic_year && s.add(c.academic_year));
    periods.forEach((p) => p.academic_year && s.add(p.academic_year));
    return Array.from(s).sort();
  }, [classes, periods]);

  const filteredPeriods = useMemo(() => {
    if (!selectedAcademicYear) return periods;
    return periods.filter((p) => p.academic_year === selectedAcademicYear);
  }, [periods, selectedAcademicYear]);

  const filteredClasses = useMemo(() => {
    if (!selectedAcademicYear) return classes;
    return classes.filter((c) => c.academic_year === selectedAcademicYear);
  }, [classes, selectedAcademicYear]);

  function changeEducationScope(value: EducationScopeValue) {
    setEducationScope(value);
    setSelectedPeriodId("");
    setDateFrom("");
    setDateTo("");
    setSelectedCouncilSeries("");
    resetCouncilPreview();
  }

  const selectedPeriod = useMemo(
    () => periods.find((p) => p.id === selectedPeriodId) || null,
    [periods, selectedPeriodId]
  );

  useEffect(() => {
    if (!selectedPeriodId) return;
    const p = periods.find((pp) => pp.id === selectedPeriodId);
    if (!p) return;
    setDateFrom(p.start_date || "");
    setDateTo(p.end_date || "");
  }, [selectedPeriodId, periods]);

  async function loadStoredYearDecisions(input: {
    classId: string;
    academicYear: string;
    periodId: string;
  }) {
    const params = new URLSearchParams({
      class_id: input.classId,
      academic_year: input.academicYear,
      period_id: input.periodId,
    });

    try {
      const res = await fetch(
        `/api/admin/notes/conseil-classe/year-decisions?${params.toString()}`,
        { cache: "no-store" },
      );
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        if (res.status === 503 && json?.error === "DECISION_STORAGE_UNAVAILABLE") {
          setStoredYearDecisions({});
          setCouncilDecisionDrafts({});
          setDecisionStorageAvailable(false);
          setDecisionStorageMessage(
            "Le stockage des décisions du conseil n'est pas disponible. Les propositions restent consultables, mais aucune dérogation ne peut être enregistrée.",
          );
          return;
        }
        throw new Error(json?.error || `Décisions indisponibles (${res.status}).`);
      }

      const rows: StoredYearDecisionRow[] = Array.isArray(json?.items) ? json.items : [];
      const byStudent: Record<string, StoredYearDecisionRow> = {};
      const drafts: Record<string, CouncilDecisionDraft> = {};

      rows.forEach((row) => {
        const studentId = String(row?.student_id || "").trim();
        if (!studentId) return;
        byStudent[studentId] = row;

        const metadata =
          row.metadata_json && typeof row.metadata_json === "object"
            ? row.metadata_json
            : null;
        if (
          metadata?.contract !== COUNCIL_YEAR_DECISION_CONTRACT ||
          metadata?.entry_kind !== "council_override"
        ) {
          return;
        }

        const proposal = proposeEndOfYearDecision(
          metadata.base_annual_average ?? metadata.annual_average_used,
        );
        const decision =
          metadata.council_decision === "ADMIS" || metadata.council_decision === "REDOUBLE"
            ? metadata.council_decision
            : proposal;
        if (!decision) return;

        drafts[studentId] = {
          enabled:
            metadata.is_derogation === true ||
            (proposal !== null && decision !== proposal),
          decision,
          reason: String(metadata.reason || row.notes || ""),
          state: metadata.state === "validated" ? "validated" : "draft",
          dirty: false,
        };
      });

      setStoredYearDecisions(byStudent);
      setCouncilDecisionDrafts(drafts);
      setDecisionStorageAvailable(true);
      setDecisionStorageMessage(null);
    } catch (error: any) {
      console.warn("[ConseilClasse] décisions annuelles indisponibles", error);
      setStoredYearDecisions({});
      setCouncilDecisionDrafts({});
      setDecisionStorageAvailable(false);
      setDecisionStorageMessage(
        error?.message || "Impossible de charger les décisions du conseil.",
      );
    }
  }

  async function handleLoadCouncilData() {
    setErrorMsg(null);

    if (!selectedClassId) {
      setErrorMsg("Veuillez sélectionner une classe.");
      return;
    }
    if (seriesRosterLoading || seriesRosterError) {
      setErrorMsg(seriesRosterError || "Vérification des séries pédagogiques en cours.");
      return;
    }
    if (councilSeriesChoices.length > 0 && !councilSeriesChoices.includes(selectedCouncilSeries)) {
      setErrorMsg("Veuillez sélectionner la série pédagogique A1 ou A2.");
      return;
    }
    if (!dateFrom || !dateTo) {
      setErrorMsg("Veuillez choisir une période.");
      return;
    }

    try {
      setLoading(true);
      setBulletinRaw(null);
      setPreviewOpen(false);
      setActiveStudentIds([]);
      setConductSummary(null);
      setCurrentAffectations([]);
      setYearPeriodBulletins({});
      setStoredYearDecisions({});
      setCouncilDecisionDrafts({});
      setDecisionStorageAvailable(null);
      setDecisionStorageMessage(null);

      const params = new URLSearchParams();
      params.set("class_id", selectedClassId);
      params.set("from", dateFrom);
      params.set("to", dateTo);
      params.set("published", "true");
      params.set("active_only", "true");

      const selectedPeriod = periods.find((p) => p.id === selectedPeriodId);
      const effectiveAcademicYear = selectedAcademicYear || selectedPeriod?.academic_year || "";
      const effectivePeriodCode = selectedPeriod?.code || "";
      if (effectiveAcademicYear) params.set("academic_year", effectiveAcademicYear);
      if (effectivePeriodCode) params.set("period_code", effectivePeriodCode);
      if (selectedPeriod?.id) {
        if (selectedPeriod.primary_event_code) {
          params.set("primary_event_code", selectedPeriod.primary_event_code);
        } else {
          params.set("grading_period_id", selectedPeriod.id);
          if (bilingual) params.set("period_id", selectedPeriod.id);
        }
        params.set("from", selectedPeriod.start_date);
        params.set("to", selectedPeriod.end_date);
      }

      const [activeIdsForClass, resBulletin, resConduct, resAffectations] = await Promise.all([
        bilingual ? Promise.resolve(null) : fetchActiveStudentIdsForClass(selectedClassId),
        fetch(`/api/admin/grades/bulletin?${params.toString()}`, { cache: "no-store" }),
        bilingual ? Promise.resolve(null) : fetch(`/api/admin/conduite/averages?${params.toString()}`, { cache: "no-store" }),
        fetch(`/api/admin/affectations/current`, { cache: "no-store" }),
      ]);

      if (!resBulletin.ok) {
        const txt = await resBulletin.text().catch(() => "");
        throw new Error(
          `Erreur bulletin (${resBulletin.status}) : ${txt || "Impossible de charger les données."}`
        );
      }

      let rawBulletin = (await resBulletin.json()) as BulletinResponse;
      if (!rawBulletin.ok) throw new Error("Réponse bulletin invalide.");

      if (bilingual) {
        const specialized = rawBulletin.specialized;
        if (!specialized || specialized.engine !== "specialized") {
          throw new Error("Le moteur officiel spécialisé n'est pas activé pour cette classe.");
        }
        const track = specialized.programs.includes(councilTrack) ? councilTrack
          : specialized.programs.length === 1 ? specialized.programs[0] : councilTrack;
        const { subjects, items } = specializedCouncilRows(specialized, track);
        if (!items.length) throw new Error("Aucun élève inscrit dans cet enseignement.");
        setCouncilTrack(track);
        rawBulletin = { ok: true, class: rawBulletin.class, period: rawBulletin.period,
          specializedTrack: track, subjects, items };
      }
      const activeBulletin = bilingual ? rawBulletin : filterBulletinByActiveStudents(rawBulletin, activeIdsForClass);
      const requiredSeries = councilSeriesChoices;
      // Les effectifs réels du roster commandent la séparation, pas la configuration par défaut.
      // L'API doit également fournir la série individuelle pour garantir le bon barème.
      if (requiredSeries.length && !councilSeriesOptions(rawBulletin.class?.official_track_code).length) {
        throw new Error("Configurez la série officielle de la classe avant de générer les procès-verbaux A1/A2.");
      }
      if (requiredSeries.length && !requiredSeries.includes(selectedCouncilSeries)) {
        throw new Error("Veuillez sélectionner une série pédagogique A1 ou A2 avant de générer le procès-verbal.");
      }
      const series = requiredSeries.length ? selectedCouncilSeries : "";
      if (series && activeBulletin.items.some(item => {
        const actual = councilSeriesRoster?.tracks[item.student_id];
        const calculated = item.ranking_series || item.official_track_code;
        return !actual || !requiredSeries.includes(actual) || actual !== calculated;
      })) {
        throw new Error("La série de certains élèves n'est pas renseignée. Vérifiez la liste des classes.");
      }
      const json = filterCouncilSeries(activeBulletin, series);
      if (series && json.items.length === 0) {
        throw new Error("Aucun élève actif trouvé dans cette série pédagogique.");
      }
      const councilActiveIds = series || bilingual
        ? new Set(json.items.map(item => item.student_id))
        : activeIdsForClass;
      setActiveStudentIds(councilActiveIds ? Array.from(councilActiveIds) : []);
      setBulletinRaw(json);

      if (resConduct?.ok) {
        try {
          const conductJson = (await resConduct.json()) as ConductSummaryResponse;
          if (conductJson && Array.isArray(conductJson.items)) {
            setConductSummary(filterConductByActiveStudents(conductJson, councilActiveIds));
          }
        } catch (err) {
          console.warn("[ConseilClasse] lecture conduite impossible", err);
        }
      }

      if (resAffectations.ok) {
        try {
          const affectationsJson = (await resAffectations.json()) as {
            items?: CurrentAffectationItem[];
          };
          setCurrentAffectations(
            Array.isArray(affectationsJson?.items) ? affectationsJson.items : []
          );
        } catch (err) {
          console.warn("[ConseilClasse] lecture affectations impossible", err);
          setCurrentAffectations([]);
        }
      } else {
        console.warn("[ConseilClasse] affectations/current indisponible", resAffectations.status);
        setCurrentAffectations([]);
      }

      if (!headTeacherName) {
        setHeadTeacherName(json.class?.head_teacher?.display_name || "");
      }
      if (!chairName) {
        setChairName(institution?.institution_head_name || "");
      }

      const sortedPeriods = [...filteredPeriods].sort(comparePeriods);
      const isLastPeriod =
        !!selectedPeriodId &&
        sortedPeriods.length > 0 &&
        sortedPeriods[sortedPeriods.length - 1]?.id === selectedPeriodId;

      if (!bilingual && isLastPeriod && sortedPeriods.length > 0) {
        setYearRecapLoading(true);
        try {
          const storedDecisionsPromise =
            effectiveAcademicYear && selectedPeriodId
              ? loadStoredYearDecisions({
                  classId: selectedClassId,
                  academicYear: effectiveAcademicYear,
                  periodId: selectedPeriodId,
                })
              : Promise.resolve();
          const entries = await Promise.all(
            sortedPeriods.map(async (period) => {
              if (period.id === selectedPeriodId) {
                return [period.id, computeRanksAndStats(json)] as const;
              }

              const p = new URLSearchParams();
              p.set("class_id", selectedClassId);
              p.set("from", period.start_date);
              p.set("to", period.end_date);
              p.set("grading_period_id", period.id);
              if (effectiveAcademicYear) p.set("academic_year", effectiveAcademicYear);
              if (period.code) p.set("period_code", period.code);
              p.set("published", "true");
              p.set("active_only", "true");

              try {
                const res = await fetch(`/api/admin/grades/bulletin?${p.toString()}`, {
                  cache: "no-store",
                });
                if (!res.ok) return [period.id, null] as const;
                const rawPeriodBulletin = (await res.json()) as BulletinResponse;
                if (!rawPeriodBulletin?.ok) return [period.id, null] as const;
                const js = filterBulletinByActiveStudents(rawPeriodBulletin, councilActiveIds);
                return [period.id, computeRanksAndStats(js)] as const;
              } catch (err) {
                console.warn("[ConseilClasse] bulletin période ignoré", period.id, err);
                return [period.id, null] as const;
              }
            })
          );

          const map: Record<string, EnrichedBulletin> = {};
          entries.forEach(([id, data]) => {
            if (data) map[id] = data;
          });
          setYearPeriodBulletins(map);
          await storedDecisionsPromise;
        } finally {
          setYearRecapLoading(false);
        }
      } else {
        setYearPeriodBulletins({});
        setStoredYearDecisions({});
        setCouncilDecisionDrafts({});
        setDecisionStorageAvailable(null);
        setDecisionStorageMessage(null);
      }

      setPreviewOpen(true);
    } catch (e: any) {
      console.error(e);
      setErrorMsg(e?.message || "Erreur lors du chargement des données du conseil.");
    } finally {
      setLoading(false);
    }
  }

  const enriched = useMemo(() => computeRanksAndStats(bulletinRaw), [bulletinRaw]);

  const conductByStudentId = useMemo(() => {
    const map = new Map<string, ConductItem>();
    if (!conductSummary || !Array.isArray(conductSummary.items)) return map;
    conductSummary.items.forEach((it) => map.set(it.student_id, it));
    return map;
  }, [conductSummary]);

  const councilRows = useMemo<CouncilStudentRow[]>(() => {
    const totalMax = conductSummary?.total_max ?? null;
    const items = [...(enriched?.items ?? [])];

    items.sort((a, b) => {
      const avgA =
        a.general_avg !== null && a.general_avg !== undefined
          ? Number(a.general_avg)
          : -Infinity;
      const avgB =
        b.general_avg !== null && b.general_avg !== undefined
          ? Number(b.general_avg)
          : -Infinity;
      if (avgB !== avgA) return avgB - avgA;

      const rankA =
        a.rank !== null && a.rank !== undefined ? Number(a.rank) : Number.POSITIVE_INFINITY;
      const rankB =
        b.rank !== null && b.rank !== undefined ? Number(b.rank) : Number.POSITIVE_INFINITY;
      if (rankA !== rankB) return rankA - rankB;

      return (a.full_name || "").localeCompare(b.full_name || "", undefined, {
        sensitivity: "base",
        numeric: true,
      });
    });

    return items.map((item) => {
      const conduct = conductByStudentId.get(item.student_id) || null;
      const conductOn20 =
        conduct && totalMax && Number(totalMax) > 0
          ? clampTo20(round2((Number(conduct.total || 0) * 20) / Number(totalMax)))
          : null;

      const generalForCouncil =
        item.general_avg !== null &&
        item.general_avg !== undefined &&
        Number.isFinite(Number(item.general_avg))
          ? item.general_avg
          : null;
      const mentions = computeCouncilMentions(generalForCouncil, conductOn20, isCscaSchool);
      const appreciation = computeCouncilAppreciationText(generalForCouncil);

      return {
        ...item,
        conduct,
        conductOn20,
        mentions,
        appreciation,
      };
    });
  }, [enriched, conductByStudentId, conductSummary, isCscaSchool]);

  const classStats = useMemo(() => {
    const effectif = councilRows.length;
    const girls = councilRows.filter(
      (r) => normalizeSex(r.sex || r.gender || null) === "F"
    ).length;
    const boys = councilRows.filter(
      (r) => normalizeSex(r.sex || r.gender || null) === "M"
    ).length;

    const validGeneral = councilRows
      .map((r) => r.general_avg)
      .filter((v): v is number => v !== null && v !== undefined && Number.isFinite(v));

    const annualVals = councilRows
      .map((r) => r.annual_avg)
      .filter((v): v is number => v !== null && v !== undefined && Number.isFinite(v));

    const excellence = councilRows.filter((r) => r.mentions.distinction === "excellence").length;
    const honour = councilRows.filter((r) => r.mentions.distinction === "honour").length;
    const encouragement = councilRows.filter(
      (r) => r.mentions.distinction === "encouragement"
    ).length;

    const warningWork = councilRows.filter((r) => r.mentions.sanction === "warningWork").length;
    const warningConduct = councilRows.filter(
      (r) => r.mentions.sanction === "warningConduct"
    ).length;
    const blameWork = councilRows.filter((r) => r.mentions.sanction === "blameWork").length;
    const blameConduct = councilRows.filter((r) => r.mentions.sanction === "blameConduct").length;

    const between85And10 = validGeneral.filter((v) => v >= 8.5 && v < 10).length;

    return {
      effectif,
      classed: validGeneral.length,
      girls,
      boys,
      classAvg: enriched?.stats.classAvg ?? null,
      highest: enriched?.stats.highest ?? null,
      lowest: enriched?.stats.lowest ?? null,
      above10: validGeneral.filter((v) => v >= 10).length,
      between85And10,
      below85: validGeneral.filter((v) => v < 8.5).length,
      annualClassAvg: annualVals.length
        ? round2(annualVals.reduce((a, b) => a + b, 0) / annualVals.length)
        : null,
      annualHighest: annualVals.length ? Math.max(...annualVals) : null,
      annualLowest: annualVals.length ? Math.min(...annualVals) : null,
      excellence,
      honour,
      encouragement,
      warningWork,
      warningConduct,
      blameWork,
      blameConduct,
    };
  }, [councilRows, enriched]);

  const effectiveSubjects = useMemo<BulletinSubject[]>(() => {
    const subjectMetaById = new Map<string, BulletinSubject>(
      (enriched?.response.subjects ?? []).map((subject) => [subject.subject_id, subject])
    );
    const seen = new Set<string>();
    const subjects: BulletinSubject[] = [];
    const conductLabel = conductSummary?.is_csca === true ? "Conduite" : (String(conductSummary?.conduct_label || "Conduite").trim() || "Conduite");

    councilRows.forEach((row) => {
      (row.per_subject ?? []).forEach((ps) => {
        const subjectId = String(ps?.subject_id ?? "").trim();
        const avg = ps?.avg20;
        if (avg === null || avg === undefined || !Number.isFinite(Number(avg))) return;
        if (!subjectId || seen.has(subjectId)) return;
        seen.add(subjectId);

        const meta = subjectMetaById.get(subjectId);
        subjects.push({
          subject_id: subjectId,
          subject_name: meta?.subject_name || "Discipline",
          coeff_bulletin: Number(meta?.coeff_bulletin ?? 0),
          include_in_average: meta?.include_in_average,
        });
      });
    });

    const hasConductValues = councilRows.some(
      (row) => row.conductOn20 !== null && row.conductOn20 !== undefined && Number.isFinite(Number(row.conductOn20)),
    );
    const hasConductSubject = subjects.some((subject) =>
      isConductDisplaySubjectLabel(subject.subject_name, conductLabel),
    );

    if (hasConductValues && !hasConductSubject) {
      subjects.push({
        subject_id: "__CONDUCT__",
        subject_name: conductLabel,
        coeff_bulletin: 1,
        include_in_average: true,
      });
    }

    return subjects.sort((a, b) =>
      a.subject_name.localeCompare(b.subject_name, undefined, {
        sensitivity: "base",
        numeric: true,
      })
    );
  }, [enriched, councilRows, conductSummary]);

  const subjectStats = useMemo<SubjectCouncilStat[]>(() => {
    const effectif = councilRows.length;

    return effectiveSubjects
      .map((subject) => {
        const conductLabel = conductSummary?.is_csca === true ? "Conduite" : (String(conductSummary?.conduct_label || "Conduite").trim() || "Conduite");
        const isCSCAConductSubject =
          subject.subject_id === "__CONDUCT__" ||
          (conductSummary?.is_csca === true &&
            isConductDisplaySubjectLabel(subject.subject_name, conductLabel));

        const values = isCSCAConductSubject
          ? councilRows
              .map((row) => {
                const value = row.conductOn20;
                return value === null || value === undefined ? null : Number(value);
              })
              .filter((v): v is number => v !== null && Number.isFinite(v))
          : councilRows
              .map((row) => {
                const cell = row.per_subject?.find((ps) => ps.subject_id === subject.subject_id);
                const value = cell?.avg20;
                return value === null || value === undefined ? null : Number(value);
              })
              .filter((v): v is number => v !== null && Number.isFinite(v));

        let teacher_name: string | null = isCSCAConductSubject
          ? conductSummary?.conduct_teacher_name || null
          : null;
        let teacher_signature_png: string | null = null;
        for (const row of councilRows) {
          if (isCSCAConductSubject) {
            if (!teacher_name && row.conduct?.conduct_teacher_name) {
              teacher_name = row.conduct.conduct_teacher_name;
            }
            continue;
          }

          const cell = row.per_subject?.find((ps) => ps.subject_id === subject.subject_id);
          const cellAvg = cell?.avg20;
          if (cellAvg === null || cellAvg === undefined || !Number.isFinite(Number(cellAvg))) continue;
          if (cell?.teacher_name && !teacher_name) {
            teacher_name = cell.teacher_name;
          }
          if (cell?.teacher_signature_png && !teacher_signature_png) {
            teacher_signature_png = cell.teacher_signature_png;
          }
        }

        return {
          subject_id: subject.subject_id,
          subject_name: subject.subject_name,
          coeff: Number(subject.coeff_bulletin ?? 0),
          teacher_name,
          teacher_signature_png,
          noted_count: values.length,
          not_noted_count: Math.max(0, effectif - values.length),
          avg20: values.length
            ? round2(values.reduce((a, b) => a + b, 0) / values.length)
            : null,
          gte10: values.filter((v) => v >= 10).length,
          between85And10: values.filter((v) => v >= 8.5 && v < 10).length,
          lt85: values.filter((v) => v < 8.5).length,
        };
      })
      .filter((stat) => stat.noted_count > 0);
  }, [effectiveSubjects, councilRows, conductSummary]);

  // Exclusivement la section imprimée « Statistiques par discipline ».
  // Les moyennes officielles du bulletin et la liste des membres du conseil restent intactes.
  const disciplineStats = useMemo(() => {
    const level = normalizePlainText(bulletinRaw?.class?.bulletin_level || bulletinRaw?.class?.level);
    if (!/^[3456](e|eme)?$/.test(level)) return subjectStats;
    return subjectStats.map(stat => {
      if (normalizePlainText(stat.subject_name) !== "francais") return stat;
      const component = bulletinRaw?.subject_components?.find(comp =>
        comp.subject_id === stat.subject_id &&
        normalizePlainText(comp.label) === "composition francaise");
      // Un établissement sans cette sous-matière conserve son français habituel.
      if (!component) return stat;
      const values = councilRows.flatMap(row => {
        const value = component
          ? row.per_subject_components?.find(comp => comp.subject_id === stat.subject_id && comp.component_id === component.id)?.avg20
          : null;
        return value !== null && value !== undefined && Number.isFinite(Number(value)) ? [Number(value)] : [];
      });
      return {
        ...stat,
        subject_name: "Composition française",
        noted_count: values.length,
        not_noted_count: Math.max(0, councilRows.length - values.length),
        avg20: values.length ? round2(values.reduce((a,b) => a+b, 0) / values.length) : null,
        gte10: values.filter(v => v >= 10).length,
        between85And10: values.filter(v => v >= 8.5 && v < 10).length,
        lt85: values.filter(v => v < 8.5).length,
      };
    });
  }, [bulletinRaw, subjectStats, councilRows]);

  const councilTeacherRows = useMemo(() => {
    const grouped = new Map<
      string,
      {
        teacherName: string;
        subjects: Set<string>;
      }
    >();

    const addTeacherSubject = (
      teacherKeyRaw: string | null | undefined,
      teacherNameRaw: string | null | undefined,
      subjectRaw: string | null | undefined
    ) => {
      const teacherName = String(teacherNameRaw || "").trim();
      const subjectLabel = String(subjectRaw || "").trim();
      if (!teacherName || !subjectLabel) return;

      // On groupe d'abord par nom normalisé pour éviter les doublons.
      // Certains flux donnent le même professeur une fois par la matière notée
      // et une autre fois par l'affectation courante avec un id différent.
      const key =
        normalizeLabelForMatch(teacherName) ||
        normalizeLabelForMatch(teacherKeyRaw) ||
        String(teacherKeyRaw || "").trim() ||
        teacherName;
      const existing = grouped.get(key);
      if (existing) {
        existing.subjects.add(subjectLabel);
        return;
      }

      grouped.set(key, {
        teacherName,
        subjects: new Set([subjectLabel]),
      });
    };

    const notedSubjectIds = new Set(subjectStats.map((subject) => String(subject.subject_id || "").trim()).filter(Boolean));

    const isSubjectNoted = (subjectIdRaw: string | null | undefined, subjectLabelRaw: string | null | undefined) => {
      const subjectId = String(subjectIdRaw || "").trim();
      const subjectLabel = String(subjectLabelRaw || "").trim();

      if (subjectId && notedSubjectIds.has(subjectId)) return true;
      if (!subjectLabel) return false;

      return subjectStats.some((subject) => subjectLabelsMatch(subjectLabel, subject.subject_name));
    };

    subjectStats.forEach((subject) => {
      addTeacherSubject(subject.teacher_name, subject.teacher_name, subject.subject_name);
    });

    currentAffectations
      .filter((item) =>
        Array.isArray(item.classes)
          ? item.classes.some((cls) => String(cls?.id || "") === String(selectedClassId || ""))
          : false
      )
      .forEach((item) => {
        const subjectId = String(item.subject?.id || "").trim();
        const subjectLabel = String(item.subject?.label || "").trim();
        if (!isSubjectNoted(subjectId, subjectLabel)) return;

        const teacherId = String(item.teacher?.id || "").trim();
        const teacherName = String(
          item.teacher?.display_name || item.teacher?.email || item.teacher?.phone || ""
        ).trim();

        addTeacherSubject(teacherId || teacherName, teacherName, subjectLabel);
      });

    return Array.from(grouped.values())
      .map((row) => ({
        teacherName: row.teacherName,
        subjectsLabel: Array.from(row.subjects)
          .filter(Boolean)
          .sort((a, b) =>
            a.localeCompare(b, undefined, {
              sensitivity: "base",
              numeric: true,
            })
          )
          .join(", "),
      }))
      .filter((row) => row.teacherName.trim() && row.subjectsLabel.trim())
      .sort((a, b) =>
        a.teacherName.localeCompare(b.teacherName, undefined, {
          sensitivity: "base",
          numeric: true,
        })
      );
  }, [currentAffectations, selectedClassId, subjectStats]);

  const annualMode = useMemo(
    () => councilRows.some((r) => r.annual_avg !== null && r.annual_avg !== undefined),
    [councilRows]
  );

  const sortedAcademicPeriods = useMemo(
    () => [...filteredPeriods].sort(comparePeriods),
    [filteredPeriods]
  );

  const isLastSelectedPeriod = useMemo(() => {
    if (bilingual || !selectedPeriodId) return false;
    if (sortedAcademicPeriods.length === 0) return annualMode;
    return sortedAcademicPeriods[sortedAcademicPeriods.length - 1]?.id === selectedPeriodId;
  }, [selectedPeriodId, sortedAcademicPeriods, annualMode, bilingual]);

  const annualPeriods = useMemo(
    () => (isLastSelectedPeriod ? sortedAcademicPeriods : []),
    [isLastSelectedPeriod, sortedAcademicPeriods]
  );

  const annualRecapRows = useMemo(() => {
    if (!isLastSelectedPeriod || annualPeriods.length === 0) return [];

    const currentMap = new Map<string, CouncilStudentRow>(
      councilRows.map((row) => [row.student_id, row] as [string, CouncilStudentRow])
    );

    const base = new Map<
      string,
      {
        student_id: string;
        full_name: string;
        matricule: string | null;
        birthdate: string | null;
        annual_avg: number | null;
        annual_rank: number | null;
        conductOn20: number | null;
        annual_is_complete: boolean;
        admin_annual_forced_nc: boolean;
      }
    >();

    annualPeriods.forEach((period) => {
      const bulletin = yearPeriodBulletins[period.id];
      bulletin?.items?.forEach((item) => {
        const existing = base.get(item.student_id);
        const rowCurrent = currentMap.get(item.student_id);

        const sourceForAnnual = rowCurrent ?? item;
        const annualForcedNc =
          isAdminAnnualForcedNc(sourceForAnnual) ||
          existing?.admin_annual_forced_nc === true;

        const apiAnnualAvg =
          !annualForcedNc &&
          sourceForAnnual.annual_avg !== null &&
          sourceForAnnual.annual_avg !== undefined
            ? Number(sourceForAnnual.annual_avg)
            : annualForcedNc
            ? null
            : existing?.annual_avg ?? null;

        const apiAnnualRank =
          !annualForcedNc &&
          sourceForAnnual.annual_rank !== null &&
          sourceForAnnual.annual_rank !== undefined
            ? Number(sourceForAnnual.annual_rank)
            : annualForcedNc
            ? null
            : existing?.annual_rank ?? null;

        const annualComplete =
          !annualForcedNc &&
          apiAnnualAvg !== null &&
          apiAnnualAvg !== undefined &&
          Number.isFinite(Number(apiAnnualAvg));

        base.set(item.student_id, {
          student_id: item.student_id,
          full_name: item.full_name,
          matricule: item.matricule,
          birthdate: item.birthdate || item.birth_date || existing?.birthdate || null,
          annual_avg:
            !annualForcedNc && apiAnnualAvg !== null && Number.isFinite(Number(apiAnnualAvg))
              ? round2(Number(apiAnnualAvg))
              : null,
          annual_rank:
            !annualForcedNc &&
            apiAnnualRank !== null &&
            apiAnnualRank !== undefined &&
            Number.isFinite(Number(apiAnnualRank))
              ? apiAnnualRank
              : null,
          conductOn20:
            rowCurrent?.conductOn20 !== null && rowCurrent?.conductOn20 !== undefined
              ? rowCurrent.conductOn20
              : existing?.conductOn20 ?? null,
          annual_is_complete: annualComplete,
          admin_annual_forced_nc: annualForcedNc,
        });
      });
    });

    const rows = Array.from(base.values()).map((baseRow) => {
      const periods = annualPeriods.map((period) => {
        const item =
          yearPeriodBulletins[period.id]?.items?.find((x) => x.student_id === baseRow.student_id) ||
          null;
        const forcedNc = isAdminForcedNc(item);
        const avg = !forcedNc ? item?.general_avg ?? null : null;
        const hasAvg = avg !== null && avg !== undefined && Number.isFinite(Number(avg));

        return {
          period_id: period.id,
          label: shortPeriodLabel(period),
          avg,
          rank: hasAvg ? item?.rank ?? null : null,
          is_complete: hasAvg,
          admin_forced_nc: forcedNc,
          needs_star: false,
        };
      });

      const validAvgs = periods
        .map((p) => p.avg)
        .filter((v): v is number => v !== null && v !== undefined && Number.isFinite(v));

      const annual_avg = baseRow.admin_annual_forced_nc
        ? null
        : baseRow.annual_avg !== null && baseRow.annual_avg !== undefined
          ? Number(baseRow.annual_avg)
          : validAvgs.length
          ? round2(validAvgs.reduce((a, b) => a + b, 0) / validAvgs.length)
          : null;

      const annual_is_complete =
        !baseRow.admin_annual_forced_nc &&
        annual_avg !== null &&
        annual_avg !== undefined &&
        Number.isFinite(Number(annual_avg));

      return {
        ...baseRow,
        periods,
        annual_avg,
        annual_rank: annual_is_complete ? baseRow.annual_rank : null,
        annual_is_complete,
        annual_needs_star: false,
      };
    });

    const withAnnual = rows.filter(
      (row) =>
        row.annual_avg !== null &&
        row.annual_avg !== undefined &&
        Number.isFinite(Number(row.annual_avg))
    );

    const sorted = [...withAnnual].sort((a, b) => Number(b.annual_avg) - Number(a.annual_avg));
    let lastScore: number | null = null;
    let lastRank = 0;
    const rankMap = new Map<string, number>();
    sorted.forEach((row, idx) => {
      const score = Number(row.annual_avg ?? 0);
      if (lastScore === null || score !== lastScore) {
        lastRank = idx + 1;
        lastScore = score;
      }
      rankMap.set(row.student_id, lastRank);
    });

    return rows
      .map((row) => ({
        ...row,
        annual_rank:
          row.annual_avg !== null && row.annual_avg !== undefined && Number.isFinite(Number(row.annual_avg))
            ? (selectedCouncilSeries ? rankMap.get(row.student_id) ?? null : row.annual_rank ?? rankMap.get(row.student_id) ?? null)
            : null,
      }))
      .sort((a, b) => {
        const rankA =
          a.annual_rank !== null && a.annual_rank !== undefined ? Number(a.annual_rank) : Number.POSITIVE_INFINITY;
        const rankB =
          b.annual_rank !== null && b.annual_rank !== undefined ? Number(b.annual_rank) : Number.POSITIVE_INFINITY;
        if (rankA !== rankB) return rankA - rankB;

        const avgA = a.annual_avg !== null && a.annual_avg !== undefined ? Number(a.annual_avg) : -Infinity;
        const avgB = b.annual_avg !== null && b.annual_avg !== undefined ? Number(b.annual_avg) : -Infinity;
        if (avgB !== avgA) return avgB - avgA;

        return a.full_name.localeCompare(b.full_name, undefined, {
          sensitivity: "base",
          numeric: true,
        });
      });
  }, [isLastSelectedPeriod, annualPeriods, yearPeriodBulletins, councilRows, selectedCouncilSeries]);

  const annualDecisionRows = useMemo(() => {
    return annualRecapRows.map((row) => {
      const stored = readCouncilYearDecision(
        storedYearDecisions[row.student_id] || null,
        row.annual_avg,
      );
      const draft = councilDecisionDrafts[row.student_id] || null;
      const resolution = draft?.enabled
        ? resolveEndOfYearDecision({
            annual_average: row.annual_avg,
            council_override: {
              decision: draft.decision,
              reason: draft.reason,
              state: draft.state,
            },
          })
        : resolveEndOfYearDecision({ annual_average: row.annual_avg });

      return {
        ...row,
        draft,
        stored,
        decision_manageable: canManageEndOfYearDecision({
          is_last_period: isLastSelectedPeriod,
          annual_average: row.annual_avg,
        }),
        distinction_annual: annualDistinctionLabel(
          row.annual_avg,
          row.annual_is_complete,
          isCscaSchool,
        ),
        automatic_proposal: resolution.automatic_proposal,
        council_decision: resolution.council_decision,
        council_adjustment: resolution.council_adjustment,
        official_annual_average: resolution.official_annual_average,
        official_decision: resolution.official_decision,
        official_source: resolution.official_source,
        override_applied: resolution.override_applied,
        decision_error: resolution.error,
      };
    });
  }, [
    annualRecapRows,
    councilDecisionDrafts,
    isCscaSchool,
    isLastSelectedPeriod,
    storedYearDecisions,
  ]);

  const annualDecisionByStudent = useMemo(
    () => new Map(annualDecisionRows.map((row) => [row.student_id, row])),
    [annualDecisionRows],
  );

  function updateCouncilDecisionDraft(
    studentId: string,
    updater: (current: CouncilDecisionDraft) => CouncilDecisionDraft,
  ) {
    const row = annualDecisionByStudent.get(studentId);
    const proposal = row?.automatic_proposal;
    if (!row || !proposal) return;

    setCouncilDecisionDrafts((current) => {
      const existing = current[studentId] || {
        enabled: false,
        decision: proposal === "ADMIS" ? "REDOUBLE" : "ADMIS",
        reason: "",
        state: "draft" as const,
        dirty: false,
      };
      return { ...current, [studentId]: updater(existing) };
    });
  }

  async function validateCouncilYearDecisions() {
    if (
      !decisionStorageAvailable ||
      !selectedClassId ||
      !selectedAcademicYear ||
      !selectedPeriodId
    ) {
      setDecisionStorageMessage(
        "Le stockage officiel des décisions n'est pas disponible pour ce contexte.",
      );
      return;
    }

    const rowsToSave = annualDecisionRows.filter((row) => {
      const draft = row.draft;
      if (!draft) return false;
      if (draft.dirty) return true;
      return draft.enabled && draft.state !== "validated";
    });

    if (rowsToSave.length === 0) {
      setDecisionStorageMessage("Aucune dérogation nouvelle à enregistrer.");
      return;
    }

    const missingReason = rowsToSave.find((row) => {
      const draft = row.draft;
      if (!draft?.enabled) return false;
      return draft.decision !== row.automatic_proposal && !draft.reason.trim();
    });
    if (missingReason) {
      setDecisionStorageMessage(
        `Motif obligatoire pour la dérogation de ${missingReason.full_name}.`,
      );
      return;
    }

    const items = rowsToSave.map((row) => {
      const draft = row.draft as CouncilDecisionDraft;
      return {
        student_id: row.student_id,
        annual_avg: row.annual_avg,
        annual_rank: row.annual_rank,
        council_decision: draft.enabled
          ? draft.decision
          : row.automatic_proposal,
        reason: draft.enabled ? draft.reason.trim() : null,
      };
    });

    try {
      setDecisionSaving(true);
      setDecisionStorageMessage(null);
      const res = await fetch("/api/admin/notes/conseil-classe/year-decisions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          class_id: selectedClassId,
          academic_year: selectedAcademicYear,
          period_id: selectedPeriodId,
          state: "validated",
          items,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || `Enregistrement impossible (${res.status}).`);
      }

      await loadStoredYearDecisions({
        classId: selectedClassId,
        academicYear: selectedAcademicYear,
        periodId: selectedPeriodId,
      });
      setDecisionStorageMessage(
        "Décisions du conseil validées. Elles deviennent officielles pour les bulletins.",
      );
    } catch (error: any) {
      console.error("[ConseilClasse] enregistrement décisions impossible", error);
      setDecisionStorageMessage(error?.message || "Enregistrement impossible.");
    } finally {
      setDecisionSaving(false);
    }
  }

  const annualRecapStats = useMemo(() => {
    const vals = annualRecapRows
      .map((row) => row.annual_avg)
      .filter((v): v is number => v !== null && v !== undefined && Number.isFinite(v));

    return {
      effectif: annualRecapRows.length,
      classAvg: vals.length ? round2(vals.reduce((a, b) => a + b, 0) / vals.length) : null,
      highest: vals.length ? Math.max(...vals) : null,
      lowest: vals.length ? Math.min(...vals) : null,
      excellence: annualRecapRows.filter(
        (row) => getDistinctionFromAverage(row.annual_avg, isCscaSchool) === "excellence"
      ).length,
      honour: annualRecapRows.filter(
        (row) => getDistinctionFromAverage(row.annual_avg, isCscaSchool) === "honour"
      ).length,
      encouragement: annualRecapRows.filter(
        (row) => getDistinctionFromAverage(row.annual_avg, isCscaSchool) === "encouragement"
      ).length,
    };
  }, [annualRecapRows, isCscaSchool]);

  const currentPeriodTopThreeRows = useMemo(() => {
    return councilRows
      .filter(
        (row) =>
          row.general_avg !== null &&
          row.general_avg !== undefined &&
          Number.isFinite(Number(row.general_avg))
      )
      .sort((a, b) => {
        const rankA =
          a.rank !== null && a.rank !== undefined
            ? Number(a.rank)
            : Number.POSITIVE_INFINITY;
        const rankB =
          b.rank !== null && b.rank !== undefined
            ? Number(b.rank)
            : Number.POSITIVE_INFINITY;
        if (rankA !== rankB) return rankA - rankB;

        const avgA = Number(a.general_avg ?? -Infinity);
        const avgB = Number(b.general_avg ?? -Infinity);
        if (avgB !== avgA) return avgB - avgA;

        return (a.full_name || "").localeCompare(b.full_name || "", undefined, {
          sensitivity: "base",
          numeric: true,
        });
      })
      .slice(0, 3);
  }, [councilRows]);

  const annualTopThreeRows = useMemo(() => {
    return annualRecapRows
      .filter(
        (row) =>
          row.annual_avg !== null &&
          row.annual_avg !== undefined &&
          Number.isFinite(Number(row.annual_avg))
      )
      .sort((a, b) => {
        const rankA =
          a.annual_rank !== null && a.annual_rank !== undefined
            ? Number(a.annual_rank)
            : Number.POSITIVE_INFINITY;
        const rankB =
          b.annual_rank !== null && b.annual_rank !== undefined
            ? Number(b.annual_rank)
            : Number.POSITIVE_INFINITY;
        if (rankA !== rankB) return rankA - rankB;

        const avgA = Number(a.annual_avg ?? -Infinity);
        const avgB = Number(b.annual_avg ?? -Infinity);
        if (avgB !== avgA) return avgB - avgA;

        return a.full_name.localeCompare(b.full_name, undefined, {
          sensitivity: "base",
          numeric: true,
        });
      })
      .slice(0, 3);
  }, [annualRecapRows, isCscaSchool]);

  const periodTopThreeGroups = useMemo(() => {
    if (!annualPeriods.length || !annualRecapRows.length) return [];

    const periodGroups = annualPeriods
      .map((period, periodIndex) => {
        const rows = annualRecapRows
          .map((row) => {
            const periodCell = row.periods.find((p) => p.period_id === period.id) || null;
            const avg = periodCell?.avg ?? null;
            const rank = periodCell?.rank ?? null;

            return {
              student_id: row.student_id,
              full_name: row.full_name,
              matricule: row.matricule,
              avg,
              rank,
            };
          })
          .filter(
            (row) =>
              row.rank !== null &&
              row.rank !== undefined &&
              row.avg !== null &&
              row.avg !== undefined &&
              Number.isFinite(Number(row.avg))
          )
          .sort((a, b) => {
            const rankA =
              a.rank !== null && a.rank !== undefined
                ? Number(a.rank)
                : Number.POSITIVE_INFINITY;
            const rankB =
              b.rank !== null && b.rank !== undefined
                ? Number(b.rank)
                : Number.POSITIVE_INFINITY;
            if (rankA !== rankB) return rankA - rankB;

            const avgA = a.avg !== null && a.avg !== undefined ? Number(a.avg) : -Infinity;
            const avgB = b.avg !== null && b.avg !== undefined ? Number(b.avg) : -Infinity;
            if (avgB !== avgA) return avgB - avgA;

            return a.full_name.localeCompare(b.full_name, undefined, {
              sensitivity: "base",
              numeric: true,
            });
          })
          .slice(0, 3);

        return {
          period_id: period.id,
          label: shortPeriodLabel(period, periodIndex),
          rows,
        };
      })
      .filter((group) => group.rows.length > 0);

    const annualGroup = annualTopThreeRows.length
      ? [
          {
            period_id: "annual",
            label: "Annuel",
            rows: annualTopThreeRows.map((row) => ({
              student_id: row.student_id,
              full_name: row.full_name,
              matricule: row.matricule,
              avg: row.annual_avg,
              rank: row.annual_rank,
            })),
          },
        ]
      : [];

    return [...periodGroups, ...annualGroup];
  }, [annualPeriods, annualRecapRows, annualTopThreeRows]);

  const currentClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId) || null,
    [classes, selectedClassId]
  );

  const baseClassLabel = bulletinRaw?.class?.label || currentClass?.label || currentClass?.name || "Classe";
  const currentClassLabel = bulletinRaw?.specializedTrack
    ? baseClassLabel + (bulletinRaw.specializedTrack === "french" ? " — Enseignement français" : " — Enseignement arabe")
    : baseClassLabel;

  const currentAcademicYear =
    selectedAcademicYear ||
    bulletinRaw?.class?.academic_year ||
    currentClass?.academic_year ||
    "—";

  const currentHeadTeacher =
    headTeacherName || bulletinRaw?.class?.head_teacher?.display_name || "—";

  const currentPeriodLabel = periodTitle(bulletinRaw?.period || selectedPeriod);

  const summaryCounts = useMemo(() => {
    const rows = councilRows;
    const girls = rows.filter((r) => normalizeSex(r.sex || r.gender || null) === "F");
    const boys = rows.filter((r) => normalizeSex(r.sex || r.gender || null) === "M");
    const isRep = (r: CouncilStudentRow) => !!r.is_repeater;
    const isAff = (r: CouncilStudentRow) => !!(r.is_affecte ?? r.is_assigned);

    return {
      girls: girls.length,
      boys: boys.length,
      total: rows.length,
      girlsRep: girls.filter(isRep).length,
      boysRep: boys.filter(isRep).length,
      totalRep: rows.filter(isRep).length,
      girlsAff: girls.filter(isAff).length,
      boysAff: boys.filter(isAff).length,
      totalAff: rows.filter(isAff).length,
      girlsNonAff: girls.filter((r) => !isAff(r)).length,
      boysNonAff: boys.filter((r) => !isAff(r)).length,
      totalNonAff: rows.filter((r) => !isAff(r)).length,
    };
  }, [councilRows]);

  return (
    <>
      <style jsx global>{`
        :root {
          --pv-ink: #132945;
          --pv-accent: #72c9f0;
          --pv-grid: #d4dce7;
          --pv-head: #eef3f8;
          --pv-band: #132945;
          --pv-soft: #f6f8fb;
        }
        .pv-screen-wrap { max-width: 1200px; margin: 0 auto; padding: 16px; }
        .pv-document { display: flex; flex-direction: column; gap: 16px; padding-bottom: 24px; }
        .pv-page {
          width: 210mm; min-height: 297mm; padding: 10mm;
          box-sizing: border-box; background: #fff; color: #18263a;
          font-family: Arial, Helvetica, sans-serif; font-size: 11px; line-height: 1.35;
          box-shadow: 0 8px 30px #1329451c;
          margin: 0 auto; position: relative;
        }
        .pv-watermark {
          position: absolute; top: 50%; left: 50%; width: 112mm; height: 112mm;
          transform: translate(-50%, -50%); object-fit: contain; opacity: .14;
          z-index: 2; pointer-events: none; user-select: none;
          -webkit-print-color-adjust: exact; print-color-adjust: exact;
        }
        .pv-watermark-print { display: none; }
        .pv-header { border-bottom: 1px solid var(--pv-grid); padding-bottom: 8px; }
        .pv-title {
          margin-top: 10px; padding: 8px 10px; background: var(--pv-ink);
          border-bottom: 4px solid var(--pv-accent); color: #fff;
          font-size: 15px; font-weight: 800; line-height: 1.3; text-align: center;
        }
        .pv-brand-footer {
          margin-top: 18px; padding-top: 6px; border-top: 2px solid var(--pv-accent);
          text-align: center; color: #657386; font-size: 9px; line-height: 1.35;
          break-inside: avoid; page-break-inside: avoid;
        }
        .pv-brand-footer strong { display: block; color: var(--pv-ink); font-size: 10px; letter-spacing: .05em; }
        .pv-brand-footer strong span { color: var(--pv-accent); }
        .pv-grid-table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 11px; }
        .pv-grid-table th, .pv-grid-table td {
          border: 1px solid var(--pv-grid); padding: 5px 5px; vertical-align: middle;
          word-break: normal; overflow-wrap: break-word; line-height: 1.3;
          font-variant-numeric: tabular-nums;
        }
        .pv-grid-table th { background: var(--pv-accent); color: var(--pv-ink); text-align: center; font-weight: 700; }
        .pv-grid-table tbody tr:nth-child(even) { background: #eef3f8; }
        .pv-title, .pv-band, .pv-grid-table th { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .pv-grid-table thead { display: table-header-group; }
        .pv-grid-table tr { break-inside: avoid; page-break-inside: avoid; }
        .pv-grid-table thead th { overflow-wrap: normal; }
        .pv-band {
          background: var(--pv-band); color: #fff; font-weight: 800;
          padding: 5px 8px; font-size: 12px; text-transform: uppercase;
          letter-spacing: .025em; border-left: 3px solid var(--pv-accent);
          border-bottom: 2px solid var(--pv-accent);
          break-after: avoid; page-break-after: avoid;
        }
        .pv-mini { font-size: 10.5px; }
        .pv-xs { font-size: 10px; }
        .pv-center { text-align: center; }
        .pv-right { text-align: right; }
        .pv-summary-grid { display: grid; grid-template-columns: minmax(0,1.25fr) minmax(0,1fr); gap: 12px; align-items: start; }
        .pv-summary-grid > div { min-width: 0; }
        .pv-ruled {
          min-height: 126px; border: 1px solid var(--pv-grid); white-space: pre-wrap;
          overflow-wrap: break-word; background: #fff;
        }
        .pv-emargement-line { min-height: 26px; display: flex; align-items: flex-end; }
        .pv-members-table td { padding-top: 5px; padding-bottom: 5px; }
        .pv-signature-zone { break-inside: avoid; page-break-inside: avoid; margin-top: 28px; }
        .pv-sign-empty { min-height: 120px; }
        .pv-line-field { min-height: 28px; border-bottom: 1px solid var(--pv-grid); }
        .pv-manual-lines { display: flex; flex-direction: column; gap: 14px; }
        .pv-manual-lines > div { border-bottom: 1px solid var(--pv-grid); min-height: 18px; }
        .preview-overlay { background: #e2e8f1; }
        @media print {
          @page { size: A4 portrait; margin: 9mm 10mm; }
          html, body {
            margin: 0 !important; padding: 0 !important; height: auto !important;
            overflow: visible !important; background: #fff !important;
            -webkit-print-color-adjust: exact; print-color-adjust: exact;
          }
          /* Le portail est un enfant direct de body : le reste de l'application
             ne réserve aucune place sur la feuille imprimée. */
          body:has(> .pv-print-root) > :not(.pv-print-root) { display: none !important; }
          .pv-print-root {
            position: static !important; inset: auto !important; overflow: visible !important;
            display: block !important; padding: 0 !important; margin: 0 !important;
            background: #fff !important; height: auto !important;
          }
          .preview-actions, .screen-only { display: none !important; }
          .pv-document { display: block !important; margin: 0 !important; padding: 0 !important; }
          .pv-page {
            display: block !important; width: auto !important; min-height: 0 !important;
            height: auto !important; padding: 0 !important; margin: 0 !important;
            box-shadow: none !important; break-after: auto; page-break-after: auto;
          }
          .pv-watermark { display: none !important; }
          .pv-watermark-print {
            display: block !important; position: fixed; top: 50%; left: 50%;
          }
          .pv-page + .pv-page { break-before: page; page-break-before: always; }
          .pv-grid-table { break-inside: auto; }
          .pv-header, .pv-signature-zone { break-inside: avoid; page-break-inside: avoid; }
          .pv-summary-grid { break-inside: avoid; page-break-inside: avoid; }
          .pv-summary-grid > div { break-inside: avoid; page-break-inside: avoid; }
        }
      `}</style>

      <div className="pv-screen-wrap screen-only flex flex-col gap-4">
        <div className="rounded-3xl border border-slate-200 bg-gradient-to-r from-emerald-50 to-white p-5 shadow-sm">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <div className="mb-1 inline-flex items-center gap-2 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-700">
                <FileText className="h-3.5 w-3.5" />
                Conseil de classe
              </div>
              <h1 className="text-xl font-semibold text-slate-900">Procès-verbal du conseil de classe</h1>
              <p className="text-sm text-slate-600">
                Version impression optimisée, très proche du modèle papier, sans pages parasites.
                {bilingual && " Un procès-verbal par enseignement, résultats publiés exprimés sur 20."}
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="ghost" onClick={handleLoadCouncilData} disabled={loading || !selectedClassId}>
                <RefreshCw className="h-4 w-4" />
                Recharger
              </Button>
              <Button type="button" variant="ghost" onClick={() => setPreviewOpen(true)} disabled={!bulletinRaw || councilRows.length === 0}>
                Aperçu
              </Button>
              <Button
                type="button"
                onClick={() => {
                  if (!previewOpen) setPreviewOpen(true);
                  setTimeout(() => window.print(), 50);
                }}
                disabled={!bulletinRaw || councilRows.length === 0}
              >
                <Printer className="h-4 w-4" />
                Imprimer
              </Button>
            </div>
          </div>

          {bilingual ? (
            <div className="mt-4 max-w-lg">
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-500" htmlFor="council-class">Classe</label>
              <Select id="council-class" value={selectedClassId} disabled={classesLoading || loading}
                onChange={e => changeEducationScope({ ...educationScope, classId: e.target.value })}>
                <option value="">Sélectionner la classe…</option>
                {filteredClasses.map(cls => <option key={cls.id} value={cls.id}>{cls.label || cls.name || cls.level}</option>)}
              </Select>
            </div>
          ) : (
          <EducationScopeFilter
            value={educationScope}
            onChange={changeEducationScope}
            classes={filteredClasses}
            disabled={classesLoading || loading || decisionSaving}
            title="Contexte du conseil de classe"
            className="mt-4"
          />
          )}

          <div className="mt-4 grid gap-3 md:grid-cols-6">
            {bilingual && <div className="md:col-span-2">
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-500" htmlFor="council-track">Enseignement</label>
              <Select id="council-track" value={councilTrack} disabled={loading}
                onChange={e => { resetCouncilPreview(); setCouncilTrack(e.target.value as TeachingTrack); }}>
                <option value="french">Enseignement français</option>
                <option value="arabic">Enseignement arabe</option>
              </Select>
            </div>}
            {seriesRosterLoading && <p className="md:col-span-2 text-sm text-slate-500">Vérification des séries pédagogiques…</p>}
            {seriesRosterError && <p role="alert" className="md:col-span-2 text-sm text-rose-700">{seriesRosterError}</p>}
            {councilSeriesChoices.length > 0 && (
              <div className="md:col-span-2">
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">Classe pédagogique</label>
                <Select value={selectedCouncilSeries} onChange={e => changeCouncilSeries(e.target.value)} disabled={loading || decisionSaving}>
                  <option value="">Sélectionner la série…</option>
                  {councilSeriesChoices.map(series => <option key={series} value={series}>{COUNCIL_SERIES_LABELS[series]}</option>)}
                </Select>
              </div>
            )}
            <div className="md:col-span-2">
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">Année scolaire</label>
              <Select
                value={selectedAcademicYear}
                onChange={(e) => {
                  setSelectedAcademicYear(e.target.value);
                  setEducationScope((current) => ({
                    ...current,
                    levelCode: "",
                    classId: "",
                  }));
                  setSelectedPeriodId("");
                  setDateFrom("");
                  setDateTo("");
                  setSelectedCouncilSeries("");
                  resetCouncilPreview();
                }}
                disabled={loading || decisionSaving || periodsLoading || academicYears.length === 0}
              >
                <option value="">{academicYears.length === 0 ? "Non configuré" : "Toutes années…"}</option>
                {academicYears.map((year) => (
                  <option key={year} value={year}>{year}</option>
                ))}
              </Select>
            </div>

            <div className="md:col-span-2">
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">Période</label>
              <Select
                value={selectedPeriodId}
                onChange={(e) => { resetCouncilPreview(); setSelectedPeriodId(e.target.value); }}
                disabled={loading || decisionSaving || periodsLoading || filteredPeriods.length === 0}
              >
                <option value="">{filteredPeriods.length === 0 ? "Aucune période" : "Sélectionner…"}</option>
                {filteredPeriods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label || p.short_label || p.code || `${p.start_date} → ${p.end_date}`}
                  </option>
                ))}
              </Select>
            </div>

            <div className="md:col-span-2">
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">Du</label>
              <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
            </div>

            <div className="md:col-span-2">
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">Au</label>
              <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
            </div>

            <div className="md:col-span-2 flex items-end">
              <Button type="button" className="w-full" onClick={handleLoadCouncilData} disabled={loading || !selectedClassId || !dateFrom || !dateTo || seriesRosterLoading || Boolean(seriesRosterError) || (councilSeriesChoices.length > 0 && !selectedCouncilSeries)}>
                {loading ? "Chargement…" : "Charger le procès-verbal"}
              </Button>
            </div>

            <div className="md:col-span-2">
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">Date du conseil</label>
              <Input type="date" value={councilDate} onChange={(e) => setCouncilDate(e.target.value)} />
            </div>

            <div className="md:col-span-2">
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">Professeur principal</label>
              <Input value={headTeacherName} onChange={(e) => setHeadTeacherName(e.target.value)} />
            </div>

            <div className="md:col-span-2">
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">Chef d&apos;établissement / Directeur</label>
              <Input value={chairName} onChange={(e) => setChairName(e.target.value)} />
            </div>

            <div className="md:col-span-6">
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">Observation générale</label>
              <Input value={generalObservation} onChange={(e) => setGeneralObservation(e.target.value)} placeholder="Observation générale de la séance…" />
            </div>

            <div className="md:col-span-3">
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">Problèmes de la classe</label>
              <Textarea rows={5} value={problemsText} onChange={(e) => setProblemsText(e.target.value)} placeholder="Difficultés observées…" />
            </div>

            <div className="md:col-span-3">
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">Propositions de solutions</label>
              <Textarea rows={5} value={solutionsText} onChange={(e) => setSolutionsText(e.target.value)} placeholder="Mesures proposées…" />
            </div>
          </div>

          {activeStudentIds.length > 0 ? (
            <div className="mt-3 rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-xs text-emerald-700">
              Élèves actifs pris en compte : {activeStudentIds.length}.
            </div>
          ) : null}

          {errorMsg ? (
            <div className="mt-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {errorMsg}
            </div>
          ) : null}

          {bulletinRaw && selectedClassId && selectedPeriodId && selectedAcademicYear && !selectedPeriod?.primary_event_code ? (
            <SchoolReportObservationsPanel
              classId={selectedClassId}
              academicYear={selectedAcademicYear}
              periodId={selectedPeriodId}
              students={councilRows.map(row => ({
                id: row.student_id,
                name: row.full_name,
                // Une distinction est proposée automatiquement, jamais une sanction.
                // Les sanctions (AVT/BT) doivent être décidées par un responsable.
                suggestion: row.mentions.distinction === "excellence" ? "TH + Excellence"
                  : row.mentions.distinction === "honour" ? "THF"
                  : row.mentions.distinction === "encouragement" ? "THE"
                  : "",
              }))}
            />
          ) : null}

          {isLastSelectedPeriod && annualDecisionRows.length > 0 ? (
            <section
              className="mt-4 rounded-2xl border border-slate-200 bg-white p-4"
              aria-labelledby="end-of-year-decisions-title"
            >
              <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                <div>
                  <h2
                    id="end-of-year-decisions-title"
                    className="text-sm font-bold uppercase tracking-wide text-slate-900"
                  >
                    Décisions de fin d’année
                  </h2>
                  <p className="mt-1 text-xs text-slate-600">
                    La moyenne annuelle calculée reste immuable. Seule une dérogation ADMIS
                    validée peut ajouter le repêchage strictement nécessaire pour atteindre 10,00.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    disabled={decisionSaving || decisionStorageAvailable !== true}
                    onClick={validateCouncilYearDecisions}
                  >
                    {decisionSaving ? "Validation…" : "Valider les décisions"}
                  </Button>
                </div>
              </div>

              {decisionStorageAvailable === false ? (
                <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  {decisionStorageMessage ||
                    "Stockage indisponible : les propositions restent en lecture seule."}
                </div>
              ) : decisionStorageMessage ? (
                <div className="mt-3 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-800">
                  {decisionStorageMessage}
                </div>
              ) : null}

              <div className="mt-3 overflow-x-auto">
                <table className="min-w-[1450px] w-full border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-100 text-left text-[11px] uppercase tracking-wide text-slate-600">
                      <th className="border border-slate-200 px-2 py-2">Nom</th>
                      <th className="border border-slate-200 px-2 py-2 text-center">Moyenne annuelle calculée</th>
                      <th className="border border-slate-200 px-2 py-2 text-center">Rang annuel</th>
                      <th className="border border-slate-200 px-2 py-2 text-center">Conduite</th>
                      <th className="border border-slate-200 px-2 py-2 text-center">Proposition Mon Cahier</th>
                      <th className="border border-slate-200 px-2 py-2">Dérogation et motif</th>
                      <th className="border border-slate-200 px-2 py-2 text-center">Décision du Conseil</th>
                      <th className="border border-slate-200 px-2 py-2 text-center">Ajustement Conseil</th>
                      <th className="border border-slate-200 px-2 py-2 text-center">Moyenne annuelle officielle</th>
                      <th className="border border-slate-200 px-2 py-2 text-center">Décision officielle</th>
                    </tr>
                  </thead>
                  <tbody>
                    {annualDecisionRows.map((row) => {
                      const draft = row.draft;
                      const enabled = draft?.enabled === true;
                      return (
                        <tr key={`decision-${row.student_id}`} className="align-top">
                          <td className="border border-slate-200 px-2 py-2 font-semibold text-slate-900">
                            {row.full_name}
                          </td>
                          <td className="border border-slate-200 px-2 py-2 text-center font-semibold">
                            {formatNumber(row.annual_avg)}
                          </td>
                          <td className="border border-slate-200 px-2 py-2 text-center">
                            {formatRankNC(row.annual_rank)}
                          </td>
                          <td className="border border-slate-200 px-2 py-2 text-center">
                            {formatNumber(row.conductOn20)}
                          </td>
                          <td className="border border-slate-200 px-2 py-2 text-center font-bold">
                            {row.automatic_proposal || "—"}
                          </td>
                          <td className="border border-slate-200 px-2 py-2">
                            <label className="inline-flex items-center gap-2 font-medium text-slate-700">
                              <input
                                type="checkbox"
                                checked={enabled}
                                disabled={
                                  decisionStorageAvailable !== true || !row.decision_manageable
                                }
                                onChange={(event) =>
                                  updateCouncilDecisionDraft(row.student_id, (current) => ({
                                    ...current,
                                    enabled: event.target.checked,
                                    state: "draft",
                                    dirty: true,
                                  }))
                                }
                              />
                              Déroger
                            </label>
                            {enabled ? (
                              <div className="mt-2 grid gap-2">
                                <Select
                                  value={draft?.decision || ""}
                                  disabled={decisionStorageAvailable !== true}
                                  onChange={(event) =>
                                    updateCouncilDecisionDraft(row.student_id, (current) => ({
                                      ...current,
                                      decision: event.target.value as "ADMIS" | "REDOUBLE",
                                      state: "draft",
                                      dirty: true,
                                    }))
                                  }
                                >
                                  <option value="ADMIS">ADMIS</option>
                                  <option value="REDOUBLE">REDOUBLE</option>
                                </Select>
                                <Input
                                  value={draft?.reason || ""}
                                  disabled={decisionStorageAvailable !== true}
                                  placeholder="Motif obligatoire si la décision diffère"
                                  onChange={(event) =>
                                    updateCouncilDecisionDraft(row.student_id, (current) => ({
                                      ...current,
                                      reason: event.target.value,
                                      state: "draft",
                                      dirty: true,
                                    }))
                                  }
                                />
                                <span className="text-[10px] uppercase tracking-wide text-slate-500">
                                  {draft?.state === "validated" ? "Validée" : "Brouillon — non officiel"}
                                </span>
                              </div>
                            ) : null}
                          </td>
                          <td className="border border-slate-200 px-2 py-2 text-center font-bold">
                            {row.council_decision || "—"}
                          </td>
                          <td className="border border-slate-200 px-2 py-2 text-center font-bold">
                            {formatCouncilAdjustment(row.council_adjustment)}
                          </td>
                          <td className="border border-slate-200 px-2 py-2 text-center font-extrabold">
                            {formatNumber(row.official_annual_average)}
                          </td>
                          <td className="border border-slate-200 px-2 py-2 text-center font-extrabold">
                            {row.official_decision || "—"}
                            {row.override_applied ? (
                              <div className="mt-1 text-[10px] font-semibold text-emerald-700">
                                Conseil validé
                              </div>
                            ) : null}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}
        </div>
      </div>

      {previewOpen && bulletinRaw && councilRows.length > 0 && typeof document !== "undefined" ? createPortal(
        <div className="pv-print-root preview-overlay fixed inset-0 z-[80] overflow-auto p-2 md:p-6">
          <div className="preview-actions sticky top-2 z-10 mb-3 flex justify-end gap-2">
            <Button variant="ghost" type="button" onClick={() => setPreviewOpen(false)}>
              <X className="h-4 w-4" />
              Fermer
            </Button>
            <Button variant="ghost" type="button" onClick={handleLoadCouncilData} disabled={loading || !selectedClassId}>
              <RefreshCw className="h-4 w-4" />
              Recharger
            </Button>
            <Button type="button" onClick={() => window.print()}>
              <Printer className="h-4 w-4" />
              Imprimer
            </Button>
          </div>

          <div className="pv-document">
            {institution?.institution_logo_url ? (
              <img src={institution.institution_logo_url} alt="" aria-hidden="true" className="pv-watermark pv-watermark-print" />
            ) : null}
            <div className="pv-page">
              {institution?.institution_logo_url ? (
                <img src={institution.institution_logo_url} alt="" aria-hidden="true" className="pv-watermark" />
              ) : null}
              <OfficialHeader
                institution={institution}
                classLabel={currentClassLabel}
                title={`PROCÈS-VERBAL DU CONSEIL DE LA CLASSE DE ${String(currentClassLabel || "").toUpperCase()}`}
              />

              <div className="mt-2 grid grid-cols-3 gap-3 text-[11px]">
                <div>
                  <div><strong>Prof. principal :</strong> {currentHeadTeacher}</div>
                  <div className="mt-1"><strong>Classe :</strong> {currentClassLabel}</div>
                  <div className="mt-1"><strong>Période :</strong> {currentPeriodLabel}</div>
                </div>
                <div className="text-center">
                  <div><strong>Année :</strong> {currentAcademicYear}</div>
                  <div className="mt-1"><strong>Date :</strong> {formatDateFR(councilDate)}</div>
                </div>
                <div>
                  <div><strong>{institution?.institution_head_title || "Directeur"} :</strong> {chairName || institution?.institution_head_name || "—"}</div>
                  <div className="mt-1"><strong>Observation :</strong> {generalObservation || "—"}</div>
                </div>
              </div>

              {bulletinRaw.specializedTrack && <p className="mt-2 text-xs">
                Moyennes et statistiques exprimées sur 20 pour ce procès-verbal uniquement.
                Les rangs sont ceux du moteur pédagogique de l’enseignement sélectionné. Les distinctions sont des propositions. Les décisions annuelles restent hors de ce procès-verbal.
                {councilRows.some(row => row.general_avg === null) && " Résultats incomplets : les moyennes non validées restent NC."}
              </p>}
              <div className="mt-3">
                <OfficialBand>Compte rendu</OfficialBand>
                <table className="pv-grid-table mt-1 pv-mini">
                  <thead><tr>
                    <th style={{ width: "24%" }}>Effectifs</th>
                    <th>Inscrits</th><th>Redoublants</th><th>Affectés</th><th>Non affectés</th>
                  </tr></thead>
                  <tbody>
                    <tr>
                      <OfficialTd>Filles</OfficialTd>
                      <OfficialTd center>{summaryCounts.girls}</OfficialTd>
                      <OfficialTd center>{bulletinRaw.specializedTrack ? "—" : summaryCounts.girlsRep}</OfficialTd>
                      <OfficialTd center>{bulletinRaw.specializedTrack ? "—" : summaryCounts.girlsAff}</OfficialTd>
                      <OfficialTd center>{bulletinRaw.specializedTrack ? "—" : summaryCounts.girlsNonAff}</OfficialTd>
                    </tr>
                    <tr>
                      <OfficialTd>Garçons</OfficialTd>
                      <OfficialTd center>{summaryCounts.boys}</OfficialTd>
                      <OfficialTd center>{bulletinRaw.specializedTrack ? "—" : summaryCounts.boysRep}</OfficialTd>
                      <OfficialTd center>{bulletinRaw.specializedTrack ? "—" : summaryCounts.boysAff}</OfficialTd>
                      <OfficialTd center>{bulletinRaw.specializedTrack ? "—" : summaryCounts.boysNonAff}</OfficialTd>
                    </tr>
                    <tr>
                      <OfficialTd strong>Total</OfficialTd>
                      <OfficialTd center strong>{summaryCounts.total}</OfficialTd>
                      <OfficialTd center strong>{bulletinRaw.specializedTrack ? "—" : summaryCounts.totalRep}</OfficialTd>
                      <OfficialTd center strong>{bulletinRaw.specializedTrack ? "—" : summaryCounts.totalAff}</OfficialTd>
                      <OfficialTd center strong>{bulletinRaw.specializedTrack ? "—" : summaryCounts.totalNonAff}</OfficialTd>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="mt-3">
                <OfficialBand>Liste de classe</OfficialBand>
                <table className="pv-grid-table mt-1">
                  <thead>
                    <tr>
                      <th style={{ width: "5%" }}>No</th>
                      <th style={{ width: "32%" }}>Nom et prénom</th>
                      <th style={{ width: "16%" }}>No Matr.</th>
                      <th style={{ width: "15%" }}>Date de naissance</th>
                      <th style={{ width: "9%" }}>Moyenne</th>
                      <th style={{ width: "7%" }}>Rang</th>
                      <th style={{ width: "5%" }}>TH+EX</th>
                      <th style={{ width: "6%" }}>TH+F</th>
                      <th style={{ width: "5%" }}>TH+ENC</th>
                    </tr>
                  </thead>
                  <tbody>
                    {councilRows.map((row, index) => (
                      <tr key={row.student_id}>
                        <OfficialTd center>{index + 1}</OfficialTd>
                        <OfficialTd strong>{row.full_name}</OfficialTd>
                        <OfficialTd>{row.matricule || "—"}</OfficialTd>
                        <OfficialTd>{formatDateFR(row.birthdate || row.birth_date)}</OfficialTd>
                        <OfficialTd center>{formatNumber(row.general_avg)}</OfficialTd>
                        <OfficialTd center>{formatRankNC(row.rank)}{selectedCouncilSeries && row.rank !== null ? `/${councilRows.length}` : ""}</OfficialTd>
                        <OfficialTd center>{row.mentions.distinction === "excellence" ? "X" : ""}</OfficialTd>
                        <OfficialTd center>{row.mentions.distinction === "honour" ? "X" : ""}</OfficialTd>
                        <OfficialTd center>{row.mentions.distinction === "encouragement" ? "X" : ""}</OfficialTd>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-3">
                <div>
                  <OfficialBand>Statistiques de classe</OfficialBand>
                  <table className="pv-grid-table mt-1 pv-mini">
                    <thead>
                      <tr>
                        <th rowSpan={2}>Total</th>
                        <th rowSpan={2}>Classés</th>
                        <th colSpan={2}>Moy ≥ 10</th>
                        <th colSpan={2}>10 &gt; M ≥ 8,5</th>
                        <th colSpan={2}>Moy &lt; 8,5</th>
                        <th colSpan={3}>Moyenne de la classe</th>
                      </tr>
                      <tr>
                        <th>Nombre</th>
                        <th>%</th>
                        <th>Nombre</th>
                        <th>%</th>
                        <th>Nombre</th>
                        <th>%</th>
                        <th>Mini</th>
                        <th>Maxi</th>
                        <th>Moy.</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <OfficialTd center>{classStats.effectif}</OfficialTd>
                        <OfficialTd center>{classStats.classed}</OfficialTd>
                        <OfficialTd center>{classStats.above10}</OfficialTd>
                        <OfficialTd center>{formatPercent(classStats.above10, classStats.classed)}</OfficialTd>
                        <OfficialTd center>{classStats.between85And10}</OfficialTd>
                        <OfficialTd center>{formatPercent(classStats.between85And10, classStats.classed)}</OfficialTd>
                        <OfficialTd center>{classStats.below85}</OfficialTd>
                        <OfficialTd center>{formatPercent(classStats.below85, classStats.classed)}</OfficialTd>
                        <OfficialTd center>{formatNumber(classStats.lowest)}</OfficialTd>
                        <OfficialTd center>{formatNumber(classStats.highest)}</OfficialTd>
                        <OfficialTd center>{formatNumber(classStats.classAvg)}</OfficialTd>
                      </tr>
                    </tbody>
                  </table>
                </div>

              </div>
              <div className="mt-3 pv-summary-grid">
                <div>
                  <div>
                    <OfficialBand>Les 3 premiers — {currentPeriodLabel}</OfficialBand>
                    <table className="pv-grid-table mt-1 pv-mini">
                      <thead>
                        <tr>
                          <th style={{ width: "16%" }}>Rg</th>
                          <th>Nom et prénom</th>
                          <th style={{ width: "23%" }}>Moy.</th>
                        </tr>
                      </thead>
                      <tbody>
                        {currentPeriodTopThreeRows.length > 0 ? (
                          currentPeriodTopThreeRows.map((row) => (
                            <tr key={`current-top-${row.student_id}`}>
                              <OfficialTd center strong>{formatRankNC(row.rank)}</OfficialTd>
                              <OfficialTd strong>{row.full_name}</OfficialTd>
                              <OfficialTd center strong>{formatNumber(row.general_avg)}</OfficialTd>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <OfficialTd center colSpan={3}>Aucune moyenne disponible</OfficialTd>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>

                </div>
                <div className="flex flex-col gap-3">
                  <div>
                    <OfficialBand>Distinctions</OfficialBand>
                    <table className="pv-grid-table mt-1 pv-mini">
                      <thead>
                        <tr>
                          <th>Distinctions</th>
                          <th style={{ width: "28%" }}>Nombre</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr><OfficialTd>TH + Excellence</OfficialTd><OfficialTd center>{classStats.excellence}</OfficialTd></tr>
                        <tr><OfficialTd>TH + Félicitations</OfficialTd><OfficialTd center>{classStats.honour}</OfficialTd></tr>
                        <tr><OfficialTd>TH + Encouragement</OfficialTd><OfficialTd center>{classStats.encouragement}</OfficialTd></tr>
                      </tbody>
                    </table>
                  </div>

                </div>
              </div>
              <div className="mt-3">
                  <div>
                    <OfficialBand>Avertissements et sanctions</OfficialBand>
                    <table className="pv-grid-table mt-1 pv-mini">
                      <thead>
                        <tr>
                          <th>Type</th>
                          <th style={{ width: "18%" }}>Nombre</th>
                          <th>Type</th>
                          <th style={{ width: "18%" }}>Nombre</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <OfficialTd>Avertissement Travail</OfficialTd>
                          <OfficialTd center>{classStats.warningWork}</OfficialTd>
                          <OfficialTd>Avert. Conduite</OfficialTd>
                          <OfficialTd center>{classStats.warningConduct}</OfficialTd>
                        </tr>
                        <tr>
                          <OfficialTd>Blâme Travail</OfficialTd>
                          <OfficialTd center>{classStats.blameWork}</OfficialTd>
                          <OfficialTd>Blâme Conduite</OfficialTd>
                          <OfficialTd center>{classStats.blameConduct}</OfficialTd>
                        </tr>
                      </tbody>
                    </table>
                  </div>
              </div>

              <BrandFooter />
            </div>

            <div className="pv-page compact">
              {institution?.institution_logo_url ? (
                <img src={institution.institution_logo_url} alt="" aria-hidden="true" className="pv-watermark" />
              ) : null}
              <div className="pv-title mb-3">STATISTIQUES ET ANALYSE — {currentClassLabel.toUpperCase()}</div>
              <OfficialBand>Statistiques par discipline</OfficialBand>
              <table className="pv-grid-table mt-1 pv-mini">
                <thead>
                  <tr>
                    <th style={{ width: "24%" }}>Matière</th>
                    <th style={{ width: "9%" }}>Effectif</th>
                    <th style={{ width: "9%" }}>N ≥ 10</th>
                    <th style={{ width: "9%" }}>%</th>
                    <th style={{ width: "11%" }}>10 &gt; M ≥ 8,5</th>
                    <th style={{ width: "9%" }}>%</th>
                    <th style={{ width: "9%" }}>M &lt; 8,5</th>
                    <th style={{ width: "9%" }}>%</th>
                    <th style={{ width: "11%" }}>Moy.</th>
                  </tr>
                </thead>
                <tbody>
                  {disciplineStats.map((s) => {
                    const base = s.noted_count || 0;
                    return (
                      <tr key={s.subject_id}>
                        <OfficialTd strong>{s.subject_name}</OfficialTd>
                        <OfficialTd center>{s.noted_count}</OfficialTd>
                        <OfficialTd center>{s.gte10}</OfficialTd>
                        <OfficialTd center>{formatPercent(s.gte10, base)}</OfficialTd>
                        <OfficialTd center>{s.between85And10}</OfficialTd>
                        <OfficialTd center>{formatPercent(s.between85And10, base)}</OfficialTd>
                        <OfficialTd center>{s.lt85}</OfficialTd>
                        <OfficialTd center>{formatPercent(s.lt85, base)}</OfficialTd>
                        <OfficialTd center>{formatNumber(s.avg20)}</OfficialTd>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <div className="mt-3">
                <OfficialBand>Analyse</OfficialBand>
                <div className="mt-1 grid grid-cols-2 gap-3">
                  <div>
                    <div className="pv-band">Problèmes de la classe</div>
                    <div className="pv-ruled p-3 text-[11px] leading-6">{problemsText?.trim() || " "}</div>
                  </div>
                  <div>
                    <div className="pv-band">Propositions de solution</div>
                    <div className="pv-ruled p-3 text-[11px] leading-6">{solutionsText?.trim() || " "}</div>
                  </div>
                </div>
              </div>

              <BrandFooter />
            </div>

            <div className="pv-page pv-members-page compact">
              {institution?.institution_logo_url ? (
                <img src={institution.institution_logo_url} alt="" aria-hidden="true" className="pv-watermark" />
              ) : null}
              <OfficialHeader
                institution={institution}
                classLabel={currentClassLabel}
                title={`MEMBRES DU CONSEIL ET ÉMARGEMENTS — ${String(currentClassLabel || "").toUpperCase()}`}
              />

              <div className="mt-2 grid grid-cols-3 gap-3 text-[11px]">
                <div><strong>Classe :</strong> {currentClassLabel}</div>
                <div className="text-center"><strong>Période :</strong> {currentPeriodLabel}</div>
                <div className="text-right"><strong>Année :</strong> {currentAcademicYear}</div>
              </div>

              <div className="mt-3 flex-1">
                <OfficialBand>Enseignants et émargements</OfficialBand>
                <table className="pv-grid-table pv-members-table mt-1 pv-mini">
                  <thead>
                    <tr>
                      <th style={{ width: "7%" }}>No</th>
                      <th style={{ width: "35%" }}>Enseignant</th>
                      <th style={{ width: "33%" }}>Discipline(s)</th>
                      <th style={{ width: "25%" }}>Émargement</th>
                    </tr>
                  </thead>
                  <tbody>
                    {councilTeacherRows.map((row, index) => (
                      <tr key={`${row.teacherName}-${index}`}>
                        <OfficialTd center>{index + 1}</OfficialTd>
                        <OfficialTd strong>{row.teacherName}</OfficialTd>
                        <OfficialTd>{row.subjectsLabel || "—"}</OfficialTd>
                        <OfficialTd>
                          <div className="pv-emargement-line">
                            <div className="w-full border-b border-slate-400" />
                          </div>
                        </OfficialTd>
                      </tr>
                    ))}

                    {Array.from({ length: Math.max(0, 2 - councilTeacherRows.length) }).map((_, idx) => (
                      <tr key={`blank-member-${idx}`}>
                        <OfficialTd center>{councilTeacherRows.length + idx + 1}</OfficialTd>
                        <OfficialTd>&nbsp;</OfficialTd>
                        <OfficialTd>&nbsp;</OfficialTd>
                        <OfficialTd>
                          <div className="pv-emargement-line">
                            <div className="w-full border-b border-slate-400" />
                          </div>
                        </OfficialTd>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="pv-signature-zone mt-auto pt-4">
                <div className="grid grid-cols-2 items-end gap-10 text-[12px]">
                  <div>
                    <div className="mb-1 font-semibold">Professeur principal</div>
                    <div className="h-14 border-b border-slate-400" />
                    <div className="pt-2 text-[13px]">{currentHeadTeacher || "—"}</div>
                  </div>

                  <div className="text-right">
                    <div className="mb-2">
                      {(institution?.institution_region || "").trim()
                        ? `${institution?.institution_region}, le ${formatDateFR(councilDate)}`
                        : formatDateFR(councilDate)}
                    </div>
                    <div className="mb-1 font-semibold">{institution?.institution_head_title || "Le Directeur"}</div>
                    <div className="ml-auto h-14 w-full border-b border-slate-400" />
                    <div className="pt-2 text-[13px]">{chairName || institution?.institution_head_name || "—"}</div>
                  </div>
                </div>
              </div>

              <BrandFooter />
            </div>


            {annualPeriods.length > 0 && annualRecapRows.length > 0 ? (
              <div className="pv-page">
                {institution?.institution_logo_url ? (
                  <img src={institution.institution_logo_url} alt="" aria-hidden="true" className="pv-watermark" />
                ) : null}
                <OfficialHeader
                  institution={institution}
                  classLabel={currentClassLabel}
                  title={`FICHE RECAPITULATIVE ANNUELLE DE LA CLASSE DE ${String(currentClassLabel || "").toUpperCase()}`}
                />

                <div className="mt-3 grid grid-cols-2 gap-3 text-[11px]">
                  <div><strong>Périodes prises en compte :</strong> {annualPeriods.map((p, idx) => shortPeriodLabel(p, idx)).join(" • ")}</div>
                  <div className="text-right">
                    <strong>Moyenne annuelle de classe :</strong> {formatNumber(annualRecapStats.classAvg)}
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-5 gap-2 text-[11px]">
                  <QuickCell label="Effectif" value={String(annualRecapStats.effectif)} />
                  <QuickCell label="Meilleure moy." value={formatNumber(annualRecapStats.highest)} />
                  <QuickCell label="Plus faible moy." value={formatNumber(annualRecapStats.lowest)} />
                  <QuickCell label="TH + Excellence" value={String(annualRecapStats.excellence)} />
                  <QuickCell label="TH + Félicitations" value={String(annualRecapStats.honour)} />
                  <QuickCell label="TH + Encouragement" value={String(annualRecapStats.encouragement)} />
                </div>

                {periodTopThreeGroups.length > 0 ? (
                  <div className="mt-3">
                    <OfficialBand>Les 3 premiers de la classe par période et annuelle</OfficialBand>
                    <div className="mt-1 grid grid-cols-2 gap-2">
                      {periodTopThreeGroups.map((group) => (
                        <div key={`period-top-${group.period_id}`} className="min-w-0">
                          <div className="border border-slate-300 bg-slate-100 px-2 py-1 text-center text-[10px] font-bold uppercase text-slate-800">
                            {group.label}
                          </div>
                          <table className="pv-grid-table pv-xs">
                            <thead>
                              <tr>
                                <th style={{ width: "16%" }}>Rg</th>
                                <th>Nom et prénom</th>
                                <th style={{ width: "22%" }}>Moy.</th>
                              </tr>
                            </thead>
                            <tbody>
                              {group.rows.map((row) => (
                                <tr key={`${group.period_id}-${row.student_id}`}>
                                  <OfficialTd center strong>{formatRankNC(row.rank)}</OfficialTd>
                                  <OfficialTd strong>{row.full_name}</OfficialTd>
                                  <OfficialTd center strong>{formatNumber(row.avg)}</OfficialTd>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}

                <div className="mt-3">
                  <OfficialBand>Récapitulatif des moyennes générales et annuelles</OfficialBand>
                  <table className="pv-grid-table mt-1 pv-xs">
                    <thead>
                      <tr>
                        <th style={{ width: "4%" }}>No</th>
                        <th style={{ width: "22%" }}>Nom et prénom</th>
                        <th style={{ width: "12%" }}>No Matr.</th>
                        {annualPeriods.map((p, idx) => (
                          <React.Fragment key={p.id}>
                            <th style={{ width: "7%" }}>{shortPeriodLabel(p, idx)}<br />Moy.</th>
                            <th style={{ width: "5%" }}>{shortPeriodLabel(p, idx)}<br />Rg</th>
                          </React.Fragment>
                        ))}
                        <th style={{ width: "7%" }}>Moy. calculée</th>
                        <th style={{ width: "5%" }}>Rg ann.</th>
                        <th style={{ width: "6%" }}>Conduite</th>
                        <th style={{ width: "10%" }}>Distinction annuelle</th>
                        <th style={{ width: "9%" }}>Proposition</th>
                        <th style={{ width: "6%" }}>Ajust.</th>
                        <th style={{ width: "7%" }}>Moy. officielle</th>
                        <th style={{ width: "10%" }}>Décision officielle</th>
                      </tr>
                    </thead>
                    <tbody>
                      {annualDecisionRows.map((row, index) => (
                        <tr key={row.student_id}>
                          <OfficialTd center>{index + 1}</OfficialTd>
                          <OfficialTd strong>{row.full_name}</OfficialTd>
                          <OfficialTd>{row.matricule || "—"}</OfficialTd>
                          {row.periods.map((p) => (
                            <React.Fragment key={p.period_id}>
                              <OfficialTd center>{formatNumber(p.avg)}</OfficialTd>
                              <OfficialTd center>{formatRankNC(p.rank)}</OfficialTd>
                            </React.Fragment>
                          ))}
                          <OfficialTd center strong>{formatNumber(row.annual_avg)}</OfficialTd>
                          <OfficialTd center>{formatRankNC(row.annual_rank)}</OfficialTd>
                          <OfficialTd center>{formatNumber(row.conductOn20)}</OfficialTd>
                          <OfficialTd center>{row.distinction_annual}</OfficialTd>
                          <OfficialTd center strong>{row.automatic_proposal || "—"}</OfficialTd>
                          <OfficialTd center strong>{formatCouncilAdjustment(row.council_adjustment)}</OfficialTd>
                          <OfficialTd center strong>{formatNumber(row.official_annual_average)}</OfficialTd>
                          <OfficialTd center strong>{row.official_decision || "—"}</OfficialTd>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-3">
                  <div>
                    <OfficialBand>Distinctions annuelles</OfficialBand>
                    <table className="pv-grid-table mt-1 pv-mini">
                      <thead>
                        <tr>
                          <th>Libellé</th>
                          <th style={{ width: "25%" }}>Nombre</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr><OfficialTd>TH + Excellence</OfficialTd><OfficialTd center>{annualRecapStats.excellence}</OfficialTd></tr>
                        <tr><OfficialTd>TH + Félicitations</OfficialTd><OfficialTd center>{annualRecapStats.honour}</OfficialTd></tr>
                        <tr><OfficialTd>TH + Encouragement</OfficialTd><OfficialTd center>{annualRecapStats.encouragement}</OfficialTd></tr>
                      </tbody>
                    </table>
                  </div>
                  <div>
                    <OfficialBand>Observations</OfficialBand>
                    <div className="pv-ruled p-3 text-[11px] leading-6">
                      {yearRecapLoading
                        ? "Calcul du récapitulatif annuel en cours…"
                        : ""}
                    </div>
                  </div>
                </div>

                <BrandFooter />
              </div>
            ) : null}
          </div>
        </div>, document.body
      ) : null}
    </>
  );
}

/* ───────── Small components ───────── */

function OfficialHeader({
  institution,
  classLabel,
  title,
}: {
  institution: InstitutionSettings | null;
  classLabel: string;
  title: string;
}) {
  const institutionName = String(
    institution?.institution_name || classLabel || "Établissement"
  ).trim();

  const metaParts = [
    institution?.institution_postal_address,
    institution?.institution_phone ? `Tél : ${institution.institution_phone}` : "",
    institution?.institution_email,
    institution?.institution_status,
    institution?.institution_code ? `Code : ${institution.institution_code}` : "",
  ]
    .map((x) => String(x || "").trim())
    .filter(Boolean);

  return (
    <div className="pv-header bg-white">
      <div className="grid grid-cols-[1fr_86px_1fr] items-start gap-3">
        <div className="text-[9.5px] leading-4 text-[#18263a]">
          <div className="font-bold uppercase">
            {institution?.country_name || "République de Côte d'Ivoire"}
          </div>
          <div>{institution?.country_motto || "Union - Discipline - Travail"}</div>
          <div className="mt-1 h-[1px] w-20 bg-[#d4dce7]" />
          <div className="mt-1 uppercase">
            {institution?.institution_region || ""}
          </div>
        </div>

        <div className="flex flex-col items-center justify-start">
          <div className="flex h-[60px] w-[60px] items-center justify-center overflow-hidden bg-white p-1">
            {institution?.institution_logo_url ? (
              <img
                src={institution.institution_logo_url}
                alt="Logo établissement"
                className="h-full w-full object-contain"
              />
            ) : (
              <div className="text-center text-[8px] font-semibold uppercase text-slate-400">
                Logo
              </div>
            )}
          </div>
        </div>

        <div className="text-right text-[9.5px] leading-4 text-[#18263a]">
          <div className="font-bold uppercase">
            {institution?.ministry_name || "Ministère de l'Éducation Nationale"}
          </div>
          <div className="mt-1 font-semibold uppercase">
            {institutionName}
          </div>
          {institution?.institution_code ? (
            <div className="text-[9px]">Code : {institution.institution_code}</div>
          ) : null}
        </div>
      </div>

      <div className="mt-1 text-center">
        <div className="text-[14px] font-black uppercase leading-tight tracking-[0.03em] text-[#132945]">
          {institutionName}
        </div>

        {metaParts.length > 0 ? (
          <div className="mt-[2px] text-[8.5px] leading-tight text-slate-600">
            {metaParts.join(" • ")}
          </div>
        ) : null}

      </div>

      <h1 className="pv-title">
        {title}
      </h1>
    </div>
  );
}

function BrandFooter() {
  return (
    <div className="pv-brand-footer">
      <strong>MON CAHIER <span>·</span> NEXA DIGITAL</strong>
      <span>www.mon-cahier.com · </span>
      <span>La plateforme idéale pour une école connectée, l’école du futur.</span>
    </div>
  );
}

function OfficialBand({ children }: { children: React.ReactNode }) {
  return <div className="pv-band">{children}</div>;
}

function OfficialTd({
  children,
  center = false,
  strong = false,
  colSpan,
}: {
  children?: React.ReactNode;
  center?: boolean;
  strong?: boolean;
  colSpan?: number;
}) {
  return (
    <td
      colSpan={colSpan}
      className={[
        center ? "pv-center" : "",
        strong ? "font-bold" : "",
      ].join(" ")}
    >
      {children}
    </td>
  );
}

function QuickCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="border px-2 py-2 text-center text-[11px]" style={{ borderColor: "var(--pv-grid)", background: "var(--pv-soft)" }}>
      <div className="font-semibold uppercase">{label}</div>
      <div className="mt-1 text-[13px] font-bold">{value}</div>
    </div>
  );
}
