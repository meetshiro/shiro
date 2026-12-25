import { ACCENTS } from './marks'
/**
 * Whose words a proposal is made of (docs/start-with-ai, "The writer's words and Shiro's"), worked
 * out here rather than asked of the model: a run of two words or more that the writer's material
 * holds is theirs, the rest is Shiro's. Words are compared without case or accents, and an elided
 * article ("l’île", "d'une") counts as its word, so it works in French too.
 */
export interface SourceRun {
  text: string
  from: 'writer' | 'shiro'
}

/** A word as compared: lowercase, no accents, no elided article before an apostrophe. */
function fold(w: string): string {
  return w
    .normalize('NFD')
    .replace(ACCENTS, '')
    .toLowerCase()
    .replace(/^[a-z]{1,2}['’]/, '')
}

const WORD = /[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}\p{N}]+)*/gu

function words(text: string): { word: string; start: number; end: number }[] {
  return [...text.matchAll(WORD)].map((m) => ({
    word: fold(m[0]),
    start: m.index!,
    end: m.index! + m[0].length,
  }))
}

/**
 * The small words of the app's languages, as compared (no accents): a pair of two of them ("of
 * the", "that the", "or a") is in any long text, so it says nothing of whose words these are.
 */
const SMALL = new Set(
  (
    'the and that this with from have has had was were are not but for you your his her its ' +
    'they them their there then than what when which who will would could should into onto ' +
    'some been being also just very more most such only over about as at by in is it of on or ' +
    'so to up we he she an be do if my no me us all one any can may our out off too ' +
    'les des une est que qui pas pour par sur dans avec mais elle ils elles nous vous son ses ' +
    'leur aux ces cette sont etait plus tout comme ' +
    'der die das und ist ein eine einen nicht mit von den dem des sich auf fur auch als wie ' +
    'aber oder wird sind war hat zu im am es er sie wir ihr ' +
    'los las el del una por con para pero como mas sus esta este eso ese hay fue era al lo le ' +
    'se su es en mi tu'
  ).split(' '),
)
/** A word that counts for nothing alone: two letters or fewer, or one of the small words. */
const small = (w: string) => w.length <= 2 || SMALL.has(w)

/**
 * Every pair of words that follow each other in the material, but pairs of two small words: with
 * long notes they were found for any sentence, and Shiro's own words were shaded as the writer's.
 */
function pairsOf(material: string): Set<string> {
  const w = words(material).map((x) => x.word)
  const out = new Set<string>()
  for (let i = 0; i + 1 < w.length; i++)
    if (!small(w[i]!) || !small(w[i + 1]!)) out.add(`${w[i]} ${w[i + 1]}`)
  return out
}

/**
 * The material's pairs, built once for each material: the marks are read again at every keystroke
 * in an answer, and the material (the notes and every file's text) can run to hundreds of
 * thousands of characters. The last few materials are kept, for the answers on one sheet share
 * theirs.
 */
const pairsKept: { material: string; pairs: Set<string> }[] = []
function materialPairs(material: string): Set<string> {
  const had = pairsKept.find((k) => k.material === material)
  if (had) return had.pairs
  const pairs = pairsOf(material)
  pairsKept.unshift({ material, pairs })
  pairsKept.length = Math.min(pairsKept.length, 3)
  return pairs
}

/**
 * The text in runs of the writer's words and Shiro's. A word is the writer's when it and the word
 * after it, or the word before it and it, follow each other in the material; what lies between two
 * of the writer's words in one run (a space, a comma) is theirs too.
 */
export function sourceRuns(text: string, material: string): SourceRun[] {
  if (!text) return []
  const pairs = materialPairs(material)
  const w = words(text)
  const mine = w.map(
    (x, i) =>
      (i + 1 < w.length && pairs.has(`${x.word} ${w[i + 1]!.word}`)) ||
      (i > 0 && pairs.has(`${w[i - 1]!.word} ${x.word}`)),
  )
  const out: SourceRun[] = []
  const push = (from: SourceRun['from'], s: string) => {
    if (!s) return
    const last = out[out.length - 1]
    if (last && last.from === from) last.text += s
    else out.push({ text: s, from })
  }
  let at = 0
  w.forEach((x, i) => {
    // The gap before a word joins the run when the words on both sides are the writer's.
    const gap = text.slice(at, x.start)
    push(i > 0 && mine[i - 1] && mine[i] ? 'writer' : 'shiro', gap)
    push(mine[i] ? 'writer' : 'shiro', text.slice(x.start, x.end))
    at = x.end
  })
  push('shiro', text.slice(at))
  return out
}

/**
 * Names in the text that are new: capitalised words the material does not have and the book does
 * not know (`known`, the characters' names), not at the start of a sentence. "Shiro added a name".
 */
export function newNames(text: string, material: string, known: string[] = []): string[] {
  const have = new Set([...words(material), ...known.flatMap((k) => words(k))].map((x) => x.word))
  const out: string[] = []
  for (const m of text.matchAll(WORD)) {
    const w = m[0]
    if (!/^\p{Lu}/u.test(w)) continue
    // The first word of a sentence is capitalised anyway.
    const before = text.slice(0, m.index).trimEnd()
    if (!before || /[.!?:"“«—]$/.test(before)) continue
    if (have.has(fold(w)) || out.includes(w)) continue
    out.push(w)
  }
  return out
}
