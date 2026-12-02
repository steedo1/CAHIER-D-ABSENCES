// Compatibilité de la page Inspection et du menu : aucune donnée nominative
// ne quitte le serveur. Le calcul est effectué sur les inscriptions actives.
import { renderInspectionReport, type InspectionReport, type InspectionSchool } from "@/lib/inspection-effectifs";
export type { InspectionSchool } from "@/lib/inspection-effectifs";

export async function loadInspectionSchool(): Promise<InspectionSchool | null> {
  const res = await fetch("/api/admin/inspection/effectifs?view=eligibility",{cache:"no-store"});
  if (res.status===403 || res.status===401) return null;
  const data=await res.json();
  if (!res.ok) throw new Error(data.error || "Établissement indisponible.");
  return data.school || null;
}

export async function buildInspectionEffectifs(school: InspectionSchool) {
  const res=await fetch("/api/admin/inspection/effectifs",{cache:"no-store"});
  const data=await res.json();
  if (!res.ok || !data.report) throw new Error(data.error || "Impossible de calculer les effectifs.");
  const report=data.report as InspectionReport;
  if (report.school.academicYear!==school.academicYear || report.school.schoolName!==school.schoolName)
    throw new Error("L’établissement ou l’année scolaire a changé. Actualisez la page.");
  if (report.problems.length) throw new Error(report.problems.length+" anomalie(s) à corriger avant impression : "+report.problems.slice(0,8).join(" ; ")+(report.problems.length>8?" ; …":"")+". Vérifiez les fiches élèves et les inscriptions.");
  if (report.outsideFirst && !window.confirm(report.outsideFirst+" élève(s) de plus de 18 ans figurent uniquement dans le second tableau, conformément aux tranches du formulaire. Continuer ?")) return null;
  return renderInspectionReport(report,school.inspection,school.locality);
}
