import { compareArabicClassListStudents } from "../class-list-arabic";

type GradeRosterStudent = {
  first_name?: string | null;
  last_name?: string | null;
  full_name?: string | null;
  full_name_ar?: string | null;
  matricule?: string | null;
};

export type ClassDeviceGradeRosterItem = {
  id: string;
  full_name: string;
  matricule: string | null;
};

/** Presentation only. The authorized enrollment student ID remains the grade key.
 * Use the same comparator as the Arabic printed class list; retain French fallback
 * for pupils whose Arabic transcription is not yet available.
 */
export function formatClassDeviceGradeRoster(
  enrollments: readonly { student_id: string; students?: GradeRosterStudent | null }[],
  isArabicClass: boolean,
): ClassDeviceGradeRosterItem[] {
  const rows = enrollments.map(row => {
    const st = row.students || {};
    const last = st.last_name ?? "";
    const first = st.first_name ?? "";
    const frenchName = [last, first].filter(x => !!x && x.trim().length > 0).join(" ").trim()
      || (isArabicClass ? String(st.full_name || "").trim() : "") || "—";
    return {
      id: row.student_id,
      full_name: frenchName,
      full_name_ar: st.full_name_ar,
      first_name: st.first_name,
      last_name: st.last_name,
      matricule: st.matricule ?? null,
    };
  });
  rows.sort(isArabicClass ? compareArabicClassListStudents :
    (a, b) => a.full_name.localeCompare(b.full_name, "fr"));
  return rows.map(row => ({
    id: row.id,
    matricule: row.matricule,
    full_name: (isArabicClass ? String(row.full_name_ar || "").trim() : "") || row.full_name,
  }));
}
