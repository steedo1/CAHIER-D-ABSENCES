import assert from "node:assert/strict";
import test from "node:test";
import { selectOfficialParentBulletins } from "../src/lib/parent-connect/official-bulletins.ts";

const now = new Date("2026-12-10T12:00:00Z");
function issue(id, opts = {}) {
  const student = opts.student || "student-1";
  const period = { short_label: opts.label || "1er Trimestre", from: opts.from || "2026-09-01", to: opts.to || "2026-12-15", academic_year: "2026-2027" };
  const avg = "avg" in opts ? opts.avg : 13.78;
  return { id, institution_id: "school", document_type: "bulletin", source_id: id, source_version: 1, beneficiary_id: student,
    status: opts.status || "valid", issued_at: opts.issued || "2026-12-08T10:00:00Z",
    snapshot: { response: { class: { id: "class" }, period, items: [{ student_id: student, general_avg: avg }] } },
    bulletin_qr_codes: opts.noQR ? [] : [{ code: id, official_issue_id: id, bulletin_key: id, revoked: !!opts.revoked, expires_at: opts.expires || null,
      payload: { studentId: student, instId: "school", classId: "class", academicYear: period.academic_year, periodFrom: period.from, periodTo: period.to, s: { g: "qrAvg" in opts ? opts.qrAvg : avg } } }]
  };
}
const select = rows => selectOfficialParentBulletins(rows, ["student-1"], now);
test("one official bulletin per trimester; draft QR and other children excluded", () => {
  const a = issue("old", { issued: "2026-12-04T10:00:00Z", avg: 13.87 });
  const b = issue("new", { label: "T1" });
  b.bulletin_qr_codes.unshift({ ...b.bulletin_qr_codes[0], code: "draft", official_issue_id: null });
  assert.deepEqual(select([a,b,issue("other",{student:"other"}),issue("future",{label:"T2",from:"2027-01-04",to:"2027-03-31"})]).map(r=>r.code), ["new"]);
  assert.equal(select([a,b])[0].general_avg, 13.78);
});
test("revoked latest issuance never exposes stale bulletin; missing or unsafe QR keeps official results without a link", () => {
  const old = issue("old",{issued:"2026-12-04T10:00:00Z"});
  assert.deepEqual(select([old,issue("new",{status:"revoked"})]),[]);
  for(const opts of [{noQR:true},{revoked:true},{qrAvg:0},{expires:"2026-12-09T00:00:00Z"}]) {
    const result = select([old,issue("new",opts)]);
    assert.equal(result.length, 1);
    assert.equal(result[0].code, "official:new");
    assert.equal(result[0].url, null);
    assert.equal(result[0].general_avg, 13.78);
  }
});
test("subject results come from the frozen official snapshot, even without QR", () => {
  const row = issue("new",{noQR:true});
  row.snapshot.response.subjects = [{subject_id:"math",subject_name:"Mathématiques"}];
  row.snapshot.response.items[0].per_subject = [{subject_id:"math",avg20:15,is_assigned:true}];
  assert.deepEqual(select([row])[0].subject_results,[{name:"Mathématiques",average:15,nc:false}]);
});
test("real zero remains zero and missing average remains null", () => {
  assert.equal(select([issue("zero",{avg:0})])[0].general_avg,0);
  assert.equal(select([issue("missing",{avg:null})])[0].general_avg,null);
});
