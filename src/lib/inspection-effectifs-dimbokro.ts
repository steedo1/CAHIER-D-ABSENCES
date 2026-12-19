// Fiche annuelle DAENF / IEPP Dimbokro — modèle transmis par l'établissement.
const LEVELS = ["CP1", "CP2", "CE1", "CE2", "CM1", "CM2"] as const;
const RANGES = ["6-11", "12-15", "16-18", "19-45", "+ de 45"];
export type InspectionSchool = { academicYear: string; schoolName: string; inspection: string; locality: string; dimbokro: boolean; ministry: string };
const norm = (v: unknown) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, c => (({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"} as Record<string, string>)[c] || c));
export function isDimbokroInspectionSchool(name: string) {
  return /dimbokro/.test(norm(name)) && /(?:\bepc\b|franco[\s-]*arabe)/.test(norm(name).replace(/e\s*\.\s*p\s*\.\s*c\.?/g, "epc"));
}
export function ageAt(birth: unknown, date: string): number | null {
  const b = String(birth || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b) || b > date) return null;
  const parsed = new Date(b + "T00:00:00Z");
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== b) return null;
  return Number(date.slice(0, 4)) - Number(b.slice(0, 4)) - (date.slice(5) < b.slice(5) ? 1 : 0);
}
export function genderIndex(v: unknown) {
  const g = norm(v);
  if (["m","masculin","garcon","homme","male","g"].includes(g)) return 0;
  if (["f","feminin","fille","femme","female"].includes(g)) return 1;
  return -1;
}
export function nationalityIndex(v: unknown) {
  const n = norm(v).replace(/[’']/g, "").replace(/[-\s]+/g, " ").trim();
  if (!n || /^(?:[-?.]+|n\/?a|neant|inconnue?|non renseigne[e]?|a preciser|autre|indeterminee?|0|sans nationalite)$/.test(n)) return -1;
  if (/^(?:ci|civ|ivoirien(?:ne|\(ne\))?|ivoire|cote d ?ivoire|iv)$/.test(n)) return 0;
  return 1;
}
export function rangeIndex(age: number) {
  return age < 6 ? -1 : age <= 11 ? 0 : age <= 15 ? 1 : age <= 18 ? 2 : age <= 45 ? 3 : 4;
}
export type InspectionCoverage = { missingAge: number; underSix: number; missingGender: number; missingNationality: number };
export function addInspectionStudent(first: number[][], second: number[][], coverage: InspectionCoverage, level: number, student: {gender: unknown; birthdate: unknown; nationality: unknown}, reference: string) {
  const gender=genderIndex(student.gender), nationality=nationalityIndex(student.nationality), age=ageAt(student.birthdate,reference);
  if (age===null) coverage.missingAge++;
  else if (age<6) coverage.underSix++;
  if (gender<0) coverage.missingGender++;
  if (nationality<0) coverage.missingNationality++;
  if (gender<0 || age===null || age<6) return false;
  const range=rangeIndex(age);
  second[level][gender*5+range]++;
  if (range<3 && nationality>=0) first[level][(nationality*2+gender)*3+range]++;
  return range>=3;
}
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
export function blankRows(width: number) { return LEVELS.map(() => Array<number>(width).fill(0)); }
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

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, {cache:"no-store"});
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error || "Erreur de chargement des effectifs.");
  return data as T;
}

export async function loadInspectionSchool(): Promise<InspectionSchool> {
  return getJson<InspectionSchool>("/api/admin/inspection-effectifs");
}
export async function buildInspectionEffectifs(school: InspectionSchool) {
  const data = await getJson<{school: InspectionSchool; reference: string; first: number[][]; second: number[][]; outsideFirst: number; totalStudents: number; coverage: InspectionCoverage}>("/api/admin/inspection-effectifs?report=1");
  const authorized = data.school;
  if (authorized.academicYear !== school.academicYear || authorized.schoolName !== school.schoolName) throw new Error("Le contexte scolaire a changé. Rechargez la page.");
  const {academicYear, schoolName} = authorized;
  const {first, second, reference, outsideFirst, totalStudents, coverage} = data;
  if (!totalStudents) throw new Error("Aucun élève inscrit trouvé dans les classes primaires.");
  const firstCount=first.reduce((n,row)=>n+sum(row),0);
  const secondCount=second.reduce((n,row)=>n+sum(row),0);
  const incomplete=coverage.missingAge+coverage.underSix+coverage.missingGender+coverage.missingNationality>0;
  const coverageNote = (incomplete || outsideFirst || firstCount!==totalStudents || secondCount!==totalStudents)
    ? '<p class="coverage"><strong>' + (incomplete ? 'TIRAGE PROVISOIRE — données à compléter.' : 'Note de lecture.') + '</strong> Effectif inscrit : ' + totalStudents + ' ; ventilés tableau 1 : ' + firstCount + ' ; tableau 2 : ' + secondCount + '. ' + (incomplete ? 'Âge non renseigné ou invalide : ' + coverage.missingAge + ' ; moins de 6 ans : ' + coverage.underSix + ' ; sexe non renseigné ou invalide : ' + coverage.missingGender + ' ; nationalité non renseignée ou invalide : ' + coverage.missingNationality + '. Ces catégories peuvent se recouper. ' : '') + (outsideFirst ? outsideFirst + ' élève(s) de plus de 18 ans figurent au tableau 2 et non au tableau 1. ' : '') + 'Les totaux des tableaux correspondent uniquement aux élèves ventilables, sans estimation.</p>'
    : '';
  const firstTable = '<table class="first"><colgroup><col style="width:13mm"><col span="17"></colgroup><thead><tr><th rowspan="3"></th><th colspan="8">IVOIRIENS</th><th colspan="8">NON IVOIRIENS</th><th rowspan="3">TG</th></tr><tr><th colspan="4">GARÇONS</th><th colspan="4">FILLES</th><th colspan="4">Garçons</th><th colspan="4">FILLES</th></tr><tr>' + headerRanges(RANGES.slice(0, 3), 4) + '</tr></thead><tbody>' + bodyRows(first,4,3,true) + '</tbody></table>';
  const secondTable = '<table class="second"><colgroup><col style="width:13mm"><col span="12"></colgroup><thead><tr><th rowspan="2"></th><th colspan="6">GARÇONS</th><th colspan="6">FILLES</th></tr><tr>' + headerRanges(RANGES,2) + '</tr></thead><tbody>' + bodyRows(second,2,5,false) + '</tbody></table>';
  const header = authorized.dimbokro
    ? "MINISTÈRE DE L’ÉDUCATION NATIONALE, DE<br>L’ENSEIGNEMENT TECHNIQUE ET DE LA<br>FORMATION PROFESSIONNELLE<br>........................................<br>DIRECTION DE L’ALPHABÉTISATION ET DE<br>L’ÉDUCATION NON FORMELLE (DAENF)<br>........................................<br>"
    : esc(authorized.ministry) + "<br>........................................<br>";
  const inspection = authorized.dimbokro ? authorized.inspection : school.inspection.trim();
  const locality = authorized.dimbokro ? authorized.locality : school.locality.trim();
  const schoolLabel = authorized.dimbokro ? "STRUCTURE ISLAMIQUE D’ÉDUCATION (SIE) DE : " : "ÉTABLISSEMENT : ";
  if (!inspection || !locality) throw new Error("Renseignez le nom de l’inspection et la localité.");
  return '<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Fiche des effectifs – Inspection</title><style>' +
    '@page{size:A4 portrait;margin:12mm 10mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#111;margin:0;font-size:10pt}main{width:190mm;max-width:100%;margin:auto}.heading{display:grid;grid-template-columns:58% 42%;font-size:8.7pt;line-height:1.5}.right{text-align:center}.meta{display:flex;justify-content:space-between;margin-top:3mm;font-size:9pt}h1{font-size:10pt;text-align:center;margin:12mm 0 14mm;font-weight:600}h2{font-size:10pt;margin:0 0 10mm;text-decoration:underline;font-weight:400}h3{font-size:9.5pt;text-align:center;margin:8mm 0 3mm;text-decoration:underline}table{border-collapse:collapse;width:100%;table-layout:fixed;break-inside:avoid}th,td{border:.5pt solid #222;text-align:center;padding:1.1mm .2mm;font-size:7.4pt;line-height:1.2;overflow-wrap:normal}th{font-weight:500}tbody th:first-child{width:13mm}thead th{font-size:7pt}.second{width:91%;margin:auto}.second tbody th:first-child{width:13mm}.total{font-weight:700}.coverage{font-size:7.5pt;line-height:1.25;margin:3mm 0 0;break-inside:avoid}.date{text-align:right;margin:9mm 15mm 0 0;font-size:9pt}.toolbar{margin:8mm auto;text-align:center}.toolbar button{padding:10px 18px;font:inherit}@media print{.toolbar{display:none}main{width:auto;max-width:none}}' +
    (authorized.dimbokro ? 'body{font-size:11pt}.heading{font-size:10pt;line-height:1.25}.meta,.date{font-size:11pt}h1{font-size:12pt;margin:6mm 0}h2{font-size:11pt;margin:0 0 5mm}h3{font-size:11pt;margin:5mm 0 3mm}th,td{font-size:9pt;padding:1mm .2mm;overflow-wrap:anywhere}thead th{font-size:8.5pt}.second{width:100%}.coverage{font-size:10pt}.date{margin-top:5mm}' : '') +
    '</style></head><body><div class="toolbar"><button onclick="window.print()">Imprimer / Enregistrer en PDF</button></div><main><div class="heading"><div>' + header + esc(inspection) + '</div><div class="right">RÉPUBLIQUE DE CÔTE D’IVOIRE<br>........................................<br>UNION – DISCIPLINE – TRAVAIL</div></div><div class="meta"><span>LOCALITÉ : ' + esc(locality) + '</span><span>Année scolaire : ' + esc(academicYear) + '</span></div><h1>TABLEAU DES EFFECTIFS DES ÉLÈVES PAR GENRE, PAR NATIONALITÉ ET PAR ÂGE</h1><h2>' + schoolLabel + esc(schoolName) + '</h2>' + firstTable + '<h3>TABLEAU DES EFFECTIFS PAR GENRE ET PAR TRANCHE D’ÂGE</h3>' + secondTable + coverageNote + '<p class="date">Fait à ' + esc(locality) + ', le ' + esc(reference.split("-").reverse().join("/")) + '</p></main></body></html>';
}
