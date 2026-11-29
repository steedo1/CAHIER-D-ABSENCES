"use client";
import { useSchoolNavigation } from "@/components/admin/SchoolNavigationProvider";
import { mustDeferBilingualAdminProvisioning } from "@/lib/school-director-scope";
import SchoolTeachingSignatoriesManager from "@/components/admin/SchoolTeachingSignatoriesManager";
import { isBilingualSchool } from "@/lib/school-student-programs";

import type React from "react";
import { useEffect, useMemo, useState } from "react";
import EducationTeachingContextFields, {
  type EducationTeachingContextValue,
} from "@/components/admin/EducationTeachingContextFields";
import EducationScopeFilter from "@/components/admin/EducationScopeFilter";
import type { EducationAvailableSubject } from "@/hooks/useEducationTeachingContext";
import type { EducationType } from "@/lib/education-organization";
import { canonicalEducatorLevel } from "@/lib/educator-level";
import StaffManager from "@/components/admin/StaffManager";
import PrimaryClassTeachersManager from "@/components/admin/PrimaryClassTeachersManager";
import TeacherDirectoryPrint from "@/components/admin/TeacherDirectoryPrint";
import { permanentWeeklyQuota, type PermanentCycle } from "@/lib/finance/payroll-permanents";
import {
  ALL_EDUCATION_TYPES,
  buildEducationScopeSearchParams,
  type EducationScopeValue,
} from "@/lib/education-scope";

function Input(p: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...p}
      className={
        "w-full rounded-lg border px-3 py-2 text-sm " + (p.className ?? "")
      }
    />
  );
}

function Select(p: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...p}
      className={
        "w-full rounded-lg border bg-white px-3 py-2 text-sm " +
        (p.className ?? "")
      }
    />
  );
}

function Button(p: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...p}
      className={
        "rounded-xl bg-emerald-600 text-white px-4 py-2 text-sm font-medium shadow " +
        (p.disabled ? "opacity-60" : "hover:bg-emerald-700 transition")
      }
    />
  );
}

function Help({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-3 rounded border border-amber-200 bg-amber-50 p-2 text-[12px] text-amber-800">
      {children}
    </div>
  );
}

type SubjectItem = { id: string; name: string; code?: string | null };

type ClassItem = {
  id: string;
  label: string;
  level: string | null;
  code?: string | null;
  academic_year?: string | null;
  education_type?: EducationType | null;
  formation_code?: string | null;
  formation_level_code?: string | null;
};

type TeacherRow = {
  id: string;
  display_name: string | null;
  email: string | null;
  phone: string | null;
};

type TeacherServiceClass = {
  id: string;
  name: string | null;
  level: string | null;
  academic_year?: string | null;
  education_type?: EducationType | null;
  formation_code?: string | null;
  formation_level_code?: string | null;
};

type TeacherServiceItem = {
  teacher: TeacherRow;
  subject: { id: string | null; label: string };
  classes: TeacherServiceClass[];
};

type TeacherPayrollRow = {
  profile_id: string;
  display_name: string | null;
  email: string | null;
  phone: string | null;
  employment_type: "vacataire" | "permanent";
  payroll_enabled: boolean;
  notes?: string | null;
  permanent_cycle?: PermanentCycle | null;
};

type AdminUserItem = {
  id: string;
  display_name: string;
  email: string | null;
  phone: string | null;
  role: string | null;
};

type CreateRole = "teacher" | "educator" | "admin" | "finance_manager" | "infirmier";
type EmploymentType = "vacataire" | "permanent";

function onlyDigits(v: string) {
  return String(v || "").replace(/\D+/g, "");
}

function phoneLooseEqual(
  a: string | null | undefined,
  b: string | null | undefined
) {
  const da = onlyDigits(a || "");
  const db = onlyDigits(b || "");
  if (!da || !db) return false;
  return da === db || da.endsWith(db) || db.endsWith(da);
}

function normalizeSubjectText(value: string | null | undefined) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .replace(/[^a-z0-9]+/g, "")
    .trim();
}

const SUBJECT_ALIAS_TO_CANONICAL: Record<string, string> = {
  math: "mathematiques",
  maths: "mathematiques",
  mathematique: "mathematiques",
  mathematiques: "mathematiques",

  francais: "francais",
  fr: "francais",
  french: "francais",

  anglais: "anglais",
  ang: "anglais",
  english: "anglais",

  allemand: "allemand",
  all: "allemand",
  allemandlv2: "allemand",

  espagnol: "espagnol",
  esp: "espagnol",
  espagnollv2: "espagnol",

  histoiregeographie: "histoiregeographie",
  histoiregeo: "histoiregeographie",
  histgeo: "histoiregeographie",
  hg: "histoiregeographie",
  hgeo: "histoiregeographie",
  histoire: "histoiregeographie",
  geographie: "histoiregeographie",

  physiquechimie: "physiquechimie",
  physique: "physiquechimie",
  chimie: "physiquechimie",
  pc: "physiquechimie",
  pch: "physiquechimie",

  svt: "svt",
  sciencenaturelle: "svt",
  sciencesnaturelles: "svt",
  sciencesdelavieetdelaterre: "svt",
  sciencesvieetterre: "svt",
  sciencevieetterre: "svt",

  eps: "eps",
  sport: "eps",
  educationphysique: "eps",
  educationphysiqueetsportive: "eps",

  edhc: "edhc",
  edh: "edhc",
  educationcivique: "edhc",
  educationauxdroitshumainsetalacitoyennete: "edhc",

  philosophie: "philosophie",
  philo: "philosophie",

  // ✅ Musique reste une discipline séparée.
  musique: "musique",
  music: "musique",
  educationmusicale: "musique",
  edmusicale: "musique",
  chant: "musique",

  // ✅ Arts plastiques / Dessin restent une discipline séparée de Musique.
  art: "artsplastiques",
  arts: "artsplastiques",
  artplastique: "artsplastiques",
  artplastiques: "artsplastiques",
  artsplastique: "artsplastiques",
  artsplastiques: "artsplastiques",
  dessin: "artsplastiques",
  dessins: "artsplastiques",
  educationartistique: "artsplastiques",
  artsvisuels: "artsplastiques",
};

function canonicalSubjectKey(value: string | null | undefined) {
  const raw = normalizeSubjectText(value);
  return SUBJECT_ALIAS_TO_CANONICAL[raw] || raw;
}

export default function UsersPage() {
  const navigation = useSchoolNavigation();
  const [authErr, setAuthErr] = useState(false);

  const [createRole, setCreateRole] = useState<CreateRole>("teacher");
  const restrictedDirectorPending = navigation
    ? mustDeferBilingualAdminProvisioning(navigation.settings, createRole)
    : false;

  const [tEmail, setTEmail] = useState("");
  const [tPhone, setTPhone] = useState("");
  const [tName, setTName] = useState("");
  const [tSubject, setTSubject] = useState("");
  const [tSubjectId, setTSubjectId] = useState("");
  const [tEmploymentType, setTEmploymentType] =
    useState<EmploymentType>("permanent");
  const [tPayrollEnabled, setTPayrollEnabled] = useState(true);
  const [tPermanentCycle, setTPermanentCycle] = useState<PermanentCycle | "">("");
  const [createEducationContext, setCreateEducationContext] =
    useState<EducationTeachingContextValue>({
      educationType: "general_secondary",
      formationCode: "",
      levelCode: "",
    });
  const [createContextSubjects, setCreateContextSubjects] = useState<
    EducationAvailableSubject[]
  >([]);

  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [classesForEducator, setClassesForEducator] = useState<ClassItem[]>([]);
  const [educatorLevel, setEducatorLevel] = useState("");
  const [educatorClassIds, setEducatorClassIds] = useState<string[]>([]);

  const [q, setQ] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<AdminUserItem[]>([]);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [rmMsg, setRmMsg] = useState<string | null>(null);

  const [teachersForAdd, setTeachersForAdd] = useState<TeacherRow[]>([]);
  const [teacherIdForAdd, setTeacherIdForAdd] = useState<string>("");
  const [newSubjectName, setNewSubjectName] = useState("");
  const [newSubjectId, setNewSubjectId] = useState("");
  const [addingSubject, setAddingSubject] = useState(false);
  const [addMsg, setAddMsg] = useState<string | null>(null);
  const [addEducationContext, setAddEducationContext] =
    useState<EducationTeachingContextValue>({
      educationType: "general_secondary",
      formationCode: "",
      levelCode: "",
    });
  const [addContextSubjects, setAddContextSubjects] = useState<
    EducationAvailableSubject[]
  >([]);

  const [servicesScope, setServicesScope] = useState<EducationScopeValue>({
    educationType: ALL_EDUCATION_TYPES,
    formationCode: "",
    levelCode: "",
    classId: "",
  });
  const [teacherServices, setTeacherServices] = useState<TeacherServiceItem[]>([]);
  const [servicesQuery, setServicesQuery] = useState("");
  const [servicesLoading, setServicesLoading] = useState(false);
  const [servicesError, setServicesError] = useState<string | null>(null);

  const [payrollTeachers, setPayrollTeachers] = useState<TeacherPayrollRow[]>(
    []
  );
  const [loadingPayrollTeachers, setLoadingPayrollTeachers] = useState(false);
  const [payrollTeacherId, setPayrollTeacherId] = useState("");
  const [payrollEmploymentType, setPayrollEmploymentType] =
    useState<EmploymentType>("permanent");
  const [payrollEnabled, setPayrollEnabled] = useState(true);
  const [payrollPermanentCycle, setPayrollPermanentCycle] = useState<PermanentCycle | "">("");
  const [payrollNotes, setPayrollNotes] = useState("");
  const [savingPayroll, setSavingPayroll] = useState(false);
  const [payrollMsg, setPayrollMsg] = useState<string | null>(null);

  const selectedPayrollTeacher = useMemo(
    () =>
      payrollTeachers.find((t) => t.profile_id === payrollTeacherId) || null,
    [payrollTeachers, payrollTeacherId]
  );

  const teacherServiceCount = useMemo(
    () => new Set(teacherServices.map((item) => item.teacher.id)).size,
    [teacherServices],
  );

  const createSubjectOptions = useMemo<SubjectItem[]>(() => {
    if (createEducationContext.educationType === "general_secondary") return subjects;
    const allowed = new Set(createContextSubjects.map((item) => item.subject_id));
    return subjects.filter((subject) => allowed.has(subject.id));
  }, [subjects, createContextSubjects, createEducationContext.educationType]);

  const addSubjectOptions = useMemo<SubjectItem[]>(() => {
    if (addEducationContext.educationType === "general_secondary") return subjects;
    const allowed = new Set(addContextSubjects.map((item) => item.subject_id));
    return subjects.filter((subject) => allowed.has(subject.id));
  }, [subjects, addContextSubjects, addEducationContext.educationType]);

  const educatorContextClasses = useMemo(() => {
    return classesForEducator.filter((classe) => {
      if (createEducationContext.educationType === "general_secondary") {
        return (
          (!classe.education_type ||
            classe.education_type === "general_secondary") &&
          !classe.formation_code
        );
      }
      const classLevel = classe.formation_level_code || classe.level || "";
      return (
        classe.education_type === createEducationContext.educationType &&
        String(classe.formation_code || "") ===
          createEducationContext.formationCode &&
        (!createEducationContext.levelCode ||
          classLevel === createEducationContext.levelCode)
      );
    });
  }, [classesForEducator, createEducationContext]);

  const educatorLevels = useMemo<string[]>(() => {
    const levels = Array.from(
      new Set<string>(
        educatorContextClasses
          .map((c) =>
            canonicalEducatorLevel(
              c.formation_level_code || c.level || "",
              createEducationContext.educationType,
            ),
          )
          .filter(Boolean),
      ),
    );

    return levels.sort((a, b) =>
      a.localeCompare(b, "fr", { numeric: true, sensitivity: "base" }),
    );
  }, [educatorContextClasses, createEducationContext.educationType]);

  const educatorClassesForLevel = useMemo(() => {
    const level = canonicalEducatorLevel(
      educatorLevel,
      createEducationContext.educationType,
    );
    if (!level) return [] as ClassItem[];

    return educatorContextClasses
      .filter(
        (c) =>
          canonicalEducatorLevel(
            c.formation_level_code || c.level || "",
            createEducationContext.educationType,
          ) === level,
      )
      .sort((a, b) =>
        String(a.label || "").localeCompare(String(b.label || ""), "fr", {
          numeric: true,
          sensitivity: "base",
        }),
      );
  }, [educatorContextClasses, educatorLevel, createEducationContext.educationType]);

  function findSubjectById(id: string | null | undefined) {
    if (!id) return null;
    return subjects.find((s) => s.id === id) || null;
  }

  function findSubjectByNameOrAlias(name: string | null | undefined) {
    const value = String(name || "").trim();
    if (!value) return null;

    const wantedCanonical = canonicalSubjectKey(value);
    const wantedRaw = normalizeSubjectText(value);

    return (
      subjects.find((s) => canonicalSubjectKey(s.name) === wantedCanonical) ||
      subjects.find((s) => normalizeSubjectText(s.name) === wantedRaw) ||
      subjects.find((s) => normalizeSubjectText(s.code) === wantedRaw) ||
      null
    );
  }

  const matchedCreateSubject = useMemo(() => {
    return findSubjectById(tSubjectId) || findSubjectByNameOrAlias(tSubject);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subjects, tSubjectId, tSubject]);

  const matchedAddSubject = useMemo(() => {
    return (
      findSubjectById(newSubjectId) || findSubjectByNameOrAlias(newSubjectName)
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subjects, newSubjectId, newSubjectName]);

  useEffect(() => {
    void loadSubjects();
    void loadClassesForEducator();
    void loadTeachersForAdd();
    void loadPayrollTeachers();
  }, []);

  useEffect(() => {
    void loadTeacherServices();
    // Le chargement suit uniquement le périmètre. La recherche texte est lancée
    // par le bouton pour éviter une requête à chaque caractère saisi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    servicesScope.educationType,
    servicesScope.formationCode,
    servicesScope.levelCode,
    servicesScope.classId,
  ]);

  useEffect(() => {
    setEducatorClassIds([]);
  }, [educatorLevel]);

  useEffect(() => {
    if (
      createRole === "educator" &&
      createEducationContext.educationType !== "general_secondary"
    ) {
      setEducatorLevel(createEducationContext.levelCode || "");
    }
  }, [createRole, createEducationContext]);

  useEffect(() => {
    if (!selectedPayrollTeacher) return;
    setPayrollEmploymentType(selectedPayrollTeacher.employment_type);
    setPayrollPermanentCycle(selectedPayrollTeacher.permanent_cycle || "");
    setPayrollEnabled(!!selectedPayrollTeacher.payroll_enabled);
    setPayrollNotes(selectedPayrollTeacher.notes || "");
  }, [selectedPayrollTeacher]);

  async function loadSubjects() {
    try {
      const r = await fetch("/api/admin/subjects", { cache: "no-store" });
      if (r.status === 401) {
        setAuthErr(true);
        return;
      }
      const j = await r.json().catch(() => ({}));
      const rows = Array.isArray(j.items) ? j.items : [];
      setSubjects(
        rows
          .map((s: any) => ({
            id: String(s.id),
            name: String(s.name || s.custom_name || "Discipline"),
            code: s.code ? String(s.code) : null,
          }))
          .filter((s: SubjectItem) => !!s.id && !!s.name)
      );
    } catch {
      setMsg("Impossible de charger les disciplines.");
    }
  }

  async function loadClassesForEducator() {
    try {
      const r = await fetch("/api/admin/classes?limit=999", {
        cache: "no-store",
      });
      if (r.status === 401) {
        setAuthErr(true);
        return;
      }

      const j = await r.json().catch(() => ({}));
      const rows = Array.isArray(j.items) ? j.items : [];
      setClassesForEducator(
        rows
          .map((c: any) => ({
            id: String(c.id || ""),
            label: String(c.label || c.name || c.code || "Classe"),
            level: c.level ? String(c.level) : null,
            code: c.code ? String(c.code) : null,
            academic_year: c.academic_year ? String(c.academic_year) : null,
            education_type: c.education_type || null,
            formation_code: c.formation_code || null,
            formation_level_code: c.formation_level_code || null,
          }))
          .filter((c: ClassItem) => !!c.id)
      );
    } catch {
      setMsg("Impossible de charger les classes pour l’éducateur.");
    }
  }

  function toggleEducatorClass(classId: string) {
    setEducatorClassIds((prev) =>
      prev.includes(classId)
        ? prev.filter((id) => id !== classId)
        : [...prev, classId]
    );
  }

  async function loadTeacherServices(queryOverride?: string) {
    setServicesLoading(true);
    setServicesError(null);
    try {
      const params = buildEducationScopeSearchParams(servicesScope);
      const query =
        typeof queryOverride === "string" ? queryOverride : servicesQuery;
      if (query.trim()) params.set("q", query.trim());

      const r = await fetch(
        `/api/admin/affectations/current?${params.toString()}`,
        { cache: "no-store" },
      );
      const j = await r.json().catch(() => ({}));

      if (r.status === 401) {
        setAuthErr(true);
        setTeacherServices([]);
        return;
      }
      if (!r.ok) {
        setServicesError(j?.error || "Impossible de charger les services enseignants.");
        setTeacherServices([]);
        return;
      }

      setTeacherServices(
        Array.isArray(j.items) ? (j.items as TeacherServiceItem[]) : [],
      );
    } catch (e: any) {
      setServicesError(
        e?.message || "Erreur de chargement des services enseignants.",
      );
      setTeacherServices([]);
    } finally {
      setServicesLoading(false);
    }
  }

  async function loadTeachersForAdd() {
    const r = await fetch("/api/admin/teachers/by-subject", {
      cache: "no-store",
    });
    if (r.status === 401) {
      setAuthErr(true);
      return;
    }
    const j = await r.json().catch(() => ({}));
    setTeachersForAdd(j.items || []);
  }

  async function loadPayrollTeachers(query?: string) {
    setLoadingPayrollTeachers(true);
    try {
      const qs = query?.trim()
        ? `?q=${encodeURIComponent(query.trim())}`
        : "";
      const r = await fetch(`/api/admin/teachers/payroll-profile${qs}`, {
        cache: "no-store",
      });
      if (r.status === 401) {
        setAuthErr(true);
        setLoadingPayrollTeachers(false);
        return [] as TeacherPayrollRow[];
      }
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setPayrollMsg(j?.error || "Impossible de charger les fiches de paie.");
        setPayrollTeachers([]);
        setLoadingPayrollTeachers(false);
        return [] as TeacherPayrollRow[];
      }
      const items = (j.items || []) as TeacherPayrollRow[];
      setPayrollTeachers(items);
      return items;
    } catch (e: any) {
      setPayrollMsg(
        e?.message || "Erreur de chargement des fiches de paie."
      );
      setPayrollTeachers([]);
      return [] as TeacherPayrollRow[];
    } finally {
      setLoadingPayrollTeachers(false);
    }
  }

  async function upsertPayrollProfile(
    profileId: string,
    employmentType: EmploymentType,
    enabled: boolean,
    notes?: string,
    cycle?: PermanentCycle | "",
  ) {
    const r = await fetch("/api/admin/teachers/payroll-profile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        profile_id: profileId,
        employment_type: employmentType,
        payroll_enabled: enabled,
        notes: notes?.trim() || null,
        ...(employmentType === "permanent" && cycle !== undefined ? { permanent_cycle: cycle || null } : {}),
      }),
    });

    const j = await r.json().catch(() => ({}));

    if (r.status === 401) {
      setAuthErr(true);
      return { ok: false as const, error: "unauthorized" as const };
    }

    if (!r.ok) {
      return {
        ok: false as const,
        error:
          (j?.error as string) ||
          "Échec de la mise à jour de la fiche de paie.",
      };
    }

    return { ok: true as const, data: j };
  }

  async function applyPayrollProfileAfterCreate(opts: {
    phone: string;
    displayName: string;
    employmentType: EmploymentType;
    payrollEnabled: boolean;
    permanentCycle: PermanentCycle | "";
  }) {
    const rows = await loadPayrollTeachers(opts.phone);
    if (!Array.isArray(rows) || rows.length === 0) {
      return {
        ok: false as const,
        message: "Compte créé, mais fiche de paie à vérifier manuellement.",
      };
    }

    const exactPhone = rows.find((r) => phoneLooseEqual(r.phone, opts.phone));
    const exactName =
      !exactPhone && opts.displayName.trim()
        ? rows.find(
            (r) =>
              (r.display_name || "").trim().toLowerCase() ===
              opts.displayName.trim().toLowerCase()
          )
        : null;

    const target = exactPhone || exactName || rows[0];
    if (!target?.profile_id) {
      return {
        ok: false as const,
        message: "Compte créé, mais fiche de paie à vérifier manuellement.",
      };
    }

    const up = await upsertPayrollProfile(
      target.profile_id,
      opts.employmentType,
      opts.payrollEnabled,
      undefined,
      opts.permanentCycle || undefined,
    );

    if (!up.ok) {
      return {
        ok: false as const,
        message: "Compte créé, mais fiche de paie à vérifier manuellement.",
      };
    }

    await loadPayrollTeachers();
    return {
      ok: true as const,
      message: "Compte enseignant créé et fiche de paie initialisée.",
    };
  }

  async function createUser() {
    setSubmitting(true);
    setMsg(null);

    const rawRole = createRole;
    if (restrictedDirectorPending) {
      setSubmitting(false);
      setMsg("Création de directeurs français/arabe suspendue : les droits par enseignement ne sont pas encore sécurisés.");
      return;
    }
    const rawPhone = tPhone.trim();
    const rawName = tName.trim();
    const rawSubject = tSubject.trim();
    const rawEmploymentType = tEmploymentType;
    const rawPayrollEnabled = tPayrollEnabled;
    if (rawRole === "teacher" && createEducationContext.educationType === "general_secondary" && rawEmploymentType === "permanent" && rawPayrollEnabled && !tPermanentCycle) {
      setSubmitting(false);
      setMsg("Choisissez le quota collège (21 h) ou lycée (18 h).");
      return;
    }
    const canonicalSubject = matchedCreateSubject;
    const rawEducatorLevel = educatorLevel.trim();
    const rawEducatorClassIds = educatorClassIds.filter(Boolean);

    if (
      rawRole === "teacher" &&
      createEducationContext.educationType !== "general_secondary" &&
      (!createEducationContext.formationCode || !createEducationContext.levelCode)
    ) {
      setSubmitting(false);
      setMsg("Choisissez la formation et l’année de formation de l’enseignant.");
      return;
    }

    if (rawRole === "educator" && !rawEducatorLevel) {
      setSubmitting(false);
      setMsg("Choisissez le niveau suivi par l’éducateur.");
      return;
    }

    if (
      rawRole === "educator" &&
      createEducationContext.educationType !== "general_secondary" &&
      rawEducatorClassIds.length === 0
    ) {
      setSubmitting(false);
      setMsg(
        "Cochez au moins une classe pour un éducateur du technique, du professionnel ou du supérieur court.",
      );
      return;
    }

    try {
      const r = await fetch("/api/admin/users/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role: rawRole,
          email: tEmail.trim() || null,
          phone: rawPhone,
          display_name: rawName || null,

          // ✅ Cohérence bulletin/coefficient :
          // si la discipline existe, on envoie son subject_id canonique.
          subject_id:
            rawRole === "teacher" && canonicalSubject
              ? canonicalSubject.id
              : null,
          subject:
            rawRole === "teacher"
              ? canonicalSubject?.name || rawSubject || null
              : null,
          educator_level: rawRole === "educator" ? rawEducatorLevel : null,
          educator_class_ids:
            rawRole === "educator" ? rawEducatorClassIds : [],
          education_type:
            rawRole === "teacher" || rawRole === "educator"
              ? createEducationContext.educationType
              : null,
          formation_code:
            rawRole === "teacher" || rawRole === "educator"
              ? createEducationContext.formationCode || null
              : null,
          formation_level_code:
            rawRole === "teacher" || rawRole === "educator"
              ? createEducationContext.levelCode || null
              : null,
        }),
      });

      const j = await r.json().catch(() => ({}));
      setSubmitting(false);

      if (r.status === 401) {
        setAuthErr(true);
        return;
      }

      if (!r.ok) {
        setMsg(j?.error || "Échec");
        return;
      }

      if (rawRole === "teacher") {
        const payrollResult = await applyPayrollProfileAfterCreate({
          phone: rawPhone,
          displayName: rawName,
          employmentType: rawEmploymentType,
          payrollEnabled: rawPayrollEnabled,
          permanentCycle: tPermanentCycle,
        });
        setMsg(
          canonicalSubject
            ? `${payrollResult.message} Discipline liée au référentiel : ${canonicalSubject.name}.`
            : `${payrollResult.message} Discipline créée/associée : ${rawSubject}.`
        );
      } else {
        let labelRole = "utilisateur";
        if (rawRole === "educator") labelRole = "éducateur";
        if (rawRole === "admin") labelRole = "admin";
        if (rawRole === "finance_manager") labelRole = "gestionnaire financier";
        if (rawRole === "infirmier") labelRole = "infirmier";

        if (rawRole === "educator") {
          const scope = rawEducatorClassIds.length
            ? `${rawEducatorClassIds.length} classe(s) cochée(s) du niveau ${rawEducatorLevel}`
            : `tout le niveau général ${rawEducatorLevel}`;
          setMsg(`Compte éducateur créé et affecté à ${scope}.`);
        } else {
          setMsg(`Compte ${labelRole} créé.`);
        }
      }

      setTEmail("");
      setTPhone("");
      setTName("");
      setTSubject("");
      setTSubjectId("");
      setTEmploymentType("permanent");
      setTPermanentCycle("");
      setTPayrollEnabled(true);
      setEducatorLevel("");
      setEducatorClassIds([]);

      try {
        await loadSubjects();
      } catch {}

      try {
        await loadTeachersForAdd();
      } catch {}

      try {
        await loadPayrollTeachers();
      } catch {}

      try {
        await loadTeacherServices("");
      } catch {}
    } catch {
      setSubmitting(false);
      setMsg("Erreur réseau.");
    }
  }

  async function searchUsers() {
    if (!q.trim()) return;
    setSearching(true);
    setRmMsg(null);
    try {
      const url = `/api/admin/users?q=${encodeURIComponent(q.trim())}&role=teacher`;
      const r = await fetch(url, { cache: "no-store" });
      if (r.status === 401) {
        setAuthErr(true);
        setResults([]);
        setSearching(false);
        return;
      }
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setRmMsg(j?.error || "Recherche impossible.");
        setResults([]);
      } else {
        setResults((j.items || []) as AdminUserItem[]);
      }
    } catch (e: any) {
      setRmMsg(e?.message || "Erreur de recherche.");
      setResults([]);
    } finally {
      setSearching(false);
    }
  }

  async function removeTeacher(profile_id: string) {
    setRemovingId(profile_id);
    setRmMsg(null);
    try {
      const r = await fetch("/api/admin/teachers/remove", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profile_id,
          end_open_sessions: true,
          unset_profile_institution: true,
        }),
      });
      if (r.status === 401) {
        setAuthErr(true);
        setRemovingId(null);
        return;
      }
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setRmMsg(j?.error || "Échec de la suppression.");
        return;
      }
      const ended = j?.ended_sessions
        ? ` — ${j.ended_sessions} séance(s) clôturée(s)`
        : "";
      const cleared = j?.cleared_institution
        ? " — institution active nettoyée"
        : "";
      setRmMsg(`Enseignant retiré de l’établissement${ended}${cleared}.`);
      setResults((prev) => prev.filter((u) => u.id !== profile_id));

      try {
        await loadTeachersForAdd();
      } catch {}

      try {
        await loadPayrollTeachers();
      } catch {}

      try {
        await loadTeacherServices();
      } catch {}
    } catch (e: any) {
      setRmMsg(e?.message || "Erreur réseau.");
    } finally {
      setRemovingId(null);
    }
  }

  async function addSubjectToTeacher() {
    const rawSubject = newSubjectName.trim();
    const canonicalSubject = matchedAddSubject;

    if (!teacherIdForAdd || !rawSubject) return;
    if (
      addEducationContext.educationType !== "general_secondary" &&
      (!addEducationContext.formationCode || !addEducationContext.levelCode)
    ) {
      setAddMsg("Choisissez la formation et l’année de formation.");
      return;
    }
    setAddingSubject(true);
    setAddMsg(null);
    try {
      const r = await fetch("/api/admin/teachers/subjects/add", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profile_id: teacherIdForAdd,

          // ✅ On envoie aussi le subject_id canonique si reconnu.
          // Si l’API actuelle ne l’utilise pas encore, ça ne casse rien.
          subject_id: canonicalSubject?.id || null,
          subject: canonicalSubject?.name || rawSubject,
          education_type: addEducationContext.educationType,
          formation_code: addEducationContext.formationCode || null,
          formation_level_code: addEducationContext.levelCode || null,
        }),
      });
      const j = await r.json().catch(() => ({}));
      setAddingSubject(false);
      if (r.status === 401) {
        setAuthErr(true);
        return;
      }
      if (!r.ok) {
        setAddMsg(j?.error || "Échec.");
        return;
      }

      try {
        await loadSubjects();
      } catch {}

      setAddMsg(
        canonicalSubject
          ? `Discipline ajoutée à l’enseignant : ${canonicalSubject.name}.`
          : "Discipline ajoutée à l’enseignant."
      );
      setNewSubjectName("");
      setNewSubjectId("");
    } catch (e: any) {
      setAddingSubject(false);
      setAddMsg(e?.message || "Erreur réseau.");
    }
  }

  async function savePayrollProfile() {
    if (!payrollTeacherId) return;
    if (payrollEmploymentType === "permanent" && payrollEnabled && !payrollPermanentCycle) {
      setPayrollMsg("Choisissez le quota collège (21 h) ou lycée (18 h).");
      return;
    }
    setSavingPayroll(true);
    setPayrollMsg(null);

    const up = await upsertPayrollProfile(
      payrollTeacherId,
      payrollEmploymentType,
      payrollEnabled,
      payrollNotes,
      payrollPermanentCycle,
    );

    if (!up.ok) {
      setSavingPayroll(false);
      if (up.error !== "unauthorized") {
        setPayrollMsg(up.error || "Échec de la mise à jour de la fiche de paie.");
      }
      return;
    }

    await loadPayrollTeachers();
    setPayrollMsg("Fiche de paie enseignant mise à jour.");
    setSavingPayroll(false);
  }

  if (authErr) {
    return (
      <div className="rounded-xl border bg-white p-5">
        <div className="text-sm text-slate-700">
          Votre session a expiré.{" "}
          <a className="text-emerald-700 underline" href="/login">
            Se reconnecter
          </a>
        </div>
      </div>
    );
  }

  const currentRoleLabel =
    createRole === "teacher"
      ? "enseignant"
      : createRole === "educator"
      ? "éducateur"
      : createRole === "finance_manager"
      ? "gestionnaire financier"
      : createRole === "infirmier"
        ? "infirmier"
        : "admin";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Utilisateurs & rôles</h1>
        <p className="text-slate-600">
          Créer et gérer les comptes du <b>personnel de l’établissement</b> :
          enseignants, éducateurs, infirmiers, admins d’établissement et gestionnaires
          financiers. Les champs liés à la discipline et à la paie s’affichent
          uniquement pour les enseignants.
        </p>
      </div>

      <StaffManager />
      {navigation && isBilingualSchool(navigation.settings) && <SchoolTeachingSignatoriesManager />}

      <div className="rounded-2xl border bg-white p-5">
        <div className="mb-1 text-sm font-semibold uppercase tracking-wide text-slate-700">
          Créer un membre du personnel
        </div>
        <div className="mb-3 text-xs text-slate-500">
          Profil sélectionné : <b>{currentRoleLabel}</b>
        </div>
        <Help>
          Téléphone <b>obligatoire</b>. Email <b>facultatif</b>. Les champs
          <b> discipline</b>, <b>type d’enseignant</b> et <b>paie</b> apparaissent
          uniquement pour les enseignants. Le <b>gestionnaire financier</b> est
          limité à la Gestion financière et le <b>compte infirmier</b> est limité
          au module Infirmerie.
        </Help>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div>
            <div className="mb-1 text-xs text-slate-500">Rôle du compte</div>
            <Select
              value={createRole}
              onChange={(e) => setCreateRole(e.target.value as CreateRole)}
            >
              <option value="teacher">Enseignant</option>
              <option value="educator">Éducateur</option>
              <option value="admin">Admin d’établissement (accès général)</option>
              <option value="finance_manager">Gestionnaire financier</option>
              <option value="infirmier">Infirmier / Infirmerie</option>
            </Select>
            {restrictedDirectorPending && (
              <p role="alert" className="mt-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                La création des directeurs français/arabe reste verrouillée tant que leurs
                permissions ne sont pas appliquées sur tous les modules.
                Le rôle Admin actuel donne accès à toute l’école : il ne sera pas
                attribué à un directeur limité à un enseignement.
              </p>
            )}
          </div>

          <div>
            <div className="mb-1 text-xs text-slate-500">Nom affiché</div>
            <Input
              value={tName}
              onChange={(e) => setTName(e.target.value)}
              placeholder="Mme/M. NOM"
              autoComplete="name"
            />
          </div>

          <div>
            <div className="mb-1 text-xs text-slate-500">Email (optionnel)</div>
            <Input
              type="email"
              value={tEmail}
              onChange={(e) => setTEmail(e.target.value)}
              placeholder="utilisateur@exemple.com"
              autoComplete="email"
            />
          </div>

          <div>
            <div className="mb-1 text-xs text-slate-500">Téléphone</div>
            <Input
              type="tel"
              value={tPhone}
              onChange={(e) => setTPhone(e.target.value)}
              placeholder="+225..."
              autoComplete="tel"
            />
          </div>

          {createRole === "teacher" && (
            <>
              <div className="md:col-span-2">
                <EducationTeachingContextFields
                  value={createEducationContext}
                  onChange={setCreateEducationContext}
                  onSubjectsChange={setCreateContextSubjects}
                  disabled={submitting}
                  generalMessage="Le formulaire historique de l’enseignement général reste inchangé."
                />
              </div>
              <div>
                <div className="mb-1 text-xs text-slate-500">Discipline</div>
                <Input
                  list="subjects-list"
                  value={tSubject}
                  onChange={(e) => {
                    const value = e.target.value;
                    setTSubject(value);
                    const found = findSubjectByNameOrAlias(value);
                    setTSubjectId(found?.id || "");
                  }}
                  placeholder="Mathématiques, Français, Musique, Arts plastiques…"
                />
                <datalist id="subjects-list">
                  {createSubjectOptions.map((s) => (
                    <option key={s.id} value={s.name} />
                  ))}
                </datalist>

                {tSubject.trim() ? (
                  matchedCreateSubject ? (
                    <div className="mt-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] text-emerald-800">
                      Discipline reconnue :{" "}
                      <b>{matchedCreateSubject.name}</b>. Le professeur sera lié
                      au même identifiant matière que les coefficients et le
                      bulletin.
                    </div>
                  ) : (
                    <div className="mt-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] text-amber-800">
                      Nouvelle discipline détectée. Elle sera créée si elle
                      n’existe pas encore. Pour les coefficients officiels,
                      privilégie une discipline déjà reconnue.
                    </div>
                  )
                ) : (
                  <div className="mt-1 text-[11px] text-slate-500">
                    Choisis une discipline existante pour garantir le lien avec
                    les coefficients et les bulletins.
                  </div>
                )}
              </div>

              <div>
                <div className="mb-1 text-xs text-slate-500">
                  Type d’enseignant
                </div>
                <Select
                  value={tEmploymentType}
                  onChange={(e) =>
                    setTEmploymentType(e.target.value as EmploymentType)
                  }
                >
                  <option value="permanent">Permanent</option>
                  <option value="vacataire">Vacataire</option>
                </Select>
                {tEmploymentType === "permanent" && createEducationContext.educationType === "general_secondary" ? (
                  <Select aria-label="Catégorie du permanent" value={tPermanentCycle}
                    onChange={(e) => setTPermanentCycle(e.target.value as PermanentCycle | "")}>
                    <option value="">— Choisir le quota hebdomadaire —</option>
                    <option value="college">Permanent collège — 21 h / semaine</option>
                    <option value="lycee">Permanent lycée — 18 h / semaine</option>
                  </Select>
                ) : null}
              </div>

              <div className="md:col-span-2">
                <label className="flex items-start gap-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3">
                  <input
                    type="checkbox"
                    checked={tPayrollEnabled}
                    onChange={(e) => setTPayrollEnabled(e.target.checked)}
                    className="mt-1 h-4 w-4"
                  />
                  <span>
                    <span className="block text-sm font-semibold text-slate-900">
                      Inclure cet enseignant dans la paie
                    </span>
                    <span className="block text-xs text-slate-600">
                      Décoche si l’enseignant ne doit pas apparaître dans les
                      calculs de paie.
                    </span>
                  </span>
                </label>
              </div>
            </>
          )}


          {createRole === "educator" && (
            <div className="md:col-span-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
              <div className="text-sm font-semibold text-slate-900">
                Affectation de l’éducateur
              </div>
              <EducationTeachingContextFields
                value={createEducationContext}
                onChange={setCreateEducationContext}
                disabled={submitting}
                className="mt-3"
                generalMessage="Le choix historique du niveau et des classes reste inchangé pour le général."
              />
              <div className="mt-1 text-xs text-slate-600">
                Dans le secondaire général, aucune classe cochée signifie tout
                le niveau. Pour le technique, le professionnel et le supérieur
                court, coche au moins une classe afin de conserver un périmètre
                non ambigu.
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                <div>
                  <div className="mb-1 text-xs text-slate-500">Niveau suivi</div>
                  {createEducationContext.educationType ===
                  "general_secondary" ? (
                    <Select
                      value={educatorLevel}
                      onChange={(e) => setEducatorLevel(e.target.value)}
                    >
                      <option value="">— Choisir un niveau —</option>
                      {educatorLevels.map((level) => (
                        <option key={level} value={level}>
                          {level}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    <div className="rounded-lg border bg-white px-3 py-2 text-sm text-slate-700">
                      {educatorLevel || "Année de formation à sélectionner"}
                    </div>
                  )}
                  {educatorLevels.length === 0 ? (
                    <div className="mt-1 text-[11px] text-amber-700">
                      Aucune classe chargée pour ce contexte. Vérifie d’abord la
                      création des classes.
                    </div>
                  ) : null}
                </div>

                <div>
                  <div className="mb-1 text-xs text-slate-500">Portée</div>
                  <div className="rounded-xl border bg-white px-3 py-2 text-sm text-slate-700">
                    {educatorLevel ? (
                      educatorClassIds.length > 0 ? (
                        <b>{educatorClassIds.length} classe(s) cochée(s)</b>
                      ) : createEducationContext.educationType ===
                        "general_secondary" ? (
                        <b>Tout le niveau {educatorLevel}</b>
                      ) : (
                        <b className="text-amber-700">Classes à sélectionner</b>
                      )
                    ) : (
                      <span className="text-slate-500">Niveau à sélectionner</span>
                    )}
                  </div>
                </div>
              </div>

              {educatorLevel ? (
                <div className="mt-3">
                  <div className="mb-2 text-xs font-medium text-slate-700">
                    Classes du niveau {educatorLevel} à cocher
                  </div>
                  {educatorClassesForLevel.length > 0 ? (
                    <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                      {educatorClassesForLevel.map((classe) => (
                        <label
                          key={classe.id}
                          className="flex items-center gap-2 rounded-xl border bg-white px-3 py-2 text-sm"
                        >
                          <input
                            type="checkbox"
                            checked={educatorClassIds.includes(classe.id)}
                            onChange={() => toggleEducatorClass(classe.id)}
                            className="h-4 w-4"
                          />
                          <span className="font-medium">{classe.label}</span>
                        </label>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                      Aucune classe trouvée pour ce niveau.
                    </div>
                  )}

                  <div className="mt-2 text-[11px] text-slate-600">
                    {createEducationContext.educationType ===
                    "general_secondary"
                      ? "Rien coché = éducateur de tout le niveau. Classes cochées = éducateur limité à ces classes."
                      : "Au moins une classe doit être cochée pour cet enseignement. Les autres affectations du même éducateur seront conservées."}
                  </div>
                </div>
              ) : null}
            </div>
          )}

        </div>

        <div className="mt-4">
          <Button
            onClick={createUser}
            disabled={
              submitting ||
              restrictedDirectorPending ||
              !tPhone.trim() ||
              (createRole === "educator" && !educatorLevel.trim()) ||
              (createRole === "educator" &&
                createEducationContext.educationType !== "general_secondary" &&
                educatorClassIds.length === 0)
            }
          >
            {submitting ? "Création…" : "Créer le compte"}
          </Button>
        </div>

        {msg && (
          <div className="mt-2 text-sm text-slate-600" aria-live="polite">
            {msg}
          </div>
        )}
      </div>

      <PrimaryClassTeachersManager />

      <div className="rounded-2xl border bg-white p-5">
        <div className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-700">
          Enseignants et services par enseignement
        </div>
        <TeacherDirectoryPrint />
        <Help>
          Cette vue s’appuie sur les <b>affectations actives aux classes</b>.
          Elle permet de vérifier qu’un enseignant, une matière et des classes
          restent dans le même périmètre pédagogique. Un compte enseignant sans
          classe affectée n’apparaît pas encore ici.
        </Help>

        <EducationScopeFilter
          value={servicesScope}
          onChange={setServicesScope}
          classes={classesForEducator}
          allowAllEducationTypes
          showLevel
          showClass
          classLabel="Classe (facultatif)"
          disabled={servicesLoading}
          title="Filtrer les services enseignants"
          className="mb-4"
        />

        <div className="flex flex-col gap-3 md:flex-row md:items-end">
          <div className="flex-1">
            <div className="mb-1 text-xs text-slate-500">
              Recherche dans le périmètre
            </div>
            <Input
              value={servicesQuery}
              onChange={(e) => setServicesQuery(e.target.value)}
              placeholder="Enseignant, discipline ou classe"
              onKeyDown={(e) => {
                if (e.key === "Enter") void loadTeacherServices();
              }}
            />
          </div>
          <Button
            onClick={() => void loadTeacherServices()}
            disabled={servicesLoading}
          >
            {servicesLoading ? "Chargement…" : "Appliquer le filtre"}
          </Button>
          {servicesQuery ? (
            <button
              type="button"
              onClick={() => {
                setServicesQuery("");
                void loadTeacherServices("");
              }}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Effacer
            </button>
          ) : null}
        </div>

        <div className="mt-4 flex flex-wrap gap-2 text-xs">
          <span className="rounded-full bg-sky-100 px-3 py-1 font-medium text-sky-800">
            {teacherServiceCount} enseignant(s)
          </span>
          <span className="rounded-full bg-emerald-100 px-3 py-1 font-medium text-emerald-800">
            {teacherServices.length} service(s) matière
          </span>
        </div>

        {servicesError ? (
          <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {servicesError}
          </div>
        ) : null}

        <div className="mt-4 space-y-3">
          {servicesLoading ? (
            <div className="rounded-xl border bg-slate-50 px-4 py-4 text-sm text-slate-600">
              Chargement des services enseignants…
            </div>
          ) : teacherServices.length === 0 ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-4 text-sm text-amber-800">
              Aucune affectation active trouvée dans ce périmètre.
            </div>
          ) : (
            teacherServices.map((item) => (
              <div
                key={`${item.teacher.id}::${item.subject.id || item.subject.label}`}
                className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4"
              >
                <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
                  <div>
                    <div className="font-semibold text-slate-900">
                      {item.teacher.display_name || "(Sans nom)"}
                    </div>
                    <div className="text-xs text-slate-500">
                      {item.teacher.phone || item.teacher.email || "—"}
                    </div>
                  </div>
                  <span className="w-fit rounded-full border border-emerald-200 bg-white px-3 py-1 text-xs font-semibold text-emerald-800">
                    {item.subject.label || "Discipline non renseignée"}
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  {item.classes.map((classe) => (
                    <span
                      key={classe.id}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
                    >
                      {classe.name || classe.id}
                    </span>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="rounded-2xl border bg-white p-5">
        <div className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-700">
          Ajouter une discipline à un enseignant
        </div>
        <Help>
          Permet d’associer <b>plusieurs matières</b> au <b>même enseignant</b>.
          Si la discipline existe déjà, Mon Cahier envoie aussi son identifiant
          canonique.
        </Help>

        <EducationTeachingContextFields
          value={addEducationContext}
          onChange={setAddEducationContext}
          onSubjectsChange={setAddContextSubjects}
          disabled={addingSubject}
          className="mb-3"
          generalMessage="L’ajout historique d’une discipline générale reste inchangé."
        />

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="md:col-span-1">
            <div className="mb-1 text-xs text-slate-500">Enseignant</div>
            <Select
              value={teacherIdForAdd}
              onChange={(e) => setTeacherIdForAdd(e.target.value)}
            >
              <option value="">— Choisir —</option>
              {teachersForAdd.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.display_name || "(Sans nom)"}{" "}
                  {t.phone ? `— ${t.phone}` : t.email ? `— ${t.email}` : ""}
                </option>
              ))}
            </Select>
          </div>

          <div className="md:col-span-1">
            <div className="mb-1 text-xs text-slate-500">Discipline</div>
            <Input
              list="subjects-list-add"
              value={newSubjectName}
              onChange={(e) => {
                const value = e.target.value;
                setNewSubjectName(value);
                const found = findSubjectByNameOrAlias(value);
                setNewSubjectId(found?.id || "");
              }}
              placeholder="Ex: Mathématiques, Musique, Arts plastiques"
            />
            <datalist id="subjects-list-add">
              {addSubjectOptions.map((subject) => (
                <option key={subject.id} value={subject.name} />
              ))}
            </datalist>
            {newSubjectName.trim() ? (
              matchedAddSubject ? (
                <div className="mt-1 text-[11px] text-emerald-700">
                  Discipline reconnue : <b>{matchedAddSubject.name}</b>
                </div>
              ) : (
                <div className="mt-1 text-[11px] text-amber-700">
                  Nouvelle discipline si elle n’existe pas.
                </div>
              )
            ) : null}
          </div>

          <div className="md:col-span-1 flex items-end">
            <Button
              onClick={addSubjectToTeacher}
              disabled={
                addingSubject || !teacherIdForAdd || !newSubjectName.trim()
              }
              title={
                !teacherIdForAdd
                  ? "Choisissez d’abord un enseignant"
                  : "Ajouter la discipline"
              }
            >
              {addingSubject ? "Ajout…" : "Ajouter la discipline"}
            </Button>
          </div>
        </div>

        {addMsg && <div className="mt-2 text-sm text-emerald-700">{addMsg}</div>}
      </div>

      <div id="teacher-payroll" className="scroll-mt-6 rounded-2xl border bg-white p-5">
        <div className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-700">
          Mettre à jour la fiche de paie d’un enseignant
        </div>
        <Help>
          Permet de corriger les enseignants déjà en base : <b>vacataire</b> ou{" "}
          <b>permanent collège (21 h)</b> ou <b>permanent lycée (18 h)</b>, et inclusion ou non dans la paie. Pour les permanents, seules les heures supplémentaires sont rémunérées ici.
        </Help>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div>
            <div className="mb-1 text-xs text-slate-500">Enseignant</div>
            <Select
              value={payrollTeacherId}
              onChange={(e) => setPayrollTeacherId(e.target.value)}
            >
              <option value="">— Choisir un enseignant —</option>
              {payrollTeachers.map((t) => (
                <option key={t.profile_id} value={t.profile_id}>
                  {t.display_name || "(Sans nom)"}{" "}
                  {t.phone ? `— ${t.phone}` : t.email ? `— ${t.email}` : ""}
                </option>
              ))}
            </Select>
            {loadingPayrollTeachers ? (
              <div className="mt-1 text-xs text-slate-500">Chargement…</div>
            ) : null}
          </div>

          <div>
            <div className="mb-1 text-xs text-slate-500">
              Type d’enseignant
            </div>
            <Select
              value={payrollEmploymentType}
              onChange={(e) =>
                setPayrollEmploymentType(e.target.value as EmploymentType)
              }
              disabled={!payrollTeacherId}
            >
              <option value="permanent">Permanent</option>
              <option value="vacataire">Vacataire</option>
            </Select>
            {payrollEmploymentType === "permanent" ? (
              <Select aria-label="Quota hebdomadaire du permanent" value={payrollPermanentCycle}
                onChange={(e) => setPayrollPermanentCycle(e.target.value as PermanentCycle | "")}
                disabled={!payrollTeacherId}>
                <option value="">— Choisir le quota hebdomadaire —</option>
                <option value="college">Permanent collège — 21 h / semaine</option>
                <option value="lycee">Permanent lycée — 18 h / semaine</option>
              </Select>
            ) : null}
          </div>

          <div className="md:col-span-2">
            <label className="flex items-start gap-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3">
              <input
                type="checkbox"
                checked={payrollEnabled}
                onChange={(e) => setPayrollEnabled(e.target.checked)}
                disabled={!payrollTeacherId}
                className="mt-1 h-4 w-4"
              />
              <span>
                <span className="block text-sm font-semibold text-slate-900">
                  Paie active
                </span>
                <span className="block text-xs text-slate-600">
                  Si décoché, l’enseignant ne remonte pas dans les calculs de
                  paie.
                </span>
              </span>
            </label>
          </div>

          <div className="md:col-span-2">
            <div className="mb-1 text-xs text-slate-500">Notes</div>
            <Input
              value={payrollNotes}
              onChange={(e) => setPayrollNotes(e.target.value)}
              placeholder="Ex. Vacataire payé à la séance"
              disabled={!payrollTeacherId}
            />
          </div>
        </div>

        {selectedPayrollTeacher ? (
          <div className="mt-3 rounded-xl border bg-slate-50 p-3 text-sm text-slate-700">
            <div className="font-medium text-slate-900">
              {selectedPayrollTeacher.display_name || "(Sans nom)"}
            </div>
            <div className="text-xs text-slate-500">
              {selectedPayrollTeacher.phone ||
                selectedPayrollTeacher.email ||
                "—"}
            </div>
            <div className="mt-2 text-xs text-slate-600">
              Actuel :{" "}
              <b>
                {selectedPayrollTeacher.employment_type === "vacataire"
                  ? "Vacataire"
                  : selectedPayrollTeacher.permanent_cycle
                    ? `Permanent ${selectedPayrollTeacher.permanent_cycle === "college" ? "collège" : "lycée"} — ${permanentWeeklyQuota(selectedPayrollTeacher.permanent_cycle)} h / semaine`
                    : "Permanent — quota à renseigner"}
              </b>{" "}
              —{" "}
              {selectedPayrollTeacher.payroll_enabled
                ? "Paie active"
                : "Paie inactive"}
            </div>
          </div>
        ) : null}

        <div className="mt-4">
          <Button
            onClick={savePayrollProfile}
            disabled={savingPayroll || !payrollTeacherId}
          >
            {savingPayroll ? "Mise à jour…" : "Mettre à jour la fiche de paie"}
          </Button>
        </div>

        {payrollMsg && (
          <div className="mt-2 text-sm text-slate-600" aria-live="polite">
            {payrollMsg}
          </div>
        )}
      </div>

      <div className="rounded-2xl border bg-white p-5">
        <div className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-700">
          Retirer un enseignant de l’établissement
        </div>
        <Help>
          Recherche par <b>nom</b>, <b>email</b> ou <b>téléphone</b>, puis clique
          sur <b>Retirer</b>.
        </Help>

        <div className="flex items-end gap-2">
          <div className="flex-1">
            <div className="mb-1 text-xs text-slate-500">Recherche</div>
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Nom, email ou téléphone"
              onKeyDown={(e) => {
                if (e.key === "Enter") searchUsers();
              }}
            />
          </div>
          <Button onClick={searchUsers} disabled={searching || !q.trim()}>
            {searching ? "Recherche…" : "Rechercher"}
          </Button>
        </div>

        <div className="mt-4 space-y-2">
          {results.length === 0 ? (
            <div className="text-sm text-slate-500">
              Aucun résultat pour l’instant.
            </div>
          ) : (
            results.map((u) => (
              <div
                key={u.id}
                className="flex items-center justify-between rounded-xl border p-3"
              >
                <div className="min-w-0">
                  <div className="truncate font-medium">
                    {u.display_name || "(Sans nom)"}
                  </div>
                  <div className="truncate text-xs text-slate-500">
                    {u.email || "—"} {u.phone ? `• ${u.phone}` : ""}{" "}
                    {u.role ? `• rôle: ${u.role}` : ""}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => removeTeacher(u.id)}
                    disabled={removingId === u.id}
                    className="rounded-xl bg-red-600 text-white px-3 py-1.5 text-sm font-medium shadow hover:bg-red-700 disabled:opacity-60"
                    title="Retirer le rôle teacher pour cet établissement"
                  >
                    {removingId === u.id ? "Retrait…" : "Retirer"}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {rmMsg && (
          <div className="mt-3 text-sm text-slate-600" aria-live="polite">
            {rmMsg}
          </div>
        )}
      </div>
    </div>
  );
}
