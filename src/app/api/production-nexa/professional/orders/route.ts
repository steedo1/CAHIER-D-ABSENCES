import type {NextRequest} from "next/server";
import {cardJson,requireCardOrigin} from "@/lib/server/school-cards";
import {productionAccess,productionSchool,productionFailure,productionJson,isYear,isUuid,canProduce} from "@/lib/server/production-nexa";
import {PROFESSIONAL_ORDER_FIELDS,sameProfessionalSelection} from "@/lib/server/professional-card-orders";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(req:NextRequest){
 try{
  const access=await productionAccess();if("error" in access)return access.error;
  const ctx=await productionSchool(access,req.nextUrl.searchParams.get("school"),"cards.read");if("error" in ctx)return ctx.error;
  const year=req.nextUrl.searchParams.get("year");if(!isYear(year))return cardJson({error:"annee_invalide"},400);
  const result=await ctx.service.from("nexa_professional_orders").select(PROFESSIONAL_ORDER_FIELDS).eq("institution_id",ctx.instId).eq("academic_year",year).order("created_at",{ascending:false}).limit(100);
  if(result.error)throw Error("commandes_indisponibles");
  return cardJson({orders:result.data,canOrder:canProduce(access,"cards.orders",ctx.instId)});
 }catch(e){return productionFailure(e);}
}
export async function POST(req:NextRequest){
 if(!requireCardOrigin(req))return cardJson({error:"origine_invalide"},403);
 try{
  const access=await productionAccess();if("error" in access)return access.error;
  const body=await productionJson(req,4096);
  if(!isUuid(body.orderId)||!isUuid(body.archiveId)||!isYear(body.year))return cardJson({error:"demande_invalide"},400);
  const ctx=await productionSchool(access,body.school,"cards.orders");if("error" in ctx)return ctx.error;
  const [order,archive]=await Promise.all([
   ctx.service.from("nexa_professional_orders").select(PROFESSIONAL_ORDER_FIELDS).eq("institution_id",ctx.instId).eq("academic_year",body.year).eq("id",body.orderId).maybeSingle(),
   ctx.service.from("nexa_professional_archives").select("id,cards,revoked_at").eq("institution_id",ctx.instId).eq("academic_year",body.year).eq("id",body.archiveId).maybeSingle()
  ]);
  if(order.error||archive.error)throw Error("commande_indisponible");
  if(!order.data||!archive.data||archive.data.revoked_at||!sameProfessionalSelection(order.data.profile_ids,Array.isArray(archive.data.cards)?archive.data.cards.map((p:{id:string})=>p.id):null))return cardJson({error:"archive_non_conforme_a_la_commande"},409);
  if(order.data.status==="completed"&&order.data.archive_id===body.archiveId)return cardJson({order:order.data});
  const updated=await ctx.service.from("nexa_professional_orders").update({status:"completed",archive_id:body.archiveId,completed_by:access.userId,completed_at:new Date().toISOString()}).eq("institution_id",ctx.instId).eq("id",body.orderId).eq("status","pending").select(PROFESSIONAL_ORDER_FIELDS).maybeSingle();
  if(updated.error)throw Error("commande_indisponible");
  if(!updated.data)return cardJson({error:"commande_deja_modifiee"},409);
  return cardJson({order:updated.data});
 }catch(e){return productionFailure(e);}
}
