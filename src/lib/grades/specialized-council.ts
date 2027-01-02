import type { SpecializedBulletinPayload } from "@/lib/server/specialized-bulletin";
import type { TeachingTrack } from "@/lib/school-cycles";

function on20(value: number | null | undefined, scale: number | null | undefined) {
  if (typeof value !== "number" || !Number.isFinite(value) ||
      typeof scale !== "number" || !Number.isFinite(scale) || scale <= 0) return null;
  return Math.round(value * 20 / scale * 100) / 100;
}

/** Presentation adapter only: no recomputation of official grades/ranks and
 * no combining of the two programmes. The common PV uses a /20 scale. */
export function specializedCouncilRows(payload: SpecializedBulletinPayload, track: TeachingTrack) {
  if (payload.engine !== "specialized" || !payload.programs.includes(track))
    throw new Error("Cet enseignement n'est pas disponible pour cette classe.");
  const subjects = new Map<string, { subject_id: string; subject_name: string; coeff_bulletin: number; include_in_average?: boolean }>();
  const items = payload.documents.flatMap(entry => {
    const program = entry.document[track];
    if (!program) return [];
    const student = entry.document.student;
    const ready = entry.programReadiness?.[track] === true;
    const general = ready ? on20(program.generalAverage, program.denominator) : null;
    const per_subject = program.subjects.map(subject => {
      subjects.set(subject.id, { subject_id: subject.id, subject_name: subject.name,
        coeff_bulletin: subject.coefficient ?? 0, include_in_average: subject.includeInAverage });
      return { subject_id: subject.id, avg20: ready ? on20(subject.average, subject.denominator ?? program.denominator) : null,
        subject_rank: ready ? subject.subjectRank ?? null : null, teacher_name: subject.teacherName ?? program.teacherName ?? null };
    });
    return [{ student_id: entry.studentId, full_name: [student.lastName, student.firstName].filter(Boolean).join(" ") || student.matricule || "Élève sans nom",
      matricule: student.matricule ?? null, birthdate: student.birthDate ?? null, gender: student.gender ?? null,
      general_avg: general, source_rank: general !== null ? program.rank ?? null : null,
      general_avg_is_complete: ready, per_subject }];
  });
  return { subjects: Array.from(subjects.values()), items };
}
