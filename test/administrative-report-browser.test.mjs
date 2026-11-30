import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { buildSchoolAdministrationReport, reportTable } from "../src/lib/school-administration-print.ts";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const { PDFParse } = require("pdf-parse");
const institution={institution_name:"EPC Markaz At-Talim Al-Islami de Dimbokro",institution_code:"E020684",institution_region:"DIMBOKRO",ministry_name:"MINISTÈRE DE L’ÉDUCATION NATIONALE ET DE L’ALPHABÉTISATION"};
test("EPC age summary and teacher directory print on one A4 sheet from mobile",async()=>{
 const browser=await chromium.launch({headless:true,args:["--no-sandbox","--disable-gpu"]});
 try{
  const page=await browser.newPage({viewport:{width:390,height:840}});
  const ageRows=["CP1","CP2","CE1","CE2","CM1","CM2","ENSEMBLE"].flatMap(level=>["Filles","Garçons","TOTAL"].map(sex=>[level+" — Français",sex,0,2,3,4,5,6,7,1,28]));
  const teachers=(n)=>Array.from({length:n},(_,i)=>[i+1,"ENSEIGNANT FICTIF "+String(i+1).padStart(2,"0"),"CE1 — Arabe · CM1 — Arabe · CM2 — Arabe","Mathématiques · Lecture · Titulaire de classe"]);
  const table=(n)=>'<div class="teacher">'+reportTable(["N°","Nom et prénoms","Classes","Disciplines / fonction"],teachers(n))+'</div>';
  for(const [name,body,landscape] of [
    ["Effectifs par classe et tranche d’âge",reportTable(["Classe","Sexe","0–5 ans","6–7 ans","8–9 ans","10–11 ans","12–13 ans","14–15 ans","16+ ans","Âge NR","Total"],ageRows,[2,5,8,11,14,17,20]),true],
    ["Liste nominative des enseignants","<h2>Français — 6 enseignants</h2>"+table(6)+"<h2>Arabe — 12 enseignants</h2>"+table(12),false],
  ]){
   await page.setContent(buildSchoolAdministrationReport({institution,title:name,year:"2026-2027",scope:"Primaire · Enseignement sélectionné",body:'<div class="summary">Effectifs du périmètre</div>'+body,note:"Les données ci-dessus sont fictives. Les dates non renseignées restent distinctes. Le document utilise le format administratif de l’établissement.",landscape,compact:true},"https://example.invalid"));
   const pdf=await page.pdf({preferCSSPageSize:true,printBackground:true});
   const parser=new PDFParse({data:pdf});let result;
   try{result=await parser.getText();}finally{await parser.destroy();}
   assert.equal(result.pages.length,1,name+" doit tenir sur une seule page A4");
   assert.match(result.text,/Signature et cachet/);
   assert.match(result.text,landscape?/ENSEMBLE/:/ENSEIGNANT FICTIF 12/);
   const box=pdf.toString("latin1").match(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/);
   assert.ok(box);const w=Number(box[1]),h=Number(box[2]);
   assert.ok(Math.abs(w-(landscape?842:595))<4&&Math.abs(h-(landscape?595:842))<4,name+" format A4");
  }
 }finally{await browser.close();}
});
