import { newId } from '../vault/ids'
import type { SeriesFile } from './series'

/**
 * Series threads (spec section 8, Series): mysteries, promises and relationships tracked across
 * books, with the scene that opens each and the scene that pays it off. They live in the series
 * file, so every book sees them and the next book starts with the open ones.
 */

export type ThreadKind = 'mystery' | 'promise' | 'relationship'
export const THREAD_KINDS: readonly ThreadKind[] = ['mystery', 'promise', 'relationship']

export interface SceneRef {
  /** The book's number in the series, from 1. */
  book: number
  scene: string
  /** The scene's title when the ref was made, so other books need not be opened to show it. */
  title: string
}

export interface Thread {
  id: string
  name: string
  kind: ThreadKind
  opened: SceneRef
  paid?: SceneRef
  note?: string
  /** Found by Shiro and not yet accepted. */
  proposed?: boolean
  /** The sentence Shiro found it in, for a proposal. */
  quote?: string
  /** A payoff Shiro found and the writer has not accepted yet. */
  payoff?: SceneRef & { quote?: string }
}

function ref(v: unknown): SceneRef | null {
  if (!v || typeof v !== 'object') return null
  const r = v as Record<string, unknown>
  if (typeof r.book !== 'number' || typeof r.scene !== 'string') return null
  return { book: r.book, scene: r.scene, title: typeof r.title === 'string' ? r.title : '' }
}

export function readThreads(file: Pick<SeriesFile, 'threads'> | null | undefined): Thread[] {
  const list = file?.threads
  if (!Array.isArray(list)) return []
  const out: Thread[] = []
  for (const x of list) {
    if (!x || typeof x !== 'object') continue
    const t = x as Record<string, unknown>
    const opened = ref(t.opened)
    if (typeof t.name !== 'string' || !t.name.trim() || !opened) continue
    const paid = ref(t.paid)
    const payoff = ref(t.payoff)
    out.push({
      id: typeof t.id === 'string' && t.id ? t.id : newId(),
      name: t.name,
      kind: (THREAD_KINDS as readonly string[]).includes(t.kind as string)
        ? (t.kind as ThreadKind)
        : 'mystery',
      opened,
      ...(paid ? { paid } : {}),
      ...(typeof t.note === 'string' && t.note ? { note: t.note } : {}),
      ...(t.proposed === true ? { proposed: true } : {}),
      ...(typeof t.quote === 'string' && t.quote ? { quote: t.quote } : {}),
      ...(payoff && !paid
        ? {
            payoff: {
              ...payoff,
              ...(typeof (t.payoff as { quote?: unknown }).quote === 'string'
                ? { quote: (t.payoff as { quote: string }).quote }
                : {}),
            },
          }
        : {}),
    })
  }
  return out
}

export function newThread(
  name: string,
  kind: ThreadKind,
  opened: SceneRef,
  extra: Partial<Thread> = {},
): Thread {
  return { id: newId(), name: name.trim(), kind, opened, ...extra }
}

export type ThreadState = 'before' | 'opened' | 'running' | 'paid' | 'opened-paid' | 'after'

/** Where a thread stands in a book: not yet opened, opened there, still running, or paid off. */
export function threadState(t: Thread, book: number): ThreadState {
  const end = t.paid?.book ?? Infinity
  if (book < t.opened.book) return 'before'
  if (book > end) return 'after'
  if (book === t.opened.book) return book === end ? 'opened-paid' : 'opened'
  return book === end ? 'paid' : 'running'
}

/** Accepted threads still open at the end of a book. */
export function openAtEnd(threads: Thread[], book: number): Thread[] {
  return threads.filter(
    (t) => !t.proposed && t.opened.book <= book && (!t.paid || t.paid.book > book),
  )
}

/** Keeps the scene titles in refs to this book in step with the binder. */
export function retitle(threads: Thread[], book: number, titles: Map<string, string>): Thread[] {
  const fix = (r: SceneRef) =>
    r.book === book && titles.has(r.scene) && titles.get(r.scene) !== r.title
      ? { ...r, title: titles.get(r.scene)! }
      : r
  return threads.map((t) => ({
    ...t,
    opened: fix(t.opened),
    ...(t.paid ? { paid: fix(t.paid) } : {}),
  }))
}
