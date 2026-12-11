/** Affichage uniquement : ne modifie ni la fiche établissement ni les données d'émission. */
export function formatBulletinRegionalDirection(value: unknown): string {
  const raw = String(value ?? "").trim().replace(/\s+/g, " ");
  if (!raw) return "";
  // Respecter les intitulés administratifs déjà complets ou non régionaux.
  if (/^(?:direction\b|inspection\b|IEPP\b|DREN\b(?!A)|DDENA\b)/i.test(raw)) return raw;
  const place = raw.replace(/^D\.?\s*R\.?\s*E\.?\s*N\.?\s*A\.?(?:\s*[-:–]\s*|\s+|$)/i, "").trim();
  const title = "Direction régionale de l’Éducation nationale et de l’Alphabétisation";
  if (!place) return title;
  const city = place.replace(/^(?:de\s+|d['’])/i, "").trim();
  if (!city) return title;
  return title + (/^[aeiouyàâéèêëîïôùûü]/i.test(city) && !/^y/i.test(city) ? " d’" : " de ") + city;
}
