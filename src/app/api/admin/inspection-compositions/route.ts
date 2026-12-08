import { NextRequest, NextResponse } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase-server";
import { getSupabaseServiceClient } from "@/lib/supabaseAdmin";
import { requireInstitutionRole } from "@/lib/auth/server-context";
import { parseSchoolCyclesSettings, resolveSchoolCycleForClass } from "@/lib/school-cycles";
import { normalizeSchoolLevel } from "@/lib/school-levels";
import { primaryEventsForClass, parsePrimaryEventTitle } from "@/lib/grades/primary-evaluation-events";
import { primarySubjectTeachingTrack } from "@/lib/grades/primary-subject-scale";
import { ciPrimaryFrenchEntryForName } from "@/lib/primary-french-reference-ci";
import { readStudentProgramSettings, programsForStudent } from "@/lib/school-student-programs";
import { loadPrimaryClassRoster } from "@/lib/server/primary-class-roster";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: {"Cache-Control":"private, no-store"} });
const keys = ["exploitation_texte","eveil_milieu","orthographe_dictee","mathematiques"];
type Mark = {score:number; scale:number};
type Candidate = {id:string; name:string; matricule:string; gender:string; marks:(Mark|null)[]; excludedByDefault:boolean};
type Identity = {id:string; institution_id:string; full_name:string|null; first_name:string|null; last_name:string|null; matricule:string|null; gender:string|null; lifecycle_status?:string|null};

export async function GET(req: NextRequest) {
  try {
    const srv = getSupabaseServiceClient();
    const access = await requireInstitutionRole(await getSupabaseServerClient(), srv, ["admin","super_admin"] as const);
    if ("error" in access) return reply({error:"Accès non autorisé."},403);
    const instId=access.instId;
    const {data:inst,error:ie}=await srv.from("institutions").select("settings_json,regional_direction").eq("id",instId).maybeSingle();
    if(ie||!inst) return reply({error:"Établissement indisponible."},503);
    const settings=inst.settings_json;
    const school=parseSchoolCyclesSettings(settings);
    if(!school.enabled||!school.enabledCycles.includes("primary")||!(school.teachingTracksByCycle.primary||[]).includes("french")) return reply({error:"Document réservé au primaire français."},403);
    const {data:year,error:ye}=await srv.from("academic_years").select("code").eq("institution_id",instId).eq("is_current",true).order("start_date",{ascending:false}).limit(1).maybeSingle();
    if(ye||!year?.code) return reply({error:"Aucune année active."},409);
    const academicYear=String(year.code);
    // Defaults are scoped to this institution, school year and inspection document only.
    const rawExcluded=(settings as any)?.inspection_composition_exclusions_v1?.[academicYear];
    const excludedIds=new Set<string>(Array.isArray(rawExcluded)?rawExcluded.filter((v:unknown):v is string=>typeof v==="string"):[]);
    const events=primaryEventsForClass(settings,academicYear,"CM2","french").sort((a,b)=>a.date.localeCompare(b.date));
    const code=req.nextUrl.searchParams.get("event")||"";
    if(!code) return reply({events,regionalDirection:inst.regional_direction||""});
    const event=events.find(e=>e.code===code);
    if(!event) return reply({error:"Composition non configurée pour le CM2 français."},400);
    const filled=req.nextUrl.searchParams.get("filled")==="1";
    const {data:classes,error:ce}=await srv.from("classes").select("id,level,academic_year,label").eq("institution_id",instId).eq("academic_year",academicYear).limit(501);
    if(ce||!classes||classes.length>=501) return reply({error:"Liste des classes indisponible ou incomplète."},503);
    const tracks=school.teachingTracksByCycle.primary||[];
    const policies=readStudentProgramSettings(settings).years[academicYear]?.classes||{};
    const candidates=new Map<string,Candidate>();
    const warnings=new Set<string>();
    for(const cls of classes.filter(c=>resolveSchoolCycleForClass(c,school)==="primary"&&normalizeSchoolLevel(c.level,"primary")==="CM2")) {
      const policy=policies[cls.id];
      if(policy&&!policy.tracks.includes("french")) continue;
      if(!policy&&tracks.length>1) return reply({error:"Cursus français/arabe non configuré pour "+cls.label},409);
      const {data:enroll,error:ee}=await srv.from("class_enrollments").select("student_id,students:student_id(id,institution_id,full_name,first_name,last_name,matricule,gender,lifecycle_status)").eq("institution_id",instId).eq("class_id",cls.id).is("end_date",null).limit(1000);
      if(ee||!enroll||enroll.length>=1000) return reply({error:"Liste des inscrits indisponible ou incomplète."},503);
      const roster=await loadPrimaryClassRoster(srv,instId,cls,settings);
      const rows=[...enroll,...(roster?.linkedEnrollments||[])];
      const classCandidates=new Map<string,Candidate>();
      for(const row of rows){
        const student=(Array.isArray(row.students)?row.students[0]:row.students) as unknown as Identity|null;
        if(!student||student.id!==row.student_id||student.institution_id!==instId) return reply({error:"Inscription sans identité valide."},409);
        if(student.lifecycle_status&&student.lifecycle_status!=="active") continue;
        const assigned=policy?programsForStudent(policy,student.id,tracks):tracks;
        if(!assigned.length) return reply({error:"Cursus d'un candidat non renseigné."},409);
        if(!assigned.includes("french")) continue;
        if(classCandidates.has(student.id)) continue;
        if(candidates.has(student.id)) return reply({error:"Un candidat appartient à plusieurs CM2 français. Vérifiez son affectation."},409);
        const name=[student.last_name,student.first_name].filter(Boolean).join(" ").trim()||String(student.full_name||"").trim();
        if(!name) return reply({error:"Nom d'un candidat manquant."},409);
        const candidate={id:student.id,name,matricule:student.matricule||"",gender:student.gender||"",marks:[null,null,null,null],excludedByDefault:excludedIds.has(student.id)};
        classCandidates.set(student.id,candidate); candidates.set(student.id,candidate);
      }
      if(!filled||!classCandidates.size) continue;
      for(let i=0;i<keys.length;i++){
        const subjects=(roster?.subjects||[]).filter(s=>ciPrimaryFrenchEntryForName(s.name)?.code===keys[i]&&primarySubjectTeachingTrack(settings,academicYear,cls.id,s.id)==="french");
        if(subjects.length!==1){warnings.add(cls.label+" : matière non configurée ou ambiguë ("+keys[i]+")");continue;}
        const subject=subjects[0];
        const {data:evals,error:evErr}=await srv.from("grade_evaluations").select("id,title,is_published,publication_status,publication_version").eq("class_id",cls.id).eq("subject_id",subject.id).eq("eval_date",event.date).like("title","MCPE:%").limit(1000);
        if(evErr||!evals||evals.length>=1000) return reply({error:"Évaluations indisponibles."},503);
        const matched=evals.filter(e=>{const m=parsePrimaryEventTitle(e.title);return m?.code===event.code&&m.kind===event.kind&&primarySubjectTeachingTrack(settings,academicYear,cls.id,subject.id,m.track)==="french";});
        if(matched.length>1) return reply({error:"Plusieurs évaluations pour une même matière et composition."},409);
        const evaluation=matched[0];
        if(!evaluation?.is_published||evaluation.publication_status!=="published"){warnings.add(cls.label+" : notes non publiées ("+subject.name+")");continue;}
        const {data:scores,error:se}=await srv.from("grade_published_scores").select("student_id,score,scale,publication_version").eq("institution_id",instId).eq("class_id",cls.id).eq("evaluation_id",evaluation.id).eq("is_current",true).limit(1000);
        if(se||!scores||scores.length>=1000) return reply({error:"Notes publiées indisponibles ou incomplètes."},503);
        const seen=new Set<string>();
        for(const row of scores){
          const candidate=classCandidates.get(row.student_id);
          if(!candidate) continue;
          if(seen.has(row.student_id)||row.publication_version!==evaluation.publication_version) return reply({error:"Publication incohérente."},409);
          seen.add(row.student_id);
          if(row.score===null) continue;
          if(!Number.isFinite(row.score)||!Number.isFinite(row.scale)||row.scale<=0||row.score<0||row.score>row.scale) return reply({error:"Note ou barème invalide."},409);
          candidate.marks[i]={score:row.score,scale:row.scale};
        }
      }
    }
    if(!candidates.size) return reply({error:"Aucun candidat actif en CM2 français."},409);
    const rows=[...candidates.values()].sort((a,b)=>a.name.localeCompare(b.name,"fr",{sensitivity:"base",numeric:true})||a.matricule.localeCompare(b.matricule)||a.id.localeCompare(b.id));
    return reply({event,rows,warnings:[...warnings],regionalDirection:inst.regional_direction||""});
  } catch {
    return reply({error:"Impossible de vérifier la liste des candidats ou leurs résultats."},503);
  }
}
