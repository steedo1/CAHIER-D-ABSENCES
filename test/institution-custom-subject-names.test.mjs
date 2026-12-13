import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server.js";
import { createMulticycleFixture, createFixtureRouteLoader } from "./helpers/multicycle-fixture.mjs";

const route = "src/app/api/admin/bulletin-templates/route.ts";
const path = "/api/admin/bulletin-templates";
const subjectId = "33333333-3333-4333-8333-333333333333";
const foreignSubjectId = "44444444-4444-4444-8444-444444444444";
const req = (url, method = "GET", body) => new NextRequest("https://example.invalid" + url, {
  method, headers: { origin: "https://example.invalid", "content-type": "application/json" },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

function setup() {
  const db = createMulticycleFixture();
  const schoolB = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  const adminB = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
  db.tables.institutions.push({
    id: schoolB, name: "École B", code_unique: "SCHOOL-B",
    settings_json: { unrelated_setting: "must stay untouched" },
  });
  const userB = db.user(adminB, "admin-b@example.invalid");
  db.users.set(adminB, { user: userB, password: "FixtureOnly2026!" });
  db.tables.profiles.push({ id: adminB, institution_id: schoolB });
  db.tables.user_roles.push({ id: "role-b", profile_id: adminB, institution_id: schoolB, role: "admin" });
  db.tables.institution_subjects.push(
    { id: "school-a-subject", institution_id: db.legacyId, subject_id: subjectId, is_active: true, custom_name: null },
    { id: "school-b-subject", institution_id: schoolB, subject_id: subjectId, is_active: true, custom_name: null },
    { id: "school-b-foreign", institution_id: schoolB, subject_id: foreignSubjectId, is_active: true, custom_name: null },
  );
  db.tables.subjects.push(
    { id: subjectId, name: "Mathématiques" },
    { id: foreignSubjectId, name: "Histoire" },
  );
  return { db, schoolB, adminB };
}

async function get(api) {
  const response = await api.GET();
  assert.equal(response.status, 200, JSON.stringify(await response.clone().json()));
  return response.json();
}

test("school-specific subject labels save and reload without enabling school cycles", async () => {
  const { db } = setup();
  const apiA = createFixtureRouteLoader(db, db.legacyAdminId)(route);
  const before = await get(apiA);
  assert.equal(before.configuration.enabled, false);
  assert.equal(before.subjects.find(row => row.id === subjectId).name, "Mathématiques");

  const saved = await apiA.PATCH(req(path, "PATCH", {
    revision: before.revision,
    customNames: { [subjectId]: "Calcul" },
  }));
  assert.equal(saved.status, 200, JSON.stringify(await saved.clone().json()));
  const after = await get(apiA);
  assert.equal(after.subjects.find(row => row.id === subjectId).name, "Calcul");
  assert.equal(db.tables.subjects.find(row => row.id === subjectId).name, "Mathématiques");
  assert.equal(db.tables.institutions[0].settings_json.school_cycles_v1, undefined);
  assert.equal(db.tables.institutions[0].settings_json.finance.preserved, true);
});

test("custom labels are isolated between institutions sharing the same canonical subject", async () => {
  const { db, schoolB, adminB } = setup();
  const apiA = createFixtureRouteLoader(db, db.legacyAdminId)(route);
  const apiB = createFixtureRouteLoader(db, adminB)(route);
  const beforeA = await get(apiA);
  const beforeB = await get(apiB);

  const saved = await apiA.PATCH(req(path, "PATCH", {
    revision: beforeA.revision,
    customNames: { [subjectId]: "Calcul" },
  }));
  assert.equal(saved.status, 200, JSON.stringify(await saved.clone().json()));

  assert.equal((await get(apiA)).subjects.find(row => row.id === subjectId).name, "Calcul");
  assert.equal((await get(apiB)).subjects.find(row => row.id === subjectId).name, "Mathématiques");
  assert.equal(db.tables.institution_subjects.find(row => row.institution_id === schoolB && row.subject_id === subjectId).custom_name, null);
});

test("school admin cannot rename a subject not assigned to their institution", async () => {
  const { db } = setup();
  const apiA = createFixtureRouteLoader(db, db.legacyAdminId)(route);
  const before = await get(apiA);
  const response = await apiA.PATCH(req(path, "PATCH", {
    revision: before.revision,
    customNames: { [foreignSubjectId]: "Matière interdite" },
  }));
  assert.equal(response.status, 403);
  assert.equal(db.tables.institution_subjects.find(row => row.institution_id === db.legacyId && row.subject_id === subjectId).custom_name, null);
});

test("invalid custom names are rejected without changing stored labels", async () => {
  const { db } = setup();
  const apiA = createFixtureRouteLoader(db, db.legacyAdminId)(route);
  const before = await get(apiA);
  const response = await apiA.PATCH(req(path, "PATCH", {
    revision: before.revision,
    customNames: { [subjectId]: "x".repeat(81) },
  }));
  assert.equal(response.status, 400);
  assert.equal(db.tables.institution_subjects.find(row => row.institution_id === db.legacyId && row.subject_id === subjectId).custom_name, null);
});
