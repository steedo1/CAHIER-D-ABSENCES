import test from "node:test";
import assert from "node:assert/strict";
import { summarizeFinancialSituation, completeDebtorCharges, categoryStatus, activeFinancialCharges, optionalFeeCategoryIds } from "../src/lib/finance/financial-situation.ts";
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

const csca = "ee34ab2a-8033-4e0b-acf0-05979cce1697";
const optional = optionalFeeCategoryIds(csca, categories);
const cases = [
  ["neither", 0, 0, 1300000, 900000, 400000, "Non activé", "Non activé"],
  ["kit partial", 10000, 0, 1340000, 910000, 430000, "Partiel", "Non activé"],
  ["renforcement paid", 0, 60000, 1360000, 960000, 400000, "Non activé", "Soldé"],
  ["both", 40000, 20000, 1400000, 960000, 440000, "Soldé", "Partiel"],
];
const optionScenario = (id, kit, reinforcement) => [
  charge(id,"s","Obligatoire",1300000,900000,400000),
  charge(id,"k","Kit livre",40000,kit,40000-kit,kit===0?"pending":kit===40000?"paid":"partial"),
  charge(id,"r","Renforcement",60000,reinforcement,60000-reinforcement,reinforcement===0?"pending":reinforcement===60000?"paid":"partial")
];
for (const [label,k,r,expected,paid,due,kitStatus,renforcementStatus] of cases) {
  test("approved mockup: "+label, () => {
    const lines = optionScenario("student",k,r);
    const rows = summarizeFinancialSituation(lines,categories,"",optional);
    assert.deepEqual(rows.reduce((sum,x)=>[sum[0]+x.expected,sum[1]+x.paid,sum[2]+x.due,sum[3]+x.tariff],[0,0,0,0]),[expected,paid,due,1400000]);
    assert.equal(categoryStatus(rows.find(x=>x.id==="k")),kitStatus);
    assert.equal(categoryStatus(rows.find(x=>x.id==="r")),renforcementStatus);
    const actual = activeFinancialCharges(lines,optional);
    assert.deepEqual(actual.reduce((sum,x)=>[sum[0]+x.net_amount,sum[1]+x.paid_amount,sum[2]+x.balance_due],[0,0,0]),[expected,paid,due]);
  });
}
test("inactive options never classify a fully settled student as a debtor",()=>{
  const lines=[charge("a","s","Scolarité",100,100,0,"paid"),charge("a","k","Kit",40,0,40,"pending"),charge("a","r","Renforcement",60,0,60,"pending")];
  assert.deepEqual(completeDebtorCharges(lines,optional),[]);
  assert.equal(summarizeFinancialSituation(lines,categories,"",optional).find(x=>x.id==="k").due,0);
});
test("activation is isolated by school, pupil, year and category; a payment activates all lines of an option",()=>{
  const lines=[
    {...charge("a","k","Échéance 1",20,10,10),academic_year_id:"y1"},
    {...charge("a","k","Échéance 2",20,0,20,"pending"),academic_year_id:"y1"},
    {...charge("a","k","Ancienne",40,0,40,"pending"),academic_year_id:"y2"},
    {...charge("b","k","Autre élève",40,0,40,"pending"),academic_year_id:"y1"},
    {...charge("a","r","Autre option",60,0,60,"pending"),academic_year_id:"y1"},
  ];
  assert.equal(activeFinancialCharges(lines,optional).length,2);
  assert.equal(activeFinancialCharges(lines,optionalFeeCategoryIds("other-school",categories)).length,5);
  assert.equal(summarizeFinancialSituation(lines,categories,"",optional).find(x=>x.id==="k").due,30);
});
test("actual CSCA example: ALLO's only outstanding mandatory balance is 500 F",()=>{
  const lines=[charge("a","s","Scolarité",441500,441000,500),charge("a","i","Internat",930000,930000,0,"paid"),charge("a","k","Kit",60000,60000,0,"paid"),charge("a","r","Renforcement",60000,0,60000,"pending")];
  const rows=summarizeFinancialSituation(lines,categories,"",optional);
  assert.deepEqual(rows.reduce((s,x)=>[s[0]+x.expected,s[1]+x.paid,s[2]+x.due],[0,0,0]),[1431500,1431000,500]);
});
