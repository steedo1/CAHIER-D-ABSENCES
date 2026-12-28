export type FinancialCategory = {
  id: string;
  name: string;
  is_active: boolean;
};
export type FinancialCharge = {
  student_id: string;
  fee_category_id: string;
  label: string;
  net_amount: number | string;
  paid_amount: number | string;
  balance_due: number | string;
  computed_status: string;
};
export type FinancialSituationRow = {
  id: string;
  name: string;
  count: number;
  expected: number;
  paid: number;
  due: number;
};
const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const order = ["scolarite", "internat", "kit livre", "cours de renforcement"];
const priority = (name: string) => { const index = order.indexOf(normalize(name)); return index < 0 ? order.length : index; };
export function categoryStatus(row: FinancialSituationRow) {
  return row.count === 0 ? "Non concerné" : row.due <= 0 ? "Soldé" : row.paid > 0 ? "Partiel" : "À payer";
}
export function isOutstanding(row: FinancialCharge) {
  return row.computed_status !== "cancelled" && Number(row.balance_due || 0) > 0;
}
export function completeDebtorCharges<T extends FinancialCharge>(charges: T[]): T[] {
  const ids = new Set(charges.filter(isOutstanding).map(row => row.student_id));
  return charges.filter(row => row.computed_status !== "cancelled" && ids.has(row.student_id));
}
export function summarizeFinancialSituation(charges: FinancialCharge[], categories: FinancialCategory[], selectedCategoryId = ""): FinancialSituationRow[] {
  const map = new Map<string, FinancialSituationRow>();
  const catalog = new Map(categories.map(category => [category.id, category]));
  const make = (id: string, name: string): FinancialSituationRow => ({id, name, count: 0, expected: 0, paid: 0, due: 0});
  for (const cat of categories) {
    if ((cat.is_active || cat.id === selectedCategoryId) && (!selectedCategoryId || cat.id === selectedCategoryId)) {
      map.set(cat.id, make(cat.id, cat.name));
    }
  }
  for (const charge of charges) {
    if (charge.computed_status === "cancelled" || (selectedCategoryId && charge.fee_category_id !== selectedCategoryId)) continue;
    const id = charge.fee_category_id || "__unclassified";
    const row = map.get(id) ?? make(id, catalog.get(id)?.name || "Catégorie à compléter");
    row.count += 1;
    row.expected += Number(charge.net_amount || 0);
    row.paid += Number(charge.paid_amount || 0);
    row.due += Math.max(0, Number(charge.balance_due || 0));
    map.set(id, row);
  }
  return [...map.values()].sort((a,b) => priority(a.name)-priority(b.name) || a.name.localeCompare(b.name,"fr") || a.id.localeCompare(b.id));
}
