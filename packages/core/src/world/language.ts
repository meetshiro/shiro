import { ACCENTS } from '../marks'
import type { Entry } from './world'

/**
 * Invented languages (a World entry of kind `language`): a lexicon, sample texts and grammar notes,
 * all in the entry's file. The lexicon and samples are front matter, like a calendar's rules; the
 * grammar is the entry's notes. A passage of the book written in the language is marked
 * `<span lang="x-salt">…</span>`, `x-salt` being the language's code (BCP 47 private use), and is
 * checked against its lexicon. Words marked `loan` are also used in the book's own prose, so the
 * spellchecker accepts them everywhere.
 */

export interface LexWord {
  /** As the book spells it. */
  word: string
  /** Part of speech: noun, verb… or the writer's own. */
  pos?: string
  meaning?: string
  /** Pronunciation, free text: IPA, a respelling, or both. */
  say?: string
  note?: string
  /** Also used in the book's own prose: accepted by the spellchecker everywhere. */
  loan?: boolean
  /** What a loanword becomes in each language the book is translated into (translations.ts). */
  translations?: Record<string, string>
}

export interface LangSample {
  text: string
  translation?: string
  /** The writer's own gloss, one item per word separated by spaces, in place of the lexicon's. */
  gloss?: string
}

/** The keys of a language entry's front matter that the language page edits itself. */
export const LANGUAGE_KEYS = ['code', 'lexicon', 'samples'] as const

/** Parts of speech offered in the lexicon; the writer can type others. */
export const PARTS_OF_SPEECH = [
  'noun',
  'verb',
  'adjective',
  'adverb',
  'pronoun',
  'preposition',
  'conjunction',
  'particle',
  'interjection',
  'number',
  'name',
  'phrase',
] as const

const str = (v: unknown) =>
  typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : ''

/** The lexicon of a language entry, in the order of its file, words without a spelling left out. */
export function readLexicon(data: Record<string, unknown>): LexWord[] {
  if (!Array.isArray(data.lexicon)) return []
  const out: LexWord[] = []
  for (const raw of data.lexicon as unknown[]) {
    if (!raw || typeof raw !== 'object') continue
    const r = raw as Record<string, unknown>
    const word = str(r.word)
    if (!word) continue
    out.push(
      cleanWord({
        word,
        pos: str(r.pos),
        meaning: str(r.meaning),
        say: str(r.say),
        note: str(r.note),
        loan: r.loan === true,
        ...(r.translations && typeof r.translations === 'object'
          ? { translations: r.translations as Record<string, string> }
          : {}),
      }),
    )
  }
  return out
}

/** A word as the file stores it: empty parts left out. */
export function cleanWord(w: LexWord): LexWord {
  const out: LexWord = { word: w.word.trim() }
  for (const k of ['pos', 'meaning', 'say', 'note'] as const) {
    const v = w[k]?.trim()
    if (v) out[k] = v
  }
  if (w.loan) out.loan = true
  const tr = Object.entries(w.translations ?? {}).filter(
    ([, v]) => typeof v === 'string' && v.trim(),
  )
  if (tr.length) out.translations = Object.fromEntries(tr.map(([k, v]) => [k, v.trim()]))
  return out
}

/** The sample texts of a language entry. */
export function readSamples(data: Record<string, unknown>): LangSample[] {
  if (!Array.isArray(data.samples)) return []
  const out: LangSample[] = []
  for (const raw of data.samples as unknown[]) {
    const r = (typeof raw === 'string' ? { text: raw } : raw) as Record<string, unknown> | null
    if (!r || typeof r !== 'object') continue
    const text = str(r.text)
    if (!text) continue
    const s: LangSample = { text }
    if (str(r.translation)) s.translation = str(r.translation)
    if (str(r.gloss)) s.gloss = str(r.gloss)
    out.push(s)
  }
  return out
}

/** Words sorted as a dictionary would, ignoring case and accents. */
export function sortLexicon(words: LexWord[]): LexWord[] {
  return [...words].sort((a, b) => a.word.localeCompare(b.word, undefined, { sensitivity: 'base' }))
}

/** How a word is compared: lower case, composed, curly apostrophes made straight. */
export const wordKey = (w: string) => w.normalize('NFC').toLowerCase().replace(/’/g, "'")

// ---------------------------------------------------------------- codes

const CODE = /^x-[a-z]{1,8}$/

/** A language's code from its name: `x-` and up to 8 letters, accents dropped. */
export function codeFromName(name: string): string {
  const letters = name
    .normalize('NFD')
    .replace(ACCENTS, '')
    .toLowerCase()
    .replace(/[^a-z]/g, '')
  const words = name
    .normalize('NFD')
    .replace(ACCENTS, '')
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter(Boolean)
  // "Old Saltish" → "salt": the last word reads best; one short word is kept whole.
  const base = (words[words.length - 1] ?? letters).slice(0, 4) || 'lang'
  return `x-${base}`
}

/** A code no other language uses, from the name. */
export function freeLanguageCode(name: string, taken: Iterable<string>): string {
  const used = new Set(taken)
  const base = codeFromName(name)
  if (!used.has(base)) return base
  for (let i = 0; i < 26; i++) {
    const c = `${base}${String.fromCharCode(97 + i)}`
    if (!used.has(c)) return c
  }
  return base
}

/** The entry's code when it has a valid one. */
export function languageCode(e: Pick<Entry, 'data' | 'name'>): string {
  const c = str(e.data.code).toLowerCase()
  return CODE.test(c) ? c : codeFromName(e.name)
}

export const isLanguageCode = (c: string) => CODE.test(c)

// ---------------------------------------------------------------- what the spellchecker reads

export interface LanguageWords {
  id: string
  name: string
  code: string
  /** Every word of the lexicon by its key, with its entry; the words of a phrase too. */
  words: Map<string, LexWord>
}

/** The lexicon of a language, keyed for lookups. */
export function languageWords(e: Entry): LanguageWords {
  const words = new Map<string, LexWord>()
  for (const w of readLexicon(e.data)) {
    words.set(wordKey(w.word), w)
    // A phrase or a compound with spaces: each of its words is a word of the language.
    for (const part of w.word.split(/\s+/))
      if (part && !words.has(wordKey(part))) words.set(wordKey(part), w)
  }
  return { id: e.id, name: e.name, code: languageCode(e), words }
}

/** Loanwords of a language: the words used in the book's prose too. */
export function loanWords(e: Entry): string[] {
  return readLexicon(e.data)
    .filter((w) => w.loan)
    .flatMap((w) => w.word.split(/\s+/))
    .filter(Boolean)
}

/** The lexicon words closest to a misspelled one, for the spelling menu. */
export function closestWords(lang: LanguageWords, word: string, max = 5): string[] {
  const k = wordKey(word)
  const seen = new Set<string>()
  return [...lang.words.values()]
    .filter((w) => !w.word.includes(' ') && !seen.has(w.word) && seen.add(w.word))
    .map((w) => ({ w: w.word, d: distance(k, wordKey(w.word)) }))
    .filter((x) => x.d <= Math.max(1, Math.min(3, Math.floor(k.length / 3))))
    .sort((a, b) => a.d - b.d || a.w.localeCompare(b.w))
    .slice(0, max)
    .map((x) => x.w)
}

/** Edits from one word to the other, a swap of two letters counting as one ("iksa", "iska"). */
function distance(a: string, b: string): number {
  if (a === b) return 0
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  )
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1)
    }
  return d[a.length]![b.length]!
}

// ---------------------------------------------------------------- gloss

export interface GlossItem {
  /** The word as written in the sample, punctuation included. */
  text: string
  /** What it means, from the writer's gloss or the lexicon; null when the lexicon lacks it. */
  gloss: string | null
  /** The bare word, for Add to lexicon. */
  word: string
}

const EDGE = /^[^\p{L}\p{M}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu

/** A meaning as a gloss: its first sense, words joined by dots ("deep water" → "deep.water"). */
export function glossOfMeaning(meaning: string | undefined): string {
  const first = (meaning ?? '').split(/[;,(]/)[0]!.trim()
  return first.replace(/^to\s+/i, '').replace(/\s+/g, '.')
}

/**
 * The word-by-word gloss of a sample: the writer's own when the sample has one, else each word's
 * first meaning from the lexicon. A word the lexicon lacks has no gloss.
 */
export function glossSample(sample: LangSample, lang: LanguageWords): GlossItem[] {
  const own = sample.gloss ? sample.gloss.split(/\s+/) : []
  return sample.text
    .split(/\s+/)
    .filter(Boolean)
    .map((text, i) => {
      const word = text.replace(EDGE, '')
      const w = word ? lang.words.get(wordKey(word)) : undefined
      const g = own[i] && own[i] !== '_' ? own[i]! : w ? glossOfMeaning(w.meaning) || w.word : null
      return { text, gloss: word ? g : '', word }
    })
}

// ---------------------------------------------------------------- CSV

/**
 * Splits CSV or TSV text into rows, with quoted fields. The separator is guessed from the first
 * line.
 */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const first = src.split('\n', 1)[0] ?? ''
  const sep = ['\t', ';', ','].reduce((a, b) =>
    first.split(b).length > first.split(a).length ? b : a,
  )
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"'
        i++
      } else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"' && cell === '') quoted = true
    else if (c === sep) {
      row.push(cell)
      cell = ''
    } else if (c === '\n') {
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += c
  }
  if (cell !== '' || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows.filter((r) => r.some((c) => c.trim()))
}

export type LexColumn = Exclude<keyof LexWord, 'translations'> | 'skip'

const HEADERS: Record<Exclude<LexColumn, 'skip'>, RegExp> = {
  word: /^(word|words|term|headword|lemma|mot|terme|entrée|entree)$/i,
  pos: /^(pos|part|part of speech|class|word class|type|nature|catégorie|categorie|classe)$/i,
  meaning:
    /^(meaning|meanings|definition|gloss|translation|english|sens|définition|definition|traduction|français|francais)$/i,
  say: /^(say|pronunciation|ipa|pronounce|prononciation|api)$/i,
  note: /^(note|notes|etymology|usage|étymologie|etymologie|remarque)$/i,
  loan: /^(loan|in prose|loanword|emprunt|dans le texte)$/i,
}

/** What each column holds, guessed from a header row; without one, word, meaning, part, say, note. */
export function guessColumns(rows: string[][]): { columns: LexColumn[]; header: boolean } {
  const head = rows[0] ?? []
  const named = head.map(
    (h) =>
      (Object.entries(HEADERS).find(([, re]) => re.test(h.trim()))?.[0] as LexColumn | undefined) ??
      null,
  )
  if (named.includes('word')) return { columns: named.map((c) => c ?? 'skip'), header: true }
  const order: LexColumn[] = ['word', 'meaning', 'pos', 'say', 'note']
  return { columns: head.map((_, i) => order[i] ?? 'skip'), header: false }
}

const yes = (s: string) => /^(1|true|yes|y|x|oui|o|✓)$/i.test(s.trim())

/** Words from CSV rows, with the columns the writer chose. */
export function wordsFromRows(rows: string[][], columns: LexColumn[], header: boolean): LexWord[] {
  const out: LexWord[] = []
  for (const r of header ? rows.slice(1) : rows) {
    const w: LexWord = { word: '' }
    columns.forEach((c, i) => {
      const v = (r[i] ?? '').trim()
      if (c === 'skip' || !v) return
      if (c === 'loan') w.loan = yes(v)
      else w[c] = v
    })
    if (w.word) out.push(cleanWord(w))
  }
  return out
}

/** Adds words to a lexicon: a word already there (same spelling) is replaced, the rest appended. */
export function mergeWords(into: LexWord[], words: LexWord[]): LexWord[] {
  const next = [...into]
  for (const w of words) {
    const i = next.findIndex((x) => wordKey(x.word) === wordKey(w.word))
    if (i >= 0) next[i] = { ...next[i], ...cleanWord(w) }
    else next.push(cleanWord(w))
  }
  return next
}

const cell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)

/** The lexicon as CSV, with a header row, for a spreadsheet. */
export function lexiconCsv(words: LexWord[]): string {
  const rows = [['word', 'part of speech', 'meaning', 'pronunciation', 'note', 'in prose']]
  for (const w of words)
    rows.push([
      w.word,
      w.pos ?? '',
      w.meaning ?? '',
      w.say ?? '',
      w.note ?? '',
      w.loan ? 'yes' : '',
    ])
  return `${rows.map((r) => r.map(cell).join(',')).join('\n')}\n`
}

/** One line per word, for Shiro: `kael (noun): light; the lamp [/kaɪl/] — in prose`. */
export function lexiconText(words: LexWord[], max = 400): string {
  const lines = words
    .slice(0, max)
    .map((w) =>
      [
        w.word,
        w.pos ? ` (${w.pos})` : '',
        w.meaning ? `: ${w.meaning}` : '',
        w.say ? ` [${w.say}]` : '',
        w.note ? `; ${w.note}` : '',
        w.loan ? '; also used in the prose' : '',
      ].join(''),
    )
  if (words.length > max) lines.push(`… and ${words.length - max} more words.`)
  return lines.join('\n')
}
