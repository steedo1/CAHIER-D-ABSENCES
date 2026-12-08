import assert from "node:assert/strict";
import { test } from "node:test";
import PDFDocument from "pdfkit";
import { professionalCardWarnings, renderProfessionalCardPages, type ProfessionalCard, type ProfessionalSchool } from "../src/lib/professional-card-pdf";

const card: ProfessionalCard = { id: "example", name: "PERSONNE FICTIVE", functionLabel: "Directeur des études", matricule: "DBK-0257", issuedOn: "2026-12-07", expiresOn: "2027-12-07", year: "2026-2027" };
const school: ProfessionalSchool = { id: "example-school", name: "EPC Dimbokro — exemple", phone: null, logo_url: null, country_name: "Côte d’Ivoire", country_motto: null, ministry_name: null, head_name: null, head_title: null };
test("missing assets cannot create an unwatermarked professional card", () => {
  assert.ok(professionalCardWarnings(card, {}).includes("Photo absente"));
  assert.deepEqual(professionalCardWarnings(card, { portrait:"image", logo:"image", signature:"image", stamp:"image" }), []);
  const doc = new PDFDocument({ autoFirstPage: false });
  doc.resume();
  assert.throws(() => renderProfessionalCardPages(doc, [card], school, new Map(), { preview: false }), /Photo absente/);
  doc.end();
});
test("impossible and reversed dates are flagged", () => {
  assert.ok(professionalCardWarnings({ ...card, issuedOn: "2026-02-30" }, {}).includes("Date de délivrance invalide"));
  assert.ok(professionalCardWarnings({ ...card, expiresOn: "2026-01-01" }, {}).includes("Dates incohérentes"));
});
for (const individual of [true, false]) test("preview PDF " + (individual ? "PVC" : "A4"), async () => {
  const doc = new PDFDocument({ autoFirstPage: false });
  const chunks: Buffer[] = [];
  const result = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  renderProfessionalCardPages(doc, [card], school, new Map(), { individual });
  doc.end();
  assert.equal((await result).subarray(0, 5).toString(), "%PDF-");
});
