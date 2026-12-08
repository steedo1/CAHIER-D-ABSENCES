"use client";
import {useState} from "react";
type Person={id:string;name:string;functionLabel:string;matricule:string};
type Order={id:string;profile_ids:string[];status:string;created_at:string};
type Data={items:Person[];orders:Order[];year:string;years:{code:string;is_current:boolean}[]};
const api="/api/admin/staff/professional-orders";
export default function ProfessionalOrders(){
 const [open,setOpen]=useState(false),[data,setData]=useState<Data|null>(null),[selected,setSelected]=useState<string[]>([]),[q,setQ]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[status,setStatus]=useState("");
 async function load(year=""){setBusy(true);setError("");try{const r=await fetch(api+(year?"?year="+encodeURIComponent(year):""),{cache:"no-store"});const j=await r.json();if(!r.ok)throw Error(j.error);setData(j);setSelected([]);}catch(e){setError(e instanceof Error?e.message:"Commandes indisponibles.");}finally{setBusy(false);}}
 async function submit(){if(!data||!selected.length||busy)return;setBusy(true);setError("");setStatus("");try{const r=await fetch(api,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({year:data.year,ids:selected})});const j=await r.json();if(!r.ok)throw Error(j.error);setData(old=>old?{...old,orders:[j.order,...old.orders.filter(o=>o.id!==j.order.id)]}:old);setSelected([]);setStatus("Commande transmise à Nexa Prod.");}catch(e){setError(e instanceof Error?e.message:"Commande indisponible.");}finally{setBusy(false);}}
 const labels:Record<string,string>={pending:"En attente",completed:"Terminée",cancelled:"Annulée"};
 return <section className="rounded-xl border bg-white p-4 text-slate-900">
 <button type="button" disabled={busy} onClick={()=>{setOpen(v=>!v);if(!open&&!data)void load();}} className="font-semibold text-sky-800">Commander des cartes professionnelles {open?"−":"+"}</button>
 {open&&<div className="mt-4 space-y-3">
 {data&&<><select className="rounded-lg border p-2" value={data.year} disabled={busy} onChange={e=>void load(e.target.value)}>{data.years.map(y=><option key={y.code}>{y.code}</option>)}</select>
 <input className="block w-full rounded-lg border p-2" placeholder="Rechercher un membre du personnel" value={q} onChange={e=>setQ(e.target.value)}/>
 <div className="max-h-80 overflow-auto divide-y">{data.items.filter(p=>[p.name,p.functionLabel,p.matricule].join(" ").toLocaleLowerCase("fr").includes(q.toLocaleLowerCase("fr"))).map(p=><label key={p.id} className="flex gap-3 items-center py-2"><input type="checkbox" checked={selected.includes(p.id)} disabled={busy||!p.matricule||(!selected.includes(p.id)&&selected.length>=10)} onChange={()=>setSelected(old=>old.includes(p.id)?old.filter(id=>id!==p.id):[...old,p.id])}/><span><b>{p.name}</b><br/><span className="text-xs text-slate-600">{p.functionLabel} · {p.matricule||"Matricule manquant"}</span></span></label>)}</div>
 <button type="button" disabled={busy||!selected.length||!data.years.some(y=>y.code===data.year&&y.is_current)} onClick={()=>void submit()} className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Commander ({selected.length}/10)</button>
 <h3 className="font-bold">Suivi des commandes</h3><div className="divide-y">{data.orders.map(o=><div key={o.id} className="py-2 text-sm"><b>{o.profile_ids.length} carte(s) · {labels[o.status]||o.status}</b><p className="text-slate-600">{o.profile_ids.map(id=>data.items.find(p=>p.id===id)?.name||"Personnel indisponible").join(", ")}</p></div>)}</div></>}
 {busy&&<p role="status" className="text-sm">Chargement…</p>}{error&&<p role="alert" className="text-sm text-rose-800">{error.replaceAll("_"," ")}</p>}{status&&<p role="status" className="text-sm text-emerald-800">{status}</p>}
 </div>}
 </section>;
}
