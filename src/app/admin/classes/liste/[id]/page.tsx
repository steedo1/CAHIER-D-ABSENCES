// src/app/admin/classes/liste/[id]/page.tsx
"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useParams } from "next/navigation";
import {
  EDUCATION_TYPE_OPTIONS,
  getConfiguredFormations,
  type EducationOrganizationSettings,
  type EducationType,
} from "@/lib/education-organization";

import { rosterAverageTone, compareRosterMerit, rosterSeriesFamily, rosterSeriesValues } from "@/lib/class-list-results";
import type { ClassListMarkSubject } from "@/lib/class-list-subjects";
import { groupWritingSubjects, writingPageSize, primaryNoteWidth } from "@/lib/class-list-writing-layout";
import DocumentDirectionSignatures from "@/components/DocumentDirectionSignatures";
import type { TeachingDocumentSignatory } from "@/lib/franco-arabic-document-signatories";
import { fitClassListName, estimateClassListNameWidth } from "@/lib/class-list-name";
import {
  arabicClassListLevel, arabicClassListSubject, compareArabicClassListStudents,
  isValidWrittenArabicName,
} from "@/lib/class-list-arabic";

type RosterResultPeriod = { id: string; code: string | null; label: string | null; short_label?: string | null; start_date: string; end_date: string; is_active?: boolean | null; primary_event_code?: string };
type RosterResult = { average: number | null; rank: number | null; size?: number; denominator?: number };
type ResultTrack = "french" | "arabic" | "standard";
type RosterResultState = { key: string; tracks: ResultTrack[]; values: Partial<Record<ResultTrack, Record<string, RosterResult>>>; error: string };
const finiteResult = (value: unknown): number | null => typeof value === "number" && Number.isFinite(value) ? value : null;
const formatRosterAverage = (value: RosterResult | undefined) => value?.average == null ? "" :
  value.average.toFixed(2).replace(".", ",") + (value.denominator && value.denominator !== 20 ? "/" + value.denominator : "");
const formatRosterRank = (value: RosterResult | undefined) => value?.rank == null ? "" :
  String(value.rank) + (value.rank === 1 ? "er" : "e") + (value.size ? "/" + value.size : "");

type ProfileMini = {
  id: string;
  display_name: string | null;
  email: string | null;
  phone: string | null;
};

type StudentRow = {
  id: string;
  matricule: string | null;
  full_name: string;
  full_name_ar?: string | null;
  pedagogical_link?: boolean;
  first_name?: string | null;
  last_name?: string | null;
  gender: string | null;
  birthdate: string | null;
  birth_place: string | null;
  parent_names: string | null;
  parent_contact: string | null;
  nationality: string | null;
  is_repeater: boolean | null;
  lv2: string | null;
  is_affecte?: boolean | null;
  is_boarder?: boolean | null;
  official_track_code?: string | null;
  enrollment_start_date: string | null;
};

type ClassListPayload = {
  ok?: boolean;
  school_cycle?: "primary";
  mark_subjects?: ClassListMarkSubject[];
  can_edit?: boolean;
  can_edit_arabic_names?: boolean;
  can_edit_direct_student_identity?: boolean;
  class: {
    id: string;
    label: string;
    level: string | null;
    code: string | null;
    teaching_track?: "french" | "arabic" | null;
    academic_year: string | null;
    education_type: EducationType | null;
    formation_code: string | null;
    formation_level_code: string | null;
  };
  academic_year: {
    code: string | null;
    label: string | null;
    start_date: string | null;
    end_date: string | null;
    is_current: boolean;
  };
  institution: {
    id: string;
    name: string;
    acronym: string | null;
    logo_url: string | null;
    phone: string | null;
    email: string | null;
    regional_direction: string | null;
    postal_address: string | null;
    status: string | null;
    document_signatories?: TeachingDocumentSignatory[] | null;
    head_name: string | null;
    head_title: string | null;
    country_name: string | null;
    country_motto: string | null;
    ministry_name: string | null;
    code: string | null;
  };
  staff: {
    head_teacher: ProfileMini | null;
    educators: ProfileMini[];
  };
  students: StudentRow[];
  totals: {
    students: number;
    girls: number;
    boys: number;
  };
};

type EditableStudent = Pick<
  StudentRow,
  | "id"
  | "first_name"
  | "last_name"
  | "matricule"
  | "gender"
  | "birthdate"
  | "birth_place"
  | "parent_names"
  | "parent_contact"
  | "nationality"
  | "is_repeater"
  | "lv2"
  | "is_affecte"
  | "is_boarder"
  | "official_track_code"
>;

function formatDateFR(value: string | null | undefined) {
  if (!value) return "";
  const raw = String(value).slice(0, 10);
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function sexShort(value: string | null | undefined) {
  const v = String(value || "")
    .trim()
    .toLowerCase();
  if (!v) return "";
  if (v.startsWith("f")) return "F";
  if (v.startsWith("m") || v.startsWith("h") || v.startsWith("g")) return "M";
  return v.slice(0, 1).toUpperCase();
}

function nationalityShort(value: string | null | undefined) {
  const v = String(value || "").trim();
  if (!v) return "";
  const n = v
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (n.includes("ivoir")) return "IV";
  if (["ci", "civ", "iv"].includes(n)) return "IV";
  return v.length <= 4 ? v.toUpperCase() : v.slice(0, 3).toUpperCase();
}

function personLabel(person: ProfileMini | null | undefined) {
  if (!person) return "À renseigner";
  return (
    String(
      person.display_name || person.email || person.phone || "À renseigner",
    ).trim() || "À renseigner"
  );
}

function cleanNamePart(value: string | null | undefined) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim();
}

function deriveStudentNameParts(
  student: Pick<StudentRow, "full_name" | "first_name" | "last_name">,
) {
  const explicitFirstName = cleanNamePart(student.first_name);
  const explicitLastName = cleanNamePart(student.last_name);

  if (explicitFirstName || explicitLastName) {
    return {
      firstName: explicitFirstName || null,
      lastName: explicitLastName || null,
    };
  }

  const parts = cleanNamePart(student.full_name).split(/\s+/).filter(Boolean);
  return {
    firstName: parts.slice(1).join(" ") || null,
    lastName: parts[0] || null,
  };
}

function formatTraditionalStudentName(
  student: Pick<StudentRow, "full_name" | "first_name" | "last_name">,
) {
  const lastName = cleanNamePart(student.last_name).toUpperCase();
  const firstName = cleanNamePart(student.first_name);

  if (lastName && firstName) return `${lastName} ${firstName}`;
  if (lastName) return lastName;
  if (firstName) return firstName;

  return cleanNamePart(student.full_name) || "—";
}

function traditionalStudentSortKey(
  student: Pick<StudentRow, "full_name" | "first_name" | "last_name">,
) {
  const lastName = cleanNamePart(student.last_name).toUpperCase();
  const firstName = cleanNamePart(student.first_name);
  return `${lastName || cleanNamePart(student.full_name)} ${firstName}`.trim();
}

function buildAcademicYearLabel(data: ClassListPayload | null) {
  if (!data) return "—";
  return (
    String(data.academic_year?.label || "").trim() ||
    String(data.academic_year?.code || "").trim() ||
    String(data.class?.academic_year || "").trim() ||
    "—"
  );
}

function todayLabel() {
  return new Date().toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

const MON_CAHIER_EXPORT_SIGNATURE =
  "Mon Cahier — La plateforme complète de gestion scolaire | www.mon-cahier.com";

function normalizeLv2(value: string | null | undefined) {
  const v = String(value || "").trim();
  return v ? v.toUpperCase() : "";
}

const STUDENT_SERIES_OPTIONS = [
  { value: "", label: "—" },
  { value: "1ereA1", label: "1ère A1" },
  { value: "1ereA2", label: "1ère A2" },
  { value: "tleA1", label: "Tle A1" },
  { value: "tleA2", label: "Tle A2" },
  { value: "2ndeA", label: "2nde A" },
  { value: "2ndeC", label: "2nde C" },
  { value: "1ereC", label: "1ère C" },
  { value: "1ereD", label: "1ère D" },
  { value: "tleC", label: "Tle C" },
  { value: "tleD", label: "Tle D" },
];

function studentSeriesLabel(value: string | null | undefined) {
  const v = String(value || "").trim();
  return (
    STUDENT_SERIES_OPTIONS.find((option) => option.value === v)?.label || ""
  );
}

function affectationShort(value: boolean | null | undefined) {
  if (value === true) return "AFF";
  if (value === false) return "NA";
  return "";
}

function boardingShort(value: boolean | null | undefined) {
  // Convention demandée : externe = EXT ; interne = cellule vide.
  if (value === false) return "EXT";
  return "";
}

function normalizeInstitutionRoleText(value: string | null | undefined) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function classListHeadRoleLabel(
  institution: ClassListPayload["institution"] | null | undefined,
) {
  const haystack = normalizeInstitutionRoleText(
    [institution?.status, institution?.head_title].filter(Boolean).join(" "),
  );

  if (
    haystack.includes("directeur des etudes") ||
    haystack.includes("directrice des etudes") ||
    haystack.includes("prive") ||
    haystack.includes("private")
  ) {
    return "Directeur des études";
  }

  return "Chef d’établissement";
}

const EDITABLE_STUDENT_FIELDS: Array<keyof EditableStudent> = [
  "first_name",
  "last_name",
  "matricule",
  "gender",
  "birthdate",
  "birth_place",
  "parent_names",
  "parent_contact",
  "nationality",
  "is_repeater",
  "lv2",
  "is_affecte",
  "is_boarder",
  "official_track_code",
];

function comparableEditableValue(value: unknown) {
  if (typeof value === "string")
    return value.replace(/\s+/g, " ").trim() || null;
  if (typeof value === "boolean") return value;
  return value ?? null;
}

function editableStudentChanged(
  current: EditableStudent,
  original: EditableStudent | undefined,
) {
  if (!original) return true;
  return EDITABLE_STUDENT_FIELDS.some(
    (field) =>
      comparableEditableValue(current[field]) !==
      comparableEditableValue(original[field]),
  );
}

function cloneEditable(
  students: StudentRow[],
): Record<string, EditableStudent> {
  const out: Record<string, EditableStudent> = {};
  for (const s of students) {
    const { firstName, lastName } = deriveStudentNameParts(s);
    out[s.id] = {
      id: s.id,
      first_name: firstName,
      last_name: lastName,
      matricule: s.matricule ?? null,
      gender: s.gender ?? null,
      birthdate: s.birthdate ? String(s.birthdate).slice(0, 10) : null,
      birth_place: s.birth_place ?? null,
      parent_names: s.parent_names ?? null,
      parent_contact: s.parent_contact ?? null,
      nationality: s.nationality ?? null,
      is_repeater: s.is_repeater ?? null,
      lv2: s.lv2 ?? null,
      is_affecte: s.is_affecte ?? null,
      is_boarder: s.is_boarder ?? null,
      official_track_code: s.official_track_code ?? null,
    };
  }
  return out;
}

export default function ClassListPrintPage() {
  const params = useParams<{ id: string }>();
  const classId = String(params?.id || "").trim();

  const [data, setData] = useState<ClassListPayload | null>(null);
  const [educationOrganization, setEducationOrganization] =
    useState<EducationOrganizationSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const loadController = useRef<AbortController | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [educatorName, setEducatorName] = useState("");
  const [customEducatorName, setCustomEducatorName] = useState("");
  const [editable, setEditable] = useState<Record<string, EditableStudent>>({});
  const [decisionNumbers, setDecisionNumbers] = useState<Record<string, string>>({});
  const [originalDecisionNumbers, setOriginalDecisionNumbers] = useState<Record<string, string>>({});
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showCorrections, setShowCorrections] = useState(false);
  const [documentType, setDocumentType] = useState<"provisional" | "class-list">("class-list");
  const [loadedPreferenceKey, setLoadedPreferenceKey] = useState("");
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfError, setPdfError] = useState("");
  const [pdfLink, setPdfLink] = useState<{ url: string; name: string } | null>(null);
  const [noteCount, setNoteCount] = useState(4);
  const [showAverage, setShowAverage] = useState(false);
  const [showRank, setShowRank] = useState(false);
  const [resultColors, setResultColors] = useState(true);
  const [seriesFilter, setSeriesFilter] = useState("");
  const [resultsMode, setResultsMode] = useState<"blank" | "auto">("blank");
  const [resultPeriodId, setResultPeriodId] = useState("");
  const [resultTrack, setResultTrack] = useState<ResultTrack | "">("");
  const [resultPeriods, setResultPeriods] = useState<{ key: string; items: RosterResultPeriod[]; error: string }>({ key: "", items: [], error: "" });
  const [termResults, setTermResults] = useState<RosterResultState>({ key: "", tracks: [], values: {}, error: "" });
  const [showMatricule, setShowMatricule] = useState(true);
  const [showAffect, setShowAffect] = useState(true);
  const [showBirth, setShowBirth] = useState(true);
  const [showSex, setShowSex] = useState(true);
  const [showRepeater, setShowRepeater] = useState(true);
  const [printOrientation, setPrintOrientation] = useState<"portrait" | "landscape">("portrait");
  const [arabicNameEdits, setArabicNameEdits] = useState<Record<string, string>>({});
  const [showArabicNames, setShowArabicNames] = useState(false);
  const arabicNamesPanel = useRef<HTMLElement | null>(null);
  const [savingArabicNames, setSavingArabicNames] = useState(false);
  const [arabicNameMessage, setArabicNameMessage] = useState<string | null>(null);
  const [showDirectArabicIdentities, setShowDirectArabicIdentities] = useState(false);
  const [savingDirectIdentityId, setSavingDirectIdentityId] = useState<string | null>(null);
  const [directIdentityMessage, setDirectIdentityMessage] = useState<string | null>(null);
  const directArabicPanel = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (showDirectArabicIdentities) {
      directArabicPanel.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [showDirectArabicIdentities]);

  useEffect(() => {
    if (showArabicNames) arabicNamesPanel.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [showArabicNames]);
  const [showNewStudent, setShowNewStudent] = useState(false);
  const [creatingStudent, setCreatingStudent] = useState(false);
  const [newStudentMsg, setNewStudentMsg] = useState<string | null>(null);
  const [newStudentForm, setNewStudentForm] = useState({
    last_name: "",
    first_name: "",
    matricule: "",
    is_affecte: "",
    is_boarder: "",
  });

  async function load() {
    if (!classId) return;
    loadController.current?.abort();
    const controller = new AbortController();
    loadController.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 15_000);
    setLoading(true);
    setError(null);

    try {
      const sp = new URLSearchParams(window.location.search);
      const academicYear = String(sp.get("academic_year") || "").trim();
      const qs = academicYear
        ? `?academic_year=${encodeURIComponent(academicYear)}`
        : "";
      const res = await fetch(`/api/admin/classes/${encodeURIComponent(classId)}/roster${qs}`, {
        cache: "no-store",
        signal: controller.signal,
      });
      const json = await res.json().catch(() => ({}));
      if (controller.signal.aborted) throw new Error("request_aborted");
      if (loadController.current !== controller) return;

      if (res.status === 401)
        throw new Error("Session expirée. Reconnectez-vous puis réessayez.");
      if (!res.ok)
        throw new Error(
          json?.error || "Impossible de charger la liste de classe.",
        );

      // Les décisions d'affectation sont conservées par année scolaire,
      // sans être confondues avec le statut Affecté / Non affecté.
      const yearForDecisions = String(json?.class?.academic_year || academicYear || "");
      if (yearForDecisions) {
        try {
          const fieldsRes = await fetch("/api/admin/notes/school-report-fields?academic_year=" +
            encodeURIComponent(yearForDecisions), { cache: "no-store", signal: controller.signal });
          const fields = await fieldsRes.json().catch(() => ({}));
          if (!fieldsRes.ok || !fields.ok) throw new Error(fields.error || "Décisions indisponibles.");
          if (loadController.current !== controller || controller.signal.aborted) return;
          const decisions = (fields.decision_numbers || {}) as Record<string, string>;
          setDecisionNumbers(decisions);
          setOriginalDecisionNumbers(decisions);
        } catch (e) {
          if (controller.signal.aborted) return;
          setSaveMsg("Les numéros de décision n'ont pas pu être chargés. Réessayez avant de les modifier.");
          setDecisionNumbers({});
          setOriginalDecisionNumbers({});
        }
      }
      setData(json as ClassListPayload);
      setArabicNameEdits(Object.fromEntries(
        (Array.isArray(json?.students) ? json.students : []).map((student: StudentRow) => [
          student.id, student.full_name_ar || "",
        ]),
      ));
      setEditable(
        cloneEditable(Array.isArray(json?.students) ? json.students : []),
      );
      const educators = Array.isArray(json?.staff?.educators)
        ? json.staff.educators
        : [];
      if (educators.length === 1) setEducatorName(personLabel(educators[0]));
    } catch (e: any) {
      if (loadController.current !== controller) return;
      setError(controller.signal.aborted
        ? "Le chargement prend trop de temps. Réessayez."
        : e?.message || "Erreur de chargement.");
      setData(null);
    } finally {
      window.clearTimeout(timeout);
      if (loadController.current === controller) setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    return () => {
      loadController.current?.abort();
      loadController.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classId]);

  // Les libellés de formation concernent uniquement l'enseignement technique.
  // Leur disponibilité ne doit jamais retarder l'affichage des élèves.
  useEffect(() => {
    setEducationOrganization(null);
    if (!data?.class?.formation_code ||
      !data.class.education_type || data.class.education_type === "general_secondary") return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15_000);
    void fetch("/api/admin/institution/education-organization", {
      cache: "no-store",
      signal: controller.signal,
    }).then(async (response) => {
      if (!response.ok) return;
      const result = await response.json();
      if (!controller.signal.aborted) setEducationOrganization(result.organization || null);
    }).catch(() => {
      // La liste conserve les codes de formation si les libellés sont indisponibles.
    }).finally(() => window.clearTimeout(timeout));
    return () => {
      controller.abort();
      window.clearTimeout(timeout);
    };
  }, [classId, data?.class?.education_type, data?.class?.formation_code]);

  const selectedEducator = useMemo(() => {
    const custom = customEducatorName.trim();
    if (custom) return custom;
    return educatorName.trim() || "À renseigner";
  }, [customEducatorName, educatorName]);

  const academicYearLabel = buildAcademicYearLabel(data);
  const classEducationType: EducationType =
    data?.class?.education_type || "general_secondary";
  const classEducationTypeLabel =
    EDUCATION_TYPE_OPTIONS.find((item) => item.id === classEducationType)?.label ||
    classEducationType;
  const classFormation = useMemo(
    () =>
      educationOrganization && data?.class?.formation_code
        ? getConfiguredFormations(educationOrganization).find(
            (item) => item.key === data.class.formation_code,
          ) || null
        : null,
    [data?.class?.formation_code, educationOrganization],
  );
  const classFormationLabel = classFormation
    ? `${classFormation.diplomaLabel} — ${classFormation.name}`
    : data?.class?.formation_code || "—";
  const classFormationLevelLabel =
    classFormation?.levels.find(
      (item) => item.value === data?.class?.formation_level_code,
    )?.label ||
    data?.class?.formation_level_code ||
    data?.class?.level ||
    "—";
  const headTeacherLabel = personLabel(data?.staff?.head_teacher);
  const students = data?.students || [];
  const arabicList = data?.class?.teaching_track === "arabic";
  const arabicClassLabel = arabicList
    ? arabicClassListLevel(data?.class?.level, data?.class?.label || "Classe")
    : data?.class?.label || "Classe";
  const canEdit = data?.can_edit !== false;
  // Le correcteur classique est volontairement bloqué pour une classe arabe
  // qui contient des élèves associés au français. L'éditeur individuel reste
  // néanmoins disponible pour les élèves directement inscrits en arabe.
  const canCorrectArabicOnlyPupils = arabicList &&
    data?.can_edit_direct_student_identity === true &&
    students.some((student) => student.pedagogical_link === false);

  const alphabeticStudents = useMemo(
    () =>
      students
        .map((student) => ({
          ...student,
          ...(editable[student.id] || {}),
        }))
        .sort((a, b) => arabicList
          ? compareArabicClassListStudents(a, b)
          : traditionalStudentSortKey(a).localeCompare(
              traditionalStudentSortKey(b),
              "fr",
              { sensitivity: "base", numeric: true },
            )),
    [students, editable, arabicList],
  );

  const primaryList = data?.school_cycle === "primary";
  const resultYear = data?.class.academic_year || data?.academic_year.code || "";
  const resultScope = classId + ":" + resultYear;
  const wantsResults = showAverage || showRank;
  const periodChoices = resultPeriods.key === resultScope ? resultPeriods.items : [];
  const selectedResultPeriod = periodChoices.find(period => period.id === resultPeriodId);
  const resultPeriodLabel = selectedResultPeriod?.label || selectedResultPeriod?.short_label || selectedResultPeriod?.code || "";
  const resultKey = selectedResultPeriod ? resultScope + ":" + selectedResultPeriod.id : "";
  const currentResults = resultKey && termResults.key === resultKey ? termResults : null;
  const configuredTrack = data?.class.teaching_track;
  const availableTracks = currentResults?.tracks || [];
  const effectiveTrack = availableTracks.includes("standard") ? "standard" :
    configuredTrack ? (availableTracks.includes(configuredTrack) ? configuredTrack : null) :
    availableTracks.length === 1 ? availableTracks[0] :
    resultTrack && availableTracks.includes(resultTrack) ? resultTrack : null;
  const resultsReady = resultsMode === "auto" && wantsResults && !!currentResults && !currentResults.error && !!effectiveTrack;
  const rawResultValues: Record<string, RosterResult> = resultsReady && effectiveTrack ? currentResults?.values[effectiveTrack] || {} : {};
  const seriesFamily = !primaryList && !arabicList && classEducationType === "general_secondary"
    ? rosterSeriesFamily(data?.class.label, data?.class.level, students.map(student => student.official_track_code)) : null;
  const seriesChoices = seriesFamily === "1ere" ? ["1ereA1", "1ereA2"] : seriesFamily === "tle" ? ["tleA1", "tleA2"] : [];
  const selectedSeries = seriesChoices.includes(seriesFilter) ? seriesFilter : "";
  const seriesById = new Map(students.map(student => [student.id, student.official_track_code || ""]));
  const resultValues = seriesFamily && effectiveTrack === "standard"
    ? rosterSeriesValues(rawResultValues, seriesById, seriesChoices) : rawResultValues;
  const printedStudents = alphabeticStudents.filter(student => !selectedSeries || seriesById.get(student.id) === selectedSeries);
  const mixedRanks = !!seriesFamily && !selectedSeries && resultsReady && students.some(student => seriesChoices.includes(student.official_track_code || ""));
  if (resultsReady) printedStudents.sort((a, b) => compareRosterMerit(resultValues[a.id], resultValues[b.id], mixedRanks));
  const printClassLabel = selectedSeries
    ? arabicClassLabel + " — " + studentSeriesLabel(selectedSeries) : arabicClassLabel;
  const printedGirls = selectedSeries ? printedStudents.filter(student => sexShort(student.gender) === "F").length : data?.totals.girls || 0;
  const printedBoys = selectedSeries ? printedStudents.filter(student => sexShort(student.gender) === "M").length : data?.totals.boys || 0;
  const seriesControls = seriesFamily ? (
    <label className="mt-3 flex flex-col gap-1 text-sm font-medium">Classe pédagogique
      <select value={selectedSeries} onChange={event => setSeriesFilter(event.target.value)} className="rounded-lg border bg-white px-3 py-2">
        <option value="">Classe entière</option>
        {seriesChoices.map(code => <option key={code} value={code}>{studentSeriesLabel(code)} ({students.filter(student => student.official_track_code === code).length})</option>)}
      </select>
    </label>
  ) : null;
  const blockResultsPrint = wantsResults && resultsMode === "auto" && !resultsReady;
  const resultsLoading = wantsResults && resultsMode === "auto" && !!resultKey && !currentResults;

  useEffect(() => {
    setResultPeriodId(""); setResultTrack(""); setSeriesFilter(""); setTermResults({ key: "", tracks: [], values: {}, error: "" });
  }, [resultScope]);

  useEffect(() => {
    if (!wantsResults || !classId || !resultYear) return;
    const controller = new AbortController();
    let disposed = false;
    const timeout = window.setTimeout(() => controller.abort(), 15000);
    const query = new URLSearchParams({ class_id: classId, academic_year: resultYear });
    const request = (path: string) => fetch(path + "?" + query, { cache: "no-store", signal: controller.signal })
      .then(async response => { const body = await response.json(); if (!response.ok || !body.ok) throw new Error("Périodes indisponibles."); return body; });
    void Promise.allSettled([
      request("/api/admin/institution/grading-periods"),
      primaryList ? request("/api/admin/institution/primary-evaluation-events") : Promise.resolve({ events: [] }),
    ]).then(([periods, events]) => {
        if (controller.signal.aborted) return;
        const items: RosterResultPeriod[] = (periods.status === "fulfilled" && Array.isArray(periods.value.items) ? periods.value.items : []).filter(
          (item: RosterResultPeriod) => item.is_active !== false && item.id && item.start_date && item.end_date);
        if (events.status === "fulfilled" && Array.isArray(events.value.events)) {
          for (const event of events.value.events) {
            if (event.printBulletin !== true || !event.code || !event.date || !event.label) continue;
            items.push({ id: "MCPE:" + event.code, code: event.code, label: event.label,
              start_date: event.date, end_date: event.date, primary_event_code: event.code });
          }
        }
        const failed = periods.status === "rejected" || events.status === "rejected";
        setResultPeriods({ key: resultScope, items, error: failed && !items.length ? "Périodes indisponibles." : "" });
      }).catch(() => { if (!disposed) setResultPeriods({ key: resultScope, items: [], error: "Périodes indisponibles." }); })
      .finally(() => window.clearTimeout(timeout));
    return () => { disposed = true; controller.abort(); window.clearTimeout(timeout); };
  }, [classId, resultYear, resultScope, wantsResults, primaryList]);

  useEffect(() => {
    if (resultsMode !== "auto" || !wantsResults || !selectedResultPeriod || !resultKey) return;
    const controller = new AbortController();
    let disposed = false;
    const timeout = window.setTimeout(() => controller.abort(), 45000);
    setTermResults({ key: "", tracks: [], values: {}, error: "" });
    const query = new URLSearchParams({ class_id: classId, academic_year: resultYear,
      from: selectedResultPeriod.start_date, to: selectedResultPeriod.end_date,
      export_light: "1", skip_qr_png: "1" });
    if (selectedResultPeriod.primary_event_code) query.set("primary_event_code", selectedResultPeriod.primary_event_code);
    else {
      query.set("grading_period_id", selectedResultPeriod.id);
      query.set("period_id", selectedResultPeriod.id);
      if (selectedResultPeriod.code) query.set("period_code", selectedResultPeriod.code);
    }
    void fetch("/api/admin/grades/bulletin?" + query, { cache: "no-store", signal: controller.signal })
      .then(async response => {
        const body = await response.json();
        if (!response.ok || !body.ok) throw new Error("Résultats indisponibles pour cette période.");
        const values: RosterResultState["values"] = {};
        let tracks: ResultTrack[] = [];
        if (body.specialized) {
          const documents = Array.isArray(body.specialized.documents) ? body.specialized.documents : [];
          tracks = (["french", "arabic"] as const).filter(track =>
            documents.some((row: any) => row.document?.[track]) || body.specialized.programs?.includes(track));
          if (!tracks.length) throw new Error("Aucun cursus disponible.");
          for (const track of tracks) {
            const entries: Record<string, RosterResult> = {};
            for (const row of documents) {
              const program = row.document?.[track];
              if (!program || !row.studentId) continue;
              entries[String(row.studentId)] = {
                average: finiteResult(program.generalAverage), rank: finiteResult(program.rank),
                size: finiteResult(program.classSize) ?? undefined, denominator: finiteResult(program.denominator) ?? undefined,
              };
            }
            values[track] = entries;
          }
        } else {
          if (!Array.isArray(body.items)) throw new Error("Résultats indisponibles.");
          tracks = ["standard"];
          const entries: Record<string, RosterResult> = {};
          const sizes = new Map<string, number>();
          for (const row of body.items) {
            if (row.ranking_series) sizes.set(row.ranking_series, (sizes.get(row.ranking_series) || 0) + 1);
          }
          // The existing bulletin preview ranks the displayed averages rounded to
          // two decimals. Preserve its ties and the official series cohorts.
          // The underlying averages are still exclusively provided by the bulletin API.
          const cohorts = new Map<string | null, Array<{ id: string; average: number }>>();
          for (const row of body.items) {
            if (!row.student_id) continue;
            const id = String(row.student_id);
            const nc = row.admin_forced_nc === true || row.general_avg_status === "admin_nc";
            const raw = nc ? null : finiteResult(row.general_avg_before_admin_nc ?? row.general_avg);
            const average = raw === null ? null : Math.round(raw * 100) / 100;
            entries[id] = { average, rank: null, size: row.ranking_series ? sizes.get(row.ranking_series) : undefined };
            if (average !== null) {
              const key = row.ranking_series ?? null;
              const group = cohorts.get(key) || [];
              group.push({ id, average }); cohorts.set(key, group);
            }
          }
          for (const group of cohorts.values()) {
            group.sort((a, b) => b.average - a.average);
            let previous: number | null = null;
            let rank = 0;
            group.forEach((row, index) => {
              if (row.average !== previous) { rank = index + 1; previous = row.average; }
              entries[row.id].rank = rank;
            });
          }
          values.standard = entries;
        }
        if (!disposed) setTermResults({ key: resultKey, tracks, values, error: "" });
      }).catch(error => {
        if (!disposed) setTermResults({ key: resultKey, tracks: [], values: {},
          error: controller.signal.aborted ? "Le chargement des résultats a expiré." : error?.message || "Résultats indisponibles." });
      }).finally(() => window.clearTimeout(timeout));
    return () => { disposed = true; controller.abort(); window.clearTimeout(timeout); };
  }, [resultsMode, wantsResults, selectedResultPeriod, resultKey, classId, resultYear]);

  const resultControls = wantsResults ? (
    <div className="mt-3 grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
      <label className="flex flex-col gap-1 font-medium">Période
        <select value={resultPeriodId} onChange={e => { setTermResults({ key: "", tracks: [], values: {}, error: "" }); setResultPeriodId(e.target.value); setResultTrack(""); }}
          className="rounded-lg border bg-white px-3 py-2">
          <option value="">Choisir le trimestre / la période</option>
          {periodChoices.map(period => <option key={period.id} value={period.id}>{period.label || period.short_label || period.code || period.id}</option>)}
        </select>
      </label>
      <div className="flex flex-wrap gap-4">
        <label className="flex items-center gap-2"><input type="radio" name="results-mode" checked={resultsMode === "blank"} onChange={() => setResultsMode("blank")} />Liste vierge — ordre alphabétique</label>
        <label className="flex items-center gap-2"><input type="radio" name="results-mode" checked={resultsMode === "auto"} onChange={() => { setTermResults({ key: "", tracks: [], values: {}, error: "" }); setResultsMode("auto"); }} />Liste préremplie — ordre de mérite</label>
      </div>
      {resultsMode === "auto" && showAverage && <div className="flex flex-wrap items-center gap-3 text-xs">
        <label className="flex items-center gap-2"><input type="checkbox" checked={resultColors} onChange={e => setResultColors(e.target.checked)} />Couleurs des moyennes</label>
        {resultColors && <span className="flex flex-wrap gap-2"><span className="rounded bg-green-100 px-2 py-1 text-green-900">≥ 50 %</span><span className="rounded bg-amber-100 px-2 py-1 text-amber-900">40–&lt;50 %</span><span className="rounded bg-red-100 px-2 py-1 text-red-900">&lt;40 %</span></span>}
      </div>}
      {resultPeriods.key === resultScope && resultPeriods.error && <p role="alert" className="text-xs text-red-700">{resultPeriods.error}</p>}
      {resultsMode === "auto" && !resultPeriodId && <p className="text-xs text-slate-600">Choisissez une période pour charger les résultats.</p>}
      {resultsLoading && <p role="status" className="text-xs text-slate-600">Chargement des résultats…</p>}
      {resultsMode === "auto" && currentResults?.error && <p role="alert" className="text-xs text-red-700">{currentResults.error} Choisissez la liste vierge pour imprimer sans résultats.</p>}
      {resultsMode === "auto" && configuredTrack && currentResults && !currentResults.error && !effectiveTrack && <p role="alert" className="text-xs text-red-700">Le cursus de cette classe ne dispose pas de résultats pour cette période.</p>}
      {resultsMode === "auto" && !configuredTrack && availableTracks.length > 1 && <label className="flex flex-col gap-1">Cursus
        <select value={resultTrack} onChange={e => setResultTrack(e.target.value as ResultTrack | "")} className="rounded-lg border bg-white px-3 py-2">
          <option value="">Choisir le cursus</option>
          {availableTracks.map(track => <option key={track} value={track}>{track === "arabic" ? "Arabe" : "Français"}</option>)}
        </select>
      </label>}
      {resultsReady && !Object.values(resultValues).some(value => value.average !== null || value.rank !== null) && <p role="status" className="text-xs text-slate-600">Aucun résultat disponible. Les cellules restent vides.</p>}
    </div>
  ) : null;
  const unified = !primaryList && !arabicList;
  const classicSettings = noteCount === 4 && showMatricule && showAffect && showBirth && showSex && showRepeater && !showAverage && !showRank && printOrientation === "portrait";
  const customized = unified && !classicSettings;
  const isEpcArabicList = arabicList && data?.institution.code === "E020684";
  const landscape = primaryList || isEpcArabicList || (unified && printOrientation === "landscape");
  const preferenceKey = data && unified ? "mon-cahier:class-list:v2:" + data.institution.id : "";

  function resetPrintSettings() {
    setNoteCount(4); setShowMatricule(true); setShowAffect(true); setShowBirth(true);
    setShowSex(true); setShowRepeater(true); setShowAverage(false); setShowRank(false); setResultsMode("blank"); setResultPeriodId(""); setSeriesFilter(""); setResultColors(true);
    setPrintOrientation("portrait");
  }

  useEffect(() => {
    if (!preferenceKey) return;
    resetPrintSettings();
    setDocumentType("class-list");
    try {
      const saved = JSON.parse(localStorage.getItem(preferenceKey) || "null");
      if (saved) {
        if (Number.isInteger(saved.noteCount) && saved.noteCount >= 0 && saved.noteCount <= 7) setNoteCount(saved.noteCount);
        if (typeof saved.showMatricule === "boolean") setShowMatricule(saved.showMatricule);
        if (typeof saved.showAffect === "boolean") setShowAffect(saved.showAffect);
        if (typeof saved.showBirth === "boolean") setShowBirth(saved.showBirth);
        if (typeof saved.showSex === "boolean") setShowSex(saved.showSex);
        if (typeof saved.showRepeater === "boolean") setShowRepeater(saved.showRepeater);
        if (typeof saved.showAverage === "boolean") setShowAverage(saved.showAverage);
        if (typeof saved.showRank === "boolean") setShowRank(saved.showRank);
        if (saved.printOrientation === "landscape" || saved.printOrientation === "portrait") setPrintOrientation(saved.printOrientation);
      }
    } catch { /* Browser storage unavailable: use defaults. */ }
    setLoadedPreferenceKey(preferenceKey);
  }, [preferenceKey]);

  useEffect(() => {
    if (!preferenceKey || loadedPreferenceKey !== preferenceKey) return;
    try { localStorage.setItem(preferenceKey, JSON.stringify({ noteCount, showMatricule, showAffect, showBirth, showSex, showRepeater, showAverage, showRank, printOrientation })); } catch { /* Printing still works. */ }
  }, [preferenceKey, loadedPreferenceKey, noteCount, showMatricule, showAffect, showBirth, showSex, showRepeater, showAverage, showRank, printOrientation]);
  const noteColumns = primaryList ? data?.mark_subjects || [] :
    Array.from({ length: unified ? noteCount : 4 }, (_, n) => {
      const index = n + 1;
      return { id: String(index), name: `Note ${index}`, shortName: customized ? `N${index}` : `Note ${index}`, denominator: null };
    });
  const subjectGroups = primaryList ? groupWritingSubjects(noteColumns, Number(showAverage) + Number(showRank)) : [noteColumns];
  const writingList = (primaryList && (data?.institution.code === "E020684" || subjectGroups.length > 1)) || isEpcArabicList;
  const identityColumnCount = unified ? 2 + Number(showMatricule) + Number(showAffect) + Number(showBirth) + Number(showSex) + Number(showRepeater) : 7;
  const availableWidth = landscape ? 285 : 198;
  const fixedWidth = 7 + Number(showMatricule) * 22 + Number(showAffect) * 10 + Number(showBirth) * 23 + Number(showSex) * 10 + Number(showRepeater) * 10 + noteCount * (landscape ? 16 : 11) + Number(showAverage) * (landscape ? 18 : 14) + Number(showRank) * (landscape ? 14 : 10);
  const widthScale = Math.min(1, availableWidth * 0.65 / fixedWidth);
  const columnWidth = (mm: number) => `${mm * widthScale}mm`;
  const noteWidth = columnWidth(landscape ? 16 : 11);
  const customPageCapacity = 30;
  // Au primaire, privilégier des cases suffisamment hautes pour écrire
  // les notes à la main plutôt qu'une feuille compacte illisible.
  // Exemple : 40 élèves -> 20 au recto + 20 au verso.
  // Au-delà de 56 élèves, une feuille supplémentaire est préférable à des
  // lignes trop écrasées. Le secondaire garde sa pagination historique.
  const primaryComfortableRows = 24;
  const primaryMaximumRows = 28;
  const primaryPageCount = Math.max(
    1,
    Math.ceil(printedStudents.length / primaryMaximumRows),
    printedStudents.length > primaryComfortableRows ? 2 : 1,
  );
  const studentsPerSheet = writingList
    ? writingPageSize(printedStudents.length)
    : primaryList
    ? Math.max(1, Math.ceil(printedStudents.length / primaryPageCount))
    : customized ? Math.max(1, Math.ceil(printedStudents.length / Math.max(1, Math.ceil(printedStudents.length / customPageCapacity))))
    : printedStudents.length > 45 && printedStudents.length <= 90
      ? Math.ceil(printedStudents.length / 2)
      : 45;

  // Répéter les identités dans chaque volet de matières, sans perdre d'élève ni de matière.
  const studentPages = Array.from(
    { length: Math.max(1, Math.ceil(printedStudents.length / studentsPerSheet)) },
    (_, pageIndex) => ({
      students: printedStudents.slice(pageIndex * studentsPerSheet, (pageIndex + 1) * studentsPerSheet),
      startIndex: pageIndex * studentsPerSheet,
    }),
  );
  const printedPages = subjectGroups.flatMap((subjects, groupIndex) =>
    studentPages.map(page => ({ ...page, subjects, groupIndex })));

  function updateStudent(id: string, patch: Partial<EditableStudent>) {
    setEditable((prev) => ({
      ...prev,
      [id]: {
        ...(prev[id] || { id }),
        id,
        ...patch,
      },
    }));
  }

  async function createMinimalStudent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data || !canEdit) return;

    const lastName = newStudentForm.last_name.replace(/\s+/g, " ").trim();
    const firstName = newStudentForm.first_name.replace(/\s+/g, " ").trim();
    const matricule = newStudentForm.matricule.replace(/\s+/g, " ").trim();
    const affectationValue = String(newStudentForm.is_affecte || "").trim();
    const boardingValue = String(newStudentForm.is_boarder || "").trim();

    if (!lastName || !firstName) {
      setNewStudentMsg("Le nom et le prénom sont obligatoires.");
      return;
    }
    setCreatingStudent(true);
    setNewStudentMsg(null);
    try {
      const res = await fetch("/api/admin/enrollments/assign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_and_assign",
          class_id: classId,
          last_name: lastName,
          first_name: firstName,
          matricule: matricule || null,
          is_affecte:
            affectationValue === "" ? null : affectationValue === "true",
          is_boarder:
            boardingValue === "" ? null : boardingValue === "true",
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok)
        throw new Error(json?.error || "Impossible d’inscrire l’élève.");

      setNewStudentForm({
        last_name: "",
        first_name: "",
        matricule: "",
        is_affecte: "",
        is_boarder: "",
      });
      setShowNewStudent(false);
      const chargesCreated =
        Number(json?.finance_sync?.inserted || 0) +
        Number(json?.finance_sync?.reactivated || 0) +
        Number(json?.finance_sync?.updated_amount || 0);
      const financeWarnings = Array.from(
        new Set([
          ...(Array.isArray(json?.finance_sync?.warnings)
            ? json.finance_sync.warnings
            : []),
          ...(Array.isArray(json?.finance_transfer?.warnings)
            ? json.finance_transfer.warnings
            : []),
        ]),
      ).filter(Boolean);
      const financeWarning =
        financeWarnings.length > 0
          ? ` Alerte finance : ${financeWarnings.join(" ")}`
          : "";
      setNewStudentMsg(
        `Élève inscrit dans la classe. ${chargesCreated} dette(s) générée(s) ou mise(s) à jour. La liste est à jour.${financeWarning}`,
      );
      await load();
    } catch (e: any) {
      setNewStudentMsg(e?.message || "Erreur pendant l’inscription.");
    } finally {
      setCreatingStudent(false);
    }
  }

  async function saveCorrections() {
    if (!data || !canEdit) return;
    setSaving(true);
    setSaveMsg(null);
    try {
      const originalEditable = cloneEditable(
        Array.isArray(data.students) ? data.students : [],
      );
      const updates = (Object.values(editable) as EditableStudent[])
        .filter((row) => editableStudentChanged(row, originalEditable[row.id]))
        .map((row) => ({
          student_id: row.id,
          first_name: row.first_name || null,
          last_name: row.last_name || null,
          matricule: row.matricule || null,
          gender: row.gender || null,
          birthdate: row.birthdate || null,
          birth_place: row.birth_place || null,
          parent_names: row.parent_names || null,
          parent_contact: row.parent_contact || null,
          nationality: row.nationality || null,
          is_repeater: row.is_repeater,
          lv2: row.lv2 || null,
          is_affecte: row.is_affecte,
          is_boarder: row.is_boarder,
          official_track_code: row.official_track_code || null,
        }));

      const decisionUpdates = students
        .filter(student => (decisionNumbers[student.id] || "").trim() !==
          (originalDecisionNumbers[student.id] || "").trim())
        .map(student => ({ student_id: student.id, value: (decisionNumbers[student.id] || "").trim() }));
      const decisionsOnly = updates.length === 0 && decisionUpdates.length > 0;
      const forceFinanceSync = updates.length === 0 && !decisionsOnly;
      const res = decisionsOnly ? null : await fetch(
        `/api/admin/classes/${encodeURIComponent(classId)}/roster`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            updates,
            force_finance_sync: forceFinanceSync,
            student_ids: forceFinanceSync
              ? students.map((student) => student.id)
              : undefined,
          }),
        },
      );
      const json = res ? await res.json().catch(() => ({})) : { ok: true, finance_sync: {} };
      if (res && !res.ok)
        throw new Error(
          json?.error || "Impossible d’enregistrer les corrections.",
        );

      if (decisionUpdates.length > 0) {
        const academicYear = String(data.class.academic_year || data.academic_year.code || "");
        const response = await fetch("/api/admin/notes/school-report-fields", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            class_id: classId, academic_year: academicYear,
            decisions: decisionUpdates,
          }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok || !payload.ok) {
          throw new Error("Numéros de décision non enregistrés : " +
            (payload.error || "Erreur du serveur.") +
            " Les corrections d'identité précédentes ont pu être enregistrées.");
        }
      }

      const financeSync = json?.finance_sync || {};
      const classMoves = Number(json?.class_moves || 0);
      const financeChanges =
        classMoves +
        Number(financeSync.inserted || 0) +
        Number(financeSync.reactivated || 0) +
        Number(financeSync.cancelled || 0) +
        Number(financeSync.settledPaid || 0) +
        Number(financeSync.updatedAmount || 0) +
        Number(financeSync.retargeted || 0);
      const warnings = Array.isArray(json?.finance_warnings)
        ? json.finance_warnings
        : [];

      setSaveMsg(
        [
          updates.length > 0
            ? `Corrections enregistrées (${updates.length} élève(s)). La liste PDF est à jour.`
            : decisionsOnly
              ? "Numéros de décision d'affectation enregistrés (" + decisionUpdates.length + " élève(s))."
              : "Aucune modification d’identité détectée. La finance de la classe a été resynchronisée.",
          classMoves > 0
            ? `${classMoves} élève(s) transféré(s) vers la classe correspondant à la nouvelle série ; les encaissements et reçus existants ont été conservés.`
            : null,
          financeChanges > 0
            ? `Finance synchronisée : ${Number(financeSync.inserted || 0)} dette(s) créée(s), ${Number(financeSync.retargeted || 0)} dette(s) adaptée(s) au nouveau statut, ${Number(financeSync.reactivated || 0)} réactivée(s), ${Number(financeSync.updatedAmount || 0)} montant(s) restauré(s), ${Number(financeSync.cancelled || 0)} annulée(s), ${Number(financeSync.settledPaid || 0)} dette(s) soldée(s) automatiquement.`
            : "Finance vérifiée : aucune dette à ajuster.",
          Number(financeSync.skippedPaid || 0) > 0
            ? `${Number(financeSync.skippedPaid || 0)} dette(s) déjà encaissée(s) conservée(s).`
            : null,
          warnings.length > 0 ? `Alerte finance : ${warnings[0]}` : null,
        ]
          .filter(Boolean)
          .join(" "),
      );
      await load();
    } catch (e: any) {
      setSaveMsg(e?.message || "Erreur d’enregistrement.");
    } finally {
      setSaving(false);
    }
  }

  async function saveDirectArabicStudent(student: StudentRow) {
    // Les élèves pédagogiquement liés au français ne doivent jamais pouvoir
    // être modifiés depuis la liste arabe : seul le dossier directement inscrit
    // à cette classe est éditable ici.
    if (!arabicList || !data?.can_edit_direct_student_identity ||
        student.pedagogical_link !== false || savingDirectIdentityId) return;
    const row = editable[student.id];
    if (!row) return;
    const patch: Record<string, string | null> = {};
    const fields = [
      "first_name", "last_name", "matricule", "birthdate", "birth_place",
      "nationality", "gender", "parent_names", "parent_contact",
    ] as const;
    for (const field of fields) {
      const next = String(row[field] ?? "").trim();
      const prior = String(student[field] ?? "").trim();
      if (next !== prior) patch[field] = next || null;
    }
    if (!Object.keys(patch).length) {
      setDirectIdentityMessage("Aucune modification détectée pour " + student.full_name + ".");
      return;
    }
    setSavingDirectIdentityId(student.id);
    setDirectIdentityMessage(null);
    try {
      const response = await fetch(`/api/admin/students/${encodeURIComponent(student.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result?.item?.id) {
        throw new Error(result?.error || "Impossible d'enregistrer la fiche.");
      }
      await load();
      setDirectIdentityMessage("Fiche de " + student.full_name + " enregistrée et vérifiée.");
    } catch (error) {
      setDirectIdentityMessage(error instanceof Error ? error.message : "Erreur d'enregistrement.");
    } finally {
      setSavingDirectIdentityId(null);
    }
  }

  async function saveArabicNames() {
    if (!data?.can_edit_arabic_names || !arabicList || savingArabicNames) return;
    const updates = data.students.flatMap((student) => {
      const name = String(arabicNameEdits[student.id] ?? student.full_name_ar ?? "").trim();
      if (!isValidWrittenArabicName(name)) return [];
      if (name === String(student.full_name_ar || "").trim()) return [];
      return [{ student_id: student.id, full_name_ar: name || null }];
    });
    if (data.students.some((student) =>
      !isValidWrittenArabicName(String(arabicNameEdits[student.id] ?? student.full_name_ar ?? "").trim()))) {
      setArabicNameMessage("Saisissez les noms en caractères arabes (140 caractères maximum), ou laissez vide.");
      return;
    }
    if (!updates.length) {
      setArabicNameMessage("Aucune modification des noms arabes à enregistrer.");
      return;
    }
    setSavingArabicNames(true);
    setArabicNameMessage(null);
    try {
      const res = await fetch(`/api/admin/classes/${encodeURIComponent(classId)}/arabic-names`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ updates }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok || !result.ok) throw new Error(result.error || "Enregistrement des noms arabes impossible.");
      await load();
      setArabicNameMessage(`${result.updated} nom(s) arabe(s) enregistré(s) dans le dossier unique des élèves.`);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Erreur d'enregistrement.";
      setArabicNameMessage(message === "STUDENT_PROGRAM_LINK_STALE" || message === "student_outside_arabic_class"
        ? "La liste a changé. Rechargez-la avant de réessayer." : message);
    } finally {
      setSavingArabicNames(false);
    }
  }

  useEffect(() => {
    return () => { if (pdfLink) URL.revokeObjectURL(pdfLink.url); };
  }, [pdfLink]);

  useEffect(() => {
    setPdfLink(null);
  }, [classId, data, editable, documentType, noteCount, showAverage, showRank, showMatricule, showAffect, showBirth, showSex, showRepeater, printOrientation, educatorName, customEducatorName, resultsMode, resultPeriodId, resultTrack, termResults, seriesFilter, resultColors]);

  function printPdf() {
    if (blockResultsPrint) return;
    setPdfError("");
    try {
      // Keep the native print call in the original user gesture (mobile browsers).
      if (typeof window.print !== "function") throw Error("Impression non disponible.");
      window.print();
    } catch {
      setPdfError("L’impression directe est indisponible. Téléchargez le PDF ou ouvrez cette page dans Chrome.");
    }
  }

  async function downloadPdf() {
    if (!data || pdfBusy || blockResultsPrint) return;
    setPdfError("");
    setPdfBusy(true);
    setPdfLink(null);
    try {
      const root = document.querySelector(".class-list-print-root");
      if (!root) throw Error("La liste n’est pas encore chargée.");
      const tables = Array.from(root.querySelectorAll<HTMLTableElement>("table.roster-table"));
      if (!tables.length) throw Error("La liste n’est pas encore chargée.");
      const sections = subjectGroups.map((_, groupIndex) => {
        const groupTables = tables.filter(table => Number(table.dataset.subjectGroup || 0) === groupIndex);
        const table = groupTables[0];
        if (!table) throw Error("Volet de matières incomplet.");
        const columns = Array.from(table.querySelectorAll("thead th")).map(th => ({
          label: (th.textContent || "").trim(),
          kind: Array.from(th.classList).find(name => name.startsWith("col-")) || "",
        }));
        const studentRows = groupTables.flatMap(table => Array.from(table.querySelectorAll<HTMLTableRowElement>("tbody tr")))
          .filter(row => row.querySelector("td.col-name"));
        const rows = studentRows.map(row => Array.from(row.cells).map(cell =>
          cell.classList.contains("col-name") ? cell.dataset.fullName || cell.textContent?.trim() || "" : cell.textContent?.trim() || ""));
        const averageTones = studentRows.map(row => row.querySelector<HTMLElement>("td.col-average")?.dataset.averageTone || "");
        return { columns, rows, averageTones };
      });
      const { columns, rows, averageTones } = sections[0];
      const staff = Array.from(root.querySelectorAll(".staff-line > div")).map(el => (el as HTMLElement).innerText.trim().replace(/\s+/g, " ")).filter(Boolean);
      let logo: string | undefined;
      const img = root.querySelector<HTMLImageElement>(".school-logo");
      if (img?.complete && img.naturalWidth) {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = 150; canvas.height = 150;
          const context = canvas.getContext("2d");
          if (context) {
            const scale = Math.min(150 / img.naturalWidth, 150 / img.naturalHeight);
            const w = img.naturalWidth * scale, h = img.naturalHeight * scale;
            context.fillStyle = "#fff"; context.fillRect(0, 0, 150, 150);
            context.drawImage(img, (150 - w) / 2, (150 - h) / 2, w, h);
            logo = canvas.toDataURL("image/jpeg", 0.9);
          }
        } catch { /* Keep export usable even if the remote logo blocks canvas access. */ }
      }
      const { downloadClassListBlob } = await import("@/lib/class-list-download");
      const blob = await downloadClassListBlob({ school: data.institution.name, classLabel: printClassLabel + (wantsResults && resultPeriodLabel ? " — " + resultPeriodLabel : ""),
        year: academicYearLabel, staff, columns, rows, averageTones, landscape, logo, provisional: unified && documentType === "provisional",
         sections: sections.length > 1 ? sections : undefined, writing: writingList || primaryList });
      const name = (unified && documentType === "provisional" ? "liste-provisoire-" : "liste-classe-") + String(printClassLabel || "classe").replace(/[^a-zA-Z0-9_-]+/g, "-") + ".pdf";
      const url = URL.createObjectURL(blob);
      setPdfLink({ url, name });
      const link = document.createElement("a");
      link.href = url; link.download = name;
      document.body.appendChild(link); link.click(); link.remove();
    } catch (err) {
      console.error("[class-list/pdf]", err);
      setPdfError("Impossible de télécharger le PDF. Réessayez ou utilisez Imprimer.");
    } finally {
      setPdfBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-100 px-4 py-5 text-slate-950 print:bg-white print:p-0">
      <style jsx global>{`
        .primary-class-list .roster-table .col-no { width: 2.5%; }
        .primary-class-list .roster-table .col-matricule { width: 8%; }
        .primary-class-list .roster-table .col-name { width: 22%; }
        .primary-class-list .roster-table .col-affect { width: 3.5%; }
        .primary-class-list .roster-table .col-date { width: 9%; }
        .primary-class-list .roster-table .col-sex, .primary-class-list .roster-table .col-red { width: 3%; }
        .primary-class-list .roster-table .col-note { width: auto; }
        .primary-class-list .roster-table .col-average, .primary-class-list .roster-table .col-rank { width: 6%; text-align: center; }
        .arabic-class-list .roster-table .col-average, .arabic-class-list .roster-table .col-rank { width: 6%; text-align: center; }
        .subject-denominator { display: block; font-size: 8px; font-weight: normal; }
        .primary-subject-legend { font-size: 9px; line-height: 1.4; margin-top: 2mm; }
        /* A4 paysage uniquement pour les listes des classes du primaire.
           La règle @page sans nom est aussi reconnue par Chrome Android.
           Secondaire et maternelle conservent strictement A4 portrait. */
        @page {
          size: ${landscape ? "A4 landscape" : "A4 portrait"};
          margin: ${landscape || customized ? "6mm" : "8mm"};
        }

        .class-list-sheet {
          width: 100%;
          max-width: 1088px;
          margin: 0 auto;
          background: white;
          color: #111827;
          border: 1px solid #cbd5e1;
          box-shadow: 0 20px 60px rgba(15, 23, 42, 0.12);
          padding: 14px 18px 18px;
          font-family: Arial, Helvetica, sans-serif;
          overflow: hidden;
          position: relative;
          isolation: isolate;
        }

        .class-list-watermark {
          position: absolute;
          left: 32%;
          top: 50%;
          width: min(40%, 340px);
          max-height: 90%;
          transform: translate(-50%, -50%);
          object-fit: contain;
          opacity: 0.12;
          filter: grayscale(0.08) saturate(0.9);
          pointer-events: none;
          user-select: none;
          z-index: 0;
        }

        .class-list-roster-region {
          position: relative;
          isolation: isolate;
        }

        .class-list-sheet + .class-list-sheet { margin-top: 24px; }

        .official-header {
          display: grid;
          grid-template-columns: minmax(0, 1fr) auto;
          gap: 10px;
          align-items: start;
          margin-bottom: 10px;
        }

        .school-block {
          display: flex;
          gap: 9px;
          align-items: flex-start;
          min-width: 0;
        }

        /* EPC's long institutional name must never collide with class/year
           metadata, including the narrow on-phone preview. */
        .epc-dimbokro-class-list .official-header {
          grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr);
        }
        .epc-dimbokro-class-list .school-block > div,
        .epc-dimbokro-class-list .right-meta {
          min-width: 0;
          max-width: 100%;
        }
        .epc-dimbokro-class-list .right-meta {
          overflow-wrap: anywhere;
          white-space: normal;
        }
        @media screen and (max-width: 640px) {
          .epc-dimbokro-class-list .official-header {
            grid-template-columns: minmax(0, 1fr);
          }
          .epc-dimbokro-class-list .right-meta {
            grid-column: 1;
            grid-row: 2;
            text-align: left;
          }
          .epc-dimbokro-class-list .class-list-title-block {
            grid-row: 3;
          }
        }

        .school-logo {
          width: 52px;
          height: 52px;
          object-fit: contain;
          flex: 0 0 auto;
        }

        .school-name {
          max-width: 100%;
          font-size: 14px;
          font-weight: 900;
          line-height: 1.1;
          text-transform: uppercase;
          overflow-wrap: anywhere;
        }

        .school-meta,
        .right-meta,
        .staff-meta {
          font-size: 9.8px;
          line-height: 1.25;
        }

        .class-list-title-block {
          grid-column: 1 / -1;
          grid-row: 2;
          text-align: center;
        }

        .list-title {
          display: inline-flex;
          max-width: 100%;
          justify-content: center;
          border: 2px solid #334155;
          padding: 7px 10px;
          font-size: 18px;
          font-weight: 900;
          letter-spacing: 0.02em;
          text-transform: uppercase;
          white-space: normal;
        }

        .right-meta {
          text-align: right;
          font-size: 11px;
          font-weight: 800;
          line-height: 1.28;
        }

        .right-meta .year-line,
        .right-meta .class-line {
          display: block;
          white-space: normal;
          overflow-wrap: anywhere;
        }

        .staff-line {
          display: grid;
          grid-template-columns: 1fr 1fr 1fr;
          gap: 8px;
          margin: 8px 0 9px;
          border: 1px solid #94a3b8;
          background: #f8fafc;
          padding: 5px 7px;
          font-size: 10.4px;
        }

        .staff-line strong {
          font-weight: 900;
        }

        .roster-table {
          position: relative;
          z-index: 1;
          width: 100%;
          border-collapse: collapse;
          table-layout: fixed;
          border: 1px solid #475569;
          font-size: 10.5px;
        }

        .roster-table th,
        .roster-table td {
          border: 1px solid #475569;
          box-sizing: border-box;
          padding: 5px 3px;
          vertical-align: middle;
          line-height: 1.12;
        }

        .roster-table thead th {
          background: #e5e7eb;
          text-align: center;
          font-weight: 900;
        }

        .roster-table tbody tr:nth-child(even) td {
          background: transparent;
        }

        .roster-table .col-no { width: 3%; text-align: center; }
        .roster-table .col-matricule { width: 11.5%; white-space: nowrap; }
        .roster-table .col-name {
          width: 40.5%; font-weight: 700; white-space: nowrap;
          overflow-wrap: break-word; word-break: normal;
        }
        .roster-table .col-affect { width: 5%; text-align: center; }
        .roster-table .col-date { width: 11.6%; white-space: nowrap; text-align: center; }
        .roster-table .col-sex, .roster-table .col-red { width: 5%; text-align: center; }
        .roster-table .col-note { width: 4.6%; text-align: center; white-space: nowrap; }

        .custom-class-list .class-list-sheet { box-sizing: border-box; max-width: ${landscape ? "1123px" : "794px"}; }
        .custom-class-list .roster-table .col-no { width: ${columnWidth(7)}; }
        .custom-class-list .roster-table .col-matricule { width: ${columnWidth(22)}; white-space: normal; overflow-wrap: anywhere; }
        .custom-class-list .roster-table .col-affect, .custom-class-list .roster-table .col-sex, .custom-class-list .roster-table .col-red { width: ${columnWidth(10)}; }
        .custom-class-list .roster-table .col-date { width: ${columnWidth(23)}; white-space: normal; }
        .custom-class-list .roster-table .col-name { width: auto; white-space: normal; overflow-wrap: anywhere; }
        .custom-class-list .roster-table .col-note { width: ${noteWidth}; }
        .custom-class-list .roster-table .col-average { width: ${columnWidth(landscape ? 18 : 14)}; text-align: center; }
        .custom-class-list .roster-table .col-rank { width: ${columnWidth(landscape ? 14 : 10)}; text-align: center; }
        @media screen and (max-width: 800px) {
          .custom-class-list { overflow-x: auto; }
          .custom-class-list .class-list-sheet { min-width: ${landscape ? "1050px" : "750px"}; }
        }
        @media print {
          body .class-list-print-root.custom-class-list .official-header { gap: 1mm 3mm !important; margin-bottom: 1mm !important; }
          body .class-list-print-root.custom-class-list .school-logo { width: 10mm !important; height: 10mm !important; }
          body .class-list-print-root.custom-class-list .school-meta { font-size: 9px !important; line-height: 1.15 !important; }
          body .class-list-print-root.custom-class-list .list-title { font-size: 13px !important; padding: 0.7mm 2mm !important; }
          body .class-list-print-root.custom-class-list .staff-line { margin: 1mm 0 1.5mm !important; padding: 0.7mm 1mm !important; font-size: 9px !important; }
          body .class-list-print-root.custom-class-list .roster-table thead th { height: 6mm !important; font-size: 9px !important; white-space: normal !important; padding: 0.2mm !important; }
          body .class-list-print-root.custom-class-list .roster-table tbody tr { height: ${landscape ? "4.5mm" : "6.5mm"} !important; }
          body .class-list-print-root.custom-class-list .roster-table tbody td { padding: 0.25mm 0.5mm !important; }
          body .class-list-print-root.custom-class-list .roster-table tbody .col-name { white-space: normal !important; overflow-wrap: anywhere !important; font-size: 12px !important; line-height: 1.1 !important; }
          body .class-list-print-root.custom-class-list .roster-table tbody .col-matricule { white-space: normal !important; overflow-wrap: anywhere !important; font-size: 10px !important; }
          body .class-list-print-root.custom-class-list .sheet-footer { margin-top: 1.5mm !important; padding-top: 0.7mm !important; }
        }

        .class-list-print-root .roster-table td[data-average-tone="pass"] { background: #dcfce7 !important; color: #166534 !important; font-weight: 600; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
        .class-list-print-root .roster-table td[data-average-tone="near"] { background: #fef3c7 !important; color: #92400e !important; font-weight: 600; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
        .class-list-print-root .roster-table td[data-average-tone="low"] { background: #fee2e2 !important; color: #991b1b !important; font-weight: 600; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
        .sheet-footer {
          display: grid;
          grid-template-columns: 1fr 1.45fr 1fr;
          align-items: end;
          gap: 12px;
          margin-top: 9px;
          padding-top: 5px;
          border-top: 1px solid #cbd5e1;
          font-size: 9.6px;
          color: #334155;
        }

        .export-brand-footer {
          text-align: center;
          line-height: 1.25;
        }

        .export-brand-site {
          font-size: 10.4px;
          font-weight: 900;
          letter-spacing: 0.05em;
          text-transform: uppercase;
          color: #0f172a;
        }

        .export-brand-slogan {
          margin-top: 1px;
          font-size: 9.3px;
          font-weight: 700;
          color: #475569;
        }

        .footer-right {
          text-align: right;
        }

      `}</style>

      <div className="screen-toolbar mx-auto mb-4 flex max-w-6xl flex-col gap-3 rounded-2xl border bg-white p-4 shadow-sm lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="text-lg font-semibold">
            {arabicList ? "قائمة التلاميذ (Liste de classe imprimable)" : "Liste de classe imprimable"}
          </div>
          <div className="text-sm text-slate-600">
            Vérifiez l’éducateur et les informations d’identité utiles, puis
            exportez en PDF. {primaryList ? "Les colonnes portent les matières de la classe pour la saisie des notes sur papier."
              : "Les notes restent vierges ; les résultats peuvent être préremplis ou complétés sur papier."}
          </div>
        </div>

        <div className="grid gap-2 sm:grid-cols-2 lg:min-w-[520px]">
          <label className="text-xs font-medium text-slate-600">
            Éducateur de niveau
            <select
              value={educatorName}
              onChange={(e) => {
                setEducatorName(e.target.value);
                setCustomEducatorName("");
              }}
              className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
            >
              <option value="">À renseigner</option>
              {(data?.staff?.educators || []).map((educator) => {
                const label = personLabel(educator);
                return (
                  <option key={educator.id} value={label}>
                    {label}
                  </option>
                );
              })}
            </select>
          </label>
          <label className="text-xs font-medium text-slate-600">
            Saisie manuelle si besoin
            <input
              value={customEducatorName}
              onChange={(e) => setCustomEducatorName(e.target.value)}
              placeholder="Nom de l’éducateur"
              className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
            />
          </label>
        </div>

        <div className="flex flex-wrap gap-2">
          {canEdit ? (
            <button
              type="button"
              onClick={() => setShowNewStudent((v) => !v)}
              disabled={loading || !!error || !data}
              className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              Inscrire un élève
            </button>
          ) : null}
          {(canEdit || canCorrectArabicOnlyPupils) ? (
            <button
              type="button"
              onClick={() => {
                if (canCorrectArabicOnlyPupils) {
                  // Le bouton attendu ouvre l'éditeur sécurisé des seuls
                  // élèves inscrits directement en arabe, pas le roster mixte.
                  setShowCorrections(false);
                  setDirectIdentityMessage(null);
                  setShowDirectArabicIdentities((value) => !value);
                } else {
                  setShowDirectArabicIdentities(false);
                  setShowCorrections((value) => !value);
                }
              }}
              disabled={loading || !!error || !data}
              aria-expanded={canCorrectArabicOnlyPupils ? showDirectArabicIdentities : showCorrections}
              aria-controls={canCorrectArabicOnlyPupils ? "arabic-direct-student-identities" : undefined}
              className="rounded-xl border border-emerald-400 px-4 py-2 text-sm font-semibold hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-60"
            >
              Corriger les champs
            </button>
          ) : null}
          {arabicList && data?.can_edit_arabic_names ? (
            <button
              type="button"
              onClick={() => {
                setArabicNameMessage(null);
                setShowArabicNames((value) => !value);
              }}
              aria-expanded={showArabicNames}
              aria-controls="arabic-name-corrections"
              disabled={loading || !!error}
              className="rounded-xl border px-4 py-2 text-sm font-medium hover:bg-slate-50 disabled:opacity-60"
            >
              تصحيح الأسماء (Corriger les noms en arabe)
            </button>
          ) : null}
          <a
            href="/admin/parents"
            className="rounded-xl border px-4 py-2 text-sm font-medium hover:bg-slate-50"
          >
            Retour
          </a>
          {!unified && <button
            type="button"
            onClick={printPdf}
            disabled={loading || !!error || !data || blockResultsPrint}
            className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            Exporter PDF
          </button>}
          {!unified && !arabicList && <button type="button" onClick={() => void downloadPdf()} disabled={loading || !!error || !data || pdfBusy || blockResultsPrint}
            className="rounded-xl bg-blue-700 px-4 py-2 text-sm font-semibold text-white shadow hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60">
            {pdfBusy ? "Création du PDF…" : "Télécharger PDF"}
          </button>}
        </div>
      </div>

      {(pdfError || pdfLink) && <div className="screen-toolbar mx-auto mb-4 max-w-6xl rounded-xl border bg-white p-3 text-sm" role="status">
        {pdfError && <p className="text-red-700">{pdfError}</p>}
        {pdfLink && <a href={pdfLink.url} download={pdfLink.name} className="font-semibold text-blue-700 underline">PDF prêt — télécharger à nouveau</a>}
      </div>}

      {data && writingList && <div className="screen-toolbar mx-auto mb-4 max-w-6xl rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-700">Format A4 paysage — cases agrandies pour écrire à la main. {subjectGroups.length > 1 ? `${subjectGroups.length} volets de matières avec la même numérotation des élèves.` : ""} Imprimez à taille réelle (100 %).</div>}
      {data && !unified && (
        <section className="screen-toolbar mx-auto mb-4 max-w-6xl rounded-2xl border bg-white p-4 shadow-sm">
          <div className="font-semibold text-slate-900">Résultats</div>
          <div className="mt-2 flex flex-wrap gap-5 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" checked={showAverage} onChange={e => setShowAverage(e.target.checked)} /> Moyenne</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={showRank} onChange={e => setShowRank(e.target.checked)} /> Rang</label>
          </div>
          {resultControls}
        </section>
      )}
      {data && unified ? (
        <section className="screen-toolbar mx-auto mb-4 max-w-6xl rounded-2xl border bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-semibold text-slate-900">Configuration de la liste PDF</div>
              <p className="mt-1 text-xs text-slate-600">Composez votre liste ; l’aperçu ci-dessous se met à jour immédiatement.</p>
            </div>
            <button type="button" onClick={resetPrintSettings} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">Rétablir les paramètres classiques</button>
          </div>
          <fieldset className="mt-4 rounded-xl border border-slate-200 p-3">
            <legend className="px-1 text-sm font-semibold">Type de document</legend>
            <div className="flex flex-wrap gap-2">
              {([["provisional", "Liste provisoire"], ["class-list", "Liste de classe"]] as const).map(([value, label]) => (
                <label key={value} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold ${documentType === value ? "border-emerald-600 bg-emerald-50 text-emerald-900" : "border-slate-300 bg-white text-slate-700"}`}>
                  <input type="radio" name="document-type" checked={documentType === value} onChange={() => setDocumentType(value)} />{label}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="mt-3 rounded-xl border border-slate-200 p-3">
            <legend className="px-1 text-sm font-semibold">Informations des élèves</legend>
            <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3 lg:grid-cols-5">
              {([
                ["Matricule", showMatricule, setShowMatricule],
                ["Affectation", showAffect, setShowAffect],
                ["Date de naissance", showBirth, setShowBirth],
                ["Sexe", showSex, setShowSex],
                ["Redoublant", showRepeater, setShowRepeater],
              ] as const).map(([label, checked, setChecked]) => <label key={label} className="flex items-center gap-2"><input type="checkbox" checked={checked} onChange={e => setChecked(e.target.checked)} />{label}</label>)}
            </div>
          </fieldset>
          <fieldset className="mt-3 rounded-xl border border-slate-200 p-3">
            <legend className="px-1 text-sm font-semibold">Notes et résultats</legend>
            <div className="flex flex-wrap items-end gap-x-5 gap-y-3 text-sm">
              <label className="flex flex-col gap-1 font-medium">Nombre de notes
                <select value={noteCount} onChange={e => setNoteCount(Number(e.target.value))} className="rounded-lg border bg-white px-3 py-2">
                  {Array.from({length: 8}, (_, n) => <option key={n} value={n}>{n === 0 ? "Aucune note" : `${n} note${n > 1 ? "s" : ""}`}</option>)}
                </select>
              </label>
              <label className="flex items-center gap-2 py-2"><input type="checkbox" checked={showAverage} onChange={e => setShowAverage(e.target.checked)} /> Moyenne</label>
              <label className="flex items-center gap-2 py-2"><input type="checkbox" checked={showRank} onChange={e => setShowRank(e.target.checked)} /> Rang</label>
            </div>
            {seriesControls}
            {resultControls}
          </fieldset>
          <fieldset className="mt-3 rounded-xl border border-slate-200 p-3">
            <legend className="px-1 text-sm font-semibold">Format d’impression</legend>
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2"><input type="radio" name="paper-orientation" checked={printOrientation === "portrait"} onChange={() => setPrintOrientation("portrait")} />Portrait</label>
              <label className="flex items-center gap-2"><input type="radio" name="paper-orientation" checked={printOrientation === "landscape"} onChange={() => setPrintOrientation("landscape")} />Paysage</label>
            </div>
          </fieldset>
          <p className="mt-3 text-xs text-slate-600">Les colonnes de notes restent à compléter à la main. Les noms et le numéro d’ordre restent toujours visibles. Les préférences sont mémorisées sur cet appareil pour cet établissement. Le recto verso se choisit dans les réglages de l’imprimante.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={printPdf} disabled={loading || !!error || pdfBusy || blockResultsPrint} className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">Imprimer la liste</button>
            <button type="button" onClick={() => void downloadPdf()} disabled={loading || !!error || pdfBusy || blockResultsPrint} className="rounded-xl bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{pdfBusy ? "Création du PDF…" : "Télécharger le PDF"}</button>
          </div>
        </section>
      ) : null}

      {newStudentMsg ? (
        <div className="screen-toolbar mx-auto mb-4 max-w-6xl rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sm font-semibold text-sky-900 shadow-sm">
          {newStudentMsg}
        </div>
      ) : null}

      {showNewStudent && data && canEdit ? (
        <form
          onSubmit={createMinimalStudent}
          className="screen-toolbar mx-auto mb-4 max-w-6xl rounded-2xl border bg-white p-4 shadow-sm"
        >
          <div className="mb-3">
            <div className="font-semibold">
              Inscription rapide dans cette classe
            </div>
            <div className="text-sm text-slate-600">
              Saisissez l’identité de l’élève. Les statuts Affecté/Non affecté
              et Interne/Externe sont facultatifs et servent uniquement aux
              établissements qui utilisent les règles financières associées.
            </div>
          </div>
          <div className="grid gap-3 md:grid-cols-[1fr_1fr_0.8fr_0.75fr_0.75fr_auto] md:items-end">
            <label className="text-sm font-medium text-slate-700">
              Nom
              <input
                value={newStudentForm.last_name}
                onChange={(e) =>
                  setNewStudentForm((prev) => ({
                    ...prev,
                    last_name: e.target.value,
                  }))
                }
                required
                placeholder="Ex. KOUADIO"
                className="mt-1 w-full rounded-xl border px-3 py-2 text-sm uppercase"
              />
            </label>
            <label className="text-sm font-medium text-slate-700">
              Prénom(s)
              <input
                value={newStudentForm.first_name}
                onChange={(e) =>
                  setNewStudentForm((prev) => ({
                    ...prev,
                    first_name: e.target.value,
                  }))
                }
                required
                placeholder="Ex. Ange Aristide"
                className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
              />
            </label>
            <label className="text-sm font-medium text-slate-700">
              Matricule
              <input
                value={newStudentForm.matricule}
                onChange={(e) =>
                  setNewStudentForm((prev) => ({
                    ...prev,
                    matricule: e.target.value,
                  }))
                }
                placeholder="Facultatif"
                className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
              />
            </label>
            <label className="text-sm font-medium text-slate-700">
              Affecté (facultatif)
              <select
                value={newStudentForm.is_affecte}
                onChange={(e) =>
                  setNewStudentForm((prev) => ({
                    ...prev,
                    is_affecte: e.target.value,
                  }))
                }
                className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
              >
                <option value="">Choisir</option>
                <option value="true">Affecté</option>
                <option value="false">Non affecté</option>
              </select>
            </label>
            <label className="text-sm font-medium text-slate-700">
              Internat (facultatif)
              <select
                value={newStudentForm.is_boarder}
                onChange={(e) =>
                  setNewStudentForm((prev) => ({
                    ...prev,
                    is_boarder: e.target.value,
                  }))
                }
                className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
              >
                <option value="">Choisir</option>
                <option value="true">Interne</option>
                <option value="false">EXT</option>
              </select>
            </label>
            <button
              type="submit"
              disabled={creatingStudent}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {creatingStudent ? "Inscription…" : "Inscrire"}
            </button>
          </div>
        </form>
      ) : null}

      {showCorrections && data && canEdit ? (
        <div className="screen-toolbar mx-auto mb-4 max-w-6xl rounded-2xl border bg-white p-4 shadow-sm">
          <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="font-semibold">
                Corrections rapides de la liste
              </div>
              <div className="text-sm text-slate-600">
                Ces corrections mettent à jour directement l’identité de l’élève
                et les informations utiles à la liste PDF. La série sert aux
                classes communes A1/A2 ; affectation et internat alimentent
                aussi le profil financier de l’élève.
              </div>
            </div>
            <button
              type="button"
              onClick={saveCorrections}
              disabled={saving}
              className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            >
              {saving ? "Enregistrement…" : "Enregistrer les corrections"}
            </button>
          </div>
          {saveMsg ? (
            <div className="mb-3 text-sm text-slate-700">{saveMsg}</div>
          ) : null}
          <div className="max-h-[420px] overflow-auto rounded-xl border">
            <table className="min-w-[1780px] text-sm">
              <thead className="sticky top-0 bg-slate-50">
                <tr>
                  <th className="px-3 py-2 text-left">Nom</th>
                  <th className="px-3 py-2 text-left">Prénom(s)</th>
                  <th className="px-3 py-2 text-left">Matricule</th>
                  <th className="px-3 py-2 text-left">Série</th>
                  <th className="px-3 py-2 text-left">Affecté</th>
                  <th className="px-3 py-2 text-left">N° décision d'affectation</th>
                  <th className="px-3 py-2 text-left">Internat</th>
                  <th className="px-3 py-2 text-left">Né(e) le</th>
                  <th className="px-3 py-2 text-left">Nom(s) parent(s) / tuteur(s)</th>
                  <th className="px-3 py-2 text-left">Contact parent / tuteur</th>
                  <th className="px-3 py-2 text-left">Sexe</th>
                  <th className="px-3 py-2 text-left">Red</th>
                  <th className="px-3 py-2 text-left">LV2</th>
                  <th className="px-3 py-2 text-left">Nat</th>
                </tr>
              </thead>
              <tbody>
                {students.filter(student => !student.pedagogical_link).map((student) => {
                  const row = editable[student.id] || { id: student.id };
                  return (
                    <tr key={student.id} className="border-t">
                      <td className="px-3 py-2">
                        <input
                          value={row.last_name || ""}
                          onChange={(e) =>
                            updateStudent(student.id, {
                              last_name: e.target.value.toUpperCase() || null,
                            })
                          }
                          placeholder="Nom"
                          className="w-[170px] rounded-lg border px-2 py-1 font-medium uppercase"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          value={row.first_name || ""}
                          onChange={(e) =>
                            updateStudent(student.id, {
                              first_name: e.target.value || null,
                            })
                          }
                          placeholder="Prénom(s)"
                          className="w-[210px] rounded-lg border px-2 py-1"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          value={row.matricule || ""}
                          onChange={(e) =>
                            updateStudent(student.id, {
                              matricule: e.target.value.toUpperCase() || null,
                            })
                          }
                          placeholder="Matricule"
                          className="w-[125px] rounded-lg border px-2 py-1 uppercase"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <select
                          value={row.official_track_code || ""}
                          onChange={(e) =>
                            updateStudent(student.id, {
                              official_track_code: e.target.value || null,
                            })
                          }
                          className="w-[110px] rounded-lg border px-2 py-1"
                        >
                          {STUDENT_SERIES_OPTIONS.map((option) => (
                            <option
                              key={option.value || "empty"}
                              value={option.value}
                            >
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-3 py-2">
                        <select
                          value={
                            row.is_affecte === true
                              ? "true"
                              : row.is_affecte === false
                                ? "false"
                                : ""
                          }
                          onChange={(e) =>
                            updateStudent(student.id, {
                              is_affecte:
                                e.target.value === "true"
                                  ? true
                                  : e.target.value === "false"
                                    ? false
                                    : null,
                            })
                          }
                          className="w-[118px] rounded-lg border px-2 py-1"
                        >
                          <option value="">—</option>
                          <option value="true">Affecté</option>
                          <option value="false">Non affecté</option>
                        </select>
                      </td>
                      <td className="px-3 py-2">
                        <input
                          value={decisionNumbers[student.id] || ""}
                          onChange={e => setDecisionNumbers(prev => ({
                            ...prev, [student.id]: e.target.value,
                          }))}
                          maxLength={120}
                          disabled={row.is_affecte !== true}
                          placeholder={row.is_affecte === true ? "Facultatif" : "NÉANT"}
                          aria-label={"Numéro de décision d'affectation de " + student.full_name}
                          className="w-[190px] rounded-lg border px-2 py-1 disabled:bg-slate-100 disabled:text-slate-400"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <select
                          value={
                            row.is_boarder === true
                              ? "true"
                              : row.is_boarder === false
                                ? "false"
                                : ""
                          }
                          onChange={(e) =>
                            updateStudent(student.id, {
                              is_boarder:
                                e.target.value === "true"
                                  ? true
                                  : e.target.value === "false"
                                    ? false
                                    : null,
                            })
                          }
                          className="w-[100px] rounded-lg border px-2 py-1"
                        >
                          <option value="">—</option>
                          <option value="true">Interne</option>
                          <option value="false">EXT</option>
                        </select>
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="date"
                          value={String(row.birthdate || "").slice(0, 10)}
                          onChange={(e) =>
                            updateStudent(student.id, {
                              birthdate: e.target.value || null,
                            })
                          }
                          className="w-[145px] rounded-lg border px-2 py-1"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          value={row.parent_names || ""}
                          onChange={(e) =>
                            updateStudent(student.id, {
                              parent_names: e.target.value || null,
                            })
                          }
                          placeholder="Facultatif"
                          aria-label="Nom(s) des parents ou tuteurs (facultatif)"
                          className="w-[220px] rounded-lg border px-2 py-1"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          value={row.parent_contact || ""}
                          onChange={(e) =>
                            updateStudent(student.id, {
                              parent_contact: e.target.value || null,
                            })
                          }
                          placeholder="Facultatif"
                          aria-label="Contact du parent ou tuteur (facultatif)"
                          className="w-[190px] rounded-lg border px-2 py-1"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <select
                          value={row.gender || ""}
                          onChange={(e) =>
                            updateStudent(student.id, {
                              gender: e.target.value || null,
                            })
                          }
                          className="w-[82px] rounded-lg border px-2 py-1"
                        >
                          <option value="">—</option>
                          <option value="M">M</option>
                          <option value="F">F</option>
                        </select>
                      </td>
                      <td className="px-3 py-2">
                        <select
                          value={
                            row.is_repeater === true
                              ? "true"
                              : row.is_repeater === false
                                ? "false"
                                : ""
                          }
                          onChange={(e) =>
                            updateStudent(student.id, {
                              is_repeater:
                                e.target.value === "true"
                                  ? true
                                  : e.target.value === "false"
                                    ? false
                                    : null,
                            })
                          }
                          className="w-[92px] rounded-lg border px-2 py-1"
                        >
                          <option value="">—</option>
                          <option value="true">Oui</option>
                          <option value="false">Non</option>
                        </select>
                      </td>
                      <td className="px-3 py-2">
                        <input
                          value={row.lv2 || ""}
                          onChange={(e) =>
                            updateStudent(student.id, {
                              lv2: e.target.value.toUpperCase() || null,
                            })
                          }
                          placeholder="ESP / ALL"
                          className="w-[96px] rounded-lg border px-2 py-1 uppercase"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          value={row.nationality || ""}
                          onChange={(e) =>
                            updateStudent(student.id, {
                              nationality: e.target.value || null,
                            })
                          }
                          placeholder="Ivoirienne"
                          className="w-[130px] rounded-lg border px-2 py-1"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {primaryList && <div className="primary-subject-legend">
              {noteColumns.length ? noteColumns.map(subject => `${subject.shortName} : ${subject.name}`).join(" · ")
                : "Aucune matière configurée pour cette classe."}
            </div>}
          </div>
        </div>
      ) : null}

      {showDirectArabicIdentities && arabicList && data?.can_edit_direct_student_identity ? (
        <section
          id="arabic-direct-student-identities"
          ref={directArabicPanel}
          aria-label="Renseignements personnels des élèves uniquement arabes"
          className="screen-toolbar mx-auto mb-4 max-w-6xl rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm"
        >
          <h2 className="mb-2 font-semibold">Fiches des élèves inscrits uniquement en arabe</h2>
          <p className="mb-3 text-sm text-slate-600">
            Saisissez ici les informations d’état civil. Les élèves liés à une classe
            française sont exclus de cet éditeur pour protéger leurs dossiers communs.
          </p>
          {students.filter((student) => student.pedagogical_link === false).map((student) => {
            const row = editable[student.id];
            if (!row) return null;
            return (
              <div key={student.id} className="mb-4 rounded-xl border p-3">
                <div className="mb-3 text-sm font-semibold">
                  {student.full_name_ar || student.full_name} — {student.full_name}
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <label className="text-sm">Nom
                    <input value={row.last_name || ""} onChange={(e) => updateStudent(student.id, { last_name: e.target.value || null })}
                      className="mt-1 w-full rounded-lg border px-3 py-2" />
                  </label>
                  <label className="text-sm">Prénom(s)
                    <input value={row.first_name || ""} onChange={(e) => updateStudent(student.id, { first_name: e.target.value || null })}
                      className="mt-1 w-full rounded-lg border px-3 py-2" />
                  </label>
                  <label className="text-sm">Matricule
                    <input value={row.matricule || ""} onChange={(e) => updateStudent(student.id, { matricule: e.target.value || null })}
                      className="mt-1 w-full rounded-lg border px-3 py-2" />
                  </label>
                  <label className="text-sm">Date de naissance
                    <input type="date" value={String(row.birthdate || "").slice(0, 10)}
                      onChange={(e) => updateStudent(student.id, { birthdate: e.target.value || null })}
                      className="mt-1 w-full rounded-lg border px-3 py-2" />
                  </label>
                  <label className="text-sm">Lieu de naissance
                    <input value={row.birth_place || ""} onChange={(e) => updateStudent(student.id, { birth_place: e.target.value || null })}
                      className="mt-1 w-full rounded-lg border px-3 py-2" />
                  </label>
                  <label className="text-sm">Nationalité
                    <input value={row.nationality || ""} onChange={(e) => updateStudent(student.id, { nationality: e.target.value || null })}
                      className="mt-1 w-full rounded-lg border px-3 py-2" />
                  </label>
                  <label className="text-sm">Sexe
                    <select value={row.gender || ""} onChange={(e) => updateStudent(student.id, { gender: e.target.value || null })}
                      className="mt-1 w-full rounded-lg border px-3 py-2">
                      <option value="">À renseigner</option><option value="F">Féminin</option><option value="M">Masculin</option>
                    </select>
                  </label>
                  <label className="text-sm">Parent ou responsable
                    <input value={row.parent_names || ""} onChange={(e) => updateStudent(student.id, { parent_names: e.target.value || null })}
                      className="mt-1 w-full rounded-lg border px-3 py-2" />
                  </label>
                  <label className="text-sm">Téléphone du responsable
                    <input value={row.parent_contact || ""} onChange={(e) => updateStudent(student.id, { parent_contact: e.target.value || null })}
                      className="mt-1 w-full rounded-lg border px-3 py-2" />
                  </label>
                </div>
                <button type="button" onClick={() => void saveDirectArabicStudent(student)}
                  disabled={savingDirectIdentityId !== null}
                  className="mt-3 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
                  {savingDirectIdentityId === student.id ? "Enregistrement…" : "Enregistrer cette fiche"}
                </button>
              </div>
            );
          })}
          {directIdentityMessage ? <p role="status" className="text-sm font-medium text-slate-700">{directIdentityMessage}</p> : null}
        </section>
      ) : null}

      {showArabicNames && arabicList && data?.can_edit_arabic_names ? (
        <section id="arabic-name-corrections" ref={arabicNamesPanel} aria-label="Correction des noms arabes"
          className="screen-toolbar mx-auto mb-4 max-w-6xl scroll-mt-24 rounded-2xl border bg-white p-4 shadow-sm">
          <div className="mb-3 font-semibold">الأسماء بالعربية — Orthographe arabe des élèves</div>
          <div className="mb-3 text-sm text-slate-600">
            Cette écriture est facultative. Elle ne change ni le matricule ni le nom officiel français.
            Sans écriture arabe enregistrée, le nom français reste imprimé.
          </div>
          <div className="max-h-[420px] overflow-auto">
            {students.map((student) => (
              <label key={student.id} className="flex flex-col gap-1 border-b py-2 sm:flex-row sm:items-center sm:justify-between">
                <span className="text-base font-medium">{formatTraditionalStudentName(student)}</span>
                <input
                  aria-label={`Nom en arabe de ${formatTraditionalStudentName(student)}`}
                  dir="rtl"
                  lang="ar"
                  value={arabicNameEdits[student.id] ?? ""}
                  onChange={(e) => setArabicNameEdits((previous) => ({ ...previous, [student.id]: e.target.value }))}
                  maxLength={140}
                  placeholder="الاسم واللقب"
                  className="arabic-student-input w-full rounded-lg border px-3 py-2 text-lg sm:w-[350px]"
                />
              </label>
            ))}
          </div>
          {arabicNameMessage ? <p role="status" className="mt-2 text-sm">{arabicNameMessage}</p> : null}
          <button type="button" onClick={() => void saveArabicNames()}
            disabled={savingArabicNames} className="mt-3 rounded-xl bg-slate-900 px-4 py-2 font-semibold text-white disabled:opacity-60">
            {savingArabicNames ? "Enregistrement…" : "Enregistrer les noms arabes"}
          </button>
        </section>
      ) : null}

      {loading ? (
        <div className="mx-auto max-w-6xl rounded-2xl border bg-white p-6 text-sm text-slate-600 shadow-sm">
          Chargement de la liste…
        </div>
      ) : error ? (
        <div className="mx-auto max-w-6xl rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700 shadow-sm">
          {error}
          <button type="button" onClick={() => void load()} className="ml-4 rounded-lg border border-red-300 px-3 py-2 font-semibold">
            Réessayer
          </button>
        </div>
      ) : data ? (
        <section data-unified-print={unified ? "true" : undefined} className={`class-list-print-root ${primaryList ? "primary-class-list" : ""} ${arabicList ? "arabic-class-list" : ""} ${customized ? "custom-class-list" : ""} ${writingList ? "writing-class-list" : ""} ${data.institution.code === "E020684" ? "epc-dimbokro-class-list" : ""}`}>
          {printedPages.map(({ students: pageStudents, startIndex, subjects: pageSubjects, groupIndex }, pageIndex) => (
          <article
            className={`class-list-sheet ${primaryList
              ? pageStudents.length > 24 ? "class-list-sheet-medium"
                : pageStudents.length > 20 ? "class-list-sheet-comfortable" : ""
              : pageStudents.length > 36 ? "class-list-sheet-dense" : ""}`}
            key={pageIndex}
          >
            {pageIndex === 0 && <header className="official-header">
              <div className="school-block">
                {data.institution.logo_url ? (
                  <img
                    src={data.institution.logo_url}
                    alt="Logo de l’établissement"
                    className="school-logo"
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                    }}
                  />
                ) : null}
                <div>
                  <div className="school-name">{data.institution.name}</div>
                  <div className="school-meta">
                    {data.institution.code ? (
                      <div>Code : {data.institution.code}</div>
                    ) : null}
                    {data.institution.phone ? (
                      <div>Tél : {data.institution.phone}</div>
                    ) : null}
                    {data.institution.email ? (
                      <div>E-mail : {data.institution.email}</div>
                    ) : null}
                    {data.institution.regional_direction ? (
                      <div>{data.institution.regional_direction}</div>
                    ) : null}
                  </div>
                </div>
              </div>

              <div className="class-list-title-block">
                <div className="list-title">
                  {arabicList ? "قائمة التلاميذ (Liste de classe) — " : unified && documentType === "provisional" ? "LISTE PROVISOIRE " : "LISTE DE CLASSE "}
                  {printClassLabel}{wantsResults && resultPeriodLabel ? " — " + resultPeriodLabel : ""}
                </div>
              </div>

              <div className="right-meta">
                <div>
                  {arabicList ? "عدد التلاميذ (Effectif) : " : ""}
                  {printedStudents.length} {arabicList ? "" : `Élève${printedStudents.length > 1 ? "s" : ""}`}
                </div>
                <span className="year-line">
                  {arabicList ? "السنة الدراسية (Année scolaire)" : "Année scolaire"}&nbsp;: {academicYearLabel}
                </span>
                <span className="class-line">
                  {arabicList ? "القسم (Classe)" : "Classe"}&nbsp;: {printClassLabel}
                </span>
              </div>
            </header>}

            {pageIndex === 0 && classEducationType !== "general_secondary" ? (
              <div className="mb-3 grid grid-cols-1 gap-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs sm:grid-cols-3 print:grid-cols-3 print:bg-white">
                <div>
                  <strong>Type d’enseignement :</strong> {classEducationTypeLabel}
                </div>
                <div>
                  <strong>Formation :</strong> {classFormationLabel}
                </div>
                <div>
                  <strong>Niveau de formation :</strong> {classFormationLevelLabel}
                </div>
              </div>
            ) : null}

            {pageIndex === 0 && <div className="staff-line">
              <div>
                <strong>{arabicList ? "الأستاذ (Enseignant) :" : primaryList ? "Instituteur :" : "Professeur principal :"}</strong> {headTeacherLabel}
              </div>
              <div>
                <strong>{arabicList ? "المربي (Éducateur) :" : "Éducateur de niveau :"}</strong> {selectedEducator}
              </div>
              <div>
                {data.institution.document_signatories != null
                  ? <DocumentDirectionSignatures inline signatories={data.institution.document_signatories} />
                  : <><strong>{classListHeadRoleLabel(data.institution)} :</strong>{" "}
                    {data.institution.head_name || "À renseigner"}</>}
              </div>
            </div>}

            {writingList && (pageIndex > 0 || subjectGroups.length > 1) && <div className="writing-page-context">
              {pageIndex > 0 && <>{data.institution.name} — {printClassLabel} — {academicYearLabel}{subjectGroups.length > 1 ? " — " : ""}</>}
              {subjectGroups.length > 1 && <>{arabicList ? "المجموعة (Volet)" : "Volet"} {groupIndex + 1}/{subjectGroups.length}</>}
            </div>}
            <div className="class-list-roster-region">
              {data.institution.logo_url ? (
                <img src={data.institution.logo_url} alt="" aria-hidden="true"
                  className="class-list-watermark" />
              ) : null}
            <table className="roster-table" data-subject-group={groupIndex}>
              <thead>
                <tr>
                  <th className="col-no">{arabicList ? "م" : "N°"}</th>
                  {(!unified || showMatricule) && <th className="col-matricule">{arabicList ? "الرقم (Mat.)" : "Matricule"}</th>}
                  <th className="col-name">{arabicList ? "الاسم واللقب (Nom et prénoms)" : "Nom et prénoms"}</th>
                  {(!unified || showAffect) && <th className="col-affect">Aff.</th>}
                  {(!unified || showBirth) && <th className="col-date">{arabicList ? "الميلاد (Né le)" : "Né(e) le"}</th>}
                  {(!unified || showSex) && <th className="col-sex">{arabicList ? "الجنس" : "Sexe"}</th>}
                  {(!unified || showRepeater) && <th className="col-red">{arabicList ? "إعادة" : "Red"}</th>}
                  {pageSubjects.map(subject => <th key={subject.id} className="col-note" data-subject-id={subject.id}
                    title={subject.name} style={primaryList ? { width: primaryNoteWidth(pageSubjects.length, Number(showAverage) + Number(showRank)) } : undefined}>
                    {arabicList && primaryList ? (
                      <span className="arabic-subject-heading" dir="rtl" lang="ar"
                        title={arabicClassListSubject(subject.name, subject.shortName).legend}>
                        {arabicClassListSubject(subject.name, subject.shortName).header}
                      </span>
                    ) : <span>{arabicList ? `علامة ${subject.shortName.replace(/[^0-9]/g, "") || subject.shortName}` : subject.shortName}</span>}
                    {primaryList && subject.denominator !== null && <small className="subject-denominator">/{subject.denominator}</small>}
                  </th>)}
                  {showAverage && <th className="col-average">MOY.</th>}
                  {showRank && <th className="col-rank">{mixedRanks ? "RANG / SÉRIE" : "RANG"}</th>}
                </tr>
              </thead>
              <tbody>
                {pageStudents.length === 0 ? (
                  <tr>
                    <td
                      colSpan={identityColumnCount + pageSubjects.length + Number(showAverage) + Number(showRank)}
                      className="py-8 text-center text-slate-500"
                    >
                      {arabicList ? "لا يوجد تلاميذ في هذا القسم (Aucun élève)" : "Aucun élève inscrit dans cette classe."}
                    </td>
                  </tr>
                ) : (
                  pageStudents.map((student, index) => (
                    <tr key={student.id}>
                      <td className="col-no">{startIndex + index + 1}</td>
                      {(!unified || showMatricule) && <td className="col-matricule">
                        {student.matricule || ""}
                      </td>}
                      <td className="col-name"
                        dir={arabicList && student.full_name_ar ? "rtl" : "ltr"}
                        lang={arabicList && student.full_name_ar ? "ar" : undefined}
                        title={arabicList && student.full_name_ar
                          ? `${student.full_name_ar} — ${formatTraditionalStudentName(student)}`
                          : formatTraditionalStudentName(student)}
                        data-full-name={formatTraditionalStudentName(student)}
                        data-last-name={student.last_name || ""}
                        data-first-name={student.first_name || ""}
                      >
                        {arabicList && student.full_name_ar
                          ? student.full_name_ar
                          : customized || writingList ? formatTraditionalStudentName(student) : fitClassListName({
                              fullName: formatTraditionalStudentName(student),
                              lastName: student.last_name, firstName: student.first_name,
                            }, primaryList ? 220 : 285, estimateClassListNameWidth).text}
                      </td>
                      {(!unified || showAffect) && <td className="col-affect">{affectationShort(student.is_affecte)}</td>}
                      {(!unified || showBirth) && <td className="col-date">{formatDateFR(student.birthdate)}</td>}
                      {(!unified || showSex) && <td className="col-sex">{sexShort(student.gender)}</td>}
                      {(!unified || showRepeater) && <td className="col-red">{student.is_repeater ? "R" : ""}</td>}
                      {pageSubjects.map(subject => <td key={subject.id} className="col-note"></td>)}
                      {showAverage && <td className="col-average" data-average-tone={resultsReady && resultColors ? rosterAverageTone(resultValues[student.id]) : undefined}>{formatRosterAverage(resultValues[student.id])}</td>}
                      {showRank && <td className="col-rank">{formatRosterRank(resultValues[student.id])}{mixedRanks && resultValues[student.id]?.rank != null && seriesChoices.includes(seriesById.get(student.id) || "") ? " " + (seriesById.get(student.id) || "").slice(-2) : ""}</td>}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
            </div>

            <footer className="sheet-footer">
              <div>
                {arabicList ? "بنات (Filles)" : "Filles"} : {printedGirls}
                &nbsp;|&nbsp; {arabicList ? "بنون (Garçons)" : "Garçons"} :{" "}
                {printedBoys}
              </div>
              <div className="export-brand-footer">
                {MON_CAHIER_EXPORT_SIGNATURE}
              </div>
              <div className="footer-right">{arabicList ? "الصفحة (Page)" : "Page"} {pageIndex + 1} / {printedPages.length}</div>
            </footer>
          </article>
          ))}
        </section>
      ) : null}
    </main>
  );
}
