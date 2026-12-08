import type { NextRequest } from "next/server";
import { cardJson,cardScope,requireCardOrigin,safeCardAsset,cardSignatureImages,cardStampImages } from "@/lib/server/school-cards";
import { CARD_SLOTS,type CardSlot } from "@/lib/school-cards";
import { readSchoolTeachingSignatories } from "@/lib/school-teaching-signatories";
import { productionJson,productionFailure } from "@/lib/server/production-nexa";
export const runtime="nodejs";
export const dynamic="force-dynamic";
function options(ctx:Exclude<Awaited<ReturnType<typeof cardScope>>,{error:unknown}>){
 const people=readSchoolTeachingSignatories(ctx.school.settings_json);
 return CARD_SLOTS.map(slot=>{
  const name=slot==="general"?ctx.school.head_name:people[slot]?.name;
  const signature=ctx.configuration.signatures?.[slot],stamp=ctx.configuration.stamps?.[slot];
  return {slot,name:name||"",eligible:!!(name&&ctx.configuration.automaticSignature&&signature&&stamp&&safeCardAsset(ctx.instId,signature)&&safeCardAsset(ctx.instId,stamp))};
 });
}
export async function GET(){
 try{
  const ctx=await cardScope(true);if("error" in ctx)return ctx.error;
  if(!ctx.canConfigure)return cardJson({error:"autorisation_insuffisante"},403);
  const current=await ctx.service.from("professional_card_settings").select("signature_slot,visual_revision").eq("institution_id",ctx.instId).maybeSingle();
  if(current.error)throw Error("configuration_professionnelle_indisponible");
  const slots=options(ctx);
  return cardJson({slots,revision:ctx.revision,approvedSlot:current.data?.visual_revision===ctx.revision&&slots.some(s=>s.slot===current.data?.signature_slot&&s.eligible)?current.data?.signature_slot??null:null});
 }catch(e){return productionFailure(e);}
}
export async function POST(req:NextRequest){
 if(!requireCardOrigin(req))return cardJson({error:"origine_invalide"},403);
 try{
  const ctx=await cardScope(true);if("error" in ctx)return ctx.error;
  if(!ctx.canConfigure)return cardJson({error:"autorisation_insuffisante"},403);
  const body=await productionJson(req,2048);
  if(body.revision!==ctx.revision||!options(ctx).some(s=>s.slot===body.slot&&s.eligible))return cardJson({error:"visuels_non_disponibles_ou_modifies"},409);
  const slot=body.slot as CardSlot;
  const [signature,stamp]=await Promise.all([cardSignatureImages(ctx,new Set([slot])),cardStampImages(ctx,new Set([slot]))]);
  if(!signature[slot]||!stamp[slot])return cardJson({error:"signature_et_cachet_requis"},409);
  const saved=await ctx.service.from("professional_card_settings").upsert({institution_id:ctx.instId,signature_slot:slot,visual_revision:ctx.revision,approved_by:ctx.user.id,approved_at:new Date().toISOString()},{onConflict:"institution_id"});
  if(saved.error)throw Error("validation_visuels_indisponible");
  return cardJson({approvedSlot:slot});
 }catch(e){return productionFailure(e);}
}
