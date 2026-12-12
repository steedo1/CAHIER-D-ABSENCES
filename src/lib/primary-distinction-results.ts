import type { SpecializedBulletinPayload } from "@/lib/server/specialized-bulletin";
import type { TeachingTrack } from "@/lib/school-cycles";

/** Normalize only for the existing distinction rules (/20). The UI keeps /10.
 * Never rank an incomplete, unpublished or differently scoped bulletin. */
export function primaryDistinctionRows(payload: SpecializedBulletinPayload, track: TeachingTrack) {
  if (payload.cycle !== "primary" || !payload.programs.includes(track)) throw Error("Cursus primaire indisponible.");
  return payload.documents.flatMap(row => {
    const program = row.document[track];
    if (!program) return [];
    const value = program.generalAverage;
    const complete = row.programReadiness[track] === true &&
      !(row.problemsByProgram?.[track] || []).length &&
      typeof value === "number" && Number.isFinite(value) &&
      program.denominator === 10 && value >= 0 && value <= 10;
    return [{
      student_id: row.studentId,
      full_name: [row.document.student.lastName,row.document.student.firstName].filter(Boolean).join(" "),
      matricule: row.document.student.matricule || null,
      photo_url: row.document.student.photoUrl || null,
      general_avg: complete ? value * 2 : null,
      rank: complete ? program.rank ?? null : null,
      coverage_is_complete: complete,
      conduct_avg: null,
      conductDetails: null,
    }];
  });
}

/** Academic-only honour roll is an explicit school choice, never an inferred
 * replacement for a missing conduct score. Existing academic thresholds are
 * stored on /20, so the normalized official primary average is comparable. */
export function primaryAcademicHonour(
  average20: number | null,
  complete: boolean,
  settings: import("./distinctions").StudentDistinctionSettings,
): import("./distinctions").StudentEligibilityResult {
  if (!complete || average20 === null || !Number.isFinite(average20) || average20 < 0 || average20 > 20)
    return {status:"review",tier:null,reasons:["Résultats officiels incomplets"]};
  if (settings.independent_absence_limit_enabled)
    return {status:"review",tier:null,reasons:["Limite d’absences activée : justificatif requis"]};
  const tiers = ["excellence","felicitations","encouragement"] as const;
  const tier = tiers.find(key=>average20 >= settings.tiers[key].average_min);
  return tier ? {status:"eligible",tier,reasons:[]} : {
    status:"ineligible",tier:null,reasons:["Moyenne inférieure au seuil de mérite ("+(settings.tiers.encouragement.average_min/2).toFixed(2)+"/10)"],
  };
}
