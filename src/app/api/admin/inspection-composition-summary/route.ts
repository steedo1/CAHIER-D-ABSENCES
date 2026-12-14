import { NextRequest, NextResponse } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase-server";
import { getSupabaseServiceClient } from "@/lib/supabaseAdmin";
import { requireInstitutionRole } from "@/lib/auth/server-context";
import { parseSchoolCyclesSettings, resolveSchoolCycleForClass } from "@/lib/school-cycles";
import { normalizeSchoolLevel } from "@/lib/school-levels";
import { readPrimaryEventsCatalog } from "@/lib/grades/primary-evaluation-events";
import { readStudentProgramSettings, programsForStudent } from "@/lib/school-student-programs";
import { loadPrimaryClassRoster } from "@/lib/server/primary-class-roster";
import { loadSpecializedBulletin, type SpecializedBulletinPayload } from "@/lib/server/specialized-bulletin";
import { COMPOSITION_LEVELS, type CompositionLevel, type CompositionPupil } from "@/lib/inspection-composition-summary";

export const dynamic="force-dynamic";
export const runtime="nodejs";
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
type Identity={id:string; institution_id:string; gender:string|null; lifecycle_status?:string|null};

export async function GET(req:NextRequest) {
  try {
    const service=getSupabaseServiceClient();
    const access=await requireInstitutionRole(await getSupabaseServerClient(),service,["admin","super_admin"] as const);
    if("error" in access)return reply({error:"Accès non autorisé."},403);
    const institutionId=access.instId;
    const {data:inst,error:ie}=await service.from("institutions").select("name,code_unique,regional_direction,settings_json").eq("id",institutionId).maybeSingle();
    if(ie||!inst)return reply({error:"Établissement indisponible."},503);
    const settings=inst.settings_json;
    const school=parseSchoolCyclesSettings(settings);
    if(!school.enabled||!school.enabledCycles.includes("primary"))return reply({error:"Document réservé aux établissements primaires."},403);
    const {data:year,error:ye}=await service.from("academic_years").select("code").eq("institution_id",institutionId).eq("is_current",true).order("start_date",{ascending:false}).limit(1).maybeSingle();
    if(ye||!year?.code)return reply({error:"Aucune année scolaire active."},409);
    const academicYear=String(year.code);
    const tracks=(school.teachingTracksByCycle.primary||[]).filter((t):t is "french"|"arabic"=>t==="french"||t==="arabic");
    const events=(readPrimaryEventsCatalog(settings).years[academicYear]?.events||[]).filter(e=>e.tracks.some(t=>tracks.includes(t))).sort((a,b)=>a.date.localeCompare(b.date));
    const code=req.nextUrl.searchParams.get("event")||"";
    if(!code)return reply({events,tracks,regionalDirection:inst.regional_direction||"",academicYear});
    const event=events.find(e=>e.code===code);
    const track=req.nextUrl.searchParams.get("track");
    if(!event||(track!=="french"&&track!=="arabic")||!tracks.includes(track)||!event.tracks.includes(track))return reply({error:"Composition ou cursus non configuré."},400);
    const {data:classes,error:ce}=await service.from("classes").select("id,institution_id,level,label,academic_year,education_type,formation_code,head_teacher_id").eq("institution_id",institutionId).eq("academic_year",academicYear).limit(501);
    if(ce||!classes||classes.length>=501)return reply({error:"Liste des classes indisponible ou incomplète."},503);
    const policies=readStudentProgramSettings(settings).years[academicYear]?.classes||{};
    const pupils=new Map<string,CompositionPupil>();
    const warnings=new Set<string>();
    for(const cls of classes){
      if(resolveSchoolCycleForClass(cls,school)!=="primary")continue;
      const level=normalizeSchoolLevel(cls.level,"primary") as CompositionLevel;
      if(!COMPOSITION_LEVELS.includes(level)){warnings.add("Niveau à vérifier : "+cls.label);continue;}
      const policy=policies[cls.id];
      if(policy&&!policy.tracks.includes(track))continue;
      if(!policy&&tracks.length>1)return reply({error:"Cursus non configuré pour "+cls.label},409);
      const {data:enroll,error:ee}=await service.from("class_enrollments").select("student_id,students:student_id(id,institution_id,gender,lifecycle_status)").eq("institution_id",institutionId).eq("class_id",cls.id).is("end_date",null).limit(1000);
      if(ee||!enroll||enroll.length>=1000)return reply({error:"Liste des inscrits indisponible ou incomplète."},503);
      const roster=await loadPrimaryClassRoster(service,institutionId,cls,settings);
      const classPupils=new Map<string,CompositionPupil>();
      for(const row of [...enroll,...(roster?.linkedEnrollments||[])]){
        const student=(Array.isArray(row.students)?row.students[0]:row.students) as unknown as Identity|null;
        if(!student||student.id!==row.student_id||student.institution_id!==institutionId)return reply({error:"Inscription sans identité valide."},409);
        if(student.lifecycle_status&&student.lifecycle_status!=="active")continue;
        const assigned=policy?programsForStudent(policy,student.id,tracks):tracks;
        if(!assigned.length)return reply({error:"Cursus d’un élève non renseigné."},409);
        if(!assigned.includes(track)||classPupils.has(student.id))continue;
        if(pupils.has(student.id))return reply({error:"Un élève appartient à plusieurs classes pour ce cursus. Vérifiez son affectation."},409);
        const p:CompositionPupil={id:student.id,level,gender:student.gender||"",applicable:event.levels.includes(level),composed:null,average:null};
        pupils.set(p.id,p);classPupils.set(p.id,p);
      }
      if(!event.levels.includes(level)||!classPupils.size)continue;
      // Reuse the exact event-specific bulletin computation. Never recompute
      // coefficients from displayed marks or use unrelated homework.
      const result=await loadSpecializedBulletin({
        service,institutionId,schoolClass:cls,settingsJson:settings,
        institutionName:inst.name||null,institutionCode:inst.code_unique||null,
        searchParams:new URLSearchParams({primary_event_code:event.code,academic_year:academicYear,export_light:"1"}),
        role:"admin",loadHistoricalFrench:async()=>({status:409,data:{error:"Not a primary event"}}),
      });
      if(!result||!result.ok){warnings.add(cls.label+" : résultats de la composition indisponibles ou configuration à vérifier.");continue;}
      const body=await result.json() as {specialized?:SpecializedBulletinPayload};
      if(!body.specialized||body.specialized.cycle!=="primary"){warnings.add(cls.label+" : moteur de composition non disponible.");continue;}
      for(const row of body.specialized.documents){
        const pupil=classPupils.get(row.studentId);
        const program=row.document[track];
        if(!pupil||!program)continue;
        // A published real mark (including zero) proves participation.
        // Missing marks never establish an absence.
        if(program.subjects.some(s=>typeof s.average==="number"&&Number.isFinite(s.average)))pupil.composed=true;
        const avg=program.generalAverage;
        if(row.programReadiness[track]===true&&!(row.problemsByProgram?.[track]||[]).length&&typeof avg==="number"&&Number.isFinite(avg)&&program.denominator>0&&avg>=0&&avg<=program.denominator){
          pupil.average=avg/program.denominator*10;pupil.composed=true;
        }
      }
    }
    if(!pupils.size)return reply({error:"Aucun élève actif pour ce cursus au primaire."},409);
    // Only aggregate inputs; no student names or notes are transmitted.
    return reply({event,track,pupils:[...pupils.values()].map(({id,...p},i)=>({...p,id:String(i+1)})),warnings:[...warnings],academicYear,regionalDirection:inst.regional_direction||""});
  } catch {
    return reply({error:"Impossible de vérifier les résultats de la composition."},503);
  }
}
