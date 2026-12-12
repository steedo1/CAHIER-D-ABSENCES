import test from "node:test";
import assert from "node:assert/strict";
import { buildInspectionCompositionHtml, defaultInspectionComposition } from "../src/components/admin/InspectionCompositions";
const school={academicYear:"2026-2027",schoolName:"EPC Dimbokro",inspection:"IEPP DIMBOKRO",locality:"Dimbokro",dimbokro:true,ministry:"MEN"};
const event={code:"COMP1",label:"Composition",date:"2026-12-10",kind:"internal"};
const row={id:"1",name:"A & B <test>",matricule:"123",gender:"F",marks:[{score:25,scale:50},{score:30,scale:50},{score:10,scale:20},{score:20,scale:50}]};
const report={event,rows:[row],warnings:[],regionalDirection:"DIMBOKRO"};
test("fiche vierge nominative sans note ni résultat",()=>{
  const html=buildInspectionCompositionHtml(school,report,"1","DIMBOKRO",false,null);
  assert.match(html,/A &amp; B &lt;test&gt;/);
  assert.match(html,/10\/12\/2026/);
  assert.match(html,/<td>123<\/td>/);
  assert.doesNotMatch(html,/<td>25<\/td>/);
  assert.doesNotMatch(html,/Moyenne sur 10/);
});
test("fiche publiée : total des points et moyenne pondérée par les barèmes",()=>{
  const html=buildInspectionCompositionHtml(school,report,"1","DIMBOKRO",true,5);
  assert.match(html,/<td>25<\/td><td>30<\/td><td>10<\/td><td>20<\/td><td>85<\/td><td>5<\/td>/);
  assert.match(html,/100 %/);
});
test("notes incomplètes : pas de moyenne, d’absence ou d’admission déduite",()=>{
  const html=buildInspectionCompositionHtml(school,{...report,rows:[{...row,marks:[null,...row.marks.slice(1)]}]},"1","DIMBOKRO",true,5);
  assert.match(html,/Une note manquante n’est pas une absence/);
  assert.doesNotMatch(html,/100 %/);
  assert.doesNotMatch(html,/<td>85<\/td>/);
});

test("la fiche choisit la dernière composition passée plutôt qu'une composition future",()=>{
  const december={...event,kind:"official"};
  const february={...event,code:"COMP2",date:"2027-02-04",kind:"official"};
  const october={...event,code:"E_OCT",date:"2026-10-22"};
  assert.equal(defaultInspectionComposition([february,october,december],"2026-12-12"),"COMP1");
  assert.equal(defaultInspectionComposition([february,december],"2026-12-10"),"COMP1");
  assert.equal(defaultInspectionComposition([february,december],"2026-09-01"),"COMP1");
  assert.equal(defaultInspectionComposition([],"2026-12-12"),"");
});
