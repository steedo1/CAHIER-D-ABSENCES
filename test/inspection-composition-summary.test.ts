import test from "node:test";
import assert from "node:assert/strict";
import { buildCompositionSummaryHtml, compositionCounts, inspectionCompositionSchoolName, type CompositionPupil } from "../src/lib/inspection-composition-summary";
import { buildInspectionCompositionHtml, defaultInspectionComposition } from "../src/components/admin/InspectionCompositions";

const pupils:CompositionPupil[]=[
  {id:"1",level:"CP1",gender:"G",applicable:true,composed:true,average:5},
  {id:"2",level:"CP1",gender:"F",applicable:true,composed:true,average:0},
  {id:"3",level:"CM2",gender:"F",applicable:true,composed:true,average:8},
  {id:"4",level:"CM2",gender:"M",applicable:true,composed:false,average:null},
];
test("le seuil inclut 5/10, zéro est une note, le taux global est pondéré par les présents",()=>{
  assert.deepEqual(compositionCounts(pupils,"G"),[2,1,1,0,100]);
  assert.deepEqual(compositionCounts(pupils,"F"),[2,2,1,1,50]);
  assert.deepEqual(compositionCounts(pupils,"T"),[4,3,2,1,200/3]);
});
test("les notes et présences indéterminées ne sont pas assimilées à des absences",()=>{
  const p:CompositionPupil={id:"5",level:"CP1",gender:"F",applicable:true,composed:null,average:null};
  assert.deepEqual(compositionCounts([p],"T"),[1,null,null,null,null]);
  assert.deepEqual(compositionCounts([{...p,composed:true}],"T"),[1,1,null,null,null]);
  assert.deepEqual(compositionCounts([{...p,applicable:false}],"T"),[1,null,null,null,null]);
  assert.deepEqual(compositionCounts([{...p,gender:""}],"G"),[0,null,null,null,null]);
});
const school={academicYear:"2026-2027",schoolName:"EPC Dimbokro",inspection:"IEPP DIMBOKRO",locality:"Dimbokro",dimbokro:true,ministry:"MEN"};
const event={code:"COMP1",label:"Composition",date:"2026-12-10",kind:"internal"};
test("le nom demandé est réservé aux deux fiches et non aux autres établissements",()=>{
  assert.equal(inspectionCompositionSchoolName("EPC Dimbokro"),"École Islamique Franco Arabe");
  assert.equal(inspectionCompositionSchoolName("EPV Les Étoiles"),"EPV Les Étoiles");
  const cm2=buildInspectionCompositionHtml(school,{event,rows:[],warnings:[],regionalDirection:"DIMBOKRO"},"1","DIMBOKRO",false,null);
  const report={event,pupils,track:"french" as const,warnings:[]};
  const summary=buildCompositionSummaryHtml(school,report,"1","DIMBOKRO");
  for(const html of [cm2,summary]){assert.match(html,/École Islamique Franco Arabe/);assert.doesNotMatch(html,/EPC Dimbokro/);}
  assert.match(summary,/A4 landscape/);
  assert.match(summary,/10\/12\/2026/);
  assert.match(summary,/66,67 %/);
  for(const level of ["CP1","CP2","CE1","CE2","CM1","CM2","TOTAL"])assert.match(summary,new RegExp(">"+level+"<"));
  assert.match(buildCompositionSummaryHtml({...school,schoolName:"EPV Les Étoiles",dimbokro:false},report,"1","YAMOUSSOUKRO"),/EPV Les Étoiles/);
});

test("le tableau statistique sélectionne la dernière composition passée du cursus",()=>{
  const events=[
    {...event,code:"COMP1",date:"2026-12-10",tracks:["french","arabic"]},
    {...event,code:"COMP2",date:"2027-02-04",tracks:["french","arabic"]},
    {...event,code:"INTERNAL_FR",date:"2026-12-11",tracks:["french"]},
  ];
  assert.equal(defaultInspectionComposition(events.filter(e=>e.tracks.includes("arabic")),"2026-12-12"),"COMP1");
  assert.equal(defaultInspectionComposition(events.filter(e=>e.tracks.includes("french")),"2026-12-12"),"INTERNAL_FR");
  assert.equal(defaultInspectionComposition(events.filter(e=>e.tracks.includes("arabic")),"2027-02-04"),"COMP2");
});

test("les résultats connus restent visibles malgré les statuts et moyennes indéterminés",()=>{
  const partial:CompositionPupil[]=[
    {id:"10",level:"CP2",gender:"M",applicable:true,composed:null,average:null},
    {id:"11",level:"CP2",gender:"M",applicable:true,composed:true,average:6},
    {id:"12",level:"CP2",gender:"M",applicable:true,composed:true,average:null},
    {id:"13",level:"CP2",gender:"",applicable:true,composed:true,average:4},
  ];
  assert.deepEqual(compositionCounts(partial,"G"),[3,2,1,0,100]);
  assert.deepEqual(compositionCounts(partial,"F"),[0,null,null,null,null]);
  assert.deepEqual(compositionCounts(partial,"T"),[4,3,1,1,50]);
  const html=buildCompositionSummaryHtml(school,{event,pupils:partial,track:"french",warnings:[]}, "1","DIMBOKRO");
  assert.match(html,/STATISTIQUES PARTIELLES/);
  assert.match(html,/1 statut\\(s\\) indéterminé\\(s\\)/);
  assert.match(html,/1 moyenne\\(s\\) indéterminée\\(s\\)/);
  assert.match(html,/note manquante n’est ni un zéro ni une absence/);
});
test("un sexe inconnu ne bloque pas la ventilation des sexes connus",()=>{
  const partial:CompositionPupil[]=[
    {id:"20",level:"CP2",gender:"M",applicable:true,composed:true,average:5},
    {id:"21",level:"CP2",gender:"",applicable:true,composed:true,average:4},
  ];
  assert.deepEqual(compositionCounts(partial,"G"),[1,1,1,0,100]);
  assert.deepEqual(compositionCounts(partial,"F"),[0,null,null,null,null]);
  assert.deepEqual(compositionCounts(partial,"T"),[2,2,2,0,100]);
});
