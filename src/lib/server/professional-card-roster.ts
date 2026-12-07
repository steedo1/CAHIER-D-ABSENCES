import { STAFF_ROLES, canEditStaffAccount, type StaffRoleLink } from "@/lib/staff-edit";
import type { CardScope } from "./school-cards";
import type { ProfessionalCard } from "@/lib/professional-card-pdf";

const labels: Record<string,string> = {teacher:"Enseignant",educator:"Éducateur",infirmier:"Infirmier",
  file_correspondent:"Correspondant fichier",finance_manager:"Gestionnaire financier",admin:"Administrateur"};
export type ProfessionalRosterItem = Pick<ProfessionalCard,"id"|"name"|"functionLabel"|"matricule"> & {role:string};
export async function loadProfessionalRoster(ctx: CardScope, selected?: string[]) {
  const members = ctx.service.from("user_roles").select("profile_id,role,institution_id")
    .eq("institution_id",ctx.instId).in("role",[...STAFF_ROLES]).order("profile_id");
  const local = await (selected ? members.in("profile_id",selected) : members.limit(1000));
  if(local.error || (!selected && local.data.length >= 1000)) throw Error("registre_personnel_indisponible");
  const ids = [...new Set(local.data.map(row=>String(row.profile_id)))];
  const items: ProfessionalRosterItem[] = [];
  for(let i=0;i<ids.length;i+=100) {
    const batch=ids.slice(i,i+100);
    const [profiles,roles,details]=await Promise.all([
      ctx.service.from("profiles").select("id,institution_id,display_name").eq("institution_id",ctx.instId).in("id",batch),
      ctx.service.from("user_roles").select("profile_id,role,institution_id").in("profile_id",batch),
      ctx.service.from("staff_professional_profiles").select("profile_id,function_label,matricule").eq("institution_id",ctx.instId).in("profile_id",batch)
    ]);
    if(profiles.error||roles.error||details.error)throw Error("registre_personnel_indisponible");
    const links=new Map<string,StaffRoleLink[]>();
    for(const row of roles.data){const list=links.get(row.profile_id)||[];list.push(row);links.set(row.profile_id,list);}
    const info=new Map(details.data.map(row=>[row.profile_id,row]));
    for(const row of profiles.data){
      const all=links.get(row.id)||[];
      if(!canEditStaffAccount(all,ctx.instId,row.institution_id,true))continue;
      const role=STAFF_ROLES.find(r=>all.some(link=>link.role===r&&link.institution_id===ctx.instId))!;
      const p=info.get(row.id);
      items.push({id:row.id,name:row.display_name||"",role,functionLabel:p?.function_label||labels[role]||"",matricule:p?.matricule||""});
    }
  }
  return items.sort((a,b)=>a.name.localeCompare(b.name,"fr")||a.id.localeCompare(b.id));
}
