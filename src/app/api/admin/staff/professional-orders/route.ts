import type {NextRequest} from "next/server";
import {cardScope,cardJson,requireCardOrigin,readCardYears,isCardYearValid} from "@/lib/server/school-cards";
import {productionJson,productionFailure,studentSelection,isYear} from "@/lib/server/production-nexa";
import {loadProfessionalRoster} from "@/lib/server/professional-card-roster";
import {PROFESSIONAL_ORDER_FIELDS,orderDigest} from "@/lib/server/professional-card-orders";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(req:NextRequest){
 try{
  const ctx=await cardScope(true);if("error" in ctx)return ctx.error;
  if(!ctx.canConfigure)return cardJson({error:"autorisation_insuffisante"},403);
  const years=await readCardYears(ctx.service,ctx.instId), year=req.nextUrl.searchParams.get("year")||years.find(y=>y.is_current)?.code;
  if(!isYear(year)||!years.some(y=>y.code===year))return cardJson({error:"annee_invalide"},400);
  const [items,orders]=await Promise.all([loadProfessionalRoster(ctx),ctx.service.from("nexa_professional_orders").select(PROFESSIONAL_ORDER_FIELDS).eq("institution_id",ctx.instId).eq("academic_year",year).order("created_at",{ascending:false}).limit(100)]);
  if(orders.error)throw Error("commandes_indisponibles");
  return cardJson({items,orders:orders.data,years,year});
 }catch(e){return productionFailure(e);}
}
export async function POST(req:NextRequest){
 if(!requireCardOrigin(req))return cardJson({error:"origine_invalide"},403);
 try{
  const ctx=await cardScope(true);if("error" in ctx)return ctx.error;
  if(!ctx.canConfigure||!ctx.configuration.enabled)return cardJson({error:"autorisation_insuffisante"},403);
  const body=await productionJson(req,8192),ids=studentSelection(body.ids,10);
  const years=await readCardYears(ctx.service,ctx.instId),year=years.find(y=>y.code===body.year);
  if(!year||!isCardYearValid(year))return cardJson({error:"annee_non_active_ou_expiree"},409);
  const items=await loadProfessionalRoster(ctx,ids);
  if(items.length!==ids.length)return cardJson({error:"personnel_hors_perimetre"},403);
  if(items.some(p=>!p.name||!p.matricule||!p.functionLabel))return cardJson({error:"Completer les fiches professionnelles sélectionnées."},409);
  const digest=orderDigest(ids), filter=()=>ctx.service.from("nexa_professional_orders").select(PROFESSIONAL_ORDER_FIELDS).eq("institution_id",ctx.instId).eq("academic_year",year.code).eq("selection_digest",digest).eq("status","pending").maybeSingle();
  const prior=await filter();if(prior.error)throw Error("commandes_indisponibles");if(prior.data)return cardJson({order:prior.data});
  const saved=await ctx.service.from("nexa_professional_orders").insert({institution_id:ctx.instId,academic_year:year.code,submitted_by:ctx.user.id,profile_ids:ids,selection_digest:digest}).select(PROFESSIONAL_ORDER_FIELDS).single();
  if(saved.error){const retry=await filter();if(retry.data)return cardJson({order:retry.data});throw Error("commande_indisponible");}
  return cardJson({order:saved.data},201);
 }catch(e){return productionFailure(e);}
}
