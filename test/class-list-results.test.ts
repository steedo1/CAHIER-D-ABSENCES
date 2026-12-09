import assert from "node:assert/strict";
import { test } from "node:test";
import { rosterAverageTone, compareRosterMerit, rosterSeriesFamily, rosterSeriesValues } from "../src/lib/class-list-results";

test("average colors use the actual denominator and leave missing values uncolored", () => {
  const result = (average: number | null, denominator = 20) => ({ average, denominator, rank: null });
  assert.equal(rosterAverageTone(result(10)), "pass");
  assert.equal(rosterAverageTone(result(9.99)), "near");
  assert.equal(rosterAverageTone(result(8)), "near");
  assert.equal(rosterAverageTone(result(7.99)), "low");
  assert.equal(rosterAverageTone(result(5, 10)), "pass");
  assert.equal(rosterAverageTone(result(4, 10)), "near");
  assert.equal(rosterAverageTone(result(null)), undefined);
});
test("series ranks use the cohort size, competition ties, and exclude unknown series", () => {
  const values = { a: {average: 14, rank: 1}, b: {average: 14, rank: 1}, c: {average: 11, rank: 4}, d: {average: 15, rank: 1}, e: {average: null, rank: null}, f: {average: 16, rank: 1} };
  const series = new Map([["a","1ereA1"],["b","1ereA1"],["c","1ereA1"],["d","1ereA2"],["e","1ereA1"],["f",""]]);
  const result = rosterSeriesValues(values, series, ["1ereA1","1ereA2"]);
  assert.deepEqual([result.a.rank,result.b.rank,result.c.rank,result.d.rank,result.e.rank,result.f.rank], [1,1,3,1,null,null]);
  assert.equal(result.a.size, 4);
  assert.equal(result.d.size, 1);
  assert.equal(rosterSeriesValues(values, new Map(), ["1ereA1","1ereA2"]), values);
  assert.deepEqual(["a","b","c","d","e","f"].sort((a,b) => compareRosterMerit(result[a],result[b],true)), ["d","a","b","c","e","f"]);
});
test("normal merit respects rank and stable ties", () => {
  const values = { a: {average: 14, rank: 2}, b: {average: 15, rank: 1}, c: {average: 14.01, rank: 2}, d: {average: 16, rank: null} };
  assert.deepEqual((["a","b","c","d"] as const).slice().sort((a,b) => compareRosterMerit(values[a],values[b])), ["b","a","c","d"]);
  assert.equal(rosterSeriesFamily("Première A", null, []), "1ere");
  assert.equal(rosterSeriesFamily("Tle A", null, []), "tle");
  assert.equal(rosterSeriesFamily("3e 1", null, []), null);
});
