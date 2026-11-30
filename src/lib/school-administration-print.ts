/** Shared, isolated A4 printing for administrative reports. No data writes. */
export type ReportInstitution = {
  institution_name?: string | null; name?: string | null;
  institution_logo_url?: string | null; institution_code?: string | null;
  institution_region?: string | null; country_name?: string | null;
  country_motto?: string | null; ministry_name?: string | null;
  institution_head_name?: string | null; institution_head_title?: string | null;
  settings_json?: unknown;
};

export function htmlText(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  } as Record<string, string>)[ch] || ch);
}

export function reportTable(headers: string[], rows: (string | number)[][], totalRows: number[] = []): string {
  return '<table><thead><tr>' + headers.map(h => '<th>'+htmlText(h)+'</th>').join('') +
    '</tr></thead><tbody>' + rows.map((row, i) => '<tr'+(totalRows.includes(i)?' class="total"':'')+'>'+
    row.map(cell => '<td>'+htmlText(cell)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
}

export type AdministrationReport = {
  institution: ReportInstitution; title: string; year: string; scope: string;
  body: string; note?: string; landscape?: boolean; compact?: boolean; teacher?: boolean;
};

export function buildSchoolAdministrationReport(args: AdministrationReport, origin: string, dateValue = new Date()) {
  const e = htmlText, i = args.institution;
  let logo = "";
  try {
    const url = new URL(i.institution_logo_url || "", origin);
    if (i.institution_logo_url && ["http:", "https:"].includes(url.protocol)) logo = '<img alt="" src="'+e(url.href)+'">';
  } catch { /* optional logo */ }
  const date = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Africa/Abidjan" }).format(dateValue);
  return '<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>'+e(args.title)+'</title><style>'+
  '@page{size:A4 '+(args.landscape?'landscape':'portrait')+';margin:12mm}*{box-sizing:border-box}body{margin:0;font:10.5pt Arial,Helvetica,sans-serif;color:#172033;-webkit-print-color-adjust:exact;print-color-adjust:exact}'+
  '.official{display:flex;justify-content:space-between;gap:20px;border-bottom:2px solid #244654;padding-bottom:10px;align-items:center}.school{display:flex;align-items:center;gap:12px;max-width:52%}.school img{width:48px;height:48px;object-fit:contain}.school strong{font-size:12pt;text-transform:uppercase}.meta{font-size:9pt;line-height:1.5;color:#475569}.national{text-align:right;font-size:9pt;line-height:1.4;max-width:45%}.national strong{font-size:10pt}h1{font-size:18pt;letter-spacing:-.3pt;text-align:center;margin:16px 0 5px;color:#183b47}'+
  '.scope{text-align:center;color:#334155;font-size:10pt;margin:0 0 14px}.summary{border:1px solid #b7c9ca;background:#f0f6f6;padding:9px 12px;margin:12px 0;font-weight:bold;color:#244654}h2{font-size:12pt;margin:16px 0 7px;color:#244654;break-after:avoid}table{border-collapse:collapse;width:100%;margin-bottom:12px;table-layout:auto}thead{display:table-header-group}th,td{border:1px solid #b4bec8;padding:6px 7px;vertical-align:middle;text-align:center;overflow-wrap:anywhere}th{background:#244654;color:white;font-size:9pt;font-weight:bold}td{font-size:10pt}td:first-child,th:first-child{text-align:left}tbody tr:nth-child(even){background:#f5f7f8}tr{break-inside:avoid}tr.total{font-weight:bold;background:#dcebea}'+
  '.compact .official{padding-bottom:6px}.compact .school img{width:40px;height:40px}.compact h1{font-size:16pt;margin:9px 0 3px}.compact .scope{margin:0 0 6px}.compact .summary{padding:5px 9px;margin:6px 0}.compact table{table-layout:fixed;margin-bottom:5px}.compact th,.compact td{padding:2.5px 3px;line-height:1.15;font-size:9pt}.compact th:first-child,.compact td:first-child{width:19%}.compact th:nth-child(2),.compact td:nth-child(2){width:10%}.compact .note{font-size:8pt;margin:5px 0}.compact .signature{margin-top:7px}.compact .signature div:last-child{min-height:42px}.compact .footer{margin-top:3px;padding-top:3px}'+
  '.compact h2{font-size:11pt;margin:7px 0 3px}.compact .teacher th:first-child,.compact .teacher td:first-child{width:6%}.compact .teacher th:nth-child(2),.compact .teacher td:nth-child(2){width:32%}.compact .teacher th:nth-child(3),.compact .teacher td:nth-child(3){width:27%}.compact .teacher th:nth-child(4),.compact .teacher td:nth-child(4){width:35%}.compact .teacher td{font-size:9.5pt;padding:3px 4px}.print-action{display:none}@media screen{body{max-width: '+(args.landscape?'273mm':'186mm')+';margin:16px auto;padding:12px}.print-action{display:block;margin:0 0 12px;padding:8px 16px;background:#244654;color:white;border:0;border-radius:5px;cursor:pointer}}@media print{html,body{margin:0;padding:0;width:auto;max-width:none;height:auto;overflow:visible}.print-action{display:none!important}}'+
  '.teacher td:nth-child(2),.teacher th:nth-child(2),.teacher td:nth-child(3),.teacher td:nth-child(4){text-align:left}.note{font-size:9pt;line-height:1.45;color:#475569}.signature{display:flex;justify-content:space-between;gap:20px;margin-top:18px;break-inside:avoid}.signature div:last-child{text-align:center;min-width:36%;min-height:65px}.footer{border-top:1px solid #cbd5e1;margin-top:10px;padding-top:5px;text-align:center;font-size:8pt;color:#64748b}</style></head><body'+(args.compact?' class="compact"':'')+'>'+
  '<button class="print-action" type="button" onclick="window.print()">Imprimer / Enregistrer en PDF</button><header class="official"><div class="school">'+logo+'<div><strong>'+e(i.institution_name||i.name||"Établissement scolaire")+'</strong><div class="meta">'+e(i.institution_region||"")+(i.institution_code?' · Code : '+e(i.institution_code):'')+'<br>Année scolaire : '+e(args.year||"Non renseignée")+'</div></div></div>'+
  '<div class="national"><strong>'+e(i.country_name||"République de Côte d’Ivoire")+'</strong><br>'+e(i.country_motto||"Union – Discipline – Travail")+'<br>'+e(i.ministry_name||"")+'</div></header><h1>'+e(args.title)+'</h1><p class="scope">'+e(args.scope)+'</p>'+args.body+
  (args.note?'<p class="note">'+e(args.note)+'</p>':'')+'<div class="signature"><div class="meta">Édité le '+e(date)+'</div><div><strong>'+e(i.institution_head_title||"La Direction")+'</strong><br><span class="meta">Signature et cachet</span></div></div><footer class="footer">Mon Cahier · www.mon-cahier.com</footer></body></html>';
}

/** Reserve the top-level print tab synchronously, before any network requests. */
export function openAdministrationPrintWindow(): Window {
  const target = window.open("", "_blank");
  if (!target) throw new Error("Autorisez les fenêtres pop-up pour imprimer ce document.");
  target.document.title = "Préparation du document";
  target.document.body.textContent = "Préparation du document…";
  return target;
}

export function printSchoolAdministrationReport(args: AdministrationReport, reserved?: Window) {
  const target = reserved || openAdministrationPrintWindow();
  if (target.closed) throw new Error("La fenêtre d’impression a été fermée.");
  target.document.open();
  target.document.write(buildSchoolAdministrationReport(args, window.location.origin));
  target.document.close();
  const print = async () => {
    await Promise.all(Array.from(target.document.images).map(img =>
      img.decode().catch(() => undefined)));
    await target.document.fonts?.ready;
    if (target.closed) return;
    target.focus();
    target.print();
  };
  if (target.document.readyState === "complete") void print();
  else target.addEventListener("load", () => void print(), { once:true });
}
