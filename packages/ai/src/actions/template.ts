/**
 * Action prompts use `{{name}}` and `{{name | filter: n}}` (plugins spec section 5.2). Nothing
 * else: no logic, no loops, so a prompt reads as the text it will become.
 */

const TAG = /\{\{\s*([\w.-]+)\s*((?:\|\s*[\w]+(?:\s*:\s*(?:"[^"]*"|[^|}]+))?\s*)*)\}\}/g
const FILTER = /\|\s*(\w+)(?:\s*:\s*("[^"]*"|[^|}]+))?/g

/** `numbered`: the text with a `¶n` marker before each paragraph, as background reading sends it. */
export const FILTERS = ['words', 'paragraphs', 'list', 'upper', 'default', 'numbered'] as const
export type Filter = (typeof FILTERS)[number]

/** The variable names a template uses, in order, without repeats. */
export function templateVariables(t: string): string[] {
  const out: string[] = []
  for (const m of t.matchAll(TAG)) if (!out.includes(m[1]!)) out.push(m[1]!)
  return out
}

/** Filters a template uses that do not exist. */
export function unknownFilters(t: string): string[] {
  const out: string[] = []
  for (const m of t.matchAll(TAG))
    for (const f of (m[2] ?? '').matchAll(FILTER))
      if (!FILTERS.includes(f[1] as Filter) && !out.includes(f[1]!)) out.push(f[1]!)
  return out
}

/**
 * A word, as core's `countWords` (packages/core/src/vault/words.ts) finds them: each kanji and kana
 * is one; any other run of letters and digits with its combining marks, joined by ’ ' or -, is one.
 */
const CJK = '\\p{sc=Han}\\p{sc=Hiragana}\\p{sc=Katakana}\\u30fc'
const PART = `(?:(?![${CJK}])[\\p{L}\\p{N}])[\\p{M}]*(?:(?![${CJK}])[\\p{L}\\p{M}\\p{N}])*`
const WORD = new RegExp(`[${CJK}]|${PART}(?:[’'-]${PART})*`, 'gu')
/**
 * Punctuation that sticks to a word: neither a space nor part of a word. Japanese has no spaces to
 * stop at, so the end of a cut keeps no opening mark and its start no closing one.
 */
const STUCK = /[^\s\p{L}\p{M}\p{N}]/u
const OPENS = /[「『（【〔〈《“‘«„‚¿¡([{]/u
const CLOSES = /[」』）】〕〉》”»。、，．！？)\]}]/u

/** How a variable reads for `before`-like text: the filter keeps its end rather than its start. */
const TAIL = new Set(['before', 'previous'])

/** Fills a template. `get` returns a variable's text, or undefined when it has none. */
export function render(t: string, get: (name: string) => string | undefined): string {
  return t.replace(TAG, (_all, name: string, filters: string) => {
    let v = get(name) ?? ''
    for (const f of (filters ?? '').matchAll(FILTER)) {
      const arg = (f[2] ?? '').trim().replace(/^"|"$/g, '')
      v = applyFilter(v, f[1] as Filter, arg, TAIL.has(name))
    }
    return v
  })
}

function applyFilter(v: string, f: Filter, arg: string, tail: boolean): string {
  const n = Math.max(0, parseInt(arg, 10) || 0)
  switch (f) {
    case 'words': {
      if (!n) return v
      // Words as the book counts them (core's countWords): a Hindi word keeps its vowel signs, and
      // Japanese, written without spaces, counts each kanji and kana as one.
      const words = [...v.matchAll(WORD)]
      if (words.length <= n) return v
      if (tail) {
        // Keep whole words, with the marks that open the first one (“, «, 「).
        let at = words[words.length - n]!.index
        while (at > 0 && STUCK.test(v[at - 1]!) && !CLOSES.test(v[at - 1]!)) at--
        return `…${v.slice(at)}`
      }
      // Keep whole words, with the marks that close the last one (”, 。, 」).
      const last = words[n - 1]!
      let at = last.index + last[0].length
      while (at < v.length && STUCK.test(v[at]!) && !OPENS.test(v[at]!)) at++
      return `${v.slice(0, at)}…`
    }
    case 'paragraphs': {
      if (!n) return v
      const ps = v.split(/\n\s*\n/).filter((p) => p.trim())
      return (tail ? ps.slice(-n) : ps.slice(0, n)).join('\n\n')
    }
    case 'list':
      return v
        .split(/\n\s*\n/)
        .filter((p) => p.trim())
        .map((p) => `- ${p.trim().replace(/\n/g, ' ')}`)
        .join('\n')
    case 'upper':
      return v.toUpperCase()
    case 'default':
      return v.trim() ? v : arg
    case 'numbered':
      return v
        .split(/\n\s*\n/)
        .filter((p) => p.trim())
        .map((p, i) => `¶${i + 1} ${p.trim()}`)
        .join('\n\n')
  }
}
