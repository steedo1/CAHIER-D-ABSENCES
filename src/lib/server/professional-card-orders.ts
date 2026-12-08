import { createHash } from "node:crypto";
export const PROFESSIONAL_ORDER_FIELDS="id,academic_year,profile_ids,status,created_at,completed_at,archive_id";
export function orderDigest(ids:string[]){return createHash("sha256").update(JSON.stringify([...ids].sort())).digest("hex");}
export function sameProfessionalSelection(a:unknown,b:unknown){
 return Array.isArray(a)&&Array.isArray(b)&&a.every(x=>typeof x==="string")&&b.every(x=>typeof x==="string")&&a.length===b.length&&new Set(a).size===a.length&&new Set(b).size===b.length&&orderDigest(a)===orderDigest(b);
}
