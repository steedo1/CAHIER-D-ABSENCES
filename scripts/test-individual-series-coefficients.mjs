import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const path = "src/app/api/admin/grades/bulletin/route.ts";
const source = fs.readFileSync(path, "utf8");
const ast = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
const names = ["normalizeAsciiToken","normalizeBulletinLevel","normalizeCoeffLevelKey","normalizeStoredLevel","cleanCoeff","pickBestCoeffRow","isCSCALatinOrReligionSubjectMeta","STRICT_OFFICIAL_COEFF_LEVELS","classTrack","mixedSeriesTracks","studentTrackById","studentSubjectConfig"];
const pieces = new Map();
function walk(node) {
  if (ts.isFunctionDeclaration(node) && node.name && names.includes(node.name.text)) pieces.set(node.name.text,node.getText(ast));
  if (ts.isVariableStatement(node) && node.declarationList.declarations.length === 1) {
    const d = node.declarationList.declarations[0];
    if (ts.isIdentifier(d.name) && names.includes(d.name.text)) pieces.set(d.name.text,node.getText(ast));
  }
  ts.forEachChild(node,walk);
}
walk(ast);
for (const name of names) assert.ok(pieces.has(name), name);
const program = names.map(name => pieces.get(name)).join("\n") +
  "\nresult = Object.fromEntries(classStudents.map(s => [s.student_id, {track: studentTrackById.get(s.student_id), maths: studentSubjectConfig(s.student_id, baseMath), latin: studentSubjectConfig(s.student_id, baseLatin), religion: studentSubjectConfig(s.student_id, baseReligion)}]));";
const js = ts.transpileModule(program,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}}).outputText;
for (const [classTrack, a1, a2, coefficient] of [["1ereA2","1ereA1","1ereA2",3],["tleA2","tleA1","tleA2",4]]) {
  const baseMath = {subject_id:"maths",coeff_bulletin:2,include_in_average:true};
  const baseLatin = {subject_id:"latin",coeff_bulletin:1,include_in_average:false};
  const baseReligion = {subject_id:"religion",coeff_bulletin:1,include_in_average:false};
  const context = {classRow:{official_track_code:classTrack},classStudents:[{student_id:"a",official_track_code:a1},{student_id:"b",official_track_code:a2},{student_id:"c",official_track_code:null}],officialCoeffLevel:classTrack,
    coeffRowsBySubject:new Map([["maths",[{level:a1,coeff:coefficient},{level:a2,coeff:2}]]]),
    subjectById:new Map([["latin",{name:"Latin"}],["religion",{name:"Religion"}]]),
    isCSCA:true,isConductSubjectId:()=>false,subjectGradePolicyBySubject:new Map(),baseMath,baseLatin,baseReligion,result:null};
  vm.runInNewContext(js,context);
  const result = context.result;
  assert.equal(result.a.track,a1);
  assert.equal(result.b.track,a2);
  assert.equal(result.c.track,a2);
  assert.equal(result.a.maths.coeff_bulletin,coefficient);
  assert.equal(result.b.maths.coeff_bulletin,2);
  assert.equal(result.c.maths.coeff_bulletin,2);
  assert.equal(result.a.latin,baseLatin);
  assert.equal(result.a.religion,baseReligion);
  assert.equal(result.a.maths.include_in_average,true);
  assert.equal(14*result.a.maths.coeff_bulletin,14*coefficient);
  console.log("OK",a1,a2,"coefficients",coefficient,2);
}
assert.ok(source.includes("if (!hasAssignedSubjectsForClass) return true;"));
assert.ok(source.includes("if (assignedSubjectIds.has(sid)) return true;"));
assert.ok(source.includes("for (const s of individualSubjects)"));
assert.ok(source.includes("studentSubjectConfig(sid, baseSubject)"));
const ui = fs.readFileSync("src/app/admin/notes/bulletins/page.tsx","utf8");
assert.ok(ui.includes("cell?.coeff_bulletin ?? subject.coeff_bulletin"));
assert.ok(ui.includes('item.official_track_code === "1ereA1"'));
assert.ok(ui.includes('item.official_track_code === "tleA1"'));
console.log("OK: coefficient routing, assigned-subject filter, annual and print integration markers. No database writes.");
