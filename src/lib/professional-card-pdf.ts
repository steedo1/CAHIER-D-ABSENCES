import type PDFKit from "pdfkit";
import { CARD_WIDTH_MM, CARD_HEIGHT_MM, cardSheetPosition, schoolCardMinistry, type CardSchool } from "./school-cards";
import { documentNationalEmblem } from "./document-national-emblem";

/** Independent professional-card renderer: never reuses a pupil identity or a pupil verification token.
 * Assets must be validated by the institution; no fictitious logo, QR, stamp or signature is generated. */
export type ProfessionalCard = {
  id: string; name: string; functionLabel: string; matricule: string;
  issuedOn: string; expiresOn: string; year: string;
};
export type ProfessionalCardAssets = {
  logo?: string; schoolPhoto?: string; portrait?: string; stamp?: string; signature?: string; qr?: string;
};
export type ProfessionalSchool = CardSchool & { location?: string; address?: string; email?: string; website?: string };
const navy = "#10346A", gold = "#D6AA3A", ink = "#10233E", pale = "#E9EFF8";
const mm = (x: number) => x * 72 / 25.4;
const rect = (d: PDFKit.PDFDocument, x: number, y: number, w: number, h: number, color: string) =>
  d.rect(mm(x), mm(y), mm(w), mm(h)).fill(color);
function label(d: PDFKit.PDFDocument, value: string, x: number, y: number, w: number, size: number,
  color = ink, bold = false, align: "left" | "center" | "right" = "left") {
  d.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(size).fillColor(color);
  while (d.widthOfString(value) > mm(w) && size > 3.5) d.fontSize(size -= .2);
  d.text(value, mm(x), mm(y), { width: mm(w), height: mm(3.7), align, lineBreak: false, ellipsis: true });
}
function image(d: PDFKit.PDFDocument, value: string | undefined, x: number, y: number, w: number, h: number) {
  if (value) d.image(value, mm(x), mm(y), { fit: [mm(w), mm(h)], align: "center", valign: "center" });
}
function formatDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(value + "T00:00:00Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return value;
  return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(date);
}
export function professionalCardWarnings(card: ProfessionalCard, assets: ProfessionalCardAssets) {
  const validDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10) === v;
  return [
    !card.name.trim() && "Nom absent", !card.functionLabel.trim() && "Fonction absente",
    !card.matricule.trim() && "Matricule absent", !validDate(card.issuedOn) && "Date de délivrance invalide",
    !validDate(card.expiresOn) && "Date d’expiration invalide",
    card.expiresOn < card.issuedOn && "Dates incohérentes",
    !assets.portrait && "Photo absente", !assets.logo && "Logo absent",
    !assets.signature && "Signature autorisée absente", !assets.stamp && "Cachet autorisé absent",
    !assets.qr && "QR de vérification absent",
  ].filter((v): v is string => Boolean(v));
}
export function renderProfessionalCard(d: PDFKit.PDFDocument, card: ProfessionalCard, school: ProfessionalSchool,
  assets: ProfessionalCardAssets, x = 0, y = 0, preview = true) {
  const warnings = professionalCardWarnings(card, assets);
  if (!preview && warnings.length) throw Error(warnings.join(" ; "));
  d.save().translate(mm(x), mm(y));
  d.roundedRect(0, 0, mm(CARD_WIDTH_MM), mm(CARD_HEIGHT_MM), mm(2)).clip();
  rect(d, 0, 0, CARD_WIDTH_MM, CARD_HEIGHT_MM, "#FFFFFF");
  image(d, documentNationalEmblem(school.country_name), 3, 1, 10, 9);
  label(d, (school.country_name || "République de Côte d’Ivoire").toUpperCase(), 15, 1.2, 56, 8.1, ink, true, "center");
  label(d, school.country_motto || "Union – Discipline – Travail", 15, 4.4, 56, 5.6, ink, false, "center");
  label(d, schoolCardMinistry(school, card.year), 14, 7.1, 57, 5.4, ink, true, "center");
  rect(d, 71.5, 0, 3.7, 10, "#F28A25"); rect(d, 75.2, 0, 3.7, 10, "#FFFFFF"); rect(d, 78.9, 0, 3.7, 10, "#13824B");
  rect(d, 0, 10.6, CARD_WIDTH_MM, 9.1, navy);
  image(d, assets.schoolPhoto, 68, 10.6, 17.6, 12.5);
  d.circle(mm(11), mm(15.2), mm(6)).fillAndStroke("#FFFFFF", gold);
  image(d, assets.logo, 6, 10.2, 10, 10);
  label(d, school.name.toUpperCase(), 18, 11.7, 49, 11, "#FFFFFF", true, "center");
  label(d, school.location || "", 18, 16, 49, 6, "#FFFFFF", false, "center");
  d.roundedRect(mm(21), mm(19), mm(57), mm(5.2), mm(2.4)).fill(gold);
  label(d, "CARTE D’IDENTITÉ PROFESSIONNELLE", 22, 20.2, 55, 7.6, ink, true, "center");
  d.roundedRect(mm(4), mm(24.8), mm(17.2), mm(19.6), mm(1)).fillAndStroke(pale, gold);
  image(d, assets.portrait, 4.4, 25.2, 16.4, 18.8);
  const rows: [string, string][] = [["Nom et Prénoms", card.name], ["Fonction", card.functionLabel], ["Matricule", card.matricule]];
  rows.forEach(([title, value], i) => {
    const top = 25 + 3.7 * i;
    d.roundedRect(mm(23), mm(top), mm(45), mm(3.2), mm(.65)).fill(pale);
    label(d, title, 24, top + .5, 16.5, 5.8, navy, true);
    label(d, value, 41, top + .5, 26, 6.8, ink, true);
  });
  label(d, "Date de délivrance", 23, 36.7, 20, 5.1, navy);
  label(d, formatDate(card.issuedOn), 23, 39, 20, 5.8, ink, true);
  label(d, "Date d’expiration", 44, 36.7, 19, 5.1, navy);
  label(d, formatDate(card.expiresOn), 44, 39, 19, 5.8, ink, true);
  image(d, assets.qr, 72.3, 25, 8.5, 8.5);
  image(d, assets.stamp, 64, 35.5, 8, 8.5);
  label(d, "Le Directeur des études", 72, 35.5, 12.5, 4.9, navy, true, "center");
  image(d, assets.signature, 72.5, 38.5, 11, 5.2);
  rect(d, 0, 45.2, CARD_WIDTH_MM, .35, gold);
  rect(d, 0, 45.55, CARD_WIDTH_MM, 8.45, navy);
  label(d, school.address || "", 4, 46.5, 77, 5.2, "#FFFFFF");
  label(d, [school.phone, school.email].filter(Boolean).join("  •  "), 4, 49, 77, 5.2, "#FFFFFF");
  label(d, school.website || "", 4, 51.1, 77, 5.2, "#FFFFFF");
  if (preview) {
    d.save().opacity(.23).rotate(-23, { origin: [mm(42.8), mm(27)] });
    d.font("Helvetica-Bold").fontSize(26).fillColor(navy)
      .text("APERÇU", mm(11), mm(23), { width: mm(63), align: "center", lineBreak: false });
    d.restore();
  }
  d.restore();
}
/** Recto only: the approved reference contains one face. A4 uses the existing 10-card layout. */
export function renderProfessionalCardPages(d: PDFKit.PDFDocument, cards: ProfessionalCard[], school: ProfessionalSchool,
  assets: ReadonlyMap<string, ProfessionalCardAssets>, options: { individual?: boolean; preview?: boolean } = {}) {
  if (!cards.length || cards.length > 40) throw Error("De 1 à 40 cartes par lot.");
  const preview = options.preview !== false;
  if (!preview) for (const card of cards) {
    const warnings = professionalCardWarnings(card, assets.get(card.id) || {});
    if (warnings.length) throw Error(warnings.join(" ; "));
  }
  const size = options.individual ? 1 : 10;
  for (let i = 0; i < cards.length; i += size) {
    d.addPage({ size: options.individual ? [mm(CARD_WIDTH_MM), mm(CARD_HEIGHT_MM)] : "A4", margin: 0 });
    cards.slice(i, i + size).forEach((card, index) => {
      const pos = options.individual ? { x: 0, y: 0 } : cardSheetPosition(index, "front");
      renderProfessionalCard(d, card, school, assets.get(card.id) || {}, pos.x, pos.y, preview);
    });
  }
}
