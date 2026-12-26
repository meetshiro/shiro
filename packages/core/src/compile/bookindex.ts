// The back-of-book index (print). Terms are marked in the text as private notes, so every other
// reader and tool already skips them:
//
//   %%index: Evolution%%                       a term
//   %%index: Evolution > natural selection%%   a subentry under a term
//   %%index: Darwinism -> Evolution%%          a cross-reference: "Darwinism, see Evolution"
//   %%index: Darwin, Charles; Evolution%%      several at once, apart by semicolons
//
// The mark indexes the page it falls on. People, Organisations and Ideas (and any entry whose
// front matter says `index: true`) can be indexed wherever the text names them, under their name
// or under the heading their `index` field gives ("Darwin, Charles").
import { ACCENTS } from '../marks'
import type { Block, IndexGroup, Run } from './ast'
import { inlineMarkdown, mapRuns } from './markdown'

/** A World or Research entry the index takes from the text wherever it is named. */
export interface IndexTarget {
  name: string
  aliases: string[]
  /** What the index prints, when not the name ("Darwin, Charles"). */
  heading?: string
  /** Matched whatever the case: an idea is "natural selection" mid-sentence. */
  anyCase?: boolean
}

/** One term a mark names, as written: the heading, and the subentry under it. */
export interface MarkedTerm {
  term: string
  sub?: string
  /** A cross-reference: look under this instead. */
  see?: string
}

/** The terms in a mark's text (what follows `index:`). */
export function parseIndexMark(text: string): MarkedTerm[] {
  const out: MarkedTerm[] = []
  for (const part of text.split(';')) {
    const p = part.replace(/\s+/g, ' ').trim()
    if (!p) continue
    const arrow = p.indexOf('->')
    if (arrow >= 0) {
      const term = p.slice(0, arrow).trim()
      const see = p.slice(arrow + 2).trim()
      if (term && see) out.push({ term, see })
      continue
    }
    const [term, ...subs] = p
      .split('>')
      .map((x) => x.trim())
      .filter(Boolean)
    // One level of subentries: deeper ones join the subentry.
    if (term) out.push({ term, ...(subs.length ? { sub: subs.join(', ') } : {}) })
  }
  return out
}

/** Plain text of a term written in Markdown (`*The Origin of Species*`), for sorting. */
const plainTerm = (s: string) =>
  inlineMarkdown(s)
    .map((r) => r.text)
    .join('')
    .trim()

/** How a term is read, for its place in the index: a Japanese one by its reading, when it has one. */
const reading = (s: string) =>
  inlineMarkdown(s)
    .map((r) => r.ruby ?? r.text)
    .join('')
    .trim()

/** Two spellings of a term are the same term whatever their case, accents kept. */
const norm = (s: string) => plainTerm(s).normalize('NFC').toLocaleLowerCase().replace(/\s+/g, ' ')

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Collects the index while the book is built: each marked term gets a key, which the text carries
 * as an empty run (`Run.index`); print looks up the page of each and sets the index from them.
 */
export class BookIndex {
  /** Terms by their normalised heading and subentry, with the spelling first met. */
  private terms = new Map<string, { key: string; term: string; sub?: string }>()
  private crossRefs: { term: string; see: string }[] = []
  private named: { regex: RegExp; exact: Map<string, string>; any: Map<string, string> } | null =
    null

  /** The keys for a mark's text; cross-references are kept for the index and carry no key. */
  mark(text: string): string[] {
    const keys: string[] = []
    for (const t of parseIndexMark(text)) {
      if (t.see) this.crossRefs.push({ term: t.term, see: t.see })
      else keys.push(this.key(t.term, t.sub))
    }
    return keys
  }

  /** The key of a term, or of a subentry under it. */
  key(term: string, sub?: string): string {
    const id = `${norm(term)}\u0000${sub ? norm(sub) : ''}`
    let t = this.terms.get(id)
    if (!t) {
      t = { key: `t${this.terms.size + 1}`, term, ...(sub ? { sub } : {}) }
      this.terms.set(id, t)
    }
    return t.key
  }

  /** Entries indexed wherever the text names them (by name or alias, whole words). */
  name(targets: IndexTarget[]): void {
    const exact = new Map<string, string>()
    const any = new Map<string, string>()
    for (const t of targets) {
      const key = this.key(t.heading?.trim() || t.name)
      for (const n of [t.name, ...t.aliases]) {
        const s = n.trim()
        if (s.length < 2) continue
        if (!exact.has(s)) exact.set(s, key)
        if (t.anyCase && !any.has(s.toLocaleLowerCase())) any.set(s.toLocaleLowerCase(), key)
      }
    }
    if (!exact.size) return
    const alts = [...exact.keys()].sort((a, b) => b.length - a.length).map(escape)
    this.named = {
      regex: new RegExp(
        `(?<![\\p{L}\\p{M}\\p{N}])(?:${alts.join('|')})(?![\\p{L}\\p{M}\\p{N}])`,
        'giu',
      ),
      exact,
      any,
    }
  }

  /** The key of the entry a wikilink points to (`[[Charles Darwin|Darwin]]`), if it is indexed. */
  linked(target: string): string | null {
    if (!this.named) return null
    const t = target.trim()
    if (this.named.exact.has(t)) return this.named.exact.get(t)!
    const lower = t.toLocaleLowerCase()
    for (const [n, key] of this.named.exact) if (n.toLocaleLowerCase() === lower) return key
    return null
  }

  /** Marks every place the runs name an indexed entry, just before the name. */
  mentions(runs: Run[]): Run[] {
    const named = this.named
    if (!named) return runs
    const out: Run[] = []
    for (const r of runs) {
      if (!r.text || r.code || r.del) {
        out.push(r)
        continue
      }
      let last = 0
      for (const m of r.text.matchAll(named.regex)) {
        const key = named.exact.get(m[0]) ?? named.any.get(m[0].toLocaleLowerCase())
        if (!key) continue
        if (m.index > last) out.push({ ...r, text: r.text.slice(last, m.index) })
        out.push({ text: '', index: key })
        out.push({ ...r, text: m[0] })
        last = m.index + m[0].length
      }
      if (!last) out.push(r)
      else if (last < r.text.length) out.push({ ...r, text: r.text.slice(last) })
    }
    return joinRuns(out)
  }

  /** Marks the names in blocks. */
  mentionsIn(blocks: Block[]): Block[] {
    return this.named ? mapRuns(blocks, (rs) => this.mentions(rs)) : blocks
  }

  /**
   * The index, from the keys the book's text carries (`used`), sorted in the book's language
   * and grouped by first letter. Empty when nothing is indexed.
   */
  groups(used: Set<string>, tag: string): IndexGroup[] {
    const heads = new Map<
      string,
      { term: string; key?: string; see: string[]; subs: { term: string; key: string }[] }
    >()
    const head = (term: string) => {
      const id = norm(term)
      let h = heads.get(id)
      if (!h) {
        h = { term, see: [], subs: [] }
        heads.set(id, h)
      }
      return h
    }
    for (const t of this.terms.values()) {
      if (!used.has(t.key)) continue
      const h = head(t.term)
      if (t.sub) h.subs.push({ term: t.sub, key: t.key })
      else h.key = t.key
    }
    for (const x of this.crossRefs) {
      const h = head(x.term)
      if (!h.see.some((s) => norm(s) === norm(x.see))) h.see.push(x.see)
    }
    if (!heads.size) return []
    const collator = new Intl.Collator(tag, { sensitivity: 'base', numeric: true })
    const cmp = (a: string, b: string) => collator.compare(reading(a), reading(b))
    const entries = [...heads.values()].sort((a, b) => cmp(a.term, b.term))
    const groups: IndexGroup[] = []
    for (const h of entries) {
      const letter = initial(reading(h.term), tag)
      let g = groups[groups.length - 1]
      if (!g || g.letter !== letter) {
        g = { letter, entries: [] }
        groups.push(g)
      }
      g.entries.push({
        term: inlineMarkdown(h.term),
        ...(h.key ? { key: h.key } : {}),
        see: h.see.sort(cmp).map((s) => inlineMarkdown(s)),
        subs: h.subs
          .sort((a, b) => cmp(a.term, b.term))
          .map((s) => ({ term: inlineMarkdown(s.term), key: s.key })),
      })
    }
    // Digits and signs first, under no letter, then A to Z.
    return [...groups.filter((g) => !g.letter), ...groups.filter((g) => g.letter)].reduce<
      IndexGroup[]
    >((acc, g) => {
      const same = acc.find((x) => x.letter === g.letter)
      if (same) same.entries.push(...g.entries)
      else acc.push(g)
      return acc
    }, [])
  }
}

/** The rows of the kana table, as a Japanese index is divided. */
const ROWS = 'あかさたなはまやらわ'
const KANA = [
  'あいうえおぁぃぅぇぉ',
  'かきくけこゕゖ',
  'さしすせそ',
  'たちつてとっ',
  'なにぬねの',
  'はひふへほ',
  'まみむめも',
  'やゆよゃゅょ',
  'らりるれろ',
  'わゐゑをんゎ',
]

/**
 * The letter a term files under: its first letter without accents, or none. In a Japanese book,
 * the row of its first kana; a term in kanji with no reading given goes under 漢字, at the end.
 */
function initial(s: string, tag: string): string {
  if (tag.startsWith('ja')) {
    const c = [...s.normalize('NFD')][0] ?? ''
    if (/\p{sc=Han}/u.test(c)) return '漢字'
    const code = c.charCodeAt(0)
    const kana = code >= 0x30a1 && code <= 0x30f6 ? String.fromCharCode(code - 0x60) : c
    const row = KANA.findIndex((r) => r.includes(kana))
    if (kana && row >= 0) return ROWS[row]!
  }
  const c =
    s
      .normalize('NFD')
      .replace(ACCENTS, '')
      .match(/\p{L}|\p{N}|\S/u)?.[0] ?? ''
  return /\p{L}/u.test(c) ? c.toLocaleUpperCase() : ''
}

/** Neighbouring runs with the same marks, made one again after names were split out. */
function joinRuns(runs: Run[]): Run[] {
  const out: Run[] = []
  for (const r of runs) {
    const prev = out[out.length - 1]
    if (prev && !r.index && !prev.index && same(prev, r)) prev.text += r.text
    else out.push({ ...r })
  }
  return out
}

function same(a: Run, b: Run): boolean {
  const ka = Object.keys(a).filter((k) => k !== 'text')
  const kb = Object.keys(b).filter((k) => k !== 'text')
  return (
    ka.length === kb.length &&
    ka.every(
      (k) =>
        (a as unknown as Record<string, unknown>)[k] ===
        (b as unknown as Record<string, unknown>)[k],
    )
  )
}

/** The index keys the blocks carry. */
export function indexKeys(blocks: Block[], into = new Set<string>()): Set<string> {
  mapRuns(blocks, (rs) => {
    for (const r of rs) if (r.index) into.add(r.index)
    return rs
  })
  return into
}
