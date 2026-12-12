"use client";

import { resolveTeachingDocumentSignatories } from "@/lib/franco-arabic-document-signatories";

import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import EducationScopeFilter from "@/components/admin/EducationScopeFilter";
import { parseSchoolCyclesSettings, resolveSchoolCycleForClass, type TeachingTrack } from "@/lib/school-cycles";
import { readPrimaryEventsCatalog } from "@/lib/grades/primary-evaluation-events";
import { readStudentProgramSettings } from "@/lib/school-student-programs";
import { primaryDistinctionRows, primaryAcademicHonour } from "@/lib/primary-distinction-results";
import type { SpecializedBulletinPayload } from "@/lib/server/specialized-bulletin";
import {
  classMatchesEducationScope,
  DEFAULT_EDUCATION_SCOPE,
  getClassLevelCode,
  type EducationScopedClass,
  type EducationScopeValue,
} from "@/lib/education-scope";
import {
  AlertTriangle,
  Award,
  BookOpen,
  CheckCircle2,
  Crown,
  FileClock,
  GraduationCap,
  Loader2,
  Medal,
  Printer,
  QrCode,
  RefreshCw,
  Save,
  School,
  Sparkles,
  Star,
  Trophy,
  Users,
  XCircle,
} from "lucide-react";
import {
  DISTINCTION_TIER_LABELS,
  evaluateStudentEligibility,
  normalizeDistinctionSettings,
  subjectBelongsToFamily,
  type DistinctionSettings,
  type DistinctionTier,
  type StudentPalmaresMode,
} from "@/lib/distinctions";

type SchoolClass = EducationScopedClass & {
  id: string;
  label: string;
  level?: string | null;
  academic_year?: string | null;
};

type AcademicYear = {
  code: string;
  label?: string | null;
  is_current?: boolean | null;
};

type GradePeriod = {
  id: string;
  academic_year: string;
  code?: string | null;
  label?: string | null;
  short_label?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  order_index?: number | null;
  is_active?: boolean | null;
};

type InstitutionMeta = {
  settings_json?: unknown;
  institution_name: string;
  institution_logo_url?: string;
  institution_region?: string;
  institution_status?: string;
  institution_head_name?: string;
  institution_head_title?: string;
  country_name?: string;
  country_motto?: string;
  ministry_name?: string;
  institution_code?: string;
};

type BulletinSubject = {
  subject_id: string;
  subject_name: string;
  coeff_bulletin?: number | null;
  include_in_average?: boolean | null;
};

type BulletinItem = {
  student_id: string;
  full_name: string;
  matricule?: string | null;
  photo_url?: string | null;
  general_avg?: number | null;
  official_track_code?: string | null;
  ranking_series?: string | null;
  conduct_avg?: number | null;
  rank?: number | null;
  coverage_is_complete?: boolean | null;
  coverage_status?: string | null;
  per_subject?: Array<{
    subject_id: string;
    avg20?: number | null;
    coeff_bulletin?: number | null;
    not_followed?: boolean | null;
    is_assigned?: boolean | null;
    is_nc?: boolean | null;
  }>;
};

type BulletinResponse = {
  ok: boolean;
  error?: string;
  class?: {
    id: string;
    label: string;
    level?: string | null;
    academic_year?: string | null;
  };
  period?: {
    code?: string | null;
    label?: string | null;
    short_label?: string | null;
  };
  subjects?: BulletinSubject[];
  items?: BulletinItem[];
  specialized?: SpecializedBulletinPayload;
};

type ConductItem = {
  student_id: string;
  total?: number | null;
  conduct_final_avg20?: number | null;
  absence_count?: number | null;
  tardy_count?: number | null;
  breakdown?: {
    assiduite?: number | null;
    tenue?: number | null;
    moralite?: number | null;
    discipline?: number | null;
  };
};

type ConductResponse = {
  items?: ConductItem[];
  error?: string;
};

type LoadedClass = {
  classInfo: SchoolClass;
  subjects: BulletinSubject[];
  students: Array<
    BulletinItem & {
      conductDetails?: ConductItem | null;
    }
  >;
};

type Candidate = {
  student_id: string;
  full_name: string;
  matricule?: string | null;
  photo_url?: string | null;
  class_id: string;
  class_label: string;
  class_level?: string | null;
  promotion_key: string;
  average_denominator?: 10 | 20;
  teaching_track?: TeachingTrack;
  academic_only?: boolean;
  general_avg: number | null;
  ranking_avg: number | null;
  conduct_avg: number | null;
  official_rank: number | null;
  honour_rank: number | null;
  family_subject_count: number;
  absence_count: number | null;
  tardy_count: number | null;
  tier: DistinctionTier | null;
  status: "eligible" | "review" | "ineligible";
  reasons: string[];
};

const MODE_LABELS: Record<StudentPalmaresMode, string> = {
  individual: "Tableaux individuels",
  general: "Top 3 par promotion",
  science: "Excellence scientifique",
  literature: "Excellence littéraire",
};

const MODE_DESCRIPTIONS: Record<StudentPalmaresMode, string> = {
  individual: "Tous les élèves remplissant automatiquement les règles de mérite et de conduite.",
  general: "Les trois premières places de la promotion, toutes classes confondues, selon la moyenne générale du bulletin.",
  science: "Les trois premières places scientifiques de chaque classe, selon la moyenne pondérée des matières scientifiques.",
  literature: "Les trois premières places littéraires de chaque classe, selon la moyenne pondérée des matières littéraires.",
};

function numberOrNull(value: unknown) {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function formatAverage(value: number | null | undefined) {
  const parsed = numberOrNull(value);
  return parsed === null ? "—" : parsed.toFixed(2).replace(".", ",");
}

function formatDate(value: string | null | undefined) {
  if (!value) return "—";
  try {
    return new Intl.DateTimeFormat("fr-FR", { dateStyle: "long" }).format(new Date(`${value}T12:00:00`));
  } catch {
    return value;
  }
}

const DISTINCTION_QR_CACHE = new Map<string, string>();
let distinctionQrLibPromise: Promise<any> | null = null;

function studentVerificationKey(mode: StudentPalmaresMode, candidate: Pick<Candidate, "class_id" | "student_id">) {
  return `student:students_${mode}:${candidate.class_id}:${candidate.student_id}`;
}

async function generateVerificationQr(code: string) {
  const cleanCode = String(code || "").trim();
  if (!cleanCode || typeof window === "undefined") return "";
  const url = `${window.location.origin}/v/distinction/${cleanCode}`;
  const cached = DISTINCTION_QR_CACHE.get(url);
  if (cached) return cached;
  if (!distinctionQrLibPromise) distinctionQrLibPromise = import("qrcode");
  const mod: any = await distinctionQrLibPromise;
  const toDataURL = mod?.toDataURL || mod?.default?.toDataURL;
  if (typeof toDataURL !== "function") return "";
  const dataUrl = await toDataURL(url, { width: 220, margin: 1, errorCorrectionLevel: "Q" });
  if (dataUrl) DISTINCTION_QR_CACHE.set(url, dataUrl);
  return dataUrl || "";
}

async function generateVerificationQrs(codes: Record<string, string>) {
  const entries = await Promise.all(
    Object.entries(codes).map(async ([key, code]) => [key, await generateVerificationQr(code)] as const),
  );
  return Object.fromEntries(entries.filter(([, value]) => Boolean(value)));
}

function safeText(value: unknown, fallback = "") {
  const text = String(value ?? "").trim();
  return text || fallback;
}

function tierShortLabel(tier: DistinctionTier | null) {
  if (tier === "excellence") return "Excellence";
  if (tier === "felicitations") return "Félicitations";
  if (tier === "encouragement") return "Encouragement";
  return "Tableau d’honneur";
}

function palmaresRankLabel(mode: StudentPalmaresMode, rank: number | null | undefined) {
  if (mode === "general") {
    if (rank === 1) return "Major de promotion";
    if (rank === 2) return "Vice-major de promotion";
    if (rank === 3) return "3e lauréat de la promotion";
    return "Lauréat de la promotion";
  }
  if (mode === "science") {
    if (rank === 1) return "Major scientifique de la classe";
    if (rank === 2) return "Vice-major scientifique de la classe";
    if (rank === 3) return "3e lauréat scientifique de la classe";
    return "Lauréat scientifique de la classe";
  }
  if (mode === "literature") {
    if (rank === 1) return "Major littéraire de la classe";
    if (rank === 2) return "Vice-major littéraire de la classe";
    if (rank === 3) return "3e lauréat littéraire de la classe";
    return "Lauréat littéraire de la classe";
  }
  return "Tableau d’honneur";
}

function competitionRanks<T>(rows: T[], score: (row: T) => number | null) {
  const sorted = rows
    .map((row) => ({ row, value: numberOrNull(score(row)) }))
    .filter((entry): entry is { row: T; value: number } => entry.value !== null)
    .sort((a, b) => b.value - a.value);

  let previousValue: number | null = null;
  let previousRank = 0;
  return sorted.map((entry, index) => {
    const rank =
      previousValue !== null && Math.abs(entry.value - previousValue) < 0.0001
        ? previousRank
        : index + 1;
    previousValue = entry.value;
    previousRank = rank;
    return { row: entry.row, rank };
  });
}

async function readJson<T>(response: Response): Promise<T> {
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(String((json as any)?.message || (json as any)?.error || `Erreur HTTP ${response.status}`));
  }
  return json as T;
}

function familyAverage(
  student: BulletinItem,
  subjects: BulletinSubject[],
  family: "science" | "literature",
  settings: DistinctionSettings,
) {
  const subjectMap = new Map(subjects.map((subject) => [String(subject.subject_id), subject]));
  let weighted = 0;
  let totalCoeff = 0;
  let count = 0;
  let available = 0;

  for (const cell of student.per_subject || []) {
    const subject = subjectMap.get(String(cell.subject_id));
    if (!subject) continue;
    if (subject.include_in_average === false || cell.not_followed === true || cell.is_assigned === false) continue;
    if (!subjectBelongsToFamily(subject, family, settings.students)) continue;
    const coeff = numberOrNull(cell.coeff_bulletin ?? subject.coeff_bulletin) ?? 1;
    if (coeff <= 0) continue;
    available += 1;
    const average = numberOrNull(cell.avg20);
    if (cell.is_nc === true || average === null || average < 0 || average > 20) continue;
    weighted += average * coeff;
    totalCoeff += coeff;
    count += 1;
  }

  return {
    average: totalCoeff > 0 ? Math.round((weighted / totalCoeff) * 10000) / 10000 : null,
    count,
    required: Math.max(1, Math.min(settings.students.min_family_subjects, available)),
  };
}

function StatusBadge({ status }: { status: Candidate["status"] }) {
  if (status === "eligible") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800">
        <CheckCircle2 className="h-3.5 w-3.5" /> Éligible
      </span>
    );
  }
  if (status === "review") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800">
        <AlertTriangle className="h-3.5 w-3.5" /> À vérifier
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-1 text-xs font-bold text-rose-800">
      <XCircle className="h-3.5 w-3.5" /> Non éligible
    </span>
  );
}

function StudentPortrait({ candidate, size = "large" }: { candidate: Candidate; size?: "small" | "large" }) {
  const classes = size === "large" ? "h-36 w-28" : "h-24 w-20";
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null);
  return candidate.photo_url && failedPhoto !== candidate.photo_url ? (
    <img
      src={candidate.photo_url}
      alt={candidate.full_name}
      loading="eager"
      decoding="async"
      onError={() => setFailedPhoto(candidate.photo_url || null)}
      className={`${classes} rounded-2xl border-4 border-white object-cover shadow-xl ring-1 ring-slate-300`}
    />
  ) : (
    <div className={`${classes} grid place-items-center rounded-2xl border-4 border-white bg-gradient-to-br from-slate-100 to-slate-200 shadow-xl ring-1 ring-slate-300`}>
      <GraduationCap className={size === "large" ? "h-14 w-14 text-slate-400" : "h-9 w-9 text-slate-400"} />
    </div>
  );
}

function OfficialHeader({ institution }: { institution: InstitutionMeta }) {
  return (
    <div className="official-header grid grid-cols-[1fr_auto_1fr] items-start gap-4 text-[11px] font-semibold uppercase leading-snug text-slate-700">
      <div className="text-left">
        <div>{safeText(institution.country_name, "République de Côte d’Ivoire")}</div>
        <div className="mt-1 normal-case italic">{safeText(institution.country_motto, "Union · Discipline · Travail")}</div>
        <div className="mt-3">{safeText(institution.ministry_name, "Ministère de l’Éducation Nationale")}</div>
      </div>
      <div className="flex min-w-[110px] justify-center">
        {institution.institution_logo_url ? (
          <img src={institution.institution_logo_url} alt="Logo établissement" className="h-24 w-24 object-contain" />
        ) : (
          <div className="grid h-20 w-20 place-items-center rounded-full border-2 border-amber-500 bg-amber-50">
            <School className="h-10 w-10 text-amber-700" />
          </div>
        )}
      </div>
      <div className="text-right">
        <div>{safeText(institution.institution_region, "Direction régionale")}</div>
        <div className="mt-3 text-[13px] font-black text-slate-900">
          {safeText(institution.institution_name, "Établissement")}
        </div>
        {institution.institution_code ? <div className="mt-1">Code : {institution.institution_code}</div> : null}
      </div>
    </div>
  );
}

function CertificateFrame({
  institution,
  candidate,
  period,
  academicYear,
  mode,
  verificationCode,
  verificationQr,
}: {
  institution: InstitutionMeta;
  candidate: Candidate;
  period: GradePeriod | null;
  academicYear: string;
  mode: StudentPalmaresMode;
  verificationCode?: string;
  verificationQr?: string;
}) {
  const direction = resolveTeachingDocumentSignatories(institution.settings_json, {
    academicYear, classIds: [candidate.class_id], tracks: candidate.teaching_track ? [candidate.teaching_track] : undefined, institutionHeadName: institution.institution_head_name,
    institutionHeadTitle: institution.institution_head_title,
  });
  const distinctionLabel =
    mode === "individual"
      ? tierShortLabel(candidate.tier)
      : palmaresRankLabel(mode, candidate.honour_rank);
  const averageLabel = mode === "science" ? "Moy. scientifique" : mode === "literature" ? "Moy. littéraire" : "Moyenne /" + (candidate.average_denominator || 20);
  const displayedAverage = mode === "individual" ? candidate.general_avg : candidate.ranking_avg;
  return (
    <section className="print-sheet certificate-sheet relative mx-auto overflow-hidden bg-[#fffdf7] p-[13mm] text-slate-900 shadow-2xl print:shadow-none">
      <div className="absolute inset-[6mm] border-[3px] border-double border-amber-700" />
      <div className="absolute inset-[9mm] border border-amber-300" />
      <div className="absolute left-[9mm] top-[9mm] h-16 w-16 border-l-4 border-t-4 border-slate-900" />
      <div className="absolute right-[9mm] top-[9mm] h-16 w-16 border-r-4 border-t-4 border-slate-900" />
      <div className="absolute bottom-[9mm] left-[9mm] h-16 w-16 border-b-4 border-l-4 border-slate-900" />
      <div className="absolute bottom-[9mm] right-[9mm] h-16 w-16 border-b-4 border-r-4 border-slate-900" />
      <div className="absolute -right-20 top-32 h-64 w-64 rounded-full border-[32px] border-amber-100/60" />
      <div className="absolute -left-20 bottom-20 h-56 w-56 rounded-full border-[28px] border-slate-100/80" />

      <div className="relative z-10 flex h-full flex-col">
        <OfficialHeader institution={institution} />

        <div className="certificate-heading mt-6 text-center">
          <div className="inline-flex items-center gap-3 rounded-full border border-amber-300 bg-amber-50 px-5 py-2 text-xs font-black uppercase tracking-[0.28em] text-amber-900">
            <Sparkles className="h-4 w-4" /> Distinction scolaire <Sparkles className="h-4 w-4" />
          </div>
          <h1 className="mt-4 font-serif text-4xl font-black uppercase tracking-[0.08em] text-slate-950">
            {mode === "individual" ? "Tableau d’honneur" : "Distinction d’excellence"}
          </h1>
          <div className="mx-auto mt-3 h-1 w-40 rounded-full bg-gradient-to-r from-transparent via-amber-600 to-transparent" />
          <p className="mt-3 text-lg font-bold text-amber-800">{distinctionLabel}</p>
        </div>

        <div className="certificate-identity mt-7 grid grid-cols-[auto_1fr_auto] items-center gap-7 rounded-[32px] border border-amber-200 bg-white/80 px-7 py-6 shadow-sm">
          <StudentPortrait candidate={candidate} />
          <div className="text-center">
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">Décerné à</p>
            <h2 className="mt-2 font-serif text-[32px] font-black leading-tight text-slate-950">{candidate.full_name}</h2>
            <p className="mt-3 text-lg font-bold text-slate-700">Classe de {candidate.class_label}</p>
            <p className="mt-5 text-[15px] leading-relaxed text-slate-600">
              {mode === "individual" ? (candidate.academic_only ? "En reconnaissance de ses résultats académiques au cours de la composition." : "En reconnaissance de ses résultats, de sa conduite exemplaire et de son engagement constant au cours de la période.") : "En reconnaissance de ses résultats académiques et de son classement au cours de la période."}
            </p>
          </div>
          <div className="certificate-score grid h-32 w-32 place-items-center rounded-full border-[7px] border-double border-amber-600 bg-gradient-to-br from-amber-50 to-amber-100 text-center shadow-lg">
            <div>
              <Crown className="mx-auto h-8 w-8 text-amber-700" />
              <div className="mt-1 text-2xl font-black text-slate-950">{formatAverage(displayedAverage === null ? null : displayedAverage * (candidate.average_denominator || 20) / 20)}</div>
              <div className="text-[10px] font-black uppercase tracking-wide text-slate-500">{averageLabel}</div>
            </div>
          </div>
        </div>

        <div className="certificate-metrics mt-6 grid grid-cols-3 gap-4">
          <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-center">
            <div className="text-[10px] font-black uppercase tracking-[0.16em] text-slate-500">Conduite</div>
            <div className="mt-1 text-xl font-black text-slate-950">{formatAverage(candidate.conduct_avg)} / 20</div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-center">
            <div className="text-[10px] font-black uppercase tracking-[0.16em] text-slate-500">Rang</div>
            <div className="mt-1 text-xl font-black text-slate-950">{mode === "individual" ? (candidate.official_rank ? `${candidate.official_rank}${candidate.official_rank === 1 ? "er" : "e"}` : "—") : (candidate.honour_rank ? `${candidate.honour_rank}${candidate.honour_rank === 1 ? "er" : "e"}` : "—")}</div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-center">
            <div className="text-[10px] font-black uppercase tracking-[0.16em] text-slate-500">Période</div>
            <div className="mt-1 text-sm font-black text-slate-950">{safeText(period?.label || period?.short_label, "Période")}</div>
          </div>
        </div>

        <div className="certificate-signatures mt-auto grid grid-cols-[1fr_auto_1fr] items-end gap-7 pt-7 text-center">
          <div>
            <div className="mx-auto h-16 w-44 border-b border-slate-500" />
            <p className="mt-2 text-xs font-black uppercase tracking-wide">Le professeur principal</p>
          </div>
          <div className="flex min-w-[92px] flex-col items-center justify-end">
            {verificationQr ? (
              <>
                <img src={verificationQr} alt="QR de vérification" className="h-[78px] w-[78px] rounded-md border border-slate-300 bg-white p-1" />
                <p className="mt-1 text-[8px] font-black uppercase tracking-wide text-slate-500">Vérifier l’authenticité</p>
                <p className="max-w-[92px] truncate text-[7px] font-semibold text-slate-400">{verificationCode}</p>
              </>
            ) : (
              <div className="grid h-[78px] w-[78px] place-items-center rounded-md border border-dashed border-slate-300 bg-white/70">
                <QrCode className="h-8 w-8 text-slate-300" />
              </div>
            )}
          </div>
          <div>
            <div className="mx-auto flex h-16 w-52 items-end justify-center font-serif text-xl font-bold italic text-blue-950">
              {direction == null ? institution.institution_head_name || "" : direction[0]?.name || "Nom du directeur non renseigné"}
            </div>
            <div className="mx-auto w-52 border-b border-slate-500" />
            <p className="mt-2 text-xs font-black uppercase tracking-wide">
              {direction == null ? safeText(institution.institution_head_title, "La Direction") : direction[0]?.title || "Directeur"}
            </p>
          </div>
        </div>

        <div className="certificate-footer mt-7 flex items-center justify-between border-t border-amber-300 pt-3 text-[10px] font-semibold text-slate-500">
          <span>Année scolaire {academicYear}</span>
          <span>www.mon-cahier.com</span>
          <span>Édité le {new Intl.DateTimeFormat("fr-FR").format(new Date())}</span>
        </div>
      </div>
    </section>
  );
}

function PodiumCard({
  candidate,
  position,
  mode,
  verificationCode,
  verificationQr,
}: {
  candidate: Candidate;
  position: number;
  mode: StudentPalmaresMode;
  verificationCode?: string;
  verificationQr?: string;
}) {
  const podiumClass = position === 1 ? "podium-first" : position === 2 ? "podium-second" : "podium-third";
  const MedalIcon = position === 1 ? Crown : position === 2 ? Medal : Award;
  const label = mode === "science" ? "Moyenne scientifique" : mode === "literature" ? "Moyenne littéraire" : "Moyenne générale";
  return (
    <div className={`podium-card ${podiumClass} relative flex min-h-0 flex-col items-center rounded-[20px] border bg-white px-3 pb-3 pt-4 text-center shadow-lg`}>
      <div className="absolute -top-4 grid h-9 w-9 place-items-center rounded-full border-2 border-white bg-slate-950 text-white shadow-lg">
        <span className="text-xl font-black">{position}</span>
      </div>
      <MedalIcon className="mt-1 h-7 w-7 text-amber-600" />
      <div className="podium-portrait mt-1"><StudentPortrait candidate={candidate} size="small" /></div>
      <h3 className="mt-2 text-base font-black leading-tight text-slate-950">{candidate.full_name}</h3>
      <p className="mt-1 text-[10px] font-black uppercase tracking-wide text-amber-800">{palmaresRankLabel(mode, candidate.honour_rank)}</p>
      <p className="mt-1 text-[10px] font-bold uppercase tracking-wide text-slate-600">Classe : {candidate.class_label}</p>
      <div className="mt-2 w-full rounded-xl bg-slate-950 px-2 py-1.5 text-white">
        <div className="text-[9px] font-black uppercase tracking-[0.16em] text-slate-300">{label}</div>
        <div className="mt-0.5 text-xl font-black">{formatAverage(candidate.ranking_avg === null ? null : candidate.ranking_avg * (candidate.average_denominator || 20) / 20)} / {candidate.average_denominator || 20}</div>
      </div>
      <div className="mt-2 grid w-full grid-cols-2 gap-2 text-xs">
        <div className="rounded-xl bg-slate-100 px-2 py-2"><span className="block text-[9px] font-bold uppercase text-slate-500">Conduite</span><strong>{formatAverage(candidate.conduct_avg)}</strong></div>
        <div className="rounded-xl bg-slate-100 px-2 py-2"><span className="block text-[9px] font-bold uppercase text-slate-500">Rang officiel</span><strong>{candidate.official_rank || "—"}</strong></div>
      </div>
      {verificationQr ? (
        <div className="mt-2 flex w-full items-center justify-center gap-2 border-t border-slate-200 pt-1 text-left">
          <img src={verificationQr} alt="QR de vérification" className="h-9 w-9 rounded border border-slate-200 bg-white p-0.5" />
          <div><div className="text-[8px] font-black uppercase text-slate-500">Document authentique</div><div className="max-w-[115px] truncate text-[7px] font-semibold text-slate-400">{verificationCode}</div></div>
        </div>
      ) : null}
    </div>
  );
}

function PodiumSheet({
  institution,
  classLabel,
  candidates,
  period,
  academicYear,
  mode,
  verificationCodes = {},
  verificationQrs = {},
}: {
  institution: InstitutionMeta;
  classLabel: string;
  candidates: Candidate[];
  period: GradePeriod | null;
  academicYear: string;
  mode: StudentPalmaresMode;
  verificationCodes?: Record<string, string>;
  verificationQrs?: Record<string, string>;
}) {
  const direction = resolveTeachingDocumentSignatories(institution.settings_json, {
    academicYear, classIds: [...new Set(candidates.map(candidate => candidate.class_id))],
    tracks: candidates[0]?.teaching_track ? [candidates[0].teaching_track] : undefined,
    institutionHeadName: institution.institution_head_name, institutionHeadTitle: institution.institution_head_title,
  });
  return (
    <section className="print-sheet podium-sheet relative mx-auto overflow-hidden bg-[#fffdf7] p-[10mm] text-slate-900 shadow-2xl print:shadow-none">
      <div className="absolute inset-[6mm] border-[3px] border-double border-amber-700" />
      <div className="absolute inset-[9mm] border border-amber-300" />
      <div className="absolute left-1/2 top-24 h-80 w-80 -translate-x-1/2 rounded-full bg-amber-100/50 blur-3xl" />
      <div className="relative z-10 flex h-full flex-col">
        <OfficialHeader institution={institution} />
        <div className="podium-heading mt-2 text-center">
          <div className="inline-flex items-center gap-2 rounded-full bg-slate-950 px-4 py-2 text-[10px] font-black uppercase tracking-[0.24em] text-amber-300">
            <Trophy className="h-4 w-4" /> Palmarès d’excellence
          </div>
          <h1 className="mt-1 font-serif text-2xl font-black uppercase tracking-[0.08em] text-slate-950">{MODE_LABELS[mode]}</h1>
          <p className="mt-1 text-lg font-black text-amber-800">{mode === "general" ? `Niveau ${classLabel}` : `Classe de ${classLabel}`}</p>
          <p className="mt-1 text-xs font-semibold text-slate-500">{safeText(period?.label || period?.short_label, "Période")} · Année scolaire {academicYear}</p>
        </div>

        <div className={`podium-grid mx-auto mt-6 grid w-full max-w-5xl gap-3 ${candidates.length === 1 ? "grid-cols-1 max-w-sm" : candidates.length === 2 ? "grid-cols-2 max-w-2xl" : "grid-cols-3"}`}>
          {candidates.map((candidate) => {
            const verificationKey = studentVerificationKey(mode, candidate);
            return (
              <PodiumCard
                key={`${candidate.student_id}-${candidate.honour_rank}`}
                candidate={candidate}
                position={candidate.honour_rank || 1}
                mode={mode}
                verificationCode={verificationCodes[verificationKey]}
                verificationQr={verificationQrs[verificationKey]}
              />
            );
          })}
        </div>

        {candidates.length === 0 ? (
          <div className="mx-auto mt-16 max-w-xl rounded-3xl border border-dashed border-amber-400 bg-amber-50 px-8 py-10 text-center">
            <AlertTriangle className="mx-auto h-10 w-10 text-amber-700" />
            <p className="mt-3 text-lg font-black text-amber-950">Aucun lauréat ne remplit encore toutes les règles.</p>
          </div>
        ) : null}

        <div className="podium-signatures mt-auto grid grid-cols-2 items-end gap-20 pt-3 text-center">
          <div>
            <div className="mx-auto h-12 w-48 border-b border-slate-500" />
            <p className="mt-2 text-[10px] font-black uppercase tracking-wide">Le professeur principal</p>
          </div>
          <div>
            <div className="mx-auto flex h-12 w-52 items-end justify-center font-serif text-lg font-bold italic text-blue-950">{direction == null ? institution.institution_head_name || "" : direction[0]?.name || "Nom du directeur non renseigné"}</div>
            <div className="mx-auto w-52 border-b border-slate-500" />
            <p className="mt-2 text-[10px] font-black uppercase tracking-wide">{direction == null ? safeText(institution.institution_head_title, "La Direction") : direction[0]?.title || "Directeur"}</p>
          </div>
        </div>

        <div className="podium-footer mt-3 flex items-center justify-between gap-2 border-t border-amber-300 pt-2 text-[9px] font-semibold text-slate-500">
          <span>Classement par moyenne académique · Les ex æquo conservent leur rang.</span>
          <span>www.mon-cahier.com</span>
          <span>{new Intl.DateTimeFormat("fr-FR").format(new Date())}</span>
        </div>
      </div>
    </section>
  );
}

export default function DistinctionsStudentsPage() {
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [periods, setPeriods] = useState<GradePeriod[]>([]);
  const [institution, setInstitution] = useState<InstitutionMeta>({ institution_name: "Établissement" });
  const [settings, setSettings] = useState<DistinctionSettings>(() => normalizeDistinctionSettings(null));
  const [settingsSourceLabel, setSettingsSourceLabel] = useState("Règles générales Mon Cahier");
  const [academicYear, setAcademicYear] = useState("");
  const [primaryContext, setPrimaryContext] = useState(false);
  const [primaryTrack, setPrimaryTrack] = useState<TeachingTrack>("french");
  const [academicOnly, setAcademicOnly] = useState(false);
  const schoolCycles = useMemo(() => parseSchoolCyclesSettings(institution.settings_json), [institution.settings_json]);
  const primaryEnabled = schoolCycles.enabled && schoolCycles.enabledCycles.includes("primary");
  const primaryTracks = schoolCycles.teachingTracksByCycle.primary || [];
  const [periodId, setPeriodId] = useState("");
  const [educationScope, setEducationScope] =
    useState<EducationScopeValue>(DEFAULT_EDUCATION_SCOPE);
  const level = educationScope.levelCode;
  const classId = educationScope.classId;
  const [mode, setMode] = useState<StudentPalmaresMode>("general");
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loadedClasses, setLoadedClasses] = useState<LoadedClass[]>([]);
  const [publicationId, setPublicationId] = useState("");
  const [verificationCodes, setVerificationCodes] = useState<Record<string, string>>({});
  const [verificationQrs, setVerificationQrs] = useState<Record<string, string>>({});
  const [printLayout, setPrintLayout] = useState<"individual" | "podium">("individual");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError("");
      try {
        const [bootstrap, institutionData, settingsData] = await Promise.all([
          readJson<any>(await fetch("/api/admin/notes/bootstrap", { cache: "no-store" })),
          readJson<InstitutionMeta>(await fetch("/api/admin/institution/settings", { cache: "no-store" })),
          readJson<any>(await fetch("/api/admin/distinctions/settings", { cache: "no-store" })),
        ]);
        if (cancelled) return;
        const nextClasses = Array.isArray(bootstrap.classes) ? bootstrap.classes : [];
        const nextYears = Array.isArray(bootstrap.academic_years) ? bootstrap.academic_years : [];
        const currentYear = String(nextYears.find((year: AcademicYear) => year.is_current)?.code || nextYears[0]?.code || "");
        setClasses(nextClasses);
        setYears(nextYears);
        setInstitution(institutionData);
        const cycles = parseSchoolCyclesSettings(institutionData.settings_json);
        if (cycles.enabled && cycles.enabledCycles.includes("primary")) {
          setPrimaryContext(true);
          setPrimaryTrack((cycles.teachingTracksByCycle.primary || [])[0] || "french");
        }
        setSettings(normalizeDistinctionSettings(settingsData.settings));
        setSettingsSourceLabel(String(settingsData.source_label || (settingsData.source === "institution" ? "Règles personnalisées de l’établissement" : "Règles générales Mon Cahier")));
        setAcademicYear(currentYear);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Chargement impossible");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!academicYear) return;
    if (primaryContext) {
      const events = (readPrimaryEventsCatalog(institution.settings_json).years[academicYear]?.events || [])
        .filter(e => e.tracks.includes(primaryTrack) && e.kind === "official" && (!level || e.levels.some(v => v === level)))
        .sort((a,b) => a.date.localeCompare(b.date));
      const nextPeriods = events.map(e => ({ id: e.code, code: e.code, academic_year: academicYear, label: e.label, start_date: e.date, end_date: e.date }));
      const today = new Date().toISOString().slice(0,10);
      setPeriods(nextPeriods);
      setPeriodId([...nextPeriods].reverse().find(e => e.start_date <= today)?.id || nextPeriods[0]?.id || "");
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const params = new URLSearchParams({ academic_year: academicYear });
        const scopeWithoutClass = { ...educationScope, classId: "" };
        const representativeClass = classes.find(
          (row) =>
            (!academicYear || row.academic_year === academicYear) &&
            (!primaryEnabled || resolveSchoolCycleForClass(row,schoolCycles)==="secondary") &&
            classMatchesEducationScope(row, scopeWithoutClass),
        );
        const periodClassId = classId || representativeClass?.id || "";
        if (periodClassId) params.set("class_id", periodClassId);
        const data = await readJson<any>(
          await fetch(`/api/admin/institution/grading-periods?${params.toString()}`, { cache: "no-store" }),
        );
        if (cancelled) return;
        const nextPeriods = (Array.isArray(data.items) ? data.items : []).filter((period: GradePeriod) => period.is_active !== false);
        setPeriods(nextPeriods);
        setPeriodId(String(nextPeriods[0]?.id || ""));
      } catch (err) {
        if (!cancelled) {
          setPeriods([]);
          setPeriodId("");
          setError(err instanceof Error ? err.message : "Périodes indisponibles");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [academicYear, classId, classes, educationScope, primaryContext, primaryTrack, institution.settings_json, level, primaryEnabled, schoolCycles]);

  const yearClasses = useMemo(
    () => classes.filter((schoolClass) => !academicYear || String(schoolClass.academic_year || "") === academicYear),
    [classes, academicYear],
  );

  const primaryClasses = useMemo(() => {
    const policies = readStudentProgramSettings(institution.settings_json).years[academicYear]?.classes || {};
    return yearClasses.filter(c => resolveSchoolCycleForClass(c,schoolCycles) === "primary" &&
      (policies[c.id] ? policies[c.id].tracks.includes(primaryTrack) : primaryTracks.length === 1 && primaryTracks.includes(primaryTrack)));
  }, [yearClasses, institution.settings_json, academicYear, schoolCycles, primaryTrack, primaryTracks]);
  const levelClasses = useMemo(
    () =>
      yearClasses
        .filter((schoolClass) =>
          (!primaryEnabled || resolveSchoolCycleForClass(schoolClass,schoolCycles)==="secondary") && classMatchesEducationScope(schoolClass, {
            ...educationScope,
            classId: "",
          }),
        )
        .sort((a, b) => safeText(a.label).localeCompare(safeText(b.label), "fr", { numeric: true })),
    [educationScope, yearClasses, primaryEnabled, schoolCycles],
  );

  const selectedPeriod = useMemo(() => periods.find((period) => period.id === periodId) || null, [periods, periodId]);

  async function fetchClassResult(schoolClass: SchoolClass): Promise<LoadedClass> {
    if (!selectedPeriod?.start_date || !selectedPeriod?.end_date) throw new Error("La période sélectionnée n’a pas de dates complètes.");
    if (primaryContext) {
      const params = new URLSearchParams({class_id: schoolClass.id, academic_year: academicYear, primary_event_code: selectedPeriod.code || "", export_light: "1"});
      const bulletin = await readJson<BulletinResponse>(await fetch("/api/admin/grades/bulletin?" + params.toString(), {cache:"no-store"}));
      if (!bulletin.specialized || bulletin.class?.id !== schoolClass.id) throw Error("Résultats officiels du primaire indisponibles.");
      const students = primaryDistinctionRows(bulletin.specialized, primaryTrack);
      if (!students.length) throw Error("Aucun élève pour ce cursus : " + schoolClass.label);
      return {classInfo:{...schoolClass,label:schoolClass.label.toLocaleLowerCase("fr").includes(primaryTrack === "french" ? "français" : "arabe") ? schoolClass.label : schoolClass.label + " · " + (primaryTrack === "french" ? "Français" : "Arabe")},subjects:[],students};
    }
    const bulletinParams = new URLSearchParams({
      class_id: schoolClass.id,
      from: selectedPeriod.start_date,
      to: selectedPeriod.end_date,
      export_light: "1",
    });
    const conductParams = new URLSearchParams({
      class_id: schoolClass.id,
      from: selectedPeriod.start_date,
      to: selectedPeriod.end_date,
      academic_year: academicYear,
      period_code: safeText(selectedPeriod.code),
    });

    const [bulletin, conduct] = await Promise.all([
      readJson<BulletinResponse>(await fetch(`/api/admin/grades/bulletin?${bulletinParams.toString()}`, { cache: "no-store" })),
      fetch(`/api/admin/conduite/averages?${conductParams.toString()}`, { cache: "no-store" })
        .then(readJson<ConductResponse>)
        .catch((err): ConductResponse => {
          if (mode === "individual") throw err;
          return { items: [] };
        }),
    ]);

    const conductByStudent = new Map((conduct.items || []).map((item) => [String(item.student_id), item]));
    return {
      classInfo: {
        ...schoolClass,
        id: schoolClass.id,
        label: bulletin.class?.label || schoolClass.label,
        level: getClassLevelCode(schoolClass) || bulletin.class?.level || null,
        academic_year: bulletin.class?.academic_year || schoolClass.academic_year || null,
      },
      subjects: bulletin.subjects || [],
      students: (bulletin.items || []).map((student) => ({
        ...student,
        conductDetails: conductByStudent.get(String(student.student_id)) || null,
      })),
    };
  }

  async function generate() {
    setPublicationId("");
    setVerificationCodes({});
    setVerificationQrs({});
    setError("");
    setNotice("");
    setLoadedClasses([]);
    if (!selectedPeriod?.start_date || !selectedPeriod?.end_date) {
      setError("Choisis une période possédant une date de début et une date de fin.");
      return;
    }
    if (!primaryContext && !level && mode !== "general") {
      setError("Choisis une année de formation ou un niveau.");
      return;
    }

    const targetClasses =
      primaryContext ? primaryClasses.filter(c => (!level || c.level === level) && (!classId || c.id === classId) && (readPrimaryEventsCatalog(institution.settings_json).years[academicYear]?.events.find(e=>e.code===selectedPeriod.code)?.levels.some(v=>v===c.level) ?? false))
        : mode === "general"
        ? levelClasses
        : levelClasses.filter((schoolClass) => schoolClass.id === classId);

    if (!targetClasses.length) {
      setError("Aucune classe ne correspond à cette sélection.");
      return;
    }

    if (primaryContext && mode === "individual" && !academicOnly) {
      setError("Confirmez la règle de mérite académique sans conduite pour cette composition.");
      return;
    }
    setGenerating(true);
    try {
      const results: LoadedClass[] = [];
      for (let index = 0; index < targetClasses.length; index += 4) {
        const chunk = targetClasses.slice(index, index + 4);
        const rows = await Promise.all(chunk.map(fetchClassResult));
        results.push(...rows);
      }
      if (primaryContext) {
        const ids = results.flatMap(c => c.students.map(s => s.student_id));
        if (new Set(ids).size !== ids.length) throw Error("Un élève est inscrit dans plusieurs classes de ce cursus. Vérifiez les affectations.");
      }
      setLoadedClasses(results);
      const incomplete = primaryContext ? results.flatMap(c=>c.students).filter(s=>s.coverage_is_complete !== true).length : 0;
      setNotice(`${results.length} classe(s) analysée(s). ${incomplete ? incomplete + " élève(s) sans résultats complets : non classés. " : ""}Les bénéficiaires ont été déterminés automatiquement.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Analyse impossible");
    } finally {
      setGenerating(false);
    }
  }

  const candidates = useMemo<Candidate[]>(() => {
    const rows: Candidate[] = [];
    for (const loaded of loadedClasses) {
      for (const student of loaded.students) {
        const conductDetails = student.conductDetails || null;
        const conduct = numberOrNull(
          conductDetails?.conduct_final_avg20 ?? conductDetails?.total ?? student.conduct_avg,
        );
        const general = numberOrNull(student.general_avg);
        let ranking = general;
        let familyCount = 0;
        let familyRequired = 1;
        if (mode === "science" || mode === "literature") {
          const family = familyAverage(student, loaded.subjects, mode, settings);
          ranking = family.average;
          familyCount = family.count;
          familyRequired = family.required;
        }

        const eligibility = primaryContext && mode === "individual" && academicOnly
          ? primaryAcademicHonour(general, student.coverage_is_complete === true, settings.students)
          : evaluateStudentEligibility(
          {
            average: general,
            conduct,
            coverageComplete: student.coverage_is_complete,
            absenceCount: conductDetails?.absence_count ?? null,
          },
          settings.students,
        );

        // Le podium est un classement académique, indépendant des seuils du tableau d'honneur.
        const promotionLevel = safeText(student.ranking_series || student.official_track_code || loaded.classInfo.level, loaded.classInfo.label);
        const promotionKey = primaryContext ? ["primary", primaryTrack, classId || promotionLevel].join(":") : [loaded.classInfo.education_type || "general_secondary", loaded.classInfo.formation_code || "", promotionLevel].join(":");
        const hasValidAverage = ranking !== null && ranking >= 0 && ranking <= 20;
        const familyMode = mode === "science" || mode === "literature";
        const academicReasons = !hasValidAverage
          ? [familyMode ? "Aucune moyenne disponible dans ce domaine" : "Moyenne générale indisponible"]
          : familyMode && familyCount < familyRequired
            ? [`${familyCount} matière(s) exploitable(s) sur ${familyRequired} requise(s)`]
            : [];
        const reasons = mode === "individual" ? [...eligibility.reasons] : academicReasons;
        const status: Candidate["status"] = mode === "individual"
          ? eligibility.status
          : academicReasons.length === 0 ? "eligible" : "review";

        rows.push({
          student_id: student.student_id,
          full_name: student.full_name,
          matricule: student.matricule || null,
          photo_url: student.photo_url || null,
          class_id: loaded.classInfo.id,
          class_label: loaded.classInfo.label,
          class_level: primaryContext ? (classId ? loaded.classInfo.label : promotionLevel + " · " + (primaryTrack === "french" ? "Français" : "Arabe")) : mode === "general" ? promotionLevel : loaded.classInfo.level || null,
          promotion_key: promotionKey,
          average_denominator: primaryContext ? 10 : 20,
          teaching_track: primaryContext ? primaryTrack : undefined,
          academic_only: primaryContext && mode === "individual" && academicOnly,
          general_avg: general,
          ranking_avg: ranking,
          conduct_avg: conduct,
          official_rank: numberOrNull(student.rank),
          honour_rank: null,
          family_subject_count: familyCount,
          absence_count: numberOrNull(conductDetails?.absence_count),
          tardy_count: numberOrNull(conductDetails?.tardy_count),
          tier: mode === "individual" ? eligibility.tier : null,
          status,
          reasons,
        });
      }
    }
    return rows;
  }, [loadedClasses, mode, settings, primaryContext, primaryTrack, classId, academicOnly]);

  const rankedCandidates = useMemo(() => {
    if (mode === "individual") return candidates;

    const grouped = new Map<string, Candidate[]>();
    for (const candidate of candidates) {
      const key = mode === "general" ? candidate.promotion_key : candidate.class_id;
      const current = grouped.get(key) || [];
      current.push(candidate);
      grouped.set(key, current);
    }

    const ranked: Candidate[] = [];
    for (const rows of grouped.values()) {
      const rankable = rows.filter((row) => {
        if (numberOrNull(row.ranking_avg) === null) return false;
        return row.status === "eligible";
      });
      const ranks = new Map(
        competitionRanks(rankable, (row) => row.ranking_avg).map((entry) => [
          entry.row.student_id,
          entry.rank,
        ]),
      );
      ranked.push(
        ...rows.map((row) => ({
          ...row,
          honour_rank: ranks.get(row.student_id) ?? null,
        })),
      );
    }
    return ranked;
  }, [candidates, mode]);

  const winners = useMemo(() => {
    if (mode === "individual") {
      return candidates
        .filter((candidate) => candidate.status === "eligible")
        .sort(
          (a, b) =>
            a.class_label.localeCompare(b.class_label, "fr", { numeric: true }) ||
            Number(a.official_rank || 999) - Number(b.official_rank || 999),
        );
    }

    return rankedCandidates
      .filter(
        (candidate) =>
          candidate.status === "eligible" &&
          candidate.honour_rank !== null &&
          candidate.honour_rank <= 3,
      )
      .sort(
        (a, b) =>
          (mode === "general"
            ? safeText(a.class_level, "").localeCompare(safeText(b.class_level, ""), "fr", { numeric: true })
            : a.class_label.localeCompare(b.class_label, "fr", { numeric: true })) ||
          Number(a.honour_rank || 99) - Number(b.honour_rank || 99) ||
          Number(b.ranking_avg || 0) - Number(a.ranking_avg || 0),
      );
  }, [candidates, mode, rankedCandidates]);

  const winnerGroups = useMemo(() => {
    const groups = new Map<string, Candidate[]>();
    for (const winner of winners) {
      const key = mode === "general" ? winner.promotion_key : winner.class_id;
      const current = groups.get(key) || [];
      current.push(winner);
      groups.set(key, current);
    }
    return Array.from(groups.entries()).map(([id, rows]) => ({
      id,
      classLabel: mode === "general" ? rows[0]?.class_level || "Niveau" : rows[0]?.class_label || "Classe",
      rows: rows.sort(
        (a, b) =>
          Number(a.honour_rank || 99) - Number(b.honour_rank || 99) ||
          Number(b.ranking_avg || 0) - Number(a.ranking_avg || 0),
      ),
    }));
  }, [mode, winners]);

  const winnerPages = useMemo(
    () =>
      winnerGroups.flatMap((group) => {
        const pages: Array<{ id: string; classLabel: string; rows: Candidate[]; pageIndex: number }> = [];
        for (let index = 0; index < group.rows.length; index += 3) {
          pages.push({
            id: `${group.id}-${index / 3}`,
            classLabel: group.classLabel,
            rows: group.rows.slice(index, index + 3),
            pageIndex: index / 3,
          });
        }
        return pages;
      }),
    [winnerGroups],
  );

  const summary = useMemo(
    () => ({
      eligible: mode !== "individual" ? winners.length : candidates.filter((candidate) => candidate.status === "eligible").length,
      review: candidates.filter((candidate) => candidate.status === "review").length,
      ineligible: candidates.filter((candidate) => candidate.status === "ineligible").length,
    }),
    [candidates, mode, winners],
  );

  async function saveHistory() {
    if (!winners.length || !selectedPeriod) return null;
    if (publicationId && Object.keys(verificationCodes).length > 0) {
      return { publicationId, verificationCodes, verificationQrs };
    }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const classIds = Array.from(new Set(winners.map((winner) => winner.class_id)));
      const response = await fetch("/api/admin/distinctions/history", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: `students_${mode}`,
          title: `${MODE_LABELS[mode]} — ${safeText(selectedPeriod.label || selectedPeriod.short_label, "Période")}${primaryContext ? " · " + (primaryTrack === "french" ? "Français" : "Arabe") : ""}`,
          academic_year: academicYear,
          period_code: selectedPeriod.code || null,
          date_from: selectedPeriod.start_date || null,
          date_to: selectedPeriod.end_date || null,
          class_ids: classIds,
          recipient_count: winners.length,
          snapshot: {
            mode,
            level,
            ...(primaryContext ? { teaching_track: primaryTrack, academic_only: mode === "individual" && academicOnly, academic_thresholds_10: Object.fromEntries(Object.entries(settings.students.tiers).map(([key,rule])=>[key,rule.average_min/2])) } : {}),
            recipients: winners.map((winner) => ({
              student_id: winner.student_id,
              full_name: winner.full_name,
              class_id: winner.class_id,
              class_label: winner.class_label,
              general_avg: winner.general_avg,
              ranking_avg: winner.ranking_avg,
              average_denominator: winner.average_denominator || 20,
              teaching_track: winner.teaching_track || null,
              academic_only: winner.academic_only === true,
              conduct_avg: winner.conduct_avg,
              tier: winner.tier,
              honour_rank: winner.honour_rank,
              award_title:
                mode === "individual"
                  ? DISTINCTION_TIER_LABELS[winner.tier || "encouragement"]
                  : palmaresRankLabel(mode, winner.honour_rank),
            })),
          },
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(String(data?.message || data?.error || "Enregistrement impossible"));
      const nextCodes = data?.verification_codes && typeof data.verification_codes === "object" ? data.verification_codes : {};
      const nextQrs = await generateVerificationQrs(nextCodes);
      const nextPublicationId = String(data?.item?.id || "");
      setPublicationId(nextPublicationId);
      setVerificationCodes(nextCodes);
      setVerificationQrs(nextQrs);
      setNotice("Palmarès enregistré et cartons sécurisés par QR de vérification.");
      return { publicationId: nextPublicationId, verificationCodes: nextCodes, verificationQrs: nextQrs };
    } catch (err) {
      setError(err instanceof Error ? err.message : "Enregistrement impossible");
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function printSecuredCertificates(layout: "individual" | "podium" = "individual") {
    if (!winners.length) return;
    const result = await saveHistory();
    if (!result) return;
    setPrintLayout(layout);
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    if (document.fonts) await document.fonts.ready;
    const images = Array.from(document.querySelectorAll<HTMLImageElement>(".distinctions-print-zone img"));
    await Promise.race([Promise.allSettled(images.map((img) => img.decode())), new Promise<void>((resolve) => setTimeout(resolve, 8000))]);
    // La zone imprimable est isolée du shell et de ses hauteurs de page.
    document.body.classList.add("distinctions-printing");
    try {
      window.print();
    } finally {
      document.body.classList.remove("distinctions-printing");
    }
  }

  if (loading) {
    return (
      <div className="grid min-h-[65vh] place-items-center">
        <div className="text-center">
          <Loader2 className="mx-auto h-10 w-10 animate-spin text-amber-600" />
          <p className="mt-3 font-semibold text-slate-600">Préparation du module Distinctions…</p>
        </div>
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 lg:px-8">
      <style jsx global>{`
        .distinctions-print-zone { display: none; }
        .certificate-sheet { width: 297mm; min-height: 210mm; }
        .certificate-sheet .official-header img { width: 17mm; height: 17mm; }
        .certificate-heading { margin-top: 3mm; }
        .certificate-heading h1 { font-size: 30px; line-height: 1.15; margin-top: 2mm; }
        .certificate-heading > div:first-child { padding-top: 1mm; padding-bottom: 1mm; }
        .certificate-heading > div:nth-of-type(2), .certificate-heading > p { margin-top: 1mm; }
        .certificate-identity { margin-top: 3mm; padding: 3mm 5mm; gap: 5mm; }
        .certificate-identity h2 { font-size: 28px; line-height: 1.15; overflow-wrap: anywhere; }
        .certificate-identity p { margin-top: 1mm; }
        .certificate-identity > img, .certificate-identity > div:first-child { width: 22mm; height: 28mm; }
        .certificate-score { width: 28mm; height: 28mm; }
        .certificate-metrics { margin-top: 3mm; gap: 3mm; }
        .certificate-metrics > div { padding: 2mm; }
        .certificate-signatures { margin-top: auto; padding-top: 3mm; }
        .certificate-signatures > div:first-child > div, .certificate-signatures > div:last-child > div:first-child { height: 10mm; }
        .certificate-signatures > div:last-child > div:first-child { width: 100%; line-height: 1.1; font-size: 17px; }
        .certificate-signatures img, .certificate-signatures > div:nth-child(2) > div { width: 17mm; height: 17mm; }
        .certificate-footer { margin-top: 2mm; padding-top: 1mm; }
        .podium-portrait > img, .podium-portrait > div { width: 20mm; height: 25mm; }
        .podium-sheet { width: 297mm; min-height: 210mm; }
        .podium-sheet .official-header img { width: 16mm; height: 16mm; }
        .podium-card img[alt]:not([alt="QR de vérification"]) { height: 25mm; width: 20mm; }
        .podium-first { border-color: #d7a20c; transform: translateY(-12px); }
        .podium-second { border-color: #94a3b8; }
        .podium-third { border-color: #b87333; }
        @media print {
          @page { size: A4 landscape; margin: 5mm; }
          html, body {
            margin: 0 !important; padding: 0 !important; height: auto !important;
            min-height: 0 !important; overflow: visible !important; background: white !important;
            -webkit-print-color-adjust: exact; print-color-adjust: exact;
          }
          body:has(> .distinctions-print-zone) > :not(.distinctions-print-zone), body.distinctions-printing > :not(.distinctions-print-zone) { display: none !important; }
          .distinctions-print-zone {
            display: block !important; position: static !important; inset: auto !important;
            width: 100% !important; height: auto !important; margin: 0 !important; padding: 0 !important;
            overflow: visible !important; background: white !important;
          }
          .distinctions-print-zone .print-sheet {
            box-sizing: border-box !important; width: 100% !important; height: auto !important;
            margin: 0 auto !important; box-shadow: none !important; overflow: visible !important;
            break-inside: avoid; page-break-inside: avoid; break-after: auto; page-break-after: auto;
          }
          .distinctions-print-zone .print-sheet + .print-sheet { break-before: page; page-break-before: always; }
          .distinctions-print-zone .certificate-sheet { max-width: 285mm; min-height: 0; padding: 10mm; }
          .distinctions-print-zone .certificate-sheet > .relative { height: auto !important; min-height: 0; }
          .distinctions-print-zone .certificate-signatures { margin-top: 3mm; }
          .distinctions-print-zone .certificate-sheet .official-header { gap: 2mm; font-size: 10px; }
          .distinctions-print-zone .certificate-sheet .official-header > div > .mt-3 { margin-top: 1mm; }
          /* A4 paysage: 287 x 200 mm utiles. Garder une marge verticale
             pour Chrome Android, qui peut réduire la feuille à la largeur
             du papier portrait choisi dans son dialogue natif. */
          .distinctions-print-zone .podium-sheet { max-width: 285mm; min-height: 0; padding: 10mm; }
          .distinctions-print-zone .podium-sheet > .relative { height: auto !important; min-height: 0; }
          .distinctions-print-zone .podium-sheet .official-header { gap: 2mm; font-size: 10px; }
          .distinctions-print-zone .podium-sheet .official-header > div > .mt-3 { margin-top: 1mm; }
          .distinctions-print-zone .podium-sheet .official-header > div:nth-child(2) > div { width: 16mm; height: 16mm; }
          .distinctions-print-zone .podium-heading { margin-top: 1mm; }
          .distinctions-print-zone .podium-heading > div { padding-top: 1mm; padding-bottom: 1mm; }
          .distinctions-print-zone .podium-heading h1 { font-size: 22px; line-height: 1.15; }
          .distinctions-print-zone .podium-heading p { margin-top: 0.5mm; line-height: 1.15; }
          .distinctions-print-zone .podium-card {
            transform: none !important; box-shadow: none !important; min-width: 0;
            padding: 3mm 2mm 2mm; break-inside: avoid;
          }
          .distinctions-print-zone .podium-card h3 { overflow-wrap: anywhere; font-size: 15px; line-height: 1.15; margin-top: 1mm; }
          .distinctions-print-zone .podium-card > svg { width: 6mm; height: 6mm; margin-top: 0; }
          .distinctions-print-zone .podium-portrait > img,
          .distinctions-print-zone .podium-portrait > div { width: 20mm; height: 25mm; box-shadow: none; }
          .distinctions-print-zone .podium-card > .mt-2 { margin-top: 1mm; }
          .distinctions-print-zone .podium-card > .grid > div { padding-top: 1mm; padding-bottom: 1mm; }
          .distinctions-print-zone .podium-grid { gap: 3mm; margin-top: 5mm; }
          .distinctions-print-zone .podium-signatures { margin-top: 3mm; padding-top: 0; break-inside: avoid; }
          .distinctions-print-zone .podium-signatures > div > div:first-child { height: auto; min-height: 9mm; line-height: 1.1; width: 100%; }
          .distinctions-print-zone .podium-signatures > div > p { margin-top: 1mm; }
          .distinctions-print-zone .podium-footer { margin-top: 2mm; padding-top: 1mm; line-height: 1.2; break-inside: avoid; }
          .distinctions-print-zone .podium-footer > span:first-child { min-width: 0; }
          .distinctions-print-zone .podium-footer > span:not(:first-child) { white-space: nowrap; }
          .distinctions-print-zone .podium-card .bg-slate-950 { background: #f1f5f9 !important; color: #0f172a !important; }
          .distinctions-print-zone .podium-card .text-slate-300 { color: #334155 !important; }
        }
      `}</style>

      <div className="no-print mx-auto max-w-7xl">
        <section className="overflow-hidden rounded-[32px] bg-gradient-to-br from-slate-950 via-blue-950 to-slate-900 px-6 py-7 text-white shadow-xl lg:px-9">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-amber-400/15 px-3 py-1 text-xs font-black uppercase tracking-[0.2em] text-amber-300 ring-1 ring-amber-300/20">
                <Trophy className="h-4 w-4" /> Distinctions élèves
              </div>
              <h1 className="mt-4 text-3xl font-black tracking-tight lg:text-4xl">Tableaux d’honneur & palmarès</h1>
              <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-300">
                Retrouvez les meilleurs élèves de chaque promotion et imprimez leurs cartons. Les tableaux d’honneur conservent leurs règles propres.
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/5 px-5 py-4 text-sm">
              <div className="text-xs font-black uppercase tracking-wide text-slate-400">Règles appliquées</div>
              <div className="mt-1 font-bold text-white">{settingsSourceLabel}</div>
              <div className="mt-1 text-xs text-slate-400">{mode === "individual" ? (primaryContext ? "Mérite académique sur 10, à valider." : "Règles de mérite et de conduite.") : "Classement académique selon les moyennes."}</div>
            </div>
          </div>
        </section>

        {primaryEnabled && <div className="mt-5 flex flex-wrap gap-3 rounded-xl border bg-white p-4">
          <label className="font-semibold">Cycle <select className="ml-2 rounded border p-2" value={primaryContext ? "primary" : "other"} disabled={generating||saving} onChange={e=>{setPrimaryContext(e.target.value === "primary");setAcademicOnly(false);setMode("general");setEducationScope(DEFAULT_EDUCATION_SCOPE);setLoadedClasses([]);setPeriodId("");}}>
            <option value="primary">Primaire</option>{schoolCycles.enabledCycles.includes("secondary") && <option value="other">Secondaire</option>}
          </select></label>
          {primaryContext && <label className="font-semibold">Cursus <select className="ml-2 rounded border p-2" value={primaryTrack} disabled={generating||saving} onChange={e=>{setPrimaryTrack(e.target.value as TeachingTrack);setAcademicOnly(false);setEducationScope(DEFAULT_EDUCATION_SCOPE);setLoadedClasses([]);setPeriodId("");}}>
            {primaryTracks.map(t=><option key={t} value={t}>{t==="french"?"Français":"Arabe"}</option>)}
          </select></label>}
        </div>}
        <section className="mt-6 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {(Object.keys(MODE_LABELS) as StudentPalmaresMode[]).filter(itemMode=>!primaryContext || itemMode==="general" || itemMode==="individual").map((itemMode) => {
            const Icon = itemMode === "individual" ? Award : itemMode === "general" ? Trophy : itemMode === "science" ? Star : BookOpen;
            const active = mode === itemMode;
            return (
              <button
                key={itemMode}
                type="button"
                onClick={() => {
                  setMode(itemMode);
                  setLoadedClasses([]);
                  if (itemMode === "general" && classId) {
                    setEducationScope((current) => ({ ...current, classId: "" }));
                  }
                }}
                className={`rounded-2xl border p-4 text-left transition ${active ? "border-amber-400 bg-amber-50 shadow-md ring-2 ring-amber-200" : "border-slate-200 bg-white hover:border-slate-300 hover:shadow-sm"}`}
              >
                <div className="flex items-center gap-3">
                  <span className={`grid h-10 w-10 place-items-center rounded-xl ${active ? "bg-amber-600 text-white" : "bg-slate-100 text-slate-600"}`}><Icon className="h-5 w-5" /></span>
                  <div>
                    <div className="font-black text-slate-950">{MODE_LABELS[itemMode]}</div>
                    <div className="mt-1 text-xs leading-snug text-slate-500">{primaryContext && itemMode==="individual" ? "Mérite académique selon les seuils choisis par l’établissement." : MODE_DESCRIPTIONS[itemMode]}</div>
                  </div>
                </div>
              </button>
            );
          })}
        </section>

        <section className="mt-6 rounded-[28px] border border-slate-200 bg-white p-5 shadow-sm lg:p-6">
          {primaryContext ? <div className="grid gap-3 md:grid-cols-2">
            <label className="font-semibold">Niveau<select className="mt-1 block w-full rounded border p-2" value={level} disabled={generating||saving} onChange={e=>{setEducationScope(v=>({...v,levelCode:e.target.value,classId:""}));setLoadedClasses([]);}}>
              <option value="">Tous les niveaux</option>{["CP1","CP2","CE1","CE2","CM1","CM2"].filter(v=>primaryClasses.some(c=>c.level===v)).map(v=><option key={v}>{v}</option>)}
            </select></label>
            <label className="font-semibold">Classe<select className="mt-1 block w-full rounded border p-2" value={classId} disabled={generating||saving} onChange={e=>{setEducationScope(v=>({...v,classId:e.target.value}));setLoadedClasses([]);}}>
              <option value="">Toutes les classes du niveau</option>{primaryClasses.filter(c=>!level||c.level===level).map(c=><option key={c.id} value={c.id}>{c.label}</option>)}
            </select></label>
          </div> : <EducationScopeFilter
            value={educationScope}
            onChange={(value) => {
              setEducationScope(value);
              setLoadedClasses([]);
              setPeriodId("");
            }}
            classes={primaryEnabled ? yearClasses.filter(c=>resolveSchoolCycleForClass(c,schoolCycles)==="secondary") : yearClasses}
            showClass={mode !== "general"}
            title="Contexte du palmarès"
          />}

          {primaryContext && mode === "individual" && <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm">
            <p className="font-bold">Seuils académiques sur 10 : encouragements {settings.students.tiers.encouragement.average_min/2} · félicitations {settings.students.tiers.felicitations.average_min/2} · excellence {settings.students.tiers.excellence.average_min/2}.</p>
            <label className="mt-2 flex items-center gap-2"><input type="checkbox" checked={academicOnly} disabled={generating||saving} onChange={e=>{setAcademicOnly(e.target.checked);setLoadedClasses([]);setPublicationId("");setVerificationCodes({});setVerificationQrs({});}}/> L’établissement valide le mérite académique seul pour cette composition (sans note de conduite).</label>
          </div>}
          <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <label className="block">
              <span className="text-xs font-black uppercase tracking-wide text-slate-500">Année scolaire</span>
              <select value={academicYear} disabled={primaryContext&&(generating||saving)} onChange={(event) => { setAcademicYear(event.target.value); setEducationScope((current) => ({ ...current, levelCode: "", classId: "" })); setLoadedClasses([]); }} className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 font-semibold text-slate-900">
                {years.map((year) => <option key={year.code} value={year.code}>{year.label || year.code}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-black uppercase tracking-wide text-slate-500">Période</span>
              <select value={periodId} disabled={primaryContext&&(generating||saving)} onChange={(event) => { setPeriodId(event.target.value); setAcademicOnly(false); setLoadedClasses([]); }} className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 font-semibold text-slate-900">
                {periods.map((period) => <option key={period.id} value={period.id}>{period.label || period.short_label || period.code}</option>)}
              </select>
            </label>
            {mode === "general" ? (
              <div className="block xl:col-span-1">
                <span className="text-xs font-black uppercase tracking-wide text-slate-500">Portée</span>
                <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 font-semibold text-amber-900">
                  {primaryContext && classId ? "La classe sélectionnée sera prise en compte." : level ? "Toutes les classes du niveau seront prises en compte." : "Toutes les promotions de la sélection seront prises en compte."}
                </div>
              </div>
            ) : null}
            <div className="flex items-end">
              <button type="button" onClick={generate} disabled={generating || !periodId || (!primaryContext && mode !== "general" && !classId) || (primaryContext && mode === "individual" && !academicOnly)} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-950 px-4 py-3 font-black text-white shadow-lg transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50">
                {generating ? <Loader2 className="h-5 w-5 animate-spin" /> : <RefreshCw className="h-5 w-5" />}
                {generating ? "Analyse en cours…" : "Analyser et générer"}
              </button>
            </div>
          </div>
          {selectedPeriod ? (
            <div className="mt-4 flex flex-wrap gap-2 text-xs font-semibold text-slate-500">
              <span className="rounded-full bg-slate-100 px-3 py-1">Du {formatDate(selectedPeriod.start_date)}</span>
              <span className="rounded-full bg-slate-100 px-3 py-1">Au {formatDate(selectedPeriod.end_date)}</span>
              <span className="rounded-full bg-amber-100 px-3 py-1 text-amber-800">{mode === "individual" ? "Règles du tableau d’honneur" : "Les ex æquo conservent leur rang."}</span>
            </div>
          ) : null}
        </section>

        {error ? <div className="mt-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 font-semibold text-rose-800">{error}</div> : null}
        {notice ? <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 font-semibold text-emerald-800">{notice}</div> : null}

        {loadedClasses.length > 0 ? (
          <>
            <section className="mt-6 grid gap-4 md:grid-cols-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><Users className="h-5 w-5 text-slate-500" /><div className="mt-2 text-3xl font-black text-slate-950">{candidates.length}</div><div className="text-xs font-bold uppercase text-slate-500">Élèves analysés</div></div>
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4"><CheckCircle2 className="h-5 w-5 text-emerald-700" /><div className="mt-2 text-3xl font-black text-emerald-950">{summary.eligible}</div><div className="text-xs font-bold uppercase text-emerald-700">{mode !== "individual" ? "Lauréats" : "Éligibles"}</div></div>
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4"><AlertTriangle className="h-5 w-5 text-amber-700" /><div className="mt-2 text-3xl font-black text-amber-950">{summary.review}</div><div className="text-xs font-bold uppercase text-amber-700">À vérifier</div></div>
              <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4"><XCircle className="h-5 w-5 text-rose-700" /><div className="mt-2 text-3xl font-black text-rose-950">{summary.ineligible}</div><div className="text-xs font-bold uppercase text-rose-700">Non éligibles</div></div>
            </section>

            <section className="mt-6 rounded-[28px] border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-xl font-black text-slate-950">Bénéficiaires prêts à imprimer</h2>
                  <p className="mt-1 text-sm text-slate-500">{winners.length} élève(s) retenu(s) automatiquement pour {MODE_LABELS[mode].toLowerCase()}.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => void saveHistory()} disabled={saving || winners.length === 0} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-50">
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Enregistrer
                  </button>
                  <button type="button" onClick={() => void printSecuredCertificates("individual")} disabled={saving || winners.length === 0} className="inline-flex items-center gap-2 rounded-xl bg-amber-600 px-4 py-2.5 font-black text-white shadow hover:bg-amber-700 disabled:opacity-50">
                    <Printer className="h-4 w-4" /> Cartons individuels
                  </button>
                  {mode !== "individual" ? (
                    <button type="button" onClick={() => void printSecuredCertificates("podium")} disabled={saving || winnerPages.length === 0} className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 font-black text-white shadow hover:bg-slate-800 disabled:opacity-50">
                      <Trophy className="h-4 w-4" /> Podium administration
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="mt-5 overflow-x-auto rounded-2xl border border-slate-200">
                <table className="min-w-full text-sm">
                  <thead className="bg-slate-100 text-left text-xs font-black uppercase tracking-wide text-slate-600">
                    <tr><th className="px-4 py-3">Élève</th><th className="px-4 py-3">Classe</th><th className="px-4 py-3">Moyenne</th><th className="px-4 py-3">Rang du palmarès</th><th className="px-4 py-3">Conduite</th><th className="px-4 py-3">Distinction</th><th className="px-4 py-3">Statut</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(mode !== "individual" ? winners : candidates
                      .slice()
                      .sort((a, b) => a.class_label.localeCompare(b.class_label, "fr", { numeric: true }) || Number(b.ranking_avg || -1) - Number(a.ranking_avg || -1)))
                      .map((candidate) => (
                        <tr key={`${candidate.class_id}-${candidate.student_id}`} className={candidate.status === "eligible" ? "bg-white" : "bg-slate-50/70"}>
                          <td className="px-4 py-3 font-bold text-slate-950">{candidate.full_name}<div className="mt-1 text-xs font-normal text-slate-500">{candidate.reasons.join(" · ")}</div></td>
                          <td className="px-4 py-3 font-semibold text-slate-700">{candidate.class_label}</td>
                          <td className="px-4 py-3 font-black text-slate-900">{formatAverage(candidate.ranking_avg === null ? null : candidate.ranking_avg * (candidate.average_denominator || 20) / 20)}{primaryContext ? " / 10" : ""}</td>
                          <td className="px-4 py-3 font-black text-slate-900">{mode === "individual" ? "—" : candidate.honour_rank ? `${candidate.honour_rank}${candidate.honour_rank === 1 ? "er" : "e"}` : "—"}</td>
                          <td className="px-4 py-3 font-black text-slate-900">{formatAverage(candidate.conduct_avg)}</td>
                          <td className="px-4 py-3 text-xs font-bold text-amber-800">{mode !== "individual" ? palmaresRankLabel(mode, candidate.honour_rank) : candidate.tier ? DISTINCTION_TIER_LABELS[candidate.tier] : "—"}</td>
                          <td className="px-4 py-3"><StatusBadge status={candidate.status} /></td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="mt-6 rounded-[28px] border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-3"><FileClock className="h-5 w-5 text-amber-700" /><div><h2 className="font-black text-slate-950">Aperçu d’impression</h2><p className="text-xs text-slate-500">Chaque élève distingué reçoit un carton individuel. Le Top 3 est calculé par promotion (et série pédagogique lorsqu’elle est renseignée). Les distinctions scientifiques et littéraires restent calculées par classe.</p></div></div>
              <div className="mt-5 overflow-auto rounded-2xl bg-slate-200 p-4">
                <div className="origin-top-left scale-[0.48] lg:scale-[0.58]" style={{ width: "297mm", height: "125mm" }}>
                  {winners[0] ? (
                    <CertificateFrame
                      institution={institution}
                      candidate={winners[0]}
                      period={selectedPeriod}
                      academicYear={academicYear}
                      mode={mode}
                      verificationCode={verificationCodes[studentVerificationKey(mode, winners[0])]}
                      verificationQr={verificationQrs[studentVerificationKey(mode, winners[0])]}
                    />
                  ) : null}
                </div>
                {mode !== "individual" && winnerPages[0] ? (
                  <div className="mt-6">
                    <div className="mb-3 text-xs font-black uppercase tracking-wide text-slate-500">Podium administration</div>
                    <div className="origin-top-left scale-[0.4] lg:scale-[0.48]" style={{ width: "297mm", height: "102mm" }}>
                      <PodiumSheet
                        institution={institution}
                        classLabel={winnerPages[0].classLabel}
                        candidates={winnerPages[0].rows}
                        period={selectedPeriod}
                        academicYear={academicYear}
                        mode={mode}
                        verificationCodes={verificationCodes}
                        verificationQrs={verificationQrs}
                      />
                    </div>
                  </div>
                ) : null}
              </div>
            </section>
          </>
        ) : null}
      </div>

      {winners.length > 0 && typeof document !== "undefined" ? createPortal(
      <div className="distinctions-print-zone">
        {printLayout === "individual" || mode === "individual"
          ? winners.map((candidate) => {
              const verificationKey = studentVerificationKey(mode, candidate);
              return (
                <CertificateFrame
                  key={`${candidate.class_id}-${candidate.student_id}`}
                  institution={institution}
                  candidate={candidate}
                  period={selectedPeriod}
                  academicYear={academicYear}
                  mode={mode}
                  verificationCode={verificationCodes[verificationKey]}
                  verificationQr={verificationQrs[verificationKey]}
                />
              );
            })
          : winnerPages.map((group) => (
              <PodiumSheet
                key={group.id}
                institution={institution}
                classLabel={group.classLabel}
                candidates={group.rows}
                period={selectedPeriod}
                academicYear={academicYear}
                mode={mode}
                verificationCodes={verificationCodes}
                verificationQrs={verificationQrs}
              />
            ))}
      </div>, document.body) : null}
    </main>
  );
}
