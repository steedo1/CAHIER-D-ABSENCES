export type ControlCategory = { id: string; name: string; is_active: boolean; is_mandatory: boolean };
export type ControlClass = { id: string; label: string };
export type ControlEnrollment = { id: string; student_id: string; class_id: string; start_date: string | null; end_date: string | null };
export type ControlStudent = { id: string; full_name: string | null; first_name: string | null; last_name: string | null; matricule: string | null };
export type ControlCharge = {
  id: string; student_id: string; class_id: string | null; fee_category_id: string | null;
  net_amount: number | string; paid_amount: number | string; balance_due: number | string;
  computed_status: string; updated_at?: string | null;
};
export type ControlPupil = { id: string; name: string; matricule: string; classId: string; classLabel: string; active: boolean };
export type ControlRubric = { id: string; name: string; optional: boolean; categoryIds: string[] };
export type ControlStatus = "settled" | "partial" | "none" | "no_charge" | "no_amount";
export type ControlRow = ControlPupil & {
  status: ControlStatus; tariff: number; expected: number; paid: number; due: number; charges: number;
};
export type ControlSummary = {
  total: number; withPayment: number; settled: number; partial: number; none: number; no_charge: number; no_amount: number;
  tariff: number; expected: number; paid: number; due: number;
};

export const MANDATORY_CONTROL_ID = "__mandatory";
export const UNKNOWN_CONTROL_CATEGORY = "__unknown";
export const UNASSIGNED_CONTROL_CLASS = "__unassigned";
export const CONTROL_STATUS_LABELS: Record<ControlStatus,string> = {
  settled: "Soldé", partial: "Partiel", none: "Aucun paiement enregistré",
  no_charge: "Aucune charge enregistrée", no_amount: "Aucun montant dû",
};
export const CONTROL_STATUS_FILTERS = [
  { id: "all", name: "Tous les statuts" },
  { id: "with_payment", name: "Au moins un paiement enregistré" },
  ...Object.entries(CONTROL_STATUS_LABELS).map(([id,name]) => ({id,name})),
];
export const controlText = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const amount = (value: number | string) => { const n = Number(value || 0); return Number.isFinite(n) ? n : 0; };
const categoryKey = (value: string | null) => value || UNKNOWN_CONTROL_CATEGORY;
const priority = ["scolarite", "internat", "kit livre", "cours de renforcement"];
const rank = (n: string) => { const i = priority.indexOf(controlText(n)); return i < 0 ? 99 : i; };

export function uniqueControlCharges(charges: ControlCharge[]): ControlCharge[] {
  const seen = new Set<string>();
  return charges.filter(c => {
    if (!c.student_id || c.computed_status === "cancelled" || seen.has(c.id)) return false;
    seen.add(c.id);
    return true;
  });
}

// Count each pupil once. The most recent active enrolment wins over ended ones;
// for annual review retain recorded former pupils and the last known class.
export function buildControlRoster(students: ControlStudent[], classes: ControlClass[], enrollments: ControlEnrollment[], charges: ControlCharge[]): ControlPupil[] {
  const classMap = new Map(classes.map(c => [c.id,c.label]));
  const studentMap = new Map(students.map(s => [s.id,s]));
  const eligible = enrollments.filter(e => classMap.has(e.class_id) && !!e.student_id);
  const sorted = [...eligible].sort((a,b) =>
    Number(b.end_date === null) - Number(a.end_date === null) ||
    String(b.start_date || "").localeCompare(String(a.start_date || "")) ||
    b.id.localeCompare(a.id));
  const enrollmentMap = new Map<string,ControlEnrollment>();
  for (const e of sorted) if (!enrollmentMap.has(e.student_id)) enrollmentMap.set(e.student_id,e);
  const chargeClass = new Map<string,string>();
  for (const c of [...uniqueControlCharges(charges)].sort((a,b) => String(b.updated_at || "").localeCompare(String(a.updated_at || "")) || b.id.localeCompare(a.id))) {
    if (c.class_id && classMap.has(c.class_id) && !chargeClass.has(c.student_id)) chargeClass.set(c.student_id,c.class_id);
  }
  const ids = new Set([...enrollmentMap.keys(), ...uniqueControlCharges(charges).map(c=>c.student_id)]);
  return [...ids].map(id => {
    const s = studentMap.get(id); const e = enrollmentMap.get(id);
    const classId = e?.class_id || chargeClass.get(id) || UNASSIGNED_CONTROL_CLASS;
    return {id, name: s?.full_name || [s?.last_name,s?.first_name].filter(Boolean).join(" ") || "Élève non renseigné",
      matricule: s?.matricule || "—", classId, classLabel: classMap.get(classId) || "Classe non renseignée", active: !!e && e.end_date === null};
  }).sort((a,b) => a.classLabel.localeCompare(b.classLabel,"fr",{numeric:true}) || a.name.localeCompare(b.name,"fr") || a.id.localeCompare(b.id));
}

export function getControlRubrics(categories: ControlCategory[], charges: ControlCharge[], optionalIds: ReadonlySet<string>): ControlRubric[] {
  const used = new Set(uniqueControlCharges(charges).map(c => categoryKey(c.fee_category_id)));
  const catalog = new Map(categories.map(c => [c.id,c]));
  const included = categories.filter(c => c.is_active || used.has(c.id));
  const rubrics: ControlRubric[] = included.map(c => ({id:c.id,name:c.name,optional:optionalIds.has(c.id),categoryIds:[c.id]}));
  for (const id of used) if (!catalog.has(id)) rubrics.push({id,name:"Catégorie non renseignée",optional:false,categoryIds:[id]});
  rubrics.sort((a,b)=>rank(a.name)-rank(b.name)||a.name.localeCompare(b.name,"fr")||a.id.localeCompare(b.id));
  const mandatory = included.filter(c => c.is_mandatory && !optionalIds.has(c.id)).map(c => c.id);
  if (mandatory.length) rubrics.unshift({id:MANDATORY_CONTROL_ID,name:"Frais obligatoires",optional:false,categoryIds:mandatory});
  return rubrics;
}

export function indexControlCharges(charges: ControlCharge[]): Map<string,ControlCharge[]> {
  const byStudent = new Map<string,ControlCharge[]>();
  for(const c of uniqueControlCharges(charges)) {
    const rows = byStudent.get(c.student_id) || []; rows.push(c); byStudent.set(c.student_id,rows);
  }
  return byStudent;
}

export function controlRows(pupils: ControlPupil[], chargeIndex: ReadonlyMap<string,ControlCharge[]>, rubric: ControlRubric): ControlRow[] {
  const categories = new Set(rubric.categoryIds);
  return pupils.map(p => {
    const selected = (chargeIndex.get(p.id) || []).filter(c => categories.has(categoryKey(c.fee_category_id)));
    const tariff = selected.reduce((s,c)=>s+amount(c.net_amount),0);
    const paid = selected.reduce((s,c)=>s+amount(c.paid_amount),0);
    const rawDue = selected.reduce((s,c)=>s+Math.max(0,amount(c.balance_due)),0);
    const activated = !rubric.optional || selected.some(c=>amount(c.paid_amount)>0);
    const expected = activated ? tariff : 0;
    const due = activated ? rawDue : 0;
    const status: ControlStatus = selected.length===0 ? "no_charge" :
      paid>0 ? due>0 ? "partial" : "settled" : tariff<=0 && rawDue<=0 ? "no_amount" : "none";
    return {...p,status,tariff,expected,paid,due,charges:selected.length};
  });
}

export function summarizeControlRows(rows: ControlRow[]): ControlSummary {
  return rows.reduce((s,r) => {
    s.total++; s[r.status]++; if(r.paid>0) s.withPayment++;
    s.tariff+=r.tariff;s.expected+=r.expected;s.paid+=r.paid;s.due+=r.due;return s;
  },{total:0,withPayment:0,settled:0,partial:0,none:0,no_charge:0,no_amount:0,tariff:0,expected:0,paid:0,due:0} as ControlSummary);
}
export function filterControlRows(rows: ControlRow[], status: string, search: string): ControlRow[] {
  const terms = controlText(search).split(/\s+/).filter(Boolean);
  return rows.filter(r => {
    if (status === "with_payment" && r.paid<=0) return false;
    if (status !== "all" && status !== "with_payment" && r.status !== status) return false;
    const hay = controlText([r.name,r.matricule,r.classLabel].join(" "));
    return terms.every(t=>hay.includes(t));
  });
}
