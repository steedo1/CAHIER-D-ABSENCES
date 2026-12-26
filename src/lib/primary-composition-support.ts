export type CompositionSupportRow = {
  id: string; name: string; average: number | null; denominator: number | null;
};
export function verifiedCompositionMean(program: {generalAverage?: unknown; denominator?: unknown}, ready: boolean, problems: readonly string[]): {average:number|null; denominator:number|null} {
  const d=program.denominator, a=program.generalAverage;
  const denominator=typeof d==="number"&&Number.isFinite(d)&&d>0?d:null;
  return {denominator,average:ready&&!problems.length&&denominator!==null&&typeof a==="number"&&Number.isFinite(a)&&a>=0&&a<=denominator?a:null};
}
export function compositionSupportRows(rows: readonly CompositionSupportRow[], threshold: number, onlyWeak: boolean) {
  const complete=rows.filter(r=>r.average!==null&&r.denominator!==null&&r.denominator>0&&Number.isFinite(r.average)&&Number.isFinite(r.denominator)&&r.average>=0&&r.average<=r.denominator);
  const ratio=(r:CompositionSupportRow)=>r.average!/r.denominator!;
  const weak=complete.filter(r=>ratio(r)*100<threshold);
  return {missing:rows.length-complete.length, evaluated:complete.length, weak:weak.length,
    rows:(onlyWeak?weak:complete).sort((a,b)=>ratio(a)-ratio(b)||a.name.localeCompare(b.name,"fr",{sensitivity:"base"})||a.id.localeCompare(b.id))};
}
