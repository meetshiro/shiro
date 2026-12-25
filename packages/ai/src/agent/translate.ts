import {
  LANGUAGE_NAMES,
  TYPOGRAPHY,
  alignTranslation,
  countWords as bookWords,
  emptyTranslation,
  fixQuotes,
  glossary,
  glossaryFor,
  paraHash,
  readLanguageBook,
  readTranslation,
  rebuildTranslation,
  splitParagraphs,
  writeLanguageBook,
  writeTranslation,
  type BinderNode,
  type BookLanguage,
  type ParagraphWrite,
  type TranslationDoc,
  type Vault,
} from '@shiro/core'
import { complete, type Usage } from '../types'
import { isHidden, type Book } from './book'
import { PROVENANCE_FILE } from './changes'
import { fixTypography } from './guards'
import type { ModelHandle } from './harness'
import { priceOf } from './max'
import { countWords as latinWords } from './text'

/**
 * Words as the book counts them: Hindi keeps its vowel signs inside a word, and each kana and
 * kanji is a word, so passages and budgets stay the right size. Other text keeps the count Shiro
 * has always used.
 */
const countWords = (s: string): number =>
  /[\p{sc=Deva}\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}]/u.test(s) ? bookWords(s) : latinWords(s)

/**
 * Translations (docs/translations.md): the book in another language, inside the book, paragraph
 * by paragraph. Shiro translates what is missing or changed in passages of about PASSAGE_WORDS
 * words, each paragraph behind a numbered marker so every translated paragraph lands against its
 * original. A paragraph the writer rewrote is never replaced by a batch run: it keeps its mark
 * until the writer updates it or keeps theirs. Hidden scenes are never sent. Names follow the
 * glossary: kept as written unless the World says what they become.
 */

export const PASSAGE_WORDS = 1200

export interface TranslateProgress {
  /** Scenes done of those with work in them. */
  done: number
  total: number
  /** The scene being translated. */
  scene: string | null
  usage: Usage
  cost: number
  costUnit: 'usd' | 'credits' | null
}

/** One scene's paragraphs that a run would translate: missing, and changed but not rewritten. */
export interface SceneWork {
  scene: string
  doc: TranslationDoc
  /** Original paragraph indices. */
  paragraphs: number[]
  /** The scene's title needs translating. */
  title: boolean
}

/**
 * What translating a language would take now: by default what is missing and what changed in the
 * original (paragraphs the writer rewrote wait for them); `all` redoes every paragraph Shiro wrote
 * that nobody changed, too.
 */
export async function translationWork(
  b: Book,
  lang: BookLanguage,
  o: { scenes?: string[]; changedEdited?: boolean } = {},
): Promise<SceneWork[]> {
  const out: SceneWork[] = []
  for (const s of b.vault.scenes()) {
    if (o.scenes && !o.scenes.includes(s.id)) continue
    if (isHidden(b, s.id)) continue
    const doc = (await readTranslation(b.vault.fs, lang, s.id)) ?? emptyTranslation(s.id, lang)
    const rows = alignTranslation(b.vault.bodyOf(s.id), doc)
    const paragraphs = rows
      .filter(
        (r) =>
          r.src !== null &&
          (r.state === 'new' || (r.state === 'changed' && (!r.edited || o.changedEdited))),
      )
      .map((r) => r.src!)
    const title = !!s.title && (!doc.title || doc.titleFrom !== paraHash(s.title))
    if (paragraphs.length || title) out.push({ scene: s.id, doc, paragraphs, title })
  }
  return out
}

/** Words to translate, and a rough cost before starting: output about the size of the input. */
export async function translationEstimate(b: Book, m: ModelHandle, lang: BookLanguage) {
  const work = await translationWork(b, lang)
  let words = 0
  for (const w of work) {
    const paras = splitParagraphs(b.vault.bodyOf(w.scene))
    for (const i of w.paragraphs) words += countWords(paras[i]?.text ?? '')
  }
  const tokens = Math.ceil(words * 1.4)
  const usage = { inputTokens: tokens + 900 * work.length, outputTokens: tokens }
  const p = priceOf(m)
  return { words, scenes: work.length, usage, cost: p.of(usage), costUnit: p.unit }
}

function json<T>(text: string): T | null {
  try {
    const m = /\{[\s\S]*\}/.exec(text.replace(/^```(?:json)?|```$/g, ''))
    return m ? (JSON.parse(m[0]) as T) : null
  } catch {
    return null
  }
}

/** Fixes typography the model may have left: straight quotes, French spacing, Japanese 「」. */
export function settleTypography(text: string, lang: BookLanguage): string {
  if (
    lang === 'en' ||
    lang === 'fr' ||
    lang === 'de' ||
    lang === 'es' ||
    lang === 'hi' ||
    lang === 'ja'
  )
    return fixTypography(text, lang)
  return fixQuotes(text, lang).replace(/\.\.\./g, '…')
}

function nameRules(b: Book, lang: BookLanguage): string {
  const g = glossaryFor(b.world, lang)
  const lines: string[] = []
  if (g.keep.length) lines.push(`Keep these names as they are: ${g.keep.join(', ')}.`)
  if (g.set.length)
    lines.push(
      `Always translate these terms this way: ${g.set.map(([a, x]) => `${a} → ${x}`).join('; ')}.`,
    )
  return lines.join('\n')
}

function systemFor(b: Book, lang: BookLanguage): string {
  const from = LANGUAGE_NAMES[b.vault.project.language]
  const to = LANGUAGE_NAMES[lang]
  return [
    `You translate fiction from ${from} into ${to} for its author. Keep the voice, tense, point of view, paragraphing and Markdown (emphasis, scene breaks, footnotes) exactly. Translate everything, add nothing, explain nothing.`,
    `${to} typography: ${TYPOGRAPHY[lang].rules}`,
    nameRules(b, lang),
    'Each paragraph comes after a marker line such as [[3]]. Answer with the same marker lines, each followed by its translated paragraph, and nothing else.',
  ]
    .filter(Boolean)
    .join('\n')
}

/** Splits a reply into paragraphs by marker. Null when a marker is missing. */
export function readMarked(text: string, ids: number[]): Map<number, string> | null {
  const out = new Map<number, string>()
  const re = /^\s*\[\[(\d+)\]\]\s*$/gm
  const hits: { id: number; at: number; end: number }[] = []
  for (let m = re.exec(text); m; m = re.exec(text))
    hits.push({ id: Number(m[1]), at: m.index, end: m.index + m[0].length })
  for (let k = 0; k < hits.length; k++) {
    const h = hits[k]!
    const body = text.slice(h.end, hits[k + 1]?.at ?? text.length).trim()
    if (ids.includes(h.id) && body) out.set(h.id, body.replace(/\n{2,}/g, '\n'))
  }
  return ids.every((id) => out.has(id)) ? out : null
}

/** Groups paragraph indices into passages of about `size` words, in order. */
export function passageGroups(paras: string[], ids: number[], size = PASSAGE_WORDS): number[][] {
  const out: number[][] = []
  let cur: number[] = []
  let n = 0
  for (const i of ids) {
    const w = countWords(paras[i] ?? '')
    // A gap between paragraphs starts a new passage, so each passage reads as one piece.
    const gap = cur.length && i !== cur[cur.length - 1]! + 1
    if (cur.length && (n + w > size || gap)) {
      out.push(cur)
      cur = []
      n = 0
    }
    cur.push(i)
    n += w
  }
  if (cur.length) out.push(cur)
  return out
}

interface Ctx {
  m: ModelHandle
  b: Book
  lang: BookLanguage
  system: string
  usage: Usage
  signal?: AbortSignal
}

async function ask(c: Ctx, text: string, maxWords: number): Promise<string> {
  const res = await complete(
    c.m.adapter,
    {
      model: c.m.id,
      system: [{ text: c.system }],
      messages: [{ role: 'user', content: [{ type: 'text', text }] }],
      temperature: 0.3,
      maxTokens: Math.max(1000, Math.ceil(maxWords * 3)),
    },
    c.signal,
  )
  c.usage.inputTokens += res.usage.inputTokens
  c.usage.outputTokens += res.usage.outputTokens
  return res.text
}

/** Translates some paragraphs of a scene, with the translated paragraph before for continuity. */
async function translateGroup(
  c: Ctx,
  paras: string[],
  group: number[],
  before: string,
): Promise<Map<number, string>> {
  const marked = group.map((i) => `[[${i + 1}]]\n${paras[i]}`).join('\n\n')
  const words = group.reduce((n, i) => n + countWords(paras[i] ?? ''), 0)
  const prompt = before
    ? `The paragraph before, already translated, for continuity:\n\n${before}\n\nTranslate:\n\n${marked}`
    : `Translate:\n\n${marked}`
  const got = readMarked(
    await ask(c, prompt, words),
    group.map((i) => i + 1),
  )
  if (got) return new Map([...got].map(([k, v]) => [k - 1, settleTypography(v, c.lang)]))
  // The markers did not come back whole: one paragraph at a time, which cannot go astray.
  const out = new Map<number, string>()
  for (const i of group) {
    if (c.signal?.aborted) break
    const one = await ask(c, `Translate:\n\n[[1]]\n${paras[i]}`, countWords(paras[i] ?? ''))
    const t = readMarked(one, [1])?.get(1) ?? one.replace(/^\s*\[\[1\]\]\s*/m, '').trim()
    if (t) out.set(i, settleTypography(t, c.lang))
  }
  return out
}

/** Titles and synopses of scenes, folders and the book, where the original's changed or none is set. */
export async function translateTitles(
  m: ModelHandle,
  b: Book,
  lang: BookLanguage,
  signal?: AbortSignal,
  usage: Usage = { inputTokens: 0, outputTokens: 0 },
): Promise<void> {
  const book = await readLanguageBook(b.vault.fs, lang)
  const items: Record<string, string> = {}
  const synopses: Record<string, string> = {}
  const docs = new Map<string, TranslationDoc>()
  if (!book.title || book.titleFrom !== paraHash(b.vault.project.title))
    items.project = b.vault.project.title
  const walk = async (ns: BinderNode[]) => {
    for (const n of ns) {
      if (n.kind === 'folder') {
        const id = n.folderId ?? n.id
        const had = book.folders[id]
        if (n.title && (!had || had.from !== paraHash(n.title))) items[`f:${id}`] = n.title
        await walk(n.children)
        continue
      }
      // A scene hidden from Shiro keeps its own title and synopsis: neither is sent.
      if (n.kind !== 'scene' || isHidden(b, n.id)) continue
      const doc = (await readTranslation(b.vault.fs, lang, n.id)) ?? emptyTranslation(n.id, lang)
      if (n.title && (!doc.title || doc.titleFrom !== paraHash(n.title))) {
        items[`s:${n.id}`] = n.title
        const syn = n.meta.synopsis
        if (typeof syn === 'string' && syn.trim()) synopses[`s:${n.id}`] = syn
        docs.set(n.id, doc)
      }
    }
  }
  await walk(b.vault.manuscript.children)
  if (!Object.keys(items).length) return
  const res = await complete(
    m.adapter,
    {
      model: m.id,
      system: [{ text: 'You translate fiction for its author. Answer with JSON only.' }],
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: [
                `Translate these book, chapter and scene titles and synopses into ${LANGUAGE_NAMES[lang]}.`,
                nameRules(b, lang),
                'Keep the keys. Answer as {"titles": {...}, "synopses": {...}}.',
                JSON.stringify({ titles: items, synopses }),
              ]
                .filter(Boolean)
                .join('\n\n'),
            },
          ],
        },
      ],
      temperature: 0.3,
      maxTokens: 4000,
    },
    signal,
  )
  usage.inputTokens += res.usage.inputTokens
  usage.outputTokens += res.usage.outputTokens
  const out = json<{ titles?: Record<string, unknown>; synopses?: Record<string, unknown> }>(
    res.text,
  )
  const pick = (got: Record<string, unknown> | undefined, k: string) => {
    const t = got?.[k]
    return typeof t === 'string' && t.trim() ? settleTypography(t.trim(), lang) : null
  }
  for (const k of Object.keys(items)) {
    const t = pick(out?.titles, k)
    if (!t) continue
    if (k === 'project') {
      book.title = t
      book.titleFrom = paraHash(items[k]!)
    } else if (k.startsWith('f:')) {
      book.folders[k.slice(2)] = { title: t, from: paraHash(items[k]!) }
    } else {
      const id = k.slice(2)
      const doc = docs.get(id)!
      doc.title = t
      doc.titleFrom = paraHash(items[k]!)
      const syn = pick(out?.synopses, k)
      if (syn) doc.synopsis = syn
      // Fresh from the file: a scene's paragraphs may have been saved since it was read.
      const now = (await readTranslation(b.vault.fs, lang, id)) ?? doc
      await writeTranslation(b.vault.fs, {
        ...now,
        title: doc.title,
        titleFrom: doc.titleFrom,
        ...(doc.synopsis ? { synopsis: doc.synopsis } : {}),
      })
    }
  }
  await writeLanguageBook(b.vault.fs, lang, book)
}

/**
 * Translates what is missing or changed in a language, scene by scene in manuscript order. Stops
 * between passages when `signal` aborts; what is done stays done.
 */
export async function translateInto(
  m: ModelHandle,
  b: Book,
  lang: BookLanguage,
  o: {
    onProgress?: (p: TranslateProgress) => void
    signal?: AbortSignal
    scenes?: string[]
    /** Paragraphs of these scenes only, by original index (one paragraph's Update). */
    only?: number[]
    /** Also changed paragraphs the writer rewrote (an Update the writer asked for). */
    changedEdited?: boolean
  } = {},
): Promise<TranslateProgress> {
  const price = priceOf(m)
  const c: Ctx = {
    m,
    b,
    lang,
    system: systemFor(b, lang),
    usage: { inputTokens: 0, outputTokens: 0 },
    ...(o.signal ? { signal: o.signal } : {}),
  }
  const work = await translationWork(b, lang, {
    ...(o.scenes ? { scenes: o.scenes } : {}),
    ...(o.changedEdited || o.only ? { changedEdited: true } : {}),
  })
  let done = 0
  const progress = (scene: string | null): TranslateProgress => ({
    done,
    total: work.length,
    scene,
    usage: { ...c.usage },
    cost: price.of(c.usage),
    costUnit: price.unit,
  })
  if (!o.only && work.some((w) => w.title)) {
    o.onProgress?.(progress(null))
    await translateTitles(m, b, lang, o.signal, c.usage)
  }
  for (const w of work) {
    if (o.signal?.aborted) break
    o.onProgress?.(progress(w.scene))
    const body = b.vault.bodyOf(w.scene)
    const paras = splitParagraphs(body).map((p) => p.text)
    const ids = o.only ? w.paragraphs.filter((i) => o.only!.includes(i)) : w.paragraphs
    for (const group of passageGroups(paras, ids)) {
      if (o.signal?.aborted) break
      // The translated paragraph before the passage, as it stands now.
      const doc = (await readTranslation(b.vault.fs, lang, w.scene)) ?? w.doc
      const rows = alignTranslation(body, doc)
      const prev = rows.find((r) => r.src === group[0]! - 1)
      const before = prev?.tr != null ? (doc.paragraphs[prev.tr] ?? '') : ''
      const got = await translateGroup(c, paras, group, before)
      if (!got.size) continue
      const writes = new Map<number, ParagraphWrite>(
        [...got].map(([i, text]) => [i, { text, ai: true, current: true }]),
      )
      // Read again just before writing: the writer may have typed in this scene meanwhile.
      const fresh = (await readTranslation(b.vault.fs, lang, w.scene)) ?? doc
      await writeTranslation(b.vault.fs, {
        ...rebuildTranslation(body, fresh, writes),
        model: m.name,
      })
      for (const [i, text] of got) await logGenerated(b.vault, w.scene, lang, i, text, m.name)
    }
    done++
  }
  const last = progress(null)
  o.onProgress?.(last)
  return last
}

/**
 * Suggestions for glossary terms with nothing set: what each name or word should become, or the
 * name itself where it should be kept. Nothing is saved; the writer picks.
 */
export async function suggestGlossary(
  m: ModelHandle,
  b: Book,
  lang: BookLanguage,
  signal?: AbortSignal,
): Promise<Record<string, string>> {
  const terms = glossary(b.world).filter((t) => !t.values[lang] && t.kind !== 'character')
  if (!terms.length) return {}
  const res = await complete(
    m.adapter,
    {
      model: m.id,
      system: [
        { text: 'You help an author prepare a translation of their novel. Answer with JSON only.' },
      ],
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: [
                `The book is written in ${LANGUAGE_NAMES[b.vault.project.language]} and is being translated into ${LANGUAGE_NAMES[lang]}.`,
                'For each name or invented word below, say what it should become in the translation. A descriptive place or thing name usually translates; a personal name or an invented word usually stays as it is (answer it unchanged).',
                'Answer as {"term": "translation", ...} with every term as a key.',
                JSON.stringify(terms.map((t) => ({ term: t.term, kind: t.kind }))),
              ].join('\n\n'),
            },
          ],
        },
      ],
      temperature: 0.2,
      maxTokens: 3000,
    },
    signal,
  )
  const out = json<Record<string, unknown>>(res.text) ?? {}
  const keep = new Set(terms.map((t) => t.term))
  return Object.fromEntries(
    Object.entries(out).filter(
      (e): e is [string, string] => keep.has(e[0]) && typeof e[1] === 'string' && !!e[1].trim(),
    ),
  )
}

/**
 * Translated text in the provenance log, marked with its language so the original's AI use
 * report leaves it out.
 */
async function logGenerated(
  v: Vault,
  scene: string,
  lang: BookLanguage,
  paragraph: number,
  text: string,
  model: string,
) {
  const line = JSON.stringify({
    at: new Date().toISOString(),
    scene,
    lang,
    origin: 'generated',
    words: countWords(text),
    text,
    model,
    skills: ['translate'],
    change: `translate-${lang}-${scene}-${paragraph}`,
  })
  const prev = (await v.fs.exists(PROVENANCE_FILE)) ? await v.fs.read(PROVENANCE_FILE) : ''
  await v.fs.write(PROVENANCE_FILE, `${prev}${line}\n`)
  await v.recordAiWords(countWords(text))
}
