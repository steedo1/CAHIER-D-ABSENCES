"use client";

import { isPrimaryGradeRegisterClass } from "@/lib/grades/grade-register-scope";

import React, { useEffect, useMemo, useRef, useState } from "react";
import DirectSubjectAverages from "@/components/admin/DirectSubjectAverages";
import EducationScopeFilter from "@/components/admin/EducationScopeFilter";
import {
  DEFAULT_EDUCATION_SCOPE,
  type EducationScopedClass,
  type EducationScopeValue,
} from "@/lib/education-scope";
import {
  ArrowLeft,
  BookOpenCheck,
  CalendarDays,
  Check,
  ChevronDown,
  FileDown,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Search,
  UserRound,
  X,
} from "lucide-react";

type ClassRow = EducationScopedClass & {
  id: string;
  label?: string | null;
  name?: string | null;
  level?: string | null;
  academic_year?: string | null;
  education_type?: string | null;
  formation_code?: string | null;
  formation_level_code?: string | null;
};

type GradePeriod = {
  id: string;
  academic_year?: string | null;
  code?: string | null;
  label?: string | null;
  short_label?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  order_index?: number | null;
  is_active?: boolean | null;
};

type AffectationItem = {
  teacher?: {
    id?: string | null;
    display_name?: string | null;
    email?: string | null;
  } | null;
  subject?: {
    id?: string | null;
    label?: string | null;
  } | null;
  classes?: Array<{
    id?: string | null;
    name?: string | null;
    level?: string | null;
  }>;
};

type RosterItem = {
  id: string;
  full_name: string;
  matricule?: string | null;
};

type RegisterEvaluation = {
  id: string;
  eval_date: string;
  eval_kind: "devoir" | "interro_ecrite" | "interro_orale" | string;
  scale: number;
  coeff: number;
  is_published: boolean;
  publication_status?: string | null;
  subject_component_id?: string | null;
  component_label?: string | null;
  column_label?: string | null;
  teacher_name?: string | null;
  is_locked?: boolean;
  editable?: boolean;
};

type RegisterScore = {
  evaluation_id: string;
  student_id: string;
  score: number | null;
};

type SubjectComponent = {
  id: string;
  label?: string | null;
  short_label?: string | null;
  level?: string | null;
};

type RegisterResponse = {
  ok: boolean;
  error?: string;
  institution_name?: string | null;
  class?: {
    id: string;
    label?: string | null;
    level?: string | null;
    academic_year?: string | null;
  };
  period?: GradePeriod;
  subject?: {
    id: string;
    raw_id?: string | null;
    label?: string | null;
  };
  teacher_id?: string;
  roster?: RosterItem[];
  evaluations?: RegisterEvaluation[];
  scores?: RegisterScore[];
  components?: SubjectComponent[];
  official_averages?: Record<string, number | null>;
  official_average_status?: string;
  can_publish?: boolean;
  can_republish?: boolean;
};

type RegisterOverviewItem = {
  teacher_id: string;
  teacher_name: string;
  assigned_teacher_names?: string[];
  subject_id: string;
  subject_label: string;
  evaluations_count: number;
  notes_count: number;
  published_notes_count: number;
  unpublished_notes_count: number;
  last_eval_date: string;
};

type NewEvaluationForm = {
  eval_date: string;
  eval_kind: "devoir" | "interro_ecrite" | "interro_orale";
  scale: 5 | 10 | 20 | 40 | 60;
  coeff: number;
  subject_component_id: string;
};

function classLabel(row?: ClassRow | null) {
  return row?.label || row?.name || "Classe";
}

function periodLabel(row?: GradePeriod | null) {
  return row?.short_label || row?.label || row?.code || "Période";
}

function teacherLabel(item?: AffectationItem | null) {
  return (
    item?.teacher?.display_name ||
    item?.teacher?.email ||
    "Enseignant"
  );
}

function subjectLabel(item?: AffectationItem | null) {
  return item?.subject?.label || "Discipline";
}

function evalKindLabel(kind: string) {
  if (kind === "interro_ecrite") return "Interro écrite";
  if (kind === "interro_orale") return "Interro orale";
  return "Devoir";
}

function formatDate(value?: string | null) {
  if (!value) return "—";
  const date = new Date(`${value}T12:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
  });
}

function parseGradeInput(value: string): number | null {
  const normalized = String(value || "").trim().replace(",", ".");
  if (!normalized) return null;
  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}

function displayScore(value: number | null | undefined) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return "";
  }
  return String(Number(value)).replace(".", ",");
}

function currentDateForPeriod(period?: GradePeriod | null) {
  const today = new Date().toISOString().slice(0, 10);
  const start = String(period?.start_date || "");
  const end = String(period?.end_date || "");
  if (start && today < start) return start;
  if (end && today > end) return end;
  return today;
}

function isPublished(ev: RegisterEvaluation) {
  return ev.is_published || String(ev.publication_status || "").toLowerCase() === "published";
}

function needsRepublication(ev: RegisterEvaluation) {
  return isPublished(ev) && ev.publication_status === "changes_requested";
}

function evaluationStatus(ev: RegisterEvaluation) {
  const status = String(ev.publication_status || "").toLowerCase();
  if (needsRepublication(ev)) return { label: "Correction à republier", className: "bg-amber-50 text-amber-800" };
  if (isPublished(ev)) {
    return { label: "Publiée", className: "bg-emerald-50 text-emerald-700" };
  }
  if (status === "submitted") {
    return { label: "Non publiée · Soumise", className: "bg-amber-50 text-amber-700" };
  }
  if (status === "changes_requested") {
    return { label: "Non publiée · À corriger", className: "bg-rose-50 text-rose-700" };
  }
  return { label: "Non publiée · Brouillon", className: "bg-sky-50 text-sky-700" };
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
      {children}
    </span>
  );
}

function Select(
  props: React.SelectHTMLAttributes<HTMLSelectElement> & {
    children: React.ReactNode;
  },
) {
  const { className = "", children, ...rest } = props;
  return (
    <div className="relative">
      <select
        {...rest}
        className={[
          "h-10 w-full appearance-none rounded-xl border border-slate-200 bg-white px-3 pr-9 text-sm text-slate-800 shadow-sm outline-none transition",
          "focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/10 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400",
          className,
        ].join(" ")}
      >
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
    </div>
  );
}

function Button({
  tone = "primary",
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: "primary" | "secondary" | "ghost";
}) {
  const toneClass =
    tone === "primary"
      ? "bg-emerald-600 text-white hover:bg-emerald-700"
      : tone === "secondary"
        ? "bg-slate-900 text-white hover:bg-slate-800"
        : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50";

  return (
    <button
      {...props}
      className={[
        "inline-flex h-10 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold shadow-sm transition",
        "focus:outline-none focus:ring-4 focus:ring-emerald-500/15 disabled:cursor-not-allowed disabled:opacity-50",
        toneClass,
        className,
      ].join(" ")}
    />
  );
}

export default function AdminGradeRegisterPage() {
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [classesLoading, setClassesLoading] = useState(true);
  const [selectedYear, setSelectedYear] = useState("");
  const [educationScope, setEducationScope] =
    useState<EducationScopeValue>(DEFAULT_EDUCATION_SCOPE);
  const selectedClassId = educationScope.classId;

  const [periods, setPeriods] = useState<GradePeriod[]>([]);
  const [periodsLoading, setPeriodsLoading] = useState(false);
  const [selectedPeriodId, setSelectedPeriodId] = useState("");

  const [affectations, setAffectations] = useState<AffectationItem[]>([]);
  const [affectationsLoading, setAffectationsLoading] = useState(false);
  const [selectedSubjectId, setSelectedSubjectId] = useState("");
  const [selectedTeacherId, setSelectedTeacherId] = useState("");

  const [register, setRegister] = useState<RegisterResponse | null>(null);
  const [registerLoading, setRegisterLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [publicationFilter, setPublicationFilter] = useState<"all" | "published" | "unpublished">("all");
  const [dirty, setDirty] = useState<Record<string, Record<string, string>>>({});
  const [saving, setSaving] = useState(false);

  const [showNewEvaluation, setShowNewEvaluation] = useState(false);
  const [creatingEvaluation, setCreatingEvaluation] = useState(false);
  const [newEvaluation, setNewEvaluation] = useState<NewEvaluationForm>({
    eval_date: new Date().toISOString().slice(0, 10),
    eval_kind: "devoir",
    scale: 20,
    coeff: 1,
    subject_component_id: "",
  });
  const [overviewItems, setOverviewItems] = useState<RegisterOverviewItem[]>([]);
  const [entryMode, setEntryMode] = useState<"notes" | "averages">("notes");
  const [directDirty, setDirectDirty] = useState(false);
  const [directSaving, setDirectSaving] = useState(false);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const publishingRef = useRef(false);
  const overviewMode = selectedSubjectId === "";

  const loadSeq = useRef(0);

  const academicYears = useMemo(() => {
    return Array.from(
      new Set(classes.map((row) => String(row.academic_year || "")).filter(Boolean)),
    ).sort((a, b) => b.localeCompare(a, "fr", { numeric: true }));
  }, [classes]);

  const classesForYear = useMemo(
    () => classes.filter((row) => !selectedYear || row.academic_year === selectedYear),
    [classes, selectedYear],
  );

  const selectedClass = useMemo(
    () => classes.find((row) => row.id === selectedClassId) || null,
    [classes, selectedClassId],
  );
  const primaryRegister = isPrimaryGradeRegisterClass(selectedClass);

  const periodOptions = useMemo(
    () =>
      periods
        .filter((row) => row.is_active !== false)
        .slice()
        .sort((a, b) => {
          const ai = Number(a.order_index ?? 999);
          const bi = Number(b.order_index ?? 999);
          if (ai !== bi) return ai - bi;
          return String(a.start_date || "").localeCompare(String(b.start_date || ""));
        }),
    [periods],
  );

  const selectedPeriod = useMemo(
    () => periodOptions.find((row) => row.id === selectedPeriodId) || null,
    [periodOptions, selectedPeriodId],
  );

  const subjectOptions = useMemo(() => {
    const map = new Map<string, { id: string; label: string }>();
    for (const item of affectations) {
      const id = String(item.subject?.id || "").trim();
      const label = subjectLabel(item).trim();
      if (!id || !label) continue;
      if (!map.has(id)) map.set(id, { id, label });
    }
    for (const item of overviewItems) {
      if (!map.has(item.subject_id)) {
        map.set(item.subject_id, { id: item.subject_id, label: item.subject_label });
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.label.localeCompare(b.label, "fr", { sensitivity: "base" }),
    );
  }, [affectations, overviewItems]);

  const teacherOptions = useMemo(() => {
    const map = new Map<string, { id: string; label: string }>();
    for (const item of affectations) {
      if (String(item.subject?.id || "") !== selectedSubjectId) continue;
      const id = String(item.teacher?.id || "").trim();
      if (!id) continue;
      map.set(id, { id, label: teacherLabel(item) });
    }
    for (const item of overviewItems) {
      if (item.subject_id === selectedSubjectId && !map.has(item.teacher_id)) {
        map.set(item.teacher_id, { id: item.teacher_id, label: item.teacher_name });
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.label.localeCompare(b.label, "fr", { sensitivity: "base" }),
    );
  }, [affectations, selectedSubjectId, overviewItems]);

  const selectedSubject = useMemo(
    () => subjectOptions.find((row) => row.id === selectedSubjectId) || null,
    [subjectOptions, selectedSubjectId],
  );

  const selectedTeacher = useMemo(
    () => teacherOptions.find((row) => row.id === selectedTeacherId) || null,
    [teacherOptions, selectedTeacherId],
  );

  const assignedTeacherIds = Array.from(new Set(affectations.filter(item => String(item.subject?.id || "") === selectedSubjectId).map(item => String(item.teacher?.id || "")).filter(Boolean)));
  const creationTeacherId = selectedTeacherId === "__all__" ? (assignedTeacherIds.length === 1 ? assignedTeacherIds[0] : "") : selectedTeacherId;
  const evaluations = register?.evaluations || [];
  const publishedCount = evaluations.filter(isPublished).length;
  const visibleEvaluations = evaluations.filter((evaluation) =>
    publicationFilter === "all" ||
    (publicationFilter === "published" ? isPublished(evaluation) : !isPublished(evaluation)),
  );
  const roster = register?.roster || [];
  const savedScoreCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of register?.scores || []) {
      if (row.score !== null && Number.isFinite(row.score)) map.set(row.evaluation_id, (map.get(row.evaluation_id) || 0) + 1);
    }
    return map;
  }, [register?.scores]);
  const publishableEvaluations = visibleEvaluations.filter(ev =>
    (!isPublished(ev) ? register?.can_publish : needsRepublication(ev) && register?.can_republish) && !ev.is_locked && ["draft", "submitted", "changes_requested"].includes(String(ev.publication_status || "draft").toLowerCase()) && (savedScoreCounts.get(ev.id) || 0) > 0);
  const originalScoreMap = useMemo(() => {
    const map = new Map<string, number | null>();
    for (const item of register?.scores || []) {
      map.set(`${item.evaluation_id}:${item.student_id}`, item.score);
    }
    return map;
  }, [register?.scores]);

  const filteredRoster = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("fr");
    if (!query) return roster;
    return roster.filter((student) => {
      const haystack = `${student.full_name} ${student.matricule || ""}`.toLocaleLowerCase("fr");
      return haystack.includes(query);
    });
  }, [roster, search]);

  // Keep original teacher rows for the optional teacher filter, but present one
  // consolidated row per discipline in the overview.
  const disciplineOverview = useMemo(() => {
    const map = new Map<string, RegisterOverviewItem>();
    for (const row of overviewItems) {
      const current = map.get(row.subject_id);
      if (!current) { map.set(row.subject_id, { ...row, teacher_id: "__all__" }); continue; }
      current.evaluations_count += row.evaluations_count;
      current.notes_count += row.notes_count;
      current.published_notes_count += row.published_notes_count;
      current.unpublished_notes_count += row.unpublished_notes_count;
      if (row.last_eval_date > current.last_eval_date) current.last_eval_date = row.last_eval_date;
      current.assigned_teacher_names = [...new Set([...(current.assigned_teacher_names || []), ...(row.assigned_teacher_names || [])])];
    }
    return [...map.values()].sort((a, b) => a.subject_label.localeCompare(b.subject_label, "fr"));
  }, [overviewItems]);
  const filteredOverview = disciplineOverview.filter((item) => {
    if (publicationFilter === "published" && !item.published_notes_count) return false;
    if (publicationFilter === "unpublished" && !item.unpublished_notes_count) return false;
    const query = search.trim().toLocaleLowerCase("fr");
    return !query || `${(item.assigned_teacher_names || []).join(" ")} ${item.subject_label}`.toLocaleLowerCase("fr").includes(query);
  });

  const dirtyCount = useMemo(
    () =>
      Object.values(dirty).reduce(
        (total, perEvaluation) => total + Object.keys(perEvaluation).length,
        0,
      ),
    [dirty],
  );

  useEffect(() => {
    let cancelled = false;
    async function loadClasses() {
      try {
        setClassesLoading(true);
        const response = await fetch(
          "/api/admin/classes?academic_year=all&education_type=all&limit=5000",
          { cache: "no-store" },
        );
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data?.error || "Impossible de charger les classes.");
        if (cancelled) return;
        setClasses(Array.isArray(data?.items) ? data.items : []);
      } catch (reason: any) {
        if (!cancelled) setError(reason?.message || "Impossible de charger les classes.");
      } finally {
        if (!cancelled) setClassesLoading(false);
      }
    }
    void loadClasses();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!academicYears.length) return;
    setSelectedYear((current) =>
      current && academicYears.includes(current) ? current : academicYears[0],
    );
  }, [academicYears]);

  useEffect(() => {
    let cancelled = false;
    setRegister(null);
    setOverviewItems([]);
    setDirty({});
    setMessage(null);
    setError(null);

    if (!selectedClassId || !selectedYear) {
      setPeriods([]);
      setAffectations([]);
      return () => {
        cancelled = true;
      };
    }

    async function loadSelectionData() {
      try {
        setPeriodsLoading(true);
        setAffectationsLoading(true);
        const periodParams = new URLSearchParams({
          academic_year: selectedYear,
          class_id: selectedClassId,
        });
        const affectationParams = new URLSearchParams({
          academic_year: selectedYear,
          class_id: selectedClassId,
          education_type: educationScope.educationType,
        });
        if (educationScope.formationCode) {
          affectationParams.set("formation_code", educationScope.formationCode);
        }
        if (educationScope.levelCode) {
          affectationParams.set(
            "formation_level_code",
            educationScope.levelCode,
          );
        }

        const [periodResponse, affectationResponse] = await Promise.all([
          primaryRegister
            ? Promise.resolve(null)
            : fetch(`/api/admin/institution/grading-periods?${periodParams.toString()}`, {
                cache: "no-store",
              }),
          fetch(`/api/admin/affectations/current?${affectationParams.toString()}`, {
            cache: "no-store",
          }),
        ]);

        const periodData = periodResponse
          ? await periodResponse.json().catch(() => ({}))
          : { items: [] };
        const affectationData = await affectationResponse.json().catch(() => ({}));

        if (periodResponse && !periodResponse.ok) {
          throw new Error(periodData?.error || "Impossible de charger les périodes.");
        }
        if (!affectationResponse.ok) {
          throw new Error(affectationData?.error || "Impossible de charger les disciplines.");
        }
        if (cancelled) return;

        setPeriods(Array.isArray(periodData?.items) ? periodData.items : Array.isArray(periodData) ? periodData : []);
        setAffectations(Array.isArray(affectationData?.items) ? affectationData.items : []);
      } catch (reason: any) {
        if (!cancelled) {
          setPeriods([]);
          setAffectations([]);
          setError(reason?.message || "Impossible de préparer le registre.");
        }
      } finally {
        if (!cancelled) {
          setPeriodsLoading(false);
          setAffectationsLoading(false);
        }
      }
    }

    void loadSelectionData();
    return () => {
      cancelled = true;
    };
  }, [educationScope, selectedClassId, selectedYear, primaryRegister]);

  function changeEducationScope(value: EducationScopeValue) {
    setEducationScope(value);
    setPeriods([]);
    setAffectations([]);
    setSelectedPeriodId("");
    setSelectedSubjectId("");
    setSelectedTeacherId("");
    setRegister(null);
    setOverviewItems([]);
    setDirty({});
  }

  useEffect(() => {
    setSelectedPeriodId((current) =>
      current && periodOptions.some((row) => row.id === current)
        ? current
        : periodOptions[0]?.id || "",
    );
  }, [periodOptions]);

  useEffect(() => {
    setSelectedSubjectId((current) =>
      !current || subjectOptions.some((row) => row.id === current)
        ? current
        : "",
    );
  }, [subjectOptions]);

  useEffect(() => {
    setSelectedTeacherId((current) =>
      overviewMode ? "" : current === "__all__" || teacherOptions.some((row) => row.id === current)
        ? current
        : "__all__",
    );
  }, [teacherOptions, overviewMode]);

  async function loadOverview() {
    const seq = ++loadSeq.current;
    setError(null);
    setRegister(null);
    if (!selectedClassId || (!primaryRegister && !selectedPeriodId)) return;
    setRegisterLoading(true);
    try {
      const params = new URLSearchParams({
        view: "overview",
        class_id: selectedClassId,
        academic_year: selectedYear,
      });
      if (!primaryRegister) params.set("grading_period_id", selectedPeriodId);
      const response = await fetch(`/api/admin/grades/register?${params.toString()}`, { cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.ok) throw new Error(data?.error || "Impossible de charger les enseignants.");
      if (seq !== loadSeq.current) return;
      setOverviewItems(Array.isArray(data.items) ? data.items : []);
    } catch (reason: any) {
      if (seq !== loadSeq.current) return;
      setOverviewItems([]);
      setError(reason?.message || "Impossible de charger les enseignants.");
    } finally {
      if (seq === loadSeq.current) setRegisterLoading(false);
    }
  }

  function openTeacherNotes(item: RegisterOverviewItem) {
    setSelectedSubjectId(item.subject_id);
    setSelectedTeacherId("__all__");
    setSearch("");
    setShowNewEvaluation(false);
  }

  function showAllDisciplines() {
    setSelectedSubjectId("");
    setSelectedTeacherId("");
    setSearch("");
    setShowNewEvaluation(false);
  }

  async function loadRegister(showBusy = true) {
    const seq = ++loadSeq.current;
    setError(null);
    if (
      !selectedClassId ||
      (!primaryRegister && !selectedPeriodId) ||
      !selectedSubjectId ||
      !selectedTeacherId
    ) {
      setRegister(null);
      return;
    }

    try {
      if (showBusy) setRegisterLoading(true);
      const params = new URLSearchParams({
        class_id: selectedClassId,
        academic_year: selectedYear,
        subject_id: selectedSubjectId,
        teacher_id: selectedTeacherId,
      });
      if (!primaryRegister) params.set("grading_period_id", selectedPeriodId);
      const response = await fetch(`/api/admin/grades/register?${params.toString()}`, {
        cache: "no-store",
      });
      const data = (await response.json().catch(() => ({}))) as RegisterResponse;
      if (!response.ok || !data?.ok) {
        throw new Error(data?.error || "Impossible de charger le registre des notes.");
      }
      if (seq !== loadSeq.current) return;
      setRegister(data);
      setDirty({});
    } catch (reason: any) {
      if (seq !== loadSeq.current) return;
      setRegister(null);
      setError(reason?.message || "Impossible de charger le registre des notes.");
    } finally {
      if (seq === loadSeq.current && showBusy) setRegisterLoading(false);
    }
  }

  useEffect(() => {
    ++loadSeq.current;
    setRegisterLoading(false);
    setRegister(null);
    setDirty({});
    setSearch("");
    setMessage(null);
    if (entryMode === "averages") return;
    if (selectedClassId && (primaryRegister || selectedPeriodId) && overviewMode) {
      void loadOverview();
    } else if (
      selectedClassId &&
      (primaryRegister || selectedPeriodId) &&
      selectedSubjectId &&
      selectedTeacherId
    ) {
      void loadRegister();
    }
    return () => { ++loadSeq.current; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedClassId, selectedPeriodId, selectedSubjectId, selectedTeacherId, entryMode, primaryRegister]);

  function getCellValue(evaluationId: string, studentId: string) {
    const dirtyValue = dirty[evaluationId]?.[studentId];
    if (dirtyValue !== undefined) return dirtyValue;
    return displayScore(originalScoreMap.get(`${evaluationId}:${studentId}`));
  }

  function setCellValue(evaluationId: string, studentId: string, value: string) {
    if (publishingRef.current) return;
    setDirty((current) => ({
      ...current,
      [evaluationId]: {
        ...(current[evaluationId] || {}),
        [studentId]: value,
      },
    }));
    setMessage(null);
  }

  function studentAverage20(studentId: string) {
    // This indicative calculation is never presented as a bulletin average.
    if ((!primaryRegister && selectedTeacherId !== "__all__") || (register?.components || []).length > 0 || evaluations.some(ev => ev.subject_component_id)) return null;
    let numerator = 0;
    let denominator = 0;

    for (const evaluation of evaluations) {
      const value = parseGradeInput(getCellValue(evaluation.id, studentId));
      if (value === null) continue;
      const scale = Number(evaluation.scale || 20);
      const coeff = Number(evaluation.coeff || 1);
      if (!Number.isFinite(scale) || scale <= 0) continue;
      const weight = Number.isFinite(coeff) && coeff > 0 ? coeff : 1;
      numerator += (value / scale) * 20 * weight;
      denominator += weight;
    }

    return denominator > 0 ? numerator / denominator : null;
  }

  async function saveChanges() {
    if (publishingRef.current) return;
    const entries = Object.entries(dirty).filter(([, items]) => Object.keys(items).length > 0);
    if (!entries.length) {
      setMessage("Aucune modification à enregistrer.");
      return;
    }

    try {
      setSaving(true);
      setError(null);
      setMessage(null);

      for (const [evaluationId, values] of entries) {
        const evaluation = evaluations.find((row) => row.id === evaluationId);
        if (!evaluation?.editable) continue;

        const items = Object.entries(values).map(([student_id, raw]) => ({
          student_id,
          score: raw.trim() === "" ? null : parseGradeInput(raw),
        }));

        const invalid = items.find(
          (item) =>
            item.score !== null &&
            (item.score < 0 || item.score > Number(evaluation.scale || 20)),
        );
        if (invalid) {
          const student = roster.find((row) => row.id === invalid.student_id);
          throw new Error(
            `${student?.full_name || "Une note"} doit être comprise entre 0 et ${evaluation.scale}.`,
          );
        }

        const response = await fetch("/api/admin/grades/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "save_scores",
            evaluation_id: evaluationId,
            items,
          }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data?.ok) {
          throw new Error(data?.error || "Échec de l’enregistrement des notes.");
        }
      }

      setMessage(entries.some(([id]) => evaluations.some(ev => ev.id === id && isPublished(ev))) ? "Corrections enregistrées. Republiez pour actualiser les notes officielles." : "Notes enregistrées.");
      await loadRegister(false);
    } catch (reason: any) {
      setError(reason?.message || "Échec de l’enregistrement des notes.");
    } finally {
      setSaving(false);
    }
  }

  function missingRegisterComponents(): SubjectComponent[] {
    const name = (component: SubjectComponent) => String(component.label || component.short_label || "").trim().toLocaleLowerCase("fr");
    const components = [...(register?.components || [])];
    // Prefer the class-level rubric to a legacy generic copy of the same rubric.
    components.sort((a, b) => Number(b.level === register?.class?.level) - Number(a.level === register?.class?.level));
    const seen = new Set<string>();
    return components.filter(component => {
      const key = name(component) || component.id;
      if (seen.has(key)) return false;
      seen.add(key);
      const matchingIds = new Set(components.filter(other => (name(other) || other.id) === key).map(other => other.id));
      return !evaluations.some(ev => matchingIds.has(String(ev.subject_component_id || "")));
    });
  }

  function openNewEvaluationForComponent(componentId: string) {
    openNewEvaluation();
    setNewEvaluation(current => ({ ...current, subject_component_id: componentId }));
  }

  function openNewEvaluation() {
    setNewEvaluation({
      eval_date: currentDateForPeriod(selectedPeriod),
      eval_kind: "devoir",
      scale: 20,
      coeff: 1,
      subject_component_id: "",
    });
    setShowNewEvaluation(true);
    setMessage(null);
    setError(null);
  }

  async function createEvaluation() {
    if (publishingRef.current) return;
    if (!selectedClassId || (!primaryRegister && !selectedPeriodId) || !selectedSubjectId || !creationTeacherId) {
      setError("Complétez d’abord les sélections du registre.");
      return;
    }

    try {
      setCreatingEvaluation(true);
      setError(null);
      setMessage(null);
      const response = await fetch("/api/admin/grades/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_evaluation",
          class_id: selectedClassId,
          grading_period_id: primaryRegister ? null : selectedPeriodId,
          subject_id: selectedSubjectId,
          teacher_id: creationTeacherId,
          eval_date: newEvaluation.eval_date,
          eval_kind: newEvaluation.eval_kind,
          scale: Number(newEvaluation.scale),
          coeff: Number(newEvaluation.coeff),
          subject_component_id: newEvaluation.subject_component_id || null,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.ok) {
        throw new Error(data?.error || "Impossible d’ajouter la nouvelle note.");
      }

      setShowNewEvaluation(false);
      setPublicationFilter("all");
      setMessage("Nouvelle colonne ajoutée. Vous pouvez saisir les notes.");
      await loadRegister(false);
    } catch (reason: any) {
      setError(reason?.message || "Impossible d’ajouter la nouvelle note.");
    } finally {
      setCreatingEvaluation(false);
    }
  }

  async function publishEvaluations(ids: string[]) {
    if (publishingRef.current || saving || creatingEvaluation || registerLoading || dirtyCount || !(register?.can_publish || register?.can_republish) || !ids.length) return;
    const selected = publishableEvaluations.filter(ev => ids.includes(ev.id));
    if (selected.length !== ids.length) return;
    const details = selected.map(ev => (ev.column_label || "Note") + " · " + (savedScoreCounts.get(ev.id) || 0) + " notes").join("\n");
    if (!window.confirm("Publier officiellement pour " + classLabel(selectedClass) + " — " + (selectedSubject?.label || "Discipline") + " ?\n\n" + details + "\n\nLes notes seront prises en compte dans les bulletins et accessibles aux parents selon les paramètres de l’établissement.")) return;
    publishingRef.current = true;
    setPublishing(true);
    setError(null);
    setMessage(null);
    try {
      // Batches are explicit and bounded; never include a newly created or hidden evaluation.
      let published = 0, already = 0;
      const failures: string[] = [];
      try {
        for (let offset = 0; offset < ids.length; offset += 50) {
          const batch = ids.slice(offset, offset + 50);
          const response = await fetch("/api/admin/grades/register", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "publish_evaluations", evaluation_ids: batch,
              class_id: selectedClassId, subject_id: selectedSubjectId, teacher_id: selectedTeacherId,
              academic_year: selectedYear, grading_period_id: primaryRegister ? null : selectedPeriodId }),
          });
          const result = await response.json().catch(() => ({}));
          if (!response.ok || !result.ok) {
            failures.push(String(result.error || "Publication impossible"));
            break;
          }
          published += Number(result.published_count || 0);
          already += Number(result.already_published_count || 0);
          for (const item of result.results || []) {
            if (item.status === "failed") failures.push((selected.find(ev => ev.id === item.evaluation_id)?.column_label || "Évaluation") + " : " + item.error);
          }
        }
      } catch {
        failures.push("Connexion interrompue : vérifiez les statuts actualisés avant de réessayer.");
      }
      setPublicationFilter("all");
      await loadRegister();
      if (failures.length) {
        setError(published + " évaluation(s) publiée(s). " + failures.join(" · ") + " Vérifiez les statuts avant toute nouvelle publication.");
      } else {
        setMessage(published + " évaluation(s) publiée(s) officiellement." + (already ? " " + already + " déjà publiée(s)." : ""));
      }
    } finally {
      publishingRef.current = false;
      setPublishing(false);
    }
  }

  async function exportRegisterPdf() {
    if (!register || !visibleEvaluations.length || !roster.length) {
      setError("Aucune note à exporter pour cette sélection.");
      return;
    }
    if (dirtyCount > 0) {
      setError("Enregistrez d’abord les notes modifiées avant de créer le PDF.");
      return;
    }
    setPdfLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        class_id: selectedClassId,
        academic_year: selectedYear,
        subject_id: selectedSubjectId,
        teacher_id: selectedTeacherId,
        publication_filter: publicationFilter,
      });
      if (!primaryRegister) params.set("grading_period_id", selectedPeriodId);
      const response = await fetch("/api/admin/grades/register/pdf?" + params.toString(), {
        cache: "no-store",
      });
      if (!response.ok) {
        const detail = await response.json().catch(() => ({}));
        throw new Error(detail?.error || "L'export PDF a échoué.");
      }
      const pdf = await response.blob();
      if (!pdf.size) throw new Error("Le fichier PDF est vide.");
      const filename = /filename="([^"]+)"/.exec(response.headers.get("content-disposition") || "")?.[1] || "registre-notes.pdf";
      const url = URL.createObjectURL(pdf);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (reason: any) {
      setError(reason?.message || "Impossible de télécharger le registre PDF.");
    } finally {
      setPdfLoading(false);
    }
  }

  const ready = Boolean(
    selectedYear &&
      selectedClassId &&
      (primaryRegister || selectedPeriodId) &&
      selectedSubjectId &&
      selectedTeacherId,
  );
  const contextReady = Boolean(selectedYear && selectedClassId && (primaryRegister || selectedPeriodId));

  return (
    <div className="min-h-screen bg-slate-50/70 px-4 py-5 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-[1700px] space-y-4">
        <header className="rounded-2xl border border-slate-200 bg-white px-4 py-4 shadow-sm sm:px-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                  <BookOpenCheck className="h-5 w-5" />
                </span>
                <div>
                  <h1 className="text-xl font-bold tracking-tight text-slate-950 sm:text-2xl">
                    Registre des notes
                  </h1>
                  <p className="text-sm text-slate-500">
                    Consultez les notes ou saisissez les moyennes transmises par les enseignants.
                  </p>
                </div>
              </div>
            </div>

            {entryMode === "notes" && <div className="flex flex-wrap items-center gap-2">
              {!overviewMode && (
                <Button type="button" tone="ghost" onClick={showAllDisciplines} disabled={saving || publishing}>
                  <ArrowLeft className="h-4 w-4" />
                  Toutes les disciplines
                </Button>
              )}
              <Button
                type="button"
                tone="ghost"
                onClick={() => void (overviewMode ? loadOverview() : loadRegister())}
                disabled={!(overviewMode ? contextReady : ready) || registerLoading || publishing}
              >
                <RefreshCw className={`h-4 w-4 ${registerLoading ? "animate-spin" : ""}`} />
                Actualiser
              </Button>
              <Button type="button" tone="secondary" onClick={openNewEvaluation} disabled={!ready || !creationTeacherId || publishing}>
                <Plus className="h-4 w-4" />
                Ajouter une note
              </Button>
              <Button type="button" onClick={() => void saveChanges()} disabled={!dirtyCount || saving || publishing}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Enregistrer{dirtyCount ? ` (${dirtyCount})` : ""}
              </Button>
            </div>}
          </div>
        </header>
        <div className="flex flex-wrap gap-2" aria-label="Mode du cahier de notes">
          {(["notes", "averages"] as const).map(value => <Button key={value} type="button" disabled={directDirty || directSaving || saving || publishing || dirtyCount > 0}
            tone={entryMode === value ? "primary" : "ghost"} aria-pressed={entryMode === value} onClick={() => setEntryMode(value)}>
            {value === "notes" ? "Notes des devoirs" : "Saisir les moyennes"}
          </Button>)}
        </div>

        <fieldset disabled={directDirty || directSaving || publishing} className="min-w-0">
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <EducationScopeFilter
            value={educationScope}
            onChange={changeEducationScope}
            classes={classesForYear}
            disabled={classesLoading}
            educationTypeLabelOverride={primaryRegister ? "Enseignement primaire" : undefined}
            title="Contexte du registre des notes"
          />

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label>
              <FieldLabel>Année scolaire</FieldLabel>
              <Select
                value={selectedYear}
                onChange={(event) => {
                  setSelectedYear(event.target.value);
                  showAllDisciplines();
                  setEducationScope((current) => ({
                    ...current,
                    levelCode: "",
                    classId: "",
                  }));
                }}
                disabled={classesLoading || !academicYears.length}
              >
                {academicYears.map((year) => (
                  <option key={year} value={year}>{year}</option>
                ))}
              </Select>
            </label>

            {primaryRegister ? (
              <div>
                <FieldLabel>Période</FieldLabel>
                <div className="flex h-10 items-center rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-700">
                  Toute l’année scolaire (primaire)
                </div>
              </div>
            ) : (
              <label>
                <FieldLabel>Trimestre / période</FieldLabel>
                <Select
                  value={selectedPeriodId}
                  onChange={(event) => {
                    setSelectedPeriodId(event.target.value);
                    setOverviewItems([]);
                    showAllDisciplines();
                  }}
                  disabled={periodsLoading || !periodOptions.length}
                >
                  {periodOptions.map((period) => (
                    <option key={period.id} value={period.id}>{periodLabel(period)}</option>
                  ))}
                </Select>
              </label>
            )}

            <label>
              <FieldLabel>Discipline</FieldLabel>
              <Select
                value={selectedSubjectId}
                onChange={(event) => {
                  setSelectedSubjectId(event.target.value);
                  setSelectedTeacherId("");
                  setSearch("");
                  setShowNewEvaluation(false);
                }}
                disabled={affectationsLoading || !selectedClassId}
              >
                <option value="">Toutes les disciplines</option>
                {subjectOptions.map((row) => (
                  <option key={row.id} value={row.id}>{row.label}</option>
                ))}
              </Select>
            </label>

            <label>
              <FieldLabel>Professeur</FieldLabel>
              <Select
                value={selectedTeacherId}
                onChange={(event) => setSelectedTeacherId(event.target.value)}
                disabled={overviewMode || affectationsLoading}
              >
                <option value={overviewMode ? "" : "__all__"}>Tous les enseignants</option>
                {teacherOptions.map((row) => (
                  <option key={row.id} value={row.id}>{row.label}</option>
                ))}
              </Select>
            </label>
          </div>
        </section>

        </fieldset>
        {entryMode === "averages" && (
          selectedClassId && selectedSubjectId && selectedPeriodId && !periodsLoading ?
            <DirectSubjectAverages key={`${selectedClassId}:${selectedSubjectId}:${selectedPeriodId}`}
              classId={selectedClassId} subjectId={selectedSubjectId} periodId={selectedPeriodId}
              onDirtyChange={setDirectDirty} onSavingChange={setDirectSaving} /> :
            <div className="rounded-2xl border bg-white p-5 text-sm text-slate-600">Choisissez une classe, une discipline et un trimestre pour saisir les moyennes.</div>
        )}

        {entryMode === "notes" && <>
        {showNewEvaluation && (
          <section className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold text-slate-900">Nouvelle note</h2>
                <p className="text-xs text-slate-500">
                  La colonne sera attribuée à {selectedTeacher?.label || "l’enseignant sélectionné"}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNewEvaluation(false)}
                className="rounded-lg p-2 text-slate-500 hover:bg-white hover:text-slate-800"
                aria-label="Fermer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <label>
                <FieldLabel>Date</FieldLabel>
                <input
                  type="date"
                  value={newEvaluation.eval_date}
                  min={selectedPeriod?.start_date || undefined}
                  max={selectedPeriod?.end_date || undefined}
                  onChange={(event) =>
                    setNewEvaluation((current) => ({ ...current, eval_date: event.target.value }))
                  }
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/10"
                />
              </label>

              <label>
                <FieldLabel>Type</FieldLabel>
                <Select
                  value={newEvaluation.eval_kind}
                  onChange={(event) =>
                    setNewEvaluation((current) => ({
                      ...current,
                      eval_kind: event.target.value as NewEvaluationForm["eval_kind"],
                    }))
                  }
                >
                  <option value="devoir">Devoir</option>
                  <option value="interro_ecrite">Interro écrite</option>
                  <option value="interro_orale">Interro orale</option>
                </Select>
              </label>

              <label>
                <FieldLabel>Barème</FieldLabel>
                <Select
                  value={newEvaluation.scale}
                  onChange={(event) =>
                    setNewEvaluation((current) => ({
                      ...current,
                      scale: Number(event.target.value) as NewEvaluationForm["scale"],
                    }))
                  }
                >
                  {[5, 10, 20, 40, 60].map((value) => (
                    <option key={value} value={value}>/{value}</option>
                  ))}
                </Select>
              </label>

              <label>
                <FieldLabel>Coefficient</FieldLabel>
                <input
                  type="number"
                  min="0.25"
                  max="20"
                  step="0.25"
                  value={newEvaluation.coeff}
                  onChange={(event) =>
                    setNewEvaluation((current) => ({
                      ...current,
                      coeff: Number(event.target.value),
                    }))
                  }
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/10"
                />
              </label>

              {(register?.components || []).length > 0 && (
                <label>
                  <FieldLabel>Rubrique</FieldLabel>
                  <Select
                    value={newEvaluation.subject_component_id}
                    onChange={(event) =>
                      setNewEvaluation((current) => ({
                        ...current,
                        subject_component_id: event.target.value,
                      }))
                    }
                  >
                    <option value="">Aucune</option>
                    {(register?.components || []).map((component) => (
                      <option key={component.id} value={component.id}>
                        {component.short_label || component.label || "Rubrique"}
                      </option>
                    ))}
                  </Select>
                </label>
              )}
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <Button type="button" tone="ghost" onClick={() => setShowNewEvaluation(false)}>
                Annuler
              </Button>
              <Button type="button" onClick={() => void createEvaluation()} disabled={creatingEvaluation || publishing}>
                {creatingEvaluation ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                Créer la colonne
              </Button>
            </div>
          </section>
        )}

        {(message || error) && (
          <div
            className={[
              "flex items-center gap-2 rounded-xl border px-4 py-3 text-sm",
              error
                ? "border-rose-200 bg-rose-50 text-rose-800"
                : "border-emerald-200 bg-emerald-50 text-emerald-800",
            ].join(" ")}
          >
            {error ? <X className="h-4 w-4" /> : <Check className="h-4 w-4" />}
            <span>{error || message}</span>
          </div>
        )}

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-3 border-b border-slate-100 px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                <span className="font-bold text-slate-900">{classLabel(selectedClass)}</span>
                <span className="text-slate-300">•</span>
                <span className="font-medium text-slate-700">{overviewMode ? "Toutes les disciplines" : selectedSubject?.label || "Discipline"}</span>
                <span className="text-slate-300">•</span>
                <span className="inline-flex items-center gap-1 text-slate-600">
                  <UserRound className="h-3.5 w-3.5" />
                  {overviewMode ? "Tous les enseignants" : selectedTeacherId === "__all__" ? "Tous les enseignants" : selectedTeacher?.label || "Professeur"}
                </span>
                <span className="text-slate-300">•</span>
                <span className="inline-flex items-center gap-1 text-slate-600">
                  <CalendarDays className="h-3.5 w-3.5" />
                  {primaryRegister ? "Année scolaire entière" : periodLabel(selectedPeriod)}
                </span>
              </div>
              {register && (
                <p className="mt-1 text-xs text-slate-500">
                  {roster.length} élève{roster.length > 1 ? "s" : ""} · {evaluations.length} évaluation{evaluations.length > 1 ? "s" : ""} · {publishedCount} publiée{publishedCount > 1 ? "s" : ""} · {evaluations.length - publishedCount} non publiée{evaluations.length - publishedCount > 1 ? "s" : ""}
                </p>
              )}
              {overviewMode && contextReady && (
                <p className="mt-1 text-xs text-slate-500">
                  Cliquez sur une discipline pour consulter toutes ses évaluations et moyennes.
                </p>
              )}
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              {!overviewMode && (
                <button
                  type="button"
                  onClick={() => void exportRegisterPdf()}
                  disabled={!register || !visibleEvaluations.length || !roster.length || registerLoading || pdfLoading || publishing || dirtyCount > 0}
                  className="inline-flex h-10 items-center justify-center gap-2 self-end rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800 shadow-sm hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {pdfLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />}
                  {pdfLoading ? "Génération du PDF…" : "Exporter PDF"}
                </button>
              )}
              <label className="block w-full sm:w-48">
                <FieldLabel>Publication</FieldLabel>
                <Select
                  value={publicationFilter}
                  onChange={(event) => setPublicationFilter(event.target.value as typeof publicationFilter)}
                  disabled={!contextReady || registerLoading || publishing}
                >
                  <option value="all">Toutes les notes</option>
                  <option value="published">Publiées</option>
                  <option value="unpublished">Non publiées</option>
                </Select>
              </label>
              <label className="relative block w-full sm:w-72">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder={overviewMode ? "Enseignant ou discipline…" : "Rechercher un élève…"}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm outline-none focus:border-emerald-400 focus:bg-white focus:ring-4 focus:ring-emerald-500/10"
                />
              </label>
            </div>
          </div>

          {!overviewMode && (register?.can_publish || register?.can_republish) && !registerLoading && (
            <div className="border-b border-slate-200 bg-emerald-50/40 px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Publication officielle des notes</h3>
                  <p className="text-xs text-slate-600">Publiez les nouvelles évaluations ou republiez les corrections enregistrées. Les bulletins conservent la version officielle jusqu’à la republication.</p>
                </div>
                <Button type="button" onClick={() => void publishEvaluations(publishableEvaluations.map(ev => ev.id))}
                  disabled={publishing || saving || creatingEvaluation || dirtyCount > 0 || !publishableEvaluations.length}>
                  {publishing && <Loader2 className="h-4 w-4 animate-spin" />}
                  {publishing ? "Publication en cours…" : "Tout publier (" + publishableEvaluations.length + ")"}
                </Button>
              </div>
              {dirtyCount > 0 && <p className="mt-2 text-xs text-amber-800">Enregistrez les modifications avant de publier.</p>}
              <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {visibleEvaluations.filter(ev => (!isPublished(ev) && register?.can_publish) || needsRepublication(ev)).map(ev => (
                  <div key={ev.id} className="flex items-center justify-between gap-2 rounded-lg border bg-white p-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold">{ev.column_label || "Note"} · /{ev.scale}</div>
                      <div className="text-slate-500">{formatDate(ev.eval_date)} · {savedScoreCounts.get(ev.id) || 0} notes saisies</div>
                      {ev.is_locked && <div className="text-amber-700">Verrouillée</div>}
                    </div>
                    <button type="button" className="rounded-lg border border-emerald-300 px-3 py-2 font-semibold text-emerald-800 disabled:opacity-40"
                      disabled={publishing || saving || creatingEvaluation || dirtyCount > 0 || !publishableEvaluations.some(row => row.id === ev.id)}
                      onClick={() => void publishEvaluations([ev.id])}>{needsRepublication(ev) ? "Republier" : "Publier"}</button>
                  </div>
                ))}
              </div>
              {!publishableEvaluations.length && <p className="mt-2 text-xs text-slate-500">Aucune évaluation publiable dans cette sélection.</p>}
            </div>
          )}
          {!registerLoading && !overviewMode && ready && register && entryMode === "notes" && missingRegisterComponents().length > 0 && (
            <div className="border-b border-slate-200 bg-slate-50 px-4 py-3">
              <p className="mb-2 text-sm font-semibold text-slate-800">Rubriques sans évaluation enregistrée</p>
              <div className="flex flex-wrap gap-2">
                {missingRegisterComponents().map(component => (
                  <div key={component.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
                    <span className="font-medium text-slate-700">{component.label || component.short_label || "Rubrique"}</span>
                    <Button type="button" tone="ghost" onClick={() => openNewEvaluationForComponent(component.id)} disabled={!creationTeacherId || creatingEvaluation || publishing || saving}>
                      <Plus className="h-4 w-4" /> Créer une colonne
                    </Button>
                  </div>
                ))}
              </div>
              {!creationTeacherId && <p className="mt-2 text-xs text-slate-500">Sélectionnez un enseignant pour ajouter une évaluation.</p>}
            </div>
          )}
          {registerLoading ? (
            <div className="flex min-h-64 items-center justify-center gap-2 text-sm text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin" />
              Chargement du registre…
            </div>
          ) : overviewMode && contextReady ? (
            error ? null : filteredOverview.length === 0 ? (
              <div className="flex min-h-64 items-center justify-center px-6 text-center text-sm text-slate-500">
                Aucune discipline avec des notes saisies pour cette sélection.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <caption className="sr-only">Disciplines ayant des notes pour la classe et la période sélectionnées</caption>
                  <thead className="bg-slate-50 text-left text-slate-600">
                    <tr>
                      <th scope="col" className="px-4 py-3">Discipline</th>
                      <th scope="col" className="px-4 py-3">Professeur affecté</th>
                      <th scope="col" className="px-4 py-3 text-center">Évaluations</th>
                      <th scope="col" className="px-4 py-3 text-center">Notes saisies</th>
                      <th scope="col" className="px-4 py-3 text-center">Publiées</th>
                      <th scope="col" className="px-4 py-3 text-center">Non publiées</th>
                      <th scope="col" className="px-4 py-3">Dernière évaluation</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredOverview.map((item) => (
                      <tr
                        key={`${item.teacher_id}:${item.subject_id}`}
                        onClick={() => openTeacherNotes(item)}
                        className="cursor-pointer border-t border-slate-100 transition hover:bg-emerald-50/60 focus-within:bg-emerald-50/60"
                      >
                        <td className="px-4 py-3 font-semibold text-slate-900">
                          <button type="button" className="rounded text-left text-emerald-700 underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-600" aria-label={`Voir toutes les notes de ${item.subject_label}`}>
                            {item.subject_label}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">{item.assigned_teacher_names?.length ? item.assigned_teacher_names.join(" · ") : "Aucune affectation active"}</td>
                        <td className="px-4 py-3 text-center tabular-nums">{item.evaluations_count}</td>
                        <td className="px-4 py-3 text-center font-semibold tabular-nums">{item.notes_count}</td>
                        <td className="px-4 py-3 text-center tabular-nums text-emerald-700">{item.published_notes_count}</td>
                        <td className="px-4 py-3 text-center tabular-nums text-amber-700">{item.unpublished_notes_count}</td>
                        <td className="px-4 py-3 text-slate-500">{formatDate(item.last_eval_date)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : !ready ? (
            <div className="flex min-h-64 items-center justify-center px-6 text-center text-sm text-slate-500">
              {primaryRegister
                ? "Sélectionnez l’année, la classe, la discipline et l’enseignant."
                : "Sélectionnez l’année, la période, le niveau, la classe, la discipline et le professeur."}
            </div>
          ) : register && evaluations.length === 0 ? (
            <div className="flex min-h-64 flex-col items-center justify-center gap-3 px-6 text-center">
              <div className="rounded-2xl bg-slate-50 p-3 text-slate-500">
                <BookOpenCheck className="h-6 w-6" />
              </div>
              <div>
                <p className="font-semibold text-slate-800">Aucune note pour cette sélection.</p>
                <p className="mt-1 text-sm text-slate-500">
                  Choisissez un enseignant pour ajouter une colonne de notes.
                </p>
              </div>
              <Button type="button" onClick={openNewEvaluation} disabled={!creationTeacherId}>
                <Plus className="h-4 w-4" />
                Ajouter une note
              </Button>
            </div>
          ) : register && visibleEvaluations.length === 0 ? (
            <div className="flex min-h-64 items-center justify-center px-6 text-center text-sm text-slate-500">
              Aucune évaluation {publicationFilter === "published" ? "publiée" : "non publiée"} pour cette sélection.
            </div>
          ) : register ? (
            <>
              <p className="border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-600">{register.official_average_status === "ok" ? "La moyenne Bulletin /20 provient du calcul officiel de la discipline entière, indépendamment des filtres. Un tiret signifie qu’aucune moyenne officielle n’est disponible pour cet élève." : "Moyenne officielle indisponible ou non applicable à ce bulletin. Aucun calcul local ne la remplace."} La moyenne indicative des notes saisies, lorsqu’elle est affichée, n’est pas une moyenne officielle.</p>
              <div className="max-h-[72vh] overflow-y-auto p-3 md:hidden">
                <div className="space-y-3">
                  {filteredRoster.map((student) => {
                    const average = register.official_averages?.[student.id] ?? null;
                    const indicative = studentAverage20(student.id);
                    return (
                      <article key={student.id} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900">{student.full_name}</div>
                            {student.matricule && <div className="mt-0.5 text-xs text-slate-500">{student.matricule}</div>}
                          </div>
                          <div className="shrink-0 rounded-lg bg-slate-100 px-3 py-2 text-center">
                            <div className="text-[11px] text-slate-600">Bulletin /20</div>
                            <div className="font-bold tabular-nums text-slate-900">
                              {average === null ? "—" : average.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </div>
                            {indicative !== null && <div className="mt-1 text-[10px] text-amber-700">Indicative : {indicative.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>}
                          </div>
                        </div>
                        <div className="mt-3 grid grid-cols-2 gap-2">
                          {visibleEvaluations.map((evaluation, index) => {
                            const value = getCellValue(evaluation.id, student.id);
                            const editable = evaluation.editable === true && !publishing;
                            return (
                              <div key={evaluation.id} className="min-w-0 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                                <div className="flex items-start justify-between gap-1">
                                  <span className="text-xs font-semibold text-slate-800">{evaluation.column_label || `Note ${index + 1}`}</span>
                                  <span className="shrink-0 text-xs font-medium text-slate-600">/{evaluation.scale}</span>
                                </div>
                                <div className="mt-0.5 text-[11px] text-slate-500">
                                  {evaluation.component_label || evalKindLabel(evaluation.eval_kind)} · {formatDate(evaluation.eval_date)}
                                </div>
                                {editable ? (
                                  <input
                                    value={value}
                                    onChange={(event) => setCellValue(evaluation.id, student.id, event.target.value)}
                                    inputMode="decimal"
                                    aria-label={`${evaluation.column_label || "Note"} de ${student.full_name}`}
                                    className="mt-2 h-10 w-full rounded-md border border-slate-300 bg-white px-2 text-center text-base font-semibold tabular-nums text-slate-900 focus:border-emerald-400 focus:outline-none"
                                    placeholder="—"
                                  />
                                ) : (
                                  <div className="mt-2 flex h-10 items-center justify-center rounded-md bg-white text-base font-bold tabular-nums text-slate-900">
                                    {value.trim() === "" ? "—" : value}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </article>
                    );
                  })}
                </div>
                {filteredRoster.length === 0 && (
                  <p className="px-3 py-8 text-center text-sm text-slate-500">Aucun élève ne correspond à la recherche.</p>
                )}
              </div>
              <div className="hidden max-h-[68vh] overflow-auto md:block">
              <table className="w-full min-w-max border-separate border-spacing-0 text-sm">
                <thead className="sticky top-0 z-30 bg-slate-50/95 backdrop-blur">
                  <tr>
                    <th className="sticky left-0 z-40 min-w-[250px] border-b border-r border-slate-200 bg-slate-50 px-4 py-3 text-left font-semibold text-slate-700">
                      Élève
                    </th>
                    {visibleEvaluations.map((evaluation, index) => {
                      const status = evaluationStatus(evaluation);
                      return (
                        <th
                          key={evaluation.id}
                          className="min-w-[110px] border-b border-r border-slate-200 bg-slate-50 px-3 py-2 text-center align-top"
                        >
                          <div className="font-bold text-slate-800">
                            {evaluation.column_label || `Note ${index + 1}`}
                          </div>
                          {selectedTeacherId === "__all__" && evaluation.teacher_name && <div className="mt-1 max-w-[130px] text-[10px] font-normal text-slate-500" title="Compte associé à l’évaluation, pas nécessairement le professeur affecté">Compte : {evaluation.teacher_name}</div>}
                          <div className="mt-0.5 text-[11px] font-normal text-slate-500">
                            {evalKindLabel(evaluation.eval_kind)} · {formatDate(evaluation.eval_date)} · /{evaluation.scale}
                            {Number(evaluation.coeff || 1) !== 1 ? ` · Coef. ${evaluation.coeff}` : ""}
                          </div>
                          {evaluation.component_label && (
                            <div className="mt-1 truncate text-[10px] font-medium text-violet-600">
                              {evaluation.component_label}
                            </div>
                          )}
                          <span className={`mt-1.5 inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${status.className}`}>
                            {status.label}
                          </span>
                          {evaluation.is_locked && (
                            <div className="mt-1 text-[10px] font-medium text-slate-500">Verrouillée</div>
                          )}
                        </th>
                      );
                    })}
                    <th className="sticky right-0 z-40 min-w-[120px] border-b border-l border-slate-200 bg-slate-100 px-4 py-3 text-center font-bold text-slate-800">
                      Bulletin /20
                      <div className="text-[10px] font-normal text-slate-500">Moyenne officielle</div>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRoster.map((student, rowIndex) => {
                    const average = register.official_averages?.[student.id] ?? null;
                    const indicative = studentAverage20(student.id);
                    return (
                      <tr key={student.id} className={rowIndex % 2 === 0 ? "bg-white" : "bg-slate-50/40"}>
                        <td className="sticky left-0 z-20 border-b border-r border-slate-100 bg-inherit px-4 py-2.5">
                          <div className="font-medium text-slate-900">{student.full_name}</div>
                          {student.matricule && (
                            <div className="mt-0.5 text-[11px] text-slate-400">{student.matricule}</div>
                          )}
                        </td>

                        {visibleEvaluations.map((evaluation) => {
                          const value = getCellValue(evaluation.id, student.id);
                          const editable = evaluation.editable === true && !publishing;
                          return (
                            <td key={evaluation.id} className="border-b border-r border-slate-100 px-2 py-1.5 text-center">
                              {editable ? (
                                <input
                                  value={value}
                                  onChange={(event) =>
                                    setCellValue(evaluation.id, student.id, event.target.value)
                                  }
                                  inputMode="decimal"
                                  aria-label={`${evaluation.column_label || "Note"} de ${student.full_name}`}
                                  className="h-9 w-24 rounded-lg border border-slate-200 bg-white px-2 text-center font-semibold tabular-nums text-slate-900 outline-none transition focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/10"
                                  placeholder="—"
                                />
                              ) : (
                                <span className="inline-flex h-9 min-w-16 items-center justify-center rounded-lg bg-slate-50 px-2 font-semibold tabular-nums text-slate-600">
                                  {value.trim() === "" ? "—" : value}
                                </span>
                              )}
                            </td>
                          );
                        })}

                        <td className="sticky right-0 z-20 border-b border-l border-slate-200 bg-slate-100 px-4 py-2.5 text-center font-bold tabular-nums text-slate-900">
                          {average === null ? "—" : average.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          {indicative !== null && <div className="mt-1 text-[10px] font-normal text-amber-700">Indicative : {indicative.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {filteredRoster.length === 0 && (
                <div className="px-6 py-12 text-center text-sm text-slate-500">
                  Aucun élève ne correspond à la recherche.
                </div>
              )}
              </div>
            </>
          ) : (
            <div className="flex min-h-64 items-center justify-center px-6 text-center text-sm text-slate-500">
              Le registre apparaîtra ici dès que la sélection sera complète.
            </div>
          )}
        </section>

        <p className="px-1 text-xs leading-5 text-slate-400">
          Les administrateurs peuvent corriger les notes publiées ou soumises, même après la clôture. Republiez les corrections pour actualiser les notes officielles. Les verrous explicites restent actifs.
        </p>
        </>}
      </div>
    </div>
  );
}
