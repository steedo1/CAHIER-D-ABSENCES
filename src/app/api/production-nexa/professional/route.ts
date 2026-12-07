import type { NextRequest } from "next/server";
import { cardJson, readCardYears, requireCardOrigin } from "@/lib/server/school-cards";
import { productionAccess, productionSchool, productionFailure, productionJson, isUuid, isYear, canProduce } from "@/lib/server/production-nexa";
import { loadProfessionalRoster } from "@/lib/server/professional-card-roster";
import { protectedProfessionalPreview } from "@/lib/server/professional-card-preview";

export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(req:NextRequest){
  try{
    const access=await productionAccess();if("error" in access)return access.error;
    const ctx=await productionSchool(access,req.nextUrl.searchParams.get("school"),"cards.read");
    if("error" in ctx)return ctx.error;
    const [items,years]=await Promise.all([loadProfessionalRoster(ctx),readCardYears(ctx.service,ctx.instId)]);
    return cardJson({items,years,canGenerate:canProduce(access,"cards.generate",ctx.instId)});
  }catch(error){return productionFailure(error);}
}
export async function POST(req:NextRequest){
  if(!requireCardOrigin(req))return cardJson({error:"origine_invalide"},403);
  try{
    const access=await productionAccess();if("error" in access)return access.error;
    const body=await productionJson(req,4096);
    if(!isUuid(body.id)||!isYear(body.year))return cardJson({error:"selection_invalide"},400);
    const ctx=await productionSchool(access,body.school,"cards.read");if("error" in ctx)return ctx.error;
    if(!ctx.configuration.enabled)return cardJson({error:"cartes_suspendues"},403);
    const [items,years]=await Promise.all([loadProfessionalRoster(ctx,[body.id]),readCardYears(ctx.service,ctx.instId)]);
    if(items.length!==1)return cardJson({error:"personnel_hors_perimetre"},403);
    const year=years.find(row=>row.code===body.year);
    if(!year)return cardJson({error:"annee_invalide"},400);
    const today=new Date().toISOString().slice(0,10);
    const preview=await protectedProfessionalPreview(ctx,{...items[0],year:year.code,issuedOn:today,expiresOn:year.end_date||""});
    return cardJson(preview);
  }catch(error){return productionFailure(error);}
}
