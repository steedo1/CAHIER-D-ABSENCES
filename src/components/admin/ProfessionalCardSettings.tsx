"use client";
import { useEffect,useState } from "react";
type Slot={slot:string;name:string;eligible:boolean};
type Settings={slots:Slot[];revision:number;approvedSlot:string|null};
const api="/api/admin/staff/professional-settings";
const labels:Record<string,string>={general:"Direction générale",french:"Études françaises",arabic:"Études arabes"};
export default function ProfessionalCardSettings(){
 const [open,setOpen]=useState(false),[data,setData]=useState<Settings|null>(null),[slot,setSlot]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[status,setStatus]=useState("");
 useEffect(()=>{if(!open)return;const controller=new AbortController();setData(null);setError("");
  fetch(api,{cache:"no-store",signal:controller.signal}).then(async r=>{const j=await r.json();if(!r.ok)throw Error(j.error);if(!controller.signal.aborted){setData(j);setSlot(j.approvedSlot||"");}}).catch(e=>{if(!controller.signal.aborted)setError(e.message);});
  return()=>controller.abort();
 },[open]);
 async function save(){
  if(!data||!slot||busy)return;setBusy(true);setError("");setStatus("");
  try{const r=await fetch(api,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({slot,revision:data.revision})});const j=await r.json();if(!r.ok)throw Error(j.error);setData(d=>d?{...d,approvedSlot:j.approvedSlot}:d);setStatus("Visuels autorisés pour les cartes professionnelles.");}
  catch(e){setError(e instanceof Error?e.message:"Validation impossible.");}finally{setBusy(false);}
 }
 return <section className="rounded-xl border bg-white p-4 text-slate-900">
  <button type="button" disabled={busy} onClick={()=>setOpen(v=>!v)} className="font-semibold text-sky-800">Paramètres des cartes professionnelles {open?"−":"+"}</button>
  {open&&<div className="mt-3 space-y-3">
   <p className="text-sm text-slate-600">Autoriser la signature et le cachet déjà enregistrés dans Cartes scolaires pour la production professionnelle.</p>
   {data&&<><label className="block text-sm font-semibold">Direction signataire<select className="mt-1 block w-full rounded-lg border p-2" value={slot} onChange={e=>setSlot(e.target.value)} disabled={busy}><option value="">Choisir le responsable</option>{data.slots.map(s=><option key={s.slot} value={s.slot} disabled={!s.eligible}>{labels[s.slot]} — {s.name||"Non renseigné"}{s.eligible?"":" (visuels manquants)"}</option>)}</select></label>
   <button type="button" disabled={busy||!slot||!data.slots.some(s=>s.slot===slot&&s.eligible)} onClick={()=>void save()} className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Autoriser la production</button>
   {data.approvedSlot&&<p className="text-sm text-emerald-800">Direction autorisée : {labels[data.approvedSlot]}</p>}</>}
   {!data&&!error&&<p className="text-sm">Chargement…</p>}
   {error&&<p role="alert" className="text-sm text-rose-700">{error.replaceAll("_"," ")}</p>}
   {status&&<p role="status" className="text-sm text-emerald-700">{status}</p>}
  </div>}
 </section>;
}
