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
  assert.deepEqual(compositionCounts([{...p,gender:""}],"G"),[null,null,null,null,null]);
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

import { primaryDistinctionRows, primaryAcademicHonour } from "../src/lib/primary-distinction-results";
import type { SpecializedBulletinPayload } from "../src/lib/server/specialized-bulletin";
test("palmarès primaire : sépare les cursus, conserve le vrai zéro et refuse les moyennes incomplètes",()=>{
  const base={engine:"specialized",cycle:"primary",programs:["french","arabic"],documents:[
    {studentId:"a",document:{student:{lastName:"A",firstName:"B"},french:{generalAverage:8.5,denominator:10,rank:1},arabic:{generalAverage:0,denominator:10,rank:2}},programReadiness:{french:true,arabic:true},problemsByProgram:{french:[],arabic:[]}},
    {studentId:"b",document:{student:{lastName:"C",firstName:"D"},french:{generalAverage:9,denominator:10,rank:1}},programReadiness:{french:false},problemsByProgram:{french:["unpublished"]}},
    {studentId:"c",document:{student:{lastName:"E",firstName:"F"},arabic:{generalAverage:9,denominator:20,rank:1}},programReadiness:{arabic:true}},
  ]} as unknown as SpecializedBulletinPayload;
  assert.deepEqual(primaryDistinctionRows(base,"french").map(r=>[r.student_id,r.general_avg,r.coverage_is_complete]),[["a",17,true],["b",null,false]]);
  assert.deepEqual(primaryDistinctionRows(base,"arabic").map(r=>[r.student_id,r.general_avg,r.coverage_is_complete]),[["a",0,true],["c",null,false]]);
  assert.throws(()=>primaryDistinctionRows({...base,cycle:"secondary"},"french"));
});

import { normalizeDistinctionSettings } from "../src/lib/distinctions";
test("tableau d’honneur primaire : seuils équivalents sur 10, sans conduite fictive",()=>{
  const settings=normalizeDistinctionSettings(null).students;
  assert.equal(primaryAcademicHonour(12,true,settings).tier,"encouragement");
  assert.equal(primaryAcademicHonour(14,true,settings).tier,"felicitations");
  assert.equal(primaryAcademicHonour(16,true,settings).tier,"excellence");
  assert.equal(primaryAcademicHonour(11.99,true,settings).status,"ineligible");
  assert.equal(primaryAcademicHonour(18,false,settings).status,"review");
  assert.equal(primaryAcademicHonour(18,true,{...settings,independent_absence_limit_enabled:true}).status,"review");
});
