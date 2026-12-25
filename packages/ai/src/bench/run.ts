import { MemoryFs, Vault, World } from '@shiro/core'
import type { Book } from '../agent/book'
import { DEFAULT_GUARDS } from '../agent/guards'
import type { ModelHandle } from '../agent/harness'
import { priceOf } from '../agent/max'
import { countWords } from '../agent/text'
import { builtinAction } from '../actions/builtin'
import { runAction, type ActionResult } from '../actions/runner'
import type { Usage } from '../types'
import { GENRE_IDS, type BenchGenre, type BenchLang, type ChapterBrief } from './genres'
import type { VoiceText } from './texts'

/**
 * Runs the benchmark's two tracks through Shiro's own Continue action, as a writer would: what is
 * scored is Shiro and the model together. Chapter 1 drafts an empty scene from its synopsis, beats
 * and World notes, beat by beat, to the chapter's target. Continue in voice writes the next beat
 * after a passage from a novel.
 */
export type BenchTrack = 'chapter' | 'voice'
export const BENCH_TRACKS: BenchTrack[] = ['chapter', 'voice']

export interface Generation {
  track: BenchTrack
  /** The brief's or the voice text's id. */
  item: string
  genre: BenchGenre
  lang: BenchLang
  run: number
  text: string
  words: number
  ms: number
  usage: Usage
  /** Dollars at list price, when the catalogue knows the model's price. */
  usd?: number
  /** Guard findings Shiro left on the text. */
  findings: number
  error?: string
}

export const generationKey = (g: Pick<Generation, 'track' | 'item' | 'run'>) =>
  `${g.track}/${g.item}/${g.run}`

const CHAPTER = { en: 'Chapter 1', fr: 'Chapitre 1' }

const link = (name: string) => `[[${name}]]`

/** The project a writer would have set up before asking for chapter 1. */
export async function chapterBook(brief: ChapterBrief): Promise<{ book: Book; scene: string }> {
  const fs = new MemoryFs()
  const v = await Vault.create(fs, {
    title: brief.title,
    type: 'novel',
    book: { genre: GENRE_IDS[brief.genre] },
    language: brief.lang,
  })
  const ch = await v.createFolder(v.manuscript.id, CHAPTER[brief.lang])
  const scene = await v.createScene(ch.id, brief.scene)
  await fs.mkdir('World')
  const world = await World.open(fs, 'World')
  for (const e of brief.entries) {
    const made = await world.create(e.kind, e.name, e.data ?? {})
    await world.update(made.id, {}, e.body)
  }
  await v.saveScene(scene.id, '', {
    synopsis: brief.synopsis,
    beats: brief.beats,
    pov: link(brief.pov),
    cast: brief.cast.map(link),
    location: link(brief.location),
    target: brief.words,
  })
  return {
    book: { vault: v, world, book: null, cast: [{ entry: brief.pov, role: 'lead' }] },
    scene: scene.id,
  }
}

/**
 * A book holding the passage as its only scene. It has no title or author: the model writes on
 * from the words alone, and is not reminded of the novel it may have read.
 */
export async function voiceBook(t: VoiceText): Promise<{ book: Book; scene: string }> {
  const fs = new MemoryFs()
  const v = await Vault.create(fs, {
    title: t.lang === 'fr' ? 'Sans titre' : 'Untitled',
    type: 'novel',
    book: { genre: GENRE_IDS[t.genre] },
    language: t.lang,
  })
  const ch = await v.createFolder(v.manuscript.id, CHAPTER[t.lang])
  const scene = await v.createScene(ch.id, t.lang === 'fr' ? 'Scène' : 'Scene')
  await v.saveScene(scene.id, t.context, {})
  return { book: { vault: v, world: null, book: null, cast: [] }, scene: scene.id }
}

async function continueIn(
  model: ModelHandle,
  b: { book: Book; scene: string },
  lang: BenchLang,
  opts: { before: string; length: 'scene' | 'beat'; words?: number; signal?: AbortSignal },
): Promise<{ text: string; usage: Usage; findings: number }> {
  const r: ActionResult = await runAction({
    action: builtinAction('continue'),
    model: () => model,
    book: b.book,
    place: { scene: b.scene, before: opts.before, after: '' },
    locale: lang,
    skills: [],
    guards: DEFAULT_GUARDS,
    length: opts.length,
    ...(opts.words ? { words: opts.words } : {}),
    ...(opts.signal ? { signal: opts.signal } : {}),
  })
  if (r.kind !== 'write') throw new Error(`Continue answered with ${r.kind}`)
  return { text: r.variants[0] ?? '', usage: r.usage, findings: (r.findings[0] ?? []).length }
}

async function timed(
  model: ModelHandle,
  base: Omit<Generation, 'text' | 'words' | 'ms' | 'usage' | 'findings'>,
  work: () => Promise<{ text: string; usage: Usage; findings: number }>,
): Promise<Generation> {
  const start = Date.now()
  try {
    const r = await work()
    const usd = priceOf(model).unit === 'usd' ? priceOf(model).of(r.usage) : undefined
    return {
      ...base,
      text: r.text,
      words: countWords(r.text),
      ms: Date.now() - start,
      usage: r.usage,
      ...(usd !== undefined ? { usd } : {}),
      findings: r.findings,
    }
  } catch (e) {
    return {
      ...base,
      text: '',
      words: 0,
      ms: Date.now() - start,
      usage: { inputTokens: 0, outputTokens: 0 },
      findings: 0,
      error: (e as Error).message,
    }
  }
}

/** Chapter 1: the empty scene drafted from its brief, to about `brief.words` words. */
export async function runChapter(
  model: ModelHandle,
  brief: ChapterBrief,
  run: number,
  signal?: AbortSignal,
): Promise<Generation> {
  const base = {
    track: 'chapter' as const,
    item: brief.id,
    genre: brief.genre,
    lang: brief.lang,
    run,
  }
  return timed(model, base, async () =>
    continueIn(model, await chapterBook(brief), brief.lang, {
      before: '',
      length: 'scene',
      words: brief.words,
      ...(signal ? { signal } : {}),
    }),
  )
}

/** Continue in voice: the next beat after the passage, as the Write bar's Continue writes it. */
export async function runVoice(
  model: ModelHandle,
  t: VoiceText,
  run: number,
  signal?: AbortSignal,
): Promise<Generation> {
  const base = { track: 'voice' as const, item: t.id, genre: t.genre, lang: t.lang, run }
  return timed(model, base, async () =>
    continueIn(model, await voiceBook(t), t.lang, {
      before: t.context,
      length: 'beat',
      ...(signal ? { signal } : {}),
    }),
  )
}
