import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
const page = readFileSync(new URL("../src/app/admin/finance/statistiques-generales/page.tsx",import.meta.url),"utf8");
const print = readFileSync(new URL("../src/lib/school-administration-print.ts",import.meta.url),"utf8");
test("franco-Arabic age report cannot print an undifferentiated administrative roster",()=>{
  assert.match(page,/const ageReportNeedsTrack = specialSchool && availableTracks\.length > 1 && track === "all"/);
  assert.match(page,/function printAgeSummary\(\) \{[\s\S]*?if \(ageReportNeedsTrack\) return;/);
  assert.match(page,/onClick=\{printAgeSummary\} disabled=\{[^}]*ageReportNeedsTrack\}/);
  assert.match(page,/program_class_ids\?\.\[track\]/);
  assert.match(page,/program_class_levels\?\.\[track\]/);
});
test("age report uses compact landscape A4 and a full document print window",()=>{
  assert.match(page,/landscape:true, compact:true/);
  assert.match(print,/window\.open\("", "_blank"\)/);
  assert.doesNotMatch(print,/createElement\("iframe"\)/);
  assert.match(print,/target\.document\.write\(buildSchoolAdministrationReport/);
  assert.match(print,/\.compact th,\.compact td\{padding:2\.5px 3px/);
});
