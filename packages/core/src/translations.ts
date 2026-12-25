import { Vault } from './vault/vault'
import { join, type VaultFs } from './vault/fs'
import { noteTrashed } from './vault/trash'
import type { BinderNode } from './vault/vault'
import { parseFile, serializeFile } from './vault/frontmatter'
import type { World, Entry } from './world/world'
import { readLexicon, cleanWord, type LexWord } from './world/language'
import { isPageKind } from './world/kinds'
import type { Spelling } from './spelling'
import { countWords } from './vault/words'

/**
 * Translations live inside the book (docs/translations.md): each language is a folder of
 * `Translations/<code>/`, one Markdown file per scene, beside the manuscript. A translation follows
 * its scene paragraph by paragraph. Each translated paragraph remembers the original paragraph it
 * came from (a hash) and, when Shiro wrote it, the text Shiro wrote, so the book can say which
 * paragraphs changed in the original since and which the writer rewrote. World, Board, cover and
 * notes stay shared by every language.
 */

/** Languages a book can be translated into. The interface itself speaks English, French, German, Spanish, Hindi and Japanese. */
export const BOOK_LANGUAGES = [
  'en',
  'fr',
  'es',
  'de',
  'hi',
  'it',
  'pt',
  'nl',
  'pl',
  'sv',
  'ja',
  'ko',
  'zh',
] as const
export type BookLanguage = (typeof BOOK_LANGUAGES)[number]

export const isBookLanguage = (v: unknown): v is BookLanguage =>
  typeof v === 'string' && (BOOK_LANGUAGES as readonly string[]).includes(v)

/** Each language's name in English, for prompts. The interface names them through i18n. */
export const LANGUAGE_NAMES: Record<BookLanguage, string> = {
  en: 'English',
  fr: 'French',
  es: 'Spanish',
  de: 'German',
  hi: 'Hindi',
  it: 'Italian',
  pt: 'Portuguese',
  nl: 'Dutch',
  pl: 'Polish',
  sv: 'Swedish',
  ja: 'Japanese',
  ko: 'Korean',
  zh: 'Chinese (Simplified)',
}

/** The language tag a translation's files carry (EPUB, Word, print hyphenation). */
export const LANGUAGE_TAGS: Record<BookLanguage, Spelling> = {
  en: 'en-US',
  fr: 'fr-FR',
  es: 'es-ES',
  de: 'de-DE',
  hi: 'hi-IN',
  it: 'it-IT',
  pt: 'pt-PT',
  nl: 'nl-NL',
  pl: 'pl-PL',
  sv: 'sv-SE',
  ja: 'ja-JP',
  ko: 'ko-KR',
  zh: 'zh-CN',
} as unknown as Record<BookLanguage, Spelling>

/**
 * How fiction is set in each language: told to the model with every passage, and applied to what
 * comes back where a rule can be checked (quotation marks, French spaces).
 */
export const TYPOGRAPHY: Record<BookLanguage, { quotes: [string, string]; rules: string }> = {
  en: { quotes: ['“', '”'], rules: 'Curly quotation marks “ ” and ‘ ’, em dashes without spaces.' },
  fr: {
    quotes: ['« ', ' »'],
    rules:
      'Guillemets « » with no-break spaces inside; dialogue may continue with an em dash (—) at the start of each new speaker’s line. A no-break space before ; : ! ?',
  },
  es: {
    quotes: ['«', '»'],
    rules:
      'Dialogue set with the raya (—) at the start of each line of speech and around dialogue tags, no quotation marks for speech; ¿ ? and ¡ ! around questions and exclamations; comillas « » for quotations.',
  },
  de: {
    quotes: ['„', '“'],
    rules: 'German quotation marks „ “ (inner ‚ ‘); nouns capitalised; dashes with spaces ( – ).',
  },
  hi: {
    quotes: ['“', '”'],
    rules:
      'Devanagari script; sentences end with the danda । (? and ! as usual); dialogue in curly quotation marks “ ” (inner ‘ ’); Western digits 0-9.',
  },
  it: {
    quotes: ['«', '»'],
    rules:
      'Caporali « » for dialogue (or the em dash — at the start of speech, keep the original’s choice consistent); apostrophes curly ’.',
  },
  pt: {
    quotes: ['«', '»'],
    rules:
      'Dialogue introduced with the travessão (—) at the start of each line of speech; aspas « » for quotations.',
  },
  nl: { quotes: ['‘', '’'], rules: 'Single quotation marks ‘ ’ for dialogue, double “ ” inside.' },
  pl: {
    quotes: ['„', '”'],
    rules:
      'Dialogue set with an em dash (—) at the start of each line of speech; quotations „ ”, inner « ».',
  },
  sv: {
    quotes: ['”', '”'],
    rules:
      'Dialogue with the talstreck (– ) at the start of a line of speech, or ” ” on both sides.',
  },
  ja: {
    quotes: ['「', '」'],
    rules:
      'Full-width punctuation 。、; dialogue in 「 」, quotes inside quotes in 『 』; no spaces between words.',
  },
  ko: { quotes: ['“', '”'], rules: 'Dialogue in “ ”, thoughts in ‘ ’; Korean spacing rules.' },
  zh: {
    quotes: ['“', '”'],
    rules:
      'Simplified characters; full-width punctuation ，。！？; dialogue in “ ”; no spaces between characters.',
  },
}

/** Applies a language's quotation marks to straight double quotes the model left. */
export function fixQuotes(text: string, lang: BookLanguage): string {
  const [open, close] = TYPOGRAPHY[lang].quotes
  let odd = false
  return text.replace(/"/g, () => {
    odd = !odd
    return odd ? open : close
  })
}

// ---------------------------------------------------------------- files

export const TRANSLATIONS_DIR = 'Translations'
/** A language's book file: the book's title and its folders' titles. */
export const languageDir = (lang: BookLanguage) => join(TRANSLATIONS_DIR, lang)
const safe = (id: string) => id.replace(/[^\w.-]/g, '_')
export const translationPath = (lang: BookLanguage, scene: string) =>
  join(languageDir(lang), `${safe(scene)}.md`)
export const languageBookPath = (lang: BookLanguage) => join(languageDir(lang), 'book.json')

/** A book's languages, in the order they were added (`project.json` `bookLanguages`). */
export interface BookLanguageEntry {
  code: BookLanguage
  addedAt: string
}

export function bookLanguages(project: Record<string, unknown> | null | undefined) {
  const v = project?.bookLanguages
  if (!Array.isArray(v)) return [] as BookLanguageEntry[]
  const out: BookLanguageEntry[] = []
  for (const x of v as unknown[]) {
    const r = x as Record<string, unknown> | null
    if (r && isBookLanguage(r.code) && !out.some((o) => o.code === r.code))
      out.push({ code: r.code, addedAt: typeof r.addedAt === 'string' ? r.addedAt : '' })
  }
  return out
}

export async function addBookLanguage(v: Vault, code: BookLanguage, now = new Date()) {
  const list = bookLanguages(v.project)
  if (list.some((l) => l.code === code) || code === v.project.language) return
  await v.saveProject({ bookLanguages: [...list, { code, addedAt: now.toISOString() }] })
}

/** Takes a language off the book; its files go to the trash. */
export async function removeBookLanguage(v: Vault, code: BookLanguage) {
  await v.saveProject({ bookLanguages: bookLanguages(v.project).filter((l) => l.code !== code) })
  const dir = languageDir(code)
  if (!(await v.fs.exists(dir))) return
  const to = join('.trash', `${dir}-${Date.now()}`)
  await v.fs.mkdir(join('.trash', TRANSLATIONS_DIR)).catch(() => {})
  const whole = await v.fs.rename(dir, to).then(
    () => true,
    () => false,
  )
  // The folder cannot move as one (a program holds a file in it): its files go one by one. A
  // file that cannot move stays where it is. Nothing is deleted.
  if (!whole && !(await moveFiles(v.fs, dir, to))) return
  await noteTrashed(v.fs, to, dir)
}

/** Moves each file under `from` to the same place under `to`. Whether any file moved. */
async function moveFiles(fs: VaultFs, from: string, to: string): Promise<boolean> {
  let moved = false
  for (const e of await fs.list(from).catch(() => [])) {
    const at = join(from, e.name)
    if (e.kind === 'dir') moved = (await moveFiles(fs, at, join(to, e.name))) || moved
    else
      moved =
        (await fs
          .mkdir(to)
          .then(() => fs.rename(at, join(to, e.name)))
          .then(
            () => true,
            () => false,
          )) || moved
  }
  return moved
}

/** The book's title and its folders' titles in a language, with the original each came from. */
export interface LanguageBook {
  title?: string
  titleFrom?: string
  /** By folder id. */
  folders: Record<string, { title: string; from: string }>
}

export async function readLanguageBook(fs: VaultFs, lang: BookLanguage): Promise<LanguageBook> {
  try {
    if (await fs.exists(languageBookPath(lang))) {
      const raw = JSON.parse(await fs.read(languageBookPath(lang))) as Partial<LanguageBook>
      return { ...raw, folders: raw.folders && typeof raw.folders === 'object' ? raw.folders : {} }
    }
  } catch {
    // A broken file: titles start again.
  }
  return { folders: {} }
}

export async function writeLanguageBook(fs: VaultFs, lang: BookLanguage, b: LanguageBook) {
  await fs.mkdir(languageDir(lang)).catch(() => {})
  await fs.write(languageBookPath(lang), `${JSON.stringify(b, null, 2)}\n`)
}

/** One scene in one language. `paragraphs`, `from` and `ai` run in step. */
export interface TranslationDoc {
  scene: string
  lang: BookLanguage
  title?: string
  /** Hash of the original title the title was translated from. */
  titleFrom?: string
  synopsis?: string
  paragraphs: string[]
  /** Hash of the original paragraph each paragraph translates. */
  from: string[]
  /** Hash of the text Shiro wrote for each paragraph; '' when the writer wrote it. */
  ai: string[]
  /** The model that wrote the last paragraphs. */
  model?: string
}

export function emptyTranslation(scene: string, lang: BookLanguage): TranslationDoc {
  return { scene, lang, paragraphs: [], from: [], ai: [] }
}

const strs = (v: unknown) =>
  Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x : String(x ?? ''))) : []

export function parseTranslation(text: string, scene: string, lang: BookLanguage): TranslationDoc {
  const p = parseFile(text)
  const paragraphs = splitParagraphs(p.body).map((s) => s.text)
  const from = strs(p.data.from)
  const ai = strs(p.data.ai)
  const doc: TranslationDoc = {
    scene,
    lang,
    paragraphs,
    from: paragraphs.map((_, i) => from[i] ?? ''),
    ai: paragraphs.map((_, i) => ai[i] ?? ''),
  }
  if (typeof p.data.title === 'string') doc.title = p.data.title
  if (typeof p.data.titleFrom === 'string') doc.titleFrom = p.data.titleFrom
  if (typeof p.data.synopsis === 'string') doc.synopsis = p.data.synopsis
  if (typeof p.data.model === 'string') doc.model = p.data.model
  return doc
}

export function serializeTranslation(d: TranslationDoc): string {
  const data: Record<string, unknown> = { scene: d.scene, lang: d.lang }
  if (d.title !== undefined) data.title = d.title
  if (d.titleFrom) data.titleFrom = d.titleFrom
  if (d.synopsis) data.synopsis = d.synopsis
  if (d.model) data.model = d.model
  // A paragraph never holds a blank line: it would split in two when read back.
  const texts = d.paragraphs.map((p) => p.replace(/\n{2,}/g, '\n').trim())
  // A place not translated yet leaves no text in the file, so it gets no line in `from` and `ai`
  // either: read back, each text is still beside the original it was written for.
  const written = texts.map((t, i) => (t ? i : -1)).filter((i) => i >= 0)
  data.from = written.map((i) => d.from[i] ?? '')
  data.ai = written.map((i) => d.ai[i] ?? '')
  const body = written.map((i) => texts[i]).join('\n\n')
  return serializeFile(data, body ? `${body}\n` : '', null)
}

export async function readTranslation(
  fs: VaultFs,
  lang: BookLanguage,
  scene: string,
): Promise<TranslationDoc | null> {
  const path = translationPath(lang, scene)
  try {
    if (!(await fs.exists(path))) return null
    return parseTranslation(await fs.read(path), scene, lang)
  } catch {
    return null
  }
}

export async function writeTranslation(fs: VaultFs, d: TranslationDoc) {
  await fs.mkdir(languageDir(d.lang)).catch(() => {})
  await fs.write(translationPath(d.lang, d.scene), serializeTranslation(d))
}

// ---------------------------------------------------------------- paragraphs

/** A paragraph of a text and where it sits in it, so one paragraph can be replaced alone. */
export interface Span {
  text: string
  start: number
  end: number
}

/** The text's paragraphs: runs of text between blank lines, trimmed. */
export function splitParagraphs(body: string): Span[] {
  const out: Span[] = []
  const re = /\S[\s\S]*?(?=\n[ \t]*\n|\s*$)/g
  for (let m = re.exec(body); m; m = re.exec(body)) {
    const text = m[0].trimEnd()
    out.push({ text, start: m.index, end: m.index + text.length })
    if (re.lastIndex === m.index) re.lastIndex++
  }
  return out
}

/** Replaces one paragraph of `body`, keeping everything around it as it was. */
export function replaceParagraph(body: string, index: number, text: string): string {
  const s = splitParagraphs(body)[index]
  if (!s) return body
  return body.slice(0, s.start) + text.replace(/\n{2,}/g, '\n').trim() + body.slice(s.end)
}

/** A short hash of a paragraph, its spacing ignored: FNV-1a, 32 bits. */
export function paraHash(text: string): string {
  const s = text.replace(/\s+/g, ' ').trim()
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}

/**
 * One line of the side by side view.
 * - `ok`: the translation follows the original as it is.
 * - `changed`: the original paragraph changed since it was translated.
 * - `new`: an original paragraph with no translation yet.
 * - `removed`: a translated paragraph whose original is gone.
 */
export type RowState = 'ok' | 'changed' | 'new' | 'removed'

export interface Row {
  /** Index of the original paragraph, or null for a removed one. */
  src: number | null
  /** Index of the translated paragraph, or null when there is none yet. */
  tr: number | null
  state: RowState
  /** Shiro wrote it and the writer changed it since. */
  edited: boolean
  /** Shiro wrote it and nobody changed it. */
  ai: boolean
}

/**
 * Lines the original's paragraphs up with the translation's: paragraphs whose original is
 * unchanged pair by their hash (longest common run), and what lies between pairs up in order, as
 * changed paragraphs; extra originals are new, extra translations removed.
 */
export function alignTranslation(sourceBody: string, doc: TranslationDoc | null): Row[] {
  const src = splitParagraphs(sourceBody).map((s) => paraHash(s.text))
  const from = doc?.from ?? []
  const n = src.length
  const m = from.length
  // Longest common subsequence of the hashes.
  const L: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      L[i]![j] = src[i] === from[j] ? L[i + 1]![j + 1]! + 1 : Math.max(L[i + 1]![j]!, L[i]![j + 1]!)
  const rows: Row[] = []
  const flags = (j: number) => {
    const text = doc!.paragraphs[j] ?? ''
    const ai = doc!.ai[j] ?? ''
    return { ai: !!ai && ai === paraHash(text), edited: !!ai && ai !== paraHash(text) }
  }
  let pendS: number[] = []
  let pendT: number[] = []
  const flush = () => {
    const k = Math.min(pendS.length, pendT.length)
    for (let x = 0; x < k; x++) {
      const j = pendT[x]!
      const blank = !(doc!.paragraphs[j] ?? '').trim()
      rows.push({ src: pendS[x]!, tr: j, state: blank ? 'new' : 'changed', ...flags(j) })
    }
    for (let x = k; x < pendS.length; x++)
      rows.push({ src: pendS[x]!, tr: null, state: 'new', edited: false, ai: false })
    for (let x = k; x < pendT.length; x++) {
      const j = pendT[x]!
      rows.push({ src: null, tr: j, state: 'removed', ...flags(j) })
    }
    pendS = []
    pendT = []
  }
  let i = 0
  let j = 0
  while (i < n || j < m) {
    if (i < n && j < m && src[i] === from[j]) {
      flush()
      const blank = !(doc!.paragraphs[j] ?? '').trim()
      rows.push({ src: i, tr: j, state: blank ? 'new' : 'ok', ...flags(j) })
      i++
      j++
    } else if (j < m && (i >= n || L[i]![j + 1]! >= L[i + 1]![j]!)) {
      pendT.push(j++)
    } else {
      pendS.push(i++)
    }
  }
  flush()
  return rows
}

/** What one write does to a line of the side by side view. */
export interface ParagraphWrite {
  text: string
  /** Shiro wrote it: remembered, so the writer's later changes show. */
  ai?: boolean
  /** The translation now follows the original as it is (an update, or Keep mine). */
  current?: boolean
}

/**
 * The translation rebuilt in the original's order, with `writes` (by original paragraph index)
 * applied and `drop` (translated paragraph indices) left out. Removed paragraphs not dropped stay
 * where they were.
 */
export function rebuildTranslation(
  sourceBody: string,
  doc: TranslationDoc,
  writes: ReadonlyMap<number, ParagraphWrite> = new Map(),
  drop: ReadonlySet<number> = new Set(),
): TranslationDoc {
  const src = splitParagraphs(sourceBody)
  const rows = alignTranslation(sourceBody, doc)
  const out: TranslationDoc = { ...doc, paragraphs: [], from: [], ai: [] }
  for (const r of rows) {
    if (r.src === null) {
      if (drop.has(r.tr!)) continue
      out.paragraphs.push(doc.paragraphs[r.tr!] ?? '')
      out.from.push(doc.from[r.tr!] ?? '')
      out.ai.push(doc.ai[r.tr!] ?? '')
      continue
    }
    const w = writes.get(r.src)
    const had = r.tr !== null ? (doc.paragraphs[r.tr] ?? '') : ''
    const hadFrom = r.tr !== null ? (doc.from[r.tr] ?? '') : ''
    const hadAi = r.tr !== null ? (doc.ai[r.tr] ?? '') : ''
    const now = paraHash(src[r.src]!.text)
    if (w) {
      const text = w.text.replace(/\n{2,}/g, '\n').trim()
      out.paragraphs.push(text)
      // Typed into a paragraph that had none: written against the original as it is.
      out.from.push(w.current || r.tr === null ? now : hadFrom)
      out.ai.push(w.ai ? paraHash(text) : hadAi)
    } else {
      if (r.tr === null) {
        // Not translated yet: an empty place, so its line stays.
        out.paragraphs.push('')
        out.from.push(now)
        out.ai.push('')
        continue
      }
      out.paragraphs.push(had)
      out.from.push(hadFrom)
      out.ai.push(hadAi)
    }
  }
  // Trailing empty places carry nothing.
  while (out.paragraphs.length && !out.paragraphs.at(-1) && out.from.length) {
    out.paragraphs.pop()
    out.from.pop()
    out.ai.pop()
  }
  return out
}

/** How far a scene's translation follows the original. */
export interface SceneProgress {
  /** Original paragraphs. */
  total: number
  ok: number
  changed: number
  missing: number
  removed: number
  /** Paragraphs Shiro wrote that nobody changed, and that the writer rewrote. */
  ai: number
  edited: number
  /** The original title changed since it was translated, or it has none. */
  titleStale: boolean
  /** Words in the translation. */
  words: number
}

export function sceneProgress(
  sourceBody: string,
  sourceTitle: string,
  doc: TranslationDoc | null,
): SceneProgress {
  const rows = alignTranslation(sourceBody, doc)
  const p: SceneProgress = {
    total: 0,
    ok: 0,
    changed: 0,
    missing: 0,
    removed: 0,
    ai: 0,
    edited: 0,
    titleStale: !doc?.title || doc.titleFrom !== paraHash(sourceTitle),
    words: 0,
  }
  for (const r of rows) {
    if (r.src !== null) p.total++
    if (r.state === 'ok') p.ok++
    else if (r.state === 'changed') p.changed++
    else if (r.state === 'new') p.missing++
    else p.removed++
    if (r.ai) p.ai++
    if (r.edited) p.edited++
  }
  // As the manuscript counts them: Japanese has no spaces between its words.
  for (const t of doc?.paragraphs ?? []) p.words += countWords(t)
  return p
}

export interface LanguageProgress extends Omit<SceneProgress, 'titleStale'> {
  scenes: number
  /** Scenes with at least one paragraph or title to do. */
  todo: number
  /** Scenes with no translation at all yet. */
  untouched: number
}

/** Every scene of the book in one language. */
export async function languageProgress(v: Vault, lang: BookLanguage): Promise<LanguageProgress> {
  const out: LanguageProgress = {
    total: 0,
    ok: 0,
    changed: 0,
    missing: 0,
    removed: 0,
    ai: 0,
    edited: 0,
    words: 0,
    scenes: 0,
    todo: 0,
    untouched: 0,
  }
  for (const s of v.scenes()) {
    const doc = await readTranslation(v.fs, lang, s.id)
    const p = sceneProgress(v.bodyOf(s.id), s.title, doc)
    out.scenes++
    if (!doc) out.untouched++
    if (p.changed || p.missing || p.removed || p.titleStale) out.todo++
    for (const k of [
      'total',
      'ok',
      'changed',
      'missing',
      'removed',
      'ai',
      'edited',
      'words',
    ] as const)
      out[k] += p[k]
  }
  return out
}

// ---------------------------------------------------------------- glossary

/**
 * The glossary of a language (docs/translations.md): every World entry's name, and every
 * invented-language word used in the prose, with what it becomes in that language. Unset means
 * kept as written, as names always were. Set on the entry (`translations: { fr: … }`) or the
 * lexicon word, so every book of a series shares it.
 */
export interface GlossaryTerm {
  term: string
  /** Where it comes from: an entry's kind, or `word` for a lexicon word. */
  kind: string
  entry: string
  /** The lexicon word, for a word. */
  word?: string
  /** What it becomes in each language; absent: kept. */
  values: Partial<Record<BookLanguage, string>>
}

const values = (v: unknown): Partial<Record<BookLanguage, string>> => {
  const out: Partial<Record<BookLanguage, string>> = {}
  if (!v || typeof v !== 'object') return out
  for (const [k, x] of Object.entries(v as Record<string, unknown>))
    if (isBookLanguage(k) && typeof x === 'string' && x.trim()) out[k] = x.trim()
  return out
}

export function glossary(world: World | null): GlossaryTerm[] {
  const out: GlossaryTerm[] = []
  for (const e of world?.list() ?? []) {
    if (isPageKind(e.kind)) continue
    out.push({ term: e.name, kind: e.kind, entry: e.id, values: values(e.data.translations) })
    if (e.kind === 'language')
      for (const w of readLexicon(e.data))
        if (w.loan)
          out.push({
            term: w.word,
            kind: 'word',
            entry: e.id,
            word: w.word,
            values: values(w.translations),
          })
  }
  return out.sort((a, b) => a.term.localeCompare(b.term, undefined, { sensitivity: 'base' }))
}

/** Sets (or clears, with '') what a term becomes in a language. */
export async function setGlossaryTerm(
  world: World,
  t: Pick<GlossaryTerm, 'entry' | 'word'>,
  lang: BookLanguage,
  value: string,
): Promise<void> {
  const e = world.get(t.entry)
  if (!e) return
  const put = (v: unknown) => {
    const next = { ...values(v) }
    if (value.trim()) next[lang] = value.trim()
    else delete next[lang]
    return Object.keys(next).length ? next : undefined
  }
  if (t.word) {
    const words: LexWord[] = readLexicon(e.data).map((w) => {
      if (w.word !== t.word) return w
      const tr = put(w.translations)
      const next: LexWord = { ...w }
      if (tr) next.translations = tr
      else delete next.translations
      return cleanWord(next)
    })
    await world.update(e.id, { lexicon: words })
    return
  }
  await world.update(e.id, { translations: put(e.data.translations) })
}

/** What the model is told about names in a language: kept ones, and set ones. */
export function glossaryFor(
  world: World | null,
  lang: BookLanguage,
): { keep: string[]; set: [string, string][] } {
  const keep: string[] = []
  const set: [string, string][] = []
  for (const t of glossary(world)) {
    const v = t.values[lang]
    if (v) set.push([t.term, v])
    else keep.push(t.term)
    if (!t.word) {
      const e = world?.get(t.entry) as Entry | undefined
      // Aliases follow their name when it is kept; a translated name's aliases are left to the
      // model, with the name's translation to go by.
      if (!v) keep.push(...(e?.aliases ?? []))
    }
  }
  return { keep: [...new Set(keep)].slice(0, 400), set: set.slice(0, 400) }
}

// ---------------------------------------------------------------- export

/** A file system that reads through to another, with some files in place of theirs; writes stay in memory. */
class OverlayFs implements VaultFs {
  constructor(
    private base: VaultFs,
    private over: Map<string, string>,
  ) {}
  list(dir: string) {
    return this.base.list(dir)
  }
  async read(path: string) {
    return this.over.get(path) ?? this.base.read(path)
  }
  async write(path: string, text: string) {
    this.over.set(path, text)
  }
  async exists(path: string) {
    return this.over.has(path) || this.base.exists(path)
  }
  async mkdir() {}
  async rename() {}
  async remove() {}
  readBytes(path: string) {
    return this.base.readBytes(path)
  }
  async writeBytes() {}
}

/**
 * The book as a language reads it, for export: every scene's translated paragraphs in the
 * original's order, its translated title and synopsis, the folders' and the book's titles. A
 * paragraph not translated yet comes out in the original, and is counted. Nothing is written to
 * the project: the vault returned reads through to it.
 */
export async function translatedVault(
  v: Vault,
  lang: BookLanguage,
): Promise<{ vault: Vault; untranslated: number }> {
  const over = new Map<string, string>()
  const titles = new Map<string, string>()
  let untranslated = 0
  for (const s of v.scenes()) {
    const doc = await readTranslation(v.fs, lang, s.id)
    const original = v.bodyOf(s.id)
    const paras = splitParagraphs(original).map((p) => p.text)
    const out: string[] = []
    for (const r of alignTranslation(original, doc)) {
      if (r.src === null) continue
      const text = r.tr !== null ? (doc?.paragraphs[r.tr] ?? '').trim() : ''
      if (text && r.state !== 'new') out.push(text)
      else {
        out.push(paras[r.src]!)
        untranslated++
      }
    }
    const file = parseFile(await v.fs.read(s.path))
    const data = { ...file.data }
    if (doc?.synopsis) data.synopsis = doc.synopsis
    over.set(s.path, serializeFile(data, out.length ? `${out.join('\n\n')}\n` : '', file.yaml))
    if (doc?.title) titles.set(s.id, doc.title)
  }
  const tv = await Vault.open(new OverlayFs(v.fs, over), v.project.title)
  const book = await readLanguageBook(v.fs, lang)
  const walk = (n: BinderNode) => {
    for (const c of n.children) {
      if (c.kind === 'folder') {
        const t = book.folders[c.folderId ?? c.id]?.title
        if (t) c.title = t
        walk(c)
      } else {
        const t = titles.get(c.id)
        if (t) c.title = t
      }
    }
  }
  walk(tv.manuscript)
  tv.project.title = book.title || v.project.title
  // The book's own words, quotes and tag follow the translation's language.
  ;(tv.project as { language: string }).language = lang
  delete tv.project.spelling
  return { vault: tv, untranslated }
}
