"use client";

import { useEffect, useRef, useState } from "react";
import { FileSpreadsheet, Printer, RefreshCw } from "lucide-react";
import { buildInspectionEffectifs, loadInspectionSchool, type InspectionSchool } from "@/lib/inspection-effectifs-dimbokro";

const buttonClass = "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50";

export default function InspectionPage() {
  const [school, setSchool] = useState<InspectionSchool | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [html, setHtml] = useState("");
  const preview = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    let active = true;
    void loadInspectionSchool().then(value => {
      if (active) setSchool(value);
    }).catch(() => {
      if (active) setError("Impossible de vérifier le périmètre scolaire. Actualisez la page.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  async function generate() {
    if (!school || busy) return;
    setBusy(true);
    setHtml("");
    setError("");
    try {
      const document = await buildInspectionEffectifs(school);
      if (document) setHtml(document);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Impossible de générer la fiche.");
    } finally {
      setBusy(false);
    }
  }

  function printPreview() {
    if (!html || !preview.current?.contentWindow) return;
    try {
      preview.current.contentWindow.focus();
      preview.current.contentWindow.print();
    } catch {
      setError("L'impression de l'aperçu est indisponible dans ce navigateur. Utilisez Ouvrir le document.");
    }
  }

  function openDocument() {
    if (!html) return;
    const win = window.open("", "_blank");
    if (!win) {
      setError("Autorisez l'ouverture de fenêtres pour consulter le document.");
      return;
    }
    win.opener = null;
    win.document.open();
    win.document.write(html);
    win.document.close();
  }

  return (
    <main className="mx-auto max-w-6xl space-y-5 p-4 md:p-7">
      <header className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h1 className="text-2xl font-bold text-slate-900">Inspection</h1>
        <p className="mt-1 text-sm text-slate-600">Documents administratifs destinés à l’inspection de l’enseignement primaire.</p>
      </header>
      {loading && <p role="status" className="text-sm text-slate-600">Vérification de l’établissement…</p>}
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">{error}</p>}
      {!loading && !school && !error && <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700">Cette rubrique est réservée aux administrateurs des écoles primaires.</p>}
      {school && (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <span className="rounded-xl bg-emerald-50 p-3 text-emerald-800"><FileSpreadsheet aria-hidden="true" className="h-6 w-6" /></span>
              <div>
                <h2 className="text-base font-bold text-slate-900">État des effectifs scolaires</h2>
                <p className="mt-1 text-sm text-slate-600">Deux tableaux : genre, nationalité et tranches d’âge.</p>
                <p className="mt-2 text-xs text-slate-500">{school.schoolName} · {school.academicYear} · CP1 à CM2 · A4 portrait</p>
              </div>
            </div>
            <button type="button" className={buttonClass} onClick={generate} disabled={busy || !school.inspection.trim() || !school.locality.trim()}>
              {html && <RefreshCw aria-hidden="true" className="h-4 w-4" />}
              {busy ? "Calcul des effectifs…" : html ? "Actualiser la fiche" : "Générer la fiche"}
            </button>
          </div>
          {!school.dimbokro && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm font-medium text-slate-700">Inspection (IEPP)
                <input className="block w-full rounded-lg border border-slate-300 p-2" value={school.inspection} disabled={busy} onChange={e => { const value = e.target.value; setSchool(s => s ? {...s, inspection: value} : s); setHtml(""); }} />
              </label>
              <label className="space-y-1 text-sm font-medium text-slate-700">Localité
                <input className="block w-full rounded-lg border border-slate-300 p-2" value={school.locality} disabled={busy} onChange={e => { const value = e.target.value; setSchool(s => s ? {...s, locality: value} : s); setHtml(""); }} />
              </label>
            </div>
          )}
        </section>
      )}
      {school && html && (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold text-slate-900">Aperçu du document</h2>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={buttonClass} onClick={printPreview}><Printer aria-hidden="true" className="h-4 w-4" /> Imprimer / PDF</button>
              <button type="button" onClick={openDocument} className="rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700">Ouvrir le document</button>
            </div>
          </div>
          <iframe ref={preview} title="Aperçu de la fiche des effectifs scolaires" sandbox="allow-same-origin allow-modals" className="h-[72vh] min-h-[420px] w-full rounded-lg border border-slate-200 bg-white" srcDoc={html.replace("</style>", ".toolbar{display:none}</style>")} />
        </section>
      )}
    </main>
  );
}
