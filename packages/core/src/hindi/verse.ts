// Mātrās, the beats Hindi verse is measured in: a short syllable is one, a long one two. The count
// follows the rules prosody books agree on, and shows each syllable's weight, since a poet may read
// one lighter than it is written (a ghazal drops a beat where the ear allows it).

export interface Syllable {
  text: string
  weight: 1 | 2
}

const C = '[\\u0915-\\u0939\\u0958-\\u095f]\\u093c?'
const SYLLABLE = new RegExp(
  `((?:${C}\\u094d[\\u200c\\u200d]?)*)(${C}|[\\u0904-\\u0914\\u0960\\u0961])([\\u093e-\\u094c\\u0962\\u0963]?)([\\u0900-\\u0903]*)((?:${C}\\u094d(?![\\u0915-\\u0939\\u0958-\\u095f\\u200c\\u200d]))?)`,
  'gu',
)
const LONG_VOWEL = /[आईऊएऐऑओऔॠऍ]/u
const LONG_SIGN = /[\u093e\u0940\u0942\u0944-\u094c]/u
/** An aspirated sound, not two: the syllable before it stays short (तुम्हारा, कन्हैया, कुल्हड़). */
const LIGHT = /^(?:म्ह|न्ह|ल्ह)/u

/** A line's syllables with their weight. Digits, Latin words and punctuation weigh nothing. */
export function verseSyllables(line: string): Syllable[] {
  const out: Syllable[] = []
  for (const w of line.normalize('NFC').matchAll(/[\u0900-\u0963\u0970-\u097f\u200c\u200d]+/gu)) {
    const word: Syllable[] = []
    for (const m of w[0].matchAll(SYLLABLE)) {
      const [text, before, letter, sign, marks, tail] = m as unknown as string[]
      const long =
        LONG_VOWEL.test(letter!) ||
        LONG_SIGN.test(sign!) ||
        // The dot and the visarga lengthen; the chandrabindu only colours the vowel.
        /[\u0902\u0903]/u.test(marks!) ||
        !!tail
      // Two consonants together close the short syllable before them, inside a word.
      const last = word[word.length - 1]
      if (before && last?.weight === 1 && !LIGHT.test(text!)) last.weight = 2
      word.push({ text: text!, weight: long ? 2 : 1 })
    }
    out.push(...word)
  }
  return out
}

export const matras = (line: string): number =>
  verseSyllables(line).reduce((n, s) => n + s.weight, 0)

export type Metre = 'doha' | 'sortha' | 'chaupai' | 'rola' | 'barvai' | 'harigitika' | 'kundaliya'

export interface VerseLine {
  text: string
  syllables: Syllable[]
  matras: number
  /** The beats on each side of the line's pauses: 13 and 11 in a doha. */
  parts: number[]
  /** The beats up to the end of each word. */
  ends: number[]
}

const PATTERNS: [Metre, number[]][] = [
  ['doha', [13, 11]],
  ['sortha', [11, 13]],
  ['barvai', [12, 7]],
  ['harigitika', [16, 12]],
]

/**
 * A line measured. `flipped`: the syllables, by their place in the line, that the poet reads the
 * other way from how they are written.
 */
export function verseLine(text: string, flipped: ReadonlySet<number> = new Set()): VerseLine {
  const syllables: Syllable[] = []
  const ends: number[] = []
  const parts: number[] = []
  let total = 0
  let part = 0
  for (const m of text.matchAll(/[,;।॥|–—]+|[^\s,;।॥|–—]+/gu)) {
    if (/^[,;।॥|–—]/u.test(m[0])) {
      if (part) parts.push(part)
      part = 0
      continue
    }
    for (const s of verseSyllables(m[0])) {
      const weight = flipped.has(syllables.length) ? (s.weight === 1 ? 2 : 1) : s.weight
      syllables.push({ text: s.text, weight })
      total += weight
      part += weight
    }
    ends.push(total)
  }
  if (part) parts.push(part)
  return { text, syllables, matras: total, parts, ends }
}

/** Whether a line can pause at this many beats, as a metre asks: a word ends there. */
const pauses = (line: VerseLine, at: number): boolean => line.ends.includes(at)

/** The metre lines keep, when every one of them keeps it. */
export function metreOf(lines: readonly (string | VerseLine)[]): Metre | null {
  const v = lines.map((l) => (typeof l === 'string' ? verseLine(l) : l)).filter((l) => l.matras)
  if (!v.length) return null
  const all = (total: number, at?: number) =>
    v.every((l) => l.matras === total && (at === undefined || pauses(l, at)))
  if (v.length === 6 && v.every((l) => l.matras === 24)) {
    if (v.slice(0, 2).every((l) => pauses(l, 13)) && v.slice(2).every((l) => pauses(l, 11)))
      return 'kundaliya'
  }
  for (const [name, [a, b]] of PATTERNS)
    if (v.length >= 2 && all(a! + b!, a))
      // A rola is a sortha's line without its rhyme at the pause: four lines are a rola.
      return name === 'sortha' && v.length >= 4 ? 'rola' : name
  if (v.length >= 2 && (all(16) || all(32, 16))) return 'chaupai'
  return null
}
