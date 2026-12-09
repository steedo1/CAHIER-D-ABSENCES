export type GradeEntryState = "auto" | "open" | "closed";
export function gradeEntryClosed(period: {end_date?:string|null;is_active?:boolean|null;entry_state?:GradeEntryState}|null,today:string):boolean {
  if(!period)return false;
  if(period.is_active===false||period.entry_state==="closed")return true;
  if(period.entry_state==="open")return false;
  return Boolean(period.end_date&&today>period.end_date);
}
