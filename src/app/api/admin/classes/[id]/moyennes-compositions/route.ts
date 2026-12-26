import { NextRequest, NextResponse } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase-server";
import { getSupabaseServiceClient } from "@/lib/supabaseAdmin";
import { requireInstitutionRole } from "@/lib/auth/server-context";
import { parseSchoolCyclesSettings, resolveSchoolCycleForClass } from "@/lib/school-cycles";
import { normalizeSchoolLevel } from "@/lib/school-levels";
import { readPrimaryEventsCatalog, parsePrimaryEventTitle, primarySchoolYearIsValid, type PrimaryLevel } from "@/lib/grades/primary-evaluation-events";
import { primarySubjectTeachingTrack } from "@/lib/grades/primary-subject-scale";
import { readStudentProgramSettings } from "@/lib/school-student-programs";
import { loadSpecializedBulletin, type SpecializedBulletinPayload } from "@/lib/server/specialized-bulletin";
import { verifiedCompositionMean } from "@/lib/primary-composition-support";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const reply = (body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
export async function GET(req:NextRequest, context:{params:Promise<{id:string}>}) {
  try {
    const service=getSupabaseServiceClient();
    const access=await requireInstitutionRole(await getSupabaseServerClient(),service,["admin","super_admin"]);
    if("error" in access)return reply({error:"Accès réservé à la direction."},403);
    const {id}=await context.params;
    const year=req.nextUrl.searchParams.get("academic_year")||"";
    if(!primarySchoolYearIsValid(year))return reply({error:"Année scolaire invalide."},400);
    const {data:inst,error:ie}=await service.from("institutions").select("name,code_unique,settings_json").eq("id",access.instId).maybeSingle();
    if(ie||!inst)return reply({error:"Établissement indisponible."},503);
    if(inst.code_unique!=="E020684")return reply({error:"Document non disponible."},403);
    const school=parseSchoolCyclesSettings(inst.settings_json);
    const {data:cls,error:ce}=await service.from("classes").select("id,institution_id,level,label,academic_year,education_type,formation_code,head_teacher_id")
      .eq("institution_id",access.instId).eq("id",id).eq("academic_year",year).maybeSingle();
    if(ce)return reply({error:"Classe indisponible."},503);
    if(!cls||resolveSchoolCycleForClass(cls,school)!=="primary")return reply({error:"Classe primaire introuvable."},404);
    const level=normalizeSchoolLevel(cls.level,"primary") as PrimaryLevel;
    const configured=readStudentProgramSettings(inst.settings_json).years[year]?.classes[id]?.tracks;
    const tracks=(configured||[]).filter((t):t is "french"|"arabic"=>t==="french"||t==="arabic");
    if(!tracks.length)return reply({error:"Le cursus de la classe doit être configuré."},409);
    const events=(readPrimaryEventsCatalog(inst.settings_json).years[year]?.events||[])
      .filter(e=>e.printBulletin&&(e.kind==="official"||(e.kind==="internal"&&/composition/i.test(e.label)))&&e.levels.includes(level)&&e.tracks.some(t=>tracks.includes(t)))
      .sort((a,b)=>a.date.localeCompare(b.date));
    const info={classLabel:cls.label||level,year,tracks,events,institution:inst.name};
    const code=req.nextUrl.searchParams.get("event");
    if(!code)return reply(info);
    const track=req.nextUrl.searchParams.get("track");
    const event=events.find(e=>e.code===code);
    const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Abidjan",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
    if(!event||(track!=="french"&&track!=="arabic")||!tracks.includes(track)||!event.tracks.includes(track)||event.date>today)
      return reply({error:"Composition ou cursus non disponible."},400);
    const result=await loadSpecializedBulletin({service,institutionId:access.instId,schoolClass:cls,settingsJson:inst.settings_json,
      institutionName:inst.name||null,institutionCode:inst.code_unique,
      searchParams:new URLSearchParams({primary_event_code:event.code,academic_year:year,export_light:"1",skip_qr_png:"1"}),
      role:"admin",loadHistoricalFrench:async()=>({status:409,data:{error:"Not a primary event"}})});
    if(!result?.ok)return reply({error:"Résultats indisponibles ou configuration à vérifier."},503);
    const body=await result.json() as {specialized?:SpecializedBulletinPayload};
    if(body.specialized?.cycle!=="primary"||!body.specialized.programs.includes(track))return reply({error:"Résultats de ce cursus indisponibles."},409);
    // The bulletin intentionally admits partial primary reports. For this
    // parent-meeting list, require all assessments actually created for this
    // composition/cursus to be published, and all their marks present for the
    // pupil. Do not invent a mark for an unpublished or missing assessment.
    const {data:evaluations,error:ee}=await service.from("grade_evaluations")
      .select("id,subject_id,title,is_published,publication_status,publication_version")
      .eq("class_id",id).eq("academic_year",year).eq("eval_date",event.date).limit(501);
    if(ee||!evaluations||evaluations.length>=501)return reply({error:"Évaluations indisponibles."},503);
    const expected=evaluations.filter(e=>{
      const marker=parsePrimaryEventTitle(e.title);
      return marker?.code===event.code&&marker.kind===event.kind&&!!e.subject_id&&
        primarySubjectTeachingTrack(inst.settings_json,year,id,e.subject_id,marker.track)===track;
    });
    const allPublished=expected.length>0&&expected.every(e=>e.is_published&&(!e.publication_status||e.publication_status==="published"));
    const versions=new Map(expected.map(e=>[e.id,e.publication_version]));
    const scored=new Map<string,Set<string>>();
    if(allPublished)for(let offset=0;offset<20000;offset+=500){
      const {data:scores,error:se}=await service.from("grade_published_scores").select("student_id,evaluation_id,publication_version,score")
        .eq("institution_id",access.instId).eq("class_id",id).eq("eval_date",event.date).eq("is_current",true)
        .in("evaluation_id",expected.map(e=>e.id)).order("id").range(offset,offset+499);
      if(se||!scores)return reply({error:"Notes publiées indisponibles."},503);
      for(const score of scores)if(score.score!==null&&versions.get(score.evaluation_id)===score.publication_version){
        const ids=scored.get(score.student_id)||new Set<string>();ids.add(score.evaluation_id);scored.set(score.student_id,ids);
      }
      if(scores.length<500)break;
      if(offset+500>=20000)return reply({error:"Liste incomplète."},503);
    }
    const assignedSubjects=new Set(expected.map(e=>e.subject_id));
    const missingRequiredSubjects=new Map<string,string>();
    for(const row of body.specialized.documents)for(const subject of row.document[track]?.subjects||[])
      if(subject.includeInAverage!==false&&!assignedSubjects.has(subject.id))missingRequiredSubjects.set(subject.id,subject.name);
    const rows=body.specialized.documents.flatMap(row=>{
      const program=row.document[track];
      if(!program)return [];
      // EPC bilingual bulletins retain the configured curriculum even when
      // an entire subject has no published assessment. A printable partial
      // bulletin must never be confused with a complete support-list mean.
      const required=program.subjects.filter(subject=>subject.includeInAverage!==false);
      const completeCurriculum=required.length>0&&required.every(subject=>
        typeof subject.average==="number"&&Number.isFinite(subject.average)&&subject.average>=0&&
        typeof subject.denominator==="number"&&Number.isFinite(subject.denominator)&&subject.denominator>0&&
        subject.average<=subject.denominator);
      return [{id:row.studentId,name:[row.document.student.lastName,row.document.student.firstName].filter(Boolean).join(" "),
        ...verifiedCompositionMean(program,completeCurriculum&&allPublished&&scored.get(row.studentId)?.size===expected.length&&row.programReadiness[track]===true,row.problemsByProgram?.[track]??[])}];
    });
    return reply({...info,event,track,rows,assessmentCount:expected.length,missingRequiredSubjects:[...missingRequiredSubjects.values()].sort((a,b)=>a.localeCompare(b,"fr")),unpublishedCount:expected.filter(e=>!e.is_published||(e.publication_status&&e.publication_status!=="published")).length});
  }catch{return reply({error:"Impossible de vérifier les résultats."},503);}
}
