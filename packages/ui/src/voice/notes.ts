/**
 * Voice messages' recordings (docs/ai/chat-voice.md). The sound of a message the writer spoke to
 * Shiro stays on the device that recorded it, in the browser's own storage: it is never written to
 * the project, synced or sent anywhere. The conversation keeps its words, its length and the shape
 * of its sound, so a message draws the same on a device that cannot play it.
 */

export interface Recorded {
  data: Uint8Array
  /** `audio/webm`, `audio/mp4`… as the device recorded it. */
  mime: string
}

/**
 * The book a recording was made in, when it started: an encrypted book's recordings are erased
 * when the device locks (`forgetSealedRecordings`).
 */
export interface RecordedIn {
  project?: string
  sealed: boolean
}

/** As kept: recordings made before they said where have no `sealed`. */
interface Kept {
  data: Uint8Array
  mime: string
  project?: string
  sealed?: boolean
}

const DB = 'shiro-voice'
const STORE = 'notes'

/** Where there is no IndexedDB (a private window that refuses it), recordings last the session. */
const memory = new Map<string, Kept>()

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

export async function keepRecording(id: string, rec: Recorded, where: RecordedIn): Promise<void> {
  const kept: Kept = {
    data: rec.data,
    mime: rec.mime,
    ...(where.project ? { project: where.project } : {}),
    sealed: where.sealed,
  }
  memory.set(id, kept)
  await run('readwrite', (s) => s.put(kept, id))
}

/** The recording, or null on a device that never had it. */
export async function recordingOf(id: string): Promise<Recorded | null> {
  const here = memory.get(id) ?? (await run<Kept | undefined>('readonly', (s) => s.get(id)))
  return here?.data ? { data: here.data, mime: here.mime } : null
}

/**
 * The device locked its encrypted books (Lock now, sign-out): their recordings are erased here.
 * `books`: the encrypted books this device knows. A recording goes when it was made in an
 * encrypted book or in one of them. One kept before recordings said where they were made goes
 * too, once this device knows any encrypted book: it may be one of theirs, and its message keeps
 * its words and its shape, only the sound is gone.
 */
export async function forgetSealedRecordings(books: readonly string[]): Promise<void> {
  const ids = new Set(books)
  const gone = (k: Kept | undefined) =>
    !!k &&
    (k.sealed === true ||
      (!!k.project && ids.has(k.project)) ||
      (k.sealed === undefined && ids.size > 0))
  for (const [id, k] of memory) if (gone(k)) memory.delete(id)
  const d = await open()
  if (!d) return
  await new Promise<void>((resolve) => {
    try {
      const tx = d.transaction(STORE, 'readwrite')
      const r = tx.objectStore(STORE).openCursor()
      r.onsuccess = () => {
        const c = r.result
        if (!c) return
        if (gone(c.value as Kept)) c.delete()
        c.continue()
      }
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
      tx.onabort = () => resolve()
    } catch {
      resolve()
    }
  })
}

export async function dropRecordings(ids: string[]): Promise<void> {
  for (const id of ids) {
    memory.delete(id)
    await run('readwrite', (s) => s.delete(id))
  }
}

/** How many bars a voice message's waveform has. */
export const PEAKS = 36

/**
 * The shape of a recording's sound: the loudness sampled while it was made, drawn down to a few
 * bars and scaled so the loudest one is full height.
 */
export function peaksOf(levels: number[], bars = PEAKS): number[] {
  if (!levels.length) return Array.from({ length: bars }, () => 0)
  const out: number[] = []
  for (let i = 0; i < bars; i++) {
    const from = Math.floor((i * levels.length) / bars)
    const to = Math.max(from + 1, Math.floor(((i + 1) * levels.length) / bars))
    let top = 0
    for (let j = from; j < to && j < levels.length; j++) top = Math.max(top, levels[j]!)
    out.push(top)
  }
  const loudest = Math.max(...out, 0.05)
  return out.map((v) => Math.round((v / loudest) * 100) / 100)
}
