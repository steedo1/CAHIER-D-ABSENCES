import assert from "node:assert/strict";
import test from "node:test";
import {gradeEntryClosed} from "../src/lib/grade-entry-state";
test("automatic closure preserves official dates",()=>{
  assert.equal(gradeEntryClosed({end_date:"2026-12-04"},"2026-12-04"),false);
  assert.equal(gradeEntryClosed({end_date:"2026-12-04"},"2026-12-08"),true);
});
test("manual opening and inactive period",()=>{
  assert.equal(gradeEntryClosed({end_date:"2026-12-04",entry_state:"open"},"2026-12-08"),false);
  assert.equal(gradeEntryClosed({end_date:"2026-12-04",entry_state:"open",is_active:false},"2026-12-08"),true);
});
test("manual closure and independent periods",()=>{
  assert.equal(gradeEntryClosed({end_date:"2027-03-12",entry_state:"closed"},"2026-12-08"),true);
  assert.equal(gradeEntryClosed({end_date:"2027-03-12",entry_state:"auto"},"2026-12-08"),false);
});
