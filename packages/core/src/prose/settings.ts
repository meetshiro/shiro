import { bookOf, readingBand } from '../book'

/** Every check the prose report makes. */
export const PROSE_RULES = [
  'veryHard',
  'hard',
  'adverb',
  'passive',
  'filler',
  'simpler',
  'cliche',
  'echo',
  'overused',
  'phrase',
  'tag',
  'starter',
  'sticky',
  'rare',
  'acronym',
  'language',
  'easyread',
  'notation',
  'variant',
] as const
export type ProseRule = (typeof PROSE_RULES)[number]

/** The word lists a project can add to. */
export type ProseList = 'filler' | 'simpler' | 'cliche' | 'tag'

/** The prose report's thresholds and word lists, under `prose` in `.shiro/project.json`. */
export interface ProseSettings {
  /** The reading grade the writing aims at; above it the text reads as harder than intended. */
  targetGrade: number
  /** Below this grade the text reads younger than its readers; 0 for no floor. */
  floorGrade: number
  /** A sentence of at least `minWords` words at this grade or above is hard to read. */
  hardGrade: number
  veryHardGrade: number
  minWords: number
  /** A word used again within this many words is an echo. */
  echoWindow: number
  /** Shortest word, in letters, that counts as an echo or an overused word. */
  minLength: number
  /** A word used this many times more often here than in the whole book is overused. */
  overuse: number
  /** Glue words, in percent of a sentence, from which it is sticky. */
  sticky: number
  /**
   * A word less common than this many of the language's most common words is rare for the
   * readers; 0 for no rare words.
   */
  rareRank: number
  /** Checks turned off for this project. */
  off: ProseRule[]
  /** Words and phrases added to the built-in lists; `simpler` entries read `word = plainer`. */
  extra: Partial<Record<ProseList, string[]>>
  /** Words and phrases never flagged in this project, by any check. */
  ignore: string[]
}

const BASE: ProseSettings = {
  targetGrade: 9,
  floorGrade: 0,
  hardGrade: 10,
  veryHardGrade: 14,
  minWords: 14,
  echoWindow: 30,
  minLength: 4,
  overuse: 3,
  sticky: 60,
  rareRank: 20000,
  off: [],
  extra: {},
  ignore: [],
}

const num = (v: unknown, fallback: number, min: number, max: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback
const strings = (v: unknown) =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x.trim()) : []

/** Checks only young readers need (book.ts `YOUNG_AUDIENCES`): strong language. */
export const YOUNG_RULES: readonly ProseRule[] = ['language']
/** Checks only non-fiction needs: acronyms spelled out at first use. */
export const NON_FICTION_RULES: readonly ProseRule[] = ['acronym']
/** Checks only Easy Read books get (FALC in French): digits, short sentences, no brackets. */
export const EASY_READ_RULES: readonly ProseRule[] = ['easyread']

/** Checks Japanese and Hindi have: the signs of a manuscript, and one word written two ways. */
export const NOTATION_RULES: readonly ProseRule[] = ['notation', 'variant']

/** The furthest rank the rare word check can tell (the frequency list's length). */
export const RARE_RANK_MAX = 25000

/** Whether the project's readers are young: children's and teen books. */
export const youngReaders = (project: ProseProject = {}) => {
  const b = readingBand(project)
  return b.min !== null || b.max <= 8
}

/** What the prose settings read of a project: its readers, whether it is fiction, its language. */
export type ProseProject = {
  audience?: unknown
  fiction?: unknown
  genre?: unknown
  language?: unknown
}

/**
 * The checks a project's book can use: strong language only for young readers, acronyms only in
 * non-fiction, the Easy Read rules only for Easy Read readers, a manuscript's signs in Japanese and Hindi.
 */
export function proseRules(project: ProseProject = {}): ProseRule[] {
  const young = youngReaders(project)
  const fiction = bookOf(project).fiction
  const easy = project.audience === 'easy-read'
  return PROSE_RULES.filter(
    (r) =>
      (young || !YOUNG_RULES.includes(r)) &&
      (!fiction || !NON_FICTION_RULES.includes(r)) &&
      (easy || !EASY_READ_RULES.includes(r)) &&
      (project.language === 'ja' || project.language === 'hi' || !NOTATION_RULES.includes(r)),
  )
}

/**
 * The report's defaults for a project: its readers' reading band (book.ts `READING_BANDS`) for
 * the grades and the rare word reach, the long-standing defaults for the rest.
 */
export function proseDefaults(project: ProseProject = {}): ProseSettings {
  const b = readingBand(project)
  const rules = proseRules(project)
  return {
    ...BASE,
    targetGrade: b.max,
    floorGrade: b.min ?? 0,
    hardGrade: b.hard,
    veryHardGrade: b.veryHard,
    minWords: b.minWords,
    rareRank: b.rare,
    off: PROSE_RULES.filter((r) => !rules.includes(r)),
    extra: {},
    ignore: [],
  }
}

/** The report's defaults for a book with no readers set (or adult readers). */
export const PROSE_DEFAULTS: ProseSettings = proseDefaults()

/** The grade settings the readers set; Settings › Book clears them when the readers change. */
export const READING_KEYS = [
  'targetGrade',
  'floorGrade',
  'hardGrade',
  'veryHardGrade',
  'minWords',
  'rareRank',
] as const

/** Whether the writer set their own reading level in the prose settings, over the readers'. */
export function ownReadingLevel(project: object): boolean {
  const p = ((project as { prose?: unknown }).prose ?? {}) as Record<string, unknown>
  return READING_KEYS.some((k) => typeof p[k] === 'number')
}

/** The project's prose settings, with its readers' defaults for anything missing or out of range. */
export function readProse(project: object): ProseSettings {
  const p = ((project as { prose?: unknown }).prose ?? {}) as Partial<
    Record<keyof ProseSettings, unknown>
  >
  const d = proseDefaults(project as ProseProject)
  const extra = (p.extra ?? {}) as Record<string, unknown>
  return {
    targetGrade: num(p.targetGrade, d.targetGrade, 1, 20),
    floorGrade: num(p.floorGrade, d.floorGrade, 0, 20),
    hardGrade: num(p.hardGrade, d.hardGrade, 1, 30),
    veryHardGrade: num(p.veryHardGrade, d.veryHardGrade, 1, 30),
    minWords: num(p.minWords, d.minWords, 1, 100),
    echoWindow: num(p.echoWindow, d.echoWindow, 0, 500),
    minLength: num(p.minLength, d.minLength, 1, 20),
    overuse: num(p.overuse, d.overuse, 1, 100),
    sticky: num(p.sticky, d.sticky, 1, 100),
    rareRank: Math.round(num(p.rareRank, d.rareRank, 0, RARE_RANK_MAX)),
    // The writer's checks turned off, and those the book cannot use (see proseRules).
    off: [
      ...new Set([
        ...strings(p.off).filter((r): r is ProseRule =>
          (PROSE_RULES as readonly string[]).includes(r),
        ),
        ...d.off,
      ]),
    ],
    extra: {
      filler: strings(extra.filler),
      simpler: strings(extra.simpler),
      cliche: strings(extra.cliche),
      tag: strings(extra.tag),
    },
    ignore: strings(p.ignore),
  }
}

/** What to write back to `project.json`: only what differs from the project's defaults. */
export function proseToSave(
  s: ProseSettings,
  project: ProseProject = {},
): Partial<ProseSettings> | undefined {
  const out: Partial<ProseSettings> = {}
  const d = proseDefaults(project)
  for (const k of [
    'targetGrade',
    'floorGrade',
    'hardGrade',
    'veryHardGrade',
    'minWords',
    'echoWindow',
    'minLength',
    'overuse',
    'sticky',
    'rareRank',
  ] as const)
    if (s[k] !== d[k]) out[k] = s[k]
  const off = s.off.filter((r) => !d.off.includes(r))
  if (off.length) out.off = off
  const extra = Object.fromEntries(
    Object.entries(s.extra).filter(([, v]) => v && v.length),
  ) as ProseSettings['extra']
  if (Object.keys(extra).length) out.extra = extra
  if (s.ignore.length) out.ignore = [...s.ignore]
  return Object.keys(out).length ? out : undefined
}
