/**
 * What a device keeps of its cloud books for when it is offline (docs/sync/offline.md): which
 * books have a copy here, when each last reached Shiro Cloud, what waits to go, their files kept on
 * disk, and the shell's own help where it has some (the iPhone app's network watch and its copy of
 * unsent changes outside the webview's storage).
 */

/** Whether Shiro Cloud can be reached: `away` is a network that does not lead to it (a hotel's
 *  sign-in page, Shiro Cloud down). */
export type Reach = 'online' | 'offline' | 'away'

/** What the shell says of the phone's network (iOS's path monitor). */
export interface NetworkState {
  online: boolean
  /** Cellular, a personal hotspot, or Low Data Mode: large downloads wait for Wi-Fi. */
  metered: boolean
}

/** A shell that watches the network itself: the iPhone app. */
export interface NetworkWatch {
  /** Calls `heard` with the state now, then with each change. Returns what stops listening. */
  watch(heard: (n: NetworkState) => void): () => void
}

/**
 * Unsent changes kept by the shell in the app's own folder (the iPhone app), beside the webview's
 * storage: the system may clear a webview's data when the phone runs out of room, and those
 * changes may be the only copy. Each document's updates, in the order written; cleared once Shiro
 * Cloud has them all.
 */
export interface UnsentMirror {
  append(doc: string, update: Uint8Array): Promise<void>
  read(doc: string): Promise<Uint8Array[]>
  clear(doc: string): Promise<void>
}

/** A cloud book as this device holds it. */
export interface DeviceBook {
  /** Since when a copy is on this device. */
  since?: number
  /** Downloaded by hand (Settings › Offline): kept up to date whenever the app is online. */
  kept?: boolean
  /** When Shiro Cloud last had everything this device wrote in it. */
  sent?: number
  /** When the first change not sent yet was made, while some wait. */
  waiting?: number
  /** The texts changed since then, by path (at most CHANGED_MAX). */
  changed?: string[]
  /** What the copy takes on this device, as last measured. */
  bytes?: number
  /** When the copy was last brought up to date with Shiro Cloud. */
  fresh?: number
}

/** Whether files (pictures, PDFs) of a downloaded book come over any network, or Wi-Fi only. */
export type FilesOver = 'wifi' | 'always'

/** At most this many changed texts are named per book. */
export const CHANGED_MAX = 50

const BOOKS = 'shiro.deviceBooks'
const FILES_OVER = 'shiro.offline.files'

function load<T>(key: string): T | null {
  try {
    const v = globalThis.localStorage?.getItem(key)
    return v ? (JSON.parse(v) as T) : null
  } catch {
    return null
  }
}
function keep(key: string, value: unknown) {
  try {
    if (value === null) globalThis.localStorage?.removeItem(key)
    else globalThis.localStorage?.setItem(key, JSON.stringify(value))
  } catch {
    // Storage may be blocked; the app still works this session.
  }
}

/** Every account's books on this device, by account then book. */
export type DeviceBooks = Record<string, Record<string, DeviceBook>>

export const loadDeviceBooks = (): DeviceBooks => load<DeviceBooks>(BOOKS) ?? {}
export const keepDeviceBooks = (all: DeviceBooks) => keep(BOOKS, all)
export const loadFilesOver = (): FilesOver =>
  load<string>(FILES_OVER) === 'always' ? 'always' : 'wifi'
export const keepFilesOver = (v: FilesOver) => keep(FILES_OVER, v === 'wifi' ? null : v)

/** Whether a path names a scene of the book (Manuscript/…/*.md). */
export const isScenePath = (path: string) => path.startsWith('Manuscript/') && path.endsWith('.md')

/** A changed text's path added to a book's list, newest last, each once, at most CHANGED_MAX. */
export function noteChanged(list: string[] | undefined, paths: Iterable<string>): string[] {
  const out = [...(list ?? [])]
  for (const p of paths) {
    const at = out.indexOf(p)
    if (at >= 0) out.splice(at, 1)
    out.push(p)
  }
  return out.slice(-CHANGED_MAX)
}

/** What waits to be sent, in words: scenes apart from the rest. */
export function changedCounts(changed: string[] | undefined): { scenes: number; other: number } {
  // The book's own bookkeeping (.shiro/: order, stats, settings) is not a change the writer made.
  const all = (changed ?? []).filter((p) => !p.startsWith('.shiro/'))
  const scenes = all.filter(isScenePath).length
  return { scenes, other: all.length - scenes }
}

/** A shell's network watch, or the browser's own events (which say less: no metered network). */
export function browserNetwork(): NetworkWatch {
  return {
    watch(heard) {
      if (typeof window === 'undefined') return () => {}
      const say = () => heard({ online: navigator.onLine, metered: false })
      window.addEventListener('online', say)
      window.addEventListener('offline', say)
      return () => {
        window.removeEventListener('online', say)
        window.removeEventListener('offline', say)
      }
    },
  }
}

/**
 * Asks Shiro Cloud whether it answers, at `/v1/health`, which needs no account. It sits under
 * `/v1` so the API's CORS lets the app read the answer: the webview (`tauri://localhost`) and the
 * web app (app.meetshiro.com) both call from another origin, and a bare `/health` sends no CORS
 * headers, so the webview reported every working network as "doesn't reach Shiro Cloud".
 * Over HTTPS a sign-in page in the way cannot answer as Shiro Cloud: the request fails instead.
 * So any answer the browser lets through, short of a server error, means Shiro Cloud is there,
 * even 401 or 404 from a server that has no `/v1/health` yet.
 */
export async function pingCloud(base: string, f: typeof fetch, ms = 6000): Promise<boolean> {
  const stop = new AbortController()
  const timer = setTimeout(() => stop.abort(), ms)
  try {
    const r = await f(`${base.replace(/\/+$/, '')}/v1/health`, {
      signal: stop.signal,
      cache: 'no-store',
    })
    return r.status < 500
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

/** How long to wait before asking Shiro Cloud again while it does not answer. */
export const PING_BACKOFF_MS = [5_000, 15_000, 30_000, 60_000]
export const pingDelay = (tries: number) =>
  PING_BACKOFF_MS[Math.min(tries, PING_BACKOFF_MS.length - 1)]!

/**
 * Collects a document's unsent updates for the shell's mirror: merged and written about once a
 * second, at once when the app is left, and forgotten once Shiro Cloud has them.
 */
export class MirrorBuffer {
  private pending = new Map<string, Uint8Array[]>()
  private timer: ReturnType<typeof setTimeout> | null = null
  private writing: Promise<void> = Promise.resolve()

  constructor(
    private mirror: UnsentMirror,
    private merge: (updates: Uint8Array[]) => Uint8Array,
    private delay = 1000,
  ) {}

  add(doc: string, update: Uint8Array) {
    const list = this.pending.get(doc) ?? []
    list.push(update)
    this.pending.set(doc, list)
    this.timer ??= setTimeout(() => void this.flush(), this.delay)
  }

  /** Writes what waits now. Resolves once it is in the shell's folder. */
  flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    const batch = [...this.pending]
    this.pending.clear()
    for (const [doc, updates] of batch) {
      const one = updates.length === 1 ? updates[0]! : this.merge(updates)
      this.writing = this.writing.then(() => this.mirror.append(doc, one).catch(() => undefined))
    }
    return this.writing
  }

  /** Shiro Cloud has everything of `doc`: what waits for it here and in the shell goes. */
  clear(doc: string): Promise<void> {
    this.pending.delete(doc)
    this.writing = this.writing.then(() => this.mirror.clear(doc).catch(() => undefined))
    return this.writing
  }

  read(doc: string): Promise<Uint8Array[]> {
    return this.writing.then(() => this.mirror.read(doc).catch(() => []))
  }
}

/** Where a device keeps the files of its cloud books (pictures, PDFs), by content hash. */
export interface FileCache {
  get(hash: string): Promise<Uint8Array | null>
  put(hash: string, data: Uint8Array): Promise<void>
  has(hash: string): Promise<boolean>
  /** How many files, and their bytes. */
  size(): Promise<{ files: number; bytes: number }>
  /** Forgets every file: the book left this device. */
  clear(): Promise<void>
}

export class MemoryFileCache implements FileCache {
  readonly items = new Map<string, Uint8Array>()
  async get(hash: string) {
    return this.items.get(hash) ?? null
  }
  async put(hash: string, data: Uint8Array) {
    this.items.set(hash, data)
  }
  async has(hash: string) {
    return this.items.has(hash)
  }
  async size() {
    let bytes = 0
    for (const d of this.items.values()) bytes += d.byteLength
    return { files: this.items.size, bytes }
  }
  async clear() {
    this.items.clear()
  }
}

const FILES_DB = 'shiro-files'
const FILES_STORE = 'files'
let opening: Promise<IDBDatabase> | null = null
function filesDb(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open(FILES_DB, 1)
    r.onupgradeneeded = () => r.result.createObjectStore(FILES_STORE)
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  }).catch((e) => {
    opening = null
    throw e
  })
  return opening
}
function done<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}

/** One book's files (or the inbox's) under `scope` in the app's IndexedDB. */
export class IndexedDbFileCache implements FileCache {
  constructor(private scope: string) {}
  private range() {
    return IDBKeyRange.bound(`${this.scope}/`, `${this.scope}/\uffff`)
  }
  private async store(mode: IDBTransactionMode) {
    return (await filesDb()).transaction(FILES_STORE, mode).objectStore(FILES_STORE)
  }
  async get(hash: string) {
    const v = await done((await this.store('readonly')).get(`${this.scope}/${hash}`))
    return v instanceof Uint8Array ? v : v ? new Uint8Array(v as ArrayBuffer) : null
  }
  async put(hash: string, data: Uint8Array) {
    const tx = (await filesDb()).transaction(FILES_STORE, 'readwrite')
    tx.objectStore(FILES_STORE).put(data, `${this.scope}/${hash}`)
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
  }
  async has(hash: string) {
    const n = await done((await this.store('readonly')).count(`${this.scope}/${hash}`))
    return n > 0
  }
  async size() {
    const values = await done((await this.store('readonly')).getAll(this.range()))
    let bytes = 0
    for (const v of values) bytes += (v as Uint8Array).byteLength ?? 0
    return { files: values.length, bytes }
  }
  async clear() {
    await done((await this.store('readwrite')).delete(this.range()))
  }
}
