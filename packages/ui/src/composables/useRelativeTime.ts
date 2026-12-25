import { useI18n } from 'vue-i18n'

/**
 * When something happened, the way a writer says it: "20 minutes ago", "this evening",
 * "yesterday morning", "on Tuesday", "on 12 March", "in March 2025". Each phrase is its own
 * string in both languages.
 */
export function useRelativeTime() {
  const { t, locale } = useI18n()
  return (iso: string, now = new Date()): string => {
    const then = new Date(iso)
    if (Number.isNaN(then.getTime())) return ''
    const minutes = Math.floor((now.getTime() - then.getTime()) / 60_000)
    if (minutes < 1) return t('time.justNow')
    if (minutes < 60) return t('time.minutes', { n: minutes }, minutes)
    const days = Math.round((startOfDay(now) - startOfDay(then)) / 86_400_000)
    const part = partOfDay(then)
    if (days === 0) return t(`time.today.${part}`)
    if (days === 1) return t(`time.yesterday.${part}`)
    const format = (o: Intl.DateTimeFormatOptions) =>
      new Intl.DateTimeFormat(locale.value, o).format(then)
    if (days < 7) return t('time.weekday', { day: format({ weekday: 'long' }) })
    if (days < 180 || then.getFullYear() === now.getFullYear())
      return t('time.date', { date: format({ day: 'numeric', month: 'long' }) })
    return t('time.month', { month: format({ month: 'long', year: 'numeric' }) })
  }
}

/** The full date and time, for a tooltip on a relative time: "Thursday 29 October 2026, 18:31". */
export function useExactTime() {
  const { locale } = useI18n()
  return (iso: string): string => {
    const then = new Date(iso)
    if (Number.isNaN(then.getTime())) return ''
    return new Intl.DateTimeFormat(locale.value, { dateStyle: 'full', timeStyle: 'short' }).format(
      then,
    )
  }
}

function partOfDay(d: Date): 'night' | 'morning' | 'afternoon' | 'evening' {
  const h = d.getHours()
  return h < 5 ? 'night' : h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening'
}

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}
