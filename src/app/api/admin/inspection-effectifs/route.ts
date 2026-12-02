import { NextRequest, NextResponse } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase-server";
import { getSupabaseServiceClient } from "@/lib/supabaseAdmin";
import { requireInstitutionRole } from "@/lib/auth/server-context";
import { parseSchoolCyclesSettings, inferSchoolCycleFromLevel } from "@/lib/school-cycles";
import { normalizeSchoolLevel } from "@/lib/school-levels";
import { ageAt, genderIndex, nationalityIndex, rangeIndex, blankRows, isDimbokroInspectionSchool } from "@/lib/inspection-effectifs-dimbokro";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const LEVELS = ["CP1","CP2","CE1","CE2","CM1","CM2"];
const reply = (body: unknown, status = 200) => NextResponse.json(body, {status, headers: {"Cache-Control":"no-store"}});

export async function GET(req: NextRequest) {
  const supa = await getSupabaseServerClient();
  const srv = getSupabaseServiceClient();
  const access = await requireInstitutionRole(supa, srv, ["admin","super_admin"] as const);
  if ("error" in access) return reply({error:"Accès non autorisé."},403);
  const instId = access.instId;
  const {data: inst,error: instErr} = await srv.from("institutions").select("id,name,ministry_name,settings_json").eq("id",instId).maybeSingle();
  if (instErr || !inst) return reply({error:"Établissement indisponible."},503);
  const settings = parseSchoolCyclesSettings(inst.settings_json);
  if (!settings.enabled || !settings.enabledCycles.includes("primary") || settings.enabledCycles.includes("secondary")) return reply({error:"Document réservé aux établissements primaires."},403);
  const {data: year,error: yearErr} = await srv.from("academic_years").select("code").eq("institution_id",instId).eq("is_current",true).order("start_date",{ascending:false}).limit(1).maybeSingle();
  if (yearErr || !year?.code) return reply({error:"Aucune année scolaire active."},409);
  const academicYear = String(year.code);
  const schoolName = String(inst.name || "").trim();
  if (!schoolName) return reply({error:"Nom de l’établissement manquant."},409);
  const dimbokro = isDimbokroInspectionSchool(schoolName);
  const raw = (inst.settings_json || {}) as Record<string, unknown>;
  const school = {academicYear,schoolName,dimbokro,
    inspection: dimbokro ? "IEPP DIMBOKRO BP 272 TEL : 27 30 62 50 62/07 48 84 36 70" : String(raw.inspection_name || raw.iepp || ""),
    locality: dimbokro ? "Dimbokro" : String(raw.locality || raw.city || ""),
    ministry: String(inst.ministry_name || "MINISTÈRE DE L’ÉDUCATION NATIONALE")};
  if (req.nextUrl.searchParams.get("report") !== "1") return reply(school);
  const classes = new Map<string,number>();
  for (let offset=0; ; offset+=500) {
    if (offset>=10000) return reply({error:"Trop de classes pour une extraction complète."},503);
    const {data,error} = await srv.from("classes").select("id,level,label").eq("institution_id",instId).eq("academic_year",academicYear).order("id").range(offset,offset+499);
    if (error || !data) return reply({error:"Impossible de charger les classes."},503);
    for (const row of data) {
      const cycle = settings.classCycleById[row.id] || inferSchoolCycleFromLevel(row.level);
      if (cycle === "preschool") continue;
      if (cycle !== "primary") return reply({error:"Un cycle ou niveau de classe doit être vérifié."},409);
      const idx = LEVELS.indexOf(normalizeSchoolLevel(row.level,"primary"));
      if (idx < 0) return reply({error:"Niveau de classe à vérifier : "+row.label},409);
      classes.set(row.id,idx);
    }
    if (data.length<500) break;
  }
  if (!classes.size) return reply({error:"Aucune classe primaire pour cette année."},409);
  const date = new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Abidjan",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
  const reference = ["year","month","day"].map(t=>date.find(p=>p.type===t)?.value).join("-");
  const first=blankRows(12), second=blankRows(10);
  const seen = new Map<string,number>();
  const problems: string[]=[];
  let outsideFirst=0,totalStudents=0;
  const ids=Array.from(classes.keys());
  for (let batch=0;batch<ids.length;batch+=40) {
    for (let offset=0;;offset+=500) {
      if (offset>=20000) return reply({error:"Effectifs trop volumineux pour une extraction complète."},503);
      const {data,error}=await srv.from("class_enrollments").select("id,class_id,student_id,students:student_id(id,institution_id,full_name,gender,birthdate,nationality)").eq("institution_id",instId).in("class_id",ids.slice(batch,batch+40)).is("end_date",null).order("id").range(offset,offset+499);
      if (error || !data) return reply({error:"Impossible de charger tous les élèves."},503);
      for (const row of data) {
        const student = (Array.isArray(row.students) ? row.students[0] : row.students) as unknown as {id:string;institution_id:string;full_name:string|null;gender:string|null;birthdate:string|null;nationality:string|null}|null;
        const level=classes.get(row.class_id)!;
        if (!student || student.institution_id!==instId || !student.id || student.id!==row.student_id) {problems.push("Inscription sans identité valide");continue;}
        if (seen.has(student.id)) {
          if (seen.get(student.id)!==level) problems.push((student.full_name||student.id)+" : plusieurs niveaux administratifs");
          continue;
        }
        seen.set(student.id,level);
        const gender=genderIndex(student.gender), nationality=nationalityIndex(student.nationality), age=ageAt(student.birthdate,reference);
        if (gender<0 || nationality<0 || age===null || age<6) {problems.push((student.full_name||student.id)+" : sexe, nationalité ou âge à vérifier");continue;}
        const range=rangeIndex(age);
        second[level][gender*5+range]++;
        if (range<3) first[level][(nationality*2+gender)*3+range]++;
        else outsideFirst++;
        totalStudents++;
      }
      if (data.length<500) break;
    }
  }
  if (problems.length) return reply({error:problems.length+" fiche(s) à vérifier : "+problems.slice(0,8).join(" ; ")},409);
  return reply({school,reference,first,second,outsideFirst,totalStudents});
}
