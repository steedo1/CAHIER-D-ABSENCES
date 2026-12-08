"use client";
import { useEffect, useState } from "react";

export default function StaffProfessionalForm({ id, institutionId, name, close }: {id:string; institutionId:string; name:string; close:()=>void}) {
  const url = "/api/admin/staff/" + encodeURIComponent(id) + "/professional?institution_id=" + encodeURIComponent(institutionId);
  const [details,setDetails] = useState({functionLabel:"",matricule:""});
  const [ready,setReady] = useState(false), [busy,setBusy] = useState(false);
  const [error,setError] = useState(""), [status,setStatus] = useState("");
  const [photo,setPhoto] = useState<string|null>(null), [revision,setRevision] = useState(0);
  const [file,setFile] = useState<File|null>(null), [local,setLocal] = useState<string|null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch(url,{cache:"no-store",signal:controller.signal}).then(async r=>{
      const j=await r.json(); if(!r.ok) throw Error(j.error);
      setDetails({functionLabel:j.functionLabel,matricule:j.matricule});setReady(true);
    }).catch(e=>{if(!controller.signal.aborted)setError(e.message || "Fiche indisponible.");});
    return ()=>controller.abort();
  },[url]);
  useEffect(()=>{
    const controller=new AbortController();let object:string|undefined;
    setPhoto(null);
    fetch(url+"&photo=1",{cache:"no-store",signal:controller.signal}).then(async r=>{
      if(!r.ok)return;const blob=await r.blob();if(controller.signal.aborted)return;
      object=URL.createObjectURL(blob);setPhoto(object);
    }).catch(()=>{});
    return ()=>{controller.abort();if(object)URL.revokeObjectURL(object);};
  },[url,revision]);
  useEffect(()=>{if(!file){setLocal(null);return;}const value=URL.createObjectURL(file);setLocal(value);return()=>URL.revokeObjectURL(value);},[file]);
  async function save(photoOnly:boolean) {
    if(busy || !ready || (photoOnly&&!file))return;
    setBusy(true);setError("");setStatus("");
    try{
      const r=await fetch(url,photoOnly?{method:"PUT",headers:{"Content-Type":file!.type},body:file}:{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(details)});
      const j=await r.json();if(!r.ok)throw Error(j.error || "Enregistrement impossible.");
      if(photoOnly){setFile(null);setRevision(n=>n+1);setStatus("Photo enregistrée.");}
      else{setDetails({functionLabel:j.functionLabel,matricule:j.matricule});setStatus("Fiche professionnelle enregistrée.");}
    }catch(e){setError(e instanceof Error?e.message:"Enregistrement impossible.");}finally{setBusy(false);}
  }
  return <div role="dialog" aria-modal="true" aria-label="Fiche professionnelle" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3">
    <section className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-xl text-slate-900">
      <div className="flex justify-between gap-2"><div><h2 className="text-lg font-bold">Fiche professionnelle</h2><p className="text-sm text-slate-600">{name}</p></div>
      <button type="button" disabled={busy} onClick={close} className="rounded-lg border px-3 py-1 text-sm">Fermer</button></div>
      <div className="mt-4 flex flex-wrap gap-4 items-center">
        <div className="flex h-32 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-slate-100">
          {local || photo ? <img src={local || photo || ""} alt="Photo professionnelle" className="h-full w-full object-cover"/>:<span className="text-xs text-slate-500">Sans photo</span>}
        </div>
        <div className="flex-1 min-w-0 space-y-2">
          <label className="block text-sm font-semibold">Importer une photo
            <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy||!ready} className="block w-full text-sm mt-1" onChange={e=>{const f=e.target.files?.[0];if(f){if(f.size>5242880){setError("Photo trop volumineuse (5 Mo maximum).");return;}setFile(f);setError("");}}}/>
          </label>
          <button type="button" disabled={!file||busy||!ready} onClick={()=>void save(true)} className="rounded-lg bg-sky-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Enregistrer la photo</button>
        </div>
      </div>
      <form className="mt-4 space-y-3" onSubmit={e=>{e.preventDefault();void save(false);}}>
        <label className="block text-sm font-semibold">Fonction<input required maxLength={160} disabled={!ready||busy} value={details.functionLabel} onChange={e=>setDetails(d=>({...d,functionLabel:e.target.value}))} className="mt-1 block w-full rounded-lg border px-3 py-2 font-normal"/></label>
        <label className="block text-sm font-semibold">Matricule<input maxLength={80} disabled={!ready||busy} value={details.matricule} onChange={e=>setDetails(d=>({...d,matricule:e.target.value}))} className="mt-1 block w-full rounded-lg border px-3 py-2 font-normal"/></label>
        <button disabled={!ready||busy} className="rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white disabled:opacity-50">Enregistrer la fiche</button>
      </form>
      {error&&<p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
      {status&&<p role="status" className="mt-3 text-sm text-emerald-700">{status}</p>}
    </section>
  </div>;
}
