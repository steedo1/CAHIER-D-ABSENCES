// Client-side class-list PDF: no pupil data leaves the browser.
import { averagePalette, type AverageTone } from "./class-list-results";
import { writingPageSize } from "./class-list-writing-layout";
type Column = { label: string; kind: string };
type Section = { columns: Column[]; rows: string[][]; averageTones?: string[] };
type Input = { school: string; classLabel: string; year: string; staff: string[]; columns: Column[]; rows: string[][]; averageTones?: string[]; landscape: boolean; logo?: string; provisional?: boolean; sections?: Section[]; writing?: boolean };

export async function downloadClassListBlob(input: Input): Promise<Blob> {
  const PDFDocument = (await import("pdfkit/js/pdfkit.standalone.js")).default;
  const response = await fetch("/card-fonts/DejaVuSans.ttf");
  if (!response.ok) throw Error("Police PDF indisponible.");
  const font = new Uint8Array(await response.arrayBuffer());
  const doc = new PDFDocument({ autoFirstPage: false, size: "A4", layout: input.landscape ? "landscape" : "portrait",
    margins: { top: 18, bottom: 18, left: 18, right: 18 }, compress: true, info: { Title: (input.provisional ? "Liste provisoire" : "Liste de classe") + " - Mon Cahier", Author: "Mon Cahier" } });
  const chunks: Uint8Array[] = [];
  const done = new Promise<Blob>((resolve, reject) => {
    doc.on("data", chunk => chunks.push(chunk));
    doc.on("error", reject);
    doc.on("end", () => resolve(new Blob(chunks as BlobPart[], { type: "application/pdf" })));
  });
  doc.registerFont("school", font as any);
  doc.font("school");
  const margin = 18;
  const tableWidth = (input.landscape ? 841.89 : 595.28) - 2 * margin;
  const sections = input.sections?.length ? input.sections : [input];
  let section: Section = sections[0];
  let sectionIndex = 0;
  function layoutColumns(columns: Column[]) {
  const fixed: number[] = columns.map(c => c.kind === "col-name" ? 0 : c.kind === "col-no" ? 20
    : c.kind === "col-matricule" ? 70 : c.kind === "col-date" ? 63
    : c.kind === "col-average" ? 39 : c.kind === "col-rank" ? 31
    : c.kind === "col-note" ? (input.landscape ? 44 : 29) : 26);
  const otherWidth = fixed.reduce((a, b) => a + b, 0);
  const ratio = Math.min(1, tableWidth * 0.65 / Math.max(otherWidth, 1));
  const widths = fixed.map(w => w * ratio);
  const nameIndex = columns.findIndex(c => c.kind === "col-name");
  if (nameIndex < 0) throw Error("Liste PDF incomplète.");
  widths[nameIndex] = tableWidth - widths.reduce((a, b) => a + b, 0);
  if (input.writing) {
    const proportions: Record<string, number> = { "col-no": 2.5, "col-matricule": 8, "col-name": 22, "col-affect": 3.5, "col-date": 9, "col-sex": 3, "col-red": 3, "col-average": 6, "col-rank": 6 };
    const reserved = columns.reduce((sum, c) => sum + (proportions[c.kind] || 0), 0);
    const noteCount = columns.filter(c => c.kind === "col-note").length;
    for (let i = 0; i < columns.length; i++) {
      const kind = columns[i].kind;
      widths[i] = tableWidth * (kind === "col-note" ? (100 - reserved) / Math.max(1, noteCount) : proportions[kind] || 0) / 100;
    }
    if (!noteCount) widths[nameIndex] += tableWidth * (100 - reserved) / 100;
  }
  return { widths, nameIndex };
  }
  let { widths, nameIndex } = layoutColumns(section.columns);
  const lineHeight = 12;
  const nameSize = input.writing ? 11 : input.landscape ? 9 : 9.5;
  const cellPadding = input.writing ? 4 : input.landscape ? 3 : 4;
  let y = 0, pageNumber = 0;
  const bottom = () => doc.page.height - 42;
  // Bound every text box: PDFKit otherwise creates pages implicitly when
  // text approaches the bottom margin (even for a one-line footer).
  function footer() {
    const label = "Mon Cahier — www.mon-cahier.com — Page " + pageNumber;
    doc.fontSize(8).fillColor("#475569").text(label, margin, doc.page.height - 34, {
      width: tableWidth, height: 12, align: "center", lineGap: 0,
    });
  }
  function header() {
    doc.addPage();
    pageNumber++;
    const headingX = input.logo ? margin + 34 : margin;
    const headingWidth = tableWidth - (input.logo ? 34 : 0);
    if (input.logo) { try { doc.image(input.logo, margin, 18, { fit: [28, 28] }); } catch { /* Logo optional. */ } }
    doc.fillColor("#111827").fontSize(12).text(input.school, headingX, 18, { width: headingWidth, align: "center" });
    doc.fontSize(13).text((input.provisional ? "LISTE PROVISOIRE — " : "LISTE DE CLASSE — ") + input.classLabel, headingX, doc.y + 3, { width: headingWidth, align: "center" });
    doc.fontSize(9).text("Année scolaire : " + input.year + "  |  Effectif : " + section.rows.length + (sections.length > 1 ? "  |  Volet " + (sectionIndex + 1) + "/" + sections.length : ""), margin, doc.y + 3, { width: tableWidth, align: "center" });
    if (input.staff.length) doc.fontSize(8).text(input.staff.join("  •  "), margin, doc.y + 3, { width: tableWidth, align: "center" });
    y = doc.y + 7;
    doc.fontSize(input.writing ? 9 : 8);
    const h = Math.max(input.writing ? 24 : 20, ...section.columns.map((c, i) => doc.heightOfString(c.label, { width: widths[i] - 4 }) + 6));
    let x = margin;
    section.columns.forEach((c, i) => {
      doc.save().lineWidth(0.45).rect(x, y, widths[i], h).fillAndStroke("#e9edf2", "#4b5563").restore();
      doc.fillColor("#111827").text(c.label, x + 2, y + 3, { width: widths[i] - 4, height: h - 4, align: "center" });
      x += widths[i];
    });
    y += h;

  }
  for (sectionIndex = 0; sectionIndex < sections.length; sectionIndex++) {
  section = sections[sectionIndex];
  ({ widths, nameIndex } = layoutColumns(section.columns));
  header();
  const capacity = input.writing ? writingPageSize(section.rows.length) : Infinity;
  let rowsOnPage = 0;
  for (const [rowIndex, row] of section.rows.entries()) {
    doc.fontSize(nameSize);
    const height = Math.max(input.writing ? 20 : input.landscape ? 14 : 20, ...row.map((value, i) => {
      const size = i === nameIndex ? nameSize : input.writing ? 10 : 8;
      doc.fontSize(size);
      return Math.ceil(doc.heightOfString(value || " ", { width: widths[i] - 4, lineGap: 0 })) + cellPadding;
    }));
    if (rowsOnPage > 0 && (y + height > bottom() || rowsOnPage >= capacity)) { footer(); header(); rowsOnPage = 0; }
    rowsOnPage++;
    let x = margin;
    for (let i = 0; i < widths.length; i++) {
      const tone = section.averageTones?.[rowIndex];
      const palette = section.columns[i].kind === "col-average" && (tone === "pass" || tone === "near" || tone === "low")
        ? averagePalette[tone as AverageTone] : undefined;
      doc.save().lineWidth(0.45).strokeColor("#4b5563").rect(x, y, widths[i], height);
      if (palette) doc.fillAndStroke(palette.fill, "#4b5563"); else doc.stroke();
      doc.restore();
      const value = row[i] || "";
      if (value) doc.fillColor(palette?.text || "#111827").fontSize(i === nameIndex ? nameSize : input.writing ? 10 : 8).text(value, x + 2, y + cellPadding / 2, {
        width: widths[i] - 4, height: height - cellPadding / 2, align: i === nameIndex ? "left" : "center", lineGap: 0,
      });
      x += widths[i];
    }
    y += height;
  }
  if (!section.rows.length) doc.fontSize(10).text("Aucun élève inscrit dans cette classe.", margin, y + lineHeight, { width: tableWidth, align: "center" });
  footer();
  }
  doc.end();
  return done;
}
