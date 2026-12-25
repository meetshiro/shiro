import { ACCENTS } from '@shiro/core'
import type { Component } from 'vue'

/**
 * The groups of the slash menu, by what the writer means to do, in the order they show. Table
 * shows only in a table.
 */
export const SLASH_GROUPS = ['table', 'shiro', 'insert', 'scene', 'turn', 'format', 'goto'] as const
export type SlashGroup = (typeof SLASH_GROUPS)[number]

export interface SlashCommand {
  id: string
  group: SlashGroup
  title: string
  description?: string
  /** Other words it answers to: aliases (`h1`, `hr`) and its English name in another language. */
  keywords?: string[]
  /** A keyboard shortcut shown beside it, already formatted. */
  hint?: string
  /** The Markdown that makes the same thing (`***`, `##`, `> [!verse]`). */
  markdown?: string
  /** The family it folds into before anything is typed: `heading`, `diagram`, `block`… */
  family?: string
  /** A button of the bar on an empty line: Text, the headings, quotes and lists. */
  bar?: boolean
  /** Listed only once something is typed: Undo and Redo are a keystroke away. */
  searchOnly?: boolean
  icon: Component
  run: () => void
}

/** A family of commands, one row with a submenu: the six headings, the diagrams, the blocks. */
export interface SlashFamily {
  id: string
  group: SlashGroup
  title: string
  description?: string
  icon: Component
}

/** A row of the menu before anything is typed: a command, or a family that opens a submenu. */
export type SlashRow =
  | { kind: 'command'; id: string; command: SlashCommand }
  | { kind: 'family'; id: string; family: SlashFamily; members: SlashCommand[] }

/** Lower case, without accents, curly apostrophes made straight. */
export const fold = (s: string) =>
  s.normalize('NFD').replace(ACCENTS, '').replace(/[’‘]/g, "'").toLowerCase()

/**
 * How well `query` names a command: 0 for no match, higher for better. A title that starts with
 * the query beats a later word of the title, which beats a keyword, which beats three or more
 * letters found in order (`/rsc` for Rest of scene).
 */
export function matchScore(c: Pick<SlashCommand, 'title' | 'keywords'>, query: string): number {
  const q = fold(query.trim())
  if (!q) return 1
  const title = fold(c.title)
  if (title.startsWith(q)) return 5
  if (title.split(/[\s'-]+/).some((w) => w.startsWith(q))) return 4
  const keys = (c.keywords ?? []).map(fold)
  if (keys.some((k) => k.startsWith(q))) return 3
  if (title.includes(q) || keys.some((k) => k.includes(q))) return 2
  // Letters in order only from three on: two letters would match nearly everything.
  if (q.length < 3) return 0
  let i = 0
  for (const ch of title) if (ch === q[i]) i++
  return i === q.length ? 1 : 0
}

/**
 * Where `query` shows in `title`, to underline it: `[from, to]`, or null when it matched a
 * keyword or letters here and there.
 */
export function matchRange(title: string, query: string): [number, number] | null {
  const q = fold(query.trim())
  const t = fold(title)
  // Folding keeps the length of nearly every title; when it does not, nothing is underlined.
  if (!q || t.length !== title.length) return null
  if (t.startsWith(q)) return [0, q.length]
  const word = new RegExp(`(^|[\\s'-])${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).exec(t)
  if (word) return [word.index + word[1]!.length, word.index + word[1]!.length + q.length]
  const at = t.indexOf(q)
  return at >= 0 ? [at, at + q.length] : null
}

const rank = (g: SlashGroup) => SLASH_GROUPS.indexOf(g)

/** The commands that match, grouped in menu order, best first within each group. */
export function filterCommands<T extends Pick<SlashCommand, 'title' | 'keywords' | 'group'>>(
  list: T[],
  query: string,
): T[] {
  const scored = list.map((c, i) => ({ c, i, s: matchScore(c, query) })).filter((x) => x.s > 0)
  // With a query, the best match leads whatever its group; without one, the menu keeps its order.
  scored.sort((a, b) =>
    query.trim()
      ? b.s - a.s || rank(a.c.group) - rank(b.c.group) || a.i - b.i
      : rank(a.c.group) - rank(b.c.group) || a.i - b.i,
  )
  return scored.map((x) => x.c)
}

/**
 * The menu before anything is typed, in group order. A family of two commands or more folds into
 * one row where its group shows; a family of one is just that command. Commands only found by
 * typing stay out, and so do the bar's on an empty line, where the bar shows them.
 */
export function browseRows(
  list: SlashCommand[],
  families: Record<string, SlashFamily>,
  opts: { bar?: boolean } = {},
): SlashRow[] {
  const shown = list.filter((c) => !c.searchOnly && !(opts.bar && c.bar))
  const members = new Map<string, SlashCommand[]>()
  for (const c of shown)
    if (c.family && families[c.family]) members.set(c.family, [...(members.get(c.family) ?? []), c])
  const folded = (c: SlashCommand) =>
    c.family && families[c.family] && members.get(c.family)!.length > 1 ? c.family : null

  // A family stands where its first member of the family's own group stands: Diagram among the
  // inserts, even though Shiro's drawing comes first in the list.
  const anchor = (f: string) => {
    const own = shown.findIndex((c) => c.family === f && c.group === families[f]!.group)
    return own >= 0 ? own : shown.findIndex((c) => c.family === f)
  }
  const rows: (SlashRow & { group: SlashGroup; i: number })[] = []
  shown.forEach((c, i) => {
    const f = folded(c)
    if (!f) rows.push({ kind: 'command', id: c.id, command: c, group: c.group, i })
    else if (anchor(f) === i) {
      const family = families[f]!
      rows.push({
        kind: 'family',
        id: `family:${f}`,
        family,
        members: members.get(f)!,
        group: family.group,
        i,
      })
    }
  })
  rows.sort((a, b) => rank(a.group) - rank(b.group) || a.i - b.i)
  return rows.map(({ group: _g, i: _i, ...row }) => row as SlashRow)
}

/** The group a row shows under. */
export const rowGroup = (r: SlashRow) => (r.kind === 'family' ? r.family.group : r.command.group)

/** Where one template goes in the slash menu: its group, its family, whether it is the default. */
export interface TemplatePlace<T> {
  template: T
  group: 'book' | 'more' | 'elsewhere'
  /** `template` (This book, and More templates while This book is empty) or `more-templates`. */
  family: 'template' | 'more-templates'
  isDefault: boolean
}

/**
 * The slash menu's templates, in the two groups of every template menu (docs/templates/README.md,
 * “Template menus”): This book's in the Template family, the default first; More templates' in a
 * family of their own, folded, or with This book's while This book is empty; those for other genres
 * with More templates, but only found by typing (`searchOnly`).
 */
export function templatePlaces<T extends { id: string }>(g: {
  book: T[]
  more: T[]
  elsewhere: T[]
  defaultId: string | null
  open: boolean
}): TemplatePlace<T>[] {
  const more = g.open ? 'template' : 'more-templates'
  const place = (template: T, group: TemplatePlace<T>['group']): TemplatePlace<T> => ({
    template,
    group,
    family: group === 'book' ? 'template' : more,
    isDefault: group === 'book' && template.id === g.defaultId,
  })
  return [
    ...g.book.map((x) => place(x, 'book')),
    ...g.more.map((x) => place(x, 'more')),
    ...g.elsewhere.map((x) => place(x, 'elsewhere')),
  ]
}
