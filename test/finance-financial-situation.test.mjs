import test from "node:test";
import assert from "node:assert/strict";
import { summarizeFinancialSituation, completeDebtorCharges, categoryStatus } from "../src/lib/finance/financial-situation.ts";
const categories = [
  {id:"s",name:"Scolarité",is_active:true},
  {id:"i",name:"Internat",is_active:true},
  {id:"k",name:"Kit livre",is_active:true},
  {id:"r",name:"Cours de renforcement",is_active:true},
  {id:"old",name:"Transport",is_active:false},
];
const charge = (student_id,fee_category_id,label,net_amount,paid_amount,balance_due,computed_status="partial") => ({student_id,fee_category_id,label,net_amount,paid_amount,balance_due,computed_status});
const charges = [
  charge("a","s","Inscription",100000,100000,0,"paid"),
  charge("a","s","Échéance 2",50000,10000,40000),
  charge("a","k","Kit livre",25000,25000,0,"paid"),
  charge("a","r","Renforcement",60000,0,60000,"pending"),
  charge("a","old","Transport",1000,1000,0,"paid"),
  charge("a","i","Internat annulé",20000,0,20000,"cancelled"),
  charge("b","s","Inscription",100000,100000,0,"paid"),
];
test("debtor notice keeps paid lines and excludes fully settled pupils and cancelled charges", () => {
  const rows=completeDebtorCharges(charges);
  assert.equal(rows.length,5);
  assert.ok(rows.every(row=>row.student_id==="a"));
  assert.equal(rows.filter(row=>row.balance_due===0).length,3);
});
test("four active rubrics, real historical charge, correct totals and distinct statuses", () => {
  const rows=summarizeFinancialSituation(completeDebtorCharges(charges),categories);
  assert.deepEqual(rows.map(row=>row.name),["Scolarité","Internat","Kit livre","Cours de renforcement","Transport"]);
  assert.deepEqual(rows.map(categoryStatus),["Partiel","Non concerné","Soldé","À payer","Soldé"]);
  assert.deepEqual(rows.reduce((a,r)=>[a[0]+r.expected,a[1]+r.paid,a[2]+r.due],[0,0,0]),[236000,136000,100000]);
});
test("category identifier rather than ambiguous label determines allocation", () => {
  const row=summarizeFinancialSituation([charge("a","i","Trousseau scolaire",100,100,0,"paid")],categories,"i");
  assert.deepEqual(row.map(r=>[r.name,r.expected,r.paid,r.due]),[["Internat",100,100,0]]);
});
test("selected category and empty category do not inject amounts",()=>{
  const rows=summarizeFinancialSituation(charges,categories,"i");
  assert.equal(rows.length,1); assert.equal(categoryStatus(rows[0]),"Non concerné");
  assert.equal(rows[0].expected,0);
});
test("unrecognized category retained rather than lost from annual totals",()=>{
  const rows=summarizeFinancialSituation([charge("a","unknown","Frais",50,10,40)],categories);
  assert.equal(rows.find(r=>r.id==="unknown")?.due,40);
});
test("annual report includes settled pupils and reconciles non-cancelled charges",()=>{
  const rows=summarizeFinancialSituation(charges,categories);
  assert.deepEqual(rows.reduce((a,r)=>[a[0]+r.expected,a[1]+r.paid,a[2]+r.due],[0,0,0]),[336000,236000,100000]);
});
