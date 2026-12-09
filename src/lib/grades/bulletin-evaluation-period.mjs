/** PostgREST filter: a linked evaluation belongs to its official period;
 * only unlinked historical rows fall back to the date window.
 * Inputs come from the applicable period resolved server-side.
 * @param {string} periodId
 * @param {string} from
 * @param {string} to
 */
export function bulletinEvaluationPeriodFilter(periodId, from, to) {
  if (!/^[0-9a-f-]{36}$/i.test(periodId) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(from) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) {
    throw new Error("Invalid official bulletin period");
  }
  return `grading_period_id.eq.${periodId},and(grading_period_id.is.null,eval_date.gte.${from},eval_date.lte.${to})`;
}
