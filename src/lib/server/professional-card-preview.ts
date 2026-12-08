import PDFDocument from "pdfkit";
import { PDFParse } from "pdf-parse";
import sharp from "sharp";
import { renderProfessionalCardPages, professionalCardWarnings, type ProfessionalCard, type ProfessionalCardAssets } from "@/lib/professional-card-pdf";
import type { CardScope } from "./school-cards";
import { previewSource, lowResImage } from "./school-card-preview";
import { professionalVisuals } from "./professional-card-issuance";

let running=0;
export async function protectedProfessionalPreview(ctx:CardScope,card:ProfessionalCard){
  if(running>=2)throw Error("apercu_occupe_reessayer");
  running++;
  try{
    const portrait=await ctx.service.storage.from("staff-photos").download(ctx.instId+"/"+card.id+"/portrait.jpg");
    const bytes=portrait.data && portrait.data.size<=5*1024*1024 ? Buffer.from(await portrait.data.arrayBuffer()) : undefined;
    const trusted=[process.env.SUPABASE_URL,process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SCHOOL_CARD_PUBLIC_ORIGIN];
    const [photo,logo,visuals]=await Promise.all([
      lowResImage(Promise.resolve(bytes),120,160),
      lowResImage(previewSource(ctx.school.logo_url,trusted),150,150).catch(()=>undefined),
      professionalVisuals(ctx).catch(()=>({}))
    ]);
    // Only explicitly approved official visuals; always watermarked and rasterized. No QR code.
    // Preview is always rasterized and watermarked; no raw assets or vector PDF leave the server.
    const assets:ProfessionalCardAssets={portrait:photo,logo,...visuals};
    const doc=new PDFDocument({autoFirstPage:false,margin:0});
    const chunks:Buffer[]=[];
    const pdf=new Promise<Buffer>((resolve,reject)=>{
      doc.on("data",chunk=>chunks.push(chunk));doc.on("error",reject);doc.on("end",()=>resolve(Buffer.concat(chunks)));
    });
    renderProfessionalCardPages(doc,[card],ctx.school,new Map([[card.id,assets]]),{individual:true,preview:true});
    doc.end();
    const parser=new PDFParse({data:new Uint8Array(await pdf),useSystemFonts:false,isEvalSupported:false});
    try{
      const {pages}=await parser.getScreenshot({desiredWidth:480,imageDataUrl:false,imageBuffer:true});
      if(!pages[0])throw Error("apercu_incomplet");
      const jpeg=await sharp(pages[0].data).jpeg({quality:76}).toBuffer();
      return {front:"data:image/jpeg;base64,"+jpeg.toString("base64"),warnings:professionalCardWarnings(card,assets)};
    }finally{await parser.destroy();}
  }finally{running--;}
}
