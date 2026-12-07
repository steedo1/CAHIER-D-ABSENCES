"use client";
import { useState } from "react";
import { FileSpreadsheet, Printer, BarChart3, RefreshCw } from "lucide-react";
import type { ReportRow } from "@/lib/quarterly-report";
type Period={id:string;year:string;label:string;start:string;end:string};
function choosePeriod(periods:Period[],year:string){const today=new Date().toISOString().slice(0,10);const candidates=periods.filter(p=>p.year===year);return candidates.find(p=>p.start<=today&&today<p.end)?.id||candidates.find(p=>p.start<=today)?.id||candidates[candidates.length-1]?.id||"";}
type Report={institutionName:string;academicYear:string;periodLabel:string;classes:ReportRow[];promotions:ReportRow[];cycles:ReportRow[];institution:ReportRow};
const fmt=(n:number|null)=>n===null?"—":n.toLocaleString("fr-FR",{minimumFractionDigits:2,maximumFractionDigits:2});
const pct=(n:number|null)=>n===null?"—":fmt(n)+" %";
const cols=["Groupe","Classes","Inscrits","Classés","Non classés","Moyenne /20","≥ 10","% ≥ 10","8,50 à <10","% 8,50 à <10","<8,50","% <8,50"];
const cells=(r:ReportRow)=>[r.label,r.classes,r.enrolled,r.classed,r.nonClassed,r.average,r.success,r.successRate,r.borderline,r.borderlineRate,r.low,r.lowRate];
export default function QuarterlyReportClient({periods}:{periods:Period[]}) {
 const years=Array.from(new Set(periods.map(p=>p.year)));
 const [year,setYear]=useState(years[0]||"");
 const [periodId,setPeriodId]=useState(choosePeriod(periods,years[0]||""));
 const [report,setReport]=useState<Report|null>(null);
 const [scope,setScope]=useState<"classes"|"promotions"|"cycles">("classes");
 const [loading,setLoading]=useState(false);
 const [tab,setTab]=useState<"bilan"|"administratif">("bilan");
 const [downloading,setDownloading]=useState(false);
 const [error,setError]=useState("");
 async function load(){
  setLoading(true);setError("");setReport(null);
  try{
   const q=new URLSearchParams({academic_year:year,period_ref:"period:"+periodId,export_kind:"quarterly_report"});
   const res=await fetch("/api/admin/exports/averages?"+q,{cache:"no-store"});
   const body=await res.json();
   if(!res.ok||!body.ok) throw Error(body.classLabel ? "Résultats indisponibles ou incohérents : "+body.classLabel : "Impossible de charger le bilan.");
   setReport(body);
  }catch(e){setError(e instanceof Error?e.message:"Erreur de chargement.");}finally{setLoading(false);}
 }
 async function exportAdministrative(){
  setDownloading(true);setError("");
  try{
   const q=new URLSearchParams({academic_year:year,period_ref:"period:"+periodId,export_kind:"quarterly_report",report_format:"administrative"});
   const response=await fetch("/api/admin/exports/averages?"+q,{cache:"no-store"});
   if(!response.ok){const body=await response.json().catch(()=>({}));throw Error(body.message|| (body.error==="NOT_A_TRIMESTER"?"Sélectionnez un trimestre.":"Impossible de générer le canevas."));}
   const blob=await response.blob();const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;
   a.download=response.headers.get("content-disposition")?.match(/filename="([^"]+)"/)?.[1]||"rapport-trimestriel.xlsx";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }catch(e){setError(e instanceof Error?e.message:"Erreur d’export.");}finally{setDownloading(false);}
 }
 async function exportExcel(){
  if(!report)return;
  try{
   const XLSX=await import("xlsx");const wb=XLSX.utils.book_new();
   for(const [label,rows] of [["Classes",report.classes],["Promotions",report.promotions],["Cycles",report.cycles],["Établissement",[report.institution]]] as [string,ReportRow[]][]){
    const ws=XLSX.utils.aoa_to_sheet([[report.institutionName],[report.academicYear+" · "+report.periodLabel],cols,...rows.map(cells)]);
    ws["!cols"]=cols.map((_,i)=>({wch:i===0?30:17}));
    XLSX.utils.book_append_sheet(wb,ws,label);
   }
   XLSX.writeFile(wb,"bilan-trimestriel-"+report.academicYear+".xlsx");
  }catch{setError("Impossible de produire le fichier Excel.");}
 }
 const button="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 font-semibold text-sm shadow-sm disabled:opacity-50";
 const input="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-sm";
 return <main className="mx-auto max-w-7xl space-y-5">
 <header className="rounded-3xl bg-slate-950 p-6 text-white"><div className="flex items-center gap-3"><BarChart3 className="h-6 w-6 text-emerald-300"/><h1 className="text-2xl font-bold">Rapport trimestriel</h1></div><p className="mt-2 text-sm text-slate-300">Résultats scolaires et documents administratifs</p></header>
 <div className="flex flex-wrap gap-2 print:hidden" role="group" aria-label="Type de rapport">{(["bilan","administratif"] as const).map(t=><button key={t} onClick={()=>{setTab(t);setError("");}} className={button+(tab===t?" bg-slate-900 text-white":" border bg-white text-slate-800")} aria-pressed={tab===t}>{t==="bilan"?"Bilan des résultats":"Rapport administratif"}</button>)}</div>
 <section className="rounded-2xl border bg-white p-4 print:hidden">
 <div className="grid gap-3 sm:grid-cols-3">
 <label className="text-sm font-semibold">Année scolaire<select className={input} value={year} disabled={loading||downloading} onChange={e=>{setYear(e.target.value);setPeriodId(choosePeriod(periods,e.target.value));setReport(null);setError("");}}>{years.map(y=><option key={y}>{y}</option>)}</select></label>
 <label className="text-sm font-semibold">Période<select className={input} value={periodId} disabled={loading||downloading} onChange={e=>{setPeriodId(e.target.value);setReport(null);setError("");}}>{periods.filter(p=>p.year===year).map(p=><option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
 <div className="flex items-end">{tab==="bilan"?<button className={button+" bg-emerald-700 text-white"} disabled={loading||!periodId} onClick={load}><RefreshCw className="h-4 w-4"/>{loading?"Calcul en cours…":"Afficher le bilan"}</button>:<button className={button+" bg-emerald-700 text-white"} disabled={downloading||!periodId} onClick={exportAdministrative}><FileSpreadsheet className="h-4 w-4"/>{downloading?"Génération…":"Télécharger le rapport secondaire"}</button>}</div>
 </div></section>
 {error&&<p role="alert" className="rounded-xl bg-red-50 p-3 text-red-800">{error}</p>}
 {tab==="administratif"&&<section className="rounded-2xl border bg-white p-5"><h2 className="font-bold text-lg">Canevas administratif — secondaire</h2><p className="mt-2 text-sm text-slate-600">Le fichier conserve les neuf feuilles du modèle transmis. Les résultats, effectifs et données démographiques disponibles sont renseignés. Les champs non disponibles (personnel, cas sociaux, données individuelles manquantes) restent à compléter. Âges au 31 décembre de l’année de début de l’année scolaire. Ce modèle couvre exclusivement le secondaire (6e à Terminale) : le primaire et la maternelle n’y sont pas inclus. Le bilan des résultats reste disponible pour tous les niveaux. Les lignes du canevas original suivent les classes physiques (les séries individuelles sont détaillées dans le bilan). Si une classe secondaire n’est pas prévue dans le canevas, un message la signale.</p></section>}
 {tab==="bilan"&&report&&<><div className="text-sm font-semibold">{report.institutionName} · {report.academicYear} · {report.periodLabel}</div>
 <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[["Inscrits",report.institution.enrolled],["Classés",report.institution.classed],["Moyenne générale",fmt(report.institution.average)],["Taux de réussite",pct(report.institution.successRate)]].map(([label,value])=><div className="rounded-2xl border bg-white p-4" key={label}><p className="text-xs text-slate-600">{label}</p><p className="mt-1 text-2xl font-bold text-slate-900">{value}</p></div>)}</div>
 <div className="flex flex-wrap gap-2 print:hidden">{(["classes","promotions","cycles"] as const).map(s=><button key={s} onClick={()=>setScope(s)} className={button+(scope===s?" bg-slate-900 text-white":" border bg-white text-slate-800")} aria-pressed={scope===s}>{s==="classes"?"Classes":s==="promotions"?"Promotions":"Cycles"}</button>)}<button onClick={exportExcel} className={button+" bg-emerald-700 text-white"}><FileSpreadsheet className="h-4 w-4"/>Excel</button><button onClick={()=>window.print()} className={button+" border bg-white"}><Printer className="h-4 w-4"/>Imprimer / PDF</button></div>
 <div className="overflow-x-auto rounded-2xl border bg-white"><table className="min-w-full text-sm"><thead className="bg-slate-100"><tr>{cols.map(c=><th key={c} className="whitespace-nowrap px-3 py-3 text-right first:text-left">{c}</th>)}</tr></thead><tbody>{[...report[scope],report.institution].map((r,i)=><tr key={r.scope+":"+i} className={r.scope==="institution"?"border-t bg-emerald-50 font-bold":"border-t"}>{cells(r).map((v,j)=><td key={j} className="whitespace-nowrap px-3 py-2 text-right first:text-left">{j===5?fmt(v as number|null):[7,9,11].includes(j)?pct(v as number|null):v}</td>)}</tr>)}</tbody></table></div>
 <p className="text-xs text-slate-600">Les pourcentages et moyennes sont calculés sur les élèves classés. Les promotions utilisent la série individuelle inscrite au dossier de l’élève, à défaut la série de sa classe. Une classe mixte peut figurer dans plusieurs promotions sans double comptage des élèves.</p>
 </>}
 </main>;
}
