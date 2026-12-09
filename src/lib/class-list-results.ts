// Shared display logic for the class-list preview and downloadable PDF.
export type ClassListResult = { average: number | null; rank: number | null; size?: number; denominator?: number };
export type AverageTone = "pass" | "near" | "low";
export const averagePalette: Record<AverageTone, { fill: string; text: string }> = {
  pass: { fill: "#dcfce7", text: "#166534" },
  near: { fill: "#fef3c7", text: "#92400e" },
  low: { fill: "#fee2e2", text: "#991b1b" },
};
function ratio(value: ClassListResult | undefined): number | null {
  if (!value || value.average == null || !Number.isFinite(value.average)) return null;
  const scale = value.denominator ?? 20;
  return Number.isFinite(scale) && scale > 0 ? value.average / scale : null;
}
export function rosterAverageTone(value: ClassListResult | undefined): AverageTone | undefined {
  const score = ratio(value);
  return score == null ? undefined : score >= 0.5 ? "pass" : score >= 0.4 ? "near" : "low";
}
// The alphabetic input is already sorted. Stable ties retain that order;
// non-ranked pupils follow ranked pupils, even when an average is available.
export function compareRosterMerit(a: ClassListResult | undefined, b: ClassListResult | undefined, mixedSeries = false): number {
  const aa = ratio(a), bb = ratio(b);
  const ar = a?.rank != null && a.rank > 0 && aa != null;
  const br = b?.rank != null && b.rank > 0 && bb != null;
  if (ar !== br) return ar ? -1 : 1;
  if (!ar || aa == null || bb == null) return 0;
  return mixedSeries ? bb - aa || (a!.rank! - b!.rank!) : a!.rank! - b!.rank!;
}
const normalized = (value: unknown) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
export function rosterSeriesFamily(label: unknown, level: unknown, codes: Array<string | null | undefined>): "1ere" | "tle" | null {
  const labels = [normalized(label), normalized(level)];
  // A generic physical A class, or A1/A2 pupils registered in a general A class.
  if (labels.some(v => /^(1ere|1re|premiere|1)a(1|2)?$/.test(v))) return "1ere";
  if (labels.some(v => /^(tle|terminale|term|t)a(1|2)?$/.test(v))) return "tle";
  const first = codes.some(v => v === "1ereA1" || v === "1ereA2");
  const last = codes.some(v => v === "tleA1" || v === "tleA2");
  return first && !last ? "1ere" : last && !first ? "tle" : null;
}
export function rosterSeriesValues(values: Record<string, ClassListResult>, seriesById: ReadonlyMap<string,string>, choices: readonly string[]): Record<string, ClassListResult> {
  if (![...seriesById.values()].some(code => choices.includes(code))) return values;
  const result: Record<string, ClassListResult> = {};
  for (const [id, value] of Object.entries(values)) {
    result[id] = { ...value, rank: null, size: undefined };
  }
  for (const code of choices) {
    const members = [...seriesById.entries()].filter(([, series]) => series === code).map(([id]) => id);
    const ranked = members.filter(id => result[id]?.average != null && Number.isFinite(result[id].average))
      .sort((a,b) => result[b].average! - result[a].average!);
    let previous: number | null = null, rank = 0;
    ranked.forEach((id, index) => {
      const average = result[id].average!;
      if (average !== previous) { rank = index + 1; previous = average; }
      result[id] = { ...result[id], rank, size: members.length };
    });
  }
  return result;
}
