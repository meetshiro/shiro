import { factAt, type Entry } from '@shiro/core'
import type { OutlineGroup, OutlineNode } from '../../composables/useWorld'

// Helpers shared by World's home and a folder's page.

/** Every entry under some outline rows, in their order, places inside places included. */
export function entriesIn(nodes: OutlineNode[]): Entry[] {
  return nodes.flatMap((n) =>
    n.type === 'entry' ? [n.entry, ...entriesIn(n.children)] : entriesIn(n.children),
  )
}

/**
 * A folder's entries by shelf: the folder's own entries first (shelf ''), then each shelf with
 * everything under it, sub-shelves included.
 */
export function shelvesOf(g: OutlineGroup): { shelf: string; name: string; entries: Entry[] }[] {
  const loose = g.nodes.filter((n) => n.type === 'entry')
  const out = loose.length ? [{ shelf: '', name: '', entries: entriesIn(loose) }] : []
  for (const n of g.nodes)
    if (n.type === 'shelf')
      out.push({ shelf: n.path, name: n.name, entries: entriesIn(n.children) })
  return out
}

/** A short line under an entry's name: its role as of the book, else its summary, if any. */
export function subtitleOf(e: Entry, book: number | null): string {
  for (const key of ['role', 'summary']) {
    const v = factAt(e.data[key], book).value
    if (typeof v === 'string' && v.trim()) return v.trim()
  }
  return ''
}

/** When something was opened, as a person would say it: 5 min ago, 08:12, yesterday, 3 Nov. */
export function openedWhen(at: number, locale: string, now = Date.now()): string {
  const min = Math.round((now - at) / 60_000)
  const rel = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  if (min < 1) return rel.format(0, 'second')
  if (min < 60) return rel.format(-min, 'minute')
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const days = Math.round((day(new Date(now)) - day(new Date(at))) / 86_400_000)
  if (days === 0)
    return new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(at)
  if (days === 1) return rel.format(-1, 'day')
  if (days < 7) return new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(at)
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(at)
}
