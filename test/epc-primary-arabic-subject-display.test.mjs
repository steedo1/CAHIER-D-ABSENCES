import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server.js";
import { createPedagogicalFixture } from "./helpers/pedagogical-fixture.mjs";
import { createFixtureRouteLoader } from "./helpers/multicycle-fixture.mjs";
import { epcPrimaryArabicSubjectLabel, epcPrimaryArabicClassSubjectLabel } from "../src/lib/grades/epc-primary-arabic-subject-label.ts";
const ar = "22222222-2222-4222-8222-222222222222";
const cp = "33333333-3333-4333-8333-333333333333";
const frClass = "66666666-6666-4666-8666-666666666666";
const secondary = "77777777-7777-4777-8777-777777777777";
const teacherId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const year = "2026-2027";
const req = path => new NextRequest("https://example.invalid" + path);
function fixture(code = "E020684", override = undefined) {
  const db = createPedagogicalFixture();
  const institution = db.tables.institutions[0];
  institution.code_unique = code;
  const settings = institution.settings_json;
  settings.school_cycles_v1.enabledCycles.push("secondary");
  settings.school_cycles_v1.teachingTracksByCycle.secondary = ["arabic"];
  settings.school_cycles_v1.subjectTracksByCycle.secondary = { [ar]: ["arabic"] };
  settings.school_cycles_v1.subjectTracksByCycle.primary[ar] = ["french", "arabic"];
  settings.school_student_programs_v1 = { version: 1, years: { [year]: { classes: {
    [cp]: { tracks: ["arabic"], students: {} },
    [frClass]: { tracks: ["french"], students: {} },
    [secondary]: { tracks: ["arabic"], students: {} },
  } } } };
  if (override !== undefined) settings.primary_arabic_bulletin_labels_v1 = { [ar]: override };
  db.tables.classes.push(
    { ...db.tables.classes[0], id: frClass, label: "CP1 Français" },
    { ...db.tables.classes[0], id: secondary, label: "6e Arabe", level: "6e" },
  );
  db.tables.academic_years = [{ institution_id: db.legacyId, code: year, is_current: true }];
  db.users.set(teacherId, { user: db.user(teacherId, "teacher@example.invalid") });
  db.tables.profiles.push({ id: teacherId, institution_id: db.legacyId, display_name: "Professeur fictif" });
  db.tables.user_roles.push({ profile_id: teacherId, institution_id: db.legacyId, role: "teacher" });
  const subject = db.tables.institution_subjects.find(row => row.subject_id === ar);
  db.tables.class_teachers = db.tables.classes.map(cls => ({
    institution_id: db.legacyId, class_id: cls.id, subject_id: subject.id,
    teacher_id: teacherId, start_date: "2026-09-01", end_date: null,
    classes: cls, class: cls, teacher: { id: teacherId, display_name: "Professeur fictif" },
    instsub: { id: subject.id, custom_name: null, subj: { id: ar, name: "Lecture" } },
  }));
  db.tables.grade_evaluations.forEach(ev => { ev.teacher_id = teacherId; ev.academic_year = year; });
  db.tables.v_grade_scores_official_for_reports = structuredClone(db.tables.grade_published_scores);
  // Read-only optional sources already exist as empty tables in the fixture.
  db.tables.teacher_timetables = [];
  db.tables.grade_flat_marks = [];
  return db;
}
test("EPC scope: override, fallback, native Arabic, French, secondary, other school and ambiguity", () => {
  const db = fixture("E020684", "القراءة والتعبير"), settings = db.tables.institutions[0].settings_json;
  const context = { institutionCode: "E020684", settings, cycle: "primary", track: "arabic", subjectId: ar, label: "Lecture" };
  assert.equal(epcPrimaryArabicSubjectLabel(context), "القراءة والتعبير");
  assert.equal(epcPrimaryArabicSubjectLabel({ ...context, settings: {} }), "القراءة");
  assert.equal(epcPrimaryArabicSubjectLabel({ ...context, settings: {}, label: "الحساب" }), "الحساب");
  assert.equal(epcPrimaryArabicSubjectLabel({ ...context, track: "french" }), "Lecture");
  assert.equal(epcPrimaryArabicSubjectLabel({ ...context, cycle: "secondary" }), "Lecture");
  assert.equal(epcPrimaryArabicSubjectLabel({ ...context, institutionCode: "OTHER" }), "Lecture");
  const input = { institutionCode: "E020684", settings, classId: cp, academicYear: year, level: "CP1", subjectId: ar, label: "Lecture" };
  assert.equal(epcPrimaryArabicClassSubjectLabel(input), "القراءة والتعبير");
  assert.equal(epcPrimaryArabicClassSubjectLabel({ ...input, classId: frClass }), "Lecture");
  settings.school_student_programs_v1.years[year].classes[cp].tracks = ["french","arabic"];
  assert.equal(epcPrimaryArabicClassSubjectLabel(input), "Lecture");
});
for (const [code, override, expected] of [["E020684", undefined, "القراءة"], ["E020684", "القراءة والتعبير", "القراءة والتعبير"], ["OTHER", "القراءة والتعبير", "Lecture"]]) {
  test(`real teacher menu and admin subject endpoints conserve IDs and scales: ${code} ${override || "default"}`, async () => {
    const db = fixture(code, override), before = structuredClone(db.tables);
    const teacherApi = createFixtureRouteLoader(db, teacherId)("src/app/api/grades/classes/route.ts");
    const result = await teacherApi.GET(req("/api/grades/classes"));
    assert.equal(result.status, 200, JSON.stringify(await result.clone().json()));
    const items = (await result.json()).items;
    const scoped = items.find(i => i.class_id === cp);
    assert.equal(scoped?.subject_name, expected);
    assert.equal(scoped?.subject_id, ar);
    assert.equal(scoped?.configured_scale, 20);
    assert.equal(items.find(i => i.class_id === frClass)?.subject_name, "Lecture");
    assert.equal(items.find(i => i.class_id === frClass)?.configured_scale, 10);
    assert.equal(items.find(i => i.class_id === secondary)?.subject_name, "Lecture");

    const admin = createFixtureRouteLoader(db, db.legacyAdminId);
    const aff = await admin("src/app/api/admin/affectations/current/route.ts").GET(req("/api/admin/affectations/current?education_type=all&academic_year="+year+"&class_id="+cp));
    assert.equal(aff.status, 200, JSON.stringify(await aff.clone().json()));
    const rows = (await aff.json()).items;
    assert.equal(rows.length, 1);
    assert.equal(rows[0].subject.label, expected);
    assert.equal(rows[0].subject.id, "institution-subject-1");
    const allAff = await admin("src/app/api/admin/affectations/current/route.ts").GET(req("/api/admin/affectations/current?education_type=all&academic_year="+year));
    const allRows = (await allAff.json()).items;
    assert.equal(allRows.find(row => row.classes.some(c => c.id === cp))?.subject.label, expected);
    assert.equal(allRows.find(row => row.classes.some(c => c.id === frClass))?.subject.label, "Lecture");

    const subjects = await admin("src/app/api/admin/notes/subjects/route.ts").GET(req("/api/admin/notes/subjects?class_id="+cp));
    assert.equal(subjects.status, 200, JSON.stringify(await subjects.clone().json()));
    assert.equal((await subjects.json()).items.find(row=>row.subject_id===ar)?.label, expected);

    const overview = await admin("src/app/api/admin/grades/register/route.ts").GET(req("/api/admin/grades/register?view=overview&class_id="+cp+"&academic_year="+year));
    assert.equal(overview.status, 200, JSON.stringify(await overview.clone().json()));
    assert.equal((await overview.json()).items.find(row=>row.subject_id==="institution-subject-1")?.subject_label, expected);
    assert.deepEqual(db.tables, before);
    assert.equal(db.calls.some(call => call.op !== "read"), false);
  });
}

test("real class-device menu uses translated names without changing caller scope", async () => {
  const db = fixture();
  const device = "99999999-9999-4999-8999-999999999999";
  db.users.set(device, { user: db.user(device, "class-device@example.invalid") });
  db.tables.profiles.push({ id: device, institution_id: db.legacyId });
  db.tables.user_roles.push({ profile_id: device, institution_id: db.legacyId, role: "class_device" });
  db.tables.classes.find(row => row.id === cp).class_device_auth_user_id = device;
  const before = structuredClone(db.tables);
  const result = await createFixtureRouteLoader(db, device)("src/app/api/grades/classes/route.ts").GET(req("/api/grades/classes"));
  assert.equal(result.status, 200, JSON.stringify(await result.clone().json()));
  const body = await result.json();
  assert.equal(body.mode, "class_device");
  assert.equal(body.items.length, 1);
  assert.equal(body.items[0].class_id, cp);
  assert.equal(body.items[0].subject_id, ar);
  assert.equal(body.items[0].subject_name, "القراءة");
  assert.equal(body.items[0].configured_scale, 20);
  assert.deepEqual(db.tables, before);
  assert.equal(db.calls.some(call => call.op !== "read"), false);
});
