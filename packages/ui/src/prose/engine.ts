import {
  plainProse,
  ProseAnalyzer,
  ProseBook,
  proseCounts,
  type ProseCounts,
  type ProseLang,
  type ProseReport,
  type ProseSettings,
  type ProseTagger,
  type ProseWordRanks,
} from '@shiro/core'

/** What the report needs besides the text. */
export interface ProseAsk {
  lang: ProseLang
  settings: ProseSettings
  dismissed: string[]
  /** Words the book knows (its Notebook's names and terms), never rare. */
  known: string[]
  /** The scenes before the text, in reading order: acronyms spelled out there are known. */
  before: string[]
}

export type ProseRequest =
  | { type: 'book'; lang: ProseLang; scenes: Record<string, string | null> }
  | ({ type: 'analyze'; text: string } & ProseAsk)

/** Each scene sent, with its counts for the reading grade (null once gone). */
export type SceneCounts = Record<string, ProseCounts | null>

/**
 * Where the prose report is counted: a worker, so a long book never holds up typing. It keeps
 * the book's word counts, sent scene by scene as they change, and the paragraphs it has read.
 */
export interface ProseEngine {
  /** Scenes changed (their Markdown) or gone (null): their counts come back, for the Board. */
  book(lang: ProseLang, scenes: Record<string, string | null>): Promise<SceneCounts>
  analyze(text: string, ask: ProseAsk): Promise<ProseReport>
  dispose(): void
}

/**
 * The engine's own state, the same in the worker and on the main thread. The tagger reads parts
 * of speech (English), and the word ranks tell rare words; only the worker loads them, so the
 * main bundle stays as it is.
 */
export function proseHandler(
  tagger: ProseTagger | null = null,
  ranks: ((lang: ProseLang) => ProseWordRanks) | null = null,
) {
  const analyzer = new ProseAnalyzer()
  let book: ProseBook | null = null
  return async (req: ProseRequest): Promise<ProseReport | SceneCounts> => {
    if (req.type === 'book') {
      if (book?.lang !== req.lang) book = new ProseBook(req.lang)
      const counts: SceneCounts = {}
      for (const [id, md] of Object.entries(req.scenes)) {
        const text = md === null ? null : plainProse(md)
        book.set(id, text)
        counts[id] = text === null ? null : proseCounts(text, req.lang)
      }
      return counts
    }
    return analyzer.analyze(req.text, {
      lang: req.lang,
      settings: req.settings,
      baseline: book?.lang === req.lang ? book.baseline : null,
      dismissed: new Set(req.dismissed),
      known: req.known,
      explained: book?.lang === req.lang ? book.explainedIn(req.before) : [],
      tagger,
      ranks: ranks?.(req.lang) ?? null,
    })
  }
}

class WorkerEngine implements ProseEngine {
  private worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  private next = 0
  private waiting = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>()

  constructor() {
    this.worker.onmessage = (e: MessageEvent<{ id: number; result?: unknown; error?: string }>) => {
      const w = this.waiting.get(e.data.id)
      this.waiting.delete(e.data.id)
      if (e.data.error !== undefined) w?.reject(new Error(e.data.error))
      else w?.resolve(e.data.result)
    }
  }
  private send(req: ProseRequest): Promise<unknown> {
    const id = this.next++
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject })
      this.worker.postMessage({ ...req, id })
    })
  }
  book(lang: ProseLang, scenes: Record<string, string | null>) {
    return this.send({ type: 'book', lang, scenes }) as Promise<SceneCounts>
  }
  analyze(text: string, ask: ProseAsk) {
    return this.send({ type: 'analyze', text, ...ask }) as Promise<ProseReport>
  }
  dispose() {
    this.worker.terminate()
    for (const w of this.waiting.values()) w.reject(new Error('stopped'))
    this.waiting.clear()
  }
}

/** On the main thread, where there are no workers (tests). */
class InlineEngine implements ProseEngine {
  private handle = proseHandler()
  async book(lang: ProseLang, scenes: Record<string, string | null>) {
    return (await this.handle({ type: 'book', lang, scenes })) as SceneCounts
  }
  async analyze(text: string, ask: ProseAsk) {
    return (await this.handle({ type: 'analyze', text, ...ask })) as ProseReport
  }
  dispose() {}
}

export function proseEngine(): ProseEngine {
  return typeof Worker === 'undefined' ? new InlineEngine() : new WorkerEngine()
}
