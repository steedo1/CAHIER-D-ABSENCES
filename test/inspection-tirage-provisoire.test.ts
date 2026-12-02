import assert from "node:assert/strict";
import test from "node:test";
import { addInspectionStudent, blankRows, buildInspectionEffectifs } from "../src/lib/inspection-effectifs-dimbokro";

test("missing birth dates, nationality and under-six pupils do not prevent ventilation", () => {
  const a=blankRows(12), b=blankRows(10);
  const coverage={missingAge:0,underSix:0,missingGender:0,missingNationality:0};
  const ref="2026-12-02";
  assert.equal(addInspectionStudent(a,b,coverage,0,{gender:"M",birthdate:null,nationality:"Ivoirien"},ref),false);
  addInspectionStudent(a,b,coverage,0,{gender:"F",birthdate:"2017-01-01",nationality:null},ref);
  addInspectionStudent(a,b,coverage,0,{gender:"M",birthdate:"2016-01-01",nationality:"Ivoirien"},ref);
  addInspectionStudent(a,b,coverage,0,{gender:"M",birthdate:"2021-12-03",nationality:"Ivoirien"},ref);
  assert.equal(addInspectionStudent(a,b,coverage,0,{gender:"F",birthdate:"2003-01-01",nationality:"Ivoirienne"},ref),true);
  assert.equal(a[0].reduce((x,y)=>x+y,0),1);
  assert.equal(b[0].reduce((x,y)=>x+y,0),3);
  assert.deepEqual(coverage,{missingAge:1,underSix:1,missingGender:0,missingNationality:1});
});

test("all pupils missing age still produce a printable provisional report", async () => {
  const old=globalThis.fetch;
  const school={academicYear:"2026-2027",schoolName:"EPC Dimbokro",inspection:"IEPP DIMBOKRO",locality:"Dimbokro",dimbokro:true,ministry:"Ministère"};
  globalThis.fetch=async()=>new Response(JSON.stringify({school,reference:"2026-12-02",first:blankRows(12),second:blankRows(10),outsideFirst:0,totalStudents:2,coverage:{missingAge:2,underSix:0,missingGender:0,missingNationality:0}}),{status:200});
  try {
    const html=await buildInspectionEffectifs(school);
    assert.match(html,/TIRAGE PROVISOIRE/);
    assert.match(html,/Effectif inscrit : 2 ; ventilés tableau 1 : 0 ; tableau 2 : 0/);
    assert.match(html,/Âge non renseigné ou invalide : 2/);
    assert.match(html,/Imprimer \/ Enregistrer en PDF/);
  } finally {globalThis.fetch=old;}
});
