import { redirect } from "next/navigation";
import Link from "next/link";
import { getSupabaseServerClient } from "@/lib/supabase-server";
import { getSupabaseServiceClient } from "@/lib/supabaseAdmin";
import { requireInstitutionRole } from "@/lib/auth/server-context";
import { parseSchoolCyclesSettings } from "@/lib/school-cycles";
import { isBilingualSchool } from "@/lib/school-student-programs";
import { readDespsEnrollmentPages } from "@/lib/desps-export";
import QuarterlyReportClient from "./QuarterlyReportClient";
export const dynamic="force-dynamic";
export default async function QuarterlyReportPage(){
 const supabase=await getSupabaseServerClient(),service=getSupabaseServiceClient();
 const ctx=await requireInstitutionRole(supabase,service,["admin","super_admin","file_correspondent"]);
 if("error" in ctx)redirect(ctx.error==="unauthorized"?"/login":"/admin/dashboard");
 const {data:school,error}=await service.from("institutions").select("settings_json").eq("id",ctx.instId).maybeSingle();
 if(error||!school)return <p role="alert">Impossible de vérifier l’établissement.</p>;
 if(isBilingualSchool(parseSchoolCyclesSettings(school.settings_json)))return <main className="mx-auto max-w-3xl space-y-4 p-4"><h1 className="text-2xl font-bold">Rapport trimestriel</h1><section className="rounded-2xl border bg-white p-5"><h2 className="font-bold">Établissement franco-arabe</h2><p className="mt-2 text-sm text-slate-600">Les résultats français et arabes sont distincts. Le canevas administratif transmis ne prévoit pas cette distinction. En attendant un modèle adapté, utilisez les rapports scolaires existants.</p><Link href="/admin/notes/rapports-scolaires" className="mt-4 inline-flex rounded-xl bg-slate-900 px-4 py-2.5 text-white font-semibold">Ouvrir les rapports scolaires</Link></section></main>;
 const rows=await readDespsEnrollmentPages((from,to)=>service.from("classes").select("id,academic_year").eq("institution_id",ctx.instId).order("id").range(from,to));
 const years=Array.from(new Set(rows.map(r=>String(r.academic_year||"")).filter(Boolean))).sort().reverse();
 return <QuarterlyReportClient years={years}/>;
}
