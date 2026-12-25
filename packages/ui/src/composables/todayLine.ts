/**
 * Today's words beside the daily goal, in one line: "Today: 120 of 253 words" on the way there,
 * "Today: 342 words, past your goal of 253" once it is behind, and the words alone with no goal.
 * (Counting "342 of 253" reads as a mistake.)
 */
export function todayLine(
  t: (key: string, named: Record<string, unknown>) => string,
  n: (value: number, format: string) => string,
  done: number,
  target: number | null | undefined,
): string {
  if (!target) return t('sprint.todayWords', { done: n(done, 'count') })
  return t(done > target ? 'sprint.todayPast' : 'sprint.today', {
    done: n(done, 'count'),
    target: n(target, 'count'),
  })
}
