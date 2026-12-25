import type { Generated } from '@shiro/ai'
import type { MediaTry } from './stores/media'

/**
 * With AI's covers, kept on this device for the book being set up (docs/start-with-ai, "The
 * cover"): a picture fetched once is not made and paid again when the book is opened again. Kept
 * until the setting up ends or the book is removed. An encrypted book's stay in memory only, for
 * the session: what was made from its notes never sits on the disk in the clear.
 */

/** A card's picture as kept: the try, its bytes, and the words it was made from. */
export interface KeptCover {
  /** The card's idea when the picture was made: words changed since make it again. */
  idea: string
  try: MediaTry & { generated: Generated }
  data: ArrayBuffer
  type: string
}
type Kept = Record<string, KeptCover>

const DB = 'shiro-covers'
const STORE = 'covers'

/**
 * This session's, by book: where the device keeps nothing (a private window, a sealed book). Read
 * from the device once, and changed in place, so pictures landing together are all kept.
 */
const memory = new Map<string, Promise<Kept>>()

let db: Promise<IDBDatabase | null> | null = null
function open(): Promise<IDBDatabase | null> {
  return (db ??= new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') return resolve(null)
    try {
      const r = indexedDB.open(DB, 1)
      r.onupgradeneeded = () => r.result.createObjectStore(STORE)
      r.onsuccess = () => resolve(r.result)
      r.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  }))
}
async function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) {
  const d = await open()
  if (!d) return undefined
  return new Promise<T | undefined>((resolve) => {
    try {
      const r = f(d.transaction(STORE, mode).objectStore(STORE))
      r.onsuccess = () => resolve(r.result)
      r.onerror = () => resolve(undefined)
    } catch {
      resolve(undefined)
    }
  })
}

/** The pictures kept for a book, by card. */
export function keptCovers(book: string): Promise<Kept> {
  let here = memory.get(book)
  if (!here) {
    here = run<Kept | undefined>('readonly', (s) => s.get(book)).then((k) => k ?? {})
    memory.set(book, here)
  }
  return here
}

/** Writes the book's pictures to the device; a sealed book's go from it, if an earlier copy was. */
async function store(book: string, kept: Kept, sealed: boolean) {
  if (sealed) await run('readwrite', (s) => s.delete(book))
  else await run('readwrite', (s) => s.put({ ...kept }, book))
}

/** Keeps a card's picture for the book, in place of the one it had. */
export async function keepCover(book: string, key: string, c: KeptCover, sealed: boolean) {
  const kept = await keptCovers(book)
  kept[key] = c
  await store(book, kept, sealed)
}

/** Lets go of a card's picture: its words gone. */
export async function forgetCover(book: string, key: string, sealed: boolean) {
  const kept = await keptCovers(book)
  delete kept[key]
  await store(book, kept, sealed)
}

/** Lets go of a book's pictures: its setting up ended, or the book was removed. */
export async function forgetCoverPictures(book: string) {
  memory.delete(book)
  await run('readwrite', (s) => s.delete(book))
}
