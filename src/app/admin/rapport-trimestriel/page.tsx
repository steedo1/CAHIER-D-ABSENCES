import { redirect } from "next/navigation";
import { getSupabaseServerClient } from "@/lib/supabase-server";
import QuarterlyReportClient from "./QuarterlyReportClient";
export const dynamic = "force-dynamic";
export default async function QuarterlyReportPage() {
 const supabase=await getSupabaseServerClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user) redirect("/login");
 const {data:role}=await supabase.from("user_roles").select("institution_id,role").eq("profile_id",user.id).in("role",["admin","super_admin"]).limit(1).maybeSingle();
 if(!role?.institution_id) redirect("/admin/dashboard");
 const {data:periods,error}=await supabase.from("grade_periods").select("id,academic_year,label,short_label,code,start_date,end_date").eq("institution_id",role.institution_id).order("start_date",{ascending:false});
 if(error) return <p role="alert">Impossible de charger les périodes.</p>;
 return <QuarterlyReportClient periods={(periods||[]).map(p=>({id:String(p.id),year:String(p.academic_year||""),label:String(p.label||p.short_label||p.code||"Période"),start:String(p.start_date||""),end:String(p.end_date||"")})).filter(p=>p.year)}/>;
}
