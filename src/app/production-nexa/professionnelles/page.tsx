import Link from "next/link";
import { redirect } from "next/navigation";
import { productionAccess, canProduce } from "@/lib/server/production-nexa";
import ProfessionalWorkspace from "./workspace";
export const dynamic="force-dynamic";
export const metadata={title:"Cartes professionnelles — Production Nexa",robots:{index:false,follow:false}};
export default async function ProfessionalPage(){
  const access=await productionAccess();
  if("error" in access && access.error?.status===401)redirect("/login");
  return <main className="min-h-screen bg-slate-50 text-slate-900">
    <header className="bg-emerald-950 text-white"><div className="mx-auto max-w-7xl flex flex-wrap gap-4 items-center justify-between p-5">
      <div><p className="text-sm text-emerald-100">Production Nexa</p><h1 className="text-2xl font-bold">Cartes professionnelles</h1></div>
      <Link className="rounded-lg border border-emerald-300 px-3 py-2 text-sm" href="/production-nexa">Cartes scolaires</Link>
    </div></header>
    {"error" in access||!canProduce(access,"cards.read")?<p role="alert" className="p-5">Accès non autorisé.</p>:<ProfessionalWorkspace/>}
  </main>;
}
