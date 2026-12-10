import assert from "node:assert/strict";
import test from "node:test";
import { computeCouncilAppreciationText } from "../src/lib/grades/council-appreciation.ts";

test("barème du conseil : bornes et décimales, y compris zéro et vingt", () => {
  const cases = [[0,"Faible"],[6,"Faible"],[6.99,"Faible"],[7,"Insuffisant"],[9.99,"Insuffisant"],[10,"Passable"],[11.99,"Passable"],[12,"Assez bien"],[13.99,"Assez bien"],[14,"Bien"],[15.99,"Bien"],[16,"Très bien"],[17.99,"Très bien"],[18,"Excellent"],[19.99,"Excellent"],[20,"Excellent"]] as const;
  for (const [average, expected] of cases) assert.equal(computeCouncilAppreciationText(average), expected, String(average));
});

test("absence de moyenne ou moyenne invalide : jamais une appréciation Faible", () => {
  for (const average of [null, undefined, NaN, Infinity, -1, 21]) assert.equal(computeCouncilAppreciationText(average), "Conseil à compléter.");
});
