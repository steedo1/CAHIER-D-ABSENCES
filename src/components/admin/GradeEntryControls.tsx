"use client";
import {useEffect,useState} from "react";
import {gradeEntryClosed,type GradeEntryState} from "@/lib/grade-entry-state";
type Period={id:string;label:string|null;code:string|null;display_code:string|null;start_date:string|null;end_date:string|null;is_active:boolean|null;scope_type:string|null;education_type:string|null;formation_code:string|null;entry_state:GradeEntryState};
function scope(p:Period){
  const formation=p.formation_code||"";
  const m=formation.match(/^SCHOOL_PROGRAM_(PRIMARY|SECONDARY|PRESCHOOL)_(FRENCH|ARABIC)$/);
  if(m)return (m[1]==="SECONDARY"?"Secondaire":m[1]==="PRIMARY"?"Primaire":"Préscolaire")+" · "+(m[2]==="FRENCH"?"Français":"Arabe");
  return p.scope_type==="common"||!p.scope_type?"Périodes communes":formation||p.education_type||"Autre enseignement";
}
export default function GradeEntryControls({academicYear}:{academicYear:string}){
  const [items,setItems]=useState<Period[]>([]),[loading,setLoading]=useState(true),[busy,setBusy]=useState(""),[error,setError]=useState("");
  const [filter,setFilter]=useState("");
  useEffect(()=>{
    let active=true;setLoading(true);setError("");setItems([]);setFilter("");
    if(!academicYear){setLoading(false);return;}
    fetch("/api/admin/grade-entry-controls?academic_year="+encodeURIComponent(academicYear),{cache:"no-store"})
      .then(async res=>{const data=await res.json();if(!res.ok)throw Error(data.error);if(active)setItems(data.items||[]);})
      .catch(e=>{if(active)setError(e.message||"Chargement impossible.");})
      .finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[academicYear]);
  const today=new Date().toISOString().slice(0,10);
  async function change(p:Period,state:GradeEntryState){
    setBusy(p.id);setError("");
    try{
      const res=await fetch("/api/admin/grade-entry-controls",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({period_id:p.id,academic_year:academicYear,state})});
      const data=await res.json();if(!res.ok)throw Error(data.error);
      setItems(old=>old.map(row=>row.id===p.id?{...row,entry_state:data.item.state}:row));
    }catch(e){setError(e instanceof Error?e.message:"Modification impossible.");}
    finally{setBusy("");}
  }
  const scopes=[...new Set(items.map(scope))];
  const groups=filter?scopes.filter(s=>s===filter):scopes;
  if(!loading&&!items.length&&!error)return null;
  return <section className="mb-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-lg font-semibold">Gestion de la saisie des notes</h2>
      {scopes.length>1&&<select aria-label="Enseignement" value={filter} onChange={e=>setFilter(e.target.value)} className="rounded-lg border p-2 text-sm"><option value="">Tous les enseignements</option>{scopes.map(s=><option key={s}>{s}</option>)}</select>}
    </div>
    {loading&&<p className="mt-2 text-sm text-slate-500">Chargement…</p>}
    {error&&<p role="alert" className="mt-2 text-sm text-rose-700">{error}</p>}
    {groups.map(s=><div key={s} className="mt-3">{scopes.length>1&&<h3 className="text-xs font-semibold text-slate-500">{s}</h3>}
      {items.filter(p=>scope(p)===s).map(p=>{
        const closed=gradeEntryClosed(p,today);
        return <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 border-b py-3 last:border-b-0">
          <div><strong className="text-sm">{p.label||p.display_code||p.code}</strong><div className="text-xs text-slate-500">{p.start_date||"—"} – {p.end_date||"—"}</div></div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={closed?"text-xs font-medium text-slate-600":"text-xs font-medium text-emerald-700"}>{closed?"Saisie fermée":"Saisie ouverte"}</span>
            <button type="button" disabled={!!busy||p.is_active===false} onClick={()=>change(p,closed?"open":"closed")} className="rounded-lg border px-3 py-2 text-xs font-semibold disabled:opacity-50">{busy===p.id?"…":closed?"Ouvrir la saisie":"Fermer la saisie"}</button>
            {p.entry_state!=="auto"&&<button type="button" disabled={!!busy} onClick={()=>change(p,"auto")} className="text-xs underline">Automatique</button>}
          </div>
        </div>;
      })}
    </div>)}
  </section>;
}
