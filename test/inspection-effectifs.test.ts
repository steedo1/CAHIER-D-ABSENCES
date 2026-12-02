import assert from "node:assert/strict";
import test from "node:test";
import { parseSchoolCyclesSettings } from "../src/lib/school-cycles";
import { canShowInspection, buildInspectionEffectifs } from "../src/lib/inspection-effectifs-dimbokro";

const settings = (enabledCycles: string[]) => ({school_cycles_v1: {version:1, enabled:true, enabledCycles}});
test("Inspection only for configured primary schools, never secondary or mixed", () => {
  assert.equal(canShowInspection(parseSchoolCyclesSettings(null)), false);
  assert.equal(canShowInspection(parseSchoolCyclesSettings(settings(["secondary"]))), false);
  assert.equal(canShowInspection(parseSchoolCyclesSettings(settings(["primary","secondary"]))), false);
  assert.equal(canShowInspection(parseSchoolCyclesSettings(settings(["primary"]))), true);
  assert.equal(canShowInspection(parseSchoolCyclesSettings(settings(["preschool","primary"]))), true);
});
test("official report counts administrative pupils once, not linked Arabic/French duplicates", async () => {
  const original = globalThis.fetch;
  const school = {academicYear:"2026-2027", schoolName:"EPC Dimbokro", inspection:"IEPP DIMBOKRO",locality:"Dimbokro",dimbokro:true,ministry:"Ministère"};
  const date = new Date();
  const born = (date.getUTCFullYear()-9)+"-01-01";
  const pupil = {id:"p1",gender:"M",birthdate:born,nationality:"Ivoirienne"};
  globalThis.fetch = async input => {
    const url = String(input);
    const response = (value: unknown) => new Response(JSON.stringify(value), {status:200});
    if (url.includes("/auth/role")) return response({role:"admin"});
    if (url.includes("/institution/settings")) return response({institution_name:school.schoolName,settings_json:settings(["primary"]),arabic_direct_enrollment:true});
    if (url.includes("/roster")) return response({class:{id:"c"},institution:{id:"i",name:school.schoolName},students:url.includes("/c1/")?[pupil]:[{...pupil,pedagogical_link:true}]});
    if (url.includes("/classes?")) return response({academic_year:school.academicYear,items:[{id:"c1",level:"CP1"},{id:"c2",level:"CE1"}]});
    throw new Error("unexpected URL "+url);
  };
  try {
    const html = await buildInspectionEffectifs(school);
    assert.ok(html);
    assert.match(html, /IEPP DIMBOKRO/);
    assert.match(html, /STRUCTURE ISLAMIQUE/);
    assert.match(html, /<th>CP1<\/th><td>1<\/td><td>0<\/td><td>0<\/td><td class="total">1<\/td>/);
    assert.match(html, /<th>CE1<\/th><td>0<\/td><td>0<\/td><td>0<\/td><td class="total">0<\/td>/);
    assert.match(html, /@page\{size:A4 portrait/);
  } finally { globalThis.fetch = original; }
});
