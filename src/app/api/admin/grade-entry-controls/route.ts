import { NextRequest, NextResponse } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase-server";
import { getSupabaseServiceClient } from "@/lib/supabaseAdmin";
import { requireInstitutionRole } from "@/lib/auth/server-context";
import { isTrustedAppOrigin } from "@/lib/request-origin";
import { withGradeEntryStates } from "@/lib/server/grade-entry-controls";
export const dynamic="force-dynamic";
export const runtime="nodejs";
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
const yearPattern=/^\d{4}-\d{4}$/;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function context(){
  const srv=getSupabaseServiceClient();
  const access=await requireInstitutionRole(await getSupabaseServerClient(),srv,["admin","super_admin"] as const);
  return {srv,access};
}
export async function GET(req:NextRequest){
  try{
    const {srv,access}=await context();
    if("error" in access)return json({error:"Accès non autorisé."},403);
    const year=req.nextUrl.searchParams.get("academic_year")||"";
    if(!yearPattern.test(year))return json({error:"Année scolaire invalide."},400);
    const {data,error}=await srv.from("grade_periods").select("id,label,code,display_code,start_date,end_date,is_active,scope_type,education_type,formation_code,order_index")
      .eq("institution_id",access.instId).eq("academic_year",year).order("formation_code",{ascending:true,nullsFirst:true}).order("order_index",{ascending:true});
    if(error)throw error;
    return json({items:await withGradeEntryStates(srv,data||[])});
  }catch{return json({error:"Gestion de la saisie indisponible."},503);}
}
export async function POST(req:NextRequest){
  if(!isTrustedAppOrigin(req))return json({error:"Origine non autorisée."},403);
  try{
    const {srv,access}=await context();
    if("error" in access)return json({error:"Accès non autorisé."},403);
    const body=await req.json().catch(()=>null);
    if(!body||typeof body.period_id!=="string"||!uuid.test(body.period_id)||!yearPattern.test(String(body.academic_year||""))||!["auto","open","closed"].includes(body.state))return json({error:"Paramètres invalides."},400);
    const {data:period,error}=await srv.from("grade_periods").select("id,is_active,academic_year")
      .eq("institution_id",access.instId).eq("academic_year",body.academic_year).eq("id",body.period_id).maybeSingle();
    if(error)throw error;
    if(!period)return json({error:"Période introuvable."},404);
    if(period.is_active===false&&body.state==="open")return json({error:"Activez d’abord cette période."},409);
    const result=await srv.from("grade_entry_controls").upsert({period_id:period.id,state:body.state,updated_by:access.user.id,updated_at:new Date().toISOString()},{onConflict:"period_id"}).select("period_id,state").single();
    if(result.error)throw result.error;
    return json({ok:true,item:result.data});
  }catch{return json({error:"Modification impossible."},503);}
}
