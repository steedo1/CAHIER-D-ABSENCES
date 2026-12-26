import test from "node:test";
import assert from "node:assert/strict";
import {setup,req,year,cls,math,pupil0,pupil1,teacher,report} from "./helpers/primary-event-fixture.mjs";
const path="src/app/api/admin/classes/[id]/moyennes-compositions/route.ts";
const request=(event="",track="french")=>req("/api/admin/classes/"+cls+"/moyennes-compositions?"+new URLSearchParams({academic_year:year,...(event?{event,track}:{})}));
const context=(id=cls)=>({params:Promise.resolve({id})});
function fixture() {
 const db=setup("CP1"); db.tables.institutions[0].code_unique="E020684";
 const date="2026-12-10";
 for(const [track,id,scale,score,subject] of [["french","fr",10,4,math],["arabic","ar",20,0,math],["arabic","ar2",10,0,db.tables.subjects[1].id]]) {
  db.tables.grade_evaluations.push({id,class_id:cls,subject_id:subject,title:id==="ar2"?"MCPE:O:DEC":"MCPE:O:DEC:"+track,eval_date:date,eval_kind:"composition",academic_year:year,is_published:true,publication_status:"published",publication_version:1,scale,coeff:1});
  db.tables.grade_published_scores.push({id:"s-"+id,class_id:cls,institution_id:db.legacyId,evaluation_id:id,student_id:pupil0,subject_id:subject,score,scale,coeff:1,publication_version:1,is_current:true,eval_date:date});
 }
 return db;
}
test("real authorized route uses bulletin mean, French/Arabic separated, missing and zero distinct",async()=>{
 const db=fixture(), api=db.admin(path);
 const overview=await api.GET(request(),context());
 assert.equal(overview.status,200,JSON.stringify(await overview.clone().json()));
 const info=await overview.json(); assert.deepEqual(info.tracks,["french","arabic"]); assert.ok(!info.events.some(e=>e.code==="NIV1"));
 const fr=await api.GET(request("DEC"),context()); assert.equal(fr.status,200,JSON.stringify(await fr.clone().json()));
 const f=await fr.json(); assert.equal(f.assessmentCount,1);assert.equal(f.rows.length,2);assert.equal(f.rows.find(r=>r.id===pupil0).average,4);assert.equal(f.rows.find(r=>r.id===pupil1).average,null);
 const ar=await api.GET(request("DEC","arabic"),context());assert.equal(ar.status,200,JSON.stringify(await ar.clone().json()));
 const a=await ar.json();assert.equal(a.assessmentCount,2,"legacy marker resolves via subject");assert.equal(a.rows.length,1);assert.equal(a.rows[0].id,pupil0);assert.equal(a.rows[0].average,0);
 assert.equal((await api.GET(request("FEV"),context())).status,400);
 const official=await report(db,"DEC"); assert.equal(official.specialized.documents.find(r=>r.studentId===pupil0).document.french.generalAverage,f.rows.find(r=>r.id===pupil0).average);
});
test("draft assessment blocks classification; teacher and foreign class cannot access",async()=>{
 const db=fixture(),api=db.admin(path);
 const draft={...db.tables.grade_evaluations[0],id:"draft",subject_id:math,is_published:false,publication_status:"draft"};
 db.tables.grade_evaluations.push(draft);
 const res=await api.GET(request("DEC"),context());assert.equal(res.status,200,JSON.stringify(await res.clone().json()));
 const b=await res.json();assert.equal(b.unpublishedCount,1);assert.ok(b.rows.every(r=>r.average===null));
 assert.equal((await db.teacher(path).GET(request("DEC"),context())).status,403);
 assert.equal((await api.GET(request("DEC"),context("99999999-8888-4888-8888-888888888888"))).status,404);
 db.tables.institutions[0].code_unique="UNRELATED";
 assert.equal((await api.GET(request("DEC"),context())).status,403);
});

test("entire required discipline with no evaluation prevents partial official mean classification",async()=>{
 const db=fixture(),api=db.admin(path);
 db.tables.grade_evaluations=db.tables.grade_evaluations.filter(e=>e.id!=="ar2");
 db.tables.grade_published_scores=db.tables.grade_published_scores.filter(s=>s.evaluation_id!=="ar2");
 const official=await report(db,"DEC");
 const reported=official.specialized.documents.find(r=>r.studentId===pupil0);
 assert.equal(reported.document.arabic.generalAverage,0);
 assert.equal(reported.programReadiness.arabic,true);
 const response=await api.GET(request("DEC","arabic"),context());
 assert.equal(response.status,200,JSON.stringify(await response.clone().json()));
 const result=await response.json();
 assert.equal(result.assessmentCount,1);
 assert.deepEqual(result.missingRequiredSubjects,["Lecture"]);
 assert.equal(result.rows[0].average,null,"do not rank an incomplete curriculum");
});
test("legacy mono-cursus draft blocks classification without explicit track suffix",async()=>{
 const db=fixture(),api=db.admin(path);
 db.tables.grade_evaluations.push({...db.tables.grade_evaluations.find(e=>e.id==="ar2"),id:"ar-draft",is_published:false,publication_status:"draft"});
 const response=await api.GET(request("DEC","arabic"),context());
 assert.equal(response.status,200,JSON.stringify(await response.clone().json()));
 const result=await response.json();assert.equal(result.unpublishedCount,1);assert.equal(result.rows[0].average,null);
});
