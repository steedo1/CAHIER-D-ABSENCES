"use client";
import { useEffect,useRef,useState } from "react";
import { field,primary,surface,productionRequest,productionDate } from "@/components/production-nexa/shared";
type Archive={id:string;academic_year:string;format:"pvc"|"a4";version:number;created_at:string;revoked_at:string|null;cards:{id:string;name:string;functionLabel:string;matricule:string}[]};
type Order={id:string;profile_ids:string[];status:string;archive_id:string|null};
type Archives={archives:Archive[];nextOffset:number|null;canDownload:boolean};
const api="/api/production-nexa/professional/archive";
export default function ProfessionalProduction({school,year,selected,canGenerate,disabled,onSelect}:{school:string;year:string;selected:string[];canGenerate:boolean;disabled:boolean;onSelect:(ids:string[])=>void}){
 const [format,setFormat]=useState<"pvc"|"a4">("pvc"),[busy,setBusy]=useState(false),[error,setError]=useState(""),[status,setStatus]=useState("");
 const [archives,setArchives]=useState<Archive[]>([]),[open,setOpen]=useState(false),[next,setNext]=useState<number|null>(null),[canDownload,setCanDownload]=useState(false);
 const [downloadId,setDownloadId]=useState("");
 const [orders,setOrders]=useState<Order[]>([]),[ordersOpen,setOrdersOpen]=useState(false),[canOrder,setCanOrder]=useState(false),[orderId,setOrderId]=useState("");
 const ordersApi="/api/production-nexa/professional/orders";
 const pending=useRef<{key:string;id:string}|null>(null),controller=useRef<AbortController|null>(null),scope=useRef("");
 scope.current=school+"|"+year;
 useEffect(()=>()=>controller.current?.abort(),[]);
 const params="school="+encodeURIComponent(school)+"&year="+encodeURIComponent(year);
 async function load(offset=0){
  if(!school||!year||busy)return;
  const activeScope=scope.current, c=new AbortController();controller.current=c;setBusy(true);setError("");
  try{const data=await productionRequest<Archives>(api+"?"+params+"&offset="+offset,undefined,c.signal);
   if(c.signal.aborted||scope.current!==activeScope)return;
   setArchives(old=>offset?[...old,...data.archives]:data.archives);setNext(data.nextOffset);setCanDownload(data.canDownload);setOpen(true);
  }catch(e){if(!c.signal.aborted)setError(e instanceof Error?e.message:"Archives indisponibles.");}
  finally{if(!c.signal.aborted)setBusy(false);}
 }
 async function loadOrders(){
  if(busy||!year)return;setBusy(true);setError("");
  const c=new AbortController();controller.current=c;
  try{const data=await productionRequest<{orders:Order[];canOrder:boolean}>(ordersApi+"?"+params,undefined,c.signal);if(!c.signal.aborted){setOrders(data.orders);setCanOrder(data.canOrder);setOrdersOpen(true);}}
  catch(e){if(!c.signal.aborted)setError(e instanceof Error?e.message:"Commandes indisponibles.");}finally{if(!c.signal.aborted)setBusy(false);}
 }
 async function generate(regenerate=false){
  if(disabled||busy||!canGenerate||!year||!selected.length||selected.length>10)return;
  if(regenerate&&!window.confirm("Créer une nouvelle version sans effacer l’ancienne ?"))return;
  const ids=[...selected].sort(),key=JSON.stringify([school,year,format,ids,regenerate]),activeScope=scope.current;
  if(!pending.current||pending.current.key!==key)pending.current={key,id:crypto.randomUUID()};
  const requestId=pending.current.id,c=new AbortController();controller.current=c;setBusy(true);setError("");setStatus("");
  try{const data=await productionRequest<{archive:Archive}>(api,{school,year,format,ids,requestId,regenerate},c.signal);
   if(c.signal.aborted||scope.current!==activeScope)return;
   setArchives(old=>[data.archive,...old.filter(a=>a.id!==data.archive.id)]);setOpen(true);setStatus("PDF disponible dans les archives.");pending.current=null;
   if(orderId&&canOrder&&orders.some(o=>o.id===orderId&&o.status==="pending"&&JSON.stringify([...o.profile_ids].sort())===JSON.stringify(ids))){
    const result=await productionRequest<{order:Order}>(ordersApi,{school,year,orderId,archiveId:data.archive.id},c.signal);
    if(!c.signal.aborted){setOrders(old=>old.map(o=>o.id===result.order.id?result.order:o));setOrderId("");setStatus("Commande produite et archivée.");}
   }
   const list=await productionRequest<Archives>(api+"?"+params,undefined,c.signal);
   if(!c.signal.aborted){setArchives(list.archives);setNext(list.nextOffset);setCanDownload(list.canDownload);}
  }catch(e){if(!c.signal.aborted)setError(e instanceof Error?e.message:"Production indisponible.");}
  finally{if(!c.signal.aborted)setBusy(false);}
 }
 async function download(id:string){
  if(downloadId||busy||!canDownload)return;setDownloadId(id);setError("");
  const c=new AbortController();controller.current=c;
  try{
   const response=await fetch(api+"/"+id+"?school="+encodeURIComponent(school),{cache:"no-store",signal:c.signal});
   if(!response.ok){const j=await response.json();throw Error(j.error||"Téléchargement indisponible.");}
   const blob=await response.blob();if(c.signal.aborted)return;
   const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="Cartes-professionnelles-"+year+"-"+id.slice(0,8)+".pdf";a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
  }catch(e){if(!c.signal.aborted)setError(e instanceof Error?e.message:"Téléchargement indisponible.");}
  finally{if(!c.signal.aborted)setDownloadId("");}
 }
 return <section className={surface}>
  <h2 className="font-bold">Production des cartes professionnelles</h2>
  <div className="flex flex-wrap items-end gap-3">
   <label className="grid gap-1 text-sm font-semibold">Format<select className={field} value={format} onChange={e=>setFormat(e.target.value as "pvc"|"a4")} disabled={busy}><option value="pvc">PVC — carte individuelle</option><option value="a4">A4 — planche de cartes</option></select></label>
   {canGenerate&&<button className={primary} onClick={()=>void generate()} disabled={disabled||busy||!!downloadId||!selected.length||selected.length>10||!year}>Générer et archiver ({selected.length})</button>}
   {canGenerate&&<button className={field} disabled={disabled||busy||!!downloadId||!selected.length||selected.length>10||!year} onClick={()=>void generate(true)}>Régénérer</button>}
   <button className={field} disabled={!year||busy||!!downloadId} onClick={()=>void load()}>Archives professionnelles</button>
  </div>
  <button className={field} disabled={!year||busy||!!downloadId} onClick={()=>void loadOrders()}>Commandes des établissements</button>
  {ordersOpen&&<div className="space-y-2 border-t pt-3"><h3 className="font-bold">Commandes professionnelles</h3>{!orders.length&&<p className="text-sm">Aucune commande.</p>}{orders.map(o=><div key={o.id} className="flex flex-wrap items-center gap-2 border-b py-2 text-sm"><span>{o.profile_ids.length} carte(s) · {o.status==="pending"?"En attente":o.status==="completed"?"Terminée":"Annulée"}</span>{o.status==="pending"&&canOrder&&<button className={field} disabled={busy||!!downloadId} onClick={()=>{setOrderId(o.id);onSelect(o.profile_ids);}}>Sélectionner la commande</button>}{orderId===o.id&&<span className="font-semibold text-emerald-700">Sélectionnée</span>}</div>)}</div>}
  {selected.length>10&&<p className="text-sm text-amber-800">Sélectionnez au maximum 10 personnes par lot.</p>}
  {busy&&<p role="status" className="text-sm">Traitement en cours…</p>}
  {status&&<p role="status" className="text-sm text-emerald-800">{status}</p>}
  {error&&<p role="alert" className="text-sm text-rose-800">{error.replaceAll("_"," ")}</p>}
  {open&&<div className="divide-y border-t">
   {!archives.length&&<p className="py-3 text-sm text-slate-500">Aucune archive.</p>}
   {archives.map(a=><div key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
    <div className="min-w-0"><p className="font-semibold">{a.cards.length} carte(s) · {a.format.toUpperCase()} · v{a.version}</p><p className="text-xs text-slate-600">{productionDate(a.created_at)}</p><p className="text-sm break-words">{a.cards.map(c=>c.name).join(", ")}</p></div>
    {a.revoked_at?<span className="text-sm text-rose-700">Retirée</span>:canDownload&&<button className={primary} disabled={busy||!!downloadId} onClick={()=>void download(a.id)}>{downloadId===a.id?"Téléchargement…":"Télécharger PDF"}</button>}
   </div>)}
   {next!==null&&<button className={field} disabled={busy||!!downloadId} onClick={()=>void load(next)}>Charger la suite</button>}
  </div>}
 </section>;
}
