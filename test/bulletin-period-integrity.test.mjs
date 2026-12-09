import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {bulletinEvaluationPeriodFilter} from "../src/lib/grades/bulletin-evaluation-period.mjs";

const period = "12345678-1234-1234-1234-123456789abc";
test("linked T1 evaluations are included even after the official end; only unlinked rows use dates", () => {
  assert.equal(bulletinEvaluationPeriodFilter(period, "2026-08-31", "2026-12-04"),
    `grading_period_id.eq.${period},and(grading_period_id.is.null,eval_date.gte.2026-08-31,eval_date.lte.2026-12-04)`);
});
test("invalid period parameters cannot alter the query", () => {
  assert.throws(() => bulletinEvaluationPeriodFilter("bad,id", "2026-08-31", "2026-12-04"));
  assert.throws(() => bulletinEvaluationPeriodFilter(period, "2026-12-05", "2026-12-04"));
});
test("term and annual calculations use the same official period filter", () => {
  const route = readFileSync(new URL("../src/app/api/admin/grades/bulletin/route.ts", import.meta.url), "utf8");
  assert.ok(route.includes("evalQuery.or(bulletinEvaluationPeriodFilter(periodMeta.id, dateFrom, dateTo))"));
  assert.ok(route.includes("periodEvalQuery.or(bulletinEvaluationPeriodFilter(periodId, from, to))"));
  assert.ok(route.includes("dateFrom = matchedPeriod.start_date;"));
  assert.ok(route.includes("dateTo = matchedPeriod.end_date;"));
  assert.ok(!route.includes("Les dates du bulletin ne correspondent pas au trimestre choisi."));
});
test("responsible educator is loaded independently of CSCA policy", () => {
  const route = readFileSync(new URL("../src/app/api/admin/conduite/averages/route.ts", import.meta.url), "utf8");
  assert.ok(route.includes("const conductResponsible = await loadConductResponsible"));
  assert.ok(route.includes("conduct_teacher_name: conductResponsible?.name ?? null"));
});

test("both bulletin entry points use official dates and retain media indicators", () => {
  for (const page of ["admin/bulletins", "admin/notes/bulletins"]) {
    const source = readFileSync(new URL("../src/app/" + page + "/page.tsx", import.meta.url), "utf8");
    assert.ok(source.includes('selectedEvent?.date || selectedPeriod?.start_date || dateFrom'));
    assert.ok(source.includes('selectedEvent?.date || selectedPeriod?.end_date || dateTo'));
    assert.ok(source.includes('readOnly={Boolean(selectedPeriodId)}'));
    assert.ok(source.includes('directionStampPng={directionStamps.general || null}'));
    assert.ok(source.includes('alt="Cachet et signature de la direction"'));
    assert.ok(source.includes('Photo indisponible'));
    assert.ok(source.includes('onError={() => setFailedPhotoUrl(photoUrl)}'));
  }
});

test("matrix and council request the same explicit official period as report cards", () => {
  const matrix = readFileSync(new URL("../src/app/admin/notes/matrices/page.tsx", import.meta.url), "utf8");
  const council = readFileSync(new URL("../src/app/admin/notes/conseil-classe/page.tsx", import.meta.url), "utf8");
  assert.ok(matrix.includes("grading_period_id: selectedPeriod.id"));
  assert.ok(council.includes('params.set("grading_period_id", selectedPeriod.id)'));
  assert.ok(council.includes('p.set("grading_period_id", period.id)'));
});
