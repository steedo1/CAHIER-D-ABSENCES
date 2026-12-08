"use client";
import {useEffect,useMemo,useState,useRef} from "react";
import {field,primary,surface,productionRequest} from "@/components/production-nexa/shared";
import type {ProfessionalRosterItem} from "@/lib/server/professional-card-roster";
import type {CardYear} from "@/lib/school-cards";
import ProfessionalProduction from "./production";
type School={id:string;name:string;code:string|null};
type Roster={items:ProfessionalRosterItem[];years:CardYear[];canGenerate:boolean};
type Preview={front:string;warnings:string[]};
const api="/api/production-nexa/professional";
export default function ProfessionalWorkspace(){
 const [schools,setSchools]=useState<School[]>([]),[school,setSchool]=useState(""),[year,setYear]=useState("");
 const [roster,setRoster]=useState<Roster|null>(null),[q,setQ]=useState(""),[role,setRole]=useState("");
 const [selected,setSelected]=useState<Set<string>>(new Set()),[preview,setPreview]=useState<Preview|null>(null);
 const [previewId,setPreviewId]=useState(""),[loading,setLoading]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const previewRequest=useRef<AbortController|null>(null);
 useEffect(()=>{
  const controller=new AbortController();
  (async()=>{const all:School[]=[];let offset:number|null=0;
   while(offset!==null){const data:{schools:School[];nextOffset:number|null}=await productionRequest("/api/production-nexa?offset="+offset,undefined,controller.signal);all.push(...data.schools);offset=data.nextOffset;}
   if(!controller.signal.aborted)setSchools(all);
  })().catch(e=>{if(!controller.signal.aborted)setError(e.message);});
  return()=>controller.abort();
 },[]);
 useEffect(()=>{
  previewRequest.current?.abort();setBusy(false);setPreview(null);setPreviewId("");setSelected(new Set());setRoster(null);setYear("");setError("");setLoading(false);
  if(!school)return;
  const controller=new AbortController();setLoading(true);
  productionRequest<Roster>(api+"?school="+encodeURIComponent(school),undefined,controller.signal).then(data=>{
    if(controller.signal.aborted)return;setRoster(data);setYear(data.years.find(y=>y.is_current)?.code||data.years[0]?.code||"");
  }).catch(e=>{if(!controller.signal.aborted)setError(e.message);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return()=>controller.abort();
 },[school]);
 useEffect(()=>()=>previewRequest.current?.abort(),[]);
 const filtered=useMemo(()=>roster?.items.filter(p=>(!role||p.role===role)&&[p.name,p.functionLabel,p.matricule].join(" ").toLocaleLowerCase("fr").includes(q.toLocaleLowerCase("fr").trim()))||[],[roster,q,role]);
 const roles=useMemo(()=>[...new Map(roster?.items.map(p=>[p.role,p.role==="teacher"?"Enseignants":p.role==="admin"?"Administration":p.role==="educator"?"Éducateurs":p.role==="finance_manager"?"Gestion financière":p.role==="infirmier"?"Infirmerie":"Correspondants fichier"])||[])], [roster]);
 function toggle(id:string){setSelected(old=>{const next=new Set(old);if(next.has(id))next.delete(id);else next.add(id);return next;});}
 async function show(id:string){
  previewRequest.current?.abort();const controller=new AbortController();previewRequest.current=controller;
  setPreview(null);setPreviewId(id);setBusy(true);setError("");
  try{const data=await productionRequest<Preview>(api,{school,year,id},controller.signal);if(!controller.signal.aborted)setPreview(data);}
  catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:"Aperçu indisponible");}
  finally{if(!controller.signal.aborted)setBusy(false);}
 }
 return <div className="mx-auto max-w-7xl space-y-4 p-3 sm:p-5">
  <section className={surface}>
   <div className="grid gap-3 sm:grid-cols-2">
    <label className="grid gap-1 text-sm font-semibold">Établissement<select className={field} value={school} onChange={e=>setSchool(e.target.value)}><option value="">Sélectionner un établissement</option>{schools.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
    <label className="grid gap-1 text-sm font-semibold">Année scolaire<select className={field} value={year} onChange={e=>{previewRequest.current?.abort();setBusy(false);setPreview(null);setPreviewId("");setYear(e.target.value);}} disabled={!roster}><option value="">Sélectionner</option>{roster?.years.map(y=><option key={y.code}>{y.code}</option>)}</select></label>
   </div>
  </section>
  {error&&<p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
  {loading&&<p role="status">Chargement du personnel…</p>}
  {roster&&<section className={surface}>
   <div className="flex flex-wrap justify-between gap-2 items-center"><h2 className="font-bold">Personnel ({roster.items.length})</h2><span className="text-sm">{selected.size} sélectionné(s)</span></div>
   <div className="grid gap-2 sm:grid-cols-2"><input className={field} placeholder="Rechercher un nom, une fonction ou un matricule" value={q} onChange={e=>setQ(e.target.value)}/><select className={field} value={role} onChange={e=>setRole(e.target.value)}><option value="">Tout le personnel</option>{roles.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></div>
   <div className="flex flex-wrap gap-2"><button className={field} onClick={()=>setSelected(old=>new Set([...old,...filtered.map(p=>p.id)]))}>Sélectionner les résultats</button><button className={field} onClick={()=>setSelected(new Set())}>Désélectionner</button><button className={primary} disabled={!year||!selected.size||busy} onClick={()=>void show([...selected][0])}>Aperçu de la sélection</button></div>
   {!filtered.length&&<p className="text-sm text-slate-500">Aucun personnel trouvé.</p>}
   <div className="divide-y">{filtered.map(p=><div key={p.id} className="flex items-center gap-3 py-3">
    <input aria-label={"Sélectionner "+p.name} type="checkbox" checked={selected.has(p.id)} onChange={()=>toggle(p.id)} className="h-5 w-5 shrink-0"/>
    <div className="flex-1 min-w-0"><p className="font-semibold break-words">{p.name||"Nom absent"}</p><p className="text-sm text-slate-600">{p.functionLabel} · {p.matricule||"Matricule à renseigner"}</p></div>
    <button disabled={!year||busy} className={field} onClick={()=>void show(p.id)}>Aperçu</button>
   </div>)}</div>
  </section>}
  {roster&&year&&<ProfessionalProduction key={school+"|"+year} school={school} year={year} selected={[...selected]} canGenerate={roster.canGenerate} disabled={busy} onSelect={ids=>setSelected(new Set(ids))}/>}
  {busy&&<p role="status">Préparation de l’aperçu…</p>}
  {preview&&<section className={surface}>
   <h2 className="font-bold">Aperçu — {roster?.items.find(p=>p.id===previewId)?.name}</h2>
   <img src={preview.front} alt="Aperçu filigrané de la carte professionnelle" className="w-full max-w-[480px] rounded-lg border"/>
   <div className="flex flex-wrap gap-2">{[...selected].filter(id=>id!==previewId).length>0&&<button className={field} onClick={()=>{const ids=[...selected];void show(ids[(ids.indexOf(previewId)+1)%ids.length]);}}>Carte suivante</button>}</div>
   {preview.warnings.length>0&&<p className="text-sm text-amber-800">{preview.warnings.join(" · ")}</p>}
   <p className="text-sm text-slate-600">Aperçu non valable pour impression. Utilisez la production définitive.</p>
  </section>}
 </div>;
}
