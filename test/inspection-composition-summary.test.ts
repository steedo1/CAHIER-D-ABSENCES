import test from "node:test";
import assert from "node:assert/strict";
import { buildCompositionSummaryHtml, compositionCounts, inspectionCompositionSchoolName, type CompositionPupil } from "../src/lib/inspection-composition-summary";

const pupils:CompositionPupil[]=[
  {id:"1",level:"CP1",gender:"G",applicable:true,composed:true,average:5},
  {id:"2",level:"CP1",gender:"F",applicable:true,composed:true,average:0},
  {id:"3",level:"CM2",gender:"F",applicable:true,composed:true,average:8},
  {id:"4",level:"CM2",gender:"M",applicable:true,composed:false,average:null},
];
const school={academicYear:"2026-2027",schoolName:"EPC Dimbokro",inspection:"IEPP DIMBOKRO",locality:"Dimbokro",dimbokro:true,ministry:"MEN"};
const event={code:"COMP1",label:"Composition de Décembre",date:"2026-12-10",kind:"official"};

test("le seuil inclut 5/10, zéro est une note et le taux est calculé sur les moyennes connues",()=>{
  assert.deepEqual(compositionCounts(pupils,"G"),[2,1,1,0,100]);
  assert.deepEqual(compositionCounts(pupils,"F"),[2,2,1,1,50]);
  assert.deepEqual(compositionCounts(pupils,"T"),[4,3,2,1,200/3]);
});

test("les notes et présences indéterminées ne sont jamais transformées en absence ou en zéro",()=>{
  const p:CompositionPupil={id:"5",level:"CP1",gender:"F",applicable:true,composed:null,average:null};
  assert.deepEqual(compositionCounts([p],"T"),[1,null,null,null,null]);
  assert.deepEqual(compositionCounts([{...p,composed:true}],"T"),[1,1,null,null,null]);
  assert.deepEqual(compositionCounts([{...p,applicable:false}],"T"),[1,null,null,null,null]);
});

test("les résultats connus restent visibles malgré les élèves dont les données sont incomplètes",()=>{
  const partial:CompositionPupil[]=[
    {id:"10",level:"CP2",gender:"M",applicable:true,composed:null,average:null},
    {id:"11",level:"CP2",gender:"M",applicable:true,composed:true,average:6},
    {id:"12",level:"CP2",gender:"M",applicable:true,composed:true,average:null},
    {id:"13",level:"CP2",gender:"",applicable:true,composed:true,average:4},
  ];
  assert.deepEqual(compositionCounts(partial,"G"),[3,2,1,0,100]);
  assert.deepEqual(compositionCounts(partial,"F"),[0,null,null,null,null]);
  assert.deepEqual(compositionCounts(partial,"T"),[4,3,1,1,50]);
  const html=buildCompositionSummaryHtml(school,{event,track:"french",pupils:partial,warnings:[]},"1","DIMBOKRO");
  assert.match(html,/STATISTIQUES PARTIELLES/);
  assert.match(html,/1 statut\(s\) indéterminé\(s\)/);
  assert.match(html,/1 moyenne\(s\) indéterminée\(s\)/);
  assert.match(html,/note manquante n’est ni un zéro ni une absence/);
});

test("un sexe inconnu ne masque plus les ventilations des élèves dont le sexe est connu",()=>{
  const partial:CompositionPupil[]=[
    {id:"20",level:"CP2",gender:"M",applicable:true,composed:true,average:5},
    {id:"21",level:"CP2",gender:"",applicable:true,composed:true,average:4},
  ];
  assert.deepEqual(compositionCounts(partial,"G"),[1,1,1,0,100]);
  assert.deepEqual(compositionCounts(partial,"F"),[0,null,null,null,null]);
  assert.deepEqual(compositionCounts(partial,"T"),[2,2,1,1,50]);
});

test("le nom demandé est réservé à EPC Dimbokro et le document reste en A4 paysage",()=>{
  assert.equal(inspectionCompositionSchoolName("EPC Dimbokro"),"École Islamique Franco Arabe");
  assert.equal(inspectionCompositionSchoolName("EPV Les Étoiles"),"EPV Les Étoiles");
  const html=buildCompositionSummaryHtml(school,{event,track:"french",pupils,warnings:[]},"1","DIMBOKRO");
  assert.match(html,/École Islamique Franco Arabe/);
  assert.doesNotMatch(html,/EPC Dimbokro/);
  assert.match(html,/A4 landscape/);
  assert.match(html,/10\/12\/2026/);
  assert.match(html,/66,67 %/);
  for(const level of ["CP1","CP2","CE1","CE2","CM1","CM2","TOTAL"])assert.match(html,new RegExp(">"+level+"<"));
  assert.match(buildCompositionSummaryHtml({...school,schoolName:"EPV Les Étoiles",dimbokro:false}, {event,track:"french",pupils,warnings:[]},"1","YAMOUSSOUKRO"),/EPV Les Étoiles/);
});
