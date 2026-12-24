import assert from "node:assert/strict";
import test from "node:test";
import { arabicClassListLevel, arabicClassListSubject, compareArabicClassListStudents, isValidWrittenArabicName }
  from "../src/lib/class-list-arabic";

test("Arabic list labels preserve the actual French grade", () => {
  const expected = {
    CP1: "الصف الأول", CP2: "الصف الثاني", CE1: "الصف الثالث",
    CE2: "الصف الرابع", CM1: "الصف الخامس", CM2: "الصف السادس",
    "6ème": "الصف الأول المتوسط", "5ème": "الصف الثاني المتوسط",
    "4ème": "الصف الثالث المتوسط", "3ème": "الصف الرابع المتوسط",
    "6e": "الصف الأول المتوسط", "5e": "الصف الثاني المتوسط",
    "4e": "الصف الثالث المتوسط", "3e": "الصف الرابع المتوسط",
  };
  for (const [level, arabic] of Object.entries(expected)) {
    assert.equal(arabicClassListLevel(level, level + " — Arabe"), arabic + " (" + level + ")");
  }
  assert.equal(arabicClassListLevel("unknown", "Custom AR"), "Custom AR");
});

test("existing Arabic subject dictionary is reused without changing grade scales", () => {
  assert.deepEqual(arabicClassListSubject("Lecture", "Lect."),
    {header:"القراءة", legend:"القراءة (Lecture)"});
  assert.deepEqual(arabicClassListSubject("Unmapped subject", "Unm."),
    {header:"Unm.", legend:"Unmapped subject"});
});

test("Arabic spelling is optional, bounded and must be Arabic when provided", () => {
  assert.equal(isValidWrittenArabicName("محمد تراوري"), true);
  assert.equal(isValidWrittenArabicName(""), true);
  assert.equal(isValidWrittenArabicName("TRaore OsMane"), false);
  assert.equal(isValidWrittenArabicName("م".repeat(150)), false);
  assert.equal(isValidWrittenArabicName("محمد\nTRAORE"), false);
});

test("Arabic class lists use Arabic alphabet, not French identity order", () => {
  const pupils = [
    { id: "m", full_name: "A. French", full_name_ar: "محمد تراوري" },
    { id: "missing", full_name: "B. French", full_name_ar: null },
    { id: "f", full_name: "C. French", full_name_ar: "فاطمة كوني" },
    { id: "a", full_name: "Z. French", full_name_ar: "أحمد كوني" },
    { id: "b", full_name: "D. French", full_name_ar: "بشير علي" },
  ];
  assert.deepEqual(
    pupils.sort(compareArabicClassListStudents).map(student => student.id),
    ["a", "b", "f", "m", "missing"],
  );
});

test("Arabic sorting ignores vowel marks and keeps French fallback deterministic", () => {
  const pupils = [
    { id: "b", full_name: "ZONGO", full_name_ar: "مُحَمَّد" },
    { id: "a", full_name: "ABDOU", full_name_ar: "محمد" },
    { id: "missingZ", full_name: "ZONGO", full_name_ar: null },
    { id: "missingA", full_name: "ABDOU", full_name_ar: "" },
  ];
  assert.deepEqual(
    pupils.sort(compareArabicClassListStudents).map(student => student.id),
    ["a", "b", "missingA", "missingZ"],
  );
});

import { formatClassDeviceGradeRoster } from "../src/lib/grades/class-device-roster";
import { readFileSync } from "node:fs";

test("Arabic grade entry follows the exact printed order, with French fallback and unchanged grade IDs", () => {
  const enrollments = [
    { student_id: "m", students: { last_name: "ALPHA", first_name: "M", full_name_ar: "محمد تراوري", matricule: "M" } },
    { student_id: "missing", students: { last_name: "BETA", first_name: "M", full_name_ar: null, matricule: "B" } },
    { student_id: "f", students: { last_name: "CHARLIE", first_name: "F", full_name_ar: "فاطمة كوني", matricule: "F" } },
    { student_id: "a", students: { last_name: "ZULU", first_name: "A", full_name_ar: "أحمد كوني", matricule: "A" } },
    { student_id: "b", students: { last_name: "DELTA", first_name: "B", full_name_ar: "بشير علي", matricule: "D" } },
    { student_id: "fallback", students: { full_name: "YAO", full_name_ar: "", matricule: null } },
  ];
  const printed = enrollments.map(row => ({ id: row.student_id, ...row.students }))
    .sort(compareArabicClassListStudents).map(row => row.id);
  const rows = formatClassDeviceGradeRoster(enrollments, true);
  assert.deepEqual(rows.map(row => row.id), printed);
  assert.deepEqual(rows.map(row => row.full_name), ["أحمد كوني", "بشير علي", "فاطمة كوني", "محمد تراوري", "BETA M", "YAO"]);
  const marks = { m: 8, missing: 1, f: 9, a: 7, b: 6, fallback: 5 };
  assert.deepEqual(rows.map(row => marks[row.id as keyof typeof marks]), [7, 6, 9, 8, 1, 5]);
  assert.equal(rows[0].matricule, "A");
  assert.equal(enrollments[0].students.full_name_ar, "محمد تراوري");
});

test("French grade entry keeps its previous display and order even if Arabic spellings exist", () => {
  const rows = formatClassDeviceGradeRoster([
    { student_id: "z", students: { last_name: "ZULU", first_name: "A", full_name_ar: "أحمد", matricule: "z" } },
    { student_id: "a", students: { last_name: "ALPHA", first_name: "Z", full_name_ar: "محمد", matricule: "a" } },
  ], false);
  assert.deepEqual(rows, [
    { id: "a", full_name: "ALPHA Z", matricule: "a" },
    { id: "z", full_name: "ZULU A", matricule: "z" },
  ]);
});

test("grade roster selects Arabic names after the existing authorization and uses the printed-class track policy", () => {
  const route = readFileSync(new URL("../src/app/api/grades/roster/route.ts", import.meta.url), "utf8");
  assert.match(route, /if \(!allowed\)/);
  assert.match(route, /full_name, full_name_ar, matricule/);
  assert.match(route, /configuredTracks\.length === 1 && configuredTracks\[0\] === "arabic"/);
  assert.match(route, /formatClassDeviceGradeRoster\(/);
  assert.ok(route.indexOf("if (!allowed)") < route.indexOf("full_name, full_name_ar, matricule"));
  assert.match(route, /linked\.filter\(row => !ids\.has\(row\.student_id\)\)/);
});
