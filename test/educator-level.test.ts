import assert from "node:assert/strict";
import test from "node:test";
import { canonicalEducatorLevel, educatorAssignmentMatchesRosterClass, assignedRosterEducatorId } from "../src/lib/educator-level";

test("mêmes niveaux de collège sous leurs codes historique et officiel", () => {
  for (const digit of ["3", "4", "5", "6"]) {
    assert.equal(canonicalEducatorLevel(`${digit}e`, "general_secondary"), `${digit}e`);
    assert.equal(canonicalEducatorLevel(`${digit}eme`, "general_secondary"), `${digit}e`);
    assert.equal(canonicalEducatorLevel(`${digit}ème`, "general_secondary"), `${digit}e`);
  }
});

test("les formations non générales et autres niveaux restent inchangés", () => {
  assert.equal(canonicalEducatorLevel("5eme", "technical_secondary"), "5eme");
  assert.equal(canonicalEducatorLevel("1ereD", "general_secondary"), "1ereD");
  assert.equal(canonicalEducatorLevel("2ndeA", "general_secondary"), "2ndeA");
  assert.equal(canonicalEducatorLevel("CAP2", "vocational_secondary"), "CAP2");
});

test("les listes CSCA retrouvent l'éducateur via le niveau historique ou officiel", () => {
  for (const [level, formation_level_code, assigned] of [
    ["6e", "6eme", "6eme"], ["5e", "5eme", "5eme"],
    ["4e", "4eme", "4eme"], ["3e", "3eme", "3eme"],
    ["2A", "2ndeA", "2ndeA"], ["2C", "2ndeC", "2ndeC"],
    ["1D", "1ereD", "1ereD"], ["T D", "tleD", "tleD"],
    ["1A", "", "1A"],
  ]) {
    const classe = {id:"csca-class", level, formation_level_code, education_type:"general_secondary"};
    assert.equal(educatorAssignmentMatchesRosterClass({level:assigned}, classe), true);
    assert.equal(educatorAssignmentMatchesRosterClass({level:assigned,class_id:"another-class"}, classe), false);
  }
  assert.equal(educatorAssignmentMatchesRosterClass({class_id:"ta",level:"TA"},{id:"ta",level:"TA"}), true);
  assert.equal(educatorAssignmentMatchesRosterClass({level:"2ndeA"},{id:"c",level:"2C",formation_level_code:"2ndeC",education_type:"general_secondary"}), false);
  assert.equal(educatorAssignmentMatchesRosterClass({level:"2ndeA"},{id:"c",level:"2A",formation_level_code:"2ndeA",education_type:"technical_secondary"}), false);
});

test("bulletin: class-specific assignment wins and ambiguity never prints a wrong educator", () => {
  const classe = {id:"ta",level:"TA",formation_level_code:"tleA2",education_type:"general_secondary"};
  const rows = [{profile_id:"wrong-role",class_id:"ta"},{profile_id:"level",level:"tleA2"},{profile_id:"assigned",class_id:"ta"}];
  assert.equal(assignedRosterEducatorId(rows,classe,new Set(["level","assigned"])), "assigned");
  assert.equal(assignedRosterEducatorId(rows,classe,new Set(["level"])), "level");
  assert.equal(assignedRosterEducatorId([...rows,{profile_id:"other",class_id:"ta"}],classe,new Set(["assigned","other"])), null);
  assert.equal(assignedRosterEducatorId(rows,classe,new Set()), null);
});
