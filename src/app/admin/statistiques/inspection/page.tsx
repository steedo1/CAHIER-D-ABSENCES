"use client";

import { useEffect, useState } from "react";
import { FileText, Printer, AlertCircle } from "lucide-react";
import { useSchoolNavigation } from "@/components/admin/SchoolNavigationProvider";
import { buildInspectionEffectifs, loadInspectionSchool, canShowInspection, type InspectionSchool } from "@/lib/inspection-effectifs-dimbokro";

export default function InspectionPage() {
  const nav = useSchoolNavigation();
  const eligible = canShowInspection(nav?.settings);
  const [school, setSchool] = useState<InspectionSchool | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setSchool(null);
    setError("");
    if (!eligible) { setLoading(false); return; }
    setLoading(true);
    void loadInspectionSchool().then(result => {
      if (!active) return;
      setSchool(result);
      if (!result) setError("Cette rubrique est réservée aux écoles primaires.");
    }).catch(() => {
      if (active) setError("Impossible de charger les informations de l’établissement.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [eligible]);

  async function generate() {
    if (!school || busy || !eligible) return;
    const preview = window.open("", "_blank");
    if (!preview) { setError("Autorisez les fenêtres pop-up pour ouvrir l’aperçu."); return; }
    preview.document.body.textContent = "Calcul des effectifs scolaires…";
    setBusy(true);
    setError("");
    try {
      const html = await buildInspectionEffectifs(school);
      if (!html) { preview.close(); return; }
      preview.document.open();
      preview.document.write(html);
      preview.document.close();
      preview.focus();
    } catch (e) {
      preview.close();
      setError(e instanceof Error ? e.message : "Impossible de générer la fiche.");
    } finally { setBusy(false); }
  }

  if (!eligible) return <main className="p-6 text-slate-600">Cette rubrique est réservée aux écoles primaires.</main>;
  return (
    <main className="mx-auto max-w-5xl space-y-6 p-4 md:p-6">
      <header>
        <p className="text-sm font-medium text-slate-500">Statistiques / Inspection</p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">Inspection</h1>
        <p className="mt-1 text-sm text-slate-600">Documents statistiques destinés à l’inspection de l’enseignement primaire.</p>
      </header>
      {loading && <p className="text-sm text-slate-600" role="status">Chargement…</p>}
      {school && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:p-6">
          <div className="flex flex-wrap items-start gap-4">
            <span className="rounded-xl bg-sky-50 p-3 text-sky-700"><FileText className="h-6 w-6" /></span>
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-semibold text-slate-900">État des effectifs scolaires</h2>
              <p className="mt-1 text-sm text-slate-600">Effectifs du CP1 au CM2 par genre, nationalité et tranche d’âge. Les deux tableaux sont calculés automatiquement sur l’ensemble des classes primaires de l’année active.</p>
              <p className="mt-3 text-xs font-medium text-slate-500">Année scolaire : {school.academicYear} · Document A4 portrait</p>
            </div>
          </div>
          {!school.dimbokro && <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-sm font-medium text-slate-700">Inspection (IEPP)
              <input className="block w-full rounded-lg border border-slate-300 px-3 py-2" value={school.inspection} disabled={busy} onChange={e => setSchool(s => s ? {...s, inspection:e.target.value} : s)} />
            </label>
            <label className="space-y-1 text-sm font-medium text-slate-700">Localité
              <input className="block w-full rounded-lg border border-slate-300 px-3 py-2" value={school.locality} disabled={busy} onChange={e => setSchool(s => s ? {...s, locality:e.target.value} : s)} />
            </label>
          </div>}
          <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
            <button type="button" disabled={busy || !school.inspection.trim() || !school.locality.trim()} onClick={generate} className="inline-flex items-center gap-2 rounded-xl bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-50">
              <Printer className="h-4 w-4" /> {busy ? "Calcul des effectifs…" : "Générer la fiche"}
            </button>
            <span className="text-xs text-slate-500">Aperçu, impression ou enregistrement PDF.</span>
          </div>
        </section>
      )}
      {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900"><AlertCircle className="h-5 w-5 shrink-0" />{error}</div>}
    </main>
  );
}
