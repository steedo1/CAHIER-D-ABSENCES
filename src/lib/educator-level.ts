/**
 * Niveau de suivi des éducateurs : dans l'ancien secondaire général,
 * classes.level utilise "5e" tandis que formation_level_code utilise "5eme".
 * Seules ces variantes non ambiguës sont réunies ; les autres niveaux et
 * les formations techniques/professionnelles conservent leurs codes exacts.
 */
export function canonicalEducatorLevel(
  value: unknown,
  educationType: string,
): string {
  const raw = String(value ?? "").trim();
  if (educationType !== "general_secondary") return raw;

  const compact = raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[\s._-]/g, "");

  const secondaryMatch = compact.match(/^([3-6])(?:e|eme)$/);
  if (secondaryMatch) return `${secondaryMatch[1]}e`;

  return raw;
}

// Printed class lists must understand the official formation level stored
// alongside the historical class label. This helper is for display only:
// educator access/authorization keeps its existing scope.
export function educatorAssignmentMatchesRosterClass(
  assignment: { class_id?: string | null; level?: string | null },
  classe: { id: string; level?: string | null; formation_level_code?: string | null; education_type?: string | null },
): boolean {
  const classId = String(assignment.class_id ?? "").trim();
  if (classId) return classId === classe.id;
  const assigned = String(assignment.level ?? "").trim();
  if (!assigned) return false;
  const educationType = classe.education_type || "general_secondary";
  const candidates = [classe.level];
  if (educationType === "general_secondary") candidates.push(classe.formation_level_code);
  return candidates.some(level => Boolean(level) &&
    canonicalEducatorLevel(level, educationType) === canonicalEducatorLevel(assigned, educationType));
}

/** Pick a single assigned educator, preferring an explicit class assignment.
 * Ambiguous assignments must not be printed as if they were confirmed. */
export function assignedRosterEducatorId(
  rows: readonly { profile_id: string; class_id?: string | null; level?: string | null }[],
  classe: Parameters<typeof educatorAssignmentMatchesRosterClass>[1],
  eligibleIds: ReadonlySet<string>,
): string | null {
  const matches = rows.filter(row => eligibleIds.has(row.profile_id) && educatorAssignmentMatchesRosterClass(row, classe));
  const specific = matches.filter(row => row.class_id === classe.id);
  const ids = new Set((specific.length ? specific : matches).map(row => row.profile_id));
  return ids.size === 1 ? [...ids][0] : null;
}
