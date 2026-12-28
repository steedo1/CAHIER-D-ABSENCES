export type FinancialCategory = {
  id: string;
  name: string;
  is_active: boolean;
};
export type FinancialCharge = {
  student_id: string;
  academic_year_id?: string | null;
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
  tariff: number;
  optional: boolean;
  activated: boolean;
};
const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const order = ["scolarite", "internat", "kit livre", "cours de renforcement"];
const priority = (name: string) => { const index = order.indexOf(normalize(name)); return index < 0 ? order.length : index; };

// CSCA's approved presentation policy. The existing finance catalog labels these
// optional fees mandatory, so do not use that flag or alter the ledger.
const CSCA = "ee34ab2a-8033-4e0b-acf0-05979cce1697";
const CSCA_OPTION_NAMES = new Set(["kit livre", "kit livres", "cours de renforcement", "renforcement"]);
export function optionalFeeCategoryIds(institutionId: string, categories: FinancialCategory[]): ReadonlySet<string> {
  return new Set(institutionId === CSCA ? categories.filter(c => CSCA_OPTION_NAMES.has(normalize(c.name))).map(c => c.id) : []);
}

const optionKey = (row: FinancialCharge) => JSON.stringify([row.student_id, row.academic_year_id || "", row.fee_category_id]);
const activatedOptions = (charges: FinancialCharge[], optionalIds: ReadonlySet<string>) =>
  new Set(charges.filter(row => row.computed_status !== "cancelled" && optionalIds.has(row.fee_category_id) && Number(row.paid_amount || 0) > 0).map(optionKey));
const inactiveOption = (row: FinancialCharge, optionalIds: ReadonlySet<string>, activated: ReadonlySet<string>) =>
  optionalIds.has(row.fee_category_id) && !activated.has(optionKey(row));

// Reporting-only projection. Never write back or drop actual payments. The
// first positive payment activates the whole option for that student and year.
export function activeFinancialCharges<T extends FinancialCharge>(charges: T[], optionalIds: ReadonlySet<string> = new Set()): T[] {
  const activated = activatedOptions(charges, optionalIds);
  return charges.filter(row => row.computed_status !== "cancelled" && !inactiveOption(row, optionalIds, activated));
}
export function categoryStatus(row: FinancialSituationRow) {
  return row.count === 0 ? "Non concerné" : row.optional && !row.activated ? "Non activé" : row.due <= 0 ? "Soldé" : row.paid > 0 ? "Partiel" : "À payer";
}
export function isOutstanding(row: FinancialCharge) {
  return row.computed_status !== "cancelled" && Number(row.balance_due || 0) > 0;
}
export function completeDebtorCharges<T extends FinancialCharge>(charges: T[], optionalIds: ReadonlySet<string> = new Set()): T[] {
  const ids = new Set(activeFinancialCharges(charges, optionalIds).filter(isOutstanding).map(row => row.student_id));
  return charges.filter(row => row.computed_status !== "cancelled" && ids.has(row.student_id));
}
export function summarizeFinancialSituation(charges: FinancialCharge[], categories: FinancialCategory[], selectedCategoryId = "", optionalIds: ReadonlySet<string> = new Set()): FinancialSituationRow[] {
  const map = new Map<string, FinancialSituationRow>();
  const catalog = new Map(categories.map(category => [category.id, category]));
  const activated = activatedOptions(charges, optionalIds);
  const make = (id: string, name: string): FinancialSituationRow => ({id, name, count: 0, expected: 0, paid: 0, due: 0, tariff: 0, optional: optionalIds.has(id), activated: false});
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
    row.tariff += Number(charge.net_amount || 0);
    if (!inactiveOption(charge, optionalIds, activated)) {
      row.activated = true;
      row.expected += Number(charge.net_amount || 0);
      row.paid += Number(charge.paid_amount || 0);
      row.due += Math.max(0, Number(charge.balance_due || 0));
    }
    map.set(id, row);
  }
  return [...map.values()].sort((a,b) => priority(a.name)-priority(b.name) || a.name.localeCompare(b.name,"fr") || a.id.localeCompare(b.id));
}
