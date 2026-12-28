import test from "node:test";
import assert from "node:assert/strict";
import {
  buildControlRoster, getControlRubrics, indexControlCharges, controlRows, summarizeControlRows, filterControlRows,
  MANDATORY_CONTROL_ID, UNASSIGNED_CONTROL_CLASS
} from "../src/lib/finance/payment-control.ts";

const categories=[
  {id:"s",name:"Scolarité",is_active:true,is_mandatory:true},
  {id:"i",name:"Internat",is_active:true,is_mandatory:true},
  {id:"k",name:"Kit livre",is_active:true,is_mandatory:true},
  {id:"r",name:"Cours de renforcement",is_active:true,is_mandatory:true},
  {id:"old",name:"Transport",is_active:false,is_mandatory:false}
];
const options=new Set(["k","r"]);
const classes=[{id:"1a",label:"1A"},{id:"td",label:"Terminale D"}];
const student=(id,name)=>({id,full_name:name,first_name:null,last_name:null,matricule:id+"M"});
const enrol=(id,student_id,class_id,start_date,end_date=null)=>({id,student_id,class_id,start_date,end_date});
const pupils=[
  {id:"a",name:"Élève A",matricule:"A01",classId:"1a",classLabel:"1A",active:true},
  {id:"b",name:"Élève B",matricule:"B01",classId:"1a",classLabel:"1A",active:true},
  {id:"c",name:"Élève C",matricule:"C01",classId:"td",classLabel:"Terminale D",active:true},
  {id:"d",name:"Élève D",matricule:"D01",classId:"td",classLabel:"Terminale D",active:false},
  {id:"e",name:"Élève E",matricule:"E01",classId:"td",classLabel:"Terminale D",active:true},
];
const charge=(id,student_id,fee_category_id,net_amount,paid_amount,balance_due,computed_status="pending",class_id="1a")=>({id,student_id,fee_category_id,net_amount,paid_amount,balance_due,computed_status,class_id});
const charges=[
  charge("a1","a","s",500000,500000,0,"paid"),charge("a2","a","s",500000,499500,500,"partial"),
  charge("a3","a","k",60000,60000,0,"paid"),charge("a4","a","r",60000,0,60000),
  charge("b1","b","s",1000000,1000000,0,"paid"),charge("b2","b","i",200000,200000,0,"paid"),
  charge("b3","b","k",60000,20000,40000,"partial"),charge("b4","b","r",60000,60000,0,"paid"),
  charge("c1","c","s",1000000,0,1000000),charge("c2","c","k",60000,0,60000),
  charge("c3","c","r",60000,0,60000),charge("d1","d","s",1000000,0,1000000),
  charge("d2","d","k",60000,0,60000,"cancelled"),charge("e1","e","s",0,0,0,"paid")
];
const rubrics=getControlRubrics(categories,charges,options);
const rubric=id=>rubrics.find(r=>r.id===id);
const rows=id=>controlRows(pupils,indexControlCharges(charges),rubric(id));
test("one learner counted once; active class overrides old class and duplicate enrolments",()=>{
  const roster=buildControlRoster([student("a","Élève A"),student("b","Élève B")],classes,
    [enrol("1","a","1a","2026-09-01","2026-10-01"),enrol("2","a","td","2026-10-01"),enrol("3","a","td","2026-10-01"),enrol("4","b","1a","2026-09-01","2026-11-01")],
    [charge("x","a","s",100,0,100),charge("y","c","k",40,0,40,"pending","td")]);
  assert.equal(roster.length,3);
  assert.deepEqual(roster.find(r=>r.id==="a"),{id:"a",name:"Élève A",matricule:"aM",classId:"td",classLabel:"Terminale D",active:true});
  assert.equal(roster.find(r=>r.id==="b").active,false);
  assert.equal(roster.find(r=>r.id==="c").classId,"td");
});
test("mandatory grouping excludes the two approved CSCA optional categories even when catalog flags them mandatory",()=>{
  assert.deepEqual(rubric(MANDATORY_CONTROL_ID).categoryIds,["s","i"]);
  const a=rows(MANDATORY_CONTROL_ID).find(r=>r.id==="a");
  assert.deepEqual([a.tariff,a.expected,a.paid,a.due,a.status],[1000000,1000000,999500,500,"partial"]);
});
test("kit summary counts distinct settled, partial, zero payment, no charge",()=>{
  const result=summarizeControlRows(rows("k"));
  assert.deepEqual([result.total,result.settled,result.partial,result.none,result.no_charge,result.withPayment],[5,1,1,1,2,2]);
  assert.deepEqual([result.tariff,result.expected,result.paid,result.due],[180000,120000,80000,40000]);
});
test("unactivated option remains visible, not a debt, and not classified soldé",()=>{
  const a=rows("r").find(r=>r.id==="a");
  assert.deepEqual([a.tariff,a.expected,a.paid,a.due,a.status],[60000,0,0,0,"none"]);
});
test("first positive installment activates the tariff and entire category; duplicate ID not counted twice",()=>{
  const lines=[charge("p1","a","k",30000,10000,20000),charge("p2","a","k",30000,0,30000),charge("p1","a","k",30000,10000,20000)];
  const a=controlRows([pupils[0]],indexControlCharges(lines),rubric("k"))[0];
  assert.deepEqual([a.tariff,a.expected,a.paid,a.due,a.status,a.charges],[60000,60000,10000,50000,"partial",2]);
});
test("fully settled mandatory student and absent internat charge",()=>{
  const studentB=rows(MANDATORY_CONTROL_ID).find(r=>r.id==="b");
  assert.deepEqual([studentB.expected,studentB.paid,studentB.due,studentB.status],[1200000,1200000,0,"settled"]);
  assert.equal(rows("i").find(r=>r.id==="a").status,"no_charge");
});
test("zero assessed amount is not counted as a payment",()=>{
  const e=rows("s").find(r=>r.id==="e");
  assert.equal(e.status,"no_amount");assert.equal(e.paid,0);
});
test("participant filter and explicit no-payment filter do not conflate unassessed rows",()=>{
  assert.deepEqual(filterControlRows(rows("k"),"with_payment","").map(r=>r.id),["a","b"]);
  assert.deepEqual(filterControlRows(rows("k"),"none","").map(r=>r.id),["c"]);
  assert.deepEqual(filterControlRows(rows("k"),"no_charge","").map(r=>r.id),["d","e"]);
});
test("search ignores case and accents; class and scope preserve matching amounts",()=>{
  assert.deepEqual(filterControlRows(rows("k"),"settled","eleve a").map(r=>r.id),["a"]);
  const cohort=pupils.filter(r=>r.active&&r.classId==="1a");
  const s=summarizeControlRows(controlRows(cohort,indexControlCharges(charges),rubric("k")));
  assert.deepEqual([s.total,s.withPayment,s.paid,s.none],[2,2,80000,0]);
});
test("other school without CSCA presentation policy retains ordinary billed amount",()=>{
  const r=getControlRubrics(categories,charges,new Set()).find(r=>r.id==="r");
  const a=controlRows([pupils[0]],indexControlCharges(charges),r)[0];
  assert.deepEqual([a.tariff,a.expected,a.due],[60000,60000,60000]);
});
test("historical inactive and unclassified categories remain auditable",()=>{
  const lines=[charge("p1","a","old",10,10,0,"paid"),charge("p2","a",null,20,20,0,"paid")];
  const r=getControlRubrics(categories,lines,options);
  assert.ok(r.some(c=>c.id==="old"));
  const unknown=r.find(c=>c.name==="Catégorie non renseignée");
  assert.equal(controlRows([pupils[0]],indexControlCharges(lines),unknown)[0].paid,20);
});
test("charge-only record without an assigned class stays visible in annual roster",()=>{
  const roster=buildControlRoster([],classes,[],[charge("c","z","s",100,10,90,"partial",null)]);
  assert.equal(roster[0].classId,UNASSIGNED_CONTROL_CLASS);
  assert.equal(roster[0].active,false);
});
