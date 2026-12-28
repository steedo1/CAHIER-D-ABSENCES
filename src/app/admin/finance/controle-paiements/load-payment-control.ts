import { getSupabaseServiceClient } from "@/lib/supabaseAdmin";
import type { ControlCategory, ControlCharge, ControlClass, ControlEnrollment, ControlStudent } from "@/lib/finance/payment-control";

// Every query is restricted to the institution derived from the authenticated
// finance access guard. Paginates the view rather than counting charge lines.
async function readPages<T>(query: (from:number,to:number)=>PromiseLike<{data: unknown; error: {message:string}|null}>): Promise<T[]> {
  const rows: T[]=[];
  for(let offset=0;;offset+=1000) {
    const {data,error}=await query(offset,offset+999);
    if(error) throw new Error(error.message);
    const part=(data || []) as T[];
    rows.push(...part);
    if(part.length<1000) return rows;
  }
}
const chunks = (ids:string[], n=250) => { const result:string[][]=[]; for(let i=0;i<ids.length;i+=n) result.push(ids.slice(i,i+n)); return result; };

export async function loadPaymentControlData(institutionId:string, academicYearId:string, academicYearCode:string) {
  const admin=getSupabaseServiceClient();
  const balanceSelect="id,student_id,class_id,fee_category_id,net_amount,paid_amount,balance_due,computed_status,updated_at";
  const [instit, classes, categories, yearCharges] = await Promise.all([
    admin.from("institutions").select("name").eq("id",institutionId).maybeSingle(),
    readPages<ControlClass>((from,to)=>admin.from("classes").select("id,label").eq("institution_id",institutionId).eq("academic_year",academicYearCode).order("id").range(from,to)),
    readPages<ControlCategory>((from,to)=>admin.schema("finance").from("fee_categories").select("id,name,is_active,is_mandatory").eq("school_id",institutionId).order("id").range(from,to)),
    readPages<ControlCharge>((from,to)=>admin.schema("finance").from("v_charge_balances").select(balanceSelect).eq("school_id",institutionId).eq("academic_year_id",academicYearId).neq("computed_status","cancelled").order("id").range(from,to)),
  ]);
  if(instit.error) throw new Error(instit.error.message);
  const enrollments: ControlEnrollment[]=[];
  const legacyCharges: ControlCharge[]=[];
  for(const classIds of chunks(classes.map(c=>c.id))) {
    const [enrolled, legacy]=await Promise.all([
      readPages<ControlEnrollment>((from,to)=>admin.from("class_enrollments").select("id,student_id,class_id,start_date,end_date").eq("institution_id",institutionId).in("class_id",classIds).order("id").range(from,to)),
      // Legacy rows without an academic year ID are included only when their
      // class demonstrably belongs to the selected school and academic year.
      readPages<ControlCharge>((from,to)=>admin.schema("finance").from("v_charge_balances").select(balanceSelect).eq("school_id",institutionId).is("academic_year_id",null).in("class_id",classIds).neq("computed_status","cancelled").order("id").range(from,to)),
    ]);
    enrollments.push(...enrolled);legacyCharges.push(...legacy);
  }
  const charges=[...yearCharges,...legacyCharges];
  const ids=[...new Set([...enrollments.map(e=>e.student_id),...charges.map(c=>c.student_id)].filter(Boolean))];
  const students: ControlStudent[]=[];
  for(const studentIds of chunks(ids)) {
    students.push(...await readPages<ControlStudent>((from,to)=>admin.from("students").select("id,full_name,first_name,last_name,matricule").eq("institution_id",institutionId).in("id",studentIds).order("id").range(from,to)));
  }
  return { institutionName: instit.data?.name || "Établissement", classes: classes.sort((a,b)=>a.label.localeCompare(b.label,"fr",{numeric:true})), categories, enrollments, students, charges };
}
