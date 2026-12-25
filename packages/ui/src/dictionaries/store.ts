import type { Spelling } from '@shiro/core'
import spelling from './spelling.json'
import thesauri from './thesauri.json'

// Dictionaries, for spelling and for synonyms, are downloaded once, on the writer's click, and
// kept on this device: nothing is bundled with the app and nothing is fetched on its own. Each
// file comes from Shiro's mirror first, then from jsDelivr when it is an npm package (the same
// package at the same version), and is kept only if its sha256 matches the catalogue
// (scripts/dictionaries.mjs and scripts/thesauri.mjs write it).

/** Shiro's own copies, on a public bucket. */
export const MIRROR = 'https://dictionaries.meetshiro.com'
export const JSDELIVR = 'https://cdn.jsdelivr.net/npm'

export interface DictionaryFile {
  size: number
  sha256: string
}

export type DictionaryKind = 'spelling' | 'thesaurus'

export interface Dictionary {
  /** A spelling (`en-GB`) or a whole language (`fr`) for spelling; `thesaurus-en` for synonyms. */
  id: string
  kind: DictionaryKind
  package: string
  version: string
  license: string
  /** Whether Shiro's mirror serves it. */
  mirror: boolean
  /** Whether it is an npm package, which jsDelivr serves. */
  npm: boolean
  /** Its files by name (`index.dic`), all downloaded together. */
  files: Record<string, DictionaryFile>
}

export const DICTIONARIES: Dictionary[] = [spelling, thesauri].flatMap((c) =>
  Object.entries(c).map(([id, d]) => ({ id, ...d }) as Dictionary),
)

/** The dictionary that checks a spelling: its own, or its language's (French regions share one). */
export function dictionaryFor(s: Spelling): Dictionary | undefined {
  const spellers = DICTIONARIES.filter((d) => d.kind === 'spelling')
  return spellers.find((d) => d.id === s) ?? spellers.find((d) => d.id === s.split('-')[0])
}

/** The thesaurus of a language (`en`, `fr`). */
export function thesaurusFor(lang: string): Dictionary | undefined {
  return DICTIONARIES.find((d) => d.kind === 'thesaurus' && d.id === `thesaurus-${lang}`)
}

/** Bytes on the download, all files together. */
export const sizeOf = (d: Dictionary) => Object.values(d.files).reduce((n, f) => n + f.size, 0)

/** Kilobytes on the download, as the interface shows them. */
export const kbOf = (d: Dictionary) => Math.max(1, Math.round(sizeOf(d) / 1024))

/** How far a download has come, in percent. */
export const percentOf = (p: { done: number; total: number }) =>
  p.total ? Math.round((p.done / p.total) * 100) : 0

/** Where a file can come from, in the order tried. */
export function sources(d: Dictionary, file: string): string[] {
  const path = keyOf(d, file)
  return [...(d.mirror ? [`${MIRROR}/${path}`] : []), ...(d.npm ? [`${JSDELIVR}/${path}`] : [])]
}

/** Where dictionary files are kept: IndexedDB in every shell (desktop, web, phone). */
export interface ByteStore {
  get(key: string): Promise<Uint8Array | undefined>
  set(key: string, data: Uint8Array): Promise<void>
  delete(key: string): Promise<void>
  keys(): Promise<string[]>
}

const keyOf = (d: Dictionary, file: string) => `${d.package}@${d.version}/${file}`

export function memoryStore(): ByteStore {
  const m = new Map<string, Uint8Array>()
  return {
    get: async (k) => m.get(k),
    set: async (k, v) => void m.set(k, v),
    delete: async (k) => void m.delete(k),
    keys: async () => [...m.keys()],
  }
}

export function indexedDbStore(name = 'shiro-dictionaries'): ByteStore {
  let db: Promise<IDBDatabase> | null = null
  const open = () =>
    (db ??= new Promise((resolve, reject) => {
      const r = indexedDB.open(name, 1)
      r.onupgradeneeded = () => r.result.createObjectStore('files')
      r.onsuccess = () => resolve(r.result)
      r.onerror = () => reject(r.error)
    }))
  const run = async <T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) => {
    const s = (await open()).transaction('files', mode).objectStore('files')
    return new Promise<T>((resolve, reject) => {
      const r = f(s)
      r.onsuccess = () => resolve(r.result)
      r.onerror = () => reject(r.error)
    })
  }
  return {
    get: (k) => run<Uint8Array | undefined>('readonly', (s) => s.get(k)),
    set: async (k, v) => void (await run('readwrite', (s) => s.put(v, k))),
    delete: async (k) => void (await run('readwrite', (s) => s.delete(k))),
    keys: async () => (await run('readonly', (s) => s.getAllKeys())).map(String),
  }
}

async function sha256(data: Uint8Array): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', data as BufferSource))
  return [...h].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** Reads a response, reporting bytes as they arrive. */
async function bytes(res: Response, progress: (n: number) => void): Promise<Uint8Array> {
  if (!res.body) {
    const all = new Uint8Array(await res.arrayBuffer())
    progress(all.length)
    return all
  }
  const parts: Uint8Array[] = []
  let n = 0
  const reader = res.body.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    parts.push(value)
    n += value.length
    progress(value.length)
  }
  const out = new Uint8Array(n)
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

export class DictionaryError extends Error {}

/**
 * Downloads a dictionary's files, each from the first source that answers with the right bytes,
 * and keeps them. `onProgress` gets the bytes received so far, out of the dictionary's size.
 */
export async function downloadDictionary(
  d: Dictionary,
  store: ByteStore,
  opts: { fetch?: typeof fetch; onProgress?: (done: number, total: number) => void } = {},
): Promise<void> {
  const get = opts.fetch ?? fetch
  const total = sizeOf(d)
  let done = 0
  const got: Record<string, Uint8Array> = {}
  for (const [file, want] of Object.entries(d.files)) {
    const before = done
    for (const url of sources(d, file)) {
      done = before
      try {
        const res = await get(url)
        if (!res.ok) continue
        const data = await bytes(res, (n) => opts.onProgress?.((done += n), total))
        if ((await sha256(data)) !== want.sha256) continue
        got[file] = data
        break
      } catch {
        // The next source, if any.
      }
    }
    if (!got[file]) throw new DictionaryError(`No source served ${d.package}/${file}`)
  }
  // Every file or none: a half-kept dictionary would look installed and do nothing.
  for (const [file, data] of Object.entries(got)) await store.set(keyOf(d, file), data)
}

/** The kept files of a dictionary by name, or null when it is not on this device. */
export async function readDictionary(
  d: Dictionary,
  store: ByteStore,
): Promise<Record<string, Uint8Array> | null> {
  const names = Object.keys(d.files)
  const data = await Promise.all(names.map((f) => store.get(keyOf(d, f))))
  if (data.some((x) => !x)) return null
  return Object.fromEntries(names.map((f, i) => [f, data[i]!]))
}

/** The catalogue's dictionaries on this device, at the catalogue's version. */
export async function installedDictionaries(store: ByteStore): Promise<string[]> {
  const keys = new Set(await store.keys())
  return DICTIONARIES.filter((d) => Object.keys(d.files).every((f) => keys.has(keyOf(d, f)))).map(
    (d) => d.id,
  )
}

/** Removes a dictionary, older versions of its package included. */
export async function removeDictionary(d: Dictionary, store: ByteStore): Promise<void> {
  for (const k of await store.keys()) if (k.startsWith(`${d.package}@`)) await store.delete(k)
}
