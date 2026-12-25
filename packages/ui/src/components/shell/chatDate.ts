import { localDay } from '@shiro/core'

type T = (key: string) => string
type D = (date: Date, opts: Intl.DateTimeFormatOptions) => string

/**
 * A chat's date in the chat list and on Resume (docs/new-chat, section 9): Today, Yesterday, the
 * weekday within a week, then the day and month.
 */
export function chatDate(iso: string, t: T, d: D, now = new Date()): string {
  const at = new Date(iso)
  if (Number.isNaN(at.getTime())) return ''
  const day = localDay(at)
  if (day === localDay(now)) return t('shiro.list.today')
  const y = new Date(now)
  y.setDate(y.getDate() - 1)
  if (day === localDay(y)) return t('shiro.list.yesterday')
  const week = new Date(now)
  week.setDate(week.getDate() - 6)
  if (day >= localDay(week)) return d(at, { weekday: 'long' })
  return d(at, { month: 'short', day: 'numeric' })
}
