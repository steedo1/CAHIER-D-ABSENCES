"use client";
import { useEffect, useState } from "react";
import { FileSpreadsheet, Printer } from "lucide-react";
import InspectionCompositions from "@/components/admin/InspectionCompositions";
import InspectionCompositionSummary from "@/components/admin/InspectionCompositionSummary";
import { buildInspectionEffectifs, loadInspectionSchool, type InspectionSchool } from "@/lib/inspection-effectifs-dimbokro";

export default function InspectionPage() {
  const [school,setSchool]=useState<InspectionSchool|null>(null);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  useEffect(()=>{
    let active=true;
    loadInspectionSchool().then(s=>{if(active)setSchool(s);}).catch(e=>{if(active)setError(e instanceof Error?e.message:"Accès indisponible.");}).finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[]);
  async function generate(){
    if(!school||busy)return;
    const popup=window.open("","_blank");
    if(!popup){setError("Autorisez les fenêtres pop-up pour imprimer.");return;}
    popup.document.body.textContent="Calcul des effectifs en cours…";
    setBusy(true);setError("");
    try {
      const html=await buildInspectionEffectifs(school);
      if(!html){popup.close();return;}
      popup.document.open();popup.document.write(html);popup.document.close();popup.focus();
    }catch(e){popup.close();setError(e instanceof Error?e.message:"Impossible de générer le document.");}
    finally{setBusy(false);}
  }
  return <main className="space-y-5 p-4 md:p-6">
    <header><h1 className="text-2xl font-bold text-slate-900">Inspection</h1><p className="mt-1 text-sm text-slate-500">Documents administratifs destinés à l’inspection de l’enseignement primaire.</p></header>
    {loading && <p className="text-sm text-slate-500">Chargement…</p>}
    {school && <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3"><div className="rounded-xl bg-sky-50 p-3 text-sky-700"><FileSpreadsheet className="h-6 w-6"/></div><div>
          <h2 className="text-lg font-semibold text-slate-900">État des effectifs scolaires</h2>
          <p className="mt-1 text-sm text-slate-600">Genre, nationalité et tranches d’âge · CP1 à CM2</p>
          <p className="mt-2 text-xs text-slate-500">{school.academicYear} · {school.schoolName} · A4 portrait</p>
        </div></div>
        <button type="button" onClick={generate} disabled={busy||!school.inspection.trim()||!school.locality.trim()} className="inline-flex items-center gap-2 rounded-xl bg-sky-700 px-4 py-3 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-50"><Printer className="h-4 w-4"/>{busy?"Calcul en cours…":"Générer la fiche"}</button>
      </div>
      {!school.dimbokro && <div className="mt-5 grid gap-3 md:grid-cols-2">
        <label className="text-sm font-medium text-slate-700">Inspection (IEPP)<input className="mt-1 w-full rounded-lg border border-slate-300 p-2" value={school.inspection} disabled={busy} onChange={e=>setSchool(s=>s?{...s,inspection:e.target.value}:s)}/></label>
        <label className="text-sm font-medium text-slate-700">Localité<input className="mt-1 w-full rounded-lg border border-slate-300 p-2" value={school.locality} disabled={busy} onChange={e=>setSchool(s=>s?{...s,locality:e.target.value}:s)}/></label>
      </div>}
      <p className="mt-4 text-xs text-slate-500">Les effectifs sont calculés à partir des inscriptions administratives actives, sans doublon. Si des renseignements manquent, le tirage reste possible : une note indique les effectifs non ventilés, sans inventer de données.</p>
    </section>}
    {school && <InspectionCompositions school={school}/>}
    {school && <InspectionCompositionSummary school={school}/>}
    {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
  </main>;
}
