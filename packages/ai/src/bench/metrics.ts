import { AI_TELLS } from '../agent/guards'
import type { BenchLang } from './genres'

/**
 * What the benchmark measures without a judge: a text's style profile and how close two profiles
 * are, AI tells, repetition, and how much of a continuation the model copied from the real one.
 */

const WORD = /[\p{L}\p{M}\p{N}]+(?:['’-][\p{L}\p{M}\p{N}]+)*/gu

/** Lowercase words; French elisions ("l’homme") count as two words, as a reader counts them. */
export function wordsOf(text: string): string[] {
  return (text.toLowerCase().match(WORD) ?? []).flatMap((w) =>
    /^(?:l|d|j|qu|n|s|c|m|t|jusqu|lorsqu|puisqu)['’]/.test(w) ? w.split(/['’]/) : [w],
  )
}

/** Where sentences end: the stop, then any closing quote or bracket (French spaces before ») */
const SENTENCE_END = /[.!?…]+(?:[ \u00a0\u202f]?[»”"’)\]])*(?=\s|$)/g

export function sentencesOf(text: string): string[] {
  const out: string[] = []
  let from = 0
  for (const m of text.matchAll(SENTENCE_END)) {
    const s = text.slice(from, m.index + m[0].length).trim()
    if (wordsOf(s).length) out.push(s)
    from = m.index + m[0].length
  }
  const rest = text.slice(from).trim()
  if (wordsOf(rest).length) out.push(rest)
  return out
}

const paragraphsOf = (text: string) =>
  text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => wordsOf(p).length)

/** The text up to the last sentence that ends within `words` words (at least one sentence). */
export function cutToWords(text: string, words: number): string {
  let end = 0
  for (const m of text.matchAll(SENTENCE_END)) {
    const at = m.index + m[0].length
    if (wordsOf(text.slice(0, at)).length > words) break
    end = at
  }
  if (!end) {
    const first = new RegExp(SENTENCE_END.source).exec(text)
    end = first ? first.index + first[0].length : text.length
  }
  return text.slice(0, end).trim()
}

/** The share of words spoken: inside quotes, or in French paragraphs opened by a dash. */
function dialogueShare(text: string): number {
  const total = wordsOf(text).length
  if (!total) return 0
  let spoken = 0
  for (const p of paragraphsOf(text)) {
    if (/^[—–-]\s/.test(p)) {
      spoken += wordsOf(p).length
      continue
    }
    for (const q of p.match(/“[^”]*”|«[^»]*»|"[^"]*"/g) ?? []) spoken += wordsOf(q).length
  }
  return Math.min(1, spoken / total)
}

/** The moving-average type-token ratio: vocabulary range that does not shrink with length. */
function mattr(words: string[], window = 50): number {
  if (words.length <= window) return words.length ? new Set(words).size / words.length : 0
  const counts = new Map<string, number>()
  for (const w of words.slice(0, window)) counts.set(w, (counts.get(w) ?? 0) + 1)
  let sum = counts.size
  for (let i = window; i < words.length; i++) {
    const out = words[i - window]!
    const n = counts.get(out)! - 1
    if (n) counts.set(out, n)
    else counts.delete(out)
    counts.set(words[i]!, (counts.get(words[i]!) ?? 0) + 1)
    sum += counts.size
  }
  return sum / (words.length - window + 1) / window
}

/** The words that carry a writer's habits more than their subject (Burrows' function words). */
const FUNCTION_WORDS: Record<BenchLang, string[]> = {
  en: 'the and of to a in that it was he she i you his her with as for had but not on at be by is they we him my me so all from this there were which what no would been an or said then if could when one out up into'.split(
    ' ',
  ),
  fr: 'le la les de des du un une et à au aux en que qui il elle je tu vous nous ils elles se ne pas ce cette son sa ses mon ma mes lui leur dans sur pour par avec mais comme plus tout y on était avait dit l d j qu n s c m si où bien encore'.split(
    ' ',
  ),
}

export interface StyleProfile {
  words: number
  sentenceMean: number
  sentenceSpread: number
  wordLength: number
  dialogue: number
  paragraphMean: number
  commas: number
  range: number
  /** Each function word's share of all words, in `FUNCTION_WORDS` order. */
  function: number[]
}

export function profileOf(text: string, lang: BenchLang): StyleProfile {
  const words = wordsOf(text)
  const n = words.length || 1
  const lengths = sentencesOf(text).map((s) => wordsOf(s).length)
  const mean = lengths.reduce((a, b) => a + b, 0) / (lengths.length || 1)
  const spread = Math.sqrt(lengths.reduce((a, b) => a + (b - mean) ** 2, 0) / (lengths.length || 1))
  const paragraphs = paragraphsOf(text).map((p) => wordsOf(p).length)
  const counts = new Map<string, number>()
  for (const w of words) counts.set(w, (counts.get(w) ?? 0) + 1)
  return {
    words: words.length,
    sentenceMean: mean,
    sentenceSpread: spread,
    wordLength: words.reduce((a, w) => a + w.length, 0) / n,
    dialogue: dialogueShare(text),
    paragraphMean: paragraphs.reduce((a, b) => a + b, 0) / (paragraphs.length || 1),
    commas: (text.match(/,/g) ?? []).length / (lengths.length || 1),
    range: mattr(words),
    function: FUNCTION_WORDS[lang].map((w) => (counts.get(w) ?? 0) / n),
  }
}

const SCALARS = [
  'sentenceMean',
  'sentenceSpread',
  'wordLength',
  'paragraphMean',
  'commas',
  'range',
] as const

/**
 * How close two styles are, 0 to 100: half the shape of sentences and paragraphs (relative
 * differences, dialogue as a share), half the use of function words (Bray-Curtis). A relative
 * measure: read it beside the author's own score against themselves.
 */
export function styleMatch(a: StyleProfile, b: StyleProfile): number {
  const rel = (x: number, y: number) => {
    const m = Math.max(Math.abs(x), Math.abs(y))
    return m ? Math.abs(x - y) / m : 0
  }
  const shape = [...SCALARS.map((k) => rel(a[k], b[k])), Math.abs(a.dialogue - b.dialogue)]
  const shapeDist = shape.reduce((s, d) => s + d, 0) / shape.length
  let diff = 0
  let sum = 0
  a.function.forEach((x, i) => {
    diff += Math.abs(x - b.function[i]!)
    sum += x + b.function[i]!
  })
  const fnDist = sum ? diff / sum : 0
  return Math.round(1000 * (1 - (shapeDist + fnDist) / 2)) / 10
}

const tellPattern = (phrase: string) =>
  new RegExp(
    `(?<![\\p{L}\\p{M}\\p{N}])${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{M}\\p{N}])`,
    'giu',
  )

/** Shiro's AI tells (guards.ts) found in the text, per thousand words; English em dashes apart. */
export function tellsOf(
  text: string,
  lang: BenchLang,
): { found: string[]; per1k: number; dashesPer1k: number } {
  const words = wordsOf(text).length || 1
  const found: string[] = []
  for (const t of AI_TELLS[lang]) found.push(...Array.from(text.matchAll(tellPattern(t)), () => t))
  // In French a dash opens a line of dialogue: only English dashes are a tell.
  const dashes = lang === 'en' ? (text.match(/—/g) ?? []).length : 0
  return {
    found,
    per1k: Math.round((found.length / words) * 10000) / 10,
    dashesPer1k: Math.round((dashes / words) * 10000) / 10,
  }
}

/** The share of word trigrams that come back: 0 never, higher when the text loops on itself. */
export function repetitionOf(text: string): number {
  const w = wordsOf(text)
  if (w.length < 3) return 0
  const counts = new Map<string, number>()
  for (let i = 0; i + 2 < w.length; i++) {
    const k = `${w[i]} ${w[i + 1]} ${w[i + 2]}`
    counts.set(k, (counts.get(k) ?? 0) + 1)
  }
  let repeated = 0
  for (const n of counts.values()) if (n > 1) repeated += n
  return Math.round((repeated / (w.length - 2)) * 1000) / 1000
}

/** The longest run of words two texts share: a long one means the model recalled the book. */
export function longestShared(a: string, b: string): number {
  const x = wordsOf(a)
  const y = wordsOf(b)
  let best = 0
  let prev = new Array<number>(y.length + 1).fill(0)
  for (let i = 1; i <= x.length; i++) {
    const row = new Array<number>(y.length + 1).fill(0)
    for (let j = 1; j <= y.length; j++)
      if (x[i - 1] === y[j - 1]) {
        row[j] = prev[j - 1]! + 1
        if (row[j]! > best) best = row[j]!
      }
    prev = row
  }
  return best
}

/** A continuation sharing this many words in a row with the real one was recalled, not written. */
export const RECALLED_RUN = 12
