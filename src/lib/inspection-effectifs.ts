// Fiche annuelle Inspection — calcul et rendu sans accès réseau.
import { normalizeSchoolLevel } from "@/lib/school-levels";
import type { SchoolCyclesSettings } from "@/lib/school-cycles";
export const LEVELS = ["CP1", "CP2", "CE1", "CE2", "CM1", "CM2"] as const;
const RANGES = ["6-11", "12-15", "16-18", "19-45", "+ de 45"];
export type InspectionSchool = { academicYear: string; schoolName: string; inspection: string; locality: string; dimbokro: boolean; ministry: string };
export type InspectionStudent = { id: string; level: string; gender?: string | null; birthdate?: string | null; nationality?: string | null };
export type InspectionReport = { school: InspectionSchool; reference: string; first: number[][]; second: number[][]; totalStudents: number; outsideFirst: number; problems: string[] };
export function canUseInspection(settings: SchoolCyclesSettings | null | undefined) {
  return Boolean(settings?.enabled && settings.enabledCycles.includes("primary") && !settings.enabledCycles.includes("secondary"));
}
const norm = (v: unknown) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, c => (({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"} as Record<string, string>)[c] || c));
export function inspectionLevel(value: unknown): string | null {
  const level = normalizeSchoolLevel(value, "primary");
  return LEVELS.some(item => item === level) ? level : null;
}
function ageAt(birth: unknown, date: string): number | null {
  const b = String(birth || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b) || b > date) return null;
  const parsed = new Date(b + "T00:00:00Z");
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== b) return null;
  return Number(date.slice(0, 4)) - Number(b.slice(0, 4)) - (date.slice(5) < b.slice(5) ? 1 : 0);
}
function genderIndex(v: unknown) {
  const g = norm(v);
  if (["m","masculin","garcon","homme","male","g","h"].includes(g)) return 0;
  if (["f","feminin","fille","femme","female"].includes(g)) return 1;
  return -1;
}
function nationalityIndex(v: unknown) {
  const n = norm(v).replace(/[’']/g, "").replace(/[-\s]+/g, " ").trim();
  if (!n || /^(?:[-?.]+|n\/?a|neant|inconnue?|non renseigne[e]?|a preciser|autre|indeterminee?|0|sans nationalite)$/.test(n)) return -1;
  if (/^(?:ci|civ|ivoirien(?:ne|\(ne\))?|ivoire|cote d ?ivoire|iv)$/.test(n)) return 0;
  return 1;
}
function rangeIndex(age: number) {
  return age < 6 ? -1 : age <= 11 ? 0 : age <= 15 ? 1 : age <= 18 ? 2 : age <= 45 ? 3 : 4;
}
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
function blankRows(width: number) { return LEVELS.map(() => Array<number>(width).fill(0)); }
function cell(n: number, total = false) { return "<td" + (total ? ' class="total"' : "") + ">" + n + "</td>"; }
function headerRanges(ranges: string[], groups: number) {
  return Array.from({length: groups}, () => ranges.map(r => "<th>" + esc(r) + "<br>ans</th>").join("") + "<th>T</th>").join("");
}
function bodyRows(rows: number[][], groups: number, count: number, grand: boolean) {
  const totals = rows[0].map((_, i) => rows.reduce((s,r) => s + r[i], 0));
  return [...rows, totals].map((row, index) => {
    let html = '<tr' + (index === rows.length ? ' class="total"' : '') + '><th>' + (LEVELS[index] ?? "TOTAL") + "</th>";
    for (let g = 0; g < groups; g++) {
      const sub = row.slice(g * count, (g + 1) * count);
      html += sub.map(n => cell(n)).join("") + cell(sum(sub), true);
    }
    if (grand) html += cell(sum(row), true);
    return html + "</tr>";
  }).join("");
}

export function calculateInspectionReport(school: InspectionSchool, reference: string, students: InspectionStudent[]): InspectionReport {
  const first = blankRows(12), second = blankRows(10);
  const problems: string[] = [];
  const seen = new Map<string, string>();
  let outsideFirst = 0, totalStudents = 0;
  for (const student of students) {
    const level = LEVELS.findIndex(l => l === student.level);
    if (!student.id || level < 0) { problems.push("Inscription sans identifiant ou niveau primaire reconnu."); continue; }
    if (seen.has(student.id)) {
      if (seen.get(student.id) !== student.level) problems.push("Inscription dupliquée dans deux niveaux : " + seen.get(student.id) + " / " + student.level + ".");
      continue;
    }
    seen.set(student.id, student.level);
    const gender = genderIndex(student.gender), nationality = nationalityIndex(student.nationality), age = ageAt(student.birthdate, reference);
    const missing: string[] = [];
    if (gender < 0) missing.push("sexe");
    if (nationality < 0) missing.push("nationalité");
    if (age === null) missing.push("date de naissance");
    else if (age < 6) missing.push("âge inférieur à 6 ans (hors modèle)");
    if (missing.length) { problems.push(student.level + " : " + missing.join(", ")); continue; }
    const range = rangeIndex(age!);
    second[level][gender * 5 + range]++;
    if (range < 3) first[level][(nationality * 2 + gender) * 3 + range]++;
    else outsideFirst++;
    totalStudents++;
  }
  return { school, reference, first, second, totalStudents, outsideFirst, problems };
}

export function renderInspectionReport(report: InspectionReport, inspectionOverride: string, localityOverride: string) {
  const { school: authorized, reference, first, second } = report;
  const {schoolName, academicYear} = authorized;
  if (report.problems.length) throw new Error("Corrigez les fiches incomplètes avant l’impression.");
  if (!report.totalStudents) throw new Error("Aucun élève inscrit trouvé.");
  const firstTable = '<table class="first"><colgroup><col style="width:13mm"><col span="17"></colgroup><thead><tr><th rowspan="3"></th><th colspan="8">IVOIRIENS</th><th colspan="8">NON IVOIRIENS</th><th rowspan="3">TG</th></tr><tr><th colspan="4">GARÇONS</th><th colspan="4">FILLES</th><th colspan="4">Garçons</th><th colspan="4">FILLES</th></tr><tr>' + headerRanges(RANGES.slice(0, 3), 4) + '</tr></thead><tbody>' + bodyRows(first,4,3,true) + '</tbody></table>';
  const secondTable = '<table class="second"><colgroup><col style="width:13mm"><col span="12"></colgroup><thead><tr><th rowspan="2"></th><th colspan="6">GARÇONS</th><th colspan="6">FILLES</th></tr><tr>' + headerRanges(RANGES,2) + '</tr></thead><tbody>' + bodyRows(second,2,5,false) + '</tbody></table>';
  const header = authorized.dimbokro
    ? "MINISTÈRE DE L’ÉDUCATION NATIONALE, DE<br>L’ENSEIGNEMENT TECHNIQUE ET DE LA<br>FORMATION PROFESSIONNELLE<br>........................................<br>DIRECTION DE L’ALPHABÉTISATION ET DE<br>L’ÉDUCATION NON FORMELLE (DAENF)<br>........................................<br>"
    : esc(authorized.ministry) + "<br>........................................<br>";
  const inspection = authorized.dimbokro ? authorized.inspection : inspectionOverride.trim();
  const locality = authorized.dimbokro ? authorized.locality : localityOverride.trim();
  const schoolLabel = authorized.dimbokro ? "STRUCTURE ISLAMIQUE D’ÉDUCATION (SIE) DE : " : "ÉTABLISSEMENT : ";
  if (!inspection || !locality) throw new Error("Renseignez le nom de l’inspection et la localité.");
  return '<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Fiche des effectifs – Inspection</title><style>' +
    '@page{size:A4 portrait;margin:12mm 10mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#111;margin:0;font-size:10pt}main{width:190mm;max-width:100%;margin:auto}.heading{display:grid;grid-template-columns:58% 42%;font-size:8.7pt;line-height:1.5}.right{text-align:center}.meta{display:flex;justify-content:space-between;margin-top:3mm;font-size:9pt}h1{font-size:10pt;text-align:center;margin:12mm 0 14mm;font-weight:600}h2{font-size:10pt;margin:0 0 10mm;text-decoration:underline;font-weight:400}h3{font-size:9.5pt;text-align:center;margin:8mm 0 3mm;text-decoration:underline}table{border-collapse:collapse;width:100%;table-layout:fixed;break-inside:avoid}th,td{border:.5pt solid #222;text-align:center;padding:1.1mm .2mm;font-size:7.4pt;line-height:1.2;overflow-wrap:normal}th{font-weight:500}tbody th:first-child{width:13mm}thead th{font-size:7pt}.second{width:91%;margin:auto}.second tbody th:first-child{width:13mm}.total{font-weight:700}.date{text-align:right;margin:16mm 15mm 0 0;font-size:9pt}.toolbar{margin:8mm auto;text-align:center}.toolbar button{padding:10px 18px;font:inherit}@media print{.toolbar{display:none}main{width:auto;max-width:none}}' +
    '</style></head><body><div class="toolbar"><button onclick="window.print()">Imprimer / Enregistrer en PDF</button></div><main><div class="heading"><div>' + header + esc(inspection) + '</div><div class="right">RÉPUBLIQUE DE CÔTE D’IVOIRE<br>........................................<br>UNION – DISCIPLINE – TRAVAIL</div></div><div class="meta"><span>LOCALITÉ : ' + esc(locality) + '</span><span>Année scolaire : ' + esc(academicYear) + '</span></div><h1>TABLEAU DES EFFECTIFS DES ÉLÈVES PAR GENRE, PAR NATIONALITÉ ET PAR ÂGE</h1><h2>' + schoolLabel + esc(schoolName) + '</h2>' + firstTable + '<h3>TABLEAU DES EFFECTIFS PAR GENRE ET PAR TRANCHE D’ÂGE</h3>' + secondTable + '<p class="date">Fait à ' + esc(locality) + ', le ' + esc(reference.split("-").reverse().join("/")) + '</p></main></body></html>';
}
