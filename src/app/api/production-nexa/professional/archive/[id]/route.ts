import type { NextRequest } from "next/server";
import { cardJson,requireCardOrigin } from "@/lib/server/school-cards";
import { productionAccess, productionFailure, canProduce,isUuid } from "@/lib/server/production-nexa";
import { PROFESSIONAL_BUCKET } from "@/lib/server/professional-card-issuance";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(req:NextRequest,{params}:{params:Promise<{id:string}>}){
 if(!requireCardOrigin(req))return cardJson({error:"origine_invalide"},403);
 try{
  const access=await productionAccess();if("error" in access)return access.error;
  const {id}=await params,school=req.nextUrl.searchParams.get("school");
  if(!isUuid(school)||!isUuid(id))return cardJson({error:"archive_invalide"},400);
  if(!canProduce(access,"cards.download",school))return cardJson({error:"telechargement_non_autorise"},403);
  const row=await access.service.from("nexa_professional_archives").select("id,academic_year,object_path,revoked_at").eq("institution_id",school).eq("id",id).maybeSingle();
  if(row.error)throw Error("archive_indisponible");
  if(!row.data||row.data.revoked_at)return cardJson({error:"archive_introuvable_ou_retiree"},404);
  const expected=school+"/"+row.data.academic_year+"/"+id+".pdf";
  if(row.data.object_path!==expected)throw Error("archive_invalide");
  const download=await access.service.storage.from(PROFESSIONAL_BUCKET).download(expected).asStream();
  if(download.error||!download.data)throw Error("pdf_indisponible");
  const logged=await access.service.from("nexa_professional_downloads").insert({archive_id:id,institution_id:school,actor_id:access.userId});
  if(logged.error){await download.data.cancel();throw Error("journal_indisponible");}
  return new Response(download.data,{headers:{"Content-Type":"application/pdf","Content-Disposition":"attachment; filename=\"Cartes-professionnelles-"+row.data.academic_year+"-"+id.slice(0,8)+".pdf\"","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"}});
 }catch(e){return productionFailure(e);}
}
