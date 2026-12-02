import { NextRequest, NextResponse } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase-server";
import { getSupabaseServiceClient } from "@/lib/supabaseAdmin";
import { requireInstitutionRole } from "@/lib/auth/server-context";
import { parseSchoolCyclesSettings, resolveSchoolCycleForClass, inferSchoolCycleFromLevel } from "@/lib/school-cycles";
import { EPC_DIMBOKRO_CODE } from "@/lib/school-student-programs";
import { canUseInspection, inspectionLevel, calculateInspectionReport, type InspectionStudent } from "@/lib/inspection-effectifs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(request: NextRequest) {
  const supa = await getSupabaseServerClient();
  const srv = getSupabaseServiceClient();
  const access = await requireInstitutionRole(supa, srv, ["admin", "super_admin"]);
  if ("error" in access) return reply({error:"Accès non autorisé."}, access.error === "unauthorized" ? 401 : 403);
  const institutionId = access.instId;
  const {data: institution, error: institutionError} = await srv.from("institutions")
    .select("id,name,code_unique,settings_json,ministry_name")
    .eq("id", institutionId).maybeSingle();
  if (institutionError || !institution) return reply({error:"Établissement indisponible."},503);
  const configuration = parseSchoolCyclesSettings(institution.settings_json);
  if (configuration.enabled && !canUseInspection(configuration)) return reply({error:"Rubrique réservée aux établissements proposant le primaire."},403);

  const {data: activeYear, error: yearError} = await srv.from("academic_years").select("code")
    .eq("institution_id", institutionId).eq("is_current", true)
    .order("start_date", {ascending:false}).limit(1).maybeSingle();
  if (yearError || !activeYear?.code) return reply({error:"Année scolaire active indisponible."},409);
  const year = String(activeYear.code);
  const classes: Array<{id:string; label:string; level:string|null}> = [];
  for (let offset=0; offset<10000; offset+=500) {
    const page = await srv.from("classes").select("id,label,level")
      .eq("institution_id",institutionId).eq("academic_year",year).order("id").range(offset,offset+499);
    if (page.error || !page.data) return reply({error:"Impossible de charger toutes les classes."},503);
    classes.push(...page.data);
    if (page.data.length<500) break;
    if (offset===9500) return reply({error:"Trop de classes pour générer la fiche."},503);
  }
  // Les écoles primaires historiques sans configuration de cycles sont reconnues
  // seulement si tous leurs niveaux sont primaires ou préscolaires.
  const cycleOf = (c: typeof classes[number]) => configuration.enabled
    ? resolveSchoolCycleForClass(c,configuration) : inferSchoolCycleFromLevel(c.level);
  if (!configuration.enabled && (!classes.some(c=>cycleOf(c)==="primary") ||
      classes.some(c=>!["primary","preschool"].includes(cycleOf(c) || ""))))
    return reply({error:"Rubrique réservée aux écoles primaires."},403);
  if (classes.some(c => inferSchoolCycleFromLevel(c.level) === "secondary" || cycleOf(c) === "secondary"))
    return reply({error:"Rubrique réservée aux écoles primaires."},403);
  const primary = classes.filter(c => cycleOf(c)==="primary");
  const dimbokro = institution.code_unique === EPC_DIMBOKRO_CODE;
  const settings = (institution.settings_json || {}) as Record<string,unknown>;
  const school = {academicYear:year,schoolName:String(institution.name || ""),dimbokro,
    inspection:dimbokro ? "IEPP DIMBOKRO BP 272 TEL : 27 30 62 50 62/07 48 84 36 70" : String(settings.inspection_name || settings.iepp || ""),
    locality:dimbokro ? "Dimbokro" : String(settings.locality || settings.city || ""),
    ministry:String(institution.ministry_name || "MINISTÈRE DE L’ÉDUCATION NATIONALE")};
  if (!school.schoolName.trim()) return reply({error:"Nom de l’établissement manquant."},409);
  if (request.nextUrl.searchParams.get("view") === "eligibility") return reply({ok:true,school});
  const levels = new Map<string,string>();
  for (const c of primary) {
    const level = inspectionLevel(c.level);
    if (!level) return reply({error:"Niveau primaire non reconnu : "+c.label+". Vérifiez le niveau de la classe."},409);
    levels.set(c.id,level);
  }
  if (!levels.size) return reply({error:"Aucune classe primaire pour l’année active."},409);

  // Inscriptions administratives actives seulement, sans compter deux fois les liens pédagogiques français/arabe.
  const students: InspectionStudent[] = [];
  const ids = Array.from(levels.keys());
  for (let i=0;i<ids.length;i+=40) {
    for (let offset=0;offset<20000;offset+=500) {
      const page = await srv.from("class_enrollments")
        .select("class_id,student_id,students:student_id(id,institution_id,gender,birthdate,nationality)")
        .eq("institution_id",institutionId).in("class_id",ids.slice(i,i+40)).is("end_date",null)
        .order("id").range(offset,offset+499);
      if (page.error || !page.data) return reply({error:"Impossible de charger tous les élèves."},503);
      for (const row of page.data) {
        const joined = row.students;
        const student = Array.isArray(joined) ? joined[0] : joined;
        if (!student || student.institution_id !== institutionId || student.id !== row.student_id)
          return reply({error:"Une inscription ne correspond pas à un élève de l’établissement."},409);
        students.push({id:String(row.student_id),level:levels.get(row.class_id) || "",gender:student.gender,birthdate:student.birthdate,nationality:student.nationality});
      }
      if (page.data.length<500) break;
      if (offset===19500) return reply({error:"Trop d’inscriptions pour générer la fiche."},503);
    }
  }
  const parts = new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Abidjan",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
  const reference = ["year","month","day"].map(t=>parts.find(p=>p.type===t)?.value).join("-");
  // Ne renvoyer aucune donnée nominative : uniquement les totaux et anomalies par niveau.
  return reply({ok:true,report:calculateInspectionReport(school,reference,students)});
}
