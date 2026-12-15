import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import { getSupabaseServerClient } from "@/lib/supabase-server";
import { getSupabaseServiceClient } from "@/lib/supabaseAdmin";
import { requireInstitutionRole } from "@/lib/auth/server-context";
import { parseSchoolCyclesSettings } from "@/lib/school-cycles";
import { isBilingualSchool } from "@/lib/school-student-programs";
import { listApplicableGradePeriods } from "@/lib/education-grading-periods";
import { DespsSourceError, readDespsEnrollmentPages } from "@/lib/desps-export";
import { GET as loadBulletin } from "@/app/api/admin/grades/bulletin/route";
import { buildQuarterlyReport, type ReportClass } from "@/lib/quarterly-report";
import { fillQuarterlyAdministrativeWorkbook } from "@/lib/quarterly-admin-workbook";
import { reportTerm, reportClassInfo, individualPromotion, reportGender, reportAge, reportNationality, officialQuarterlyAverage } from "@/lib/quarterly-report-source";
export const dynamic="force-dynamic";
export const runtime="nodejs";
const headers={"Cache-Control":"no-store"};
const fail=(error:string,message:string,status=400)=>NextResponse.json({ok:false,error,message},{status,headers});
type StudentMeta={gender:string|null;birthdate:string|null;nationality:string|null;is_repeater:boolean|null;is_affecte:boolean|null;institution_id:string|null};
type Enrollment={student_id:string;official_track_code:string|null;students:StudentMeta|StudentMeta[]|null};
type Item={student_id:string;general_avg?:number|null;admin_forced_nc?:boolean|null;general_avg_status?:string|null};
export async function GET(req:NextRequest){
 const client=await getSupabaseServerClient(),service=getSupabaseServiceClient();
 const ctx=await requireInstitutionRole(client,service,["admin","super_admin","file_correspondent"]);
 if("error" in ctx)return fail("FORBIDDEN","Accès établissement requis.",ctx.error==="unauthorized"?401:403);
 const institutionId=ctx.instId,params=req.nextUrl.searchParams;
 const year=String(params.get("academic_year")||"").trim(),term=Number(params.get("term"));
 const administrative=params.get("report_format")==="administrative";
 const scope=administrative?"secondary":params.get("scope")||"secondary";
 if(!/^\d{4}-\d{4}$/.test(year)||![1,2,3].includes(term)||!["secondary","all","primary"].includes(scope))return fail("INVALID_SELECTION","Sélectionnez une année, un trimestre et un périmètre valides.");
 try{
  const {data:school,error:schoolError}=await service.from("institutions").select("id,name,status,email,head_name,head_title,settings_json").eq("id",institutionId).maybeSingle();
  if(schoolError||!school)return fail("SCHOOL_UNAVAILABLE","Impossible de vérifier l’établissement.",503);
  // The existing production application deliberately keeps bilingual curricula separate.
  // The supplied administrative template has no track field. Do not aggregate incompatible curricula.
  if(isBilingualSchool(parseSchoolCyclesSettings(school.settings_json)))return fail("BILINGUAL_REPORT_REQUIRES_MODEL","Pour cet établissement franco-arabe, les deux enseignements doivent rester distincts. Utilisez Rapports scolaires pour leurs résultats. Le canevas administratif doit être validé séparément.",422);
  const rawClasses=await readDespsEnrollmentPages((from,to)=>service.from("classes").select("id,label,code,level,official_track_code,education_type").eq("institution_id",institutionId).eq("academic_year",year).order("id").range(from,to));
  const classes=rawClasses.map(raw=>({raw,info:reportClassInfo(raw)})).filter(({raw,info})=>{
   if(scope==="secondary")return !["Primaire","Maternelle"].includes(info.cycle)&&(!raw.education_type||raw.education_type==="general_secondary");
   if(scope==="primary")return info.cycle==="Primaire";
   return info.cycle!=="Maternelle";
  });
  if(!classes.length)return fail("NO_CLASSES","Aucune classe évaluée dans ce périmètre.",422);
  const seen=new Set<string>(),data:ReportClass[]=[];
  for(const {raw,info} of classes){
   const {items:applicable}=await listApplicableGradePeriods(service,institutionId,year,raw.id);
   const choices=applicable.filter(p=>p.is_active!==false&&p.start_date&&p.end_date&&reportTerm(p)===term);
   if(choices.length!==1)return fail("AMBIGUOUS_PERIOD","Trimestre absent ou ambigu pour "+info.label+". Vérifiez les périodes de la classe.",422);
   const period=choices[0];
   const enrollments=await readDespsEnrollmentPages<Enrollment>((from,to)=>service.from("class_enrollments").select("student_id,official_track_code,students(gender,birthdate,nationality,is_repeater,is_affecte,institution_id)").eq("class_id",raw.id).is("end_date",null).lte("start_date",new Date().toISOString().slice(0,10)).order("student_id").range(from,to) as unknown as PromiseLike<{data:Enrollment[]|null;error:unknown}>);
   const roster=new Map<string,{entry:Enrollment;meta:StudentMeta}>();
   for(const entry of enrollments){
    const id=String(entry.student_id||""),meta=Array.isArray(entry.students)?entry.students[0]:entry.students;
    if(!id||!meta||meta.institution_id!==institutionId||roster.has(id)||seen.has(id))return fail("ROSTER_CONFLICT","Inscription active incohérente ou en double : "+info.label+".",409);
    roster.set(id,{entry,meta});seen.add(id);
   }
   const url=new URL("/api/admin/grades/bulletin",req.url);
   url.search=new URLSearchParams({class_id:raw.id,academic_year:year,period_id:period.id,from:period.start_date!,to:period.end_date!,published:"true",export_light:"true",active_only:"true"}).toString();
   // Same authenticated request context, same production engine, no network redirect or QR generation.
   const response=await loadBulletin(new NextRequest(url,{headers:req.headers}));
   const bulletin=await response.json().catch(()=>null);
   if(!response.ok||bulletin?.ok!==true)return fail("BULLETIN_UNAVAILABLE","Bulletin officiel indisponible : "+info.label+".",502);
   if(bulletin.class?.id!==raw.id||bulletin.class?.academic_year!==year||bulletin.period?.from!==period.start_date||bulletin.period?.to!==period.end_date)return fail("BULLETIN_SCOPE_MISMATCH","Le bulletin ne correspond pas au trimestre sélectionné : "+info.label+".",409);
   if(bulletin.specialized?.engine==="specialized")return fail("SPECIALIZED_REPORT","Cette classe utilise un bulletin spécialisé. Utilisez Rapports scolaires pour ce programme.",422);
   if(!Array.isArray(bulletin.items))return fail("BULLETIN_INVALID","Réponse du bulletin invalide : "+info.label+".",502);
   // Le moteur bulletin retire les élèves NC de classStudents avant de construire
   // bulletin.items : leurs identifiants ne peuvent donc pas être déduits de ces items.
   // Lire la décision NC à sa source pour aligner le bilan sans toucher aux inscriptions.
   const {data:ncRows,error:ncError}=await service.from("bulletin_nc_overrides")
    .select("student_id")
    .eq("institution_id",institutionId)
    .eq("class_id",raw.id)
    .eq("academic_year",year)
    .eq("period_from",period.start_date!)
    .eq("period_to",period.end_date!)
    .eq("scope","period")
    .eq("is_nc",true);
   if(ncError)return fail("NC_DECISIONS_UNAVAILABLE","Impossible de vérifier les décisions NC du trimestre : "+info.label+".",503);
   const forcedNcIds=new Set((ncRows||[]).map(row=>String(row.student_id||"")).filter(Boolean));
   const effectiveRoster=new Map([...roster].filter(([id])=>!forcedNcIds.has(id)));
   const items=new Map<string,Item>();
   for(const item of bulletin.items as Item[]){
    if(item.admin_forced_nc===true)continue;
    if(!effectiveRoster.has(item.student_id)||items.has(item.student_id))return fail("ROSTER_MISMATCH","Le bulletin et les inscriptions actives divergent : "+info.label+".",409);
    items.set(item.student_id,item);
   }
   if(items.size!==effectiveRoster.size)return fail("ROSTER_MISMATCH","Le bulletin et les inscriptions actives divergent : "+info.label+".",409);
   // Conserver tous les inscrits dans l'effectif du rapport, y compris les NC.
   // Les NC gardent une moyenne nulle et ne participent donc pas au classement.
   const students:ReportClass["students"]=[];
   for(const [id,{entry,meta}] of roster){
    students.push({average:forcedNcIds.has(id)?null:officialQuarterlyAverage(items.get(id)),gender:reportGender(meta.gender),assigned:typeof meta.is_affecte==="boolean"?meta.is_affecte:null,age:reportAge(meta.birthdate,year),nationalityIvory:reportNationality(meta.nationality),repeater:typeof meta.is_repeater==="boolean"?meta.is_repeater:null,promotion:individualPromotion(entry.official_track_code,info.promotion)});
   }
   data.push({...info,students});
  }
  const report=buildQuarterlyReport(data);
  if(!administrative)return NextResponse.json({ok:true,institutionName:String(school.name||"Établissement"),academicYear:year,periodLabel:["","1er trimestre","2e trimestre","3e trimestre"][term],...report},{headers});
  // Preserve the model's nine original sheets and group physical classes.
  const template=await fs.readFile(path.join(process.cwd(),"src/templates/desps/rapport_trimestriel.xlsx"));
  const status=String(school.status||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  const head=String(school.head_title||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  const bytes=fillQuarterlyAdministrativeWorkbook(template,data,{name:String(school.name||"Établissement"),year,term:term as 1|2|3,status:status.includes("confessionnel")?"CONFESSIONNEL":status.includes("laic")?"LAÏC":"",director:head.includes("directeur")&&head.includes("etude")?String(school.head_name||""):"",email:String(school.email||"")});
  const ab=new ArrayBuffer(bytes.length);new Uint8Array(ab).set(bytes);
  return new Response(ab,{headers:{...headers,"Content-Type":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","Content-Disposition":'attachment; filename="rapport-trimestriel-'+term+'-'+year+'.xlsx"'}});
 }catch(error){
  if(error instanceof DespsSourceError)return fail(error.code,error.message,error.status);
  const message=error instanceof Error?error.message:"";
  if(message.startsWith("UNSUPPORTED_LEVELS:"))return fail("UNSUPPORTED_LEVELS","Le canevas ne contient pas les classes : "+message.slice("UNSUPPORTED_LEVELS:".length)+". Aucun fichier incomplet n’a été généré.",422);
  console.error("[quarterly-report] generation failed",error instanceof Error?error.name:"unknown");
  return fail("REPORT_GENERATION_FAILED","Impossible de produire le rapport complet. Réessayez.",500);
 }
}
