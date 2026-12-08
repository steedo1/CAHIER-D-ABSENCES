import type { NextRequest } from "next/server";
import { cardJson, readCardYears, requireCardOrigin, isCardYearValid } from "@/lib/server/school-cards";
import { productionAccess, productionSchool, productionFailure, productionJson, studentSelection, isUuid, isYear, canProduce } from "@/lib/server/production-nexa";
import { issueProfessionalBatch, MAX_PROFESSIONAL_BATCH, publicArchive } from "@/lib/server/professional-card-issuance";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(req:NextRequest){
 try{
  const access=await productionAccess();if("error" in access)return access.error;
  const params=req.nextUrl.searchParams;
  const ctx=await productionSchool(access,params.get("school"),"cards.read");if("error" in ctx)return ctx.error;
  const year=params.get("year"),offset=Number(params.get("offset")||0);
  if(!isYear(year)||!Number.isInteger(offset)||offset<0||offset>50000)return cardJson({error:"demande_invalide"},400);
  const rows=await ctx.service.from("nexa_professional_archives").select("id,academic_year,format,version,created_at,revoked_at,cards")
    .eq("institution_id",ctx.instId).eq("academic_year",year).order("created_at",{ascending:false}).order("id").range(offset,offset+49);
  if(rows.error)throw Error("archives_professionnelles_indisponibles");
  return cardJson({archives:rows.data.map(publicArchive),nextOffset:rows.data.length===50?offset+50:null,canDownload:canProduce(access,"cards.download",ctx.instId)});
 }catch(e){return productionFailure(e);}
}
export async function POST(req:NextRequest){
 if(!requireCardOrigin(req))return cardJson({error:"origine_invalide"},403);
 try{
  const access=await productionAccess();if("error" in access)return access.error;
  const body=await productionJson(req,8192);
  if(!isYear(body.year)||!isUuid(body.requestId)||(body.format!=="pvc"&&body.format!=="a4"))return cardJson({error:"demande_invalide"},400);
  const ctx=await productionSchool(access,body.school,"cards.generate");if("error" in ctx)return ctx.error;
  if(!ctx.configuration.enabled)return cardJson({error:"cartes_suspendues"},403);
  const ids=studentSelection(body.ids,MAX_PROFESSIONAL_BATCH);
  const years=await readCardYears(ctx.service,ctx.instId);
  const year=years.find(row=>row.code===body.year);
  if(!year||!isCardYearValid(year))return cardJson({error:"annee_non_active_ou_expiree"},409);
  const archive=await issueProfessionalBatch(ctx,year,ids,body.format,body.requestId,body.regenerate===true);
  return cardJson({archive},201);
 }catch(e){return productionFailure(e);}
}
