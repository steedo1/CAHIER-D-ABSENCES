import test from "node:test";
import assert from "node:assert/strict";
import { loadProfessionalRoster } from "../src/lib/server/professional-card-roster";
import type { CardScope } from "../src/lib/server/school-cards";

const institution="school-a", other="school-b";
const fixtures: Record<string,Record<string,unknown>[]> = {
 user_roles:[
  {profile_id:"teacher",institution_id:institution,role:"teacher"},
  {profile_id:"teacher",institution_id:institution,role:"educator"},
  {profile_id:"director",institution_id:institution,role:"admin"},
  {profile_id:"shared",institution_id:institution,role:"teacher"},
  {profile_id:"shared",institution_id:other,role:"teacher"},
  {profile_id:"global",institution_id:institution,role:"teacher"},
  {profile_id:"global",institution_id:null,role:"super_admin"},
  {profile_id:"parent",institution_id:institution,role:"parent"},
  {profile_id:"foreign",institution_id:other,role:"teacher"},
 ],
 profiles:["teacher","director","shared","global","parent","foreign"].map(id=>({id,institution_id:id==="foreign"?other:institution,display_name:id})),
 staff_professional_profiles:[
  {profile_id:"director",institution_id:institution,function_label:"Directeur des études",matricule:"D-01"},
  {profile_id:"teacher",institution_id:other,function_label:"Autre établissement",matricule:"NE PAS LIRE"},
 ]
};
function context(){
 const service={from(table:string){
  let rows=[...fixtures[table]];
  const query={
   select(){return query;},eq(key:string,value:unknown){rows=rows.filter(r=>r[key]===value);return query;},
   in(key:string,values:unknown[]){rows=rows.filter(r=>values.includes(r[key]));return query;},
   order(){return query;},limit(n:number){rows=rows.slice(0,n);return query;},
   then(resolve:(value:unknown)=>void){resolve({data:rows,error:null});}
  };return query;
 }};
 return {instId:institution,service} as unknown as CardScope;
}
test("production staff roster stays scoped, excludes shared/global/parent identities and deduplicates roles",async()=>{
 const items=await loadProfessionalRoster(context());
 assert.deepEqual(items.map(i=>i.id),["director","teacher"]);
 assert.equal(items[0].functionLabel,"Directeur des études");
 assert.equal(items[0].matricule,"D-01");
 assert.equal(items[1].matricule,"");
});
test("selected staff IDs are rechecked in the school scope",async()=>{
 assert.deepEqual(await loadProfessionalRoster(context(),["foreign","parent","shared","global"]),[]);
 assert.equal((await loadProfessionalRoster(context(),["director"])).length,1);
});
