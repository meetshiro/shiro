import { unzlibSync } from 'fflate'
import { candidates, type ThesaurusLang } from './candidates'

// Reads the thesauri scripts/thesauri.mjs writes (the format is described there) and looks words
// up in them. Lookups find inflected words too: "ran" and "running" find run, "chevaux" finds
// cheval. A replacement is the word as the thesaurus lists it; the writer adjusts its ending.
//
// A language's thesaurus may come in several files, each from its own source under its own
// licence: French has its meanings, with their definitions and opposites, from the Wiktionnaire,
// and its synonyms from Dicollecte. A lookup reads them all and merges what they say.

export { candidates, type ThesaurusLang }

/** One meaning of a word. */
export interface Sense {
  /** Parts of speech: n, v, a, r (adverb), i, pro, prep, det, conj. Empty when unknown. */
  pos: string[]
  /** Empty when the source gives synonyms only. */
  definition: string
  example: string
  synonyms: string[]
  antonyms: string[]
  /** Similar or broader words. */
  related: string[]
}

export interface Lookup {
  /** The word looked up, as written. */
  word: string
  /** The entry found: the word itself, or its base form ("ran" finds "run"). */
  entry: string
  senses: Sense[]
}

/** One file: its meanings, and the meanings of each word. */
interface Part {
  source: string
  licence: string
  senses: string[]
  index: Map<string, string>
}

const split = (s: string | undefined) => (s ? s.split('|') : [])

export class Thesaurus {
  private constructor(
    readonly lang: ThesaurusLang,
    private parts: Part[],
    private forms: Map<string, string[]>,
  ) {}

  /** Where its words come from, file by file. */
  get source() {
    return this.parts.map((p) => p.source).join('; ')
  }

  get licence() {
    return [...new Set(this.parts.map((p) => p.licence))].join(', ')
  }

  /** Reads a thesaurus from its files, compressed as they are shipped. */
  static read(...files: Uint8Array[]): Thesaurus {
    return Thesaurus.parse(...files.map((f) => new TextDecoder().decode(unzlibSync(f))))
  }

  static parse(...texts: string[]): Thesaurus {
    let language: ThesaurusLang | null = null
    const parts: Part[] = []
    const forms = new Map<string, string[]>()
    for (const text of texts) {
      const lines = text.split('\n')
      const [magic, lang, source = '', licence = ''] = lines[0]!.split('\t')
      if (magic !== 'shiro-thesaurus 1' || (lang !== 'en' && lang !== 'fr'))
        throw new Error('Not a thesaurus Shiro reads')
      if (language && lang !== language) throw new Error('Thesaurus files in two languages')
      language = lang
      let at = 1
      const count = () => parseInt(lines[at++]!, 10)
      const n = count()
      const senses = lines.slice(at, at + n)
      at += n
      const index = new Map<string, string>()
      for (let i = count(); i > 0; i--) {
        const line = lines[at++]!
        const tab = line.indexOf('\t')
        index.set(line.slice(0, tab), line.slice(tab + 1))
      }
      for (let i = count(); i > 0; i--) {
        const [form, bases] = lines[at++]!.split('\t')
        forms.set(form!, [...new Set([...(forms.get(form!) ?? []), ...split(bases)])])
      }
      parts.push({ source, licence, senses, index })
    }
    if (!language) throw new Error('Not a thesaurus Shiro reads')
    return new Thesaurus(language, parts, forms)
  }

  /** Whether the thesaurus has an entry for exactly this word (lower case). */
  has(word: string) {
    return this.parts.some((p) => p.index.has(word))
  }

  /** The meanings of a word or short phrase, or null when the thesaurus does not know it. */
  lookup(word: string): Lookup | null {
    const written = word.trim().replace(/\s+/g, ' ')
    for (const entry of candidates(written, this.lang, this.forms)) {
      const found = this.parts.map((p) =>
        split(p.index.get(entry)?.replace(/,/g, '|'))
          .map((id) => sense(p, parseInt(id, 36), entry))
          .filter(
            (s) => s.synonyms.length || s.antonyms.length || s.related.length || s.definition,
          ),
      )
      if (found.some((l) => l.length)) return { word: written, entry, senses: merge(found) }
    }
    return null
  }
}

function sense(part: Part, id: number, entry: string): Sense {
  const [pos, definition, example, words, antonyms, related] = part.senses[id]!.split('\t')
  return {
    pos: pos ? pos.split(' ') : [],
    definition: definition ?? '',
    example: example ?? '',
    synonyms: split(words).filter((w) => w.toLowerCase() !== entry),
    antonyms: split(antonyms),
    related: split(related),
  }
}

const wordsOf = (s: string) => new Set(s.toLowerCase().split(/[^\p{L}'’-]+/u))

const fits = (a: Sense, b: Sense) =>
  !a.pos.length || !b.pos.length || a.pos.some((p) => b.pos.includes(p))

/**
 * One list of meanings from the meanings each file gives, in file order. A group of synonyms
 * with no definition joins the defined meaning it fits best: the one whose own synonyms it shares
 * most, or whose definition uses them ("logis, demeure" joins "Bâtiment servant de logis, de
 * demeure"), with a part of speech in common. A group that fits none comes right after the first
 * definition of its part of speech, so that a word's synonyms are never all past its definitions.
 */
export function merge(lists: Sense[][]): Sense[] {
  const all = lists.flat()
  const defined = all.filter((s) => s.definition).map((s) => ({ ...s }))
  // Scored against what each meaning says itself, not what joined it: a meaning that took one
  // group would otherwise draw every other group to it.
  const own = defined.map((t) => ({
    synonyms: new Set(t.synonyms.map((w) => w.toLowerCase())),
    gloss: wordsOf(t.definition),
  }))
  const after = new Map<Sense, Sense[]>()
  for (const s of all.filter((s) => !s.definition)) {
    let best = -1
    let score = 0
    defined.forEach((t, i) => {
      if (!fits(s, t)) return
      let n = 0
      for (const w of s.synonyms) {
        const l = w.toLowerCase()
        if (own[i]!.synonyms.has(l)) n += 2
        else if (own[i]!.gloss.has(l)) n += 1
      }
      if (n > score) [best, score] = [i, n]
    })
    const t = defined[best]
    if (!t) {
      const near = defined.find((d) => fits(s, d)) ?? defined[0]
      if (near) after.set(near, [...(after.get(near) ?? []), { ...s }])
      else after.set(s, [{ ...s }])
      continue
    }
    t.synonyms = add(t.synonyms, s.synonyms, t.antonyms)
    t.antonyms = add(t.antonyms, s.antonyms, t.synonyms)
    t.related = add(t.related, s.related, [...t.synonyms, ...t.antonyms])
  }
  if (!defined.length) return [...after.values()].flat()
  return defined.flatMap((t) => [t, ...(after.get(t) ?? [])])
}

/** `to` and the words of `words` it lacks, leaving out those in `not`. */
function add(to: string[], words: string[], not: string[] = []) {
  const out = [...to]
  const seen = new Set([...to, ...not].map((w) => w.toLowerCase()))
  for (const w of words) {
    if (seen.has(w.toLowerCase())) continue
    out.push(w)
    seen.add(w.toLowerCase())
  }
  return out
}

/** A replacement written like the word it replaces: capitalised, or in capitals. */
export function fitCase(original: string, replacement: string): string {
  if (original.length > 1 && original === original.toUpperCase() && /\p{L}/u.test(original))
    return replacement.toUpperCase()
  const first = original.charAt(0)
  if (
    first !== first.toLowerCase() &&
    replacement.charAt(0) === replacement.charAt(0).toLowerCase()
  )
    return replacement.charAt(0).toUpperCase() + replacement.slice(1)
  return replacement
}
