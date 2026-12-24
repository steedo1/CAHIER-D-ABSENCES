import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server.js";
import { createMulticycleFixture, createFixtureRouteLoader } from "./helpers/multicycle-fixture.mjs";
import { primaryArabicAppreciation, primaryArabicDisplayOverride, readPrimaryArabicLabelOverrides } from "../src/lib/primary-arabic-bulletin-labels.ts";
const route = "src/app/api/admin/bulletin-templates/route.ts";
const ar = "44444444-4444-4444-8444-444444444444";
const fr = "33333333-3333-4333-8333-333333333333";
const foreign = "55555555-5555-4555-8555-555555555555";
const req = body => new NextRequest("https://example.invalid/api/admin/bulletin-templates", {
  method: "PATCH", headers: { origin: "https://example.invalid", "content-type": "application/json" },
  body: JSON.stringify(body),
});
function setup() {
  const db = createMulticycleFixture();
  db.tables.institutions[0].settings_json.school_cycles_v1 = {
    version: 1, enabled: true, enabledCycles: ["primary"],
    classCycleById: {},
    teachingTracksByCycle: { primary: ["french", "arabic"] },
    subjectTracksByCycle: { primary: { [fr]: ["french"], [ar]: ["french", "arabic"] } },
    defaultView: "all",
  };
  db.tables.institution_subjects.push(
    { id: "active-fr", institution_id: db.legacyId, subject_id: fr, is_active: true },
    { id: "active-ar", institution_id: db.legacyId, subject_id: ar, is_active: true },
  );
  db.tables.subjects.push({ id: fr, name: "Mathématiques" }, { id: ar, name: "Lecture" });
  return db;
}
test("validated scale translates appreciation exactly without altering grades", () => {
  for (const [n, label] of [[10, "جيد جدًا"], [8, "جيد"], [6, "حسن"], [5, "مقبول"], [3, "ضعيف"], [1, "سيئ"], [0, "ضعيف جدًا"]]) {
    assert.equal(primaryArabicAppreciation(n, 10), label);
    assert.equal(primaryArabicAppreciation(n * 2, 20), label);
  }
  for (const n of [null, -1, 11, NaN]) assert.equal(primaryArabicAppreciation(n, 10), null);
  assert.equal(primaryArabicAppreciation(5, 0), null);
});
test("school admin saves and reloads a label, keeps shared French display and canonical IDs", async () => {
  const db = setup(), api = createFixtureRouteLoader(db, db.legacyAdminId)(route);
  const before = await (await api.GET()).json();
  const body = { revision: before.revision, subjectTracksByCycle: before.configuration.subjectTracksByCycle, primaryArabicLabels: { [ar]: "القراءة والتعبير" } };
  const result = await api.PATCH(req(body));
  assert.equal(result.status, 200, JSON.stringify(await result.clone().json()));
  const after = await (await api.GET()).json();
  assert.equal(after.primaryArabicLabels[ar], "القراءة والتعبير");
  assert.equal(after.subjects.find(s => s.id === ar).name, "Lecture");
  assert.equal(primaryArabicDisplayOverride(after.primaryArabicLabels, ar, "primary", "french"), undefined);
  assert.equal(primaryArabicDisplayOverride(after.primaryArabicLabels, ar, "secondary", "arabic"), undefined);
  assert.equal(primaryArabicDisplayOverride(after.primaryArabicLabels, ar, "primary", "arabic"), "القراءة والتعبير");
  assert.equal(readPrimaryArabicLabelOverrides({})[ar], undefined);
  assert.equal(db.tables.institutions[0].settings_json.finance.preserved, true);
  assert.equal(db.calls.some(c => c.op !== "read" && c.table !== "institutions"), false);
  assert.equal((await api.PATCH(req(body))).status, 409);
  const cleared = await api.PATCH(req({ ...body, revision: after.revision, primaryArabicLabels: {} }));
  assert.equal(cleared.status, 200);
  assert.deepEqual((await (await api.GET()).json()).primaryArabicLabels, {});
});
test("invalid subjects and labels fail closed; super admin has no school editing access", async () => {
  const db = setup(), api = createFixtureRouteLoader(db, db.legacyAdminId)(route);
  const before = await (await api.GET()).json();
  for (const [labels, status] of [[{ [fr]: "رياضيات" }, 403], [{ [foreign]: "مادة" }, 403], [{ [ar]: "x".repeat(121) }, 400]]) {
    const res = await api.PATCH(req({ revision: before.revision, subjectTracksByCycle: before.configuration.subjectTracksByCycle, primaryArabicLabels: labels }));
    assert.equal(res.status, status);
  }
  const invalidId = "44444444-4444-8444-444444444444";
  const malformed = await api.PATCH(req({ revision: before.revision, subjectTracksByCycle: { primary: { [invalidId]: ["arabic"] } }, primaryArabicLabels: {} }));
  assert.equal(malformed.status, 400);
  assert.equal((await createFixtureRouteLoader(db, db.superId)(route).PATCH(req({}))).status, 403);
  assert.equal(db.calls.some(c => c.op !== "read"), false);
});
