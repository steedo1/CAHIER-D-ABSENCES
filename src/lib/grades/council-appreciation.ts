/** Appréciation du conseil de classe, indépendante des distinctions et sanctions. */
export function computeCouncilAppreciationText(generalAvg: number | null | undefined): string {
  if (generalAvg == null || !Number.isFinite(generalAvg) || generalAvg < 0 || generalAvg > 20) return "Conseil à compléter.";
  if (generalAvg >= 18) return "Excellent";
  if (generalAvg >= 16) return "Très bien";
  if (generalAvg >= 14) return "Bien";
  if (generalAvg >= 12) return "Assez bien";
  if (generalAvg >= 10) return "Passable";
  if (generalAvg >= 7) return "Insuffisant";
  return "Faible";
}
