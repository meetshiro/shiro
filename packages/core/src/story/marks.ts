import { normalizeQuote, type Reading } from './ledger'

/**
 * Marks and scene frames (docs/analysis section 14). A mark is a reading with `subject: passage`,
 * the kind as its `key`, anchored by its `quote` and `context` as comments are; the Markdown stays
 * clean. A kind says what it exempts from checks and how facts read inside it are recorded. A
 * scene's `frame` works as a mark over the whole scene.
 */

export type MarkLine = 'solid' | 'dotted' | 'dashed' | 'wavy'
export const MARK_LINES: readonly MarkLine[] = ['solid', 'dotted', 'dashed', 'wavy']

/** What a mark or frame keeps checks off: an area, every check, or one check by id. */
export type Exempt = 'knowledge' | 'facts' | 'time' | 'all' | (string & {})

/** How facts read inside a mark are recorded (14.1). */
export type MarkReading = 'usual' | 'belief' | 'lie' | 'unreal'

export interface MarkKind {
  id: string
  name: string
  nameFr?: string
  nameDe?: string
  nameEs?: string
  nameHi?: string
  nameJa?: string
  /** A design token (`chart-1` … `chart-8`) or a colour the writer chose. */
  color: string
  line: MarkLine
  exempts: Exempt[]
  /** Shiro's own kinds; the writer's own read as usual. */
  reads?: MarkReading
  builtin?: boolean
}

const kind = (k: MarkKind): MarkKind => ({ ...k, builtin: true })

/** Shiro's mark kinds, each told apart by its line as well as its colour. */
export const BUILTIN_MARKS: readonly MarkKind[] = [
  kind({
    id: 'unreliable',
    name: 'Unreliable',
    nameFr: 'Peu fiable',
    nameDe: 'Unzuverlässig',
    nameEs: 'Poco fiable',
    nameHi: 'अविश्वसनीय',
    nameJa: '信頼できない',
    color: 'chart-5',
    line: 'dotted',
    exempts: ['knowledge', 'facts'],
    reads: 'belief',
  }),
  kind({
    id: 'mistaken',
    name: 'Mistaken belief',
    nameFr: 'Croyance erronée',
    nameDe: 'Irrtum',
    nameEs: 'Creencia errónea',
    nameHi: 'ग़लत धारणा',
    nameJa: '思い込み',
    color: 'chart-2',
    line: 'wavy',
    exempts: ['knowledge'],
    reads: 'belief',
  }),
  kind({
    id: 'lie',
    name: 'Lie',
    nameFr: 'Mensonge',
    nameDe: 'Lüge',
    nameEs: 'Mentira',
    nameHi: 'झूठ',
    nameJa: '嘘',
    color: 'chart-1',
    line: 'dashed',
    exempts: ['knowledge', 'facts'],
    reads: 'lie',
  }),
  kind({
    id: 'dream',
    name: 'Dream',
    nameFr: 'Rêve',
    nameDe: 'Traum',
    nameEs: 'Sueño',
    nameHi: 'सपना',
    nameJa: '夢',
    color: 'chart-4',
    line: 'dotted',
    exempts: ['facts'],
    reads: 'unreal',
  }),
  kind({
    id: 'hypothetical',
    name: 'Hypothetical',
    nameFr: 'Hypothèse',
    nameDe: 'Hypothese',
    nameEs: 'Hipótesis',
    nameHi: 'काल्पनिक',
    nameJa: '仮定',
    color: 'chart-6',
    line: 'dashed',
    exempts: ['facts'],
    reads: 'unreal',
  }),
  kind({
    id: 'ignore',
    name: 'Do not check',
    nameFr: 'Ne pas vérifier',
    nameDe: 'Nicht prüfen',
    nameEs: 'No comprobar',
    nameHi: 'जाँच न करें',
    nameJa: 'チェックしない',
    color: 'chart-8',
    line: 'solid',
    exempts: ['all'],
    reads: 'usual',
  }),
]

/** Reads the writer's own kinds from `project.json` or `series.json` (`marks`). */
export function parseMarkKinds(raw: unknown): MarkKind[] {
  if (!Array.isArray(raw)) return []
  const out: MarkKind[] = []
  for (const x of raw) {
    if (!x || typeof x !== 'object') continue
    const o = x as Record<string, unknown>
    const id = typeof o.id === 'string' ? o.id.trim() : ''
    if (!/^[a-z0-9][\w-]{0,63}$/.test(id)) continue
    const line = MARK_LINES.find((l) => l === o.line) ?? 'solid'
    out.push({
      id,
      name: typeof o.name === 'string' && o.name.trim() ? o.name.trim() : id,
      ...(typeof o.name_fr === 'string' && o.name_fr.trim() ? { nameFr: o.name_fr.trim() } : {}),
      ...(typeof o.name_de === 'string' && o.name_de.trim() ? { nameDe: o.name_de.trim() } : {}),
      ...(typeof o.name_es === 'string' && o.name_es.trim() ? { nameEs: o.name_es.trim() } : {}),
      ...(typeof o.name_hi === 'string' && o.name_hi.trim() ? { nameHi: o.name_hi.trim() } : {}),
      ...(typeof o.name_ja === 'string' && o.name_ja.trim() ? { nameJa: o.name_ja.trim() } : {}),
      color: typeof o.color === 'string' && o.color.trim() ? o.color.trim() : 'chart-3',
      line,
      exempts: Array.isArray(o.exempts) ? o.exempts.map(String) : [],
      reads: 'usual',
    })
  }
  return out
}

/** Shiro's kinds, then the series' and the project's; a later one with the same id wins. */
export function markKinds(...lists: (MarkKind[] | undefined)[]): MarkKind[] {
  const byId = new Map<string, MarkKind>()
  for (const k of BUILTIN_MARKS) byId.set(k.id, k)
  for (const l of lists) for (const k of l ?? []) byId.set(k.id, k)
  return [...byId.values()]
}

export const markName = (k: MarkKind, lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja') =>
  ({ en: null, fr: k.nameFr, de: k.nameDe, es: k.nameEs, hi: k.nameHi, ja: k.nameJa })[lang] ||
  k.name

/** A colour as CSS: a design token by name, or the writer's colour as written. */
export const markColor = (k: Pick<MarkKind, 'color'>) =>
  /^chart-[1-8]$/.test(k.color)
    ? `var(--${k.color})`
    : /^(vermilion|ochre|moss|indigo|plum|slate)$/.test(k.color)
      ? `var(--label-${k.color})`
      : k.color

// ---------------------------------------------------------------- frames

export const FRAMES = [
  'flashback',
  'flash-forward',
  'dream',
  'hypothetical',
  'story-within',
  'unreliable',
] as const
export type Frame = (typeof FRAMES)[number]

/** What a frame exempts and how facts inside it read (14.2). */
export const FRAME_RULES: Record<Frame, { exempts: Exempt[]; reads: MarkReading }> = {
  flashback: { exempts: ['time'], reads: 'usual' },
  'flash-forward': { exempts: ['time'], reads: 'usual' },
  dream: { exempts: ['facts'], reads: 'unreal' },
  hypothetical: { exempts: ['facts'], reads: 'unreal' },
  'story-within': { exempts: ['facts', 'knowledge'], reads: 'lie' },
  unreliable: { exempts: ['knowledge', 'facts'], reads: 'belief' },
}

/** A scene's frame from its front matter; null for the story's present. */
export function frameOf(meta: Record<string, unknown>): Frame | null {
  const v = typeof meta.frame === 'string' ? meta.frame.trim().toLowerCase() : ''
  if (!v) return null
  if (FRAMES.includes(v as Frame)) return v as Frame
  // Before frames were a field, "flash back" and the French were typed by hand.
  if (/^flash ?back|retour en arrière$/.test(v)) return 'flashback'
  if (/^flash ?forward|saut en avant$/.test(v)) return 'flash-forward'
  return null
}

/**
 * Whether a scene's frame takes it out of the story's order (a flashback, a flash-forward): the
 * `time-forward` check and the Timeline's reading path both read the story around it.
 */
export function outOfTime(meta: Record<string, unknown>): boolean {
  const frame = frameOf(meta)
  return !!frame && FRAME_RULES[frame].exempts.includes('time')
}

// ---------------------------------------------------------------- marks in a scene

export interface Mark {
  id: string
  kind: string
  quote: string
  context?: string
  by: string
  state: Reading['state']
  note?: string
}

export const isMark = (r: Pick<Reading, 'subject'>) => r.subject === 'passage'

/** A scene's marks: its passage readings that are not rejected. */
export function marksIn(readings: readonly Reading[]): Mark[] {
  return readings
    .filter((r) => isMark(r) && r.state !== 'rejected' && !!r.quote)
    .map((r) => ({
      id: r.id,
      kind: r.key,
      quote: r.quote!,
      ...(r.context ? { context: r.context } : {}),
      by: r.by,
      state: r.state,
      ...(r.note ? { note: r.note } : {}),
    }))
}

/** Two passages of one scene overlap: one holds the other, or they share words at an edge. */
export function overlaps(a: string, b: string): boolean {
  const x = normalizeQuote(a)
  const y = normalizeQuote(b)
  if (!x || !y) return false
  if (x.includes(y) || y.includes(x)) return true
  // A use quoted across the mark's edge: the end of one starts the other (at least five words).
  const words = (s: string) => s.split(' ')
  const xs = words(x)
  const ys = words(y)
  for (let n = Math.min(xs.length, ys.length); n >= 5; n--) {
    if (xs.slice(-n).join(' ') === ys.slice(0, n).join(' ')) return true
    if (ys.slice(-n).join(' ') === xs.slice(0, n).join(' ')) return true
  }
  return false
}

const covers = (exempts: readonly Exempt[], area: string | null, check: string) =>
  exempts.includes('all') || exempts.includes(check) || (!!area && exempts.includes(area as Exempt))

/** Whether a check's finding at this passage is kept off by the scene's frame or a mark on it. */
export function exemptAt(
  at: { meta: Record<string, unknown>; marks: Mark[]; quote?: string },
  kinds: readonly MarkKind[],
  area: string | null,
  check: string,
): boolean {
  const frame = frameOf(at.meta)
  if (frame && covers(FRAME_RULES[frame].exempts, area, check)) return true
  if (!at.quote) return false
  for (const m of at.marks) {
    const k = kinds.find((x) => x.id === m.kind)
    if (k && covers(k.exempts, area, check) && overlaps(m.quote, at.quote)) return true
  }
  return false
}

/** How a fact read at this passage is recorded, by the strongest rule over it. */
export function readingRuleAt(
  at: { meta: Record<string, unknown>; marks: Mark[]; quote?: string },
  kinds: readonly MarkKind[],
): MarkReading {
  const rules: MarkReading[] = []
  const frame = frameOf(at.meta)
  if (frame) rules.push(FRAME_RULES[frame].reads)
  if (at.quote)
    for (const m of at.marks) {
      const k = kinds.find((x) => x.id === m.kind)
      if (k && overlaps(m.quote, at.quote)) rules.push(k.reads ?? 'usual')
    }
  for (const r of ['lie', 'unreal', 'belief'] as const) if (rules.includes(r)) return r
  return 'usual'
}

/**
 * A fact as a mark or frame records it (14.1): inside a mistaken or unreliable passage, `knows`
 * becomes `believes`; inside a lie a listener's `knows` is `believes` and other facts are not
 * truths; in a dream or a hypothetical, knowledge is `suspects` and other facts are not truths.
 * Null drops the fact: it is not the story's.
 */
export function asRecorded<T extends { type: string; stance?: string }>(
  f: T,
  rule: MarkReading,
  knowledge: (type: string) => boolean,
): T | null {
  if (rule === 'usual') return f
  if (knowledge(f.type)) {
    const stance = f.stance ?? 'knows'
    if (stance !== 'knows') return f
    return { ...f, stance: rule === 'unreal' ? 'suspects' : 'believes' }
  }
  return null
}
