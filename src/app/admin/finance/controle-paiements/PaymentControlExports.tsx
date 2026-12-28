"use client";

import { useState } from "react";
import { FileSpreadsheet, Printer } from "lucide-react";
import { CONTROL_STATUS_LABELS, type ControlRow, type ControlSummary } from "@/lib/finance/payment-control";

type Props={institution:string;year:string;scope:string;classLabel:string;rubric:string;status:string;search:string;rows:ControlRow[];summary:ControlSummary;optional:boolean};
const money=(n:number)=>n.toLocaleString("fr-FR")+" F";
const generated=()=>new Date().toLocaleString("fr-FR",{timeZone:"Africa/Abidjan"});
const escapeHtml=(v:unknown)=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]||c));
const note=(optional:boolean)=>"Ces données reflètent les paiements enregistrés et ne prouvent pas l'absence d'un versement réel. "+(optional?"Option facultative : le tarif entre dans l'attendu au premier versement. ":"")+"Les élèves sans charge sont distingués des impayés.";
const meta=(p:Props):Array<[string,string|number]>=>[
  ["Établissement",p.institution],["Année scolaire",p.year],["Périmètre",p.scope],["Classe",p.classLabel],["Rubrique",p.rubric],["Statut",p.status],["Recherche",p.search||"—"],["Généré le",generated()],["Nombre d'élèves",p.summary.total],
  ["Avec paiement enregistré",p.summary.withPayment],["Soldés",p.summary.settled],["Partiels",p.summary.partial],["Aucun paiement enregistré",p.summary.none],["Aucune charge enregistrée",p.summary.no_charge],["Aucun montant dû",p.summary.no_amount],
  ["Total tarif (FCFA)",p.summary.tariff],["Total attendu (FCFA)",p.summary.expected],["Total payé (FCFA)",p.summary.paid],["Total reste dû (FCFA)",p.summary.due],["Note",note(p.optional)]
];
const header=["Matricule","Nom et prénoms","Classe","Inscription","Tarif (FCFA)","Attendu (FCFA)","Payé (FCFA)","Reste dû (FCFA)","Statut"];
const details=(rows:ControlRow[])=>rows.map(r=>[r.matricule,r.name,r.classLabel,r.active?"Active":"Hors effectif actif",r.charges?r.tariff:"—",r.expected,r.paid,r.due,CONTROL_STATUS_LABELS[r.status]]);

function documentHtml(p:Props) {
  const metadata=meta(p).slice(0,8).map(([k,v])=>`<div><strong>${escapeHtml(k)} :</strong> ${escapeHtml(v)}</div>`).join("");
  const summary=[["Élèves",p.summary.total],["Avec paiement",p.summary.withPayment],["Attendu",money(p.summary.expected)],["Payé",money(p.summary.paid)],["Reste dû",money(p.summary.due)]].map(([k,v])=>`<div class="metric"><span>${escapeHtml(k)}</span><strong>${escapeHtml(v)}</strong></div>`).join("");
  const body=details(p.rows).map(row=>"<tr>"+row.map((v,i)=>`<td class="${i>=4&&i<=7?"number":""}">${escapeHtml(typeof v==="number"?money(v):v)}</td>`).join("")+"</tr>").join("");
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Contrôle des paiements — ${escapeHtml(p.year)}</title><style>
  @page{size:A4 landscape;margin:10mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#0f172a;margin:0;font-size:10pt}header{border-bottom:2px solid #047857;padding:0 0 8px;margin-bottom:12px}h1{font-size:20pt;margin:4px 0}h2{font-size:13pt;margin:5px 0}.brand{color:#047857;text-transform:uppercase;font-size:9pt;font-weight:bold;letter-spacing:1px}.meta{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;font-size:9pt;color:#334155}.summary{display:grid;grid-template-columns:repeat(5,1fr);gap:6px;margin:10px 0}.metric{border:1px solid #cbd5e1;border-radius:8px;padding:8px}.metric span,.metric strong{display:block}.metric span{color:#475569;font-size:8pt}.metric strong{font-size:13pt;margin-top:4px}.status{font-size:9pt;color:#475569;margin:6px 0 10px}table{border-collapse:collapse;width:100%;font-size:9pt}th,td{border:1px solid #cbd5e1;padding:5px;text-align:left;vertical-align:top}th{background:#e2e8f0;text-transform:uppercase;font-size:8pt}.number{text-align:right;white-space:nowrap}thead{display:table-header-group}tr{break-inside:avoid;page-break-inside:avoid}footer{font-size:8pt;color:#475569;margin-top:10px;border-top:1px solid #cbd5e1;padding-top:6px}@media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
  </style></head><body><header><div class="brand">Mon Cahier — Gestion financière</div><h1>Contrôle des paiements</h1><h2>${escapeHtml(p.institution)}</h2><div class="meta">${metadata}</div></header><div class="summary">${summary}</div>
  <div class="status">Soldés : ${p.summary.settled} · Partiels : ${p.summary.partial} · Aucun paiement enregistré : ${p.summary.none} · Aucune charge : ${p.summary.no_charge} · Aucun montant dû : ${p.summary.no_amount}</div>
  <table><thead><tr>${header.map(h=>"<th>"+escapeHtml(h)+"</th>").join("")}</tr></thead><tbody>${body||'<tr><td colspan="9">Aucun élève correspondant aux filtres.</td></tr>'}</tbody></table><footer>${escapeHtml(note(p.optional))} — www.mon-cahier.com</footer></body></html>`;
}

export function PaymentControlExports(props:Props) {
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  async function exportExcel() {
    setBusy(true);setError("");
    try {
      const XLSX=await import("xlsx");
      const book=XLSX.utils.book_new();
      const summary=XLSX.utils.aoa_to_sheet([["Contrôle des paiements",""],...meta(props)]);
      summary["!cols"]=[{wch:35},{wch:100}];
      const list=XLSX.utils.aoa_to_sheet([header,...details(props.rows)]);
      list["!cols"]=[{wch:16},{wch:36},{wch:16},{wch:22},{wch:18},{wch:18},{wch:18},{wch:18},{wch:32}];
      XLSX.utils.book_append_sheet(book,summary,"Synthèse");
      XLSX.utils.book_append_sheet(book,list,"Élèves");
      XLSX.writeFile(book,"mon-cahier-controle-paiements-"+props.year.replace(/[^0-9A-Za-z-]/g,"-")+".xlsx");
    } catch { setError("L'export Excel a échoué. Réessayez."); }
    finally { setBusy(false); }
  }
  function printPdf() {
    setError("");
    const iframe=document.createElement("iframe");
    iframe.title="Impression du contrôle des paiements";
    Object.assign(iframe.style,{position:"fixed",left:"-10000px",top:"0",width:"1123px",height:"794px",border:"0"});
    iframe.onload=()=>{
      const w=iframe.contentWindow;
      if(!w){iframe.remove();setError("L'impression n'a pas pu être préparée.");return;}
      const cleanup=()=>iframe.remove();
      w.addEventListener("afterprint",cleanup,{once:true});
      window.setTimeout(()=>{try { w.focus();w.print(); } catch {cleanup();setError("Impossible d'ouvrir l'impression.");}},300);
      window.setTimeout(cleanup,120000);
    };
    iframe.srcdoc=documentHtml(props);
    document.body.appendChild(iframe);
  }
  return <div className="flex flex-wrap items-center gap-2">
    <button type="button" disabled={busy} onClick={exportExcel} className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-black text-emerald-800 disabled:opacity-60"><FileSpreadsheet className="h-4 w-4"/>{busy?"Export en cours…":"Excel"}</button>
    <button type="button" onClick={printPdf} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-black text-slate-800"><Printer className="h-4 w-4"/> Imprimer / PDF</button>
    {error&&<span role="alert" className="basis-full text-xs font-semibold text-rose-700">{error}</span>}
  </div>;
}
