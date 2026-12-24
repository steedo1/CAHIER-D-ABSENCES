import { primaryArabicSubjectLabel, primaryArabicDisplayOverride, readPrimaryArabicLabelOverrides } from "@/lib/primary-arabic-bulletin-labels";
import { parseSchoolCyclesSettings, resolveSchoolCycleForClass } from "@/lib/school-cycles";
import { readStudentProgramSettings } from "@/lib/school-student-programs";
import { primarySubjectTeachingTrack } from "@/lib/grades/primary-subject-scale";

/** Read-only decoration: never substitute the display label into grading rules or IDs. */
export function epcPrimaryArabicSubjectLabel(context: {
  institutionCode?: string | null; settings: unknown; cycle?: string | null; track?: string | null;
  subjectId?: string | null; label: string;
}): string {
  const { institutionCode, settings, cycle, track, subjectId, label } = context;
  if (institutionCode !== "E020684" || cycle !== "primary" || track !== "arabic" || !subjectId) return label;
  return primaryArabicDisplayOverride(readPrimaryArabicLabelOverrides(settings), subjectId, cycle, track)
    || primaryArabicSubjectLabel(label) || label;
}

/** Administrative views have authorized class context, not a track parameter. Ambiguous/shared classes stay unchanged. */
export function epcPrimaryArabicClassSubjectLabel(context: {
  institutionCode?: string | null; settings: unknown; classId: string; academicYear: string;
  level?: string | null; subjectId?: string | null; label: string;
}): string {
  const { institutionCode, settings, classId, academicYear, level, subjectId, label } = context;
  if (institutionCode !== "E020684" || !subjectId) return label;
  const school = parseSchoolCyclesSettings(settings);
  const cycle = school.enabled ? resolveSchoolCycleForClass({ id: classId, level }, school) : null;
  if (cycle !== "primary") return label;
  const classTracks = readStudentProgramSettings(settings).years[academicYear]?.classes[classId]?.tracks;
  if (classTracks?.length !== 1 || classTracks[0] !== "arabic") return label;
  const track = primarySubjectTeachingTrack(settings, academicYear, classId, subjectId);
  return epcPrimaryArabicSubjectLabel({ institutionCode, settings, cycle, track, subjectId, label });
}
