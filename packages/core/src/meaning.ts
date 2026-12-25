import { hiddenFromShiro } from './meta'
import { textAsRead } from './search'
import { countWords } from './vault/words'
import type { Vault } from './vault/vault'
import { factAt } from './world/facts'
import type { Entry, World } from './world/world'

/**
 * Search by meaning (docs/search): the book cut into passages, ranked by words with no model and
 * by vectors when a search model read them, the two merged. The vectors live in one small binary
 * file per document under `.shiro/index/<space>/`.
 */

// ---------------------------------------------------------------- passages

/** Something the book holds that search finds: a scene or note, or a World or Research entry. */
export interface MeaningSource {
  kind: 'doc' | 'entry'
  id: string
  title: string
  text: string
}

export interface Passage {
  kind: 'doc' | 'entry'
  /** The scene's, note's or entry's id. */
  source: string
  title: string
  /** Paragraphs, numbered from 1 as the agent's `read` numbers them; 0 for an entry. */
  from: number
  to: number
  text: string
  /** Hash of what is embedded, in its space: the same text keeps its vector. */
  hash: number
}

const MIN_WORDS = 180
const MAX_WORDS = 250
/** A single paragraph longer than this is cut: the search model reads a few thousand tokens. */
const MAX_CHARS = 6000

/** Paragraphs as the agent numbers them: split on blank lines, trimmed, empty ones left out. */
export function paragraphsOf(body: string): string[] {
  return body
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
}

/** What the search model reads for a passage: its document's title, then its text. */
export function embedText(p: Pick<Passage, 'title' | 'text'>): string {
  return p.title ? `${p.title}\n${p.text}` : p.text
}

/** Cuts a source into passages of about 180 to 250 words, never across paragraphs. */
export function passages(src: MeaningSource, space: string): Passage[] {
  const make = (from: number, to: number, text: string): Passage => {
    const cut = text.length > MAX_CHARS ? text.slice(0, MAX_CHARS) : text
    const p = { kind: src.kind, source: src.id, title: src.title, from, to, text: cut, hash: 0 }
    p.hash = hash53(`${space}\u0000${embedText(p)}`)
    return p
  }
  if (src.kind === 'entry') return src.text.trim() ? [make(0, 0, src.text.trim())] : []
  const paras = paragraphsOf(src.text)
  const out: Passage[] = []
  let cur: string[] = []
  let start = 1
  let words = 0
  const flush = (end: number) => {
    if (cur.length) out.push(make(start, end, cur.join('\n\n')))
    cur = []
    words = 0
  }
  paras.forEach((p, i) => {
    const w = countWords(p)
    if (cur.length && words + w > MAX_WORDS) flush(i)
    if (!cur.length) start = i + 1
    cur.push(p)
    words += w
    if (words >= MIN_WORDS) flush(i + 1)
  })
  flush(paras.length)
  return out
}

const ENTRY_SKIP = new Set([
  'id',
  'type',
  'name',
  'aliases',
  'include',
  'relations',
  'media',
  'locked',
  'csl',
  'key',
  'highlights',
  'image_view',
  'cover_image',
  'cover_y',
  'ai_filled',
  // Which template made it, and what it offers to try in empty fields.
  'template',
  'suggestions',
  'created',
  'first_book',
  // Where an entry made from the book's text came from (dragged out of Write).
  'moved_from',
  'from_book',
])

/** An entry as one passage: kind, name, aliases, fields as of the book, and notes. */
export function entrySource(e: Entry, book: number | null): MeaningSource {
  const lines = [`${e.kind}${e.aliases.length ? `, also ${e.aliases.join(', ')}` : ''}`]
  for (const [k, v] of Object.entries(e.data)) {
    if (ENTRY_SKIP.has(k)) continue
    const f = factAt(v, book).value
    if (f === null || f === undefined || f === '' || typeof f === 'object') continue
    lines.push(`${k}: ${String(f)}`)
  }
  if (e.body.trim()) lines.push(e.body.trim())
  return { kind: 'entry', id: e.id, title: e.name, text: lines.join('\n') }
}

/**
 * Everything search covers in a book: scenes and notes, then the World and Research entries the
 * book may see (never-included ones and those that first appear in a later book stay out). A
 * scene or note hidden from Shiro is never read by a search model, so it stays out too; its index
 * files go once it is hidden.
 */
export function meaningSources(
  vault: Vault,
  world: World | null,
  book: number | null,
): MeaningSource[] {
  const docs = vault
    .documents()
    .filter((n) => !hiddenFromShiro(n))
    .map<MeaningSource>((n) => ({
      kind: 'doc',
      id: n.id,
      title: n.title,
      text: vault.bodyOf(n.id),
    }))
  const entries = (world?.list() ?? [])
    .filter((e) => {
      if (e.include === 'never') return false
      const first = e.data.first_book
      return !(book !== null && typeof first === 'number' && first > book)
    })
    .map((e) => entrySource(e, book))
  return [...docs, ...entries]
}

/** A 53-bit hash (cyrb53): exact in a float64, so it is stored as one. */
export function hash53(s: string, seed = 0): number {
  let h1 = 0xdeadbeef ^ seed
  let h2 = 0x41c6ce57 ^ seed
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 2654435761)
    h2 = Math.imul(h2 ^ c, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return 4294967296 * (2097151 & h2) + (h1 >>> 0)
}

// ---------------------------------------------------------------- words

const STOP = new Set(
  // English
  (
    'a an and are as at be been but by did do does for from had has have he her hers him his how ' +
    'i if in into is it its me my no not of on or our she so than that the their them then there ' +
    'they this those to up us was we were what when where which while who whom why will with ' +
    'would you your ' +
    // French
    'à au aux avec ce ces cet cette dans de des du elle elles en est et eux il ils je la le les ' +
    'leur leurs lui ma mais me mes moi mon ne nous on ou où par pas pour qu que qui sa se ses son ' +
    'sur ta te tes toi ton tu un une vos votre vous y été être avait était sont ' +
    // German, accents folded as words reach it
    'aber als am an auch auf aus bei bin bis bist da das dass dem den der des die dir doch du ' +
    'ein eine einem einen einer eines er es fur hat hatte ich ihm ihn ihr im in ist ja kein mich ' +
    'mir mit nach nicht noch nur oder sein seine sich sie sind so uber um und uns vom von vor war ' +
    'waren wie wir wird wurde zu zum zur ' +
    // Spanish, accents folded
    'al como con de del el ella ellos en era es esta este fue ha la las le les lo los mas me mi ' +
    'muy no nos o para pero por que se si sin su sus te tu un una unos y ya yo ' +
    // Hindi (Japanese is cut into pairs of characters, which no stop list fits)
    'और का कि की कुछ के को जो तक तो था थी थे ने पर फिर भी में यह यहाँ ये लिए वह वे वो सब से हम ' +
    'है हैं हो ही क्या कोई इस उस इन उन एक मैं तुम आप अपना अपनी अपने'
  ).split(' '),
)
/** Words a writer uses to describe what they look for, not what is in it. */
const QUERY_STOP = new Set(
  'scene scenes passage moment part chapter chapters bit one scène scènes passage chapitre chapitres moment partie celle celui szene szenen stelle kapitel teil escena escenas pasaje capitulo capitulos parte दृश्य दृश्यों अध्याय अध्यायों अंश हिस्सा पल भाग वाला वाली वाले'.split(
    ' ',
  ),
)
/** The same words in Japanese, taken out of a query before it is cut into pairs. */
const QUERY_STOP_JA = /シーン|場面|箇所|部分|ところ|章/gu

/** Kanji and kana: written without spaces, so indexed as overlapping pairs of characters. */
const CJK_RUN = /^[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\u30fc\u3005]+$/u
const CJK_SPLIT = /([\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\u30fc\u3005]+)/u

const SUFFIXES: Record<'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja', string[]> = {
  en: ['ingly', 'edly', 'ings', 'ing', 'ied', 'ies', 'ed', 'ly', 's'],
  fr: [
    'issements',
    'issement',
    'ements',
    'ement',
    'ations',
    'ation',
    'aient',
    'erais',
    'erait',
    'ions',
    'ait',
    'ant',
    'ent',
    'ees',
    'ee',
    'es',
    'er',
    'ez',
    's',
    'x',
  ],
  de: [
    'ungen',
    'heiten',
    'keiten',
    'lichen',
    'liche',
    'ung',
    'heit',
    'keit',
    'lich',
    'ern',
    'en',
    'em',
    'er',
    'es',
    'n',
    's',
  ],
  es: [
    'amientos',
    'imientos',
    'amiento',
    'imiento',
    'aciones',
    'acion',
    'mente',
    'iendo',
    'ando',
    'aban',
    'adas',
    'ados',
    'idas',
    'idos',
    'aba',
    'ada',
    'ado',
    'ida',
    'ido',
    'ar',
    'er',
    'ir',
    'es',
    'as',
    'os',
    'a',
    'o',
    's',
  ],
  // Plural and oblique endings, then the vowel sign of a gender or case: "लड़का", "लड़के",
  // "लड़कों" meet; "किताबें" and "किताब" too.
  hi: ['ियाँ', 'ियां', 'ियों', 'ाएँ', 'ाएं', 'ाओं', 'ों', 'ें', 'ाँ', 'ां', 'ी', 'े', 'ा'],
  // Japanese is indexed as pairs of characters (see `terms`), which have nothing to take off.
  ja: [],
}

/**
 * A light stemmer: "burns", "burned", "burning" are one word, as are "lettre", "lettres". Words
 * reach it with accents folded. One suffix goes, then a final e, so "candle" and "candles" meet.
 */
export function stem(word: string, lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en'): string {
  if (word.length <= 3) return word
  let out = word
  for (const s of SUFFIXES[lang]) {
    if (!out.endsWith(s) || out.length - s.length < 3) continue
    if (s === 's' && /(ss|us|is)$/.test(out)) break
    out = out.slice(0, -s.length)
    if (s === 'ied' || s === 'ies') out += 'y'
    break
  }
  return out.length >= 4 && out.endsWith('e') ? out.slice(0, -1) : out
}

/** Lower case, accents folded, stop words out, stemmed. */
export function terms(
  text: string,
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en',
  query = false,
): string[] {
  // Accents fold (Latin diacritics only, then composed again): Hindi's vowel signs and the
  // Japanese voicing marks are letters of their words, not accents.
  const folded = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC')
    .toLowerCase()
  const words = (query ? folded.replace(QUERY_STOP_JA, ' ') : folded).match(/[\p{L}\p{M}\p{N}]+/gu)
  if (!words) return []
  const out: string[] = []
  for (const word of words)
    for (const w of word.split(CJK_SPLIT)) {
      if (!w) continue
      if (CJK_RUN.test(w)) {
        // Overlapping pairs ("蝋燭の火" is 蝋燭, 燭の, の火): a query finds its words in any text.
        if (w.length === 1) out.push(w)
        for (let i = 0; i + 1 < w.length; i++) out.push(w.slice(i, i + 2))
        continue
      }
      if (STOP.has(w) || (query && QUERY_STOP.has(w))) continue
      out.push(stem(w, lang))
    }
  return out
}

export interface PassageHit {
  passage: Passage
  score: number
}

/**
 * BM25 over passages, titles included. Needs no model, so search by meaning always answers:
 * with no search model, it is the meaning search.
 */
export class WordIndex {
  private readonly tf: Map<string, number>[] = []
  private readonly len: number[] = []
  private readonly df = new Map<string, number>()
  private readonly avg: number

  constructor(
    readonly passages: readonly Passage[],
    private readonly lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en',
  ) {
    let total = 0
    for (const p of passages) {
      const counts = new Map<string, number>()
      const words = terms(embedText(p), lang)
      for (const w of words) counts.set(w, (counts.get(w) ?? 0) + 1)
      for (const w of counts.keys()) this.df.set(w, (this.df.get(w) ?? 0) + 1)
      this.tf.push(counts)
      this.len.push(words.length)
      total += words.length
    }
    this.avg = passages.length ? total / passages.length : 0
  }

  search(query: string, limit = 20, keep: (p: Passage) => boolean = () => true): PassageHit[] {
    const q = [...new Set(terms(query, this.lang, true))]
    if (!q.length) return []
    const n = this.passages.length
    const k1 = 1.2
    const b = 0.75
    const out: PassageHit[] = []
    for (let i = 0; i < n; i++) {
      const p = this.passages[i]!
      if (!keep(p)) continue
      let score = 0
      for (const w of q) {
        const f = this.tf[i]!.get(w)
        if (!f) continue
        const df = this.df.get(w) ?? 0
        const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5))
        score += (idf * f * (k1 + 1)) / (f + k1 * (1 - b + (b * this.len[i]!) / (this.avg || 1)))
      }
      if (score > 0) out.push({ passage: p, score })
    }
    return out.sort((x, y) => y.score - x.score).slice(0, limit)
  }
}

// ---------------------------------------------------------------- vectors

/** The first `keep` values of a vector, made unit length again. */
export function unit(v: ArrayLike<number>, keep = v.length): Float32Array {
  const n = Math.min(keep, v.length)
  const out = new Float32Array(n)
  let sum = 0
  for (let i = 0; i < n; i++) sum += (v[i] ?? 0) * (v[i] ?? 0)
  const norm = Math.sqrt(sum) || 1
  for (let i = 0; i < n; i++) out[i] = (v[i] ?? 0) / norm
  return out
}

/** One passage in an index file. */
export interface IndexRow {
  hash: number
  from: number
  to: number
  scale: number
  q: Int8Array
}

export interface IndexFile {
  kind: 'doc' | 'entry'
  id: string
  dims: number
  rows: IndexRow[]
}

/** A unit vector as int8 with one scale: 1 byte a dimension. */
export function quantize(v: Float32Array): { scale: number; q: Int8Array } {
  let max = 0
  for (const x of v) max = Math.max(max, Math.abs(x))
  const scale = max / 127 || 1
  const q = new Int8Array(v.length)
  for (let i = 0; i < v.length; i++) q[i] = Math.round(v[i]! / scale)
  return { scale, q }
}

/** Dot product of a unit query and a stored passage: their cosine. */
export function similarity(query: Float32Array, row: Pick<IndexRow, 'scale' | 'q'>): number {
  const n = Math.min(query.length, row.q.length)
  let s = 0
  for (let i = 0; i < n; i++) s += query[i]! * row.q[i]!
  return s * row.scale
}

export const INDEX_DIR = '.shiro/index'
const MAGIC = [0x53, 0x48, 0x4d, 0x49] // SHMI
const VERSION = 1

/** The folder of a space's index. */
export function indexDir(space: string): string {
  return `${INDEX_DIR}/${space}`
}

/** A source's index file: its id when that is a plain name, else the id's hash. */
export function indexPath(space: string, kind: 'doc' | 'entry', id: string): string {
  const name = /^[A-Za-z0-9_-]{1,100}$/.test(id) ? id : `h${hash53(id).toString(36)}`
  return `${indexDir(space)}/${kind === 'entry' ? 'e.' : ''}${name}.bin`
}

export function encodeIndex(f: IndexFile): Uint8Array {
  const id = new TextEncoder().encode(f.id)
  const row = 16 + f.dims
  const out = new Uint8Array(12 + 2 + id.length + f.rows.length * row)
  const view = new DataView(out.buffer)
  out.set(MAGIC, 0)
  out[4] = VERSION
  out[5] = f.kind === 'entry' ? 1 : 0
  view.setUint16(6, f.dims, true)
  view.setUint32(8, f.rows.length, true)
  view.setUint16(12, id.length, true)
  out.set(id, 14)
  let at = 14 + id.length
  for (const r of f.rows) {
    view.setFloat64(at, r.hash, true)
    view.setUint16(at + 8, r.from, true)
    view.setUint16(at + 10, r.to, true)
    view.setFloat32(at + 12, r.scale, true)
    out.set(new Uint8Array(r.q.buffer, r.q.byteOffset, f.dims), at + 16)
    at += row
  }
  return out
}

/** Reads an index file, or null when it is not one Shiro can read. */
export function decodeIndex(bytes: Uint8Array): IndexFile | null {
  if (bytes.length < 14 || MAGIC.some((b, i) => bytes[i] !== b) || bytes[4] !== VERSION) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const dims = view.getUint16(6, true)
  const count = view.getUint32(8, true)
  const idLen = view.getUint16(12, true)
  const row = 16 + dims
  if (bytes.length !== 14 + idLen + count * row) return null
  const id = new TextDecoder().decode(bytes.subarray(14, 14 + idLen))
  const rows: IndexRow[] = []
  let at = 14 + idLen
  for (let i = 0; i < count; i++) {
    rows.push({
      hash: view.getFloat64(at, true),
      from: view.getUint16(at + 8, true),
      to: view.getUint16(at + 10, true),
      scale: view.getFloat32(at + 12, true),
      q: new Int8Array(bytes.slice(at + 16, at + 16 + dims).buffer),
    })
    at += row
  }
  return { kind: bytes[5] === 1 ? 'entry' : 'doc', id, dims, rows }
}

// ---------------------------------------------------------------- merging

const keyOf = (p: Passage) => `${p.kind}:${p.source}:${p.from}`

/**
 * Reciprocal rank fusion of the word and meaning lists (k = 60), at most `perSource` passages of
 * one document, so a long scene does not fill the list.
 */
export function fuse(lists: PassageHit[][], limit = 8, perSource = 2, k = 60): PassageHit[] {
  const by = new Map<string, PassageHit>()
  for (const list of lists)
    list.forEach((h, rank) => {
      const key = keyOf(h.passage)
      const s = 1 / (k + rank + 1)
      const had = by.get(key)
      by.set(key, { passage: h.passage, score: (had?.score ?? 0) + s })
    })
  const per = new Map<string, number>()
  const out: PassageHit[] = []
  for (const h of [...by.values()].sort((a, b) => b.score - a.score)) {
    const src = `${h.passage.kind}:${h.passage.source}`
    const n = per.get(src) ?? 0
    if (n >= perSource) continue
    per.set(src, n + 1)
    out.push(h)
    if (out.length >= limit) break
  }
  return out
}

/**
 * The first words of a passage, for a result row: as they read, since a scene's passage is its
 * Markdown and the row would show its tags and signs of emphasis.
 */
export function preview(p: Passage, chars = 140): string {
  const t = textAsRead(p.text).replace(/\s+/g, ' ').trim()
  return t.length > chars ? `${t.slice(0, chars).replace(/\s+\S*$/, '')}…` : t
}
