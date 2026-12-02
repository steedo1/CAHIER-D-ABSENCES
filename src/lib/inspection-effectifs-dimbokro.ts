import { parseSchoolCyclesSettings, type SchoolCyclesSettings } from "@/lib/school-cycles";
import { normalizeSchoolLevel } from "@/lib/school-levels";

export function canShowInspection(settings: SchoolCyclesSettings | undefined | null) {
  return Boolean(settings?.enabled && settings.enabledCycles.includes("primary") && !settings.enabledCycles.includes("secondary"));
}
// Fiche annuelle DAENF / IEPP Dimbokro — modèle transmis par l'établissement.
const LEVELS = ["CP1", "CP2", "CE1", "CE2", "CM1", "CM2"] as const;
const RANGES = ["6-11", "12-15", "16-18", "19-45", "+ de 45"];
type ClassRow = { id: string; level?: string | null; label?: string | null; name?: string | null };
export type InspectionSchool = { academicYear: string; schoolName: string; inspection: string; locality: string; dimbokro: boolean; ministry: string };
type RosterStudent = { id: string; full_name?: string; pedagogical_link?: boolean; gender?: string | null; birthdate?: string | null; nationality?: string | null };
type Roster = { class: ClassRow; institution: { id: string; name: string }; students: RosterStudent[] };
const norm = (v: unknown) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, c => (({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"} as Record<string, string>)[c] || c));
export function isDimbokroInspectionSchool(name: string) {
  const n = norm(name).replace(/e\s*\.\s*p\s*\.\s*c\.?/g, "epc");
  return /dimbokro/.test(n) && /(?:\bepc\b|franco[\s-]*arabe)/.test(n);
}
function levelIndex(c: ClassRow) {
  for (const raw of [c.level, c.label, c.name]) {
    const normalized = normalizeSchoolLevel(raw, "primary");
    const direct = LEVELS.findIndex(l => l === normalized);
    if (direct >= 0) return direct;
    const s = norm(raw).replace(/\s+/g, "");
    const match = s.match(/^(cp[12]|ce[12]|cm[12])(?:$|[^0-9]|[0-9]$)/);
    if (match) return LEVELS.findIndex(l => l.toLowerCase() === match[1]);
  }
  return -1;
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
  if (["m","masculin","garcon","homme","male","g"].includes(g)) return 0;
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

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, {cache:"no-store"});
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error || "Erreur de chargement des effectifs.");
  return data as T;
}

export async function loadInspectionSchool(): Promise<InspectionSchool | null> {
  const [role, classes, settings] = await Promise.all([
    getJson<{role: string}>("/api/auth/role"),
    getJson<{items: ClassRow[]; academic_year: string}>("/api/admin/classes?school_cycle=primary&teaching_track=all&limit=999"),
    getJson<{institution_name: string; ministry_name?: string; arabic_direct_enrollment?: boolean; settings_json?: Record<string, unknown>}>("/api/admin/institution/settings"),
  ]);
  if (!["admin", "super_admin"].includes(role.role) || !classes.academic_year || !Array.isArray(classes.items) || classes.items.length >= 999 || !canShowInspection(parseSchoolCyclesSettings(settings.settings_json)) || !settings.institution_name) return null;
  const dimbokro = settings.arabic_direct_enrollment === true || isDimbokroInspectionSchool(settings.institution_name);
  return {
    academicYear: classes.academic_year,
    schoolName: settings.institution_name,
    dimbokro,
    inspection: dimbokro ? "IEPP DIMBOKRO BP 272 TEL : 27 30 62 50 62/07 48 84 36 70" : String(settings.settings_json?.inspection_name || settings.settings_json?.iepp || ""),
    locality: dimbokro ? "Dimbokro" : String(settings.settings_json?.locality || settings.settings_json?.city || ""),
    ministry: settings.ministry_name || "MINISTÈRE DE L’ÉDUCATION NATIONALE",
  };
}

export async function buildInspectionEffectifs(school: InspectionSchool) {
  const {academicYear, schoolName} = school;
  const authorized = await loadInspectionSchool();
  if (!authorized || authorized.academicYear !== academicYear || authorized.schoolName !== schoolName) throw new Error("Fiche réservée aux écoles primaires.");
  const query = "?academic_year=" + encodeURIComponent(academicYear);
  const date = new Intl.DateTimeFormat("en-CA", {timeZone:"Africa/Abidjan",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
  const reference = ["year","month","day"].map(t => date.find(p => p.type === t)?.value).join("-");
  const classes = await getJson<{items: ClassRow[]; academic_year: string}>("/api/admin/classes" + query + "&school_cycle=primary&teaching_track=all&limit=999");
  if (!Array.isArray(classes.items) || classes.academic_year !== academicYear || classes.items.length >= 999) throw new Error("Liste des classes incomplète ou année scolaire incorrecte.");
  if (classes.items.some(c => levelIndex(c) < 0)) throw new Error("Des classes primaires ont un niveau non reconnu. Corrigez les niveaux avant de générer la fiche.");
  const primary = classes.items.filter(c => levelIndex(c) >= 0);
  if (!primary.length) throw new Error("Aucune classe du CP1 au CM2 trouvée.");
  const first = blankRows(12), second = blankRows(10);
  const problems: string[] = [];
  const seen = new Map<string, number>();
  let outsideFirst = 0, totalStudents = 0;
  let institutionId = "";
  for (const c of primary) {
    const roster = await getJson<Roster>("/api/admin/classes/" + encodeURIComponent(c.id) + "/roster" + query);
    if (!roster.institution?.id || norm(roster.institution.name) !== norm(schoolName) || (institutionId && institutionId !== roster.institution.id) || !Array.isArray(roster.students) || roster.students.length >= 1000) throw new Error("Établissement ou liste de classe non valide.");
    institutionId = roster.institution.id;
    const level = levelIndex(c);
    for (const student of roster.students) {
      // Les élèves liés pédagogiquement à un autre enseignement sont comptés dans leur classe administrative.
      if (student.pedagogical_link) continue;
      const label = (student.full_name || student.id) + " (" + (c.label || LEVELS[level]) + ")";
      if (!student.id) { problems.push(label + " : identifiant absent"); continue; }
      if (seen.has(student.id)) {
        if (seen.get(student.id) !== level) problems.push(label + " : inscrit dans plusieurs niveaux");
        continue;
      }
      seen.set(student.id, level);
      const gender = genderIndex(student.gender), nationality = nationalityIndex(student.nationality), age = ageAt(student.birthdate, reference);
      const missing: string[] = [];
      if (gender < 0) missing.push("sexe");
      if (nationality < 0) missing.push("nationalité");
      if (age === null) missing.push("date de naissance");
      else if (age < 6) missing.push("âge inférieur à 6 ans (hors modèle)");
      if (missing.length) { problems.push(label + " : " + missing.join(", ")); continue; }
      const range = rangeIndex(age!);
      second[level][gender * 5 + range]++;
      if (range < 3) first[level][(nationality * 2 + gender) * 3 + range]++;
      else outsideFirst++;
      totalStudents++;
    }
  }
  if (problems.length) throw new Error(problems.length + " fiche(s) à vérifier avant impression : " + problems.slice(0, 8).join(" ; ") + (problems.length > 8 ? " ; …" : "") + ". Complétez les listes de classe.");
  if (!totalStudents) throw new Error("Aucun élève inscrit trouvé dans les classes primaires.");
  if (outsideFirst && !window.confirm(outsideFirst + " élève(s) de plus de 18 ans figurent uniquement dans le second tableau, conformément aux tranches du formulaire. Continuer ?")) return null;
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
    '@page{size:A4 portrait;margin:12mm 10mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#111;margin:0;font-size:10pt}main{width:190mm;max-width:100%;margin:auto}.heading{display:grid;grid-template-columns:58% 42%;font-size:8.7pt;line-height:1.5}.right{text-align:center}.meta{display:flex;justify-content:space-between;margin-top:3mm;font-size:9pt}h1{font-size:10pt;text-align:center;margin:12mm 0 14mm;font-weight:600}h2{font-size:10pt;margin:0 0 10mm;text-decoration:underline;font-weight:400}h3{font-size:9.5pt;text-align:center;margin:8mm 0 3mm;text-decoration:underline}table{border-collapse:collapse;width:100%;table-layout:fixed;break-inside:avoid}th,td{border:.5pt solid #222;text-align:center;padding:1.1mm .2mm;font-size:7.4pt;line-height:1.2;overflow-wrap:normal}th{font-weight:500}tbody th:first-child{width:13mm}thead th{font-size:7pt}.second{width:91%;margin:auto}.second tbody th:first-child{width:13mm}.total{font-weight:700}.date{text-align:right;margin:16mm 15mm 0 0;font-size:9pt}.toolbar{margin:8mm auto;text-align:center}.toolbar button{padding:10px 18px;font:inherit}@media print{.toolbar{display:none}main{width:auto;max-width:none}}' +
    '</style></head><body><div class="toolbar"><button onclick="window.print()">Imprimer / Enregistrer en PDF</button></div><main><div class="heading"><div>' + header + esc(inspection) + '</div><div class="right">RÉPUBLIQUE DE CÔTE D’IVOIRE<br>........................................<br>UNION – DISCIPLINE – TRAVAIL</div></div><div class="meta"><span>LOCALITÉ : ' + esc(locality) + '</span><span>Année scolaire : ' + esc(academicYear) + '</span></div><h1>TABLEAU DES EFFECTIFS DES ÉLÈVES PAR GENRE, PAR NATIONALITÉ ET PAR ÂGE</h1><h2>' + schoolLabel + esc(schoolName) + '</h2>' + firstTable + '<h3>TABLEAU DES EFFECTIFS PAR GENRE ET PAR TRANCHE D’ÂGE</h3>' + secondTable + '<p class="date">Fait à ' + esc(locality) + ', le ' + esc(reference.split("-").reverse().join("/")) + '</p></main></body></html>';
}
