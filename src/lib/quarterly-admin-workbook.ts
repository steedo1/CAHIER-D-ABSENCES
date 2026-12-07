import type { ReportClass, ReportStudent } from "./quarterly-report";
import { unzipTemplate, zipTemplate } from "./quarterly-template-zip";
type Cell=number|null|{formula:string;cached?:number|null};
type Cells=Record<string,Cell>;
type School={name:string;year:string;term:1|2|3;status?:string;founder?:string;founderPhone?:string;director?:string;directorPhone?:string;email?:string};
export const TEMPLATE_LEVELS=["6","5","4","3","2A","2C","1A","1D","TA","TD"] as const;
type Group={classes:ReportClass[];students:ReportStudent[]};
const round=(v:number)=>Math.round((v+Number.EPSILON)*100)/100;
const xmlEscape=(s:string)=>s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&apos;");
function group(classes:ReportClass[]):Group{return {classes,students:classes.flatMap(c=>c.students)};}
function rows(classes:ReportClass[],levels:readonly string[]=TEMPLATE_LEVELS){const first=levels.slice(0,4),second=levels.slice(4);return [...first.map(l=>group(classes.filter(c=>c.templateLevel===l))),group(classes.filter(c=>first.includes(c.templateLevel||""))),...second.map(l=>group(classes.filter(c=>c.templateLevel===l))),group(classes.filter(c=>second.includes(c.templateLevel||""))),group(classes)];}
function genderCounts(students:ReportStudent[]):[number|null,number|null,number]{const unknown=students.some(s=>!s.gender);return [unknown?null:students.filter(s=>s.gender==="M").length,unknown?null:students.filter(s=>s.gender==="F").length,students.length];}
const avg=(s:ReportStudent)=>typeof s.average==="number"&&Number.isFinite(s.average)&&s.average>=0&&s.average<=20;
function writeRow(cells:Cells,row:number,first:string,values:Cell[]){values.forEach((v,i)=>{cells[String.fromCharCode(first.charCodeAt(0)+i)+row]=v;});}
function subset(g:Group,assigned:boolean|null):Group|null{
 if(assigned===null)return g;
 if(g.students.some(s=>s.assigned===null))return null;
 return {classes:g.classes.filter(c=>c.students.some(s=>s.assigned===assigned)),students:g.students.filter(s=>s.assigned===assigned)};
}
function stats(g:Group|null,row:number):Cell[]{
 if(!g)return Array(21).fill(null);
 const s=g.students,classified=s.filter(avg),nc=s.filter(a=>!avg(a)),success=classified.filter(a=>a.average!>=10),border=classified.filter(a=>a.average!>=8.5&&a.average!<10),low=classified.filter(a=>a.average!<8.5);
 const percent=(count:number,col:string):Cell=>({formula:'IF(H'+row+'=0,"",'+col+row+'/H'+row+'*100)',cached:classified.length?round(count*100/classified.length):null});
 return [g.classes.length,s.length,...genderCounts(classified),...genderCounts(nc),...genderCounts(success),percent(success.length,"N"),...genderCounts(border),percent(border.length,"R"),...genderCounts(low),percent(low.length,"V"),classified.length?round(classified.reduce((a,v)=>a+v.average!,0)/classified.length):null];
}
function fillSexNational(g:Group):[number|null,number|null,number|null,number|null,number|null,number|null,number|null,number|null,number|null,number|null,number|null,number|null]{
 const s=g.students;if(s.some(a=>!a.gender||a.nationalityIvory===null||a.nationalityIvory===undefined||a.repeater===null||a.repeater===undefined))return Array(12).fill(null) as ReturnType<typeof fillSexNational>;
 const a: (number|null)[]=[];
 for(const repeater of [false,true])for(const local of [true,false])a.push(...genderCounts(s.filter(v=>v.repeater===repeater&&v.nationalityIvory===local)));
 return a as ReturnType<typeof fillSexNational>;
}
const add=(a:number|null,b:number|null)=>a===null||b===null?null:a+b;
function ageCount(g:Group,age:number|null,sex:"M"|"F"|null):number|null{
 if(g.students.some(s=>typeof s.age!=="number"||!s.gender))return null;
 return g.students.filter(s=>(age===null?(s.age!<8||s.age!>19):s.age===age)&&(sex===null||s.gender===sex)).length;
}
export function buildAdministrativeCells(classes:ReportClass[]){
 const unsupported=classes.filter(c=>!(TEMPLATE_LEVELS as readonly string[]).includes(c.templateLevel||""));
 if(unsupported.length)throw new Error("UNSUPPORTED_LEVELS:"+unsupported.map(c=>c.label).join(", "));
 const groups=rows(classes),s2:Cells={},s3:Cells={},s4:Cells={},s5:Cells={},s6:Cells={},s7:Cells={},s8:Cells={};
 groups.forEach((g,i)=>{
  const all=genderCounts(g.students);
  const as=subset(g,true),un=subset(g,false);
  writeRow(s2,13+i,"D",[g.classes.length,...all,...(as?genderCounts(as.students):[null,null,null]),...(un?genderCounts(un.students):[null,null,null])]);
  [null,true,false].forEach((a,j)=>{const row=[15,41,66][j]+i;writeRow(s3,row,"D",stats(subset(g,a),row));});
  writeRow(s5,15+i,"E",[g.classes.length,...fillSexNational(g),...all]);
 });
 const byLevel=TEMPLATE_LEVELS.map(l=>group(classes.filter(c=>c.templateLevel===l)));
 for(let i=0;i<13;i++){
  const age=i===12?null:i+8;
  for(let j=0;j<3;j++){
   const row=19+i*3+j,sex=j===0?"M":j===1?"F":null;
   writeRow(s4,row,"E",[...byLevel.map(g=>ageCount(g,age,sex)),ageCount(group(classes),age,sex)]);
  }
 }
 for(let j=0;j<3;j++){
  const sex=j===0?"M":j===1?"F":null;
  const count=(g:Group)=>g.students.some(s=>typeof s.age!=="number"||!s.gender)?null:g.students.filter(s=>sex===null||s.gender===sex).length;
  writeRow(s4,58+j,"E",[...byLevel.map(count),count(group(classes))]);
 }
 // Feuil1 (masquée dans le fichier original) : même population et détails supplémentaires.
 rows(classes,["6","5","4","3","2A","2C","1A","1C","1D","TA","TC","TD"]).forEach((g,i)=>{
  const [a,b,c,d,e,f,h,j,k,l,m,n]=fillSexNational(g),all=genderCounts(g.students);
  writeRow(s8,11+i,"B",[g.classes.length,a,b,c,d,e,f,add(a,d),add(b,e),add(c,f),h,j,k,l,m,n,add(h,l),add(j,m),add(k,n),...all]);
 });
 // Rubriques manuelles : ne jamais transformer des informations absentes en zéro.
 for(const r of [12,13]){s6["D"+r]={formula:'IF(COUNT(B'+r+':C'+r+')=2,SUM(B'+r+':C'+r+'),"")'};s6["G"+r]={formula:'IF(COUNT(E'+r+':F'+r+')=2,SUM(E'+r+':F'+r+'),"")'};s6["L"+r]={formula:'IF(COUNT(D'+r+',G'+r+':K'+r+')=6,SUM(D'+r+',G'+r+':K'+r+'),"")'};}
 for(const c of "BCDEFGHIJKLM")s6[c+"14"]={formula:'IF(COUNT('+c+'12:'+c+'13)=2,SUM('+c+'12:'+c+'13),"")'};
 for(const r of [24,25])s6["E"+r]={formula:'IF(COUNT(B'+r+':D'+r+')=3,SUM(B'+r+':D'+r+'),"")'};
 for(const c of "BCDEFG")s6[c+"26"]={formula:'IF(COUNT('+c+'24:'+c+'25)=2,SUM('+c+'24:'+c+'25),"")'};
 for(let r=9;r<=13;r++){s7["I"+r]={formula:'IF(COUNT(E'+r+':H'+r+')=4,SUM(E'+r+':H'+r+'),"")'};s7["R"+r]={formula:'IF(COUNT(J'+r+':Q'+r+')=8,SUM(J'+r+':Q'+r+'),"")'};s7["S"+r]={formula:'IF(COUNT(I'+r+',R'+r+')=2,SUM(I'+r+',R'+r+'),"")'};}
 return {2:s2,3:s3,4:s4,5:s5,6:s6,7:s7,8:s8};
}
export function patchTemplateSheet(xml:string,values:Cells){
 const visited=new Set<string>();
 const out=xml.replace(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g,(full,attrs:string)=>{
  const address=attrs.match(/\br="([A-Z]+\d+)"/)?.[1];
  if(!address||!Object.prototype.hasOwnProperty.call(values,address))return full;
  visited.add(address);const cell=values[address];const a=attrs.replace(/\s+t="[^"]*"/g,"").trimEnd();
  if(cell===null)return "<c"+a+"/>";
  if(typeof cell==="number"){if(!Number.isFinite(cell))throw Error("Invalid numeric cell "+address);return "<c"+a+"><v>"+cell+"</v></c>";}
  const cached=cell.cached===null||cell.cached===undefined?"":String(cell.cached);
  return "<c"+a+(cached===""?' t="str"':"")+"><f>"+xmlEscape(cell.formula)+"</f><v>"+cached+"</v></c>";
 });
 if(visited.size!==Object.keys(values).length)throw Error("TEMPLATE_CELL_MISSING:"+Object.keys(values).filter(k=>!visited.has(k)).join(","));
 return out;
}
export function fillQuarterlyAdministrativeWorkbook(template:Buffer,classes:ReportClass[],school:School){
 const cells=buildAdministrativeCells(classes);
 const tokens:Record<string,string>={YEAR:school.year,NAME:school.name,STATUS:school.status||"",FOUNDER:school.founder||"",FOUNDER_PHONE:school.founderPhone||"",DIRECTOR:school.director||"",DIRECTOR_PHONE:school.directorPhone||"",EMAIL:school.email||""};
 const termLong=school.term===1?"PREMIER":school.term===2?"DEUXIEME":"TROISIEME";
 const termShort=school.term===1?"1er":school.term===2?"2e":"3e";
 const entries=unzipTemplate(template).map(e=>{
  let x=e.raw.toString("utf8");const sn=e.name.match(/^xl\/worksheets\/sheet([2-8])\.xml$/)?.[1];
  if(sn)x=patchTemplateSheet(x,cells[Number(sn) as keyof typeof cells]);
  else if(e.name==="xl/drawings/drawing1.xml")x=x.replace(/__MC_([A-Z_]+)__/g,(_,key)=>xmlEscape(tokens[key]||""));
  else if(e.name==="xl/sharedStrings.xml")x=x.replace(/PREMIER TRIMESTRE/g,termLong+" TRIMESTRE").replace(/1er(\s+)TRIMESTRE/g,termShort+"$1TRIMESTRE");
  else return e;
  return {...e,raw:Buffer.from(x,"utf8")};
 });
 return zipTemplate(entries);
}
