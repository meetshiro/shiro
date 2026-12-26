/**
 * Quote matching for edits (AI System section 5). Quotes match on normalised text, where
 * straight and curly quotes, no-break spaces and dashes count as equal, but the replacement keeps
 * the writer's typography around it.
 */

const EQUIV: Record<string, string> = {
  '‘': "'",
  '’': "'",
  '‚': "'",
  '“': '"',
  '”': '"',
  '„': '"',
  '«': '"',
  '»': '"',
  ' ': ' ',
  ' ': ' ',
  ' ': ' ',
  '–': '-',
  '—': '-',
  '…': '...',
}

/** Normalised text plus, for each normalised character, its offset in the original. */
export function normalise(s: string): { text: string; map: number[] } {
  let text = ''
  const map: number[] = []
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!
    const r = EQUIV[c] ?? c
    for (let k = 0; k < r.length; k++) {
      text += r[k]
      map.push(i)
    }
  }
  map.push(s.length)
  return { text, map }
}

export interface Match {
  from: number
  to: number
}

/**
 * A quote as the model copied it, without the paragraph markers of read's output (`¶12 `), at its
 * start or at the start of a paragraph inside it: they are never in the text.
 */
export function withoutMarkers(quote: string): string {
  return quote.replace(/(^|\n)[ \t]*¶\d+[ \t]+/g, '$1')
}

/** `text` squashed: whitespace runs as one space, with the map back to the original offsets. */
function squash(n: { text: string; map: number[] }, end: number) {
  const out: { text: string; map: number[] } = { text: '', map: [] }
  for (let i = 0; i < n.text.length; i++) {
    const c = n.text[i]!
    if (/\s/.test(c)) {
      if (out.text.endsWith(' ')) continue
      out.text += ' '
    } else out.text += c
    out.map.push(n.map[i]!)
  }
  out.map.push(end)
  return out
}

/**
 * The signs of Markdown a reader does not see: emphasis (`*`, `_`), a wiki link's brackets and
 * the target of a link with its own label (`[[Petrel|the boat]]` reads "the boat"). A quote copied
 * from the page, or written from memory, leaves them out.
 */
const MARKS = /\[\[(?:[^\]|\n]*\|)?|\]\]|\*+|_+/g

/** The text without its marks, with the map back to the original, and where each mark was. */
function unmarked(s: string): { text: string; map: number[]; marks: boolean[] } {
  const marks = Array<boolean>(s.length).fill(false)
  for (const m of s.matchAll(MARKS))
    for (let k = m.index; k < m.index + m[0].length; k++) marks[k] = true
  let text = ''
  const map: number[] = []
  for (let i = 0; i < s.length; i++)
    if (!marks[i]) {
      text += s[i]
      map.push(i)
    }
  map.push(s.length)
  return { text, map, marks }
}

/** Whether the marks in `text[from, to)` open and close in pairs, so a change there keeps them. */
function balanced(text: string, marks: boolean[], from: number, to: number): boolean {
  let stars = 0
  let unders = 0
  let links = 0
  for (let i = from; i < to; i++) {
    if (!marks[i]) continue
    const c = text[i]
    if (c === '*') stars++
    else if (c === '_') unders++
    else if (c === '[' && text[i + 1] === '[' && (i === from || text[i - 1] !== '[')) links++
    else if (c === ']' && text[i + 1] === ']' && (i === from || text[i - 1] !== ']')) links--
  }
  return stars % 2 === 0 && unders % 2 === 0 && links === 0
}

function search(squashed: { text: string; map: number[] }, q: string, end: number): Match[] {
  const out: Match[] = []
  for (let at = squashed.text.indexOf(q); at >= 0; at = squashed.text.indexOf(q, at + 1)) {
    const stop = at + q.length
    out.push({
      from: squashed.map[at]!,
      to: stop < squashed.map.length - 1 ? squashed.map[stop]! : end,
    })
  }
  return out
}

/**
 * Every place `quote` occurs in `text`, as offsets into the original text. A quote matches as
 * written first; when it is nowhere, it matches without the signs of Markdown a reader does not
 * see (italics, a link's brackets), and the match takes in the marks at its edges where that keeps
 * them in pairs: "Petrel was" in "the *Petrel* was" is "*Petrel* was".
 */
export function findAll(text: string, quote: string): Match[] {
  const clean = withoutMarkers(quote)
  const q = normalise(clean).text.replace(/\s+/g, ' ').trim()
  if (!q) return []
  const exact = search(squash(normalise(text), text.length), q, text.length)
  if (exact.length) return exact
  const bare = normalise(unmarked(clean).text).text.replace(/\s+/g, ' ').trim()
  if (!bare) return []
  const u = unmarked(text)
  const n = normalise(u.text)
  // Offsets in the text without marks, then in the original.
  const loose = search(squash(n, u.text.length), bare, u.text.length)
  return loose.map(({ from, to }) => {
    let a = u.map[from]!
    // The end is after the last character matched, not at the next one, marks between them.
    let b = to > 0 ? u.map[to - 1]! + 1 : u.map[to]!
    const left = (x: number) => {
      while (x > 0 && u.marks[x - 1]) x--
      return x
    }
    const right = (x: number) => {
      while (x < text.length && u.marks[x]) x++
      return x
    }
    for (const [x, y] of [
      [a, b],
      [left(a), b],
      [a, right(b)],
      [left(a), right(b)],
    ] as const)
      if (balanced(text, u.marks, x, y)) {
        a = x
        b = y
        break
      }
    return { from: a, to: b }
  })
}

export type FindResult = { ok: true; match: Match } | { ok: false; error: string; near: string[] }

/** The one match of `quote`, or the given occurrence (1-based), or an error with the nearest text. */
export function findOne(text: string, quote: string, occurrence?: number): FindResult {
  const all = findAll(text, quote)
  if (occurrence !== undefined) {
    const m = all[occurrence - 1]
    if (m) return { ok: true, match: m }
    return {
      ok: false,
      error: `Occurrence ${occurrence} not found; the quote appears ${all.length} times.`,
      near: [],
    }
  }
  if (all.length === 1) return { ok: true, match: all[0]! }
  if (all.length > 1)
    return {
      ok: false,
      error: `The quote appears ${all.length} times. Quote more words, or give the occurrence.`,
      near: [],
    }
  return { ok: false, error: 'The quote was not found in the text.', near: nearest(text, quote) }
}

/** Up to three passages that share the most words with the quote, to help the model retry. */
export function nearest(text: string, quote: string, max = 3): string[] {
  const words = new Set(
    normalise(withoutMarkers(quote))
      .text.toLowerCase()
      .match(/[\p{L}\p{M}\p{N}']+/gu) ?? [],
  )
  if (!words.size) return []
  const sentences = text.split(/(?<=[.!?…])\s+|\n+/).filter((s) => s.trim())
  return sentences
    .map((s) => {
      const ws =
        normalise(s)
          .text.toLowerCase()
          .match(/[\p{L}\p{M}\p{N}']+/gu) ?? []
      return { s: s.trim(), score: ws.filter((w) => words.has(w)).length / Math.max(words.size, 1) }
    })
    .filter((x) => x.score > 0.3)
    .sort((a, b) => b.score - a.score)
    .slice(0, max)
    .map((x) => x.s)
}

// Private-use marks that stand for held markup while the prose around it is fixed. U+E000 is an
// opening tag (a quote after it opens), U+E001 a closing one, U+E002 a story screen's key.
const HELD = /[\uE000-\uE002]/
const TAG = /<\/?[A-Za-z][^<>\n]*>/g
const SCREEN_KEY = /^>[ \t]?[a-z][a-z0-9]*[ \t]*:/

/**
 * Applies `fix` to the prose of `text` and leaves its markup as written: HTML tags (their
 * attributes hold straight quotes) and the `key:` that starts a line of a story screen (a space
 * before the colon would make the line plain text).
 */
export function fixProse(text: string, fix: (prose: string) => string): string {
  if (HELD.test(text)) return fix(text)
  const held: string[] = []
  const hold = (s: string, mark: string) => {
    held.push(s)
    return mark
  }
  let inScreen = false
  const shielded = text
    .split('\n')
    .map((line) => {
      inScreen = /^>[ \t]?\[!/.test(line) || (inScreen && line.startsWith('>'))
      const keyed = inScreen ? line.replace(SCREEN_KEY, (k) => hold(k, '\uE002')) : line
      return keyed.replace(TAG, (t) =>
        hold(t, t.startsWith('</') || t.endsWith('/>') ? '\uE001' : '\uE000'),
      )
    })
    .join('\n')
  let i = 0
  return fix(shielded).replace(new RegExp(HELD, 'g'), () => held[i++] ?? '')
}

/**
 * The model writes straight quotes; the book may use curly ones, French guillemets, German
 * „quotes“ or Spanish «comillas». The replacement takes the typography of the text it replaces.
 */
export function matchTypography(
  replacement: string,
  original: string,
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
): string {
  return fixProse(keepMarks(replacement, original), (prose) => matchQuotes(prose, original, lang))
}

const EMPHASIS = /(\*{1,3}|_{1,3})(?=\S)([^*_\n]+?)(?<=\S)\1/g
const LINK = /\[\[([^\]|\n]+)(?:\|([^\]\n]+))?\]\]/g
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * The italics and links of the passage a change replaces, kept on the same words: a model that
 * quotes "Petrel was" for "the *Petrel* was" writes "Petrel is", and the boat keeps its italics.
 * Only for a replacement with no marks of its own, and words it keeps once.
 */
export function keepMarks(replacement: string, original: string): string {
  if (/[*_]|\[\[/.test(replacement)) return replacement
  let out = replacement
  const spans = [
    ...[...original.matchAll(EMPHASIS)].map((m) => ({
      inner: m[2]!,
      whole: `${m[1]}${m[2]}${m[1]}`,
    })),
    ...[...original.matchAll(LINK)].map((m) => ({ inner: m[2] ?? m[1]!, whole: m[0] })),
  ]
  for (const { inner, whole } of spans) {
    const re = new RegExp(
      `(?<![\\p{L}\\p{M}\\p{N}*_\\[|])${esc(inner)}(?![\\p{L}\\p{M}\\p{N}*_\\]|])`,
      'gu',
    )
    const hits = [...out.matchAll(re)]
    if (hits.length !== 1) continue
    const at = hits[0]!.index
    out = out.slice(0, at) + whole + out.slice(at + inner.length)
  }
  return out
}

/** Straight double quotes as a pair of marks, opening where a quotation can open. */
function pairQuotes(s: string, open: string, close: string): string {
  return s.replace(/(^|[\s([{—–\uE000¿¡-])"/g, `$1${open}`).replace(/"/g, close)
}

/**
 * Straight double quotes in pairs become 「」, or 『』 inside an open 「」. Left alone when they
 * do not pair up: an odd one out cannot be told open from closed.
 */
export function quotesJa(text: string): string {
  if (!text.includes('"') || (text.match(/"/g) ?? []).length % 2) return text
  const open: string[] = []
  let out = ''
  for (const c of text) {
    if (c === '"') {
      if (open[open.length - 1] === '"') {
        open.pop()
        out += open.length ? '』' : '」'
      } else {
        out += open.length ? '『' : '「'
        open.push('"')
      }
    } else {
      if (c === '「' || c === '『') open.push(c)
      else if ((c === '」' || c === '』') && open.length && open[open.length - 1] !== '"')
        open.pop()
      out += c
    }
  }
  return out
}

function matchQuotes(
  replacement: string,
  original: string,
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
): string {
  const curly = /[‘’“”]/.test(original) || (lang === 'en' && !/["']/.test(original))
  let out = replacement
  const straight = /["']/.test(original)
  if (lang === 'de' && (/[„»«]/.test(original) || !straight)) {
    // „so“, or »so« as many German books set it; ‚so‘ inside, and ’ for an apostrophe.
    const chevrons = /[»«]/.test(original) && !/„/.test(original)
    out = pairQuotes(out, chevrons ? '»' : '„', chevrons ? '«' : '“')
      .replace(/(\p{L})'(\p{L})/gu, '$1’$2')
      .replace(/(^|[\s([{—–\uE000-])'/g, chevrons ? '$1›' : '$1‚')
      .replace(/'/g, chevrons ? '‹' : '‘')
  } else if (lang === 'es' && (/[«»]/.test(original) || (!straight && !curly))) {
    // Comillas «so», with “so” inside them.
    out = pairQuotes(out, '«', '»')
      .replace(/(\p{L})'(\p{L})/gu, '$1’$2')
      .replace(/(^|[\s([{—–\uE000«-])'/g, '$1“')
      .replace(/'/g, '”')
  } else if (lang === 'ja' && (/[「」『』]/.test(original) || (!straight && !curly))) {
    out = quotesJa(out).replace(/(\p{L})'(\p{L})/gu, '$1’$2')
  } else if (lang === 'fr' && /[«»]/.test(original)) {
    let open = true
    out = out.replace(/"/g, () => {
      const q = open ? '« ' : ' »'
      open = !open
      return q
    })
    out = out.replace(/« +/g, '« ').replace(/ +»/g, ' »')
  } else if (curly) {
    out = out
      .replace(/(^|[\s([{—–\uE000-])"/g, '$1“')
      .replace(/"/g, '”')
      .replace(/(^|[\s([{—–\uE000-])'/g, '$1‘')
      .replace(/'/g, '’')
  }
  if (/ – /.test(original)) out = out.replace(/ -- /g, ' – ')
  if (/—/.test(original)) out = out.replace(/ -- /g, '—').replace(/--/g, '—')
  if (/…/.test(original)) out = out.replace(/\.\.\./g, '…')
  return out
}

/** Paragraphs with markers (`¶12`) so long scenes can be read in ranges. Never written back. */
export function withMarkers(body: string, from = 1, to = Infinity): string {
  return paragraphs(body)
    .map((p, i) => ({ p, n: i + 1 }))
    .filter(({ n }) => n >= from && n <= to)
    .map(({ p, n }) => `¶${n} ${p}`)
    .join('\n\n')
}

export function paragraphs(body: string): string[] {
  return body
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
}

/** About 4 characters a token, for budgets. */
export function tokens(s: string): number {
  return Math.ceil(s.length / 4)
}

export function countWords(s: string): number {
  return (s.match(/[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N}'’-]*/gu) ?? []).length
}

/**
 * Strips a code fence or a leading label a small model sometimes adds around prose. A label is a
 * line of its own, with a blank line after it: "Voici le moment : il pleuvait." is prose. Quotes
 * around the whole text go only when it runs over more than one line: one line in quotes is a
 * line of dialogue.
 */
export function cleanProse(s: string): string {
  let t = s.trim()
  const fence = /^```[a-z]*\n([\s\S]*?)\n```$/i.exec(t)
  if (fence) t = fence[1]!.trim()
  t = t.replace(
    /^(?:here(?:'s| is| are)|voici|hier (?:ist|sind)|aquí (?:está|están|tienes))[^:\n]*:[ \t\u00a0]*\n[ \t]*\n\s*/i,
    '',
  )
  if (/^".*"$/s.test(t) && t.includes('\n') && !t.slice(1, -1).includes('"')) t = t.slice(1, -1)
  return t.trim()
}

/** Where a sentence ends: its mark, then a closing quote or bracket, then a space or the end. */
const SENTENCE_END = /[.!?…]+[\u00a0\u202f ]?["”’»“)\]]*(?=\s|$)/g

/**
 * The text up to its last full sentence, for prose cut off at its token limit: a reply that
 * stopped mid-sentence lands without its broken end. Unchanged when no sentence ends in it.
 */
export function toLastSentence(s: string): string {
  let end = -1
  for (const m of s.matchAll(SENTENCE_END)) end = m.index + m[0].length
  return end > 0 ? s.slice(0, end).trimEnd() : s
}

/**
 * The text cut after its last full sentence within `max` words, for prose that ran far past the
 * length it was asked for. Unchanged when it holds no more than `max` words, or when no sentence
 * ends within them.
 */
export function toWords(s: string, max: number): string {
  if (countWords(s) <= max) return s
  let end = -1
  for (const m of s.matchAll(SENTENCE_END)) {
    const at = m.index + m[0].length
    if (countWords(s.slice(0, at)) > max) break
    end = at
  }
  return end > 0 ? s.slice(0, end).trimEnd() : s
}

/**
 * A text op's quote and replacement for changing `text[from, to)` into `replacement`: the passage
 * widened by its neighbours until it occurs once, so applying finds it again, and never starting
 * or ending in a space, which quotes do not match. Taking a passage out takes one space with it.
 */
export function changeAt(
  text: string,
  from: number,
  to: number,
  replacement: string,
): { old: string; new: string } {
  let left = from
  let right = to
  // At least a word of context each side where there is one, so the separating space is inside.
  const grow = (n: number) => {
    left = Math.max(0, left - n)
    right = Math.min(text.length, right + n)
    while (left > 0 && /\S/.test(text[left - 1]!) && left > from - 40) left--
    while (right < text.length && /\S/.test(text[right]!) && right < to + 40) right++
  }
  grow(1)
  while (findAll(text, text.slice(left, right)).length > 1 && (left > 0 || right < text.length))
    grow(16)
  while (left < from && /\s/.test(text[left]!)) left++
  while (right > to && /\s/.test(text[right - 1]!)) right--
  let before = text.slice(left, from)
  const after = text.slice(to, right)
  if (!replacement) {
    // "anymore, and the rest." less "and the rest" is "anymore.", not "anymore,."
    if (/^[.,;:!?)\]”’»]/.test(after)) before = before.replace(/[ \t]*[,;:]?[ \t]*$/, '')
    else if (/ $/.test(before) && (!after || /^\s/.test(after))) before = before.slice(0, -1)
  }
  return { old: text.slice(left, right), new: before + replacement + after }
}
