import { useI18n } from 'vue-i18n'

const WEEK = [1, 2, 3, 4, 5, 6, 0]
export const DAY_PATTERNS = [
  { id: 'everyDay', days: [0, 1, 2, 3, 4, 5, 6] },
  { id: 'weekdays', days: [1, 2, 3, 4, 5] },
  { id: 'weekends', days: [0, 6] },
] as const

const key = (days: readonly number[]) => [...days].sort().join(',')

/** Which of the usual patterns a set of days is, if any. */
export function patternOf(days: readonly number[]) {
  return DAY_PATTERNS.find((p) => key(p.days) === key(days))?.id
}

/**
 * Writing days in words: a pattern's name ("Monday to Friday"), a run ("Monday to Thursday"), or
 * the days listed. 0 is Sunday; none is every day.
 */
export function useDaysInWords() {
  const { t, locale } = useI18n()
  // 4 January 2026 is a Sunday, so day i is 4 + i.
  const name = (i: number, weekday: 'long' | 'short' | 'narrow') =>
    new Intl.DateTimeFormat(locale.value, { weekday }).format(new Date(2026, 0, 4 + i, 12))
  function words(days: readonly number[] | undefined): string {
    const list = days?.length ? days : DAY_PATTERNS[0].days
    const pattern = patternOf(list)
    if (pattern) return t(`publish.goals.week.${pattern}`)
    const on = new Set(list)
    const order = WEEK.filter((i) => on.has(i))
    if (order.length === 1) return name(order[0]!, 'long')
    const run = order.every(
      (i, k) => k === 0 || WEEK.indexOf(i) === WEEK.indexOf(order[k - 1]!) + 1,
    )
    if (run && order.length > 2)
      return t('publish.goals.week.run', {
        from: name(order[0]!, 'long'),
        to: name(order.at(-1)!, 'long'),
      })
    return new Intl.ListFormat(locale.value, { type: 'conjunction', style: 'short' }).format(
      order.map((i) => name(i, 'short')),
    )
  }
  return { words, name, WEEK }
}
