import type { ReportClass, ReportStudent } from "./quarterly-report";
type SchoolClass={id:string;label?:string|null;code?:string|null;level?:string|null;official_track_code?:string|null;education_type?:string|null};
const clean=(s:unknown)=>String(s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");
const trackMap:Record<string,string>={"6":"6ème","6e":"6ème","6eme":"6ème","5":"5ème","5e":"5ème","5eme":"5ème","4":"4ème","4e":"4ème","4eme":"4ème","3":"3ème","3e":"3ème","3eme":"3ème","2a":"2ndeA","2ndea":"2ndeA","2dea":"2ndeA","2c":"2ndeC","2ndec":"2ndeC","2dec":"2ndeC","1a":"1ère A","1erea":"1ère A","1a1":"1èreA1","1erea1":"1èreA1","1a2":"1èreA2","1erea2":"1èreA2","1c":"1èreC","1erec":"1èreC","1d":"1èreD","1ered":"1èreD","ta":"Tle A","tlea":"Tle A","ta1":"TleA1","tlea1":"TleA1","ta2":"TleA2","tlea2":"TleA2","tc":"TleC","tlec":"TleC","td":"TleD","tled":"TleD"};
const templateMap:Record<string,string>={"6ème":"6","5ème":"5","4ème":"4","3ème":"3","2ndeA":"2A","2ndeC":"2C","1ère A":"1A","1èreA1":"1A","1èreA2":"1A","1èreC":"1C","1èreD":"1D","Tle A":"TA","TleA1":"TA","TleA2":"TA","TleC":"TC","TleD":"TD"};
export function reportTerm(period:{code?:string|null;label?:string|null;short_label?:string|null;display_code?:string|null;kind?:string|null}):1|2|3|null{
 const codes=[period.display_code,period.code,period.short_label,period.label].map(clean);
 for(const v of codes){
  const n=v.match(/(?:^|schoolprogram(?:primary|secondary|preschool)(?:french|arabic))t([123])$/)?.[1]||v.match(/^(?:trim(?:estre)?)([123])$/)?.[1]||v.match(/^([123])(?:er|ere|e|eme)?trimestre$/)?.[1];
  if(n)return Number(n) as 1|2|3;
  if(/^(premier|premiere)trimestre$/.test(v))return 1;
  if(/^deuxiemetrimestre$/.test(v))return 2;
  if(/^troisiemetrimestre$/.test(v))return 3;
 }
 return null;
}
export function reportClassInfo(cls:SchoolClass):Pick<ReportClass,"id"|"label"|"promotion"|"cycle"|"templateLevel">{
 const label=String(cls.label||cls.code||"Classe");
 const level=clean(cls.level),official=clean(cls.official_track_code);
 const ordinary=trackMap[official]||trackMap[level];
 const prefix=clean(label);
 const inferred=ordinary||trackMap[prefix]||(
  /^[6543](?:e|eme)?[0-9a-z]+$/.test(prefix)?trackMap[prefix[0]]:
  /^2(?:nde|de)?[ac][0-9]+$/.test(prefix)?trackMap[prefix.replace(/[0-9]+$/,"")]:
  /^1(?:ere|re)?[cd][0-9]+$/.test(prefix)?trackMap[prefix.replace(/[0-9]+$/,"")]:
  /^t(?:le)?[cd][0-9]+$/.test(prefix)?trackMap[prefix.replace(/[0-9]+$/,"")]:undefined);
 const primary=/^(cp[12]|ce[12]|cm[12])$/.test(level);
 const preschool=/^(ps|ms|gs|maternelle|prescolaire|petitesection|moyennesection|grandesection)$/.test(level);
 const promotion=primary?level.toUpperCase():preschool?(cls.level||"Maternelle"):inferred||String(cls.level||label);
 const templateLevel=inferred?templateMap[inferred]:undefined;
 const cycle=primary?"Primaire":preschool?"Maternelle":templateLevel?(/^[6543]$/.test(templateLevel)?"1er cycle":"2nd cycle"):"Cycle non renseigné";
 return {id:cls.id,label,promotion,cycle,templateLevel};
}
export function individualPromotion(track:unknown,fallback:string):string{
 const value=clean(track);
 return value?(trackMap[value]||fallback):fallback;
}
export function reportGender(value:unknown):ReportStudent["gender"]{
 const v=clean(value);
 return ["f","feminin","feminine","female","fille","filles"].includes(v)?"F":["g","m","masculin","masculine","male","garcon","garcons","homme"].includes(v)?"M":"";
}
export function reportAge(value:unknown,academicYear:string):number|null{
 const birth=String(value||"").match(/^(\d{4})-(\d{2})-(\d{2})$/);
 const year=Number(academicYear.split("-")[0]);
 if(!birth||!Number.isInteger(year))return null;
 const age=year-Number(birth[1]);return age>=0&&age<100?age:null;
}
export function reportNationality(value:unknown):boolean|null{
 const v=clean(value);
 if(!v||["nonrenseigne","nonrenseignee","inconnue","inconnu","autre","na","nc"].includes(v))return null;
 return ["ci","civ","cotedivoire","ivoirien","ivoirienne","ivoire"].includes(v);
}
export function officialQuarterlyAverage(item:{general_avg?:number|null;admin_forced_nc?:boolean|null;general_avg_status?:string|null}|undefined):number|null{
 const value=item?.general_avg;
 if(item?.admin_forced_nc||item?.general_avg_status==="admin_nc"||typeof value!=="number"||!Number.isFinite(value)||value<0||value>20)return null;
 return value;
}
