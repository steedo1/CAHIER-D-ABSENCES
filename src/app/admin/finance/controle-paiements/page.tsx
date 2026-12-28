import Link from "next/link";
import { redirect } from "next/navigation";
import { ShieldCheck, ArrowLeft, Search, Users, ChevronLeft, ChevronRight, ClipboardList } from "lucide-react";
import { getFinanceAccessForCurrentUser } from "@/lib/finance-access";
import { optionalFeeCategoryIds } from "@/lib/finance/financial-situation";
import {
  buildControlRoster, getControlRubrics, indexControlCharges, controlRows, summarizeControlRows, filterControlRows,
  CONTROL_STATUS_LABELS, CONTROL_STATUS_FILTERS, UNASSIGNED_CONTROL_CLASS, type ControlStatus
} from "@/lib/finance/payment-control";
import { AcademicYearSelector, financeYearHref, getFinanceAcademicYearContext } from "../_shared/academic-year";
import { loadPaymentControlData } from "./load-payment-control";
import { PaymentControlExports } from "./PaymentControlExports";

export const dynamic = "force-dynamic";
const PATH="/admin/finance/controle-paiements";
const PAGE_SIZE=50;
const money=(n:number)=>n.toLocaleString("fr-FR")+" F";
const tones: Record<ControlStatus,string>={
  settled:"bg-emerald-50 text-emerald-800 ring-emerald-200",
  partial:"bg-amber-50 text-amber-900 ring-amber-200",
  none:"bg-slate-100 text-slate-700 ring-slate-200",
  no_charge:"bg-slate-50 text-slate-500 ring-slate-200",
  no_amount:"bg-sky-50 text-sky-800 ring-sky-200",
};
type Filters={academic_year?:string;scope?:string;class_id?:string;rubric_id?:string;status?:string;q?:string;page?:string};
const field="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500";

export default async function PaymentControlPage({searchParams}:{searchParams?:Promise<Filters>}) {
  const access=await getFinanceAccessForCurrentUser("full");
  if(!access.ok || !access.institutionId) redirect("/admin/finance/locked");
  const institutionId=access.institutionId;
  const params=(await searchParams)||{};
  const year=await getFinanceAcademicYearContext(institutionId,String(params.academic_year||""));
  if(!year.selectedAcademicYearId || !year.selectedAcademicYearCode) return (
    <section className="rounded-3xl border bg-white p-6">
      <h1 className="text-2xl font-black">Contrôle des paiements</h1>
      <p className="mt-2 text-slate-600">Aucune année scolaire n'est configurée.</p>
      <Link href="/admin/finance" className="mt-4 inline-block font-bold text-emerald-700">Retour à la finance</Link>
    </section>
  );
  const data=await loadPaymentControlData(institutionId,year.selectedAcademicYearId,year.selectedAcademicYearCode);
  const optionalIds=optionalFeeCategoryIds(institutionId,data.categories);
  const roster=buildControlRoster(data.students,data.classes,data.enrollments,data.charges);
  const activeCount=roster.filter(s=>s.active).length;
  const scope=params.scope==="annual" || params.scope==="active" ? params.scope : year.selectedAcademicYear?.is_current ? "active" : "annual";
  const scopeLabel=scope==="active"?"Inscriptions actives":"Année entière : inscrits et élèves avec écritures";
  const classOptions=[...data.classes];
  if(roster.some(p=>p.classId===UNASSIGNED_CONTROL_CLASS)) classOptions.push({id:UNASSIGNED_CONTROL_CLASS,label:"Classe non renseignée"});
  const classId=classOptions.some(c=>c.id===params.class_id)?String(params.class_id):"";
  const classLabel=classOptions.find(c=>c.id===classId)?.label||"Toutes les classes";
  const pupils=roster.filter(p=>(scope==="annual"||p.active)&&(!classId||p.classId===classId));
  const rubrics=getControlRubrics(data.categories,data.charges,optionalIds);
  const rubric=rubrics.find(r=>r.id===params.rubric_id)||rubrics[0];
  const index=indexControlCharges(data.charges);
  const summaries=rubrics.map(r=>({rubric:r,summary:summarizeControlRows(controlRows(pupils,index,r))}));
  const status=CONTROL_STATUS_FILTERS.some(s=>s.id===params.status)?String(params.status):"all";
  const statusLabel=CONTROL_STATUS_FILTERS.find(s=>s.id===status)?.name||"Tous les statuts";
  const q=String(params.q||"").slice(0,150);
  const selectedRows=rubric?controlRows(pupils,index,rubric):[];
  const filtered=filterControlRows(selectedRows,status,q);
  const resultSummary=summarizeControlRows(filtered);
  const pages=Math.max(1,Math.ceil(filtered.length/PAGE_SIZE));
  const requestedPage=Number.parseInt(String(params.page||"1"),10);
  const page=Math.max(1,Math.min(pages,Number.isFinite(requestedPage)?requestedPage:1));
  const visible=filtered.slice((page-1)*PAGE_SIZE,page*PAGE_SIZE);
  const href=(overrides:Record<string,string|number>={})=>{
    const pairs:Record<string,string|number>={academic_year:year.selectedAcademicYearCode,scope,class_id:classId,rubric_id:rubric?.id||"",status,q,...overrides};
    return PATH+"?"+new URLSearchParams(Object.entries(pairs).filter(([,v])=>v!=="").map(([k,v])=>[k,String(v)])).toString();
  };
  return <div className="space-y-6">
    <section className="overflow-hidden rounded-[28px] border border-slate-200 bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 p-6 text-white shadow-xl">
      <Link href={financeYearHref("/admin/finance",year.selectedAcademicYearCode)} className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-100 hover:text-white"><ArrowLeft className="h-4 w-4"/> Gestion financière</Link>
      <div className="mt-4 flex items-center gap-3">
        <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/10 text-emerald-100"><ShieldCheck className="h-7 w-7"/></div>
        <div><h1 className="text-2xl font-black tracking-tight sm:text-3xl">Contrôle des paiements</h1><p className="text-sm text-slate-200">{data.institutionName} · {year.selectedAcademicYearLabel}</p></div>
      </div>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-200">Vérifiez les paiements enregistrés par élève, par classe et par rubrique. Aucun encaissement ni aucune dette ne sont modifiés.</p>
    </section>
    <AcademicYearSelector academicYears={year.academicYears} selectedAcademicYearCode={year.selectedAcademicYearCode} currentPath={PATH} hiddenParams={{scope,class_id:classId,rubric_id:rubric?.id,status,q}}/>
    <section className="rounded-[28px] border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <form method="GET" action={PATH} className="grid items-end gap-3 md:grid-cols-2 xl:grid-cols-4">
        <input type="hidden" name="academic_year" value={year.selectedAcademicYearCode}/>
        <input type="hidden" name="rubric_id" value={rubric?.id||""}/>
        <input type="hidden" name="status" value={status}/>
        <input type="hidden" name="q" value={q}/>
        <label className="block text-sm font-bold text-slate-700 md:col-span-1 xl:col-span-2">Périmètre
          <select name="scope" defaultValue={scope} className={field+" mt-1"}>
            <option value="active">Inscriptions actives ({activeCount})</option>
            <option value="annual">Année entière ({roster.length})</option>
          </select>
        </label>
        <label className="block text-sm font-bold text-slate-700">Classe
          <select name="class_id" defaultValue={classId} className={field+" mt-1"}>
            <option value="">Toutes les classes</option>
            {classOptions.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </label>
        <button type="submit" className="rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-black text-white hover:bg-emerald-800">Appliquer</button>
      </form>
      <div className="mt-3 flex items-center gap-2 text-sm text-slate-600"><Users className="h-4 w-4 text-emerald-700"/><strong className="text-slate-900">{pupils.length}</strong> élèves uniques · {classLabel}</div>
    </section>
    <section className="space-y-3">
      <div><h2 className="text-lg font-black text-slate-900">Situation par rubrique</h2><p className="text-sm text-slate-600">Effectifs sans doublons. Sélectionnez une rubrique ou un statut pour afficher la liste nominative.</p></div>
      {summaries.length===0?<p className="rounded-2xl border bg-white p-5 text-sm text-slate-600">Aucune rubrique enregistrée pour cette année.</p>:
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {summaries.map(({rubric:r,summary:s})=><article key={r.id} className={"rounded-3xl border bg-white p-4 shadow-sm "+(r.id===rubric?.id?"border-emerald-500 ring-1 ring-emerald-200":"border-slate-200")}>
          <div className="flex justify-between gap-2"><Link href={href({rubric_id:r.id,status:"all",q:"",page:1})+"#liste-paiements"} className="font-black text-lg text-slate-900 hover:text-emerald-700">{r.name}</Link>{r.optional&&<span className="h-fit shrink-0 rounded-full bg-sky-50 px-2 py-1 text-[10px] font-bold text-sky-700">Facultatif</span>}</div>
          <Link href={href({rubric_id:r.id,status:"with_payment",q:"",page:1})+"#liste-paiements"} className="mt-3 block rounded-2xl bg-emerald-50 p-3 text-emerald-900 hover:bg-emerald-100"><span className="text-xs font-bold">Avec paiement enregistré</span><div className="mt-1 text-2xl font-black tabular-nums">{s.withPayment} <span className="text-sm font-medium">/ {s.total-s.no_charge} avec charge</span></div></Link>
          <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
            <span className="bg-emerald-500" style={{width:s.total?s.settled/s.total*100+"%":"0%"}}/><span className="bg-amber-400" style={{width:s.total?s.partial/s.total*100+"%":"0%"}}/><span className="bg-slate-400" style={{width:s.total?s.none/s.total*100+"%":"0%"}}/><span className="bg-sky-400" style={{width:s.total?s.no_amount/s.total*100+"%":"0%"}}/>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {(["settled","partial","none","no_charge","no_amount"] as const).map(st=><Link key={st} href={href({rubric_id:r.id,status:st,q:"",page:1})+"#liste-paiements"} className={"rounded-xl p-2 ring-1 "+tones[st]+" hover:brightness-95"}><div className="text-lg font-black tabular-nums">{s[st]}</div><div className="text-[11px] font-semibold leading-tight">{CONTROL_STATUS_LABELS[st]}</div></Link>)}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3"><div><div className="text-xs text-slate-500">Payé enregistré</div><div className="font-black text-emerald-700">{money(s.paid)}</div></div><div><div className="text-xs text-slate-500">Reste dû</div><div className="font-black text-rose-700">{money(s.due)}</div></div></div>
        </article>)}
      </div>}
    </section>
    <section id="liste-paiements" className="scroll-mt-24 rounded-[28px] border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2"><ClipboardList className="h-5 w-5 text-emerald-700"/><h2 className="text-lg font-black text-slate-900">Liste nominative</h2></div>
        <PaymentControlExports institution={data.institutionName} year={year.selectedAcademicYearCode} scope={scopeLabel} classLabel={classLabel} rubric={rubric?.name||"Aucune rubrique"} status={statusLabel} search={q} rows={filtered} summary={resultSummary} optional={rubric?.optional===true}/>
      </div>
      <form action={PATH} method="GET" className="mt-4 grid items-end gap-3 md:grid-cols-2 xl:grid-cols-4">
        <input type="hidden" name="academic_year" value={year.selectedAcademicYearCode}/><input type="hidden" name="scope" value={scope}/><input type="hidden" name="class_id" value={classId}/>
        <label className="block text-sm font-bold text-slate-700">Rubrique<select name="rubric_id" defaultValue={rubric?.id||""} className={field+" mt-1"}>{rubrics.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
        <label className="block text-sm font-bold text-slate-700">Statut<select name="status" defaultValue={status} className={field+" mt-1"}>{CONTROL_STATUS_FILTERS.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <label className="block text-sm font-bold text-slate-700">Élève ou matricule<input name="q" maxLength={150} defaultValue={q} placeholder="Rechercher…" className={field+" mt-1"}/></label>
        <button type="submit" className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-black text-white"><Search className="h-4 w-4"/> Filtrer</button>
      </form>
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 rounded-2xl bg-slate-50 p-3 text-sm text-slate-600"><span><strong className="text-slate-900">{filtered.length}</strong> élève(s) · {rubric?.name||"—"}</span><span>Attendu : <strong>{money(resultSummary.expected)}</strong></span><span>Payé : <strong className="text-emerald-700">{money(resultSummary.paid)}</strong></span><span>Reste dû : <strong className="text-rose-700">{money(resultSummary.due)}</strong></span></div>
      <div className="mt-4 overflow-x-auto rounded-2xl border border-slate-200">
        <table className="w-full min-w-[820px] text-left text-sm">
          <thead className="bg-slate-50 text-xs font-bold uppercase text-slate-600"><tr><th className="px-3 py-3">Élève</th><th className="px-3 py-3">Classe</th><th className="px-3 py-3 text-right">Tarif</th><th className="px-3 py-3 text-right">Attendu</th><th className="px-3 py-3 text-right">Payé</th><th className="px-3 py-3 text-right">Reste dû</th><th className="px-3 py-3">Statut</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {visible.map(r=><tr key={r.id} className="hover:bg-slate-50">
              <td className="px-3 py-3"><div className="font-bold text-slate-900">{r.name}</div><div className="mt-0.5 text-xs text-slate-500">{r.matricule}{!r.active&&" · Hors effectif actif"}</div></td>
              <td className="px-3 py-3 font-medium">{r.classLabel}</td>
              <td className="whitespace-nowrap px-3 py-3 text-right">{r.charges?money(r.tariff):"—"}</td><td className="whitespace-nowrap px-3 py-3 text-right">{money(r.expected)}</td><td className="whitespace-nowrap px-3 py-3 text-right font-bold text-emerald-700">{money(r.paid)}</td><td className="whitespace-nowrap px-3 py-3 text-right font-bold text-rose-700">{money(r.due)}</td>
              <td className="px-3 py-3"><span className={"inline-block rounded-lg px-2 py-1 text-xs font-semibold ring-1 "+tones[r.status]}>{CONTROL_STATUS_LABELS[r.status]}</span></td>
            </tr>)}
            {!visible.length&&<tr><td colSpan={7} className="p-8 text-center text-slate-500">Aucun élève ne correspond aux filtres.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
        <span>{filtered.length?((page-1)*PAGE_SIZE+1)+"–"+Math.min(page*PAGE_SIZE,filtered.length):"0"} sur {filtered.length} · Page {page}/{pages}</span>
        <div className="flex gap-2">
          {page>1&&<Link href={href({page:page-1})+"#liste-paiements"} className="inline-flex items-center gap-1 rounded-xl border px-3 py-2 font-bold"><ChevronLeft className="h-4 w-4"/> Précédent</Link>}
          {page<pages&&<Link href={href({page:page+1})+"#liste-paiements"} className="inline-flex items-center gap-1 rounded-xl border px-3 py-2 font-bold">Suivant <ChevronRight className="h-4 w-4"/></Link>}
        </div>
      </div>
    </section>
    <aside className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm leading-relaxed text-amber-950">
      <strong>Contrôle à partir des paiements enregistrés.</strong> Une absence de paiement enregistré ne prouve pas qu'un parent n'a pas payé. Rapprochez ces listes des justificatifs de paiement, relevés bancaires ou listes de distribution et de présence. {optionalIds.size>0&&"Le kit livre et le renforcement restent facultatifs : le tarif est visible, mais aucun montant n'est attendu sans premier versement."} Les lignes sans charge ne sont pas classées comme impayées. L'année entière comprend aussi les élèves sortis ou transférés ayant des inscriptions ou écritures sur l'année.
    </aside>
  </div>;
}
