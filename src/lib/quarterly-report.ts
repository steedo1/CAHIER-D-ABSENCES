export type ReportStudent = { average: number | null; gender: "F" | "M" | ""; assigned: boolean | null; age?: number | null; nationalityIvory?: boolean | null; repeater?: boolean | null; promotion?: string };
export type ReportClass = { id: string; label: string; promotion: string; cycle: string; templateLevel?: string; students: ReportStudent[] };
export type ReportScope = "classes" | "promotions" | "cycles" | "institution";
export type ReportRow = { label: string; scope: ReportScope; classes: number; enrolled: number; classed: number; nonClassed: number; girls: number; boys: number; unknownGender: number; average: number | null; success: number; borderline: number; low: number; successRate: number | null; borderlineRate: number | null; lowRate: number | null; assigned: number; unassigned: number; unknownAssignment: number };
const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
export function summarizeReport(label: string, scope: ReportScope, classes: ReportClass[]): ReportRow {
  const students = classes.flatMap(c => c.students);
  const values = students.flatMap(s => typeof s.average === "number" && Number.isFinite(s.average) && s.average >= 0 && s.average <= 20 ? [s.average] : []);
  const success = values.filter(v => v >= 10).length;
  const borderline = values.filter(v => v >= 8.5 && v < 10).length;
  const low = values.length - success - borderline;
  const pct = (n: number) => values.length ? round(n * 100 / values.length) : null;
  return { label, scope, classes: classes.length, enrolled: students.length, classed: values.length, nonClassed: students.length - values.length, girls: students.filter(s=>s.gender==="F").length, boys: students.filter(s=>s.gender==="M").length, unknownGender: students.filter(s=>!s.gender).length, average: values.length ? round(values.reduce((a,b)=>a+b,0)/values.length) : null, success, borderline, low, successRate:pct(success), borderlineRate:pct(borderline), lowRate:pct(low), assigned:students.filter(s=>s.assigned===true).length, unassigned:students.filter(s=>s.assigned===false).length, unknownAssignment:students.filter(s=>s.assigned===null).length };
}
export function buildQuarterlyReport(classes: ReportClass[]) {
  const group = (scope: "promotions" | "cycles", key: "promotion" | "cycle") => {
    const map = new Map<string, ReportClass[]>();
    for(const c of classes) {
      if (key === "cycle") {
        const list=map.get(c.cycle)||[];list.push(c);map.set(c.cycle,list);
      } else {
        const parts=new Map<string,ReportStudent[]>();
        for(const s of c.students){const label=s.promotion||c.promotion;const list=parts.get(label)||[];list.push(s);parts.set(label,list);}
        if(!parts.size)parts.set(c.promotion,[]);
        for(const [label,students] of parts){const list=map.get(label)||[];list.push({...c,students});map.set(label,list);}
      }
    }
    return Array.from(map, ([label, list]) => summarizeReport(label, scope, list));
  };
  return { classes: classes.map(c=>summarizeReport(c.label,"classes",[c])), promotions:group("promotions","promotion"), cycles:group("cycles","cycle"), institution:summarizeReport("Établissement","institution",classes) };
}

/** Le canevas reçu est exclusivement secondaire. Les niveaux non identifiés restent
 * dans la sélection afin de provoquer une erreur explicite, plutôt qu'une omission. */
export function isPrimaryOrPreschool(level: string | null | undefined): boolean {
 const token=String(level||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");
 return /^(cp[12]|ce[12]|cm[12]|maternelle|prescolaire|petitesection|moyennesection|grandesection)$/.test(token);
}
