import { componentStorageLevel, selectProgramComponents, type SubjectComponent } from "@/lib/school-subject-components";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { listApplicableGradePeriods } from "@/lib/education-grading-periods";
import { isPrimaryComposition } from "@/lib/grades/primary-evaluation-kind";
import { readPrimaryEventsCatalog, parsePrimaryEventTitle, primaryPassageAverage, type PrimaryEvent } from "@/lib/grades/primary-evaluation-events";
import { buildProgramBulletinDraft, type OfficialEvaluationScore } from "@/lib/franco-arabic-bulletin-calculation";
import { normalizePedagogicalLevel, resolveEvaluationTeachingTrack, resolvePedagogicalEngine, resolveProgramCoefficients, type InstitutionCoefficient } from "@/lib/pedagogical-engine";
import { buildProtectedStudentPhotoUrl } from "@/lib/studentPhotoAccess";
import { primarySubjectScale, primarySubjectTeachingTrack } from "@/lib/grades/primary-subject-scale";
import type { BulletinSchool, BulletinDocument, BulletinProgram } from "@/components/bulletins/FrancoArabicBulletin";
import { SCHOOL_CYCLE_OPTIONS, type SchoolCycle, type TeachingTrack } from "@/lib/school-cycles";
import { buildPedagogicalRanks } from "@/lib/pedagogical-ranking";
import { isBilingualSchool, programsForStudent, readStudentProgramSettings } from "@/lib/school-student-programs";
import { sameSchoolLevel } from "@/lib/school-levels";
import { selectedBulletinFormat } from "@/lib/franco-arabic-reporting";
import { inferSchoolCycleFromLevel } from "@/lib/school-cycles";
import { classSubjectIds, hasCiPrimaryFrenchReference } from "@/lib/school-class-subjects";
import { ciPrimaryFrenchEntryForName, ciPrimaryFrenchDenominator, ciPrimaryFrenchBulletinRows } from "@/lib/primary-french-reference-ci";
import { readSchoolTeachingSignatories } from "@/lib/school-teaching-signatories";
import { adaptHistoricalFrenchSecondaryBulletins, type HistoricalSecondaryFrenchResponse } from "@/lib/server/historical-french-secondary-adapter";
import { createSchoolSubjectResolver } from "@/lib/school-subject-identifiers";

export type SpecializedBulletinPayload = {
  engine: "specialized"; cycle: SchoolCycle; format: "separate" | "combined" | "both";
  coefficientSource: "institution" | "program"; programs: TeachingTrack[];
  /** Shared once: an inline school logo can be several hundred kilobytes. */
  school?: BulletinSchool;
  documents: Array<{ studentId: string; document: BulletinDocument; ready: boolean;
    programReadiness: Partial<Record<TeachingTrack, boolean>>; problems: string[];
    problemsByProgram?: Partial<Record<TeachingTrack, string[]>> }>;
};
type SchoolClass = { id: string; institution_id?: string | null; level?: string | null; label?: string | null; academic_year?: string | null; education_type?: string | null; formation_code?: string | null; head_teacher_id?: string | null };
type Student = { id: string; institution_id: string; full_name: string | null; first_name: string | null; last_name: string | null; matricule: string | null; birthdate: string | null; birth_place?: string | null; gender?: string | null; photo_path?: string | null; photo_updated_at?: string | null };
type PublishedScore = { id: string; student_id: string; evaluation_id: string; subject_id: string | null; score: number | null; scale: number; coeff: number; publication_version: number };
type Evaluation = { eval_date: string; subject_component_id: string | null; id: string; subject_id: string | null; eval_kind: string; title: string | null; is_published: boolean; publication_status: string | null; publication_version: number | null; grading_period_id: string | null };

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

async function pages<T>(query: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; offset < 20000; offset += 500) {
    const result = await query(offset, offset + 499);
    if (result.error || !result.data) throw new Error("SPECIALIZED_DATA_UNAVAILABLE");
    rows.push(...result.data);
    if (result.data.length < 500) return rows;
  }
  throw new Error("SPECIALIZED_DATA_LIMIT");
}

/** Called by the EXISTING bulletin endpoint after authentication and class scope.
 * Returns null before any query unless the server configuration opts in.
 * No writes, no duplicate marks, no student_grades fallback, no per-student SQL. */
export async function loadSpecializedBulletin(input: {
  service: SupabaseClient; institutionId: string; schoolClass: SchoolClass;
  settingsJson: unknown; institutionName: string | null; institutionCode: string | null;
  institutionHeadName?: string | null; institutionHeadTitle?: string | null;
  schoolDetails?: Partial<BulletinSchool>;
  searchParams: URLSearchParams; role: string;
  /** SERVER-ONLY callback into the identical historical bulletin route. */
  loadHistoricalFrench: (period: { from: string; to: string; academicYear: string; verifiedLinkedStudentIds: string[] }) =>
    Promise<{ status: number; data: unknown }>;
}): Promise<NextResponse | null> {
  const selected = resolvePedagogicalEngine(input.settingsJson, input.schoolClass);
  if (selected.engine === "legacy") return null;
  if (selected.engine === "invalid") return json({ ok: false, error: "SPECIALIZED_CONFIGURATION_INVALID",
    message: "La configuration des bulletins spécialisés contient des valeurs contradictoires ou invalides. Vérifiez les niveaux, barèmes et coefficients avant l’édition." }, 409);
  if (input.schoolClass.institution_id !== input.institutionId) return json({ ok: false, error: "CLASS_FORBIDDEN" }, 403);
  // Le Correspondant Fichier consulte/imprime les bulletins de son établissement.
  // Il ne reçoit aucun accès aux mutations de notes ou aux paramètres de publication.
  // Les autres profils demeurent exclus de ce moteur spécialisé.
  if (input.role !== "admin" && input.role !== "file_correspondent") {
    return json({ ok: false, error: "FORBIDDEN" }, 403);
  }
  const { cycle, school, reports } = selected;
  if (cycle === "preschool") return json({ ok: false, error: "PRESCHOOL_QUALITATIVE_STORAGE_REQUIRED",
    message: "Le livret de compétences nécessite un catalogue et des observations validés. Aucun calcul de moyenne n’est appliqué au préscolaire." }, 409);
  const { service, institutionId, schoolClass, searchParams } = input;
  const year = schoolClass.academic_year;
  const level = String(schoolClass.level || "").trim();
  if (!year || !level || (searchParams.has("academic_year") && searchParams.get("academic_year") !== year)) {
    return json({ ok: false, error: "CLASS_ACADEMIC_CONTEXT_REQUIRED" }, 400);
  }
  const storedYear = readStudentProgramSettings(input.settingsJson).years[year];
  const classPolicy = storedYear?.classes[schoolClass.id];
  if (classPolicy && !classPolicy.tracks.length) {
    return json({ ok: false, error: "CLASS_TEACHING_NOT_CONFIGURED" }, 409);
  }
  try {
    const primaryCatalog = cycle === "primary"
      ? readPrimaryEventsCatalog(input.settingsJson).years[year]?.events || [] : [];
    const eventsMode = cycle === "primary" && searchParams.has("primary_event_code");
    const eventCode = searchParams.get("primary_event_code");
    const primaryEvent = eventsMode ? primaryCatalog.find(event =>
      event.code === eventCode && event.levels.includes(level.replace(/[\s.-]/g, "").toUpperCase() as any)) : null;
    if (eventsMode && (!primaryEvent || (primaryEvent.kind === "internal" && !primaryEvent.printBulletin))) {
      return json({ ok: false, error: "PRIMARY_EVENT_NOT_APPLICABLE_TO_CLASS" }, 400);
    }
    const periods = eventsMode ? null : await listApplicableGradePeriods(service, institutionId, year, schoolClass.id);
    const period = primaryEvent ? {
      id: "MCPE:" + primaryEvent.code, start_date: primaryEvent.date, end_date: primaryEvent.date,
      label: primaryEvent.label, code: primaryEvent.code,
    } : periods?.items.find(row => row.is_active !== false &&
      (searchParams.get("period_id") ? row.id === searchParams.get("period_id") :
        row.start_date === searchParams.get("from") && row.end_date === searchParams.get("to")));
    if (!period) return json({ ok: false, error: "PERIOD_NOT_APPLICABLE_TO_CLASS" }, 400);
    const [enrollments, activeSubjects, coefficientRows, curriculum, evaluations, published, componentRows] = await Promise.all([
      pages<{ student_id: string; students: Student | Student[] | null }>((from, to) => service.from("class_enrollments")
        .select("student_id,students(id,institution_id,full_name,first_name,last_name,matricule,birthdate,birth_place,gender,photo_path,photo_updated_at)")
        .eq("class_id", schoolClass.id).is("end_date", null).order("student_id").range(from, to)),
      pages<{ id: string; subject_id: string; custom_name: string | null; subjects: { name: string } | { name: string }[] | null }>((from, to) => service.from("institution_subjects")
        .select("id,subject_id,custom_name,subjects(name)").eq("institution_id", institutionId).eq("is_active", true).order("id").range(from, to)),
      reports.coefficientSource === "program" ? Promise.resolve([] as InstitutionCoefficient[]) :
        pages<InstitutionCoefficient>((from, to) => service.from("institution_subject_coeffs")
          .select("level,subject_id,coeff,include_in_average").eq("institution_id", institutionId).order("subject_id").order("level").range(from, to)),
      reports.coefficientSource === "program" ? Promise.resolve([] as Array<{ subject_id: string; level_code: string }>) :
        pages<{ subject_id: string; level_code: string }>((from, to) => {
          let query = service.from("institution_level_subjects").select("subject_id,level_code")
            .eq("institution_id", institutionId).eq("is_active", true).eq("education_type", schoolClass.education_type || "general_secondary");
          query = schoolClass.formation_code ? query.eq("formation_code", schoolClass.formation_code) : query.is("formation_code", null);
          return query.order("id").range(from, to);
        }),
      pages<Evaluation>((from, to) => service.from("grade_evaluations")
        .select("id,subject_id,subject_component_id,eval_kind,title,is_published,publication_status,publication_version,grading_period_id,eval_date")
        .eq("class_id", schoolClass.id).gte("eval_date", period.start_date).lte("eval_date", period.end_date).order("id").range(from, to)),
      pages<PublishedScore>((from, to) => service.from("grade_published_scores")
        .select("id,student_id,evaluation_id,subject_id,score,scale,coeff,publication_version")
        .eq("institution_id", institutionId).eq("class_id", schoolClass.id).eq("is_current", true)
        .gte("eval_date", period.start_date).lte("eval_date", period.end_date).order("id").range(from, to)),
      cycle !== "secondary" ? Promise.resolve([] as SubjectComponent[]) : pages<SubjectComponent>((from, to) => service.from("grade_subject_components")
        .select("id,subject_id,level,code,label,short_label,coeff_in_subject,order_index,is_active")
        .eq("institution_id", institutionId).order("order_index").order("id").range(from, to)),
    ]);
    // Apply period-level administrative NC decisions to the specialized bulletin roster too.
    // Keep students in administrative enrollments and preserve their calculated marks/ranks;
    // only omit their bulletin documents and adjust the displayed class size.
    const { data: ncOverrideRows, error: ncOverrideError } = await service
      .from("bulletin_nc_overrides")
      .select("student_id")
      .eq("institution_id", institutionId)
      .eq("class_id", schoolClass.id)
      .eq("academic_year", year)
      .eq("period_from", period.start_date)
      .eq("period_to", period.end_date)
      .eq("scope", "period")
      .eq("is_nc", true);
    if (ncOverrideError) {
      return json({ ok: false, error: "BULLETIN_NC_OVERRIDES_UNAVAILABLE" }, 503);
    }
    const forcedNcStudentIds = new Set((ncOverrideRows || [])
      .map(row => String(row.student_id || "").trim()).filter(Boolean));
    // A specialized teaching class may contain a pupil enrolled administratively
    // in its French/Arabic counterpart. Re-verify home enrollment and grade.
    // Historical bulletin flow above this function remains untouched.
    const links = classPolicy?.linkedStudentIds || [];
    if (links.length) {
      if (classPolicy?.tracks.length !== 1) {
        return json({ ok: false, error: "CLASS_TEACHING_LINK_INVALID" }, 409);
      }
      const homes = await pages<{ student_id: string; class_id: string }>((from, to) =>
        service.from("class_enrollments").select("student_id,class_id")
          .eq("institution_id", institutionId).is("end_date", null)
          .in("student_id", links).order("student_id").range(from, to));
      if (homes.length !== links.length) {
        return json({ ok: false, error: "STUDENT_PROGRAM_LINK_STALE" }, 409);
      }
      const homeIds = [...new Set(homes.map(row => row.class_id))];
      const sources = await pages<{ id: string; institution_id: string; academic_year: string; level: string | null }>((from, to) =>
        service.from("classes").select("id,institution_id,academic_year,level")
          .eq("institution_id", institutionId).eq("academic_year", year)
          .in("id", homeIds).order("id").range(from, to));
      const byStudent = new Map(homes.map(row => [row.student_id, row.class_id]));
      const byClass = new Map(sources.map(row => [row.id, row]));
      for (const studentId of links) {
        const source = byClass.get(byStudent.get(studentId) || "");
        const fromTrack = source && programsForStudent(storedYear?.classes[source.id], studentId,
          school.teachingTracksByCycle[cycle] || []);
        const fromCycle = source && (school.classCycleById[source.id] || inferSchoolCycleFromLevel(source.level));
        if (!source || source.institution_id !== institutionId || source.academic_year !== year ||
          fromCycle !== cycle || !sameSchoolLevel(source.level, level, cycle) ||
          fromTrack?.length !== 1 || fromTrack[0] === classPolicy.tracks[0]) {
          return json({ ok: false, error: "STUDENT_PROGRAM_LINK_STALE" }, 409);
        }
      }
      const profiles = await pages<Student>((from, to) => service.from("students")
        .select("id,institution_id,full_name,first_name,last_name,matricule,birthdate,birth_place,gender,photo_path,photo_updated_at")
        .eq("institution_id", institutionId).in("id", links).order("id").range(from, to));
      if (profiles.length !== links.length) {
        return json({ ok: false, error: "STUDENT_SCOPE_INVALID" }, 409);
      }
      for (const profile of profiles) enrollments.push({ student_id: profile.id, students: profile });
    }
    const students = new Map<string, Student>();
    for (const row of enrollments) {
      const student = Array.isArray(row.students) ? row.students[0] : row.students;
      if (!student || student.id !== row.student_id || student.institution_id !== institutionId) {
        return json({ ok: false, error: "STUDENT_SCOPE_INVALID" }, 409);
      }
      students.set(student.id, student);
    }
    const effectiveClassSize = (track: TeachingTrack) =>
      [...students.keys()].filter(id => !forcedNcStudentIds.has(id) &&
        (cycle !== "primary" || studentTracks(id).includes(track))).length;

    const evaluationById = new Map(evaluations.map(row => [row.id, row]));
    const trackBySubject = new Map(activeSubjects.map(row => [row.subject_id,
      resolveEvaluationTeachingTrack(input.settingsJson, cycle, row.subject_id)]));
    const evaluationTrack = (evaluation: Evaluation): TeachingTrack | null => {
      if (!evaluation.subject_id) return null;
      if (cycle === "primary") return primarySubjectTeachingTrack(input.settingsJson, year, schoolClass.id,
        evaluation.subject_id, parsePrimaryEventTitle(evaluation.title)?.track);
      return classPolicy?.tracks.length === 1 &&
        school.subjectTracksByCycle[cycle]?.[evaluation.subject_id]?.includes(classPolicy.tracks[0])
        ? classPolicy.tracks[0] : trackBySubject.get(evaluation.subject_id) ?? null;
    };
    const studentTracks = (id: string) => classPolicy ? programsForStudent(classPolicy, id, school.teachingTracksByCycle[cycle] || []) : school.teachingTracksByCycle[cycle] || [];
    const snapshotIndex = (snapshots: PublishedScore[]) => {
      const index = new Map<string, PublishedScore[]>();
      for (const snapshot of snapshots) {
        const rows = index.get(snapshot.evaluation_id) || [];
        rows.push(snapshot); index.set(snapshot.evaluation_id, rows);
      }
      return index;
    };
    const currentSnapshotIndex = snapshotIndex(published);
    const eventProblems = (event: PrimaryEvent, rows: Evaluation[], track: TeachingTrack, snapshots = currentSnapshotIndex): string[] => {
      const problems: string[] = [];
      const subjects = new Set<string>();
      for (const row of rows) {
        const marker = parsePrimaryEventTitle(row.title);
        if (marker?.code !== event.code || marker.kind !== event.kind || evaluationTrack(row) !== track) continue;
        if (row.eval_date !== event.date) { problems.push("primary_event_date_mismatch"); continue; }
        const officialSnapshots = snapshots.get(row.id) || [];
        const isOfficiallyPublished = row.is_published &&
          (!row.publication_status || row.publication_status === "published");
        // A draft evaluation with no official snapshot is simply an ungraded
        // discipline for this bulletin. It must not block the student's mean
        // or rank: only published marks participate in a primary event report.
        // If snapshots exist while the evaluation is no longer published, keep
        // failing closed because the official publication is inconsistent.
        if (!isOfficiallyPublished && officialSnapshots.length === 0) continue;
        if (!isOfficiallyPublished) problems.push("primary_event_unpublished_evaluation");
        if (officialSnapshots.some(snapshot =>
            snapshot.publication_version !== row.publication_version || snapshot.subject_id !== row.subject_id))
          problems.push("official_publication_version_mismatch");
        if (row.subject_id && subjects.has(row.subject_id)) problems.push("primary_event_duplicate_subject");
        if (row.subject_id) subjects.add(row.subject_id);
      }
      return problems;
    };
    const officialScores: OfficialEvaluationScore[] = [];
    const publicationProblems: string[] = [];
    for (const row of published) {
      if (!students.has(row.student_id)) continue;
      const evaluation = evaluationById.get(row.evaluation_id);
      if (!evaluation || !evaluation.is_published || (evaluation.publication_status && evaluation.publication_status !== "published")) continue;
      if (!primaryEvent && evaluation.grading_period_id && evaluation.grading_period_id !== period.id) continue;
      // Primaire avec calendrier : sélection exacte de l’événement, jamais un devoir
      // ni une évaluation interne dans un bulletin de composition officielle.
      if (cycle === "primary") {
        if (primaryEvent) {
          const marker = parsePrimaryEventTitle(evaluation.title);
          if (marker?.code !== primaryEvent.code || marker.kind !== primaryEvent.kind || evaluation.eval_date !== primaryEvent.date) continue;
        } else if (evaluation.grading_period_id !== period.id || !isPrimaryComposition(evaluation)) continue;
      }
      if (evaluation.subject_id !== row.subject_id || row.publication_version !== evaluation.publication_version) {
        if (!primaryEvent) publicationProblems.push("official_publication_version_mismatch");
        continue;
      }
      // Null means absent, never a numerical zero.
      if (row.score === null || !row.subject_id) continue;
      const teachingTrack = evaluationTrack(evaluation);
      if (primaryEvent && (!teachingTrack || !primaryEvent.tracks.includes(teachingTrack))) {
        publicationProblems.push("shared_subject_requires_program_specific_evaluations"); continue;
      }
      if (cycle === "primary" && teachingTrack && !studentTracks(row.student_id).includes(teachingTrack)) continue;
      if (cycle === "secondary" && evaluation.subject_component_id && teachingTrack) {
        const allowed = selectProgramComponents(componentRows.filter(component => component.subject_id === row.subject_id),
          { cycle, track: teachingTrack, level, storageLevel: componentStorageLevel(cycle, teachingTrack, level) });
        if (!allowed.some(component => component.id === evaluation.subject_component_id)) {
          publicationProblems.push("evaluation_component_outside_program"); continue;
        }
      }
      officialScores.push({ studentId: row.student_id, evaluationId: row.evaluation_id, subjectId: row.subject_id,
        score: row.score, scale: row.scale, evaluationCoefficient: row.coeff, isCurrentPublished: true,
        componentId: evaluation.subject_component_id, teachingTrack });
    }
    const allPrograms = school.teachingTracksByCycle[cycle] || [];
    const programs = (classPolicy
      ? allPrograms.filter(track => classPolicy.tracks.includes(track))
      : allPrograms).filter(track => !primaryEvent || primaryEvent.tracks.includes(track));
    if (!programs.length) return json({ ok: false, error: "PRIMARY_EVENT_TEACHING_NOT_APPLICABLE" }, 400);
    // The historical secondary-French route, not this specialized calculator,
    // owns ALL French general-secondary marks, coefficients, averages, ranking,
    // conduct (including institution-specific rules), bonuses and decisions.
    const useHistoricalFrench = cycle === "secondary" && programs.includes("french");
    const signatories = readSchoolTeachingSignatories(input.settingsJson);
    let historicalFrenchPrograms = new Map<string, BulletinProgram>();
    let historicalHeadTeacher: unknown = null;
    if (useHistoricalFrench) {
      const history = await input.loadHistoricalFrench({ from: String(period.start_date),
        to: String(period.end_date), academicYear: String(year), verifiedLinkedStudentIds: links });
      if (history.status !== 200) return json({
        ok: false, error: "SECONDARY_FRENCH_HISTORICAL_ENGINE_UNAVAILABLE",
        historicalStatus: history.status,
        historicalError: (history.data as { error?: string } | null)?.error || null,
      }, history.status >= 400 && history.status < 500 ? history.status : 503);
      historicalHeadTeacher = (history.data as { class?: { head_teacher?: unknown } }).class?.head_teacher || null;
      historicalFrenchPrograms = adaptHistoricalFrenchSecondaryBulletins(
        history.data as HistoricalSecondaryFrenchResponse,
        { level, className: schoolClass.label || level, year,
          period: period.label || period.code || "",
          directorName: signatories.french?.name || null },
      );
    }
    const resolved = programs.filter(track => !(useHistoricalFrench && track === "french"))
      .map(track => ({ track, ...resolveProgramCoefficients({
      cycle, level, track, settingsJson: input.settingsJson,
      activeSubjectIds: activeSubjects.map(row => row.subject_id),
      classSubjectIds: classSubjectIds(input.settingsJson, year, schoolClass.id),
      hasLevelCurriculumCatalog: curriculum.length > 0,
      levelSubjectIds: curriculum.filter(row => normalizePedagogicalLevel(row.level_code, cycle) === normalizePedagogicalLevel(level, cycle)).map(row => row.subject_id),
      institutionCoefficients: coefficientRows,
    }) }));
    const subjectNames = new Map(activeSubjects.map(row => {
      const subject = Array.isArray(row.subjects) ? row.subjects[0] : row.subjects;
      return [row.subject_id, row.custom_name || subject?.name || row.subject_id];
    }));
    const ciPrimaryFrench = cycle === "primary" &&
      hasCiPrimaryFrenchReference(input.settingsJson, year, schoolClass.id);
    const ciDenominators = Object.fromEntries(activeSubjects.map(row => {
      const entry = ciPrimaryFrenchEntryForName(subjectNames.get(row.subject_id) || "");
      return [row.subject_id, entry ? ciPrimaryFrenchDenominator(level, entry.code) : 10];
    }));
    const primaryDenominators = cycle === "primary" && reports.primarySubjectScales !== undefined
      ? Object.fromEntries(activeSubjects.map(row => [row.subject_id, primarySubjectScale(input.settingsJson, {
          year, classId: schoolClass.id, level, track: "arabic", subjectId: row.subject_id,
          subjectName: subjectNames.get(row.subject_id) || "",
        })])) : undefined;
    // Read assignments in one batch, accepting both historical subject IDs.
    // A bilingual class can have a different teacher for each teaching track.
    const assignments = await pages<{ id: string; teacher_id: string; subject_id: string | null }>((from, to) =>
      service.from("class_teachers").select("id,teacher_id,subject_id")
        .eq("institution_id", institutionId).eq("class_id", schoolClass.id)
        .is("end_date", null).order("id").range(from, to));
    const resolveSubject = createSchoolSubjectResolver(activeSubjects);
    const teacherIds = [...new Set([...assignments.map(row => row.teacher_id),
      ...(schoolClass.head_teacher_id ? [schoolClass.head_teacher_id] : [])])];
    const teachers = teacherIds.length ? await pages<{ id: string; display_name: string | null }>((from, to) =>
      service.from("profiles").select("id,display_name").eq("institution_id", institutionId)
        .in("id", teacherIds).order("id").range(from, to)) : [];
    const teacherNames = new Map(teachers.map(row => [row.id, row.display_name?.trim() || ""]));
    const subjectTeacher = (subjectId: string) => [...new Set(assignments
      .filter(row => resolveSubject(row.subject_id) === subjectId)
      .map(row => teacherNames.get(row.teacher_id)).filter(Boolean))].join(" / ") || null;
    const programTeacher = (track: TeachingTrack) => {
      const ids = [...new Set(assignments.filter(row => {
        const subjectId = resolveSubject(row.subject_id);
        return subjectId && school.subjectTracksByCycle[cycle]?.[subjectId]?.includes(track);
      }).map(row => row.teacher_id))];
      return ids.length === 1 ? teacherNames.get(ids[0]) || null
        : classPolicy?.tracks.length === 1 && schoolClass.head_teacher_id
          ? teacherNames.get(schoolClass.head_teacher_id) || null : null;
    };
    const primaryTeacherName = (track: TeachingTrack) => {
      if (isBilingualSchool(school)) return programTeacher(track) ||
        (schoolClass.head_teacher_id && programs.length === 1 ? teacherNames.get(schoolClass.head_teacher_id) || null : null);
      // Preserve the previous teacher selection for other primary schools.
      const id = schoolClass.head_teacher_id ||
        (classPolicy?.tracks.length === 1 && teacherIds.length === 1 ? teacherIds[0] : null);
      return id ? teacherNames.get(id) || null : null;
    };
    const scoresByStudent = new Map<string, OfficialEvaluationScore[]>();
    for (const score of officialScores) {
      const rows = scoresByStudent.get(score.studentId) || [];
      rows.push(score); scoresByStudent.set(score.studentId, rows);
    }
    // Récupération de la série officielle uniquement pour le bulletin de passage.
    // Aucun devoir, examen blanc ni évaluation interne ne peut alimenter la MGA.
    const passageMode = cycle === "primary" && level.replace(/[\s.-]/g, "").toUpperCase() !== "CM2" && primaryEvent?.kind === "passage";
    const applicableOrdinaryEvents = passageMode ? primaryCatalog.filter(event =>
      event.kind === "official" && event.levels.includes(level.replace(/[\s.-]/g, "").toUpperCase() as any)) : [];
    const [annualEvaluations, annualPublished] = passageMode
      ? await Promise.all([
        pages<Evaluation>((from, to) => service.from("grade_evaluations")
          .select("id,subject_id,subject_component_id,eval_kind,title,is_published,publication_status,publication_version,grading_period_id,eval_date")
          .eq("class_id", schoolClass.id).gte("eval_date", year.slice(0,4) + "-09-01")
          .lte("eval_date", year.slice(5) + "-08-31").order("id").range(from,to)),
        pages<PublishedScore>((from,to) => service.from("grade_published_scores")
          .select("id,student_id,evaluation_id,subject_id,score,scale,coeff,publication_version")
          .eq("institution_id",institutionId).eq("class_id",schoolClass.id).eq("is_current",true)
          .gte("eval_date",year.slice(0,4) + "-09-01").lte("eval_date",year.slice(5) + "-08-31")
          .order("id").range(from,to)),
      ]) : [[], []] as [Evaluation[], PublishedScore[]];
    const annualEvaluationById = new Map(annualEvaluations.map(row => [row.id, row]));
    const annualScoresByEvent = new Map<string, OfficialEvaluationScore[]>();
    for (const score of annualPublished) {
      const evalRow = annualEvaluationById.get(score.evaluation_id);
      const marker = parsePrimaryEventTitle(evalRow?.title);
      if (!marker || (marker.kind !== "official" && marker.kind !== "passage") ||
          !evalRow?.is_published || (evalRow.publication_status && evalRow.publication_status !== "published") ||
          score.publication_version !== evalRow.publication_version || !score.subject_id ||
          evalRow.subject_id !== score.subject_id || score.score === null || !students.has(score.student_id)) continue;
      const configured = primaryCatalog.find(event => event.code === marker.code && event.kind === marker.kind);
      if (!configured || evalRow.eval_date !== configured.date ||
          !configured.levels.includes(level.replace(/[\s.-]/g, "").toUpperCase() as any)) continue;
      const eventTrack = evaluationTrack(evalRow);
      if (!eventTrack || !configured.tracks.includes(eventTrack) || !studentTracks(score.student_id).includes(eventTrack)) continue;
      const entry: OfficialEvaluationScore = {
        studentId: score.student_id, evaluationId: score.evaluation_id,
        subjectId: score.subject_id, score: score.score, scale: score.scale,
        evaluationCoefficient: score.coeff, isCurrentPublished: true,
        componentId: evalRow.subject_component_id, teachingTrack: eventTrack,
      };
      const list = annualScoresByEvent.get(configured.code) || [];
      list.push(entry); annualScoresByEvent.set(configured.code, list);
    }
    const primaryProblemsByTrack = new Map(programs.map(track => [track,
      primaryEvent ? eventProblems(primaryEvent, evaluations, track) : []]));
    const annualSnapshotIndex = snapshotIndex(annualPublished);
    const annualProblemsByEventTrack = new Map(applicableOrdinaryEvents.flatMap(event =>
      programs.map(track => [`${event.code}:${track}`, eventProblems(event, annualEvaluations, track, annualSnapshotIndex)] as const)));
    const eventDenominatorsByTrack = new Map((primaryEvent ? programs : []).map(track => [track, Object.fromEntries(activeSubjects.map(subject => [subject.subject_id,
      primarySubjectScale(input.settingsJson, { year, classId: schoolClass.id, level, track,
        subjectId: subject.subject_id, subjectName: subjectNames.get(subject.subject_id) || "" })]))]));
    const results = [...students.values()].map(student => ({ student, drafts: resolved.filter(policy => cycle !== "primary" || studentTracks(student.id).includes(policy.track)).map(policy => buildProgramBulletinDraft({
      studentId: student.id, cycle, level, track: policy.track, school, reports, officialScores: scoresByStudent.get(student.id) || [],
      subjectComponents: cycle !== "secondary" ? undefined : policy.policies.flatMap(subject => selectProgramComponents(
        componentRows.filter(component => component.subject_id === subject.subjectId),
        { cycle, track: policy.track, level, storageLevel: componentStorageLevel(cycle, policy.track, level) })),
      resolvedPolicies: policy.policies, configurationProblems: [...policy.problems, ...publicationProblems, ...(primaryProblemsByTrack.get(policy.track) || [])],
      ...(ciPrimaryFrench && policy.track === "french" ? { primaryCiDenominators: ciDenominators } : {}),
      ...(primaryEvent ? { primarySubjectDenominators: eventDenominatorsByTrack.get(policy.track) }
        : cycle === "primary" && policy.track === "arabic" && primaryDenominators
          ? { primarySubjectDenominators: primaryDenominators } : {}),
    })) }));
    const ranksByProgram = new Map(programs.map(track => [track, buildPedagogicalRanks(results.filter(row => cycle !== "primary" || studentTracks(row.student.id).includes(track)).map(row => {
      const draft = row.drafts.find(item => item.track === track);
      return { studentId: row.student.id, average: draft?.generalAverage ?? null, complete: draft?.status === "ready" };
    }))]));

    const subjectTotals = new Map<string, { total: number; count: number }>();
    if (cycle === "primary") for (const result of results) for (const draft of result.drafts) {
      for (const subject of draft.subjects) if (subject.average !== null) {
        const key = `${draft.track}:${subject.subjectId}`;
        const tally = subjectTotals.get(key) || { total: 0, count: 0 };
        tally.total += subject.average; tally.count += 1; subjectTotals.set(key, tally);
      }
    }
    const documents: SpecializedBulletinPayload["documents"] = results
      .filter(row => !forcedNcStudentIds.has(row.student.id))
      .filter(row => cycle !== "primary" || row.drafts.length > 0)
      .map(({ student, drafts }) => {
      const document: BulletinDocument = {
        school: { name: input.institutionName || "", code: input.institutionCode, isFrancoArabic: isBilingualSchool(school),
          generalDirectorName: input.institutionHeadName, generalDirectorTitle: input.institutionHeadTitle },
        student: { id: student.id, firstName: student.first_name || "", lastName: student.last_name || student.full_name || "",
          matricule: student.matricule, birthDate: student.birthdate, birthPlace: student.birth_place,
          gender: student.gender, photoUrl: buildProtectedStudentPhotoUrl(student) },
      };
      const historicalFrench = useHistoricalFrench ? historicalFrenchPrograms.get(student.id) : null;
      const missingHistoricalSubjects = historicalFrench && isBilingualSchool(school)
        ? (classSubjectIds(input.settingsJson, year, schoolClass.id) || []).filter(subjectId =>
          subjectNames.has(subjectId) && school.subjectTracksByCycle[cycle]?.[subjectId]?.includes("french") &&
          !historicalFrench.subjects.some(subject => subject.id === subjectId)) : [];
      if (historicalFrench) document.french = { ...historicalFrench, subjects: [
        ...historicalFrench.subjects,
        ...missingHistoricalSubjects.map(subjectId => ({ id: subjectId, name: subjectNames.get(subjectId)!,
          teacherName: subjectTeacher(subjectId), coefficient: null, average: null })),
      ] };
      for (const draft of drafts) {
        const rank = ranksByProgram.get(draft.track)?.get(student.id) ?? null;
        const isCiPrimaryFrench = ciPrimaryFrench && draft.track === "french";
        // A Franco-Arabic preview must retain its configured curriculum even
        // before marks are published. Empty cells never contribute a zero.
        const showCurriculum = isBilingualSchool(school);
        const configuredIds = classSubjectIds(input.settingsJson, year, schoolClass.id) || [];
        const displaySubjects = [...draft.subjects];
        if (showCurriculum) for (const subjectId of configuredIds) {
          if (!subjectNames.has(subjectId) || !school.subjectTracksByCycle[cycle]?.[subjectId]?.includes(draft.track) ||
              displaySubjects.some(row => row.subjectId === subjectId)) continue;
          displaySubjects.push({ subjectId, coefficient: null, includeInAverage: true, average: null, evaluatedCount: 0 });
        }
        const rawSubjectRows = displaySubjects
          .filter(subject => showCurriculum || cycle !== "primary" || (typeof subject.average === "number" && Number.isFinite(subject.average)))
          .map(subject => ({ id: subject.subjectId,
            name: subjectNames.get(subject.subjectId) || subject.subjectId,
            teacherName: showCurriculum ? subjectTeacher(subject.subjectId) : undefined,
            coefficient: subject.coefficient, average: subject.average,
            classAverage: (() => { const tally = subjectTotals.get(`${draft.track}:${subject.subjectId}`);
              return tally?.count ? Math.round(tally.total / tally.count * 100) / 100 : null; })(),
            includeInAverage: subject.includeInAverage, denominator: subject.denominator, components: subject.components }));
        const bulletinSubjectRows = isCiPrimaryFrench
          ? ciPrimaryFrenchBulletinRows(level, rawSubjectRows, showCurriculum) : rawSubjectRows;
        const annualOrdinary = passageMode ? applicableOrdinaryEvents.filter(event => event.tracks.includes(draft.track)).map(event => {
          const policy = resolved.find(item => item.track === draft.track);
          const row = policy && buildProgramBulletinDraft({
            studentId: student.id, cycle, level, track: draft.track, school, reports,
            officialScores: annualScoresByEvent.get(event.code) || [],
            resolvedPolicies: policy.policies, configurationProblems: [...policy.problems, ...(annualProblemsByEventTrack.get(`${event.code}:${draft.track}`) || [])],
            ...(ciPrimaryFrench && draft.track === "french" ? { primaryCiDenominators: ciDenominators } : {}),
            primarySubjectDenominators: eventDenominatorsByTrack.get(draft.track),
          });
          return { label: event.label, average: row?.status === "ready" ? row.generalAverage : null };
        }) : [];
        const annualComplete = passageMode && annualOrdinary.length > 0 &&
          annualOrdinary.every(item => item.average !== null) && draft.status === "ready";
        const annualAverage = annualComplete ? primaryPassageAverage(
          annualOrdinary.map(item => item.average as number), draft.generalAverage) : null;
        const annualDecision = annualAverage === null ? null :
          (annualAverage >= (draft.maximumScore || 10) / 2 ? "ADMIS" : "AVIS DU CONSEIL DES MAÎTRES REQUIS");
        const program: BulletinProgram = { track: draft.track, cycle: SCHOOL_CYCLE_OPTIONS.find(option => option.id === cycle)?.label || cycle, level, className: schoolClass.label || level,
          ciPrimaryFrench: isCiPrimaryFrench,
          primarySubjectScores: !!primaryEvent || isCiPrimaryFrench || (cycle === "primary" && draft.track === "arabic" && primaryDenominators !== undefined),
          teacherName: cycle === "primary" ? primaryTeacherName(draft.track) : null,
          year, period: period.label || period.code || "", denominator: draft.maximumScore || 0,
          subjects: bulletinSubjectRows,
          generalAverage: draft.generalAverage, rank, classSize: effectiveClassSize(draft.track),
          ...(passageMode ? { primaryAnnual: { ordinary: annualOrdinary,
            ordinaryAverage: annualComplete ? Math.round((annualOrdinary.reduce((sum, item) => sum + (item.average as number), 0) / annualOrdinary.length) * 100) / 100 : null,
            passageAverage: draft.generalAverage, annualAverage, decision: annualDecision } } : {}),
          appreciation: draft.status === "ready" ? null : "Résultats incomplets — configuration ou notes à vérifier.",
          directorName: signatories[draft.track]?.name || (!isBilingualSchool(school) ? input.institutionHeadName : null) || null,
        };
        document[draft.track] = program;
      }
      const readiness: Partial<Record<TeachingTrack, boolean>> =
        Object.fromEntries(drafts.map(draft => {
          const program = document[draft.track];
          const annualReady = !passageMode || (program?.primaryAnnual?.annualAverage != null);
          return [draft.track, draft.status === "ready" && annualReady];
        }));
      if (useHistoricalFrench) readiness.french = historicalFrench != null && missingHistoricalSubjects.length === 0;
      const errors = [...drafts.flatMap(row => row.problems)];
      if (passageMode && !drafts.every(draft => readiness[draft.track])) errors.push("PRIMARY_ANNUAL_INCOMPLETE");
      if (useHistoricalFrench && !historicalFrench) errors.push("SECONDARY_FRENCH_STUDENT_MISSING_IN_HISTORICAL_RESULT");
      if (missingHistoricalSubjects.length) errors.push("SECONDARY_FRENCH_CURRICULUM_INCOMPLETE");
      // Valid historical NC is preserved, never silently converted to 0.
      const problemsByProgram = Object.fromEntries(drafts.map(draft => [draft.track,
        [...new Set([...draft.problems, ...(passageMode && !readiness[draft.track] ? ["PRIMARY_ANNUAL_INCOMPLETE"] : [])])]]));
      if (useHistoricalFrench && !historicalFrench) problemsByProgram.french = ["SECONDARY_FRENCH_STUDENT_MISSING_IN_HISTORICAL_RESULT"];
      if (missingHistoricalSubjects.length) problemsByProgram.french = ["SECONDARY_FRENCH_CURRICULUM_INCOMPLETE"];
      return { studentId: student.id, document, problemsByProgram,
        ready: (cycle === "primary" ? drafts.map(draft => draft.track) : programs).every(track => readiness[track] === true),
        programReadiness: readiness, problems: [...new Set(errors)] };
    });
    return json({ ok: true, class: { ...schoolClass, label: schoolClass.label || level, head_teacher: historicalHeadTeacher },
      period: { from: period.start_date, to: period.end_date, label: period.label, academic_year: year },
      subjects: [], items: [], specialized: { engine: "specialized", cycle, format: selectedBulletinFormat(reports, cycle),
        coefficientSource: reports.coefficientSource === "program" ? "program" : "institution", programs, documents,
        school: { ...input.schoolDetails, name: input.institutionName || "", code: input.institutionCode,
          isFrancoArabic: isBilingualSchool(school), generalDirectorName: input.institutionHeadName,
          generalDirectorTitle: input.institutionHeadTitle } },
    });
  } catch (error) {
    return json({ ok: false, error: error instanceof Error ? error.message : "SPECIALIZED_DATA_UNAVAILABLE" }, 503);
  }
}
