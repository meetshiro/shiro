import { CLOUD_FILE_MAX_BYTES, CloudError, type BlobStore } from '@shiro/core'
import type { FileCache } from './offline'

/**
 * Files waiting to upload, kept on the device (IndexedDB) until Shiro Cloud has them. A project
 * lists a file as soon as it is added; without this, closing the app before the upload ends
 * would leave every device with a file listed and no data behind it.
 */
export interface BlobSpool {
  list(): Promise<{ hash: string; data: Uint8Array }[]>
  put(hash: string, data: Uint8Array): Promise<void>
  delete(hash: string): Promise<void>
}

export class MemorySpool implements BlobSpool {
  readonly items = new Map<string, Uint8Array>()
  async list() {
    return [...this.items].map(([hash, data]) => ({ hash, data }))
  }
  async put(hash: string, data: Uint8Array) {
    this.items.set(hash, data)
  }
  async delete(hash: string) {
    this.items.delete(hash)
  }
}

const DB = 'shiro-uploads'
const STORE = 'files'

let opening: Promise<IDBDatabase> | null = null
function database(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open(DB, 1)
    r.onupgradeneeded = () => r.result.createObjectStore(STORE)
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

/** One project's (or the personal inbox's) waiting files, under `scope` in the app's IndexedDB. */
export class IndexedDbSpool implements BlobSpool {
  constructor(private scope: string) {}
  private range() {
    return IDBKeyRange.bound(`${this.scope}/`, `${this.scope}/\uffff`)
  }
  async list() {
    const tx = (await database()).transaction(STORE, 'readonly').objectStore(STORE)
    const [keys, values] = await Promise.all([
      done(tx.getAllKeys(this.range())),
      done(tx.getAll(this.range())),
    ])
    return keys.map((k, i) => ({
      hash: String(k).slice(this.scope.length + 1),
      data: values[i] as Uint8Array,
    }))
  }
  async put(hash: string, data: Uint8Array) {
    const tx = (await database()).transaction(STORE, 'readwrite')
    tx.objectStore(STORE).put(data, `${this.scope}/${hash}`)
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
  }
  async delete(hash: string) {
    const tx = (await database()).transaction(STORE, 'readwrite')
    await done(tx.objectStore(STORE).delete(`${this.scope}/${hash}`))
  }
}

/** Why uploads stopped: the owner's cloud storage is full. */
/**
 * Why uploads stopped: storage full, or this account can no longer reach the project (it was
 * deleted, or the writer was taken off it). Either way the files stay on the device.
 */
export type UploadProblem = 'full' | 'gone' | null

/** A file larger than Shiro Cloud takes: refused before the project points to it. */
export class FileTooLargeError extends Error {
  constructor(readonly bytes: number) {
    super(`Shiro Cloud takes files up to ${Math.round(CLOUD_FILE_MAX_BYTES / 1024 / 1024)} MB`)
  }
}

/**
 * How long a file Shiro Cloud was seen to hold is taken as still there. Shiro Cloud frees a file
 * a week after no document points to it (the private repo's projects.ts, ORPHAN_GRACE_MS): a file
 * written again after that, or brought back by an undo in a session open for days, is sent again.
 */
export const KNOWN_FOR_MS = 24 * 60 * 60_000

/**
 * Files by content hash: cached on the device, uploaded when online, queued (and kept on the
 * device) until then. A file the server refuses for its size never uploads: it leaves the queue
 * so the others still go. Full storage stops the queue until there is room again.
 */
export class CloudBlobs implements BlobStore {
  private cache = new Map<string, Uint8Array>()
  private queue = new Map<string, Uint8Array>()
  /** When Shiro Cloud last had each file: uploaded or downloaded. */
  private known = new Map<string, number>()
  private running: Promise<void> | null = null
  private restored: Promise<void>
  /** Why the queue stopped, until an upload goes through again. */
  problem: UploadProblem = null
  /** Files Shiro Cloud refused for their size this session. */
  refused = 0
  /** Refused for their size: kept on the device (never dropped), skipped until the app restarts. */
  private held = new Set<string>()

  constructor(
    private remote: Pick<BlobStore, 'get' | 'put'>,
    private online: () => boolean,
    private spool: BlobSpool | null = null,
    private changed: () => void = () => {},
    private now: () => number = () => Date.now(),
    /** Files kept on disk (offline.ts), so a book's pictures still show offline after a restart. */
    private disk: FileCache | null = null,
  ) {
    // What waited when the app last closed goes first.
    this.restored = (spool?.list() ?? Promise.resolve([]))
      .then((items) => {
        for (const { hash, data } of items) {
          if (this.queue.has(hash)) continue
          this.queue.set(hash, data)
          this.cache.set(hash, data)
        }
        if (items.length) this.changed()
      })
      .catch(() => undefined)
  }

  async get(hash: string) {
    await this.restored
    const hit = this.cache.get(hash) ?? this.queue.get(hash)
    if (hit) return hit
    const kept = await this.disk?.get(hash).catch(() => null)
    if (kept) {
      this.cache.set(hash, kept)
      return kept
    }
    const data = await this.remote.get(hash)
    this.cache.set(hash, data)
    this.known.set(hash, this.now())
    void this.disk?.put(hash, data).catch(() => undefined)
    return data
  }

  /**
   * Brings files onto this device's disk ahead of need, one at a time: a book downloaded for
   * offline. Those already here are skipped; one that does not come is left for next time.
   * Returns how many are on disk now.
   */
  async prefetch(hashes: Iterable<string>, signal?: AbortSignal): Promise<number> {
    if (!this.disk) return 0
    await this.restored
    let n = 0
    for (const hash of new Set(hashes)) {
      if (signal?.aborted) break
      if (await this.disk.has(hash).catch(() => false)) {
        n++
        continue
      }
      const here = this.queue.get(hash) ?? this.cache.get(hash)
      try {
        if (here) await this.disk.put(hash, here)
        else if (this.online()) {
          const data = await this.remote.get(hash)
          this.known.set(hash, this.now())
          await this.disk.put(hash, data)
        } else continue
        n++
      } catch {
        // Not there now: the next download tries again.
      }
    }
    return n
  }

  /** What this book's files take on disk. */
  stored(): Promise<{ files: number; bytes: number }> {
    return (
      this.disk?.size().catch(() => ({ files: 0, bytes: 0 })) ??
      Promise.resolve({ files: 0, bytes: 0 })
    )
  }

  async put(hash: string, data: Uint8Array) {
    // Before the project points to it: the document must never name a file the server refuses.
    if (data.byteLength > CLOUD_FILE_MAX_BYTES) throw new FileTooLargeError(data.byteLength)
    this.cache.set(hash, data)
    this.queue.set(hash, data)
    // Kept on the device before the project lists it.
    await this.spool?.put(hash, data).catch(() => undefined)
    void this.disk?.put(hash, data).catch(() => undefined)
    this.changed()
    await this.flush()
  }

  /**
   * Waiting to upload, or seen in Shiro Cloud lately. Not every file of the device copy: Shiro
   * Cloud may have freed one the project let go, so writing it again sends it again.
   */
  async has(hash: string) {
    await this.restored
    if (this.queue.has(hash)) return true
    const seen = this.known.get(hash)
    return seen !== undefined && this.now() - seen < KNOWN_FOR_MS
  }

  get waiting() {
    return this.queue.size
  }

  /** Waiting to upload with no copy on this device either: lost if the app closes now. */
  get unkept() {
    return this.spool ? 0 : this.queue.size
  }

  /** Uploads what waits, one file at a time; resolves when the queue is empty or stopped. */
  flush(): Promise<void> {
    this.running ??= this.drain().finally(() => (this.running = null))
    return this.running
  }

  private async drain() {
    await this.restored
    if (!this.online()) return
    for (const [hash, data] of this.queue) {
      if (this.held.has(hash)) continue
      try {
        await this.remote.put(hash, data)
      } catch (e) {
        if (e instanceof CloudError && e.status === 413 && e.code === 'storage') {
          this.problem = 'full'
          this.changed()
          return
        }
        if (e instanceof CloudError && e.status === 413) {
          // Too large for any upload: the others go first, and this one stays on the device,
          // never dropped while it may be the only copy.
          this.refused++
          this.held.add(hash)
          this.changed()
          continue
        }
        if (e instanceof CloudError && (e.status === 403 || e.status === 404)) {
          // The project is gone for this account: say so, and keep everything here.
          this.problem = 'gone'
          this.changed()
          return
        }
        // Offline, signed out, the server away: everything waits for the next try.
        return
      }
      if (this.problem) this.problem = null
      this.known.set(hash, this.now())
      await this.forget(hash)
    }
  }

  /**
   * Shiro Cloud asks for files a project points to that it does not hold (never lose a file, F3):
   * those this device still has are queued and sent. Returns how many it had.
   */
  async offer(hashes: string[]): Promise<number> {
    await this.restored
    let n = 0
    for (const hash of hashes) {
      const data = this.queue.get(hash) ?? this.cache.get(hash)
      if (!data) continue
      n++
      this.known.delete(hash)
      if (this.queue.has(hash)) continue
      this.queue.set(hash, data)
      await this.spool?.put(hash, data).catch(() => undefined)
    }
    if (n) {
      this.changed()
      await this.flush()
    }
    return n
  }

  /** Forgets every waiting file: the project left this device (signed out, deleted, left). */
  async discard() {
    await this.restored
    for (const hash of [...this.queue.keys()]) await this.forget(hash)
    await this.disk?.clear().catch(() => undefined)
  }

  private async forget(hash: string) {
    this.queue.delete(hash)
    await this.spool?.delete(hash).catch(() => undefined)
    this.changed()
  }
}
