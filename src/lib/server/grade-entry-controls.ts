import type { SupabaseClient } from "@supabase/supabase-js";
import type { GradeEntryState } from "@/lib/grade-entry-state";
type Period={id:string};
export async function withGradeEntryStates<T extends Period>(srv:SupabaseClient,rows:T[]):Promise<(T&{entry_state:GradeEntryState})[]>{
  if(!rows.length)return [];
  const {data,error}=await srv.from("grade_entry_controls").select("period_id,state").in("period_id",rows.map(r=>r.id));
  if(error)throw Error("GRADE_ENTRY_CONTROL_UNAVAILABLE");
  const states=new Map<string,GradeEntryState>();
  for(const row of data||[])if(row.state==="open"||row.state==="closed"||row.state==="auto")states.set(row.period_id,row.state);
  return rows.map(row=>({...row,entry_state:states.get(row.id)||"auto"}));
}
export async function withGradeEntryState<T extends Period>(srv:SupabaseClient,row:T|null):Promise<(T&{entry_state:GradeEntryState})|null>{
  return row?(await withGradeEntryStates(srv,[row]))[0]:null;
}
