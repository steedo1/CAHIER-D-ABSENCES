"use client";
import { useEffect,useState } from "react";
import { FileSpreadsheet,Printer } from "lucide-react";
import type { InspectionSchool } from "@/lib/inspection-effectifs-dimbokro";
import { buildCompositionSummaryHtml, type CompositionSummary } from "@/lib/inspection-composition-summary";

import { defaultInspectionComposition } from "./InspectionCompositions";

type Track="french"|"arabic";
type Event={code:string;label:string;date:string;kind:string;tracks:Track[];levels:string[]};
const dateFr=(d:string)=>d.split("-").reverse().join("/");
async function load<T>(query=""):Promise<T>{
  const r=await fetch("/api/admin/inspection-composition-summary"+query,{cache:"no-store"});
  const data=await r.json();if(!r.ok)throw Error(data.error||"Document indisponible.");return data as T;
}
export default function InspectionCompositionSummary({school}:{school:InspectionSchool}){
  const [events,setEvents]=useState<Event[]>([]);
  const [tracks,setTracks]=useState<Track[]>([]);
  const [event,setEvent]=useState("");
  const [track,setTrack]=useState<Track>("french");
  const [number,setNumber]=useState("");
  const [drena,setDrena]=useState(school.dimbokro?"DIMBOKRO":"");
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  useEffect(()=>{
    let active=true;
    setLoading(true);setError("");
    load<{events:Event[];tracks:Track[];regionalDirection:string;academicYear:string}>().then(data=>{
      if(!active)return;
      if(data.academicYear!==school.academicYear)throw Error("Le contexte scolaire a changé. Rechargez la page.");
      const preferred=data.tracks.includes("french")?"french":data.tracks[0]||"french";
      setTracks(data.tracks);setTrack(preferred);setEvents(data.events);
      const options=data.events.filter(e=>e.tracks.includes(preferred));
      const today=new Date().toISOString().slice(0,10);
      setEvent(defaultInspectionComposition(options,today));
      if(!school.dimbokro)setDrena(data.regionalDirection||"");
    }).catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[school.academicYear,school.dimbokro]);
  const available=events.filter(e=>e.tracks.includes(track));
  const field="mt-1 w-full rounded-lg border border-slate-300 p-2";
  async function generate(){
    if(!event||busy||!available.some(e=>e.code===event)||!drena.trim()||!school.inspection.trim()||!school.locality.trim())return;
    const popup=window.open("","_blank");
    if(!popup){setError("Autorisez les fenêtres pop-up pour imprimer.");return;}
    popup.document.body.textContent="Calcul des statistiques en cours…";
    setBusy(true);setError("");
    try{
      const report=await load<CompositionSummary&{academicYear:string}>("?event="+encodeURIComponent(event)+"&track="+encodeURIComponent(track));
      if(report.academicYear!==school.academicYear||report.event.code!==event||report.track!==track)throw Error("Le contexte scolaire a changé. Rechargez la page.");
      const html=buildCompositionSummaryHtml(school,report,number,drena);
      popup.document.open();popup.document.write(html);popup.document.close();popup.focus();
    }catch(e){popup.close();setError(e instanceof Error?e.message:"Impossible de générer la fiche.");}
    finally{setBusy(false);}
  }
  return <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
    <div className="flex items-start gap-3"><div className="rounded-xl bg-sky-50 p-3 text-sky-700"><FileSpreadsheet className="h-6 w-6"/></div><div><h2 className="text-lg font-semibold text-slate-900">Tableau statistique des compositions</h2><p className="mt-1 text-sm text-slate-600">CP1 à CM2 · Garçons, filles et total · A4 paysage</p></div></div>
    <div className="mt-5 grid gap-3 md:grid-cols-2">
      {tracks.length>1&&<label className="text-sm font-medium text-slate-700">Cursus<select className={field} value={track} disabled={busy||loading} onChange={e=>{const next=e.target.value as Track;setTrack(next);setEvent(defaultInspectionComposition(events.filter(v=>v.tracks.includes(next)),new Date().toISOString().slice(0,10)));}}><option value="french">Français</option><option value="arabic">Arabe</option></select></label>}
      <label className="text-sm font-medium text-slate-700">Composition<select className={field} value={event} onChange={e=>setEvent(e.target.value)} disabled={busy||loading}><option value="">Choisir une composition</option>{available.map(e=><option key={e.code} value={e.code}>{e.label} — {dateFr(e.date)}</option>)}</select></label>
      <label className="text-sm font-medium text-slate-700">Numéro de composition<input className={field} value={number} onChange={e=>setNumber(e.target.value)} placeholder="Facultatif" disabled={busy}/></label>
      <label className="text-sm font-medium text-slate-700">DRENA<input className={field} value={drena} onChange={e=>setDrena(e.target.value)} disabled={busy}/></label>
    </div>
    {!loading&&!available.length&&<p className="mt-3 text-sm text-amber-700">Aucune composition configurée pour ce cursus et cette année.</p>}
    <button type="button" onClick={generate} disabled={loading||busy||!event||!drena.trim()||!school.inspection.trim()||!school.locality.trim()} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-sky-700 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"><Printer className="h-4 w-4"/>{busy?"Calcul en cours…":"Générer le PDF"}</button>
    {error&&<p role="alert" className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
  </section>;
}
