import { genderIndex, isDimbokroInspectionSchool, type InspectionSchool } from "./inspection-effectifs-dimbokro";

export const COMPOSITION_LEVELS = ["CP1","CP2","CE1","CE2","CM1","CM2"] as const;
export type CompositionLevel = typeof COMPOSITION_LEVELS[number];
export type CompositionPupil = { id: string; level: CompositionLevel; gender: string; applicable: boolean; composed: boolean | null; average: number | null };
export type CompositionSummary = { event: {code:string; label:string; date:string}; track: "french"|"arabic"; pupils: CompositionPupil[]; warnings:string[] };

export function inspectionCompositionSchoolName(name:string) {
  return isDimbokroInspectionSchool(name) ? "École Islamique Franco Arabe" : name;
}
type Counts = [number|null,number|null,number|null,number|null,number|null];
export function compositionCounts(pupils: readonly CompositionPupil[], scope: "G"|"F"|"T"): Counts {
  // Une donnée inconnue ne doit pas effacer les résultats déjà vérifiables.
  // Les ventilations G/F comptent les élèves dont le sexe est renseigné ;
  // le total conserve tous les inscrits.
  const rows=pupils.filter(p=>scope==="T"||genderIndex(p.gender)===(scope==="G"?0:1));
  if(rows.length===0)return [0,null,null,null,null];
  const applicable=rows.filter(p=>p.applicable);
  if(applicable.length===0)return [rows.length,null,null,null,null];
  const knownPresence=applicable.filter(p=>p.composed!==null);
  const present=applicable.filter(p=>p.composed===true);
  const presenceCount=knownPresence.length?present.length:null;
  const knownAverages=present.filter(p=>p.average!==null&&Number.isFinite(p.average)&&p.average>=0&&p.average<=10);
  const allConfirmedAbsent=present.length===0&&knownPresence.length===applicable.length;
  const hasKnownAverage=knownAverages.length>0;
  const admitted=hasKnownAverage||allConfirmedAbsent?knownAverages.filter(p=>p.average!>=5).length:null;
  const below=admitted===null?null:knownAverages.length-admitted;
  const rate=hasKnownAverage?100*admitted!/knownAverages.length:null;
  return [rows.length,presenceCount,admitted,below,rate];
}
const esc=(v:unknown)=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]||c));
const dateFr=(date:string)=>date.split("-").reverse().join("/");
export function buildCompositionSummaryHtml(school:InspectionSchool, report:CompositionSummary, number:string, drena:string) {
  const headers=[...COMPOSITION_LEVELS,"TOTAL"];
  const scopes=["G","F","T"] as const;
  const all=report.pupils;
  const columns=headers.flatMap(level=>scopes.map(scope=>compositionCounts(level==="TOTAL"?all:all.filter(p=>p.level===level),scope)));
  const labels=["INSCRITS","ONT COMPOSÉ","MOY ≥ 5/10","MOY < 5/10","TAUX DE RÉUSSITE"];
  const notes=[...report.warnings];
  const missingGender=all.filter(p=>genderIndex(p.gender)<0).length;
  if(missingGender)notes.push(missingGender+" élève(s) sans sexe renseigné sont comptabilisés dans le total, mais non ventilés entre garçons et filles.");
  const unknownPresence=all.filter(p=>p.applicable&&p.composed===null).length;
  const unknownAverage=all.filter(p=>p.applicable&&p.composed===true&&!(p.average!==null&&Number.isFinite(p.average)&&p.average>=0&&p.average<=10)).length;
  if(unknownPresence||unknownAverage){
    notes.push("STATISTIQUES PARTIELLES : "+unknownPresence+" élève(s) ont un statut de composition indéterminé et "+unknownAverage+" élève(s) ayant composé ont une moyenne indéterminée. Les nombres affichés portent uniquement sur les résultats connus. Une note manquante n’est ni un zéro ni une absence.");
    const detail=COMPOSITION_LEVELS.map(level=>{
      const group=all.filter(p=>p.level===level&&p.applicable);
      const presence=group.filter(p=>p.composed===null).length;
      const averages=group.filter(p=>p.composed===true&&!(p.average!==null&&Number.isFinite(p.average)&&p.average>=0&&p.average<=10)).length;
      return presence||averages?level+" : "+presence+" statut(s) indéterminé(s), "+averages+" moyenne(s) indéterminée(s)":null;
    }).filter(Boolean);
    if(detail.length)notes.push("Détail par niveau — "+detail.join(" ; ")+".");
  }
  if(all.some(p=>!p.applicable))notes.push("Certains niveaux ne sont pas concernés par cette composition ; leurs inscrits restent comptabilisés.");
  const table='<table><thead><tr><th rowspan="2" class="label"></th>'+headers.map(level=>'<th colspan="3">'+level+'</th>').join("")+'</tr><tr>'+headers.map(()=>scopes.map(s=>'<th>'+s+'</th>').join("")).join("")+'</tr></thead><tbody>'+labels.map((label,i)=>'<tr><th class="label">'+esc(label)+'</th>'+columns.map(col=>'<td>'+(col[i]===null?"":i===4?esc(col[i]!.toLocaleString("fr-FR",{maximumFractionDigits:2}))+" %":esc(col[i]))+'</td>').join("")+'</tr>').join("")+'</tbody></table>';
  return '<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Tableau statistique des compositions</title><style>@page{size:A4 landscape;margin:12mm}*{box-sizing:border-box}body{margin:0;color:#111;font:10pt "Times New Roman",serif}.toolbar{padding:12px;background:#eef5ff;margin-bottom:12px}.toolbar button{padding:8px 14px;cursor:pointer}main{max-width:1100px;margin:auto}.heading{display:flex;justify-content:space-between;gap:12mm;line-height:1.5}.right{text-align:right}h1{font-size:12pt;text-align:center;border:2px solid #333;padding:3mm;margin:8mm 0 5mm}table{border-collapse:collapse;width:100%;table-layout:fixed;break-inside:avoid}th,td{border:.7pt solid #333;text-align:center;height:10mm;padding:1mm .2mm;font-size:8pt}.label{width:31mm;text-align:left;padding:1mm 2mm;font-size:9pt}.signature{text-align:right;margin:8mm 15mm;line-height:2}.notice{font-size:8pt}.school{margin:3mm 0;text-align:right;font-weight:bold}@media print{.toolbar{display:none}main{max-width:none}}</style></head><body><div class="toolbar"><button onclick="window.print()">Imprimer / Enregistrer en PDF</button></div><main><div class="heading"><div>MINISTÈRE DE L’ÉDUCATION NATIONALE<br>ET DE L’ALPHABÉTISATION<br><br>DIRECTION RÉGIONALE : '+esc(drena)+'<br>INSPECTION DE L’ENSEIGNEMENT PRÉSCOLAIRE<br>ET PRIMAIRE : '+esc(school.dimbokro?"DIMBOKRO":school.inspection)+'<br>Service Examens et Concours</div><div class="right">RÉPUBLIQUE DE CÔTE D’IVOIRE<br>Union – Discipline – Travail<br><br>ANNÉE SCOLAIRE : '+esc(school.academicYear)+'<br>CURSUS : '+(report.track==="french"?"FRANÇAIS":"ARABE")+'</div></div><div class="school">EPP/EPV : '+esc(inspectionCompositionSchoolName(school.schoolName))+'</div><h1>TABLEAU STATISTIQUE DES RÉSULTATS DE LA COMPOSITION N° '+esc(number||"………")+' DU '+esc(dateFr(report.event.date))+'</h1>'+table+notes.map(n=>'<p class="notice">'+esc(n)+'</p>').join("")+'<div class="signature">Fait à '+esc(school.locality)+', le …………………<br><strong><u>Le Directeur</u></strong></div></main></body></html>';
}
