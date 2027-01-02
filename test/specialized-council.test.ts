import { test } from "node:test";
import assert from "node:assert/strict";
import { specializedCouncilRows } from "../src/lib/grades/specialized-council";
import type { SpecializedBulletinPayload } from "../src/lib/server/specialized-bulletin";

const program = (track: "french" | "arabic", average: number | null, rank: number | null) => ({
  track, cycle: "primary", level: "CM1", className: "CM1", year: "2026-2027", period: "Composition 1",
  denominator: track === "arabic" ? 10 : 50, generalAverage: average, rank,
  subjects: [{ id: track, name: track === "arabic" ? "الحديث" : "Mathématiques", coefficient: 1,
    average: track === "arabic" ? 0 : 25, denominator: track === "arabic" ? 10 : 50 }],
});
const payload = { engine: "specialized", cycle: "primary", format: "separate", coefficientSource: "institution",
  programs: ["french", "arabic"], documents: [
    { studentId: "a", ready: true, problems: [], programReadiness: { french: true, arabic: true }, document: {
      student: { id: "a", lastName: "A", firstName: "Test" }, french: program("french", 35, 7), arabic: program("arabic", 9, 1) }},
    { studentId: "b", ready: false, problems: [], programReadiness: { french: false }, document: {
      student: { id: "b", lastName: "B", firstName: "Test" }, french: program("french", 40, 2) }},
  ] } as unknown as SpecializedBulletinPayload;
test("common council adapts only the selected teaching track, keeps official ranks and genuine zero", () => {
  const french = specializedCouncilRows(payload, "french");
  assert.deepEqual(french.items.map(row => [row.student_id, row.general_avg, row.source_rank]), [["a", 14, 7], ["b", null, null]]);
  assert.equal(french.items[0].per_subject[0].avg20, 10);
  assert.equal(french.items[1].per_subject[0].avg20, null);
  const arabic = specializedCouncilRows(payload, "arabic");
  assert.equal(arabic.items.length, 1);
  assert.equal(arabic.items[0].general_avg, 18);
  assert.equal(arabic.items[0].source_rank, 1);
  assert.equal(arabic.items[0].per_subject[0].avg20, 0);
  assert.equal(arabic.subjects[0].subject_name, "الحديث");
  assert.equal(payload.documents[0].document.french?.generalAverage, 35);
});
test("unavailable teaching track is rejected, never sent to legacy calculation", () => {
  assert.throws(() => specializedCouncilRows({...payload, programs:["french"]}, "arabic"), /pas disponible/);
});
