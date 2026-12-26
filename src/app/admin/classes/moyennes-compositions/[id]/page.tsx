"use client";
import { useEffect,useState } from "react";
import { useParams,useSearchParams } from "next/navigation";
import { compositionSupportRows,type CompositionSupportRow } from "@/lib/primary-composition-support";
type Info={classLabel:string;year:string;institution:string;tracks:Array<"french"|"arabic">;events:Array<{code:string;label:string;date:string;kind:string;tracks:string[]}>};
export default function CompositionSupportPage(){
 const params=useParams<{id:string}>(), query=useSearchParams();
 const year=query.get("academic_year")||"", path="/api/admin/classes/"+encodeURIComponent(params.id)+"/moyennes-compositions";
 const [info,setInfo]=useState<Info|null>(null),[error,setError]=useState(""),[track,setTrack]=useState(""),[event,setEvent]=useState("");
 const [data,setData]=useState<{key:string;rows:CompositionSupportRow[];assessmentCount:number;unpublishedCount:number;missingRequiredSubjects:string[]}|null>(null),[loading,setLoading]=useState(true);
 const [threshold,setThreshold]=useState(50),[onlyWeak,setOnlyWeak]=useState(true);
 const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Abidjan",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 const key=track+":"+event, available=info?.events.filter(e=>e.tracks.includes(track)&&e.date<=today)||[];
 useEffect(()=>{const ctrl=new AbortController();setInfo(null);setData(null);setError("");setTrack("");setEvent("");setLoading(true);
  fetch(path+"?"+new URLSearchParams({academic_year:year}),{cache:"no-store",signal:ctrl.signal}).then(async r=>{const b=await r.json();if(!r.ok)throw Error(b.error);if(!ctrl.signal.aborted){setInfo(b);setTrack(b.tracks[0]||"");}})
   .catch(e=>{if(!ctrl.signal.aborted)setError(e.message||"Chargement impossible.");}).finally(()=>{if(!ctrl.signal.aborted)setLoading(false);});return()=>ctrl.abort();},[path,year]);
 useEffect(()=>{if(!info||!track)return;const choices=info.events.filter(e=>e.tracks.includes(track)&&e.date<=today);setEvent((choices.filter(e=>e.kind==="official").at(-1)||choices.at(-1))?.code||"");},[info,track,today]);
 useEffect(()=>{if(!track||!event||!info?.events.some(e=>e.code===event&&e.tracks.includes(track)&&e.date<=today))return;
 const ctrl=new AbortController();setLoading(true);setData(null);setError("");
 fetch(path+"?"+new URLSearchParams({academic_year:year,track,event}),{cache:"no-store",signal:ctrl.signal}).then(async r=>{const b=await r.json();if(!r.ok)throw Error(b.error);if(!ctrl.signal.aborted)setData({key,rows:b.rows,assessmentCount:b.assessmentCount,unpublishedCount:b.unpublishedCount,missingRequiredSubjects:b.missingRequiredSubjects||[]});})
 .catch(e=>{if(!ctrl.signal.aborted)setError(e.message||"Chargement impossible.");}).finally(()=>{if(!ctrl.signal.aborted)setLoading(false);});return()=>ctrl.abort();},[path,year,track,event,key,info,today]);
 const result=data?.key===key?compositionSupportRows(data.rows,threshold,onlyWeak):null;
 const period=available.find(e=>e.code===event);
 const format=(n:number|null)=>n===null?"—":n.toLocaleString("fr-FR",{maximumFractionDigits:2,minimumFractionDigits:2});
 return <main className="mx-auto max-w-4xl space-y-4 p-4 md:p-6 print:p-0">
 <style>{`@media print { .composition-controls { display:none!important; } }`}</style>
 <header><a href="/admin/parents" className="composition-controls text-sm font-semibold text-blue-700">← Liste des classes</a>
 <h1 className="mt-2 text-2xl font-bold text-slate-900">Entretien des parents — Moyennes de composition</h1>
 {info&&<p className="text-sm text-slate-700">{info.institution} · {info.classLabel} · {info.year}</p>}</header>
 {info&&<section className="composition-controls grid gap-3 rounded-xl border bg-white p-4 sm:grid-cols-2">
 <label>Cursus<select className="mt-1 block w-full rounded-lg border p-2" value={track} onChange={e=>{setEvent("");setData(null);setTrack(e.target.value);}}>{info.tracks.map(t=><option key={t} value={t}>{t==="arabic"?"Arabe":"Français"}</option>)}</select></label>
 <label>Composition<select className="mt-1 block w-full rounded-lg border p-2" value={event} onChange={e=>{setData(null);setEvent(e.target.value);}}><option value="">Sélectionner</option>{available.map(e=><option key={e.code} value={e.code}>{e.label} — {e.date.split("-").reverse().join("/")}</option>)}</select></label>
 <label>Seuil des moyennes faibles (%)<input type="number" min={0} max={100} className="mt-1 block w-full rounded-lg border p-2" value={threshold} onChange={e=>setThreshold(Math.max(0,Math.min(100,Number(e.target.value)||0)))}/><span className="text-xs text-slate-600">50 % = 5/10 ou 10/20.</span></label>
 <label className="flex items-center gap-2"><input type="checkbox" checked={onlyWeak} onChange={e=>setOnlyWeak(e.target.checked)}/>Seulement les moyennes sous le seuil</label>
 </section>}
 {loading&&<p role="status">Chargement des résultats…</p>}
 {error&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{error}</p>}
 {info&&!available.length&&!loading&&<p>Aucune composition déjà passée pour ce cursus.</p>}
 {result&&!loading&&period&&<section className="space-y-3 rounded-xl border bg-white p-4">
 <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-bold">{period.label} — {track==="arabic"?"Arabe":"Français"}</h2><p className="text-sm">{result.evaluated} moyenne(s) vérifiée(s) · {result.weak} sous {threshold} % · {result.missing} non classé(s) / notes incomplètes</p></div><button className="composition-controls rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white" onClick={()=>window.print()}>Imprimer / PDF</button></div>
 <p className="text-sm text-slate-600">Tri par moyenne croissante. Les moyennes manquantes ou incomplètes ne sont pas classées et ne valent pas zéro. Vérifiez la saisie et la publication des notes.</p>
 {data?.unpublishedCount ? <p className="rounded-lg bg-amber-50 p-2 text-amber-900">{data.unpublishedCount} évaluation(s) encore non publiée(s) : classement en attente.</p> : data?.assessmentCount===0 ? <p>Aucune évaluation créée pour cette composition.</p> : null}
 {Boolean(data?.missingRequiredSubjects.length)&&<p className="rounded-lg bg-amber-50 p-2 text-amber-900">Matières sans évaluation créée : {data?.missingRequiredSubjects.join(", ")}. Vérifiez la configuration de la composition. Si ces matières ne sont volontairement pas évaluées, les résultats du bulletin restent accessibles dans Liste PDF, avec Moyenne / Rang et Liste préremplie.</p>}
 {result.rows.length? <div className="overflow-x-auto"><table className="w-full border-collapse text-sm"><thead><tr className="bg-slate-100"><th className="border p-2 text-left">N°</th><th className="border p-2 text-left">Nom et prénoms</th><th className="border p-2 text-right">Moyenne</th></tr></thead><tbody>{result.rows.map((r,i)=><tr key={r.id}><td className="border p-2">{i+1}</td><td className="border p-2">{r.name}</td><td className="border p-2 text-right whitespace-nowrap">{format(r.average)} / {r.denominator}</td></tr>)}</tbody></table></div>:<p>Aucune moyenne vérifiée ne correspond à ce filtre.</p>}
 </section>}
 </main>;
}
