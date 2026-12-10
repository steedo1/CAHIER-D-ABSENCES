type Row = Record<string, any>;

const text = (value: unknown) => String(value ?? "").trim();
const date = (value: unknown) => {
  const raw = text(value).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) && Number.isFinite(Date.parse(raw)) ? raw : null;
};
const number = (value: unknown) => {
  if (value == null || (typeof value === "string" && !value.trim()) || !["string", "number"].includes(typeof value)) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 && n <= 20 ? Number(n.toFixed(4)) : null;
};

function normalized(value: unknown) {
  return text(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}
function periodIdentity(period: Row, issue: Row) {
  for (const value of [period.short_label, period.label, period.code, issue.period_label, issue.period_key]) {
    const label = normalized(value);
    const trimester = label.match(/^(?:t|trimestre)\s*([123])$/) || label.match(/^([123])\s*(?:er|e|eme)?\s*trimestre$/);
    if (trimester) return "trimestre:" + trimester[1];
    const semester = label.match(/^(?:s|semestre)\s*([12])$/) || label.match(/^([12])\s*(?:er|e|eme)?\s*semestre$/);
    if (semester) return "semestre:" + semester[1];
  }
  const label = normalized(period.short_label || period.label || period.code || issue.period_label);
  if (label) return label;
  const from = date(period.from), to = date(period.to);
  return from && to ? from + "|" + to : "";
}

export function selectOfficialParentBulletins(issues: Row[], allowedIds: string[], now = new Date()) {
  const allowed = new Set(allowedIds);
  const today = now.toISOString().slice(0, 10);
  const newest = new Map<string, Row>();
  // Select the latest official issuance, not the latest generated QR preview.
  for (const issue of issues) {
    const student = text(issue.beneficiary_id);
    const response = issue.snapshot?.response;
    const period = response?.period;
    const item = Array.isArray(response?.items) && response.items.length === 1 ? response.items[0] : null;
    if (issue.document_type !== "bulletin" || !allowed.has(student) || !item || text(item.student_id) !== student || !period) continue;
    const year = text(period.academic_year || response?.class?.academic_year || issue.academic_year);
    const periodKey = periodIdentity(period, issue);
    const from = date(period.from), to = date(period.to);
    const issued = Date.parse(text(issue.issued_at));
    if (!year || !periodKey || !from || !to || from > to || from > today || !Number.isFinite(issued) || issued > now.getTime()) continue;
    const key = JSON.stringify([student, text(issue.institution_id), year, periodKey]);
    const previous = newest.get(key);
    const newer = !previous || issued > Date.parse(previous.issued_at) ||
      (issued === Date.parse(previous.issued_at) && (Number(issue.source_version || 0) > Number(previous.source_version || 0) ||
      (Number(issue.source_version || 0) === Number(previous.source_version || 0) && text(issue.id) > text(previous.id))));
    if (newer) newest.set(key, issue);
  }
  return Array.from(newest.values()).flatMap((issue) => {
    // A cancelled latest version must not silently fall back to an older issue.
    if (issue.status !== "valid") return [];
    const response = issue.snapshot.response;
    const period = response.period, item = response.items[0];
    const year = text(period.academic_year || response.class?.academic_year || issue.academic_year);
    const from = date(period.from), to = date(period.to);
    const rows = Array.isArray(issue.bulletin_qr_codes) ? issue.bulletin_qr_codes : [];
    const matches = rows.filter((qr: Row) => {
      const p = qr.payload || {};
      const expiration = qr.expires_at ? Date.parse(qr.expires_at) : null;
      return text(qr.code) && qr.revoked === false && (expiration === null || (Number.isFinite(expiration) && expiration > now.getTime())) &&
        text(qr.official_issue_id) === text(issue.id) &&
        text(qr.bulletin_key) === text(issue.source_id) &&
        text(p.studentId) === text(issue.beneficiary_id) &&
        text(p.instId) === text(issue.institution_id) &&
        text(p.classId) === text(response.class?.id) &&
        text(p.academicYear) === year && date(p.periodFrom) === from && date(p.periodTo) === to &&
        number(p.s?.g ?? p.general_avg) === number(item.general_avg);
    }).sort((a: Row, b: Row) => text(b.created_at).localeCompare(text(a.created_at)) || text(a.code).localeCompare(text(b.code)));
    const qr = matches[0];
    const names = new Map<string, string>((Array.isArray(response.subjects) ? response.subjects : []).map((subject: Row) => [text(subject.subject_id), text(subject.subject_name)]));
    const results = (Array.isArray(item.per_subject) ? item.per_subject : []).flatMap((subject: Row) => {
      const name = names.get(text(subject.subject_id));
      if (!name || subject.is_assigned === false) return [];
      return [{ name, average: subject.is_nc === true ? null : number(subject.avg20), nc: subject.is_nc === true }];
    });
    return [{
      code: qr ? text(qr.code) : "official:" + text(issue.id),
      url: qr ? "/v/" + encodeURIComponent(text(qr.code)) : null,
      official_number: text(issue.official_number),
      subject_results: results,
      student_id: text(issue.beneficiary_id),
      class_id: response.class?.id || null,
      academic_year: year,
      period_label: text(period.short_label || period.label || period.code || issue.period_label) || "Bulletin",
      period_from: from,
      period_to: to,
      general_avg: number(item.general_avg),
      annual_avg: number(item.annual_avg),
      created_at: issue.issued_at,
    }];
  }).sort((a, b) => text(b.period_to).localeCompare(text(a.period_to)) || text(b.created_at).localeCompare(text(a.created_at)));
}
