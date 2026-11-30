"use client";
import { useState } from "react";
import { Printer } from "lucide-react";
import { useSchoolNavigation } from "@/components/admin/SchoolNavigationProvider";
import { parseSchoolCyclesSettings, resolveSchoolCycleForClass, inferSchoolCycleFromLevel, type SchoolCycle, type TeachingTrack } from "@/lib/school-cycles";
import { readStudentProgramSettings } from "@/lib/school-student-programs";
import { printSchoolAdministrationReport, openAdministrationPrintWindow, htmlText, reportTable, type ReportInstitution } from "@/lib/school-administration-print";

type ClassRow = {id:string; name?:string|null; label?:string|null; code?:string|null; level?:string|null; academic_year?:string|null};
type Service = {teacher:{id:string;display_name:string|null}; subject:{label:string}; classes:ClassRow[]};
type Master = {id:string; class_id:string; display_name:string; account_profile_id?:string|null};
type Directory = {enabled?:boolean; academic_year?:string|null; items?:Master[]; classes?:ClassRow[]};
type Person = {name:string; classes:Map<string,string>; subjects:Set<string>};
const cycleLabels = {all:"Tous les cycles",preschool:"Préscolaire",primary:"Primaire",secondary:"Secondaire"};
const trackLabels = {all:"Tous les enseignements",french:"Français",arabic:"Arabe",unknown:"Non renseigné",ordinary:"Enseignement général"};
const canonical = (name:string)=>name.normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim().replace(/\s+/g," ");

async function read<T>(url:string):Promise<T>{
  const r=await fetch(url,{cache:"no-store"});
  if(!r.ok) throw new Error("Impossible de charger les données nécessaires ("+r.status+").");
  return await r.json() as T;
}

export default function TeacherDirectoryPrint(){
  const nav=useSchoolNavigation();
  const special=nav?.settings.enabled===true;
  const [cycle,setCycle]=useState<SchoolCycle|"all">("all");
  const [track,setTrack]=useState<TeachingTrack|"all">("all");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  async function print(){
    setBusy(true);setError("");
    let target: Window | undefined;
    try{
      target = openAdministrationPrintWindow();
      const [institution,services]=await Promise.all([
        read<ReportInstitution>("/api/admin/institution/settings"),
        read<{items:Service[];academic_year:string|null}>("/api/admin/affectations/current?education_type=all"),
      ]);
      const settings=parseSchoolCyclesSettings(institution.settings_json);
      const actualCycle=settings.enabled?cycle:"all";
      const actualTrack=settings.enabled?track:"all";
      const primary=settings.enabled && settings.enabledCycles.includes("primary") && (actualCycle==="all"||actualCycle==="primary")
        ? await read<Directory>("/api/admin/primary-class-teachers") : null;
      const year=services.academic_year||primary?.academic_year||"";
      if(!year) throw new Error("Année scolaire active introuvable.");
      if(primary?.academic_year && primary.academic_year!==year) throw new Error("Les années scolaires des deux répertoires ne correspondent pas.");
      const policy=readStudentProgramSettings(institution.settings_json).years[year]?.classes||{};
      const groups=new Map<string,Map<string,Person>>();
      const getCycle=(c:ClassRow)=>settings.enabled?resolveSchoolCycleForClass(c,settings):inferSchoolCycleFromLevel(c.level)||"secondary";
      function groupKeys(c:ClassRow):string[]{
        if(actualCycle!=="all"&&getCycle(c)!==actualCycle)return [];
        if(!settings.enabled)return ["ordinary"];
        const explicit=policy[c.id]?.tracks;
        const offered=settings.teachingTracksByCycle[getCycle(c)]||[];
        const tracks=explicit?.length?explicit:offered.length===1?offered:[];
        if(actualTrack!=="all")return tracks.includes(actualTrack)?[actualTrack]:[];
        return tracks.length?tracks:["unknown"];
      }
      function add(key:string,name:string,c:ClassRow,subject:string){
        for(const section of groupKeys(c)){
          const people=groups.get(section)||new Map<string,Person>();
          const item=people.get(key)||{name,classes:new Map<string,string>(),subjects:new Set<string>()};
          item.classes.set(c.id,c.name||c.label||c.code||"Classe non renseignée");
          if(subject&&subject!=="—")item.subjects.add(subject);
          people.set(key,item);groups.set(section,people);
        }
      }
      for(const item of services.items||[]){
        for(const c of item.classes||[]){
          if(c.academic_year&&c.academic_year!==year)continue;
          add(item.teacher.id,item.teacher.display_name||"Nom non renseigné",c,item.subject.label);
        }
      }
      for(const master of primary?.items||[]){
        const c=primary?.classes?.find(x=>x.id===master.class_id);
        if(!c)continue;
        const matched=(services.items||[]).filter(s=>canonical(s.teacher.display_name||"")===canonical(master.display_name)&&s.classes.some(x=>x.id===c.id));
        const identities=[...new Set(matched.map(s=>s.teacher.id))];
        const key=master.account_profile_id||(identities.length===1?identities[0]:"master:"+master.id);
        add(key,master.display_name,c,"Titulaire de classe");
      }
      const unique=new Set<string>();
      let body="";
      for(const section of ["french","arabic","ordinary","unknown"]){
        const people=groups.get(section);
        if(!people?.size)continue;
        const ordered=[...people.entries()].sort((a,b)=>a[1].name.localeCompare(b[1].name,"fr",{sensitivity:"base"}));
        ordered.forEach(([key])=>unique.add(key));
        const rows=ordered.map(([,p],i)=>[i+1,p.name,[...p.classes.values()].sort((a,b)=>a.localeCompare(b,"fr",{numeric:true})).join(" · "),[...p.subjects].sort((a,b)=>a.localeCompare(b,"fr")).join(" · ")||"—"]);
        body+='<h2>'+htmlText(trackLabels[section as keyof typeof trackLabels])+' — '+people.size+' enseignant(s)</h2><div class="teacher">'+reportTable(["N°","Nom et prénoms","Classes","Disciplines / fonction"],rows)+'</div>';
      }
      if(!unique.size)throw new Error("Aucun enseignant affecté dans le périmètre sélectionné.");
      printSchoolAdministrationReport({
        institution,title:"Liste nominative des enseignants",year,
        scope:cycleLabels[actualCycle]+" · "+trackLabels[actualTrack],landscape:false,compact:true,
        body:'<div class="summary">'+unique.size+' enseignant(s) distinct(s) dans le périmètre</div>'+body,
        note:"Liste des affectations actives et des titulaires de classe enregistrés. Un enseignant intervenant dans les deux enseignements figure dans chaque section, mais une seule fois dans le total général. Les comptes sans affectation ni classe de rattachement ne sont pas inclus.",
      }, target);
    }catch(e){target?.close();setError(e instanceof Error?e.message:"Impression impossible.");}
    finally{setBusy(false);}
  }
  return <div className="my-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
    <div className="flex flex-wrap items-end gap-3">
      {special&&<>
        <label className="text-xs font-semibold text-slate-700">Cycle
          <select className="mt-1 block rounded-lg border bg-white px-3 py-2 text-sm" value={cycle} onChange={e=>setCycle(e.target.value as SchoolCycle|"all")}>
            <option value="all">Tous les cycles</option>
            {nav?.settings.enabledCycles.map(c=><option key={c} value={c}>{cycleLabels[c]}</option>)}
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-700">Enseignement
          <select className="mt-1 block rounded-lg border bg-white px-3 py-2 text-sm" value={track} onChange={e=>setTrack(e.target.value as TeachingTrack|"all")}>
            <option value="all">Tous les enseignements</option><option value="french">Français</option><option value="arabic">Arabe</option>
          </select>
        </label>
      </>}
      <button type="button" onClick={()=>void print()} disabled={busy} className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-50">
        <Printer className="h-4 w-4"/> {busy?"Préparation…":"Imprimer la liste des enseignants"}
      </button>
    </div>
    {error&&<p role="alert" className="mt-2 text-sm text-rose-700">{error}</p>}
  </div>;
}
