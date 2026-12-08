import { createHash, randomBytes } from "node:crypto";
import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import { renderProfessionalCardPages, professionalCardWarnings, type ProfessionalCard, type ProfessionalCardAssets } from "@/lib/professional-card-pdf";
import { cardSignatureImages, cardStampImages, type CardScope } from "./school-cards";
import { lowResImage, previewSource } from "./school-card-preview";
import { readSchoolTeachingSignatories } from "@/lib/school-teaching-signatories";
import { ProductionError } from "./production-nexa";
import { loadProfessionalRoster } from "./professional-card-roster";
import type { CardSlot } from "@/lib/school-cards";

export const PROFESSIONAL_BUCKET="nexa-professional-cards";
export const MAX_PROFESSIONAL_BATCH=10;
export const professionalTokenHash=(token:string)=>createHash("sha256").update(token).digest("hex");
export const professionalRequestDigest=(year:string,format:string,ids:string[])=>professionalTokenHash(JSON.stringify([year,format,[...ids].sort()]));
export function publicArchive(row:any){
 return {id:row.id,academic_year:row.academic_year,format:row.format,created_at:row.created_at,revoked_at:row.revoked_at,
   cards:(row.cards||[]).map(({id,name,functionLabel,matricule,issuedOn,expiresOn}:ProfessionalCard)=>({id,name,functionLabel,matricule,issuedOn,expiresOn}))};
}
export async function professionalVisuals(ctx:CardScope){
 const {data,error}=await ctx.service.from("professional_card_settings").select("signature_slot,visual_revision").eq("institution_id",ctx.instId).maybeSingle();
 if(error)throw Error("configuration_professionnelle_indisponible");
 const slot=data?.signature_slot as CardSlot|undefined;
 if(!slot||!["general","french","arabic"].includes(slot)||data.visual_revision!==ctx.revision||!ctx.configuration.automaticSignature)
   throw new ProductionError("Faire valider les visuels professionnels par la direction.",409);
 const signatory=slot==="general"?ctx.school.head_name:readSchoolTeachingSignatories(ctx.school.settings_json)[slot]?.name;
 if(!signatory)throw new ProductionError("Responsable signataire non configuré.",409);
 const [signatures,stamps]=await Promise.all([cardSignatureImages(ctx,new Set([slot])),cardStampImages(ctx,new Set([slot]))]);
 if(!signatures[slot]||!stamps[slot])throw new ProductionError("Signature et cachet officiels requis.",409);
 return {signature:signatures[slot],stamp:stamps[slot]};
}
function verificationOrigin(){
 const url=new URL(process.env.SCHOOL_CARD_PUBLIC_ORIGIN||process.env.NEXT_PUBLIC_APP_URL||"");
 if(url.protocol!=="https:"||url.username||url.password||url.pathname!=="/"||url.search||url.hash)
   throw Error("origine_verification_professionnelle_invalide");
 return url.origin;
}
let generating=false;
export async function issueProfessionalBatch(ctx:CardScope,year:{code:string;end_date:string},ids:string[],format:"pvc"|"a4",requestId:string){
 const digest=professionalRequestDigest(year.code,format,ids);
 const prior=await ctx.service.from("nexa_professional_archives").select("*").eq("institution_id",ctx.instId).eq("id",requestId).maybeSingle();
 if(prior.error)throw Error("archive_professionnelle_indisponible");
 if(prior.data){
   if(prior.data.actor_id!==ctx.user.id||prior.data.request_digest!==digest)throw new ProductionError("Demande déjà utilisée.",409);
   return publicArchive(prior.data);
 }
 if(generating)throw new ProductionError("Une production est en cours. Réessayez.",503);
 generating=true;
 try{
  const [roster,visuals]=await Promise.all([loadProfessionalRoster(ctx,ids),professionalVisuals(ctx)]);
  if(roster.length!==ids.length)throw new ProductionError("Personnel hors périmètre.",403);
  const trusted=[process.env.SUPABASE_URL,process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SCHOOL_CARD_PUBLIC_ORIGIN];
  const logo=await lowResImage(previewSource(ctx.school.logo_url,trusted),400,400);
  const origin=verificationOrigin(), today=new Date().toISOString().slice(0,10);
  const assets=new Map<string,ProfessionalCardAssets>();
  const cards:Array<ProfessionalCard & {token_hash:string}>=[];
  for(const row of roster){
   const token=randomBytes(24).toString("base64url");
   const card={id:row.id,name:row.name,functionLabel:row.functionLabel,matricule:row.matricule,year:year.code,issuedOn:today,expiresOn:year.end_date,token_hash:professionalTokenHash(token)};
   const result=await ctx.service.storage.from("staff-photos").download(ctx.instId+"/"+row.id+"/portrait.jpg");
   const bytes=result.data&&result.data.size<=5*1024*1024?Buffer.from(await result.data.arrayBuffer()):undefined;
   const portrait=await lowResImage(Promise.resolve(bytes),350,445);
   const qr=await QRCode.toDataURL(origin+"/verifier-carte-professionnelle#"+token,{errorCorrectionLevel:"M",width:300,margin:4});
   const a={...visuals,logo,portrait,qr};
   const warnings=professionalCardWarnings(card,a);
   if(warnings.length)throw new ProductionError((row.name||"Personnel")+": "+warnings.join(" ; "),409);
   assets.set(row.id,a);cards.push(card);
  }
  const doc=new PDFDocument({autoFirstPage:false,margin:0,compress:true});
  const chunks:Buffer[]=[];
  const pdf=new Promise<Buffer>((resolve,reject)=>{
    doc.on("data",chunk=>chunks.push(chunk));doc.on("error",reject);doc.on("end",()=>resolve(Buffer.concat(chunks)));
  });
  renderProfessionalCardPages(doc,cards,ctx.school,assets,{individual:format==="pvc",preview:false});doc.end();
  const bytes=await pdf;
  if(bytes.length>12*1024*1024)throw new ProductionError("PDF trop volumineux.",413);
  const path=ctx.instId+"/"+year.code+"/"+requestId+".pdf";
  const storage=ctx.service.storage.from(PROFESSIONAL_BUCKET);
  const upload=await storage.upload(path,bytes,{contentType:"application/pdf",cacheControl:"0",upsert:false});
  if(upload.error){
    const retry=await ctx.service.from("nexa_professional_archives").select("*").eq("institution_id",ctx.instId).eq("id",requestId).maybeSingle();
    if(retry.data&&retry.data.actor_id===ctx.user.id&&retry.data.request_digest===digest)return publicArchive(retry.data);
    throw new ProductionError("Archivage interrompu ou demande déjà en cours. Vérifier les archives avant de réessayer.",409);
  }
  const saved=await ctx.service.from("nexa_professional_archives").insert({id:requestId,institution_id:ctx.instId,academic_year:year.code,actor_id:ctx.user.id,request_digest:digest,format,object_path:path,size_bytes:bytes.length,cards}).select("*").single();
  if(saved.error){
    // Never delete on ambiguous commit; reconcile private orphan objects during maintenance.
    const retry=await ctx.service.from("nexa_professional_archives").select("*").eq("institution_id",ctx.instId).eq("id",requestId).maybeSingle();
    if(retry.data&&retry.data.actor_id===ctx.user.id&&retry.data.request_digest===digest)return publicArchive(retry.data);
    throw Error("archivage_professionnel_indisponible");
  }
  return publicArchive(saved.data);
 }finally{generating=false;}
}
