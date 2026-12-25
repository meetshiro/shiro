import { resolveCriticMarkup } from './critic'
import type { SceneFieldDef } from './fields'
import { RATING_MAX, fieldValue } from './fields'
import { sceneInfo } from './meta'
import { parseShift, turnOf, type ValueShift } from './shift'
import type { StoryTime } from './timeline'
import type { BinderNode } from './vault/vault'

/**
 * What the Board reads from scenes beyond their details (docs/board): the value a scene turns and
 * how much tension it carries, its opening line, where it falls in two, how much story time
 * passes before it, and the gaps across the book a writer would want pointed out. Everything here
 * is read from the files; nothing is written.
 */

// ---------------------------------------------------------------- story fields

/** The front matter key Shiro reads a scene's tension from: a rating (1 to 10) or a number. */
export const TENSION_KEY = 'tension'
/** The key Shiro gives a value shift field it adds. Any field of type `shift` is read. */
export const SHIFT_KEY = 'shift'

/** The project's tension field: the rating or number field keyed `tension`, if it has one. */
export const tensionField = (defs: SceneFieldDef[]) =>
  defs.find((f) => f.key === TENSION_KEY && (f.type === 'rating' || f.type === 'number'))

/** The project's value shift field: its first field of type `shift`. */
export const shiftField = (defs: SceneFieldDef[]) => defs.find((f) => f.type === 'shift')

/** A scene's tension from 1 to 10, or null when it has none. */
export function sceneTension(n: Pick<BinderNode, 'meta'>, defs: SceneFieldDef[]): number | null {
  const def = tensionField(defs)
  if (!def) return null
  const v = fieldValue(n, def)
  if (typeof v !== 'number') return null
  return Math.min(RATING_MAX, Math.max(0, v))
}

export function sceneShift(n: Pick<BinderNode, 'meta'>, defs: SceneFieldDef[]): ValueShift | null {
  const def = shiftField(defs)
  return def ? parseShift(n.meta[def.key]) : null
}

/**
 * The story fields a project does not have yet, as Shiro adds them in one click: Tension (a
 * rating, on cards) and Value shift (on cards). Tension is left out when another kind of field
 * already holds its key.
 */
export function missingStoryFields(
  defs: SceneFieldDef[],
  names: { tension: string; shift: string },
): SceneFieldDef[] {
  const out: SceneFieldDef[] = []
  if (!defs.some((f) => f.key === TENSION_KEY))
    out.push({ key: TENSION_KEY, name: names.tension, type: 'rating', card: true })
  if (!shiftField(defs)) {
    let key = SHIFT_KEY
    for (let i = 2; defs.some((f) => f.key === key); i++) key = `${SHIFT_KEY}_${i}`
    out.push({ key, name: names.shift, type: 'shift', card: true })
  }
  return out
}

// ---------------------------------------------------------------- the text

/** A scene break on a line of its own: `***`, `* * *`, `---`, `#`, `~~~`, `⁂`. */
const BREAK = /^\s*(?:(?:\*\s*){3,}|(?:-\s*){3,}|(?:~\s*){3,}|#|⁂|(?:•\s*){3})\s*$/
const HEADING = /^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/

/**
 * The text without what a reader does not see: private notes, comments on a passage (its words
 * stay) and suggestions, read as what they propose.
 */
const readerText = (s: string) => resolveCriticMarkup(s, true).replace(/%%[\s\S]*?%%/g, '')

/** A line of Markdown as a reader sees it: no marks, no comments, links as their words. */
export function plainLine(s: string): string {
  return readerText(s)
    .replace(/<[^>]+>/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(
      /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g,
      (_, a: string, b?: string) => b ?? a,
    )
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s*(?:>\s*)+/, '')
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '')
    .replace(/(\*\*|__|\*|_|~~|==|`)(?=\S)([\s\S]*?\S)\1/g, '$2')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Markdown of a few lines (a synopsis, a summary, written in a field) as one line of what a reader
 * sees, for a label, a tooltip or a search: no marks, headings or rules, its lines joined.
 */
export function plainLines(s: string): string {
  return s
    .split('\n')
    .filter((l) => !/^\s*(?:[-*_]\s*){3,}$/.test(l))
    .map((l) => plainLine(l.replace(/^\s{0,3}#{1,6}\s+/, '')))
    .filter(Boolean)
    .join(' ')
}

/** How long an opening line runs on a card before it is cut. */
export const OPENING_MAX = 160

/**
 * The first sentence of a scene's text, for a card with no description: headings, scene breaks and
 * comments skipped, marks taken off, cut at the first sentence's end or near `max` characters.
 */
export function openingLine(body: string, max = OPENING_MAX): string {
  for (const raw of readerText(body).split(/\r?\n/)) {
    if (!raw.trim() || BREAK.test(raw) || HEADING.test(raw)) continue
    const line = plainLine(raw)
    if (!line) continue
    const end = /^(.+?[.!?…]["”»)]?)(?:\s|$)/.exec(line)
    const first = end && end[1]!.length >= 12 ? end[1]! : line
    if (first.length <= max) return first
    const cut = first.slice(0, max)
    const space = cut.lastIndexOf(' ')
    return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[,;:\s]+$/, '')}…`
  }
  return ''
}

/**
 * How much of a scene a peek at its card shows before it is cut: about a thousand words, which the
 * peek scrolls through, so most scenes show whole and a long one still opens at once.
 */
export const OPENING_PEEK_MAX = 6000

/**
 * The first paragraphs of a scene's text, as a reader sees them, for a peek at its card (docs/board,
 * "Peek"): headings, scene breaks and comments skipped, marks taken off, a paragraph's lines joined,
 * until about `max` characters, the last paragraph cut near a word's end.
 */
export function openingParagraphs(body: string, max = OPENING_PEEK_MAX): string[] {
  const out: string[] = []
  let used = 0
  let para: string[] = []
  const close = () => {
    const text = para.join(' ').trim()
    para = []
    if (!text || used >= max) return
    const room = max - used
    if (text.length <= room) {
      out.push(text)
      used += text.length
      return
    }
    const cut = text.slice(0, room)
    const space = cut.lastIndexOf(' ')
    out.push(`${(space > room * 0.6 ? cut.slice(0, space) : cut).replace(/[,;:\s]+$/, '')}…`)
    used = max
  }
  for (const raw of body.replace(/%%[\s\S]*?%%/g, '').split(/\r?\n/)) {
    if (used >= max) break
    if (!raw.trim() || BREAK.test(raw) || HEADING.test(raw)) {
      close()
      continue
    }
    const line = plainLine(raw)
    if (line) para.push(line)
  }
  close()
  return out
}

/** Where a scene falls in two: a heading or a scene break with prose on both sides. */
export interface SplitPoint {
  /** The text that stays in the scene. */
  head: string
  /** The text that goes to a new scene after it, without the break or heading line. */
  tail: string
  /** The heading's words, which name the new scene; null at a scene break. */
  title: string | null
}

const hasProse = (s: string) =>
  s.split(/\r?\n/).some((l) => l.trim() && !BREAK.test(l) && !HEADING.test(l) && !!plainLine(l))

/** The first place a scene's text breaks in two, or null when it reads as one scene. */
export function splitPoint(body: string): SplitPoint | null {
  const lines = body.split(/(?<=\n)/)
  let at = 0
  for (const line of lines) {
    const bare = line.replace(/\r?\n$/, '')
    const h = HEADING.exec(bare)
    if (h || BREAK.test(bare)) {
      const head = body.slice(0, at)
      const tail = body.slice(at + line.length)
      if (hasProse(head) && hasProse(tail))
        return { head, tail, title: h ? plainLine(h[2]!) || null : null }
    }
    at += line.length
  }
  return null
}

// ---------------------------------------------------------------- story time

/**
 * The story time that passes before each scene, in minutes, from the last scene before it that
 * has one: negative when it goes back in time, null when it or every scene before has none.
 */
export function timeSteps(times: (StoryTime | null)[]): (number | null)[] {
  let last: StoryTime | null = null
  return times.map((t) => {
    if (!t) return null
    const step = last && last.kind === t.kind ? t.start - last.start : null
    last = t
    return step
  })
}

// ---------------------------------------------------------------- gaps

/**
 * Something across the book a writer would want pointed out, about consecutive scenes in reading
 * order (`scenes` are their ids):
 * - `away`: a main character in none of these scenes, between scenes they are in, or at the end;
 * - `pov`: a point of view character none of these scenes is told from;
 * - `flat`: scenes in a row whose tension stays low;
 * - `still`: scenes in a row whose value does not turn.
 */
export type Gap =
  | { kind: 'away'; who: string; scenes: string[]; after: string | null }
  | { kind: 'pov'; who: string; scenes: string[]; after: string | null }
  | { kind: 'flat'; scenes: string[] }
  | { kind: 'still'; scenes: string[] }

/** A character is a main one once in this share of the scenes with a cast, and at least 3. */
export const MAIN_SHARE = 0.2
/** A main character is away once missing from this many scenes in a row with a cast, at least. */
export const AWAY_MIN = 5
/** A point of view needs this many scenes of its own before its absence is noticed. */
export const POV_MIN = 3
/** Tension this low, or lower, is quiet; this many quiet scenes in a row is a flat stretch. */
export const QUIET_MAX = 3
export const FLAT_RUN = 3
/** This many scenes in a row that do not turn is a still stretch. */
export const STILL_RUN = 3
/** At most this many gaps are listed, the longest first within each kind. */
export const MAX_GAPS = 8

/** Runs of `scenes` that pass `test`, at least `min` long. */
function runs<T>(items: T[], test: (x: T) => boolean, min: number): T[][] {
  const out: T[][] = []
  let cur: T[] = []
  for (const x of items) {
    if (test(x)) cur.push(x)
    else {
      if (cur.length >= min) out.push(cur)
      cur = []
    }
  }
  if (cur.length >= min) out.push(cur)
  return out
}

/** Who leaves for too long: runs of scenes (with the property known) a person is not in. */
function absences(
  rows: { id: string; who: string[] }[],
  minScenes: number,
  minRun: (n: number) => number,
  kind: 'away' | 'pov',
): Gap[] {
  const counts = new Map<string, number>()
  for (const r of rows) for (const w of new Set(r.who)) counts.set(w, (counts.get(w) ?? 0) + 1)
  const out: Gap[] = []
  const need = minRun(rows.length)
  for (const [who, n] of counts) {
    if (n < minScenes) continue
    const first = rows.findIndex((r) => r.who.includes(who))
    // Before a person first comes in, they are not missing yet.
    const from = rows.slice(first)
    for (const run of runs(from, (r) => !r.who.includes(who), need)) {
      const i = rows.indexOf(run[0]!)
      out.push({ kind, who, scenes: run.map((r) => r.id), after: rows[i - 1]?.id ?? null })
    }
  }
  return out
}

/**
 * The gaps in a book's scenes, in reading order. Only what the scenes say counts: a scene with no
 * cast tells nothing of who is away, one with no tension nothing of the pace.
 */
export function boardGaps(scenes: Pick<BinderNode, 'id' | 'meta'>[], defs: SceneFieldDef[]): Gap[] {
  const infos = scenes.map((s) => ({ id: s.id, info: sceneInfo(s) }))
  const cast = infos.filter((x) => x.info.cast.length)
  const main = Math.max(3, Math.ceil(cast.length * MAIN_SHARE))
  const away =
    cast.length >= AWAY_MIN * 2
      ? absences(
          cast.map((x) => ({ id: x.id, who: x.info.cast })),
          main,
          (n) => Math.max(AWAY_MIN, Math.ceil(n / 4)),
          'away',
        )
      : []
  const told = infos.filter((x) => x.info.pov)
  const povs = new Set(told.map((x) => x.info.pov!))
  const pov =
    povs.size > 1 && told.length >= POV_MIN * 2
      ? absences(
          told.map((x) => ({ id: x.id, who: [x.info.pov!] })),
          POV_MIN,
          (n) => Math.max(POV_MIN + 1, Math.ceil(n / 3)),
          'pov',
        )
      : []
  const tension = scenes.map((s) => ({ id: s.id, v: sceneTension(s, defs) }))
  const flat: Gap[] = runs(tension, (x) => x.v !== null && x.v <= QUIET_MAX, FLAT_RUN).map((r) => ({
    kind: 'flat',
    scenes: r.map((x) => x.id),
  }))
  const shifts = scenes.map((s) => ({ id: s.id, v: sceneShift(s, defs) }))
  const still: Gap[] = runs(shifts, (x) => !!x.v && turnOf(x.v) === 'flat', STILL_RUN).map((r) => ({
    kind: 'still',
    scenes: r.map((x) => x.id),
  }))
  const longest = (a: Gap, b: Gap) => b.scenes.length - a.scenes.length
  return [
    ...pov.sort(longest),
    ...away.sort(longest),
    ...flat.sort(longest),
    ...still.sort(longest),
  ].slice(0, MAX_GAPS)
}
