"use client";
import { useEffect, useState } from "react";
import { FileSpreadsheet, Printer } from "lucide-react";
import type { InspectionSchool } from "@/lib/inspection-effectifs-dimbokro";
import { inspectionCompositionSchoolName } from "@/lib/inspection-composition-summary";
type Event = {code:string;label:string;date:string;kind:string};
type Mark = {score:number;scale:number};
type Candidate = {id:string;name:string;matricule:string;gender:string;marks:(Mark|null)[];excludedByDefault?:boolean};
type Result = {event:Event;rows:Candidate[];warnings:string[];regionalDirection:string};
const esc=(v:unknown)=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]||c));
const fmt=(n:number)=>n.toLocaleString("fr-FR",{maximumFractionDigits:2});
const dateFr=(d:string)=>d.split("-").reverse().join("/");
const gender=(s:string)=>/^f/i.test(s)?"F":/^[mgh]/i.test(s)?"M":"";
async function load<T>(query=""):Promise<T>{
  const res=await fetch("/api/admin/inspection-compositions"+query,{cache:"no-store"});
  const data=await res.json();
  if(!res.ok) throw Error(data.error||"Document indisponible.");
  return data as T;
}
export function buildInspectionCompositionHtml(school:InspectionSchool, report:Result, number:string, drena:string, filled:boolean, threshold:number|null){
  const rows=report.rows;
  const details=rows.map(row=>{
    const complete=filled&&row.marks.length===4&&row.marks.every(m=>m!==null);
    const total=complete?row.marks.reduce((s,m)=>s+(m?.score||0),0):null;
    const scale=complete?row.marks.reduce((s,m)=>s+(m?.scale||0),0):null;
    const average=total!==null&&scale?total/scale*10:null;
    return {...row,total,average};
  });
  const allComplete=filled&&details.every(r=>r.average!==null);
  const genderComplete=details.every(r=>!!gender(r.gender));
  const stats=(group:string)=>{
    const subset=details.filter(r=>group==="T"||gender(r.gender)===group);
    const valid=group==="T"||genderComplete;
    const admitted=allComplete&&threshold!==null&&valid?subset.filter(r=>r.average!==null&&r.average>=threshold).length:null;
    return [valid?subset.length:"",allComplete&&valid?subset.length:"",admitted??"",admitted!==null&&subset.length?fmt(admitted/subset.length*100)+" %":""];
  };
  const notes=[...report.warnings];
  if(filled&&!allComplete) notes.push("Résultats incomplets : les statistiques de présence et d’admission restent à compléter. Une note manquante n’est pas une absence.");
  if(filled&&allComplete&&threshold===null) notes.push("Seuil d’admission non renseigné : admis et pourcentage laissés vides.");
  if(!genderComplete) notes.push("Sexe non renseigné pour certains candidats : ventilation par sexe à compléter.");
  if(rows.some(r=>!r.matricule)) notes.push("Certains matricules restent à compléter.");
  const body=details.map((r,i)=>"<tr><td>"+(i+1)+"</td><td>"+esc(r.matricule)+"</td><td class='name'>"+esc(r.name)+"</td>"+r.marks.map(m=>"<td>"+(filled&&m?fmt(m.score):"")+"</td>").join("")+"<td>"+(r.total!==null?fmt(r.total):"")+"</td><td>"+(r.average!==null?fmt(r.average):"")+"</td></tr>").join("");
  const recap=[["GARÇONS","M"],["FILLES","F"],["TOTAL","T"]].map(([label,g])=>"<tr><th>"+label+"</th>"+stats(g).map(n=>"<td>"+esc(n)+"</td>").join("")+"</tr>").join("");
  return '<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Résultats des compositions – CM2</title><style>@page{size:A4 landscape;margin:12mm}*{box-sizing:border-box}body{font:12px Arial,sans-serif;color:#111;margin:0}.toolbar{display:flex;gap:12px;background:#eef5ff;padding:12px;margin-bottom:14px}.toolbar button{padding:8px 14px;cursor:pointer}.notice{font-size:11px;margin:8px 0}.meta{display:flex;justify-content:space-between;line-height:1.7;text-transform:uppercase}.title{text-align:center;text-decoration:underline;font-size:14px;margin:12px 0}table{border-collapse:collapse;width:100%;table-layout:fixed}td,th{border:1px solid #333;text-align:center;padding:5px 3px;overflow-wrap:anywhere}thead{display:table-header-group}tr{break-inside:avoid}.name{text-align:left}.recap{width:65%;margin:18px auto 8px}.end{break-inside:avoid}.signature{text-align:right;margin:12px 30px 30px 0;line-height:2}.small{font-size:10px}.sheet{max-width:1120px;margin:0 auto}@media print{.toolbar{display:none}.sheet{max-width:none}}' + (school.dimbokro ? 'body{font-size:11pt}.title{font-size:13pt}.notice,.small{font-size:10pt}td,th{line-height:1.25}' : '') + '</style></head><body><div class="toolbar"><button onclick="window.print()">Imprimer / Enregistrer en PDF</button><span>Choisir 3 exemplaires dans la boîte d’impression.</span></div><main class="sheet"><div class="meta"><div>DRENA : '+esc(drena)+'<br>IEPP : '+esc(school.dimbokro?"DIMBOKRO":school.inspection)+'<br>ÉCOLE : '+esc(inspectionCompositionSchoolName(school.schoolName))+'<br>COMPOSITION N° : '+esc(number||"…………")+'</div><div>ANNÉE SCOLAIRE : '+esc(school.academicYear)+'<br>COURS : CM2<br>DATE : '+esc(dateFr(report.event.date))+'</div></div><h1 class="title">RÉSULTATS PAR ORDRE ALPHABÉTIQUE</h1><table><colgroup><col style="width:5%"><col style="width:12%"><col style="width:27%"><col style="width:12%"><col style="width:11%"><col style="width:7%"><col style="width:8%"><col style="width:7%"><col style="width:7%"></colgroup><thead><tr><th>N°</th><th>MATRICULE</th><th>NOM ET PRÉNOMS</th><th>EXPLOITATION DE TEXTE</th><th>ÉVEIL AU MILIEU</th><th>ORTH.</th><th>MATHS</th><th>TOTAL</th><th>MOY.</th></tr></thead><tbody>'+body+'</tbody></table><div class="end"><table class="recap"><thead><tr><th></th><th>INSCRITS</th><th>PRÉSENTS</th><th>ADMIS</th><th>% ADMIS</th></tr></thead><tbody>'+recap+'</tbody></table>'+notes.map(n=>'<p class="notice">'+esc(n)+'</p>').join("")+(filled?'<p class="small">Moyenne sur 10 = total des points / total des barèmes × 10.'+(threshold!==null?" Seuil choisi : "+fmt(threshold)+"/10.":"")+'</p>':"")+'<div class="signature">Fait à '+esc(school.locality)+', le …………………<br><strong>Le Directeur</strong></div></div></main></body></html>';
}

/** Prefer the latest completed or current composition, not a future blank sheet. */
export function defaultInspectionComposition(events: readonly Event[], today: string): string {
  const sorted = [...events].sort((a,b)=>a.date.localeCompare(b.date));
  return [...sorted].reverse().find(e=>e.date<=today)?.code || sorted[0]?.code || "";
}

export default function InspectionCompositions({school}:{school:InspectionSchool}){
  const [events,setEvents]=useState<Event[]>([]);
  const [event,setEvent]=useState("");
  const [number,setNumber]=useState("");
  const [drena,setDrena]=useState(school.dimbokro?"DIMBOKRO":"");
  const [threshold,setThreshold]=useState("");
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [candidates,setCandidates]=useState<Candidate[]>([]);
  const [excluded,setExcluded]=useState<string[]>([]);
  const [candidateLoading,setCandidateLoading]=useState(false);
  const [candidateEvent,setCandidateEvent]=useState("");
  useEffect(()=>{
    let active=true;
    load<{events:Event[];regionalDirection:string}>().then(data=>{
      if(!active)return;
      setEvents(data.events);
      const today=new Date().toISOString().slice(0,10);
      setEvent(defaultInspectionComposition(data.events,today));
      if(!school.dimbokro)setDrena(data.regionalDirection||"");
    }).catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[school.academicYear,school.dimbokro]);
  useEffect(()=>{
    let active=true;
    setCandidates([]);setExcluded([]);setCandidateEvent("");
    if(!event){setCandidateLoading(false);return;}
    setCandidateLoading(true);
    load<Result>("?event="+encodeURIComponent(event)+"&filled=0").then(data=>{
      if(!active)return;
      setCandidates(data.rows);setExcluded(data.rows.filter(r=>r.excludedByDefault).map(r=>r.id));setCandidateEvent(event);
    }).catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setCandidateLoading(false);});
    return ()=>{active=false;};
  },[event,school.academicYear]);
  async function generate(filled:boolean){
    if(!event||busy||candidateEvent!==event||candidateLoading)return;
    const value=threshold.trim()?Number(threshold.replace(",",".")):null;
    if(filled&&value!==null&&(!Number.isFinite(value)||value<0||value>10)){setError("Le seuil doit être compris entre 0 et 10.");return;}
    const popup=window.open("","_blank");
    if(!popup){setError("Autorisez les fenêtres pop-up pour imprimer.");return;}
    popup.document.body.textContent="Chargement des candidats…";
    setError("");setBusy(true);
    try{
      const data=await load<Result>("?event="+encodeURIComponent(event)+"&filled="+(filled?"1":"0"));
      const previewIds=new Set(candidates.map(r=>r.id));
      const omitted=new Set(excluded);
      if(data.rows.length!==previewIds.size||data.rows.some(r=>!previewIds.has(r.id)))throw Error("La liste des candidats a changé. Rechargez la page.");
      const rows=data.rows.filter(r=>!omitted.has(r.id));
      if(!rows.length)throw Error("Sélectionnez au moins un candidat.");
      const html=buildInspectionCompositionHtml(school,{...data,rows},number,drena,filled,value);
      popup.document.open();popup.document.write(html);popup.document.close();popup.focus();
    }catch(e){popup.close();setError(e instanceof Error?e.message:"Impossible de générer la fiche.");}
    finally{setBusy(false);}
  }
  const disabled=busy||loading||candidateLoading||candidateEvent!==event||candidates.length===excluded.length||!event||!drena.trim()||!school.inspection.trim()||!school.locality.trim();
  const field="mt-1 w-full rounded-lg border border-slate-300 p-2";
  return <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
    <div className="flex items-start gap-3"><div className="rounded-xl bg-sky-50 p-3 text-sky-700"><FileSpreadsheet className="h-6 w-6"/></div><div><h2 className="text-lg font-semibold text-slate-900">Résultats des compositions</h2><p className="mt-1 text-sm text-slate-600">CM2 français · Liste nominative par ordre alphabétique · A4 paysage</p></div></div>
    <div className="mt-5 grid gap-3 md:grid-cols-2">
      <label className="text-sm font-medium text-slate-700">Composition<select className={field} value={event} onChange={e=>setEvent(e.target.value)} disabled={busy||loading}><option value="">Choisir une composition</option>{events.map(e=><option key={e.code} value={e.code}>{e.label} — {dateFr(e.date)}</option>)}</select></label>
      <label className="text-sm font-medium text-slate-700">Numéro de composition<input className={field} value={number} onChange={e=>setNumber(e.target.value)} placeholder="Facultatif" disabled={busy}/></label>
      <label className="text-sm font-medium text-slate-700">DRENA<input className={field} value={drena} onChange={e=>setDrena(e.target.value)} disabled={busy}/></label>
      <label className="text-sm font-medium text-slate-700">Seuil d’admission sur 10 (facultatif)<input className={field} inputMode="decimal" value={threshold} onChange={e=>setThreshold(e.target.value)} placeholder="À confirmer par l’école" disabled={busy}/></label>
    </div>
    {!loading&&!events.length&&<p className="mt-3 text-sm text-amber-700">Aucune composition CM2 français configurée pour cette année.</p>}
    {candidateLoading&&<p className="mt-3 text-sm text-slate-600">Chargement des candidats…</p>}
    {candidateEvent===event&&candidates.length>0&&<details className="mt-4 rounded-lg border border-slate-200 p-3">
      <summary className="cursor-pointer text-sm font-medium">Candidats à imprimer ({candidates.length-excluded.length}/{candidates.length})</summary>
      <p className="mt-2 text-xs text-slate-500">Décochez uniquement les élèves à retirer de cette fiche IEPP. Leur dossier scolaire reste inchangé.</p>
      <div className="mt-2 max-h-64 space-y-2 overflow-y-auto">{candidates.map(r=><label key={r.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!excluded.includes(r.id)} disabled={busy} onChange={e=>setExcluded(old=>e.target.checked?old.filter(id=>id!==r.id):[...old,r.id])}/>{r.name}</label>)}</div>
    </details>}
    <div className="mt-5 flex flex-wrap gap-3">
      <button type="button" disabled={disabled} onClick={()=>generate(true)} className="inline-flex items-center gap-2 rounded-xl bg-sky-700 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"><Printer className="h-4 w-4"/>Fiche avec résultats publiés</button>
      <button type="button" disabled={disabled} onClick={()=>generate(false)} className="inline-flex items-center gap-2 rounded-xl border border-sky-700 px-4 py-3 text-sm font-semibold text-sky-800 disabled:opacity-50"><Printer className="h-4 w-4"/>Fiche nominative vierge</button>
    </div>
    <p className="mt-4 text-xs text-slate-500">Les notes absentes restent vides. Les statistiques d’admission ne sont calculées que si les quatre notes de chaque candidat sont disponibles et le seuil renseigné.</p>
    {error&&<p role="alert" className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
  </section>;
}
