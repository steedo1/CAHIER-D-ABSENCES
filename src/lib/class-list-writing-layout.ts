/** A4 landscape, 6 mm margins: 285 mm usable width. Identity uses 51%.
 * Never make handwriting cells narrower than about 11 mm. Balance the groups
 * so a final subject is not isolated on its own sheet.
 * This helper changes presentation only, not curriculum or marks.
 */
export function groupWritingSubjects<T>(subjects: readonly T[], resultColumns = 0): T[][] {
  if (!subjects.length) return [[]];
  const max = Math.floor((49 - Math.max(0, Math.min(2, resultColumns)) * 6) * 285 / 100 / 11.5);
  const groupCount = Math.ceil(subjects.length / max);
  const size = Math.ceil(subjects.length / groupCount);
  return Array.from({ length: groupCount }, (_, i) => subjects.slice(i * size, (i + 1) * size));
}

export function primaryNoteWidth(subjectCount: number, resultColumns = 0): string {
  return ((49 - Math.max(0, Math.min(2, resultColumns)) * 6) / Math.max(subjectCount, 1)) + "%";
}

/** About 7 mm per row, with space for the bilingual school header. */
export function writingPageSize(studentCount: number): number {
  const pages = Math.max(1, Math.ceil(studentCount / 16));
  return Math.max(1, Math.ceil(studentCount / pages));
}
