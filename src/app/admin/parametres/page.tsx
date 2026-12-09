// src/app/admin/parametres/page.tsx
"use client";

import React, { useEffect, useMemo, useState, ChangeEvent } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  applyGeneralSecondaryCoefficientPreset,
  buildGeneralSecondaryCoefficientPreview,
  type GeneralSecondaryCoeffPresetPreviewItem,
} from "@/lib/default-general-secondary-coefficients-ci";
import AttendancePresenceSettings from "@/components/admin/AttendancePresenceSettings";
import { getRelayConfig, syncRelayBootstrap } from "@/lib/local-relay";
import { useRelayCapability } from "@/components/RelayCapabilityProvider";
import { useSchoolNavigation } from "@/components/admin/SchoolNavigationProvider";
import SchoolSubjectProgramsEditor from "@/components/admin/SchoolSubjectProgramsEditor";
import SchoolStudentProgramsEditor from "@/components/admin/SchoolStudentProgramsEditor";
import SchoolClassSubjectsEditor from "@/components/admin/SchoolClassSubjectsEditor";
import { isBilingualSchool } from "@/lib/school-student-programs";
import SchoolBulletinSettings from "@/components/admin/SchoolBulletinSettings";
import SchoolCoefficientsClassicWorkflow from "@/components/admin/SchoolCoefficientsClassicWorkflow";
import SchoolBulletinModelPicker from "@/components/admin/SchoolBulletinModelPicker";
import SchoolGradingPeriodsEditor from "@/components/admin/SchoolGradingPeriodsEditor";
import GradeEntryControls from "@/components/admin/GradeEntryControls";
import PrimaryEvaluationEventsEditor from "@/components/admin/PrimaryEvaluationEventsEditor";
import { getEvaluationSettingsScope } from "@/lib/grades/evaluation-settings-scope";
import EducationScopeSwitcher, {
  type EducationSettingsScope,
} from "@/components/admin/EducationScopeSwitcher";
import EducationSchoolProfileEditor from "@/components/admin/EducationSchoolProfileEditor";
import EducationGradingPeriodsProfileEditor from "@/components/admin/EducationGradingPeriodsProfileEditor";
import {
  EDUCATION_TYPE_OPTIONS,
  type EducationType,
} from "@/lib/education-organization";

/* =========================
   Types
========================= */
type Role =
  | "super_admin"
  | "admin"
  | "educator"
  | "teacher"
  | "parent"
  | string;

type Profile = {
  id: string;
  display_name: string | null;
  email: string | null;
  phone: string | null;
  role: Role | null;
};

type SubjectCoeffRow = {
  education_type: EducationType;
  education_label: string;
  formation_code: string | null;
  formation_label: string | null;
  level: string;
  level_label?: string;
  subject_id: string;
  subject_name: string;
  coeff: number;
};


type SubjectCoeffLevelContext = {
  education_type: EducationType;
  education_label: string;
  formation_code: string | null;
  formation_label: string | null;
  level: string;
  level_label: string;
};

type AvailableSubject = {
  subject_id: string;
  subject_name: string;
};

type SubjectComponentRow = {
  subject_id: string;
  subject_name: string;
  component_id: string; // id en base ou temp_xxx
  component_name: string; // libellé affiché (Ortho-Grammaire, Composition, …)
  coeff: number; // coeff_in_subject
  level?: string; // niveau (6e, 5e, 4e, 3e…) → pour que chaque niveau ait ses propres sous-matières
  code?: string;
  order_index?: number;
  is_active?: boolean;
};

type EvalPeriodRow = {
  id: string;
  code: string;
  label: string;
  short_label: string;
  kind: string;
  start_date: string;
  end_date: string;
  order_index: number;
  is_active: boolean;
  weight: number; // coefficient de la période (pour la moyenne annuelle)
};

type AcademicYearRow = {
  id: string;
  code: string;
  label: string;
  start_date: string;
  end_date: string;
  is_current: boolean;
};
type RapportFSettings = {
  drenaet: string;
  ddenaet: string;
  locality: string;
  report_author_name: string;
  report_author_phone: string;
  report_author_role: string;
  report_author_email: string;
  administrative_observation: string;
  opening_meeting_participants_count: string;
  up_count: string;
  up_functional_count: string;
  up_difficulties: string;
  teaching_council_count: string;
  class_visit_planned_count: string;
  class_visit_done_count: string;
  class_visit_difficulties: string;
  major_discipline_cases: string;
  disciplinary_measures: string;
  internal_council_held: string;
  sports_activities: string;
  cultural_activities: string;
  school_clubs: string;
  extracurricular_activities_done: string;
  term1_up_comment: string;
  term2_up_comment: string;
  term3_up_comment: string;
  term1_teaching_council_comment: string;
  term2_teaching_council_comment: string;
  term3_teaching_council_comment: string;
  term1_class_visit_comment: string;
  term2_class_visit_comment: string;
  term3_class_visit_comment: string;
  term1_discipline_comment: string;
  term2_discipline_comment: string;
  term3_discipline_comment: string;
  term1_internal_council_comment: string;
  term2_internal_council_comment: string;
  term3_internal_council_comment: string;
  term1_extracurricular_comment: string;
  term2_extracurricular_comment: string;
  term3_extracurricular_comment: string;
  term1_general_observation: string;
  term2_general_observation: string;
  term3_general_observation: string;
  opening_meeting_date: string;
  opening_meeting_organizer: string;
  opening_meeting_location: string;
  opening_meeting_observation: string;
  textbook_exists: string;
  gradebook_exists: string;
  attendance_register_exists: string;
  pedagogical_documents_observation: string;
  pedagogical_documents_comment: string;
  up_comment: string;
  teaching_council_comment: string;
  class_visit_comment: string;
  discipline_comment: string;
  internal_council_comment: string;
  extracurricular_comment: string;
  general_observation: string;
};

const DEFAULT_RAPPORT_F_SETTINGS: RapportFSettings = {
  drenaet: "",
  ddenaet: "",
  locality: "",
  report_author_name: "",
  report_author_phone: "",
  report_author_role: "",
  report_author_email: "",
  administrative_observation: "",
  opening_meeting_participants_count: "",
  up_count: "",
  up_functional_count: "",
  up_difficulties: "",
  teaching_council_count: "",
  class_visit_planned_count: "",
  class_visit_done_count: "",
  class_visit_difficulties: "",
  major_discipline_cases: "",
  disciplinary_measures: "",
  internal_council_held: "",
  sports_activities: "",
  cultural_activities: "",
  school_clubs: "",
  extracurricular_activities_done: "",
  term1_up_comment: "",
  term2_up_comment: "",
  term3_up_comment: "",
  term1_teaching_council_comment: "",
  term2_teaching_council_comment: "",
  term3_teaching_council_comment: "",
  term1_class_visit_comment: "",
  term2_class_visit_comment: "",
  term3_class_visit_comment: "",
  term1_discipline_comment: "",
  term2_discipline_comment: "",
  term3_discipline_comment: "",
  term1_internal_council_comment: "",
  term2_internal_council_comment: "",
  term3_internal_council_comment: "",
  term1_extracurricular_comment: "",
  term2_extracurricular_comment: "",
  term3_extracurricular_comment: "",
  term1_general_observation: "",
  term2_general_observation: "",
  term3_general_observation: "",
  opening_meeting_date: "",
  opening_meeting_organizer: "",
  opening_meeting_location: "",
  opening_meeting_observation: "",
  textbook_exists: "OUI",
  gradebook_exists: "OUI",
  attendance_register_exists: "OUI",
  pedagogical_documents_observation: "Bien",
  pedagogical_documents_comment: "",
  up_comment: "",
  teaching_council_comment: "",
  class_visit_comment: "",
  discipline_comment: "",
  internal_council_comment: "",
  extracurricular_comment: "",
  general_observation: "",
};


const OFFICIAL_TRACK_LABELS: Record<string, string> = {
  "6eme": "6ème",
  "5eme": "5ème",
  "4eme": "4ème",
  "3eme": "3ème",
  "2ndeA": "2nde A",
  "2ndeC": "2nde C",
  "1ereA1": "1ère A1",
  "1ereA2": "1ère A2",
  "1ereC": "1ère C",
  "1ereD": "1ère D",
  tleA1: "Tle A1",
  tleA2: "Tle A2",
  tleC: "Tle C",
  tleD: "Tle D",
};

const OFFICIAL_TRACK_ORDER = new Map<string, number>(
  Object.keys(OFFICIAL_TRACK_LABELS).map((code, index) => [code, index]),
);

function formatCoeffLevel(level?: string | null) {
  const key = String(level || "").trim();
  if (!key) return "—";
  return OFFICIAL_TRACK_LABELS[key] || key;
}

function sortCoeffLevels(a: string, b: string) {
  const ao = OFFICIAL_TRACK_ORDER.get(a) ?? 999;
  const bo = OFFICIAL_TRACK_ORDER.get(b) ?? 999;
  if (ao !== bo) return ao - bo;
  return formatCoeffLevel(a).localeCompare(formatCoeffLevel(b), "fr", {
    numeric: true,
    sensitivity: "base",
  });
}

type SettingsTabKey =
  | "security"
  | "school"
  | "academic-years"
  | "grading-periods"
  | "coefficients"
  | "rapport-f"
  | "bulletin-models";

const SETTINGS_TABS: Array<{
  key: SettingsTabKey;
  label: string;
  description: string;
}> = [
  {
    key: "security",
    label: "Accès & sécurité",
    description: "Mot de passe et gestion des accès utilisateurs.",
  },
  {
    key: "school",
    label: "Établissement & horaires",
    description: "Identité de l’établissement, logo et créneaux officiels.",
  },
  {
    key: "academic-years",
    label: "Années scolaires",
    description: "Année courante, archivage et bascule annuelle.",
  },
  {
    key: "grading-periods",
    label: "Périodes d’évaluation",
    description: "Trimestres, semestres, dates et coefficients.",
  },
  {
    key: "rapport-f",
    label: "Rapport F",
    description: "Données que Mon Cahier ne peut pas deviner.",
  },
  {
    key: "coefficients",
    label: "Coefficients & sous-matières",
    description: "Coefficients par niveau et ventilation par composantes.",
  },
  {
    key: "bulletin-models",
    label: "Modèles de bulletins",
    description: "Choix, aperçu et enregistrement du modèle de bulletin.",
  },
];

function isSettingsTabKey(value: string | null): value is SettingsTabKey {
  return SETTINGS_TABS.some((tab) => tab.key === value);
}

/* =========================
   Mini UI helpers
========================= */
function Badge({
  children,
  color = "sky",
}: {
  children: React.ReactNode;
  color?: "sky" | "violet" | "rose" | "slate";
}) {
  const map: Record<string, string> = {
    sky: "bg-sky-50 text-sky-700 border-sky-200",
    violet: "bg-violet-50 text-violet-700 border-violet-200",
    rose: "bg-rose-50 text-rose-700 border-rose-200",
    slate: "bg-slate-50 text-slate-700 border-slate-200",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${map[color]}`}
    >
      {children}
    </span>
  );
}

function Modal(props: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  actions?: React.ReactNode;
}) {
  if (!props.open) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/30 px-4">
      <div className="w-full max-w-lg rounded-2xl bg-white shadow-xl">
        <div className="border-b p-4">
          <div className="text-lg font-semibold text-slate-800">
            {props.title}
          </div>
        </div>
        <div className="p-4 max-h-[70vh] overflow-auto">{props.children}</div>
        <div className="flex items-center justify-end gap-2 border-t p-3">
          {props.actions}
          <button
            onClick={props.onClose}
            className="rounded-lg border px-3 py-1.5 text-sm hover:bg-slate-50"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
}

function EyeIcon(props: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={props.className}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
    >
      <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}
function EyeOffIcon(props: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={props.className}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
    >
      <path d="M1 1l22 22M10.6 10.6a3 3 0 1 0 4.8 4.8M9.9 4.24A10.77 10.77 0 0 1 12 4c7 0 11 8 11 8a19.91 19.91 0 0 1-5.15 5.86" />
      <path d="M6.6 6.6A19.74 19.74 0 0 0 1 12s4 7 11 7a10.76 10.76 0 0 0 3.18-.49" />
    </svg>
  );
}

/* =========================
   Toasts (feedback)
========================= */
type ToastKind = "success" | "error" | "info";
type Toast = { id: string; kind: ToastKind; text: string };

const rid = () => Math.random().toString(36).slice(2, 8);

function ToastItem({
  t,
  onClose,
}: {
  t: Toast;
  onClose: (id: string) => void;
}) {
  useEffect(() => {
    const id = setTimeout(() => onClose(t.id), 4200);
    return () => clearTimeout(id);
  }, [t.id, onClose]);
  const styles =
    t.kind === "success"
      ? "border-emerald-200 bg-emerald-50 text-emerald-900"
      : t.kind === "error"
        ? "border-rose-200 bg-rose-50 text-rose-900"
        : "border-slate-200 bg-white text-slate-900";
  const icon = t.kind === "success" ? "✅" : t.kind === "error" ? "⚠️" : "ℹ️";
  return (
    <div
      className={`pointer-events-auto flex items-start gap-2 rounded-xl border px-3 py-2 shadow ${styles}`}
    >
      <span className="select-none text-base leading-5">{icon}</span>
      <div className="text-sm">{t.text}</div>
      <button
        className="ml-2 rounded p-1 text-xs text-slate-500 hover:bg-black/5"
        onClick={() => onClose(t.id)}
        aria-label="Fermer"
      >
        ✕
      </button>
    </div>
  );
}

function ToastHost({
  toasts,
  onClose,
}: {
  toasts: Toast[];
  onClose: (id: string) => void;
}) {
  return (
    <div className="pointer-events-none fixed right-4 top-4 z-[60] flex w-[min(92vw,360px)] flex-col gap-2">
      {toasts.map((t) => (
        <ToastItem key={t.id} t={t} onClose={onClose} />
      ))}
    </div>
  );
}

function OverviewCard({
  label,
  value,
  hint,
  tone = "slate",
}: {
  label: string;
  value: string | number;
  hint: string;
  tone?: "slate" | "sky" | "emerald" | "violet" | "amber";
}) {
  const tones: Record<
    NonNullable<typeof tone>,
    { wrap: string; value: string; badge: string }
  > = {
    slate: {
      wrap: "border-slate-200 bg-white",
      value: "text-slate-900",
      badge: "bg-slate-100 text-slate-700",
    },
    sky: {
      wrap: "border-sky-200 bg-sky-50/70",
      value: "text-sky-900",
      badge: "bg-sky-100 text-sky-700",
    },
    emerald: {
      wrap: "border-emerald-200 bg-emerald-50/70",
      value: "text-emerald-900",
      badge: "bg-emerald-100 text-emerald-700",
    },
    violet: {
      wrap: "border-violet-200 bg-violet-50/70",
      value: "text-violet-900",
      badge: "bg-violet-100 text-violet-700",
    },
    amber: {
      wrap: "border-amber-200 bg-amber-50/80",
      value: "text-amber-900",
      badge: "bg-amber-100 text-amber-700",
    },
  };

  const t = tones[tone];

  return (
    <div className={`rounded-3xl border p-4 shadow-sm ${t.wrap}`}>
      <div
        className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-bold ${t.badge}`}
      >
        {label}
      </div>
      <div className={`mt-3 text-3xl font-black tracking-tight ${t.value}`}>
        {value}
      </div>
      <div className="mt-1 text-sm text-slate-600">{hint}</div>
    </div>
  );
}

function SectionCard({
  id,
  eyebrow,
  title,
  description,
  actions,
  children,
}: {
  id?: string;
  eyebrow: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      className="overflow-hidden rounded-[28px] border border-slate-200 bg-white shadow-sm"
    >
      <div className="border-b border-slate-100 px-5 py-5 md:px-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="max-w-3xl">
            <div className="text-[11px] font-black uppercase tracking-[0.2em] text-slate-500">
              {eyebrow}
            </div>
            <h2 className="mt-2 text-xl font-black tracking-tight text-slate-900 md:text-2xl">
              {title}
            </h2>
            {description ? (
              <p className="mt-2 text-sm leading-6 text-slate-600">
                {description}
              </p>
            ) : null}
          </div>
          {actions ? (
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {actions}
            </div>
          ) : null}
        </div>
      </div>
      <div className="px-5 py-5 md:px-6 md:py-6">{children}</div>
    </section>
  );
}

function SubSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-3xl border border-slate-200 bg-slate-50/70 p-4 md:p-5">
      <div className="mb-4">
        <div className="text-sm font-black uppercase tracking-[0.16em] text-slate-700">
          {title}
        </div>
        {description ? (
          <p className="mt-1 text-xs leading-5 text-slate-500">{description}</p>
        ) : null}
      </div>
      {children}
    </div>
  );
}

/* =========================
   Ligne utilisateur
========================= */
type FragmentRowProps = {
  user: Profile;
  compact: boolean;
  expanded: boolean;
  onToggle: () => void;
  onResetTemp: () => void;
  onOpenCustom: () => void;
  roleColor: (r?: Role | null) => "violet" | "sky" | "rose" | "slate";
};

function FragmentRow({
  user,
  compact,
  expanded,
  onToggle,
  onResetTemp,
  onOpenCustom,
  roleColor,
}: FragmentRowProps) {
  const label = user.display_name || user.email || user.phone || "Utilisateur";
  const contactLine =
    user.email && user.phone
      ? `${user.email} · ${user.phone}`
      : user.email || user.phone || "—";
  const roleLabel = user.role || "—";

  if (compact) {
    return (
      <React.Fragment>
        <tr className="align-top">
          <td className="px-3 py-2">
            <button
              type="button"
              onClick={onToggle}
              className="mb-0.5 text-[11px] text-sky-700 hover:underline"
            >
              {expanded ? "Masquer les détails" : "Voir les détails"}
            </button>
            <div className="font-medium text-slate-900">{label}</div>
            <div className="max-w-xs truncate text-[11px] text-slate-500">
              {contactLine}
            </div>
          </td>
          <td className="px-3 py-2">
            <Badge color={roleColor(user.role)}>{roleLabel}</Badge>
          </td>
          <td className="px-3 py-2 text-right">
            <div className="flex justify-end gap-1">
              <button
                type="button"
                onClick={onResetTemp}
                className="rounded-lg border px-2 py-1 text-[11px] hover:bg-slate-50"
              >
                Réinit. temporaire
              </button>
              <button
                type="button"
                onClick={onOpenCustom}
                className="rounded-lg bg-sky-700 px-2 py-1 text-[11px] font-medium text-white hover:bg-sky-800"
              >
                Mot de passe…
              </button>
            </div>
          </td>
        </tr>
        {expanded && (
          <tr className="bg-slate-50/60">
            <td className="px-3 py-2 text-[12px] text-slate-600" colSpan={3}>
              <div>Email : {user.email || "—"}</div>
              <div>Téléphone : {user.phone || "—"}</div>
              <div>Rôle : {roleLabel}</div>
            </td>
          </tr>
        )}
      </React.Fragment>
    );
  }

  // Mode non compact : 4 colonnes (Util, Contact, Rôle, Actions)
  return (
    <tr className="align-top">
      <td className="px-3 py-2">
        <div className="font-medium text-slate-900">{label}</div>
      </td>
      <td className="px-3 py-2">
        <div className="text-[12px] text-slate-600">{user.email || "—"}</div>
        <div className="text-[12px] text-slate-600">{user.phone || "—"}</div>
      </td>
      <td className="px-3 py-2">
        <Badge color={roleColor(user.role)}>{roleLabel}</Badge>
      </td>
      <td className="px-3 py-2 text-right">
        <div className="flex justify-end gap-1">
          <button
            type="button"
            onClick={onResetTemp}
            className="rounded-lg border px-2 py-1 text-[11px] hover:bg-slate-50"
          >
            Réinit. temporaire
          </button>
          <button
            type="button"
            onClick={onOpenCustom}
            className="rounded-lg bg-sky-700 px-2 py-1 text-[11px] font-medium text-white hover:bg-sky-800"
          >
            Mot de passe…
          </button>
        </div>
      </td>
    </tr>
  );
}

/* =========================
   Petits helpers horaires
========================= */
function timeStrToMin(t: string): number {
  const [h, m] = (t || "00:00").split(":").map((n) => parseInt(n, 10) || 0);
  return h * 60 + m;
}
function minToTimeStr(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Même logique que côté API : pivot en août */
function computeAcademicYearFromDate(d: Date = new Date()): string {
  const m = d.getUTCMonth() + 1; // 1..12
  const y = d.getUTCFullYear();
  return m >= 8 ? `${y}-${y + 1}` : `${y - 1}-${y}`;
}

/* =========================
   Page
========================= */
export default function AdminSettingsPage() {
  const { relayEnabled } = useRelayCapability();
  const schoolNavigation = useSchoolNavigation();
  const hasSpecializedSettings = Boolean(schoolNavigation);
  const hasPrimaryPrograms = schoolNavigation?.settings.enabledCycles.includes("primary") === true;
  const selectedSchoolCycle = schoolNavigation?.selection.cycle ?? "all";
  const evaluationSettingsScope = getEvaluationSettingsScope(
    selectedSchoolCycle,
    schoolNavigation?.settings.enabledCycles ?? [],
  );
  const hasBilingualPrograms = Boolean(
    schoolNavigation && isBilingualSchool(schoolNavigation.settings),
  );
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  /* ---------- Toast manager ---------- */
  const [toasts, setToasts] = useState<Toast[]>([]);
  const pushToast = (kind: ToastKind, text: string) =>
    setToasts((l) => [...l, { id: rid(), kind, text }]);
  const closeToast = (id: string) =>
    setToasts((l) => l.filter((t) => t.id !== id));

  const [activeTab, setActiveTab] = useState<SettingsTabKey>("security");
  const [settingsEducationTypes, setSettingsEducationTypes] = useState<EducationType[]>([
    "general_secondary",
  ]);
  const [schoolSettingsScope, setSchoolSettingsScope] =
    useState<EducationSettingsScope>("common");
  const [gradingPeriodsScope, setGradingPeriodsScope] =
    useState<EducationSettingsScope>("common");
  const [coeffSettingsScope, setCoeffSettingsScope] =
    useState<EducationSettingsScope>("general_secondary");

  useEffect(() => {
    const nextTab = searchParams.get("tab");
    if (isSettingsTabKey(nextTab) && (nextTab !== "bulletin-models" || hasSpecializedSettings)) {
      setActiveTab(nextTab);
      return;
    }
    setActiveTab("security");
    if (pathname === "/admin/parametres") {
      router.replace("/admin/parametres?tab=security", { scroll: false });
    }
  }, [pathname, router, searchParams, hasSpecializedSettings]);

  /* ----- Mon mot de passe ----- */
  const [pwd1, setPwd1] = useState("");
  const [pwd2, setPwd2] = useState("");
  const [show1, setShow1] = useState(false);
  const [show2, setShow2] = useState(false);
  const [busyMine, setBusyMine] = useState(false);
  const [msgMine, setMsgMine] = useState<string | null>(null);

  /* ----- Réinitialiser mot de passe d’un user ----- */
  const [users, setUsers] = useState<Profile[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [errUsers, setErrUsers] = useState<string | null>(null);

  // Liste repliable
  const [userListOpen, setUserListOpen] = useState(false);

  // Mode compact / détails dépliables
  const [compactUsers, setCompactUsers] = useState<boolean>(true);
  const [expandedUserIds, setExpandedUserIds] = useState<Set<string>>(
    new Set(),
  );

  // Modal pour définir un mot de passe personnalisé
  const [modalOpen, setModalOpen] = useState(false);
  const [targetUser, setTargetUser] = useState<Profile | null>(null);
  const [customPwd, setCustomPwd] = useState("");
  const [customPwd2, setCustomPwd2] = useState("");
  const [busyCustom, setBusyCustom] = useState(false);
  const [customMsg, setCustomMsg] = useState<string | null>(null);
  const [showCP1, setShowCP1] = useState(false);
  const [showCP2, setShowCP2] = useState(false);

  const roleColor = (r?: Role | null): "violet" | "sky" | "rose" | "slate" =>
    r === "super_admin"
      ? "violet"
      : r === "admin"
        ? "sky"
        : r === "teacher"
          ? "rose"
          : "slate";

  const disableMine = busyMine;
  const disableCustom = busyCustom;

  /* =======================
     3) Horaires & séances + infos établissement
  ======================== */
  const [cfg, setCfg] = useState({
    tz: "Africa/Abidjan",
    auto_lateness: true,
    default_session_minutes: 60,
    institution_logo_url: "",
    institution_phone: "",
    institution_email: "",
    institution_region: "",
    institution_postal_address: "",
    institution_status: "",
    institution_head_name: "",
    institution_head_title: "",
    // champs pour entête des bulletins
    country_name: "",
    country_motto: "",
    ministry_name: "",
    institution_code: "",
  });
  const [savingCfg, setSavingCfg] = useState(false);

  type Period = {
    id?: string;
    weekday: number;
    label: string;
    start_time: string;
    end_time: string;
  };
  const [curDay, setCurDay] = useState<number>(1); // 1=Lundi … 6=Samedi
  const [byDay, setByDay] = useState<Record<number, Period[]>>({});
  const [loadingCfg, setLoadingCfg] = useState(false);
  const [savingPeriods, setSavingPeriods] = useState(false);
  const [msgSched, setMsgSched] = useState<string | null>(null);

  // Générateur de créneaux (UI)
  const [genStart, setGenStart] = useState<string>("08:00");
  const [genEnd, setGenEnd] = useState<string>("17:00");
  const [genDuration, setGenDuration] = useState<number>(55);
  const [genGap, setGenGap] = useState<number>(5); // pause entre séances
  const [genLabelBase, setGenLabelBase] = useState<string>("Séance");
  const [genPreview, setGenPreview] = useState<Period[]>([]);
  const [genReplace, setGenReplace] = useState<boolean>(true); // remplacer ou ajouter

  /* =======================
     4) Années scolaires
  ======================== */
  const [academicYears, setAcademicYears] = useState<AcademicYearRow[]>([]);
  const [loadingAcademicYears, setLoadingAcademicYears] = useState(false);
  const [savingAcademicYears, setSavingAcademicYears] = useState(false);
  const [msgAcademicYears, setMsgAcademicYears] = useState<string | null>(null);
  const [selectedAcademicYear, setSelectedAcademicYear] = useState<string>("");

  /* =======================
     5) Périodes d'évaluation
  ======================== */
  const [evalPeriods, setEvalPeriods] = useState<EvalPeriodRow[]>([]);
  const [loadingEvalPeriods, setLoadingEvalPeriods] = useState(false);
  const [savingEvalPeriods, setSavingEvalPeriods] = useState(false);
  const [msgEvalPeriods, setMsgEvalPeriods] = useState<string | null>(null);

  /* =======================
     Rapport F
  ======================== */
  const [rapportF, setRapportF] = useState<RapportFSettings>(DEFAULT_RAPPORT_F_SETTINGS);
  const [loadingRapportF, setLoadingRapportF] = useState(false);
  const [savingRapportF, setSavingRapportF] = useState(false);
  const [msgRapportF, setMsgRapportF] = useState<string | null>(null);

  /* =======================
     6) Coeffs disciplines + sous-matières
  ======================== */
  const [subjectCoeffs, setSubjectCoeffs] = useState<SubjectCoeffRow[]>([]);
  const [loadingCoeffs, setLoadingCoeffs] = useState(false);
  const [savingCoeffs, setSavingCoeffs] = useState(false);
  const [msgCoeffs, setMsgCoeffs] = useState<string | null>(null);
  const [selectedCoeffLevel, setSelectedCoeffLevel] = useState<string>("");
  const [selectedCoeffFormationCode, setSelectedCoeffFormationCode] = useState<string>("");
  const [coeffLevelContexts, setCoeffLevelContexts] = useState<SubjectCoeffLevelContext[]>([]);
  const [availableSubjects, setAvailableSubjects] = useState<AvailableSubject[]>([]);
  const [newCoeffSubjectId, setNewCoeffSubjectId] = useState<string>("");
  const [newCoeffSubjectName, setNewCoeffSubjectName] = useState<string>("");
  const [addingCoeffSubject, setAddingCoeffSubject] = useState(false);

  const [subjectComponents, setSubjectComponents] = useState<
    SubjectComponentRow[]
  >([]);
  const [loadingComponents, setLoadingComponents] = useState(false);
  const [savingComponents, setSavingComponents] = useState(false);
  const [msgComponents, setMsgComponents] = useState<string | null>(null);
  const [componentsModalOpen, setComponentsModalOpen] = useState(false);
  const [componentsTarget, setComponentsTarget] = useState<{
    level: string;
    subject_id: string;
    subject_name: string;
  } | null>(null);

  const [ciPresetPreview, setCiPresetPreview] = useState<
    GeneralSecondaryCoeffPresetPreviewItem[]
  >([]);
  const [ciPresetAppliedOnce, setCiPresetAppliedOnce] = useState(false);

  const rapportFYear = selectedAcademicYear || computeAcademicYearFromDate();
  const rapportFCompletedFields = Object.values(rapportF).filter((value) => String(value || "").trim()).length;
  const rapportFTotalFields = Object.keys(DEFAULT_RAPPORT_F_SETTINGS).length;

  const setRapportFField = (key: keyof RapportFSettings, value: string) => {
    setRapportF((current) => ({ ...current, [key]: value }));
  };

  const renderRapportInput = (
    key: keyof RapportFSettings,
    label: string,
    placeholder = "",
    type: "text" | "tel" | "date" = "text",
  ) => (
    <div>
      <div className="mb-1 text-xs font-semibold text-slate-500">{label}</div>
      <input
        type={type}
        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-slate-800 outline-none transition focus:border-sky-500 focus:ring-4 focus:ring-sky-500/10 disabled:bg-slate-100"
        value={rapportF[key]}
        onChange={(e) => setRapportFField(key, e.target.value)}
        disabled={loadingRapportF || savingRapportF}
        placeholder={placeholder}
      />
    </div>
  );

  const renderRapportTextarea = (
    key: keyof RapportFSettings,
    label: string,
    placeholder = "",
  ) => (
    <div>
      <div className="mb-1 text-xs font-semibold text-slate-500">{label}</div>
      <textarea
        rows={3}
        className="w-full resize-y rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-slate-800 outline-none transition focus:border-sky-500 focus:ring-4 focus:ring-sky-500/10 disabled:bg-slate-100"
        value={rapportF[key]}
        onChange={(e) => setRapportFField(key, e.target.value)}
        disabled={loadingRapportF || savingRapportF}
        placeholder={placeholder}
      />
    </div>
  );

  const renderRapportSelect = (key: keyof RapportFSettings, label: string) => (
    <div>
      <div className="mb-1 text-xs font-semibold text-slate-500">{label}</div>
      <select
        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-800 outline-none transition focus:border-sky-500 focus:ring-4 focus:ring-sky-500/10 disabled:bg-slate-100"
        value={rapportF[key]}
        onChange={(e) => setRapportFField(key, e.target.value)}
        disabled={loadingRapportF || savingRapportF}
      >
        <option value="OUI">OUI</option>
        <option value="NON">NON</option>
      </select>
    </div>
  );

  const coeffScopeType: EducationType =
    coeffSettingsScope === "common"
      ? "general_secondary"
      : coeffSettingsScope;

  const coeffContextsForScope = useMemo(
    () =>
      coeffLevelContexts.filter(
        (context) => context.education_type === coeffScopeType,
      ),
    [coeffLevelContexts, coeffScopeType],
  );

  const coeffFormationOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const context of coeffContextsForScope) {
      if (context.formation_code) {
        map.set(
          context.formation_code,
          context.formation_label || context.formation_code,
        );
      }
    }
    return Array.from(map.entries())
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label, "fr"));
  }, [coeffContextsForScope]);

  const coeffLevels = useMemo(() =>
    coeffContextsForScope
      .filter((context) =>
        coeffScopeType === "general_secondary"
          ? true
          : context.formation_code === selectedCoeffFormationCode,
      )
      .map((context) => ({
        value: context.level,
        label: context.level_label || formatCoeffLevel(context.level),
      }))
      .filter(
        (item, index, array) =>
          array.findIndex((candidate) => candidate.value === item.value) === index,
      )
      .sort((a, b) => sortCoeffLevels(a.value, b.value)),
    [coeffContextsForScope, coeffScopeType, selectedCoeffFormationCode],
  );

  const coeffRowsForSelectedLevel = useMemo(
    () =>
      selectedCoeffLevel
        ? subjectCoeffs.filter(
            (row) =>
              row.education_type === coeffScopeType &&
              row.level === selectedCoeffLevel &&
              (coeffScopeType === "general_secondary" ||
                row.formation_code === selectedCoeffFormationCode),
          )
        : [],
    [
      coeffScopeType,
      selectedCoeffFormationCode,
      selectedCoeffLevel,
      subjectCoeffs,
    ],
  );

  const componentsForTarget = useMemo(
    () =>
      componentsTarget
        ? subjectComponents.filter(
            (c) =>
              c.subject_id === componentsTarget.subject_id &&
              (c.level || "") === (componentsTarget.level || ""),
          )
        : [],
    [componentsTarget, subjectComponents],
  );

  const parentCoeffForTarget = useMemo(() => {
    if (!componentsTarget) return 0;
    const row = subjectCoeffs.find(
      (r) =>
        r.level === componentsTarget.level &&
        r.subject_id === componentsTarget.subject_id,
    );
    return row?.coeff ?? 0;
  }, [componentsTarget, subjectCoeffs]);

  const sumComponentsForTarget = useMemo(
    () =>
      componentsForTarget.reduce((sum, c) => sum + (Number(c.coeff) || 0), 0),
    [componentsForTarget],
  );

  const coeffMatchForTarget =
    !componentsTarget ||
    Math.abs(sumComponentsForTarget - parentCoeffForTarget) < 1e-6;

  const ciPresetStats = useMemo(() => {
    const applicable = ciPresetPreview.filter((item) => item.willApply);
    const ignored = ciPresetPreview.filter((item) => !item.willApply);
    const optional = applicable.filter((item) => item.optional);
    const withComponents = applicable.filter(
      (item) => item.components.length > 0,
    );
    const ambiguous = ignored.filter(
      (item) => item.note.includes("A1") || item.note.includes("A2"),
    );

    return {
      total: ciPresetPreview.length,
      applicable: applicable.length,
      ignored: ignored.length,
      optional: optional.length,
      withComponents: withComponents.length,
      ambiguous: ambiguous.length,
    };
  }, [ciPresetPreview]);

  const ciPresetRowsForSelectedLevel = useMemo(
    () =>
      selectedCoeffLevel
        ? ciPresetPreview.filter((item) => item.level === selectedCoeffLevel)
        : ciPresetPreview.slice(0, 12),
    [ciPresetPreview, selectedCoeffLevel],
  );

  useEffect(() => {
    if (coeffScopeType === "general_secondary") {
      setSelectedCoeffFormationCode("");
      return;
    }
    if (
      !selectedCoeffFormationCode ||
      !coeffFormationOptions.some(
        (option) => option.value === selectedCoeffFormationCode,
      )
    ) {
      setSelectedCoeffFormationCode(coeffFormationOptions[0]?.value || "");
    }
  }, [coeffFormationOptions, coeffScopeType, selectedCoeffFormationCode]);

  useEffect(() => {
    if (
      !selectedCoeffLevel ||
      !coeffLevels.some((item) => item.value === selectedCoeffLevel)
    ) {
      setSelectedCoeffLevel(coeffLevels[0]?.value || "");
    }
  }, [coeffLevels, selectedCoeffLevel]);

  /* ====== Actions : mon mot de passe ====== */
  async function changeMyPassword() {
    setMsgMine(null);
    if (!pwd1 || pwd1.length < 6) {
      const m = "Mot de passe trop court (6 caractères minimum).";
      setMsgMine(m);
      pushToast("error", m);
      return;
    }
    if (pwd1 !== pwd2) {
      const m = "La confirmation ne correspond pas.";
      setMsgMine(m);
      pushToast("error", m);
      return;
    }
    setBusyMine(true);
    try {
      const r = await fetch("/api/admin/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ new_password: pwd1 }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j?.error || "Échec de mise à jour");
      const ok = "Mot de passe mis à jour ✅";
      setMsgMine(ok);
      setPwd1("");
      setPwd2("");
      pushToast("success", ok);
    } catch (e: any) {
      const m = e?.message || "Erreur";
      setMsgMine(m);
      pushToast("error", m);
    } finally {
      setBusyMine(false);
    }
  }

  /* ====== Chargement des utilisateurs (sur déroulé) ====== */
  async function loadUsers() {
    setErrUsers(null);
    setLoadingUsers(true);
    try {
      const r = await fetch(`/api/admin/users`, { cache: "no-store" });
      const j = await r.json();
      setUsers(Array.isArray(j.items) ? j.items : []);
      pushToast(
        "info",
        `Utilisateurs chargés (${Array.isArray(j.items) ? j.items.length : 0})`,
      );
    } catch (e: any) {
      const m = e?.message || "Impossible de charger les utilisateurs.";
      setErrUsers(m);
      pushToast("error", m);
    } finally {
      setLoadingUsers(false);
    }
  }

  // Charger la liste uniquement quand on déroule pour la première fois
  useEffect(() => {
    if (userListOpen && users.length === 0 && !loadingUsers) {
      loadUsers();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userListOpen]);

  function toggleUserExpanded(id: string) {
    setExpandedUserIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  /* ====== Réinit temporaire ====== */
  async function resetTemp(user: Profile) {
    if (!user?.id) return;
    if (
      !confirm(
        `Réinitialiser le mot de passe de ${
          user.display_name || user.email || user.phone
        } ?`,
      )
    )
      return;
    try {
      const r = await fetch("/api/admin/users/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: user.id }), // mot de passe temporaire côté serveur
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j?.error || "Échec de réinitialisation");
      alert(
        "Mot de passe réinitialisé (temporaire). Communiquez-le à l'utilisateur.",
      );
      pushToast("success", "Réinitialisation temporaire effectuée.");
    } catch (e: any) {
      const m = e?.message || "Erreur";
      alert(m);
      pushToast("error", m);
    }
  }

  /* ====== Réinit personnalisé (modal) ====== */
  function openCustom(user: Profile) {
    setTargetUser(user);
    setCustomPwd("");
    setCustomPwd2("");
    setCustomMsg(null);
    setModalOpen(true);
  }
  async function submitCustom() {
    setCustomMsg(null);
    if (!targetUser?.id) {
      const m = "Utilisateur invalide.";
      setCustomMsg(m);
      pushToast("error", m);
      return;
    }
    if (!customPwd || customPwd.length < 6) {
      const m = "Mot de passe trop court (6+).";
      setCustomMsg(m);
      pushToast("error", m);
      return;
    }
    if (customPwd !== customPwd2) {
      const m = "La confirmation ne correspond pas.";
      setCustomMsg(m);
      pushToast("error", m);
      return;
    }
    setBusyCustom(true);
    try {
      const r = await fetch("/api/admin/users/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_id: targetUser.id,
          new_password: customPwd,
        }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j?.error || "Échec de réinitialisation");
      const ok = "Mot de passe mis à jour ✅";
      setCustomMsg(ok);
      pushToast("success", ok);
      setTimeout(() => setModalOpen(false), 600);
    } catch (e: any) {
      const m = e?.message || "Erreur";
      setCustomMsg(m);
      pushToast("error", m);
    } finally {
      setBusyCustom(false);
    }
  }

  /* ====== Horaires : générateur & gestion ====== */
  function buildPreview(day: number) {
    const s = timeStrToMin(genStart);
    const e = timeStrToMin(genEnd);
    if (e <= s) {
      pushToast("error", "Heure de fin ≤ heure de début.");
      setGenPreview([]);
      return;
    }
    if (genDuration <= 0) {
      pushToast("error", "Durée de séance invalide.");
      setGenPreview([]);
      return;
    }
    const step = Math.max(1, genDuration) + Math.max(0, genGap);
    let cur = s;
    let i = 1;
    const out: Period[] = [];
    while (cur + genDuration <= e) {
      const st = cur;
      const en = cur + genDuration;
      out.push({
        id: `temp_${rid()}`,
        weekday: day,
        label: `${genLabelBase} ${i}`,
        start_time: minToTimeStr(st),
        end_time: minToTimeStr(en),
      });
      cur += step;
      i++;
      if (i > 100) break; // garde-fou
    }
    setGenPreview(out);
    pushToast("info", `Prévisualisation: ${out.length} créneau(x).`);
  }

  function applyGeneratedToDays(days: number[]) {
    if (genPreview.length === 0) {
      pushToast(
        "error",
        "Aucune prévisualisation à appliquer. Cliquez d’abord sur « Prévisualiser ».",
      );
      return;
    }
    setByDay((m) => {
      const next = { ...m };
      for (const d of days) {
        const rows = genPreview.map((p) => ({
          ...p,
          id: p.id || `temp_${rid()}`,
          weekday: d,
        }));
        if (genReplace) next[d] = rows;
        else next[d] = [...(next[d] || []), ...rows];
      }
      return next;
    });
    pushToast(
      "success",
      `Créneaux ${genReplace ? "remplacés" : "ajoutés"} pour ${
        days.length
      } jour(s).`,
    );
  }

  // Import du logo par fichier (image → data URL stockée dans institution_logo_url)
  function handleLogoFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      pushToast("error", "Veuillez sélectionner une image (PNG, JPG, SVG…).");
      e.target.value = "";
      return;
    }

    const maxSize = 1024 * 1024; // ~1 Mo
    if (file.size > maxSize) {
      pushToast("error", "Image trop volumineuse (max. 1 Mo conseillé).");
      e.target.value = "";
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      if (!dataUrl) {
        pushToast("error", "Impossible de lire le fichier sélectionné.");
        return;
      }
      setCfg((s) => ({
        ...s,
        institution_logo_url: dataUrl,
      }));
      pushToast(
        "success",
        "Logo importé. N'oubliez pas de cliquer sur « Enregistrer les paramètres ».",
      );
    };
    reader.onerror = () => {
      pushToast("error", "Erreur lors de la lecture du fichier.");
    };
    reader.readAsDataURL(file);
  }

  async function loadInstitutionConfig() {
    setLoadingCfg(true);
    setMsgSched(null);
    try {
      const [c, p] = await Promise.all([
        fetch("/api/admin/institution/settings", {
          cache: "no-store",
        }).then((r) => r.json()),
        fetch("/api/admin/institution/periods", {
          cache: "no-store",
        }).then((r) => r.json()),
      ]);
      setCfg({
        tz: c?.tz || "Africa/Abidjan",
        auto_lateness: !!c?.auto_lateness,
        default_session_minutes: Number(c?.default_session_minutes || 60),
        institution_logo_url: c?.institution_logo_url || "",
        institution_phone: c?.institution_phone || "",
        institution_email: c?.institution_email || "",
        institution_region: c?.institution_region || "",
        institution_postal_address: c?.institution_postal_address || "",
        institution_status: c?.institution_status || "",
        institution_head_name: c?.institution_head_name || "",
        institution_head_title: c?.institution_head_title || "",
        country_name: c?.country_name || "",
        country_motto: c?.country_motto || "",
        ministry_name: c?.ministry_name || "",
        institution_code: c?.institution_code || "",
      });
      const grouped: Record<number, Period[]> = {};
      (Array.isArray(p?.periods) ? p.periods : []).forEach((row: any) => {
        const w = Number(row.weekday || 1);
        if (!grouped[w]) grouped[w] = [];
        grouped[w].push({
          id: row.id ? String(row.id) : undefined,
          weekday: w,
          label: row.label || "Séance",
          start_time: String(row.start_time || "08:00").slice(0, 5),
          end_time: String(row.end_time || "09:00").slice(0, 5),
        });
      });
      setByDay(grouped);
      pushToast("info", "Paramètres établissement chargés.");
    } catch (e: any) {
      pushToast("error", e?.message || "Chargement des paramètres impossible.");
    } finally {
      setLoadingCfg(false);
    }
  }

  /* ====== Années scolaires : chargement & CRUD ====== */
  async function loadAcademicYears() {
    setLoadingAcademicYears(true);
    setMsgAcademicYears(null);
    try {
      const r = await fetch("/api/admin/institution/academic-years", {
        cache: "no-store",
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j?.ok) {
        throw new Error(j?.error || "Échec chargement années scolaires");
      }
      const rows = Array.isArray(j.items) ? j.items : [];
      const mapped: AcademicYearRow[] = rows.map((row: any, idx: number) => ({
        id: String(row.id ?? `year_${idx}`),
        code: String(row.code || "").trim(),
        label: String(row.label || "").trim() || "Année scolaire",
        start_date: row.start_date ? String(row.start_date).slice(0, 10) : "",
        end_date: row.end_date ? String(row.end_date).slice(0, 10) : "",
        is_current: row.is_current === true,
      }));
      // tri par date de début, puis code
      mapped.sort((a, b) => {
        const ak = a.start_date || a.code;
        const bk = b.start_date || b.code;
        return ak.localeCompare(bk);
      });
      setAcademicYears(mapped);

      let yearToSelect = selectedAcademicYear;
      if (!yearToSelect && mapped.length > 0) {
        const current = mapped.find((y) => y.is_current);
        if (current) yearToSelect = current.code;
        else yearToSelect = mapped[mapped.length - 1].code;
      }
      if (yearToSelect) {
        setSelectedAcademicYear(yearToSelect);
        await loadEvalPeriods(yearToSelect);
      } else {
        setEvalPeriods([]);
      }

      pushToast("info", `Années scolaires chargées (${mapped.length}).`);
    } catch (e: any) {
      const m = e?.message || "Impossible de charger les années scolaires.";
      setMsgAcademicYears(m);
      setAcademicYears([]);
      pushToast("error", m);

      // fallback : on charge quand même les périodes selon l'année courante serveur
      await loadEvalPeriods();
    } finally {
      setLoadingAcademicYears(false);
    }
  }

  function addAcademicYear() {
    setAcademicYears((prev) => {
      const suggestion = computeAcademicYearFromDate();
      const already = prev.some((y) => y.code === suggestion);
      const code = already ? "" : suggestion;
      return [
        ...prev,
        {
          id: `temp_${rid()}`,
          code,
          label: code ? `Année scolaire ${code}` : "",
          start_date: "",
          end_date: "",
          is_current: prev.length === 0,
        },
      ];
    });
  }

  function updateAcademicYear(id: string, patch: Partial<AcademicYearRow>) {
    setAcademicYears((prev) =>
      prev.map((y) =>
        y.id === id
          ? {
              ...y,
              ...patch,
            }
          : y,
      ),
    );
  }

  function removeAcademicYear(id: string) {
    setAcademicYears((prev) => {
      const toRemove = prev.find((y) => y.id === id);
      const next = prev.filter((y) => y.id !== id);
      if (toRemove && toRemove.code === selectedAcademicYear) {
        const current = next.find((y) => y.is_current);
        const fallback = current || next[next.length - 1];
        setSelectedAcademicYear(fallback ? fallback.code : "");
      }
      return next;
    });
  }

  async function saveAcademicYears() {
    setSavingAcademicYears(true);
    setMsgAcademicYears(null);
    try {
      const payload = academicYears.map((y, idx) => {
        const code = (y.code || "").trim();
        const label =
          (y.label || "").trim() ||
          (code ? `Année scolaire ${code}` : `Année ${idx + 1}`);
        return {
          id: y.id && !y.id.startsWith("temp_") && !y.id.startsWith("year_") ? y.id : null,
          code,
          label,
          start_date: y.start_date || null,
          end_date: y.end_date || null,
          is_current: !!y.is_current,
        };
      });

      const r = await fetch("/api/admin/institution/academic-years", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: payload }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j?.ok) {
        throw new Error(j?.error || "Échec enregistrement années scolaires");
      }
      const ok = "Années scolaires enregistrées ✅";
      setMsgAcademicYears(ok);
      pushToast("success", ok);
      await loadAcademicYears();
    } catch (e: any) {
      const m =
        e?.message || "Erreur lors de l'enregistrement des années scolaires.";
      setMsgAcademicYears(m);
      pushToast("error", m);
    } finally {
      setSavingAcademicYears(false);
    }
  }

  /* ====== Périodes d'évaluation (bulletins) : chargement & CRUD ====== */
  async function loadEvalPeriods(forAcademicYear?: string) {
    setLoadingEvalPeriods(true);
    setMsgEvalPeriods(null);
    try {
      const year = (forAcademicYear || selectedAcademicYear || "").trim();
      const params = new URLSearchParams();
      if (year) params.set("academic_year", year);

      const url =
        params.toString().length > 0
          ? `/api/admin/institution/grading-periods?${params.toString()}`
          : `/api/admin/institution/grading-periods`;

      const r = await fetch(url, {
        cache: "no-store",
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j?.ok) {
        throw new Error(j?.error || "Échec chargement périodes");
      }
      const rows = Array.isArray(j.items) ? j.items : [];
      const mapped: EvalPeriodRow[] = rows.map((row: any, idx: number) => ({
        id: String(row.id ?? row.code ?? `row_${idx}`),
        code: String(row.code || "").trim(),
        label: String(row.label || "").trim() || "Période",
        short_label: String(row.short_label || row.label || "").trim(),
        kind: row.kind ? String(row.kind) : "",
        start_date: row.start_date ? String(row.start_date).slice(0, 10) : "",
        end_date: row.end_date ? String(row.end_date).slice(0, 10) : "",
        order_index: Number(row.order_index ?? idx + 1),
        is_active: row.is_active !== false,
        weight:
          typeof row.weight === "number"
            ? Number(row.weight) || 1
            : typeof row.coeff === "number"
              ? Number(row.coeff) || 1
              : 1,
      }));
      mapped.sort((a, b) => a.order_index - b.order_index);
      setEvalPeriods(mapped);

      if (
        !selectedAcademicYear &&
        typeof j.academic_year === "string" &&
        j.academic_year.trim()
      ) {
        setSelectedAcademicYear(j.academic_year.trim());
      }

      const infoYear = j.academic_year || year || "année courante";
      pushToast(
        "info",
        `Périodes d'évaluation chargées (${mapped.length}) pour ${infoYear}.`,
      );
    } catch (e: any) {
      const m =
        e?.message || "Impossible de charger les périodes d'évaluation.";
      setMsgEvalPeriods(m);
      setEvalPeriods([]);
      pushToast("error", m);
    } finally {
      setLoadingEvalPeriods(false);
    }
  }

  function addEvalPeriod() {
    setEvalPeriods((prev) => {
      const nextIndex = prev.length + 1;
      return [
        ...prev,
        {
          id: rid(),
          code: "",
          label: "",
          short_label: "",
          kind: "",
          start_date: "",
          end_date: "",
          order_index: nextIndex,
          is_active: true,
          weight: 1,
        },
      ];
    });
  }

  function updateEvalPeriod(id: string, patch: Partial<EvalPeriodRow>) {
    setEvalPeriods((prev) =>
      prev.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    );
  }

  function moveEvalPeriod(id: string, direction: "up" | "down") {
    setEvalPeriods((prev) => {
      const idx = prev.findIndex((p) => p.id === id);
      if (idx === -1) return prev;
      const newIdx = direction === "up" ? idx - 1 : idx + 1;
      if (newIdx < 0 || newIdx >= prev.length) return prev;
      const copy = prev.slice();
      const [item] = copy.splice(idx, 1);
      copy.splice(newIdx, 0, item);
      return copy;
    });
  }

  function removeEvalPeriod(id: string) {
    setEvalPeriods((prev) => prev.filter((p) => p.id !== id));
  }

  async function saveEvalPeriods() {
    setSavingEvalPeriods(true);
    setMsgEvalPeriods(null);
    try {
      const academic_year = (selectedAcademicYear || "").trim();
      if (!academic_year) {
        const msg =
          "Choisissez d'abord une année scolaire dans la section « Années scolaires ».";
        setMsgEvalPeriods(msg);
        pushToast("error", msg);
        setSavingEvalPeriods(false);
        return;
      }

      const normalized = evalPeriods.map((p, idx) => {
        const code = (p.code || `P${idx + 1}`).trim();
        const label = (p.label || `Période ${idx + 1}`).trim();
        const short_label = (p.short_label || label).trim();

        // on part de p.weight (UI) mais on envoie bien coeff à l’API
        const coeff =
          typeof p.weight === "number" && p.weight > 0 ? Number(p.weight) : 1;

        return {
          id: p.id,
          code,
          label,
          short_label,
          kind: p.kind && p.kind.trim() ? p.kind.trim() : null,
          start_date: p.start_date || null,
          end_date: p.end_date || null,
          order_index: idx + 1,
          is_active: !!p.is_active,
          coeff, // champ utilisé côté API
        };
      });

      const r = await fetch("/api/admin/institution/grading-periods", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ periods: normalized, academic_year }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j?.ok) {
        throw new Error(j?.error || "Échec enregistrement périodes");
      }
      const ok = `Périodes d'évaluation enregistrées ✅ (${academic_year}).`;
      setMsgEvalPeriods(ok);
      pushToast("success", ok);
      await loadEvalPeriods(academic_year);
    } catch (e: any) {
      const m = e?.message || "Erreur lors de l'enregistrement des périodes.";
      setMsgEvalPeriods(m);
      pushToast("error", m);
    } finally {
      setSavingEvalPeriods(false);
    }
  }

  /* ====== Horaires : helpers CRUD ====== */
  function addRow(day: number) {
    setByDay((m) => {
      const list = (m[day] || []).slice();
      list.push({
        id: `temp_${rid()}`,
        weekday: day,
        label: "Séance",
        start_time: "08:00",
        end_time: "08:55",
      });
      return { ...m, [day]: list };
    });
    pushToast("info", "Créneau ajouté (non enregistré).");
  }
  function removeRow(day: number, idx: number) {
    setByDay((m) => {
      const list = (m[day] || []).slice();
      list.splice(idx, 1);
      return { ...m, [day]: list };
    });
    pushToast("info", "Créneau supprimé (non enregistré).");
  }
  function periodTimeRangeLabel(startTime: string, endTime: string) {
    return `${String(startTime || "").slice(0, 5)}–${String(endTime || "").slice(0, 5)}`;
  }

  function normalizedPeriodLabel(value: string) {
    return String(value || "")
      .trim()
      .replace(/[–—]/g, "-")
      .replace(/\s+/g, "");
  }

  function setCell(day: number, idx: number, patch: Partial<Period>) {
    setByDay((m) => {
      const list = (m[day] || []).slice();
      const cur = list[idx] || {
        id: `temp_${rid()}`,
        weekday: day,
        label: "Séance",
        start_time: "08:00",
        end_time: "08:55",
      };
      const next = { ...cur, ...patch, weekday: day };
      const timeChanged = patch.start_time !== undefined || patch.end_time !== undefined;
      const previousAutomaticLabel = periodTimeRangeLabel(cur.start_time, cur.end_time);
      if (
        timeChanged &&
        normalizedPeriodLabel(cur.label) === normalizedPeriodLabel(previousAutomaticLabel)
      ) {
        next.label = periodTimeRangeLabel(next.start_time, next.end_time);
      }
      list[idx] = next;
      return { ...m, [day]: list };
    });
  }

  async function saveConfig() {
    setSavingCfg(true);
    try {
      const r = await fetch("/api/admin/institution/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(cfg),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j?.error || "Échec mise à jour paramètres");
      const ok = "Paramètres d’établissement enregistrés ✅";
      setMsgSched(ok);
      pushToast("success", ok);
    } catch (e: any) {
      const m = e?.message || "Erreur enregistrement paramètres";
      setMsgSched(m);
      pushToast("error", m);
    } finally {
      setSavingCfg(false);
    }
  }

  async function savePeriods() {
    setSavingPeriods(true);
    setMsgSched(null);
    try {
      const all: Period[] = [];
      Object.keys(byDay).forEach((k) => {
        const d = Number(k);
        (byDay[d] || []).forEach((p) => {
          if (p.start_time && p.end_time) {
            all.push({
              ...p,
              weekday: d,
            });
          }
        });
      });
      const r = await fetch("/api/admin/institution/periods", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ periods: all }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j?.error || "Échec enregistrement créneaux");

      const changes =
        [j?.inserted, j?.updated, j?.deleted]
          .filter((v) => typeof v === "number")
          .join(" / ") || `${all.length}`;

      const savedMessage = `Créneaux enregistrés ✅ (${changes})`;
      const relayConfig = relayEnabled ? getRelayConfig() : null;
      let finalMessage = savedMessage;
      let toastLevel: "success" | "info" | "error" = "success";

      if (relayConfig?.token) {
        setMsgSched(`${savedMessage} • Synchronisation du relais local…`);
        const relay = await syncRelayBootstrap({ force: true }).catch((error: any) => ({
          ok: false,
          error: String(error?.message || error),
        }));
        if (relay.ok) {
          finalMessage = `${savedMessage} • Relais local synchronisé ✅`;
        } else {
          finalMessage =
            `${savedMessage} • ⚠️ Le relais n’a pas pu être actualisé. ` +
            `Utilisez « Tester et synchroniser » avant le prochain appel hors ligne.`;
          toastLevel = "info";
        }
      }

      setMsgSched(finalMessage);
      pushToast(toastLevel, finalMessage);
      await loadInstitutionConfig();
    } catch (e: any) {
      const m = e?.message || "Erreur enregistrement créneaux";
      setMsgSched(m);
      pushToast("error", m);
    } finally {
      setSavingPeriods(false);
    }
  }

  const loadRapportFSettings = async (year = rapportFYear) => {
    if (!year) return;
    setLoadingRapportF(true);
    setMsgRapportF(null);
    try {
      const params = new URLSearchParams({ academic_year: year });
      const r = await fetch(`/api/admin/rapport-f/settings?${params.toString()}`, {
        cache: "no-store",
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j?.error || "Chargement impossible");
      setRapportF({ ...DEFAULT_RAPPORT_F_SETTINGS, ...(j?.settings || {}) });
      setMsgRapportF(`Données Rapport F chargées (${year}).`);
    } catch (e: any) {
      setMsgRapportF(e?.message || "Impossible de charger les données Rapport F.");
    } finally {
      setLoadingRapportF(false);
    }
  };

  const saveRapportFSettings = async () => {
    if (!rapportFYear) {
      setMsgRapportF("Choisissez d'abord une année scolaire.");
      return;
    }
    setSavingRapportF(true);
    setMsgRapportF(null);
    try {
      const r = await fetch("/api/admin/rapport-f/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ academic_year: rapportFYear, settings: rapportF }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j?.error || "Enregistrement impossible");
      const ok = `Données Rapport F enregistrées ✅ (${rapportFYear}).`;
      setMsgRapportF(ok);
      pushToast("success", ok);
    } catch (e: any) {
      const msg = e?.message || "Impossible d'enregistrer les données Rapport F.";
      setMsgRapportF(msg);
      pushToast("error", msg);
    } finally {
      setSavingRapportF(false);
    }
  };

  useEffect(() => {
    if (activeTab === "rapport-f") {
      loadRapportFSettings(rapportFYear);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, rapportFYear]);

  /* ====== Coefficients disciplines + sous-matières : chargement & sauvegarde ====== */
  async function loadSubjectCoeffs() {
    setLoadingCoeffs(true);
    setMsgCoeffs(null);
    try {
      const r = await fetch("/api/admin/institution/subject-coeffs", {
        cache: "no-store",
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j?.ok) {
        throw new Error(j?.error || "Échec chargement coefficients");
      }
      const rows = Array.isArray(j.items) ? j.items : [];
      const mapped: SubjectCoeffRow[] = rows.map((row: any) => ({
        education_type: EDUCATION_TYPE_OPTIONS.some((option) => option.id === row.education_type)
          ? row.education_type
          : "general_secondary",
        education_label: String(row.education_label || "Secondaire général"),
        formation_code: row.formation_code ? String(row.formation_code) : null,
        formation_label: row.formation_label ? String(row.formation_label) : null,
        level: (row.level ?? "") ? String(row.level).trim() : "",
        level_label: String(row.level_label || formatCoeffLevel(row.level)),
        subject_id: String(row.subject_id),
        subject_name: String(row.subject_name || "Matière"),
        coeff: Number.isFinite(Number(row.coeff)) ? Number(row.coeff) : 1,
      }));
      const contexts: SubjectCoeffLevelContext[] = Array.isArray(j.levels)
        ? j.levels.map((row: any) => ({
            education_type: EDUCATION_TYPE_OPTIONS.some((option) => option.id === row.education_type)
              ? row.education_type
              : "general_secondary",
            education_label: String(row.education_label || "Secondaire général"),
            formation_code: row.formation_code ? String(row.formation_code) : null,
            formation_label: row.formation_label ? String(row.formation_label) : null,
            level: String(row.level || ""),
            level_label: String(row.level_label || formatCoeffLevel(row.level)),
          }))
        : [];
      const available: AvailableSubject[] = Array.isArray(j.available_subjects)
        ? j.available_subjects.map((row: any) => ({
            subject_id: String(row.subject_id),
            subject_name: String(row.subject_name || "Matière"),
          }))
        : [];
      setSubjectCoeffs(mapped);
      setCoeffLevelContexts(contexts);
      setAvailableSubjects(available);
      pushToast(
        "info",
        `Coefficients chargés (${mapped.length} entrée${
          mapped.length > 1 ? "s" : ""
        }).`,
      );
    } catch (e: any) {
      const m = e?.message || "Impossible de charger les coefficients.";
      setMsgCoeffs(m);
      setSubjectCoeffs([]);
      setCoeffLevelContexts([]);
      setAvailableSubjects([]);
      pushToast("error", m);
    } finally {
      setLoadingCoeffs(false);
    }
  }

  async function addSubjectToCoeffLevel() {
    if (coeffScopeType === "general_secondary") return;
    if (!selectedCoeffFormationCode || !selectedCoeffLevel) {
      const msg = "Choisissez d’abord une formation et un niveau.";
      setMsgCoeffs(msg);
      pushToast("error", msg);
      return;
    }
    if (!newCoeffSubjectId && !newCoeffSubjectName.trim()) {
      const msg = "Choisissez une discipline existante ou saisissez son nom.";
      setMsgCoeffs(msg);
      pushToast("error", msg);
      return;
    }

    setAddingCoeffSubject(true);
    setMsgCoeffs(null);
    try {
      const response = await fetch("/api/admin/institution/subject-coeffs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          education_type: coeffScopeType,
          formation_code: selectedCoeffFormationCode,
          level: selectedCoeffLevel,
          subject_id: newCoeffSubjectId || null,
          subject_name: newCoeffSubjectName.trim() || null,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload?.ok) {
        throw new Error(payload?.error || "Ajout impossible");
      }
      setNewCoeffSubjectId("");
      setNewCoeffSubjectName("");
      await loadSubjectCoeffs();
      const msg = "Discipline ajoutée au niveau sélectionné.";
      setMsgCoeffs(msg);
      pushToast("success", msg);
    } catch (error: any) {
      const msg = error?.message || "Impossible d’ajouter la discipline.";
      setMsgCoeffs(msg);
      pushToast("error", msg);
    } finally {
      setAddingCoeffSubject(false);
    }
  }

  async function loadSubjectComponents() {
    setLoadingComponents(true);
    setMsgComponents(null);
    try {
      const r = await fetch("/api/admin/institution/subject-components", {
        cache: "no-store",
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j?.ok) {
        throw new Error(j?.error || "Échec chargement sous-matières");
      }

      const rows = Array.isArray(j.items) ? j.items : [];

      const mapped: SubjectComponentRow[] = rows.map(
        (row: any, idx: number) => {
          const level =
            row.level !== undefined && row.level !== null
              ? String(row.level).trim()
              : "";

          return {
            subject_id: String(row.subject_id),
            subject_name: String(row.subject_name || "Matière"),
            component_id: String(row.id ?? `comp_${idx}`),
            component_name: String(row.label || "Sous-matière"),
            coeff: Number(row.coeff_in_subject ?? row.coeff ?? 0) || 0,
            level, // niveau depuis l'API
            code: row.code ? String(row.code) : undefined,
            order_index: Number(row.order_index ?? idx + 1),
            is_active: row.is_active !== false,
          };
        },
      );

      setSubjectComponents(mapped);
      pushToast(
        "info",
        `Sous-matières chargées (${mapped.length} entrée${
          mapped.length > 1 ? "s" : ""
        }).`,
      );
    } catch (e: any) {
      const m = e?.message || "Impossible de charger les sous-matières.";
      setMsgComponents(m);
      setSubjectComponents([]);
      pushToast("error", m);
    } finally {
      setLoadingComponents(false);
    }
  }

  function openComponentsEditor(sc: SubjectCoeffRow) {
    if (!sc.level || !sc.subject_id) return;
    setComponentsTarget({
      level: sc.level,
      subject_id: sc.subject_id,
      subject_name: sc.subject_name,
    });
    setMsgComponents(null);
    setComponentsModalOpen(true);
  }

  function addComponentForTarget() {
    if (!componentsTarget) return;
    setSubjectComponents((prev) => [
      ...prev,
      {
        level: componentsTarget.level,
        subject_id: componentsTarget.subject_id,
        subject_name: componentsTarget.subject_name,
        component_id: `temp_${rid()}`,
        component_name: "",
        coeff: 0,
      },
    ]);
  }

  function updateComponentRow(
    component_id: string,
    patch: Partial<SubjectComponentRow>,
  ) {
    setSubjectComponents((prev) =>
      prev.map((row) =>
        row.component_id === component_id ? { ...row, ...patch } : row,
      ),
    );
  }

  function removeComponentRow(component_id: string) {
    setSubjectComponents((prev) =>
      prev.filter((row) => row.component_id !== component_id),
    );
  }

  // version alignée avec la route : une liste de sous-matières par (matière, niveau)
  async function saveSubjectComponents(
    arg?: boolean | React.MouseEvent<HTMLButtonElement>,
  ) {
    // arg = true quand on appelle saveSubjectComponents(true) depuis le modal
    const targetOnly = typeof arg === "boolean" ? arg : false;

    setSavingComponents(true);
    setMsgComponents(null);

    try {
      // 1) Déterminer le périmètre : tout / matière + niveau ciblés
      let scope = subjectComponents;

      if (targetOnly) {
        if (!componentsTarget) {
          const msg = "Aucune matière sélectionnée pour les sous-matières.";
          setMsgComponents(msg);
          pushToast("error", msg);
          setSavingComponents(false);
          return;
        }
        scope = subjectComponents.filter(
          (c) =>
            c.subject_id === componentsTarget.subject_id &&
            (c.level || "") === (componentsTarget.level || ""),
        );
      }

      if (scope.length === 0) {
        const msg =
          "Aucune sous-matière à enregistrer pour le périmètre sélectionné.";
        setMsgComponents(msg);
        pushToast("error", msg);
        setSavingComponents(false);
        return;
      }

      // 2) Vérifier, par (matière, niveau), que la somme des sous-coeffs est cohérente
      type SumInfo = {
        sum: number;
        subject_name: string;
        level: string;
      };

      const sums = new Map<string, SumInfo>();

      for (const c of scope) {
        const label = (c.component_name || "").trim();
        if (!label) continue;

        const lvl = (c.level || "").trim();
        const key = `${c.subject_id}::${lvl}`;

        const cleanCoeff =
          !Number.isFinite(c.coeff as any) || c.coeff < 0
            ? 0
            : Number(c.coeff.toFixed(2));

        const existing = sums.get(key);
        if (existing) {
          existing.sum += cleanCoeff;
        } else {
          sums.set(key, {
            sum: cleanCoeff,
            subject_name: c.subject_name,
            level: lvl,
          });
        }
      }

      const bad: string[] = [];

      sums.forEach((info, key) => {
        const [subjectId, lvl] = key.split("::");

        const parents = subjectCoeffs.filter(
          (r) => r.subject_id === subjectId && (r.level || "").trim() === lvl,
        );

        // Si aucun coeff défini pour cette matière à ce niveau, on laisse passer (cas limite)
        if (parents.length === 0) return;

        for (const parentRow of parents) {
          const parentCoeff =
            !Number.isFinite(parentRow.coeff as any) || parentRow.coeff < 0
              ? 0
              : Number(parentRow.coeff.toFixed(2));

          if (info.sum > 0 && Math.abs(info.sum - parentCoeff) > 1e-6) {
            bad.push(
              `${info.subject_name} (${
                info.level || parentRow.level || "niveau ?"
              }) : somme sous-matières ${info.sum} ≠ coeff matière ${parentCoeff}`,
            );
          }
        }
      });

      if (bad.length > 0) {
        const msg =
          "La somme des coefficients de sous-matières doit être égale au coefficient de la matière pour chaque niveau concerné. Vérifiez : " +
          bad.join(" ; ");
        setMsgComponents(msg);
        pushToast("error", msg);
        setSavingComponents(false);
        return;
      }

      // 3) Grouper par (subject_id, level) pour appeler la route API une fois par couple
      type GroupItem = {
        label: string;
        short_label: string;
        coeff_in_subject: number;
        order_index: number;
        is_active: boolean;
      };

      type Group = {
        subject_id: string;
        subject_name: string;
        level: string;
        items: GroupItem[];
      };

      const bySubjectLevel = new Map<string, Group>();

      for (const row of scope) {
        const label = (row.component_name || "").trim();
        if (!label) continue;

        const lvl = (row.level || "").trim();
        const key = `${row.subject_id}::${lvl}`;

        const cleanCoeff =
          !Number.isFinite(row.coeff as any) || row.coeff < 0
            ? 0
            : Number(row.coeff.toFixed(2));

        if (!bySubjectLevel.has(key)) {
          bySubjectLevel.set(key, {
            subject_id: row.subject_id,
            subject_name: row.subject_name,
            level: lvl,
            items: [],
          });
        }

        const group = bySubjectLevel.get(key)!;
        const order_index = group.items.length + 1;

        group.items.push({
          label,
          short_label: label,
          coeff_in_subject: cleanCoeff,
          order_index,
          is_active: row.is_active !== false,
        });
      }

      if (bySubjectLevel.size === 0) {
        const msg =
          "Aucune sous-matière valide à enregistrer (toutes les lignes sont vides).";
        setMsgComponents(msg);
        pushToast("error", msg);
        setSavingComponents(false);
        return;
      }

      // 4) Appels API : PUT /subject-components par matière + niveau
      let totalInserted = 0;

      for (const group of Array.from(bySubjectLevel.values())) {
        const res = await fetch("/api/admin/institution/subject-components", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            subject_id: group.subject_id,
            level: group.level || null,
            items: group.items,
          }),
        });
        const j = await res.json().catch(() => ({}));
        if (!res.ok || !j?.ok) {
          throw new Error(
            j?.error ||
              `Échec enregistrement sous-matières pour la matière ${group.subject_name}${
                group.level ? ` (${group.level})` : ""
              }.`,
          );
        }
        if (typeof j.inserted === "number") {
          totalInserted += j.inserted;
        }
      }

      const ok =
        targetOnly && componentsTarget
          ? `Sous-matières enregistrées ✅ pour ${componentsTarget.subject_name} (${componentsTarget.level}).`
          : `Sous-matières enregistrées ✅ (${totalInserted} ligne${
              totalInserted > 1 ? "s" : ""
            }).`;

      setMsgComponents(ok);
      pushToast("success", ok);

      // On recharge pour rester synchro avec la base
      await loadSubjectComponents();
    } catch (e: any) {
      const m =
        e?.message || "Erreur lors de l'enregistrement des sous-matières.";
      setMsgComponents(m);
      pushToast("error", m);
    } finally {
      setSavingComponents(false);
    }
  }

  async function saveSubjectCoeffs() {
    setSavingCoeffs(true);
    setMsgCoeffs(null);
    try {
      const payload = subjectCoeffs.map((row) => ({
        level: row.level,
        subject_id: row.subject_id,
        coeff:
          !Number.isFinite(row.coeff as any) || row.coeff < 0
            ? 0
            : Number(row.coeff.toFixed(2)),
      }));
      const r = await fetch("/api/admin/institution/subject-coeffs", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: payload }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j?.ok) {
        throw new Error(j?.error || "Échec enregistrement coefficients");
      }
      const ok = "Coefficients de disciplines par niveau enregistrés ✅";
      setMsgCoeffs(ok);
      pushToast("success", ok);
    } catch (e: any) {
      const m =
        e?.message || "Erreur lors de l'enregistrement des coefficients.";
      setMsgCoeffs(m);
      pushToast("error", m);
    } finally {
      setSavingCoeffs(false);
    }
  }

  function previewGeneralSecondaryCiPreset() {
    if (!selectedCoeffLevel) {
      const msg =
        "Choisissez d'abord un niveau avant de prévisualiser le référentiel CI.";
      setMsgCoeffs(msg);
      pushToast("error", msg);
      return;
    }

    const targetRows = subjectCoeffs.filter(
      (row) => row.level === selectedCoeffLevel,
    );

    if (targetRows.length === 0) {
      const msg = `Aucune discipline à prévisualiser pour le niveau ${formatCoeffLevel(selectedCoeffLevel)}. Cliquez sur « Rafraîchir » si vous venez d'ajouter des matières.`;
      setCiPresetPreview([]);
      setCiPresetAppliedOnce(false);
      setMsgCoeffs(msg);
      pushToast("error", msg);
      return;
    }

    const preview = buildGeneralSecondaryCoefficientPreview(targetRows);
    setCiPresetPreview(preview);
    setCiPresetAppliedOnce(false);

    const applicable = preview.filter((item) => item.willApply).length;
    const ambiguous = preview.filter(
      (item) =>
        !item.willApply &&
        (item.note.includes("A1") || item.note.includes("A2")),
    ).length;

    const msg =
      applicable > 0
        ? `Prévisualisation CI prête pour ${formatCoeffLevel(selectedCoeffLevel)} : ${applicable} coefficient(s) reconnu(s)${
            ambiguous > 0 ? `, ${ambiguous} cas A1/A2 à préciser` : ""
          }.`
        : `Aucune discipline reconnue par le référentiel CI pour le niveau ${formatCoeffLevel(selectedCoeffLevel)}.`;

    setMsgCoeffs(msg);
    pushToast(applicable > 0 ? "info" : "error", msg);
  }

  function applyGeneralSecondaryCiPreset() {
    if (!selectedCoeffLevel) {
      const msg =
        "Choisissez d'abord un niveau avant d'appliquer le référentiel CI.";
      setMsgCoeffs(msg);
      pushToast("error", msg);
      return;
    }

    if (subjectCoeffs.length === 0) {
      const msg =
        "Aucun coefficient à initialiser. Cliquez d'abord sur « Rafraîchir ».";
      setMsgCoeffs(msg);
      pushToast("error", msg);
      return;
    }

    const targetRows = subjectCoeffs.filter(
      (row) => row.level === selectedCoeffLevel,
    );

    if (targetRows.length === 0) {
      const msg = `Aucune discipline à initialiser pour le niveau ${formatCoeffLevel(selectedCoeffLevel)}. Cliquez sur « Rafraîchir » si vous venez d'ajouter des matières.`;
      setMsgCoeffs(msg);
      pushToast("error", msg);
      return;
    }

    const result = applyGeneralSecondaryCoefficientPreset(
      targetRows,
      subjectComponents,
    );

    if (result.appliedCoeffs === 0) {
      const msg = `Aucune correspondance automatique trouvée pour le niveau ${selectedCoeffLevel}. Vérifiez les noms des disciplines.`;
      setCiPresetPreview(result.preview);
      setCiPresetAppliedOnce(false);
      setMsgCoeffs(msg);
      pushToast("error", msg);
      return;
    }

    const updatedByKey = new Map(
      result.subjectCoeffs.map((row) => [
        `${row.level}::${row.subject_id}`,
        row,
      ]),
    );

    setSubjectCoeffs((prev) =>
      prev.map((row) =>
        row.level === selectedCoeffLevel
          ? updatedByKey.get(`${row.level}::${row.subject_id}`) || row
          : row,
      ),
    );
    setSubjectComponents(result.subjectComponents);
    setCiPresetPreview(result.preview);
    setCiPresetAppliedOnce(true);

    const msg =
      `Référentiel CI appliqué localement pour ${formatCoeffLevel(selectedCoeffLevel)} : ${result.appliedCoeffs} coefficient(s)` +
      `${
        result.appliedComponents > 0
          ? `, ${result.appliedComponents} sous-matière(s) de Français`
          : ""
      }` +
      `${
        result.optionalCount > 0
          ? `, ${result.optionalCount} LV2 facultative(s)`
          : ""
      }` +
      `${
        result.ambiguousCount > 0
          ? `. ${result.ambiguousCount} cas A1/A2 restent à préciser.`
          : "."
      }` +
      " Cliquez ensuite sur les boutons d’enregistrement.";

    setMsgCoeffs(msg);
    setMsgComponents(
      result.appliedComponents > 0
        ? "Sous-matières de Français générées pour le niveau sélectionné. Les anciennes lignes sans niveau sont ignorées dans l'état actuel de l'écran."
        : msgComponents,
    );
    pushToast("success", msg);
  }

  async function loadEducationTypesForSettings() {
    try {
      const response = await fetch(
        "/api/admin/institution/education-organization",
        { cache: "no-store" },
      );
      const payload = await response.json().catch(() => ({}));
      const types = Array.isArray(payload?.organization?.educationTypes)
        ? payload.organization.educationTypes.filter((value: unknown) =>
            EDUCATION_TYPE_OPTIONS.some((option) => option.id === value),
          )
        : [];
      const nextTypes = types.length > 0 ? types : ["general_secondary"];
      setSettingsEducationTypes(nextTypes as EducationType[]);
      setSchoolSettingsScope((current) =>
        current === "common" || nextTypes.includes(current) ? current : "common",
      );
      setGradingPeriodsScope((current) =>
        current === "common" || nextTypes.includes(current) ? current : "common",
      );
      setCoeffSettingsScope((current) =>
        current !== "common" && nextTypes.includes(current)
          ? current
          : nextTypes[0] || "general_secondary",
      );
    } catch {
      setSettingsEducationTypes(["general_secondary"]);
    }
  }

  function educationTypeLabel(type: EducationType) {
    return (
      EDUCATION_TYPE_OPTIONS.find((option) => option.id === type)?.label || type
    );
  }

  /* ====== chargement initial ====== */
  useEffect(() => {
    void loadEducationTypesForSettings();
    loadInstitutionConfig();
    loadAcademicYears(); // charge aussi les périodes
    loadSubjectCoeffs();
    loadSubjectComponents();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const disableComponentsSaveAll =
    savingComponents || loadingComponents || subjectComponents.length === 0;
  const disableCoeffsSaveAll =
    savingCoeffs || loadingCoeffs || subjectCoeffs.length === 0;

  const currentDayRows: Period[] = byDay[curDay] || [];
  const allDayRows = Object.values(byDay) as Period[][];
  const configuredDaysCount = allDayRows.filter(
    (rows) => rows.length > 0,
  ).length;
  const totalConfiguredPeriods = allDayRows.reduce(
    (sum, rows) => sum + rows.length,
    0,
  );
  const activeEvalPeriods = evalPeriods.filter((row) => row.is_active).length;
  // Coefficients des périodes : affichage uniquement pour le secondaire
  // dans les écoles multicycles. Les valeurs existantes restent préservées.
  const showEvalPeriodCoeff = !hasSpecializedSettings || schoolNavigation?.selection.cycle === "secondary";
  const currentAcademicYearRow = academicYears.find(
    (row) => row.code === selectedAcademicYear,
  );
  const currentAcademicYearText =
    currentAcademicYearRow?.code || selectedAcademicYear || "Automatique";
  const currentLevelRows = coeffRowsForSelectedLevel.length;

  return (
    <>
      <ToastHost toasts={toasts} onClose={closeToast} />

      <main className="mx-auto max-w-7xl space-y-6 p-4 md:p-6">
        <header className="overflow-hidden rounded-[32px] border border-slate-200 bg-gradient-to-br from-slate-950 via-slate-900 to-sky-950 px-5 py-6 text-white shadow-xl md:px-7 md:py-7">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-3xl">
              <div className="inline-flex items-center rounded-full bg-white/10 px-3 py-1 text-[11px] font-black uppercase tracking-[0.2em] text-sky-100 ring-1 ring-white/15">
                Centre de configuration
              </div>
              <h1 className="mt-4 text-3xl font-black tracking-tight text-white md:text-4xl">
                Paramètres de l&apos;établissement
              </h1>
              <p className="mt-3 text-sm leading-6 text-slate-200 md:text-[15px]">
                Un espace plus lisible pour gérer la sécurité, les utilisateurs,
                les horaires, les années scolaires, les périodes
                d&apos;évaluation et les coefficients de disciplines, sans
                changer la logique existante.
              </p>
              <div className="mt-4 flex flex-wrap gap-2 text-xs font-semibold text-slate-200">
                <span className="rounded-full bg-white/10 px-3 py-1 ring-1 ring-white/15">
                  {users.length} utilisateur(s) chargé(s)
                </span>
                <span className="rounded-full bg-white/10 px-3 py-1 ring-1 ring-white/15">
                  {configuredDaysCount} jour(s) configuré(s)
                </span>
                <span className="rounded-full bg-white/10 px-3 py-1 ring-1 ring-white/15">
                  Année active : {currentAcademicYearText}
                </span>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-3xl border border-white/10 bg-white/10 p-4 backdrop-blur">
                <div className="text-xs font-black uppercase tracking-[0.16em] text-sky-100">
                  Horaires enregistrés
                </div>
                <div className="mt-2 text-3xl font-black text-white">
                  {totalConfiguredPeriods}
                </div>
                <div className="mt-1 text-sm text-slate-200">
                  Créneau(x) sur {configuredDaysCount} jour(s)
                </div>
              </div>
              <div className="rounded-3xl border border-white/10 bg-white/10 p-4 backdrop-blur">
                <div className="text-xs font-black uppercase tracking-[0.16em] text-sky-100">
                  Périodes de bulletin
                </div>
                <div className="mt-2 text-3xl font-black text-white">
                  {activeEvalPeriods}
                </div>
                <div className="mt-1 text-sm text-slate-200">
                  Période(s) active(s)
                </div>
              </div>
            </div>
          </div>
        </header>

        <section className="rounded-[28px] border border-slate-200 bg-white p-4 shadow-sm md:p-5">
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-2 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <div className="text-[11px] font-black uppercase tracking-[0.2em] text-slate-500">
                  Groupe paramètres
                </div>
                <p className="mt-1 text-sm text-slate-600">
                  Chaque grande zone de configuration est désormais rangée dans
                  un onglet, pour éviter la longue page unique.
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                Onglet actif :
                <span className="ml-2 font-semibold text-slate-900">
                  {SETTINGS_TABS.find((tab) => tab.key === activeTab && (tab.key !== "bulletin-models" || hasSpecializedSettings))?.label ||
                    "Accès & sécurité"}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-5">
              {SETTINGS_TABS.filter(tab => tab.key !== "bulletin-models" || hasSpecializedSettings).map((tab) => {
                const active = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => {
                      setActiveTab(tab.key);
                      router.replace(schoolNavigation?.href(`/admin/parametres?tab=${tab.key}`) ?? `/admin/parametres?tab=${tab.key}`, {
                        scroll: false,
                      });
                    }}
                    className={[
                      "rounded-2xl border px-4 py-3 text-left transition",
                      active
                        ? "border-sky-300 bg-sky-50 shadow-sm"
                        : "border-slate-200 bg-white hover:bg-slate-50",
                    ].join(" ")}
                  >
                    <div className="text-sm font-bold text-slate-900">
                      {tab.label}
                    </div>
                    <div className="mt-1 text-xs leading-5 text-slate-600">
                      {tab.description}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <OverviewCard
            label="Sécurité"
            value={busyMine || busyCustom ? "En cours" : "Prêt"}
            hint="Gestion des mots de passe"
            tone="sky"
          />
          <OverviewCard
            label="Utilisateurs"
            value={users.length}
            hint={userListOpen ? "Liste ouverte" : "Liste repliée"}
            tone="violet"
          />
          <OverviewCard
            label="Horaires"
            value={currentDayRows.length}
            hint={`Créneau(x) pour le jour ${curDay}`}
            tone="emerald"
          />
          <OverviewCard
            label="Discipline(s)"
            value={currentLevelRows}
            hint={
              selectedCoeffLevel
                ? `Niveau ${formatCoeffLevel(selectedCoeffLevel)}`
                : "Aucun niveau sélectionné"
            }
            tone="amber"
          />
        </section>

        {activeTab === "security" && (
          <>
            {/* =======================
            1) Mon mot de passe
        ======================== */}
            <SectionCard
              id="password"
              eyebrow="Sécurité"
              title="Mon mot de passe"
              description="Modifiez votre mot de passe administrateur sans toucher aux autres réglages de la page."
            >
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <div>
                  <div className="mb-1 flex items-center justify-between text-xs text-slate-500">
                    <span>Nouveau mot de passe</span>
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 text-[11px] text-sky-700 hover:underline"
                      onClick={() => setShow1((v) => !v)}
                    >
                      {show1 ? (
                        <EyeOffIcon className="h-4 w-4" />
                      ) : (
                        <EyeIcon className="h-4 w-4" />
                      )}{" "}
                      {show1 ? "Masquer" : "Afficher"}
                    </button>
                  </div>
                  <input
                    type={show1 ? "text" : "password"}
                    className="w-full rounded-lg border px-3 py-2 text-sm"
                    value={pwd1}
                    onChange={(e) => setPwd1(e.target.value)}
                    disabled={disableMine}
                    placeholder="••••••••"
                  />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-xs text-slate-500">
                    <span>Confirmer</span>
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 text-[11px] text-sky-700 hover:underline"
                      onClick={() => setShow2((v) => !v)}
                    >
                      {show2 ? (
                        <EyeOffIcon className="h-4 w-4" />
                      ) : (
                        <EyeIcon className="h-4 w-4" />
                      )}{" "}
                      {show2 ? "Masquer" : "Afficher"}
                    </button>
                  </div>
                  <input
                    type={show2 ? "text" : "password"}
                    className="w-full rounded-lg border px-3 py-2 text-sm"
                    value={pwd2}
                    onChange={(e) => setPwd2(e.target.value)}
                    disabled={disableMine}
                    placeholder="••••••••"
                  />
                </div>

                <div className="flex items-end">
                  <button
                    onClick={changeMyPassword}
                    disabled={disableMine}
                    className="rounded-xl bg-sky-700 px-4 py-2 text-sm font-medium text-white shadow hover:bg-sky-800 disabled:opacity-60"
                  >
                    {busyMine ? "Mise à jour…" : "Changer mon mot de passe"}
                  </button>
                </div>
              </div>

              {msgMine && (
                <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
                  {msgMine}
                </div>
              )}
            </SectionCard>

            {/* ==========================================
            2) Réinitialiser le mot de passe d'un user
        =========================================== */}
            <SectionCard
              id="users"
              eyebrow="Administration"
              title="Réinitialiser le mot de passe d’un utilisateur"
              description="Affichez la liste quand vous en avez besoin, puis lancez une réinitialisation temporaire ou un mot de passe personnalisé."
              actions={
                <button
                  onClick={() => setUserListOpen((v) => !v)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  {userListOpen ? "Masquer la liste" : "Afficher la liste"}
                </button>
              }
            >
              {userListOpen && (
                <>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex select-none items-center gap-2 rounded-lg border px-2 py-1 text-xs">
                      <input
                        type="checkbox"
                        checked={compactUsers}
                        onChange={(e) => setCompactUsers(e.target.checked)}
                      />
                      Mode compact (replier les lignes)
                    </label>

                    <button
                      onClick={loadUsers}
                      className="rounded-lg border px-3 py-1.5 text-sm hover:bg-slate-50"
                      disabled={loadingUsers}
                      title="Rafraîchir la liste"
                    >
                      {loadingUsers ? "Chargement…" : "Rafraîchir"}
                    </button>
                  </div>

                  {errUsers && (
                    <div className="mb-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                      {errUsers}
                    </div>
                  )}

                  {loadingUsers ? (
                    <div className="text-sm text-slate-500">
                      Chargement des utilisateurs…
                    </div>
                  ) : users.length === 0 ? (
                    <div className="text-sm text-slate-500">
                      Aucun utilisateur trouvé.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="min-w-full text-sm">
                        <thead>
                          <tr className="border-b bg-slate-50 text-slate-600">
                            <th className="px-3 py-2 text-left">Utilisateur</th>
                            {!compactUsers && (
                              <th className="px-3 py-2 text-left">Contact</th>
                            )}
                            <th className="px-3 py-2 text-left">Rôle</th>
                            <th className="px-3 py-2 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {users.map((u) => {
                            const isOpen = expandedUserIds.has(u.id);
                            return (
                              <FragmentRow
                                key={u.id}
                                user={u}
                                compact={compactUsers}
                                expanded={isOpen}
                                onToggle={() => toggleUserExpanded(u.id)}
                                onResetTemp={() => resetTemp(u)}
                                onOpenCustom={() => openCustom(u)}
                                roleColor={roleColor}
                              />
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}
            </SectionCard>
          </>
        )}

        {activeTab === "school" && (
          <>
            <EducationScopeSwitcher
              value={schoolSettingsScope}
              onChange={setSchoolSettingsScope}
              enabledEducationTypes={settingsEducationTypes}
            />
            {schoolSettingsScope === "common" ? (
              <>
                {/* =======================
                3) Horaires & séances + infos établissement
            ======================== */}
                <SectionCard
              id="schedule"
              eyebrow="Organisation"
              title="Horaires, séances et identité de l’établissement"
              description="Regroupez ici les informations administratives, les créneaux officiels et le générateur rapide de séances pour offrir une lecture plus simple aux utilisateurs."
              actions={
                <button
                  onClick={loadInstitutionConfig}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  title="Rafraîchir"
                >
                  Rafraîchir
                </button>
              }
            >
              <SubSection
                title="Paramètres généraux"
                description="Fuseau horaire, durée par défaut et informations administratives affichées dans certains documents."
              >
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  <div>
                    <div className="mb-1 text-xs text-slate-500">
                      Fuseau horaire
                    </div>
                    <select
                      className="w-full rounded-lg border px-3 py-2 text-sm"
                      value={cfg.tz}
                      onChange={(e) =>
                        setCfg((s) => ({ ...s, tz: e.target.value }))
                      }
                      disabled={loadingCfg || savingCfg}
                    >
                      <option value="Africa/Abidjan">
                        Africa/Abidjan (UTC+0)
                      </option>
                      <option value="Africa/Lagos">Africa/Lagos (UTC+1)</option>
                      <option value="Africa/Dakar">Africa/Dakar (UTC+0)</option>
                      <option value="UTC">UTC</option>
                    </select>
                  </div>
                  <div>
                    <div className="mb-1 text-xs text-slate-500">
                      Durée par séance (minutes)
                    </div>
                    <input
                      type="number"
                      min={1}
                      className="w-full rounded-lg border px-3 py-2 text-sm"
                      value={cfg.default_session_minutes}
                      onChange={(e) =>
                        setCfg((s) => ({
                          ...s,
                          default_session_minutes: Math.max(
                            1,
                            parseInt(e.target.value || "60", 10),
                          ),
                        }))
                      }
                      disabled={loadingCfg || savingCfg}
                    />
                    <div className="mt-1 text-[11px] text-slate-500">
                      Utilisée comme valeur par défaut lors de l’ouverture de
                      séance (UI), sans forcer vos créneaux ci-dessous.
                    </div>
                  </div>
                  <div className="flex items-end">
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={!!cfg.auto_lateness}
                        onChange={(e) =>
                          setCfg((s) => ({
                            ...s,
                            auto_lateness: e.target.checked,
                          }))
                        }
                        disabled={loadingCfg || savingCfg}
                      />
                      <span className="text-sm text-slate-700">
                        Calcul automatique des retards (par créneau)
                      </span>
                    </label>
                  </div>
                </div>

                {/* Infos d'établissement (optionnelles) */}
                <div className="mb-4 grid grid-cols-1 gap-3 md:grid-cols-3">
                  <div>
                    <div className="mb-1 text-xs text-slate-500">
                      Nom du pays pour l&apos;en-tête (optionnel)
                    </div>
                    <input
                      className="w-full rounded-lg border px-3 py-2 text-sm"
                      value={cfg.country_name}
                      onChange={(e) =>
                        setCfg((s) => ({
                          ...s,
                          country_name: e.target.value,
                        }))
                      }
                      disabled={loadingCfg || savingCfg}
                      placeholder="République de Côte d'Ivoire"
                    />
                  </div>
                  <div>
                    <div className="mb-1 text-xs text-slate-500">
                      Devise nationale (optionnel)
                    </div>
                    <input
                      className="w-full rounded-lg border px-3 py-2 text-sm"
                      value={cfg.country_motto}
                      onChange={(e) =>
                        setCfg((s) => ({
                          ...s,
                          country_motto: e.target.value,
                        }))
                      }
                      disabled={loadingCfg || savingCfg}
                      placeholder="Union - Discipline - Travail"
                    />
                  </div>
                  <div>
                    <div className="mb-1 text-xs text-slate-500">
                      Nom du ministère (optionnel)
                    </div>
                    <input
                      className="w-full rounded-lg border px-3 py-2 text-sm"
                      value={cfg.ministry_name}
                      onChange={(e) =>
                        setCfg((s) => ({
                          ...s,
                          ministry_name: e.target.value,
                        }))
                      }
                      disabled={loadingCfg || savingCfg}
                      placeholder="MINISTERE DE L'EDUCATION NATIONALE ET DE L'ALPHABETISATION"
                    />
                  </div>
                  <div>
                    <div className="mb-1 text-xs text-slate-500">
                      Code établissement / MEN (optionnel)
                    </div>
                    <input
                      className="w-full rounded-lg border px-3 py-2 text-sm"
                      value={cfg.institution_code}
                      onChange={(e) =>
                        setCfg((s) => ({
                          ...s,
                          institution_code: e.target.value,
                        }))
                      }
                      disabled={loadingCfg || savingCfg}
                      placeholder="Code MEN : 123456"
                    />
                  </div>

                  <div>
                    <div className="mb-1 text-xs text-slate-500">
                      Téléphone de l&apos;établissement (optionnel)
                    </div>
                    <input
                      type="tel"
                      className="w-full rounded-lg border px-3 py-2 text-sm"
                      value={cfg.institution_phone}
                      onChange={(e) =>
                        setCfg((s) => ({
                          ...s,
                          institution_phone: e.target.value,
                        }))
                      }
                      disabled={loadingCfg || savingCfg}
                      placeholder="+225 01 02 03 04"
                    />
                  </div>
                  <div>
                    <div className="mb-1 text-xs text-slate-500">
                      Email de l&apos;établissement (optionnel)
                    </div>
                    <input
                      type="email"
                      className="w-full rounded-lg border px-3 py-2 text-sm"
                      value={cfg.institution_email}
                      onChange={(e) =>
                        setCfg((s) => ({
                          ...s,
                          institution_email: e.target.value,
                        }))
                      }
                      disabled={loadingCfg || savingCfg}
                      placeholder="contact@ecole.ci"
                    />
                  </div>

                  {/* Logo importé par fichier */}
                  <div>
                    <div className="mb-1 text-xs text-slate-500">
                      Logo de l&apos;établissement (import d&apos;image)
                    </div>
                    <div className="flex flex-col gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex cursor-pointer items-center justify-center rounded-lg border bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50">
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={handleLogoFileChange}
                            disabled={loadingCfg || savingCfg}
                          />
                          Choisir un fichier…
                        </label>
                        {cfg.institution_logo_url && (
                          <button
                            type="button"
                            onClick={() =>
                              setCfg((s) => ({
                                ...s,
                                institution_logo_url: "",
                              }))
                            }
                            className="rounded-lg border border-rose-300 bg-rose-50 px-2 py-1 text-[11px] font-medium text-rose-800 hover:bg-rose-100"
                            disabled={loadingCfg || savingCfg}
                          >
                            Retirer le logo
                          </button>
                        )}
                      </div>

                      {cfg.institution_logo_url && (
                        <div className="flex items-center gap-2">
                          <div className="h-12 w-12 overflow-hidden rounded border bg-white">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={cfg.institution_logo_url}
                              alt="Logo de l'établissement"
                              className="h-full w-full object-contain"
                            />
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Logo actuellement utilisé pour les bulletins et
                            autres documents officiels.
                          </div>
                        </div>
                      )}

                      <div className="text-[11px] text-slate-500">
                        Formats conseillés : PNG ou JPG, taille ≤ 1&nbsp;Mo.
                      </div>
                    </div>
                  </div>

                  <div>
                    <div className="mb-1 text-xs text-slate-500">
                      Direction régionale (optionnel)
                    </div>
                    <input
                      className="w-full rounded-lg border px-3 py-2 text-sm"
                      value={cfg.institution_region}
                      onChange={(e) =>
                        setCfg((s) => ({
                          ...s,
                          institution_region: e.target.value,
                        }))
                      }
                      disabled={loadingCfg || savingCfg}
                      placeholder="DRENA Abidjan 1"
                    />
                  </div>
                  <div>
                    <div className="mb-1 text-xs text-slate-500">
                      Adresse postale (optionnel)
                    </div>
                    <input
                      className="w-full rounded-lg border px-3 py-2 text-sm"
                      value={cfg.institution_postal_address}
                      onChange={(e) =>
                        setCfg((s) => ({
                          ...s,
                          institution_postal_address: e.target.value,
                        }))
                      }
                      disabled={loadingCfg || savingCfg}
                      placeholder="BP 123 Abidjan"
                    />
                  </div>
                  <div>
                    <div className="mb-1 text-xs text-slate-500">
                      Statut de l&apos;établissement (optionnel)
                    </div>
                    <input
                      className="w-full rounded-lg border px-3 py-2 text-sm"
                      value={cfg.institution_status}
                      onChange={(e) =>
                        setCfg((s) => ({
                          ...s,
                          institution_status: e.target.value,
                        }))
                      }
                      disabled={loadingCfg || savingCfg}
                      placeholder="Public / Privé laïc / ..."
                    />
                  </div>
                  <div>
                    <div className="mb-1 text-xs text-slate-500">
                      Nom complet du 1er responsable (optionnel)
                    </div>
                    <input
                      className="w-full rounded-lg border px-3 py-2 text-sm"
                      value={cfg.institution_head_name}
                      onChange={(e) =>
                        setCfg((s) => ({
                          ...s,
                          institution_head_name: e.target.value,
                        }))
                      }
                      disabled={loadingCfg || savingCfg}
                      placeholder="Nom et prénom(s)"
                    />
                  </div>
                  <div>
                    <div className="mb-1 text-xs text-slate-500">
                      Fonction du 1er responsable (optionnel)
                    </div>
                    <input
                      className="w-full rounded-lg border px-3 py-2 text-sm"
                      value={cfg.institution_head_title}
                      onChange={(e) =>
                        setCfg((s) => ({
                          ...s,
                          institution_head_title: e.target.value,
                        }))
                      }
                      disabled={loadingCfg || savingCfg}
                      placeholder="Proviseur, Directeur, ..."
                    />
                  </div>
                </div>

                <div className="mb-3 flex items-center gap-2">
                  <button
                    onClick={saveConfig}
                    disabled={savingCfg || loadingCfg}
                    className="rounded-lg bg-sky-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-sky-800 disabled:opacity-60"
                  >
                    {savingCfg
                      ? "Enregistrement…"
                      : "Enregistrer les paramètres"}
                  </button>
                  {msgSched && (
                    <span className="text-sm text-slate-700">{msgSched}</span>
                  )}
                </div>

                {/* Générateur de créneaux */}
                <div className="mb-4 rounded-xl border bg-slate-50 p-3">
                  <div className="mb-2 text-sm font-medium text-slate-800">
                    Générateur de créneaux (auto)
                  </div>
                  <div className="grid grid-cols-1 gap-2 md:grid-cols-5">
                    <div>
                      <div className="mb-1 text-xs text-slate-500">
                        Début journée
                      </div>
                      <input
                        type="time"
                        value={genStart}
                        onChange={(e) => setGenStart(e.target.value)}
                        className="w-full rounded-lg border bg-white px-3 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <div className="mb-1 text-xs text-slate-500">
                        Fin journée
                      </div>
                      <input
                        type="time"
                        value={genEnd}
                        onChange={(e) => setGenEnd(e.target.value)}
                        className="w-full rounded-lg border bg-white px-3 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <div className="mb-1 text-xs text-slate-500">
                        Durée séance (min)
                      </div>
                      <input
                        type="number"
                        min={1}
                        value={genDuration}
                        onChange={(e) =>
                          setGenDuration(
                            Math.max(1, parseInt(e.target.value || "0", 10)),
                          )
                        }
                        className="w-full rounded-lg border bg-white px-3 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <div className="mb-1 text-xs text-slate-500">
                        Pause entre séances (min)
                      </div>
                      <input
                        type="number"
                        min={0}
                        value={genGap}
                        onChange={(e) =>
                          setGenGap(
                            Math.max(0, parseInt(e.target.value || "0", 10)),
                          )
                        }
                        className="w-full rounded-lg border bg-white px-3 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <div className="mb-1 text-xs text-slate-500">
                        Libellé de base
                      </div>
                      <input
                        value={genLabelBase}
                        onChange={(e) => setGenLabelBase(e.target.value)}
                        className="w-full rounded-lg border bg-white px-3 py-1.5 text-sm"
                        placeholder="Séance"
                      />
                    </div>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-2 text-xs">
                      <input
                        type="checkbox"
                        checked={genReplace}
                        onChange={(e) => setGenReplace(e.target.checked)}
                      />
                      Remplacer les créneaux existants (sinon, ajouter à la
                      suite)
                    </label>

                    <button
                      onClick={() => buildPreview(curDay)}
                      className="rounded-lg border bg-white px-3 py-1.5 text-sm hover:bg-slate-100"
                    >
                      Prévisualiser (jour courant)
                    </button>
                    <button
                      onClick={() => applyGeneratedToDays([curDay])}
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700"
                    >
                      Appliquer au jour courant
                    </button>
                    <button
                      onClick={() => applyGeneratedToDays([1, 2, 3, 4, 5])}
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700"
                    >
                      Appliquer Lun→Ven
                    </button>
                  </div>

                  {genPreview.length > 0 && (
                    <div className="mt-3 overflow-x-auto rounded-lg border bg-white">
                      <table className="min-w-full text-sm">
                        <thead className="bg-slate-50">
                          <tr className="text-left text-slate-600">
                            <th className="w-12 px-3 py-2">#</th>
                            <th className="w-36 px-3 py-2">Début</th>
                            <th className="w-36 px-3 py-2">Fin</th>
                            <th className="px-3 py-2">
                              Libellé (prévisualisation)
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y">
                          {genPreview.map((p, i) => (
                            <tr key={p.id ?? i}>
                              <td className="px-3 py-2">{i + 1}</td>
                              <td className="px-3 py-2">{p.start_time}</td>
                              <td className="px-3 py-2">{p.end_time}</td>
                              <td className="px-3 py-2">{p.label}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </SubSection>

              <AttendancePresenceSettings />

              <SubSection
                title="Créneaux par jour"
                description="Sélectionnez un jour, modifiez chaque horaire si nécessaire, puis enregistrez l’ensemble."
              >
                <div className="mb-3 flex flex-wrap gap-2">
                  {[
                    { d: 1, n: "Lun" },
                    { d: 2, n: "Mar" },
                    { d: 3, n: "Mer" },
                    { d: 4, n: "Jeu" },
                    { d: 5, n: "Ven" },
                    { d: 6, n: "Sam" },
                  ].map((w) => (
                    <button
                      key={w.d}
                      onClick={() => setCurDay(w.d)}
                      className={`rounded-lg border px-3 py-1.5 text-sm ${
                        curDay === w.d
                          ? "bg-slate-900 text-white"
                          : "hover:bg-slate-50"
                      }`}
                    >
                      {w.n}
                    </button>
                  ))}
                </div>

                {/* Tableau créneaux pour le jour courant */}
                <div className="overflow-x-auto rounded-xl border">
                  <table className="min-w-full text-sm">
                    <thead className="bg-slate-50">
                      <tr className="text-left text-slate-600">
                        <th className="w-12 px-3 py-2">#</th>
                        <th className="w-36 px-3 py-2">Début</th>
                        <th className="w-36 px-3 py-2">Fin</th>
                        <th className="px-3 py-2">Libellé</th>
                        <th className="w-24 px-3 py-2 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {loadingCfg ? (
                        <tr>
                          <td className="px-3 py-3 text-slate-500" colSpan={5}>
                            Chargement…
                          </td>
                        </tr>
                      ) : (byDay[curDay] || []).length === 0 ? (
                        <tr>
                          <td className="px-3 py-3 text-slate-500" colSpan={5}>
                            Aucun créneau pour ce jour.
                          </td>
                        </tr>
                      ) : (
                        (byDay[curDay] || []).map((row, i) => (
                          <tr key={row.id ?? i}>
                            <td className="px-3 py-2">{i + 1}</td>
                            <td className="px-3 py-2">
                              <input
                                type="time"
                                value={row.start_time}
                                onChange={(e) =>
                                  setCell(curDay, i, {
                                    start_time: e.target.value,
                                  })
                                }
                                className="w-36 rounded-lg border px-3 py-1.5 text-sm"
                              />
                            </td>
                            <td className="px-3 py-2">
                              <input
                                type="time"
                                value={row.end_time}
                                onChange={(e) =>
                                  setCell(curDay, i, {
                                    end_time: e.target.value,
                                  })
                                }
                                className="w-36 rounded-lg border px-3 py-1.5 text-sm"
                              />
                            </td>
                            <td className="px-3 py-2">
                              <input
                                value={row.label}
                                onChange={(e) =>
                                  setCell(curDay, i, {
                                    label: e.target.value,
                                  })
                                }
                                className="w-full rounded-lg border px-3 py-1.5 text-sm"
                                placeholder="1ère heure / Pause / …"
                              />
                            </td>
                            <td className="px-3 py-2 text-right">
                              <button
                                onClick={() => removeRow(curDay, i)}
                                className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-800 hover:bg-rose-100"
                              >
                                Supprimer
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="mt-3 flex items-center justify-between">
                  <button
                    onClick={() => addRow(curDay)}
                    className="rounded-lg border px-3 py-1.5 text-sm hover:bg-slate-50"
                  >
                    + Ajouter un créneau
                  </button>

                  <button
                    onClick={savePeriods}
                    disabled={savingPeriods || loadingCfg}
                    className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white shadow hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {savingPeriods
                      ? "Enregistrement…"
                      : "Enregistrer les créneaux"}
                  </button>
                </div>

                <div className="mt-4 text-[12px] text-slate-500">
                  Astuce : si vous laissez des jours vides, ils ne seront pas
                  pris en compte. Le calcul de retard se base sur le créneau du
                  jour le plus proche de l’heure de début de séance.
                </div>
              </SubSection>
                </SectionCard>
              </>
            ) : (
              <EducationSchoolProfileEditor
                educationType={schoolSettingsScope}
                educationLabel={educationTypeLabel(schoolSettingsScope)}
              />
            )}
          </>
        )}

        {activeTab === "academic-years" && (
          <>
            {/* =======================
            4) Années scolaires
        ======================== */}
            <SectionCard
              id="academic-years"
              eyebrow="Archivage"
              title="Années scolaires"
              description="Définissez l’année courante, préparez les archives et choisissez l’année utilisée pour les périodes et les bulletins."
              actions={
                <button
                  onClick={loadAcademicYears}
                  disabled={loadingAcademicYears}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  {loadingAcademicYears ? "Chargement…" : "Rafraîchir"}
                </button>
              }
            >
              {msgAcademicYears && (
                <div className="mb-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                  {msgAcademicYears}
                </div>
              )}

              <div className="mb-3 grid grid-cols-1 gap-3 md:grid-cols-3">
                <div>
                  <div className="mb-1 text-xs text-slate-500">
                    Année scolaire utilisée pour les périodes & bulletins
                  </div>
                  <select
                    className="w-full rounded-lg border px-3 py-2 text-sm"
                    value={selectedAcademicYear}
                    onChange={async (e) => {
                      const year = e.target.value;
                      setSelectedAcademicYear(year);
                      await loadEvalPeriods(year);
                    }}
                  >
                    <option value="">
                      — Année déduite automatiquement (serveur) —
                    </option>
                    {academicYears.map((y) => (
                      <option key={y.code || y.id} value={y.code}>
                        {y.code || "(sans code)"}
                        {y.is_current ? " — année courante" : ""}
                      </option>
                    ))}
                  </select>
                  <div className="mt-1 text-[11px] text-slate-500">
                    Utilisée lors de l&apos;enregistrement des périodes
                    d&apos;évaluation.
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border">
                <table className="min-w-full text-sm">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th className="w-10 px-3 py-2 text-left">#</th>
                      <th className="px-3 py-2 text-left">Code</th>
                      <th className="px-3 py-2 text-left">Libellé</th>
                      <th className="w-32 px-3 py-2 text-left">Début</th>
                      <th className="w-32 px-3 py-2 text-left">Fin</th>
                      <th className="w-40 px-3 py-2 text-center">
                        Année courante
                      </th>
                      <th className="w-32 px-3 py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {loadingAcademicYears ? (
                      <tr>
                        <td className="px-3 py-3 text-slate-500" colSpan={7}>
                          Chargement des années scolaires…
                        </td>
                      </tr>
                    ) : academicYears.length === 0 ? (
                      <tr>
                        <td className="px-3 py-3 text-slate-500" colSpan={7}>
                          Aucune année scolaire définie. Ajoutez au moins une
                          ligne pour commencer.
                        </td>
                      </tr>
                    ) : (
                      academicYears.map((y, index) => (
                        <tr key={y.id}>
                          <td className="px-3 py-2">{index + 1}</td>
                          <td className="px-3 py-2">
                            <input
                              value={y.code}
                              onChange={(e) =>
                                updateAcademicYear(y.id, {
                                  code: e.target.value,
                                })
                              }
                              className="w-32 rounded-lg border px-2 py-1 text-sm"
                              placeholder="2024-2025"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <input
                              value={y.label}
                              onChange={(e) =>
                                updateAcademicYear(y.id, {
                                  label: e.target.value,
                                })
                              }
                              className="w-full rounded-lg border px-2 py-1 text-sm"
                              placeholder="Année scolaire 2024-2025"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="date"
                              value={y.start_date}
                              onChange={(e) =>
                                updateAcademicYear(y.id, {
                                  start_date: e.target.value,
                                })
                              }
                              className="w-32 rounded-lg border px-2 py-1 text-sm"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="date"
                              value={y.end_date}
                              onChange={(e) =>
                                updateAcademicYear(y.id, {
                                  end_date: e.target.value,
                                })
                              }
                              className="w-32 rounded-lg border px-2 py-1 text-sm"
                            />
                          </td>
                          <td className="px-3 py-2 text-center">
                            <input
                              type="radio"
                              name="current_academic_year"
                              checked={y.is_current}
                              onChange={() => {
                                setAcademicYears((prev) =>
                                  prev.map((row) => ({
                                    ...row,
                                    is_current: row.id === y.id,
                                  })),
                                );
                                setSelectedAcademicYear(
                                  y.code || selectedAcademicYear,
                                );
                              }}
                            />
                          </td>
                          <td className="px-3 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => removeAcademicYear(y.id)}
                              className="rounded-lg border border-rose-300 bg-rose-50 px-2 py-1 text-xs font-medium text-rose-800 hover:bg-rose-100"
                              title="Supprimer"
                            >
                              Suppr.
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="mt-3 flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={addAcademicYear}
                    className="rounded-lg border px-3 py-1.5 text-sm hover:bg-slate-50"
                  >
                    + Ajouter une année scolaire
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={saveAcademicYears}
                    disabled={savingAcademicYears}
                    className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white shadow hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {savingAcademicYears
                      ? "Enregistrement…"
                      : "Enregistrer les années scolaires"}
                  </button>
                </div>
              </div>
            </SectionCard>
          </>
        )}

        {activeTab === "grading-periods" && (
          <>
            <GradeEntryControls key={selectedAcademicYear} academicYear={selectedAcademicYear} />
            {hasSpecializedSettings ? (
              <div className="space-y-6">
                {evaluationSettingsScope.showPrimaryEvents && <PrimaryEvaluationEventsEditor key={selectedAcademicYear} academicYear={selectedAcademicYear} />}
                {evaluationSettingsScope.showGradingPeriods && (
                  <SchoolGradingPeriodsEditor
                    key={selectedSchoolCycle}
                    academicYear={selectedAcademicYear}
                    hidePrimary={hasPrimaryPrograms}
                    cycleScope={selectedSchoolCycle}
                  />
                )}
              </div>
            ) : (
              <>
            {!hasSpecializedSettings && (
              <EducationScopeSwitcher
                value={gradingPeriodsScope}
                onChange={setGradingPeriodsScope}
                enabledEducationTypes={settingsEducationTypes}
              />
            )}
            {(hasSpecializedSettings || gradingPeriodsScope === "common") ? (
              <>
                {/* =======================
                5) Périodes d'évaluation (bulletins)
            ======================== */}
                <SectionCard
              id="grading-periods"
              eyebrow="Bulletins"
              title="Périodes d'évaluation"
              description="Définissez librement les périodes de l'année scolaire : nom, dates et ordre, sans modèle ni nombre imposé."
              actions={
                <button
                  onClick={() => loadEvalPeriods()}
                  disabled={loadingEvalPeriods}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  {loadingEvalPeriods ? "Chargement…" : "Rafraîchir"}
                </button>
              }
            >
              {hasSpecializedSettings && (
                <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                  Cet écran affiche les périodes réellement utilisées actuellement par la saisie des notes.
                  Elles sont encore communes aux cycles et aux enseignements : le filtre du menu latéral
                  ne les sépare pas. La distinction par cycle et par enseignement ne sera proposée
                  que lorsqu'elle fonctionnera aussi dans les évaluations et les bulletins.
                </p>
              )}
              {msgEvalPeriods && (
                <div className="mb-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                  {msgEvalPeriods}
                </div>
              )}

              <div className="overflow-x-auto rounded-xl border">
                <table className="min-w-full text-sm">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th className="w-10 px-3 py-2 text-left">#</th>
                      <th className="px-3 py-2 text-left">Code</th>
                      <th className="px-3 py-2 text-left">Libellé complet</th>
                      <th className="px-3 py-2 text-left">Libellé bulletin</th>
                      {showEvalPeriodCoeff && (
                        <th className="w-24 px-3 py-2 text-right">
                          Coeff. période
                        </th>
                      )}
                      <th className="w-32 px-3 py-2 text-left">Début</th>
                      <th className="w-32 px-3 py-2 text-left">Fin</th>
                      <th className="w-24 px-3 py-2 text-center">Actif</th>
                      <th className="w-32 px-3 py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {loadingEvalPeriods ? (
                      <tr>
                        <td className="px-3 py-3 text-slate-500" colSpan={showEvalPeriodCoeff ? 9 : 8}>
                          Chargement des périodes…
                        </td>
                      </tr>
                    ) : evalPeriods.length === 0 ? (
                      <tr>
                        <td className="px-3 py-3 text-slate-500" colSpan={showEvalPeriodCoeff ? 9 : 8}>
                          Aucune période définie. Cliquez sur « Ajouter une
                          période » pour commencer.
                        </td>
                      </tr>
                    ) : (
                      evalPeriods.map((p, index) => (
                        <tr key={p.id}>
                          <td className="px-3 py-2">{index + 1}</td>
                          <td className="px-3 py-2">
                            <input
                              value={p.code}
                              onChange={(e) =>
                                updateEvalPeriod(p.id, {
                                  code: e.target.value,
                                })
                              }
                              className="w-24 rounded-lg border px-2 py-1 text-sm"
                              placeholder="T1 / S1 / JN"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <input
                              value={p.label}
                              onChange={(e) =>
                                updateEvalPeriod(p.id, {
                                  label: e.target.value,
                                })
                              }
                              className="w-full rounded-lg border px-2 py-1 text-sm"
                              placeholder="1er trimestre 2024-2025"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <input
                              value={p.short_label}
                              onChange={(e) =>
                                updateEvalPeriod(p.id, {
                                  short_label: e.target.value,
                                })
                              }
                              className="w-full rounded-lg border px-2 py-1 text-sm"
                              placeholder="Trim. 1 / Juin"
                            />
                          </td>
                          {showEvalPeriodCoeff && (
                            <td className="px-3 py-2 text-right">
                              <input
                                type="number"
                                min={0}
                                step="0.5"
                                className="w-20 rounded-lg border px-2 py-1 text-right text-sm"
                                value={p.weight}
                                onChange={(e) => {
                                  const raw = e.target.value.replace(",", ".");
                                  const num = parseFloat(raw);
                                  updateEvalPeriod(p.id, {
                                    weight: isNaN(num) ? 1 : Math.max(0, num),
                                  });
                                }}
                              />
                            </td>
                          )}
                          <td className="px-3 py-2">
                            <input
                              type="date"
                              value={p.start_date}
                              onChange={(e) =>
                                updateEvalPeriod(p.id, {
                                  start_date: e.target.value,
                                })
                              }
                              className="w-32 rounded-lg border px-2 py-1 text-sm"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="date"
                              value={p.end_date}
                              onChange={(e) =>
                                updateEvalPeriod(p.id, {
                                  end_date: e.target.value,
                                })
                              }
                              className="w-32 rounded-lg border px-2 py-1 text-sm"
                            />
                          </td>
                          <td className="px-3 py-2 text-center">
                            <input
                              type="checkbox"
                              checked={p.is_active}
                              onChange={(e) =>
                                updateEvalPeriod(p.id, {
                                  is_active: e.target.checked,
                                })
                              }
                            />
                          </td>
                          <td className="px-3 py-2 text-right">
                            <div className="flex justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => moveEvalPeriod(p.id, "up")}
                                disabled={index === 0}
                                className="rounded-lg border px-2 py-1 text-xs hover:bg-slate-50 disabled:opacity-40"
                                title="Monter"
                              >
                                ↑
                              </button>
                              <button
                                type="button"
                                onClick={() => moveEvalPeriod(p.id, "down")}
                                disabled={index === evalPeriods.length - 1}
                                className="rounded-lg border px-2 py-1 text-xs hover:bg-slate-50 disabled:opacity-40"
                                title="Descendre"
                              >
                                ↓
                              </button>
                              <button
                                type="button"
                                onClick={() => removeEvalPeriod(p.id)}
                                className="rounded-lg border border-rose-300 bg-rose-50 px-2 py-1 text-xs font-medium text-rose-800 hover:bg-rose-100"
                                title="Supprimer"
                              >
                                Suppr.
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="mt-3 flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={addEvalPeriod}
                    className="rounded-lg border px-3 py-1.5 text-sm hover:bg-slate-50"
                  >
                    + Ajouter une période
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={saveEvalPeriods}
                    disabled={savingEvalPeriods || loadingEvalPeriods}
                    className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white shadow hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {savingEvalPeriods
                      ? "Enregistrement…"
                      : "Enregistrer les périodes"}
                  </button>
                </div>
              </div>

                </SectionCard>
              </>
            ) : (
              <EducationGradingPeriodsProfileEditor
                educationType={gradingPeriodsScope}
                educationLabel={educationTypeLabel(gradingPeriodsScope)}
              />
            )}
              </>
            )}
          </>
        )}

        {activeTab === "rapport-f" && (
          <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm md:p-5">
            <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
              <div>
                <div className="text-xs font-black uppercase tracking-[0.16em] text-sky-700">
                  Données Rapport F
                </div>
                <h2 className="mt-1 text-lg font-black text-slate-900">
                  Informations complémentaires de l’établissement
                </h2>
                <div className="mt-2 flex flex-wrap gap-2 text-xs font-semibold">
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-700">
                    Année : {rapportFYear}
                  </span>
                  <span className="rounded-full bg-sky-50 px-3 py-1 text-sky-700 ring-1 ring-sky-100">
                    {rapportFCompletedFields}/{rapportFTotalFields} champ(s) renseigné(s)
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => loadRapportFSettings(rapportFYear)}
                  disabled={loadingRapportF || savingRapportF}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-700 shadow-sm hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60"
                >
                  {loadingRapportF ? "Chargement…" : "Recharger"}
                </button>
                <button
                  type="button"
                  onClick={saveRapportFSettings}
                  disabled={loadingRapportF || savingRapportF}
                  className="rounded-xl bg-sky-700 px-4 py-2 text-sm font-black text-white shadow-sm hover:bg-sky-800 disabled:cursor-wait disabled:bg-slate-300"
                >
                  {savingRapportF ? "Enregistrement…" : "Enregistrer"}
                </button>
              </div>
            </div>

            {msgRapportF && (
              <div className="mb-4 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-700">
                {msgRapportF}
              </div>
            )}

            <div className="grid gap-4">
              <div className="rounded-2xl border border-slate-200 p-4">
                <div className="mb-3 text-sm font-black text-slate-900">
                  Identification administrative
                </div>
                <div className="grid gap-3 md:grid-cols-3">
                  {renderRapportInput("drenaet", "DRENAET", "DRENAET ABOISSO")}
                  {renderRapportInput("ddenaet", "DDENAET", "DDENAET ABOISSO")}
                  {renderRapportInput("locality", "Localité", "Aboisso")}
                  {renderRapportInput("report_author_name", "Rédacteur du rapport", "Nom et prénoms")}
                  {renderRapportInput("report_author_phone", "Contact rédacteur", "+225 ...", "tel")}
                  {renderRapportInput("report_author_role", "Fonction du rédacteur", "Éducateur / Responsable pédagogique")}
                  {renderRapportInput("report_author_email", "Email du rédacteur", "email@exemple.com")}
                </div>
                <div className="mt-3">
                  {renderRapportTextarea(
                    "administrative_observation",
                    "Observation administrative",
                    "Informations administratives à reprendre dans le Rapport F si nécessaire",
                  )}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 p-4">
                <div className="mb-3 text-sm font-black text-slate-900">
                  Réunion de rentrée
                </div>
                <div className="grid gap-3 md:grid-cols-4">
                  {renderRapportInput("opening_meeting_date", "Date", "", "date")}
                  {renderRapportInput("opening_meeting_organizer", "Organisateur", "Chef d’établissement")}
                  {renderRapportInput("opening_meeting_location", "Lieu", "Salle des professeurs")}
                  {renderRapportInput("opening_meeting_participants_count", "Participants", "Ex. 35")}
                  {renderRapportInput("opening_meeting_observation", "Observation", "Réunion tenue")}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 p-4">
                <div className="mb-3 text-sm font-black text-slate-900">
                  Documents pédagogiques
                </div>
                <div className="grid gap-3 md:grid-cols-4">
                  {renderRapportSelect("textbook_exists", "Cahiers de texte")}
                  {renderRapportSelect("gradebook_exists", "Cahiers de notes")}
                  {renderRapportSelect("attendance_register_exists", "Cahiers d’appel")}
                  {renderRapportInput("pedagogical_documents_observation", "Observation", "Bien")}
                </div>
                <div className="mt-3">
                  {renderRapportTextarea(
                    "pedagogical_documents_comment",
                    "Appréciation générale",
                    "Tenue des documents, progression, rythme des évaluations...",
                  )}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 p-4">
                <div className="mb-3 text-sm font-black text-slate-900">
                  Vie pédagogique
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  {renderRapportTextarea("up_comment", "Unités pédagogiques", "Synthèse des activités des UP")}
                  {renderRapportTextarea("teaching_council_comment", "Conseils d’enseignement", "Synthèse des activités des CE")}
                  {renderRapportTextarea("class_visit_comment", "Visites de classes", "Observations sur les visites")}
                  {renderRapportTextarea("discipline_comment", "Discipline / vie scolaire", "Observations utiles")}
                  {renderRapportTextarea("internal_council_comment", "Conseil intérieur", "Activités ou décisions importantes")}
                  {renderRapportTextarea("extracurricular_comment", "Activités parascolaires", "Clubs, activités, observations")}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 p-4">
                <div className="mb-3 text-sm font-black text-slate-900">
                  Pilotage pédagogique détaillé
                </div>
                <div className="grid gap-3 md:grid-cols-4">
                  {renderRapportInput("up_count", "Nombre d’UP", "Ex. 8")}
                  {renderRapportInput("up_functional_count", "UP fonctionnelles", "Ex. 7")}
                  {renderRapportInput("teaching_council_count", "Conseils tenus", "Ex. 4")}
                  {renderRapportInput("class_visit_planned_count", "Visites prévues", "Ex. 12")}
                  {renderRapportInput("class_visit_done_count", "Visites réalisées", "Ex. 9")}
                </div>
                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  {renderRapportTextarea("up_difficulties", "Difficultés des UP", "Difficultés rencontrées et solutions envisagées")}
                  {renderRapportTextarea("class_visit_difficulties", "Difficultés pédagogiques constatées", "Constats faits pendant les visites")}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 p-4">
                <div className="mb-3 text-sm font-black text-slate-900">
                  Discipline et activités
                </div>
                <div className="grid gap-3 md:grid-cols-4">
                  {renderRapportInput("major_discipline_cases", "Cas majeurs signalés", "Ex. 2")}
                  {renderRapportInput("disciplinary_measures", "Mesures prises", "Avertissements, convocations...")}
                  {renderRapportSelect("internal_council_held", "Conseil intérieur tenu")}
                  {renderRapportInput("school_clubs", "Clubs scolaires", "Ex. Anglais, environnement")}
                  {renderRapportInput("sports_activities", "Activités sportives", "Ex. OISSU")}
                  {renderRapportInput("cultural_activities", "Activités culturelles", "Ex. Théâtre, génie en herbe")}
                </div>
                <div className="mt-3">
                  {renderRapportTextarea("extracurricular_activities_done", "Activités réalisées", "Activités parascolaires effectivement réalisées")}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 p-4">
                <div className="mb-3 text-sm font-black text-slate-900">
                  Observations par trimestre
                </div>
                <div className="grid gap-3 lg:grid-cols-3">
                  <div className="rounded-2xl border border-slate-100 bg-slate-50 p-3">
                    <div className="mb-2 text-xs font-black uppercase tracking-[0.14em] text-slate-500">1er trimestre</div>
                    <div className="grid gap-2">
                      {renderRapportTextarea("term1_up_comment", "UP", "Observation UP du 1er trimestre")}
                      {renderRapportTextarea("term1_teaching_council_comment", "Conseils d’enseignement", "Observation CE du 1er trimestre")}
                      {renderRapportTextarea("term1_class_visit_comment", "Visites de classes", "Observation visites du 1er trimestre")}
                      {renderRapportTextarea("term1_discipline_comment", "Discipline", "Observation discipline du 1er trimestre")}
                      {renderRapportTextarea("term1_internal_council_comment", "Conseil intérieur", "Observation conseil intérieur du 1er trimestre")}
                      {renderRapportTextarea("term1_extracurricular_comment", "Activités", "Observation activités du 1er trimestre")}
                      {renderRapportTextarea("term1_general_observation", "Observation générale", "Synthèse du 1er trimestre")}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-slate-100 bg-slate-50 p-3">
                    <div className="mb-2 text-xs font-black uppercase tracking-[0.14em] text-slate-500">2e trimestre</div>
                    <div className="grid gap-2">
                      {renderRapportTextarea("term2_up_comment", "UP", "Observation UP du 2e trimestre")}
                      {renderRapportTextarea("term2_teaching_council_comment", "Conseils d’enseignement", "Observation CE du 2e trimestre")}
                      {renderRapportTextarea("term2_class_visit_comment", "Visites de classes", "Observation visites du 2e trimestre")}
                      {renderRapportTextarea("term2_discipline_comment", "Discipline", "Observation discipline du 2e trimestre")}
                      {renderRapportTextarea("term2_internal_council_comment", "Conseil intérieur", "Observation conseil intérieur du 2e trimestre")}
                      {renderRapportTextarea("term2_extracurricular_comment", "Activités", "Observation activités du 2e trimestre")}
                      {renderRapportTextarea("term2_general_observation", "Observation générale", "Synthèse du 2e trimestre")}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-slate-100 bg-slate-50 p-3">
                    <div className="mb-2 text-xs font-black uppercase tracking-[0.14em] text-slate-500">3e trimestre</div>
                    <div className="grid gap-2">
                      {renderRapportTextarea("term3_up_comment", "UP", "Observation UP du 3e trimestre")}
                      {renderRapportTextarea("term3_teaching_council_comment", "Conseils d’enseignement", "Observation CE du 3e trimestre")}
                      {renderRapportTextarea("term3_class_visit_comment", "Visites de classes", "Observation visites du 3e trimestre")}
                      {renderRapportTextarea("term3_discipline_comment", "Discipline", "Observation discipline du 3e trimestre")}
                      {renderRapportTextarea("term3_internal_council_comment", "Conseil intérieur", "Observation conseil intérieur du 3e trimestre")}
                      {renderRapportTextarea("term3_extracurricular_comment", "Activités", "Observation activités du 3e trimestre")}
                      {renderRapportTextarea("term3_general_observation", "Observation générale", "Synthèse du 3e trimestre")}
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 p-4">
                {renderRapportTextarea(
                  "general_observation",
                  "Observation générale",
                  "Synthèse générale à reprendre dans le Rapport F si nécessaire",
                )}
              </div>
            </div>
          </section>
        )}

        {activeTab === "coefficients" && (
          <>
            {hasBilingualPrograms ? (
              <SchoolCoefficientsClassicWorkflow />
            ) : hasSpecializedSettings ? (
              <SchoolBulletinSettings mode="coefficients" />
            ) : (
              <>
            <EducationScopeSwitcher
              value={coeffSettingsScope}
              onChange={setCoeffSettingsScope}
              enabledEducationTypes={settingsEducationTypes}
              includeCommon={false}
              label="Enseignement concerné par les coefficients"
            />
            {/* =======================
            6) Coefficients des disciplines + sous-matières
        ======================== */}
            <SectionCard
              id="subject-coeffs"
              eyebrow="Notation"
              title="Coefficients des disciplines par niveau"
              description="Ajustez les coefficients du bulletin et, si besoin, détaillez chaque matière en sous-matières tout en respectant la somme attendue."
              actions={
                <button
                  onClick={() => {
                    loadSubjectCoeffs();
                    loadSubjectComponents();
                  }}
                  disabled={loadingCoeffs || loadingComponents}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  {loadingCoeffs || loadingComponents
                    ? "Chargement…"
                    : "Rafraîchir"}
                </button>
              }
            >
              {msgCoeffs && (
                <div className="mb-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                  {msgCoeffs}
                </div>
              )}

              {msgComponents && (
                <div className="mb-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                  {msgComponents}
                </div>
              )}

              <div className="mb-5 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className={`grid grid-cols-1 gap-3 md:items-end ${
                  coeffScopeType === "general_secondary"
                    ? "md:grid-cols-3"
                    : "md:grid-cols-4"
                }`}>
                  {coeffScopeType !== "general_secondary" ? (
                    <div>
                      <div className="mb-1 text-xs font-bold uppercase tracking-[0.14em] text-slate-500">
                        Formation / filière
                      </div>
                      <select
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-sm outline-none transition focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/20"
                        value={selectedCoeffFormationCode}
                        onChange={(event) => {
                          setSelectedCoeffFormationCode(event.target.value);
                          setSelectedCoeffLevel("");
                          setCiPresetPreview([]);
                        }}
                      >
                        <option value="">— Choisir une formation —</option>
                        {coeffFormationOptions.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : null}

                  <div>
                    <div className="mb-1 text-xs font-bold uppercase tracking-[0.14em] text-slate-500">
                      Niveau à configurer
                    </div>
                    <select
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-sm outline-none transition focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/20"
                      value={selectedCoeffLevel}
                      onChange={(e) => {
                        setSelectedCoeffLevel(e.target.value);
                        setCiPresetPreview([]);
                      }}
                    >
                      <option value="">— Choisir un niveau —</option>
                      {coeffLevels.map((levelOption) => (
                        <option key={levelOption.value} value={levelOption.value}>
                          {levelOption.label}
                        </option>
                      ))}
                    </select>
                    <div className="mt-1 text-[11px] text-slate-500">
                      {coeffScopeType === "general_secondary"
                        ? "Choisissez le niveau puis prévisualisez ou appliquez le référentiel CI."
                        : "Choisissez la filière et le niveau avant d’ajouter les disciplines."}
                    </div>
                  </div>

                  <div className={`rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 ${
                    coeffScopeType === "general_secondary"
                      ? "md:col-span-2"
                      : "md:col-span-2"
                  }`}>
                    Niveau actif :
                    <span className="ml-2 font-bold text-slate-900">
                      {coeffLevels.find((item) => item.value === selectedCoeffLevel)?.label ||
                        (selectedCoeffLevel
                          ? formatCoeffLevel(selectedCoeffLevel)
                          : "Aucun niveau sélectionné")}
                    </span>
                    <span className="mx-2 text-slate-300">•</span>
                    <span>
                      {selectedCoeffLevel
                        ? `${coeffRowsForSelectedLevel.length} discipline(s) affichée(s)`
                        : "Sélection requise"}
                    </span>
                  </div>
                </div>
              </div>

              {coeffScopeType !== "general_secondary" ? (
                <div className="mb-5 rounded-3xl border border-sky-200 bg-gradient-to-br from-sky-50 via-white to-cyan-50 p-4 shadow-sm">
                  <div className="text-[11px] font-black uppercase tracking-[0.18em] text-sky-700">
                    Disciplines de la formation
                  </div>
                  <div className="mt-1 text-lg font-black text-slate-900">
                    Ajouter une discipline au niveau sélectionné
                  </div>
                  <p className="mt-1 text-sm text-slate-600">
                    Choisissez une matière déjà connue de l’établissement ou créez-en une nouvelle. Elle sera rattachée uniquement à cette formation et à ce niveau.
                  </p>
                  <div className="mt-4 grid gap-3 lg:grid-cols-[1fr_1fr_auto] lg:items-end">
                    <div>
                      <div className="mb-1 text-xs font-semibold text-slate-500">Discipline existante</div>
                      <select
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                        value={newCoeffSubjectId}
                        onChange={(event) => {
                          setNewCoeffSubjectId(event.target.value);
                          if (event.target.value) setNewCoeffSubjectName("");
                        }}
                      >
                        <option value="">— Choisir une discipline —</option>
                        {availableSubjects
                          .filter(
                            (subject) =>
                              !coeffRowsForSelectedLevel.some(
                                (row) => row.subject_id === subject.subject_id,
                              ),
                          )
                          .map((subject) => (
                            <option key={subject.subject_id} value={subject.subject_id}>
                              {subject.subject_name}
                            </option>
                          ))}
                      </select>
                    </div>
                    <div>
                      <div className="mb-1 text-xs font-semibold text-slate-500">Ou nouvelle discipline</div>
                      <input
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                        value={newCoeffSubjectName}
                        onChange={(event) => {
                          setNewCoeffSubjectName(event.target.value);
                          if (event.target.value) setNewCoeffSubjectId("");
                        }}
                        placeholder="Ex. Travaux pratiques d’atelier"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={addSubjectToCoeffLevel}
                      disabled={
                        addingCoeffSubject ||
                        !selectedCoeffFormationCode ||
                        !selectedCoeffLevel ||
                        (!newCoeffSubjectId && !newCoeffSubjectName.trim())
                      }
                      className="rounded-xl bg-sky-600 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-sky-700 disabled:opacity-60"
                    >
                      {addingCoeffSubject ? "Ajout…" : "Ajouter"}
                    </button>
                  </div>
                </div>
              ) : null}

              {coeffScopeType === "general_secondary" ? (
              <div className="mb-5 rounded-3xl border border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-sky-50 p-4 shadow-sm">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="max-w-3xl">
                    <div className="text-[11px] font-black uppercase tracking-[0.18em] text-emerald-700">
                      Initialisation rapide
                    </div>
                    <div className="mt-1 text-lg font-black text-slate-900">
                      Référentiel CI — Secondaire général
                    </div>
                    <p className="mt-1 text-sm leading-6 text-slate-600">
                      Après sélection du niveau ci-dessus, applique
                      automatiquement les coefficients officiels aux disciplines
                      reconnues. Les matières non reconnues ne sont pas
                      modifiées. Le Français du 1er cycle reçoit aussi ses
                      sous-matières par niveau : Composition française,
                      Expression orale, Orthographe-Grammaire.
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2 text-[11px] font-semibold">
                      <span className="rounded-full bg-white px-2.5 py-1 text-slate-700 ring-1 ring-slate-200">
                        {ciPresetStats.applicable} reconnu(s)
                      </span>
                      <span className="rounded-full bg-white px-2.5 py-1 text-slate-700 ring-1 ring-slate-200">
                        {ciPresetStats.withComponents} avec sous-matières
                      </span>
                      <span className="rounded-full bg-white px-2.5 py-1 text-slate-700 ring-1 ring-slate-200">
                        {ciPresetStats.optional} LV2 facultative(s)
                      </span>
                      {ciPresetStats.ambiguous > 0 && (
                        <span className="rounded-full bg-amber-100 px-2.5 py-1 text-amber-800 ring-1 ring-amber-200">
                          {ciPresetStats.ambiguous} cas A1/A2 à préciser
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-col gap-2 sm:flex-row lg:flex-col">
                    <button
                      type="button"
                      onClick={previewGeneralSecondaryCiPreset}
                      disabled={
                        loadingCoeffs ||
                        !selectedCoeffLevel ||
                        coeffRowsForSelectedLevel.length === 0
                      }
                      className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-60"
                    >
                      Prévisualiser
                    </button>
                    <button
                      type="button"
                      onClick={applyGeneralSecondaryCiPreset}
                      disabled={
                        loadingCoeffs ||
                        !selectedCoeffLevel ||
                        coeffRowsForSelectedLevel.length === 0
                      }
                      className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
                    >
                      Appliquer CI
                    </button>
                  </div>
                </div>

                {ciPresetPreview.length > 0 && (
                  <div className="mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                    <div className="border-b border-slate-100 px-3 py-2 text-xs font-bold text-slate-700">
                      Aperçu{" "}
                      {selectedCoeffLevel
                        ? `— ${formatCoeffLevel(selectedCoeffLevel)}`
                        : "global"}
                      {ciPresetAppliedOnce ? " · appliqué localement" : ""}
                    </div>
                    <div className="max-h-60 overflow-auto">
                      <table className="min-w-full text-xs">
                        <thead className="sticky top-0 bg-slate-50 text-slate-600">
                          <tr>
                            <th className="px-3 py-2 text-left">Niveau</th>
                            <th className="px-3 py-2 text-left">Discipline</th>
                            <th className="px-3 py-2 text-right">Actuel</th>
                            <th className="px-3 py-2 text-right">CI</th>
                            <th className="px-3 py-2 text-left">Statut</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y">
                          {ciPresetRowsForSelectedLevel
                            .slice(0, 80)
                            .map((item) => (
                              <tr key={`${item.level}-${item.subject_id}`}>
                                <td className="px-3 py-2 font-medium text-slate-700">
                                  {formatCoeffLevel(item.level)}
                                </td>
                                <td className="px-3 py-2 text-slate-700">
                                  {item.subject_name}
                                  {item.components.length > 0 && (
                                    <span className="ml-2 rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-700 ring-1 ring-sky-100">
                                      sous-matières FR
                                    </span>
                                  )}
                                </td>
                                <td className="px-3 py-2 text-right text-slate-500">
                                  {item.currentCoeff}
                                </td>
                                <td className="px-3 py-2 text-right font-bold text-slate-900">
                                  {item.coeff ?? "—"}
                                </td>
                                <td className="px-3 py-2">
                                  {item.willApply ? (
                                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-bold text-emerald-700 ring-1 ring-emerald-100">
                                      reconnu
                                      {item.optional ? " · facultatif" : ""}
                                    </span>
                                  ) : (
                                    <span className="rounded-full bg-slate-50 px-2 py-0.5 font-medium text-slate-600 ring-1 ring-slate-100">
                                      {item.note}
                                    </span>
                                  )}
                                </td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
              ) : (
                <div className="mb-5 rounded-3xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 shadow-sm">
                  Les coefficients de cette filière sont gérés par l’établissement. Mon Cahier n’applique aucun coefficient automatique non vérifié : ajoutez les disciplines puis renseignez les valeurs officielles ou internes.
                </div>
              )}

              <div className="overflow-x-auto rounded-xl border">
                <table className="min-w-full text-sm">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-3 py-2 text-left">Discipline</th>
                      <th className="w-32 px-3 py-2 text-right">
                        Coefficient bulletin
                      </th>
                      <th className="w-56 px-3 py-2 text-right">
                        Sous-matières (optionnel)
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {loadingCoeffs ? (
                      <tr>
                        <td className="px-3 py-3 text-slate-500" colSpan={3}>
                          Chargement des disciplines…
                        </td>
                      </tr>
                    ) : !selectedCoeffLevel ? (
                      <tr>
                        <td className="px-3 py-3 text-slate-500" colSpan={3}>
                          Choisissez d&apos;abord un niveau pour voir et
                          modifier les coefficients.
                        </td>
                      </tr>
                    ) : coeffRowsForSelectedLevel.length === 0 ? (
                      <tr>
                        <td className="px-3 py-3 text-slate-500" colSpan={3}>
                          Aucune discipline n&apos;est encore paramétrée pour ce
                          niveau. Cliquez sur « Rafraîchir » si vous venez
                          d&apos;ajouter des matières.
                        </td>
                      </tr>
                    ) : (
                      coeffRowsForSelectedLevel.map((sc) => {
                        const comps = subjectComponents.filter(
                          (c) =>
                            c.subject_id === sc.subject_id &&
                            (c.level || "") === (sc.level || ""),
                        );
                        const sum = comps.reduce(
                          (s, c) => s + (Number(c.coeff) || 0),
                          0,
                        );
                        const ok = Math.abs(sum - sc.coeff) < 1e-6;

                        return (
                          <tr key={`${sc.level}-${sc.subject_id}`}>
                            <td className="px-3 py-2 text-slate-800">
                              {sc.subject_name}
                            </td>
                            <td className="px-3 py-2 text-right">
                              <input
                                type="number"
                                min={0}
                                step="0.5"
                                className="w-24 rounded-lg border px-2 py-1 text-right text-sm"
                                value={sc.coeff}
                                onChange={(e) => {
                                  const raw = e.target.value.replace(",", ".");
                                  const num = parseFloat(raw);
                                  setSubjectCoeffs((prev) =>
                                    prev.map((row) =>
                                      row.subject_id === sc.subject_id &&
                                      row.level === sc.level
                                        ? {
                                            ...row,
                                            coeff: isNaN(num)
                                              ? 0
                                              : Math.max(0, num),
                                          }
                                        : row,
                                    ),
                                  );
                                }}
                              />
                            </td>
                            <td className="px-3 py-2 text-right">
                              <div className="flex flex-col items-end gap-1">
                                <button
                                  type="button"
                                  onClick={() => openComponentsEditor(sc)}
                                  className="rounded-lg border px-2 py-1 text-xs hover:bg-slate-50"
                                >
                                  {comps.length > 0
                                    ? "Modifier les sous-matières"
                                    : "Ajouter des sous-matières"}
                                </button>
                                {comps.length > 0 && (
                                  <div className="text-[11px] text-slate-500">
                                    {comps.length} sous-matière
                                    {comps.length > 1 ? "s" : ""} — somme&nbsp;
                                    <span
                                      className={
                                        "font-medium " +
                                        (ok
                                          ? "text-emerald-700"
                                          : "text-rose-700")
                                      }
                                    >
                                      {sum}
                                    </span>
                                    {" / "}
                                    <span className="font-medium">
                                      {sc.coeff}
                                    </span>
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              <div className="mt-3 flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                <div className="text-[11px] text-slate-500">
                  Un coeff à 0 retire la matière du calcul de moyenne générale
                  pour le niveau choisi. Les sous-matières (si définies)
                  apparaissent dans la saisie des notes, mais le bulletin
                  conserve le coefficient total de la matière mère.
                </div>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <button
                    onClick={saveSubjectComponents}
                    disabled={disableComponentsSaveAll}
                    className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-medium text-white shadow hover:bg-sky-800 disabled:opacity-60"
                  >
                    {savingComponents
                      ? "Enregistrement…"
                      : "Enregistrer toutes les sous-matières"}
                  </button>
                  <button
                    onClick={saveSubjectCoeffs}
                    disabled={disableCoeffsSaveAll}
                    className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white shadow hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {savingCoeffs
                      ? "Enregistrement…"
                      : "Enregistrer les coefficients"}
                  </button>
                </div>
              </div>
            </SectionCard>
              </>
            )}
            {hasSpecializedSettings && (
              <details className="rounded-2xl border border-slate-200 bg-white p-5">
                <summary className="cursor-pointer text-base font-semibold text-slate-900">
                  Répartition des matières entre les enseignements et les cycles
                </summary>
                <p className="mt-2 text-sm text-slate-600">
                  Cette configuration utilise les matières déjà actives de l’établissement.
                  Elle ne crée pas un second catalogue.
                </p>
                <div className="mt-4">
                  <SchoolSubjectProgramsEditor onSaved={() => undefined} />
                </div>
              </details>
            )}
            {hasBilingualPrograms && <SchoolClassSubjectsEditor />}
            {hasBilingualPrograms && <SchoolStudentProgramsEditor />}
          </>
        )}

        {hasSpecializedSettings && activeTab === "bulletin-models" && (
          <SchoolBulletinModelPicker />
        )}
      </main>

      {/* Modal mot de passe personnalisé */}
      <Modal
        open={modalOpen}
        title={`Définir un mot de passe — ${
          targetUser?.display_name ||
          targetUser?.email ||
          targetUser?.phone ||
          "Utilisateur"
        }`}
        onClose={() => setModalOpen(false)}
        actions={
          <button
            onClick={submitCustom}
            disabled={disableCustom}
            className="rounded-lg bg-sky-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-sky-800 disabled:opacity-60"
          >
            {busyCustom ? "Mise à jour…" : "Valider"}
          </button>
        }
      >
        <div className="space-y-3">
          <div>
            <div className="mb-1 flex items-center justify-between text-xs text-slate-500">
              <span>Nouveau mot de passe</span>
              <button
                type="button"
                className="inline-flex items-center gap-1 text-[11px] text-sky-700 hover:underline"
                onClick={() => setShowCP1((v) => !v)}
              >
                {showCP1 ? (
                  <EyeOffIcon className="h-4 w-4" />
                ) : (
                  <EyeIcon className="h-4 w-4" />
                )}{" "}
                {showCP1 ? "Masquer" : "Afficher"}
              </button>
            </div>
            <input
              type={showCP1 ? "text" : "password"}
              className="w-full rounded-lg border px-3 py-2 text-sm"
              value={customPwd}
              onChange={(e) => setCustomPwd(e.target.value)}
              disabled={disableCustom}
              placeholder="••••••••"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-xs text-slate-500">
              <span>Confirmer</span>
              <button
                type="button"
                className="inline-flex items-center gap-1 text-[11px] text-sky-700 hover:underline"
                onClick={() => setShowCP2((v) => !v)}
              >
                {showCP2 ? (
                  <EyeOffIcon className="h-4 w-4" />
                ) : (
                  <EyeIcon className="h-4 w-4" />
                )}{" "}
                {showCP2 ? "Masquer" : "Afficher"}
              </button>
            </div>
            <input
              type={showCP2 ? "text" : "password"}
              className="w-full rounded-lg border px-3 py-2 text-sm"
              value={customPwd2}
              onChange={(e) => setCustomPwd2(e.target.value)}
              disabled={disableCustom}
              placeholder="••••••••"
            />
          </div>

          {customMsg && (
            <div className="text-sm text-slate-700">{customMsg}</div>
          )}

          <div className="rounded-lg border border-yellow-200 bg-yellow-50 px-3 py-2 text-[12px] text-yellow-800">
            Astuce : laissez ce modal et utilisez <b>« Réinit. temporaire »</b>{" "}
            si vous préférez générer un mot de passe provisoire côté serveur.
          </div>
        </div>
      </Modal>

      {/* Modal sous-matières / composants de discipline */}
      <Modal
        open={componentsModalOpen && !!componentsTarget}
        title={
          componentsTarget
            ? `Sous-matières — ${componentsTarget.subject_name} (${componentsTarget.level})`
            : "Sous-matières"
        }
        onClose={() => setComponentsModalOpen(false)}
        actions={
          componentsTarget && (
            <button
              type="button"
              onClick={() => saveSubjectComponents(true)}
              disabled={savingComponents}
              className="rounded-lg bg-sky-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-sky-800 disabled:opacity-60"
            >
              {savingComponents
                ? "Enregistrement…"
                : "Enregistrer pour cette matière / niveau"}
            </button>
          )
        }
      >
        {!componentsTarget ? (
          <div className="text-sm text-slate-600">
            Aucune matière sélectionnée.
          </div>
        ) : (
          <div className="space-y-3">
            <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">
              Coefficient de la matière (
              <span className="font-semibold">
                {componentsTarget.subject_name}
              </span>
              ) au niveau{" "}
              <span className="font-semibold">{componentsTarget.level}</span>:{" "}
              <span className="font-semibold">{parentCoeffForTarget}</span>.
              Somme des coefficients de sous-matières :{" "}
              <span
                className={
                  "font-semibold " +
                  (coeffMatchForTarget ? "text-emerald-700" : "text-rose-700")
                }
              >
                {sumComponentsForTarget}
              </span>
              .
              {!coeffMatchForTarget && (
                <span className="ml-1 text-rose-700">
                  (La somme doit être égale au coefficient de la matière.)
                </span>
              )}
            </div>

            <div className="flex justify-between gap-2">
              <button
                type="button"
                onClick={addComponentForTarget}
                className="rounded-lg border px-3 py-1.5 text-xs hover:bg-slate-50"
              >
                + Ajouter une sous-matière
              </button>
            </div>

            <div className="overflow-x-auto rounded-lg border">
              <table className="min-w-full text-sm">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="w-10 px-3 py-2 text-left">#</th>
                    <th className="px-3 py-2 text-left">
                      Libellé de la sous-matière
                    </th>
                    <th className="w-24 px-3 py-2 text-right">Coeff.</th>
                    <th className="w-20 px-3 py-2 text-center">Actif</th>
                    <th className="w-24 px-3 py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {componentsForTarget.length === 0 ? (
                    <tr>
                      <td
                        className="px-3 py-3 text-[12px] text-slate-500"
                        colSpan={5}
                      >
                        Aucune sous-matière définie pour cette matière et ce
                        niveau. Cliquez sur « Ajouter une sous-matière ».
                      </td>
                    </tr>
                  ) : (
                    componentsForTarget.map((c, idx) => (
                      <tr key={c.component_id}>
                        <td className="px-3 py-2">{idx + 1}</td>
                        <td className="px-3 py-2">
                          <input
                            value={c.component_name}
                            onChange={(e) =>
                              updateComponentRow(c.component_id, {
                                component_name: e.target.value,
                              })
                            }
                            className="w-full rounded-lg border px-2 py-1 text-sm"
                            placeholder="Dictée / Lecture / Expression écrite / TP…"
                          />
                        </td>
                        <td className="px-3 py-2 text-right">
                          <input
                            type="number"
                            min={0}
                            step="0.5"
                            className="w-20 rounded-lg border px-2 py-1 text-right text-sm"
                            value={c.coeff}
                            onChange={(e) => {
                              const raw = e.target.value.replace(",", ".");
                              const num = parseFloat(raw);
                              updateComponentRow(c.component_id, {
                                coeff: isNaN(num) ? 0 : Math.max(0, num),
                              });
                            }}
                          />
                        </td>
                        <td className="px-3 py-2 text-center">
                          <input
                            type="checkbox"
                            checked={c.is_active !== false}
                            onChange={(e) =>
                              updateComponentRow(c.component_id, {
                                is_active: e.target.checked,
                              })
                            }
                          />
                        </td>
                        <td className="px-3 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => removeComponentRow(c.component_id)}
                            className="rounded-lg border border-rose-300 bg-rose-50 px-2 py-1 text-[11px] font-medium text-rose-800 hover:bg-rose-100"
                          >
                            Suppr.
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {!coeffMatchForTarget && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] text-rose-800">
                Pour pouvoir enregistrer, la somme des coefficients de
                sous-matières doit être exactement égale au coefficient de la
                matière pour ce niveau.
              </div>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}
