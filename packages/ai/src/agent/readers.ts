import {
  analyzeProse,
  bookReading,
  foldProse,
  isAudience,
  ownReadingLevel,
  plainProse,
  PROSE_RULES,
  proseCounts,
  proseRules,
  readProse,
  READING_KEYS,
  READING_MIN_WORDS,
  type Audience,
  type BinderNode,
  type ProseCounts,
  type ProseFinding,
  type ProseLang,
  type ProseRule,
  type ProseSettings,
  type ProseWordRanks,
  type ReadingLevel,
} from '@shiro/core'
import { isHidden, type Book } from './book'
import { READERS_WORDS } from './context'

/**
 * The `count` tool's answers about the book's readers: the reading grade of each chapter against
 * the readers' band, and the checks the readers bring (rare words, acronyms, strong language,
 * Easy Read). Grades come from the same counts as the Board's Reading level mode and the prose
 * panel, so the numbers match; the checks run the prose report over the whole book at once. A
 * scene hidden from Shiro is never read: it is only counted as left out.
 */

/** The checks the readers bring, as the tool's `what`. */
export const READER_CHECKS = ['rare', 'acronyms', 'language', 'easyread'] as const
export type ReaderCheck = (typeof READER_CHECKS)[number]

const RULE: Record<ReaderCheck, ProseRule> = {
  rare: 'rare',
  acronyms: 'acronym',
  language: 'language',
  easyread: 'easyread',
}

/** Why a check is not made for every book. */
const ONLY: Record<ReaderCheck, string> = {
  rare: 'Rare words are not checked for these readers.',
  acronyms: 'Acronyms are only checked in non-fiction.',
  language: 'Strong language is only checked for young readers.',
  easyread: 'The Easy Read rules only apply to Easy Read books.',
}

const NAME: Record<ReaderCheck, string> = {
  rare: 'rare word',
  acronyms: 'acronym',
  language: 'strong language',
  easyread: 'Easy Read',
}

/** Who the answer is for: the book's readers, or readers the writer asks about. */
export interface Readers {
  settings: ProseSettings
  rules: ProseRule[]
  audience: Audience | null
  /** Readers the writer asked about, rather than the book's own. */
  asked: boolean
}

export function readersFor(b: Book, audience?: Audience): Readers {
  const p = b.vault.project as unknown as Record<string, unknown>
  if (!audience)
    return {
      settings: readProse(p),
      rules: proseRules(p),
      audience: isAudience(p.audience) ? p.audience : null,
      asked: false,
    }
  // Other readers bring their own band: the level the writer set is for the book's readers.
  const prose = { ...((p.prose ?? {}) as Record<string, unknown>) }
  for (const k of READING_KEYS) delete prose[k]
  const q = { ...p, audience, prose }
  return { settings: readProse(q), rules: proseRules(q), audience, asked: true }
}

const band = (s: ProseSettings) =>
  s.floorGrade > 0 ? `grade ${s.floorGrade} to ${s.targetGrade}` : `grade ${s.targetGrade} or lower`

const LEVEL: Record<Exclude<ReadingLevel, 'short'>, string> = {
  good: 'within',
  fair: 'above',
  hard: 'above',
  young: 'below',
}

/** "grade 12.1, above the readers' grade 6 or lower (hard)" */
function gradeText(grade: number, level: ReadingLevel, s: ProseSettings): string {
  if (level === 'short') return 'too short to tell'
  return `grade ${grade}, ${LEVEL[level]} the readers' ${band(s)} (${level})`
}

const thousands = (n: number) => n.toLocaleString('en')
const plural = (n: number, one: string, many = `${one}s`) =>
  `${thousands(n)} ${n === 1 ? one : many}`

function readersHead(b: Book, r: Readers): string {
  const own = b.vault.project.audience
  const who = r.audience
    ? READERS_WORDS[r.audience]
    : 'not set (the default band; the writer can set them in Settings, Book)'
  const level =
    !r.asked && ownReadingLevel(b.vault.project)
      ? ', as the writer set it in the prose settings'
      : ''
  const lines = [
    `${r.asked ? 'Readers asked about' : 'Readers'}: ${who}; reading band ${band(r.settings)}${level}.`,
  ]
  if (r.asked && own !== r.audience)
    lines.push(`The book's own readers: ${isAudience(own) ? READERS_WORDS[own] : 'not set'}.`)
  return lines.join('\n')
}

// ---------------------------------------------------------------- the book as the Board reads it

interface ScenePart {
  id: string
  title: string
  chapter: string
  chapterId: string
  text: string
  counts: ProseCounts
}

interface ChapterPart {
  id: string
  title: string
  scenes: ScenePart[]
  hidden: number
}

interface Scan {
  lang: ProseLang
  chapters: ChapterPart[]
  hidden: number
  words: number
}

/**
 * The book's chapters as the Board groups them (stores/prose.ts `reading`): the manuscript's loose
 * scenes as one, a part's own scenes as one, then each chapter, those in parts named with their
 * part, with every scene inside it (Vault.sceneGroups). Hidden scenes are left out.
 */
function scanBook(b: Book): Scan {
  const v = b.vault
  const lang = v.project.language
  const groups: { id: string; title: string; nodes: BinderNode[] }[] = v.sceneGroups().map((g) => ({
    id: g.folder.id,
    title: g.folder.id === v.manuscript.id ? '(no chapter)' : g.title,
    nodes: g.scenes,
  }))
  let hidden = 0
  let words = 0
  const chapters: ChapterPart[] = []
  for (const g of groups) {
    const shown = g.nodes.filter((n) => !isHidden(b, n.id))
    const left = g.nodes.length - shown.length
    hidden += left
    // A chapter of hidden scenes only says nothing, not even that it is short.
    if (left && !shown.length) continue
    const scenes = shown.map((n) => {
      const text = plainProse(v.bodyOf(n.id))
      const counts = proseCounts(text, lang)
      words += counts.words
      return { id: n.id, title: n.title, chapter: g.title, chapterId: g.id, text, counts }
    })
    chapters.push({ id: g.id, title: g.title, scenes, hidden: left })
  }
  return { lang, chapters, hidden, words }
}

interface Found {
  f: ProseFinding
  scene: ScenePart
}

interface Extras {
  ranks?: ProseWordRanks | null
  known?: readonly string[]
  dismissed?: ReadonlySet<string>
}

/**
 * The prose report's findings for some checks over the whole book read as one text, so a name
 * seen in lower case anywhere or an acronym spelled out in an earlier chapter counts, each with
 * the scene it is in. Checks the readers do not get, or the writer turned off, find nothing.
 */
function findInBook(scan: Scan, r: Readers, rules: ProseRule[], extras: Extras = {}): Found[] {
  const on = new Set(rules.filter((x) => !r.settings.off.includes(x)))
  if (!on.size) return []
  const settings = { ...r.settings, off: PROSE_RULES.filter((x) => !on.has(x)) }
  const starts: { at: number; scene: ScenePart }[] = []
  let text = ''
  for (const ch of scan.chapters)
    for (const s of ch.scenes) {
      starts.push({ at: text.length, scene: s })
      text += `${s.text}\n`
    }
  if (!text.trim()) return []
  const report = analyzeProse(text, { lang: scan.lang, settings, ...extras })
  const sceneAt = (from: number) => {
    let lo = 0
    let hi = starts.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (starts[mid]!.at <= from) lo = mid
      else hi = mid - 1
    }
    return starts[lo]!.scene
  }
  return report.findings
    .filter((f) => on.has(f.rule))
    .sort((a, b) => a.from - b.from)
    .map((f) => ({ f, scene: sceneAt(f.from) }))
}

const sceneRef = (s: ScenePart) => `"${s.title}" [${s.id}]`

function hiddenLine(scan: Scan): string[] {
  return scan.hidden ? [`${plural(scan.hidden, 'hidden scene')} left out.`] : []
}

/** Words counted and how often each comes, most frequent first. */
function tally(words: Iterable<string>): [string, number][] {
  const m = new Map<string, number>()
  for (const w of words) m.set(w, (m.get(w) ?? 0) + 1)
  return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
}
const tallyText = (t: [string, number][], n: number) =>
  t
    .slice(0, n)
    .map(([w, c]) => `${w} ×${c}`)
    .join(', ')

/** Scenes with the most findings, most first. */
function topScenes(found: Found[], n: number): string {
  const by = new Map<ScenePart, number>()
  for (const x of found) by.set(x.scene, (by.get(x.scene) ?? 0) + 1)
  return [...by]
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([s, c]) => `${sceneRef(s)} ${c}`)
    .join(', ')
}

const perThousand = (n: number, words: number) => (words ? Math.round((n / words) * 10000) / 10 : 0)

// ---------------------------------------------------------------- readability

function readability(scan: Scan, r: Readers): { summary: string[]; lines: string[] } {
  const counts = new Map<string, ProseCounts>()
  for (const ch of scan.chapters) for (const s of ch.scenes) counts.set(s.id, s.counts)
  const reading = bookReading(
    scan.chapters.map((c) => ({ id: c.id, scenes: c.scenes.map((s) => s.id) })),
    (id) => counts.get(id),
    scan.lang,
    r.settings,
  )
  const whole = reading.book
  const summary = [
    whole.grade === null
      ? `Whole book: ${plural(whole.words, 'word')}, too short to tell (a grade needs ${READING_MIN_WORDS} words).`
      : `Whole book: ${gradeText(whole.grade, whole.level, r.settings)}, ${plural(whole.words, 'word')}.`,
  ]
  const hard = findInBook(scan, r, ['hard', 'veryHard'])
  const hardIn = new Map<string, number>()
  for (const x of hard) hardIn.set(x.scene.chapterId, (hardIn.get(x.scene.chapterId) ?? 0) + 1)
  const lines = [
    `Levels: good within the band, fair up to 3 grades above it, hard more than 3 above, young below its floor. Each chapter is read as one text, as on the Board's Reading level mode.`,
  ]
  reading.chapters.forEach((c, i) => {
    const ch = scan.chapters[i]!
    const left = ch.hidden ? ` (${plural(ch.hidden, 'hidden scene')} left out)` : ''
    if (c.grade === null) {
      lines.push(`${ch.title}: ${plural(c.words, 'word')}, too short to tell${left}`)
      return
    }
    const sentences = ch.scenes.reduce((n, s) => n + s.counts.sentences, 0)
    const mean = sentences ? Math.round((c.words / sentences) * 10) / 10 : 0
    lines.push(
      `${ch.title}: ${gradeText(c.grade, c.level, r.settings)}; ${plural(c.words, 'word')}, sentences of ${mean} words on average, ${plural(hardIn.get(ch.id) ?? 0, 'hard sentence')}${left}`,
    )
  })
  const above = reading.chapters
    .flatMap((c, i) => c.scenes.map((s, j) => ({ s, scene: scan.chapters[i]!.scenes[j]! })))
    .filter(({ s }) => s.grade !== null && (s.level === 'fair' || s.level === 'hard'))
    .sort((a, b) => b.s.grade! - a.s.grade!)
    .slice(0, 3)
  if (above.length)
    lines.push(
      `Scenes furthest above the band: ${above
        .map(({ s, scene }) => `${sceneRef(scene)} in ${scene.chapter}, grade ${s.grade}`)
        .join('; ')}.`,
    )
  return { summary, lines }
}

// ---------------------------------------------------------------- the readers' checks

/** Why a check is not made for these readers, or null when it is. */
function notMade(check: ReaderCheck, r: Readers): string | null {
  const rule = RULE[check]
  if (!r.rules.includes(rule)) return ONLY[check]
  if (r.settings.off.includes(rule))
    return `The writer turned the ${NAME[check]} check off in the prose settings.`
  if (check === 'rare' && r.settings.rareRank <= 0) return ONLY.rare
  return null
}

const HINTS: Record<string, string> = {
  long: 'sentences over 15 words',
  number: 'numbers in words',
  semicolon: 'semicolons',
  brackets: 'brackets',
  abbreviation: 'abbreviations',
  percent: 'percentages',
}

async function check(
  b: Book,
  scan: Scan,
  r: Readers,
  what: ReaderCheck,
): Promise<{ summary: string[]; lines: string[] }> {
  const no = notMade(what, r)
  if (no) return { summary: [no], lines: [] }
  const extras: Extras = {
    known: b.world?.knownWords() ?? [],
    dismissed: new Set(await b.vault.readProseIgnored().catch(() => [])),
  }
  if (what === 'rare') {
    // The list of common words is large: loaded only when asked, as the prose worker does.
    const { wordRanks } = await import('@shiro/core/frequency')
    extras.ranks = wordRanks(scan.lang)
    if (!extras.ranks.size) {
      const lang = {
        en: 'English',
        fr: 'French',
        de: 'German',
        es: 'Spanish',
        hi: 'Hindi',
        ja: 'Japanese',
      }[scan.lang]
      return {
        summary: [
          `Rare words: not available for ${lang} books yet (Shiro has no word list for it).`,
        ],
        lines: [],
      }
    }
  }
  const found = findInBook(scan, r, [RULE[what]], extras)
  const byChapter = (f: (list: Found[], ch: ChapterPart) => string) =>
    scan.chapters.map((ch) => {
      const list = found.filter((x) => ch.scenes.includes(x.scene))
      return `${ch.title}: ${list.length ? f(list, ch) : 'none'}`
    })
  const word = (x: Found) => foldProse(x.f.text)

  if (what === 'rare') {
    const all = tally(found.map(word))
    const lang = {
      en: 'English',
      fr: 'French',
      de: 'German',
      es: 'Spanish',
      hi: 'Hindi',
      ja: 'Japanese',
    }[scan.lang]
    const summary = [
      found.length
        ? `Rare words for these readers: ${thousands(found.length)} (${perThousand(found.length, scan.words)} per 1,000 words). Most frequent: ${tallyText(all, 10)}.`
        : 'No rare words for these readers.',
    ]
    if (!found.length) return { summary, lines: [] }
    return {
      summary,
      lines: [
        `Rare: past the ${thousands(Math.min(r.settings.rareRank, extras.ranks?.size ?? Infinity))} most common ${lang} words, leaving out names and the Notebook's names and terms, as the prose report marks them.`,
        ...byChapter((list, ch) => {
          const words = ch.scenes.reduce((n, s) => n + s.counts.words, 0)
          return `${list.length} (${perThousand(list.length, words)} per 1,000 words): ${tallyText(tally(list.map(word)), 6)}`
        }),
        `Scenes with the most: ${topScenes(found, 3)}.`,
      ],
    }
  }

  if (what === 'acronyms') {
    if (!found.length)
      return {
        summary: ['Every acronym is spelled out at its first use, or is one readers know.'],
        lines: [],
      }
    return {
      summary: [
        `Acronyms not spelled out at their first use: ${plural(found.length, 'acronym')}, ${found
          .slice(0, 10)
          .map((x) => x.f.text)
          .join(', ')}.`,
      ],
      lines: [
        'Each where the book first uses it; spell it out there, as in "World Health Organization (WHO)".',
        ...found.map((x) => `${x.f.text}: ${sceneRef(x.scene)} in ${x.scene.chapter}`),
      ],
    }
  }

  if (what === 'language') {
    if (!found.length) return { summary: ['No strong language for these readers.'], lines: [] }
    return {
      summary: [
        `Strong language for young readers: ${plural(found.length, 'word')} (${tallyText(tally(found.map(word)), 10)}).`,
      ],
      lines: [
        ...byChapter((list) => `${list.length} (${tallyText(tally(list.map(word)), 6)})`),
        `Scenes: ${topScenes(found, 10)}.`,
      ],
    }
  }

  // Easy Read
  if (!found.length) return { summary: ['No Easy Read rule broken.'], lines: [] }
  const kinds = (list: Found[]) =>
    tallyText(tally(list.map((x) => HINTS[x.f.hint ?? ''] ?? 'other')), 6)
  return {
    summary: [`Easy Read rules broken: ${thousands(found.length)} times (${kinds(found)}).`],
    lines: [
      ...byChapter((list) => `${list.length} (${kinds(list)})`),
      `Scenes with the most: ${topScenes(found, 3)}.`,
    ],
  }
}

// ---------------------------------------------------------------- the answers

export type ReadersWhat = 'readability' | 'readers' | ReaderCheck

/**
 * The `count` tool's answer: `readability` gives each chapter's grade, a check gives where it
 * finds what, and `readers` gives the grades with one line for each check.
 */
export async function readersAnswer(
  b: Book,
  what: ReadersWhat,
  audience?: Audience,
): Promise<string> {
  const r = readersFor(b, audience)
  const scan = scanBook(b)
  const head = readersHead(b, r)
  if (!scan.chapters.some((c) => c.scenes.length))
    return [head, 'No text to read yet.', ...hiddenLine(scan)].join('\n')
  if (what === 'readability') {
    const g = readability(scan, r)
    return [head, ...g.summary, ...g.lines, ...hiddenLine(scan)].join('\n')
  }
  if (what === 'readers') {
    const g = readability(scan, r)
    const checks = await Promise.all(READER_CHECKS.map((c) => check(b, scan, r, c)))
    return [
      head,
      ...g.summary,
      ...g.lines,
      ...checks.flatMap((c) => c.summary),
      'For where a check finds something, count it on its own (rare, acronyms, language, easyread).',
      ...hiddenLine(scan),
    ].join('\n')
  }
  const c = await check(b, scan, r, what)
  return [head, ...c.summary, ...c.lines, ...hiddenLine(scan)].join('\n')
}
