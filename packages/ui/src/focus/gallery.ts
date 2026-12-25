import {
  checkCollectionFiles,
  collectionPaths,
  parseCollection,
  partOf,
  type Collection,
  type CollectionFiles,
} from './collection'

// Collections from the gallery (docs/focus/README.md): the Shiro team publishes them to Shiro
// Cloud, and the app installs one in a click, without an account. Each file is checked against
// the sha256 its listing gives, then kept on this device (IndexedDB `shiro-focus-gallery`) with
// the collection.json, so an installed collection works offline and never goes in a project.

/** A collection as installed: its listing, the collection.json as published and its files. */
export interface InstalledCollection {
  id: string
  listing: string
  /** The listing's version, to offer an update when the gallery has a newer one. */
  version: number
  collection: unknown
  files: CollectionFiles
  installed: number
  /**
   * Set when only part of a paid nook is kept: the free part, for a writer who does not hold it
   * (docs/extras.md). Absent when every file is here.
   */
  only?: string[]
}

/** Where the gallery's files come from, and how a listing is read; Shiro Cloud's API in the app. */
export interface GallerySource {
  collection(listing: string): Promise<{ collection: unknown; files: CollectionFiles }>
  fileUrl(sha256: string): string
  fetch?: typeof fetch
  /** Reads a file another way than by its public URL: a paid nook's files, for its owner. */
  file?: (sha256: string) => Promise<ArrayBuffer | Uint8Array>
}

const DB = 'shiro-focus-gallery'
const COLLECTIONS = 'collections'
const FILES = 'files'

let db: Promise<IDBDatabase> | null = null
function open(): Promise<IDBDatabase> {
  return (db ??= new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1)
    r.onupgradeneeded = () => {
      r.result.createObjectStore(COLLECTIONS, { keyPath: 'id' })
      r.result.createObjectStore(FILES, { keyPath: 'sha256' })
    }
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => {
      db = null
      reject(r.error)
    }
  }))
}

async function run<T>(
  store: string,
  mode: IDBTransactionMode,
  f: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const s = (await open()).transaction(store, mode).objectStore(store)
  return new Promise<T>((resolve, reject) => {
    const r = f(s)
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}

export const available = () => typeof indexedDB !== 'undefined'

/** A file's type from its name, so pictures, videos and music play from the kept blob. */
const TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  avif: 'image/avif',
  gif: 'image/gif',
  mp4: 'video/mp4',
  webm: 'video/webm',
  html: 'text/html',
  htm: 'text/html',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  opus: 'audio/ogg',
  flac: 'audio/flac',
  m4a: 'audio/mp4',
  woff2: 'font/woff2',
  woff: 'font/woff',
  ttf: 'font/ttf',
  otf: 'font/otf',
}
export const typeOf = (path: string) =>
  TYPES[path.slice(path.lastIndexOf('.') + 1).toLowerCase()] ?? 'application/octet-stream'

async function hex(data: ArrayBuffer): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
  return [...d].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** A collection's size, all its files together. */
export const sizeOf = (files: CollectionFiles) =>
  Object.values(files).reduce((n, f) => n + f.bytes, 0)

export async function listInstalled(): Promise<InstalledCollection[]> {
  if (!available()) return []
  const all = await run<InstalledCollection[]>(COLLECTIONS, 'readonly', (s) => s.getAll())
  return all.sort((a, b) => a.installed - b.installed)
}

export class InstallError extends Error {
  constructor(
    readonly reason: 'offline' | 'invalid' | 'storage',
    message: string,
  ) {
    super(message)
  }
}

/**
 * Installs (or updates) a listing: reads its collection.json, checks it with the same rules as
 * Cloud, downloads each file not already kept, checks its size and sha256, keeps it, and only
 * then saves the collection. `taken` are ids already used by Shiro's own collections. `only`
 * keeps a paid nook's free part: just those paths are fetched.
 */
export async function install(
  src: GallerySource,
  listing: { id: string; version: number },
  taken: string[],
  progress?: (done: number, of: number) => void,
  only?: string[],
): Promise<InstalledCollection> {
  let got: { collection: unknown; files: CollectionFiles }
  try {
    got = await src.collection(listing.id)
  } catch (e) {
    throw new InstallError('offline', String(e))
  }
  const parsed = parseCollection(got.collection)
  if (!parsed.ok) throw new InstallError('invalid', parsed.errors.join('; '))
  const c = parsed.collection
  const wrong = checkCollectionFiles(c, got.files)
  if (wrong.length) throw new InstallError('invalid', wrong.join('; '))
  if (taken.includes(c.id)) throw new InstallError('invalid', `${c.id}: one of Shiro's own`)

  const part = only ? partOf(c, only) : c
  if (!part) throw new InstallError('invalid', `${c.id}: nothing free to keep`)
  const paths = collectionPaths(part)
  const doFetch = src.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a))
  let done = 0
  progress?.(done, paths.length)
  for (const p of paths) {
    const f = got.files[p]!
    const have = await run<{ sha256: string } | undefined>(FILES, 'readonly', (s) =>
      s.get(f.sha256),
    )
    if (!have) {
      let data: ArrayBuffer
      try {
        if (src.file) {
          const got = await src.file(f.sha256)
          data =
            got instanceof Uint8Array
              ? (got.buffer.slice(got.byteOffset, got.byteOffset + got.byteLength) as ArrayBuffer)
              : got
        } else {
          const r = await doFetch(src.fileUrl(f.sha256))
          if (!r.ok) throw new Error(`${r.status}`)
          data = await r.arrayBuffer()
        }
      } catch (e) {
        throw new InstallError('offline', `${p}: ${String(e)}`)
      }
      if (data.byteLength !== f.bytes || (await hex(data)) !== f.sha256)
        throw new InstallError('invalid', `${p}: does not match its sha256`)
      try {
        await run(FILES, 'readwrite', (s) =>
          s.put({ sha256: f.sha256, blob: new Blob([data], { type: typeOf(p) }) }),
        )
      } catch (e) {
        throw new InstallError('storage', String(e))
      }
    }
    progress?.(++done, paths.length)
  }
  const rec: InstalledCollection = {
    id: c.id,
    listing: listing.id,
    version: listing.version,
    collection: got.collection,
    files: got.files,
    installed: Date.now(),
    ...(only ? { only } : {}),
  }
  await run(COLLECTIONS, 'readwrite', (s) => s.put(rec))
  await sweep()
  return rec
}

/**
 * Keeps only part of an installed collection in use (`only`), or all of it again (`null`): a nook
 * Shiro Cloud plans include, when the plan ends or comes back. Its files stay on the device, so
 * coming back needs no download; a file that went missing reads as null and is fetched again.
 */
export async function setOnly(
  id: string,
  only: string[] | null,
): Promise<InstalledCollection | null> {
  const rec = await run<InstalledCollection | undefined>(COLLECTIONS, 'readonly', (s) => s.get(id))
  if (!rec) return null
  const next: InstalledCollection = { ...rec }
  if (only) next.only = only
  else delete next.only
  await run(COLLECTIONS, 'readwrite', (s) => s.put(next))
  return next
}

/** Removes an installed collection, and the files no other installed collection holds. */
export async function uninstall(id: string): Promise<void> {
  await run(COLLECTIONS, 'readwrite', (s) => s.delete(id))
  await sweep()
}

/** Deletes kept files that no installed collection names (after an update or a removal). */
async function sweep() {
  const used = new Set(
    (await listInstalled()).flatMap((r) => Object.values(r.files).map((f) => f.sha256)),
  )
  const keys = await run<IDBValidKey[]>(FILES, 'readonly', (s) => s.getAllKeys())
  for (const k of keys) if (!used.has(String(k))) await run(FILES, 'readwrite', (s) => s.delete(k))
}

/** A nook font's faces, each path swapped for the object URL of its kept file. */
function fontUrls<T extends Record<string, string>>(files: T, url: Record<string, string>): T {
  return Object.fromEntries(Object.entries(files).map(([face, p]) => [face, url[p]!])) as T
}

/**
 * An installed collection, ready to show: checked again, with each path swapped for an object URL
 * of its kept file. Null when it no longer passes the checks or a file is missing.
 */
export async function materialize(
  rec: InstalledCollection,
): Promise<{ collection: Collection; urls: string[] } | null> {
  const parsed = parseCollection(rec.collection)
  if (!parsed.ok) return null
  const c = rec.only ? partOf(parsed.collection, rec.only) : parsed.collection
  if (!c) return null
  const urls: string[] = []
  const url: Record<string, string> = {}
  for (const p of collectionPaths(c)) {
    const f = rec.files[p]
    const kept = f
      ? await run<{ blob: Blob } | undefined>(FILES, 'readonly', (s) => s.get(f.sha256))
      : undefined
    if (!kept) {
      urls.forEach((u) => URL.revokeObjectURL(u))
      return null
    }
    url[p] = URL.createObjectURL(kept.blob)
    urls.push(url[p])
  }
  return {
    urls,
    collection: {
      ...c,
      ...(c.cover ? { cover: url[c.cover] } : {}),
      scenes: c.scenes.map((s) =>
        s.source.kind === 'painted'
          ? s.source.files
            ? {
                ...s,
                source: {
                  ...s.source,
                  files: Object.fromEntries(
                    Object.entries(s.source.files).map(([k, p]) => [k, url[p]!]),
                  ),
                },
              }
            : s
          : { ...s, source: { ...s.source, file: url[s.source.file]! } },
      ),
      // A track played live has no file to swap.
      music: c.music.map((m) => ({ ...m, file: url[m.file] ?? m.file })),
      ...(c.font?.kind === 'files'
        ? { font: { ...c.font, files: fontUrls(c.font.files, url) } }
        : {}),
    },
  }
}

// ------------------------------------------------------------------ sharing

/** A folder the writer picked to share, checked here before anything is uploaded. */
export interface PreparedShare {
  collection: unknown
  parsed: Collection | null
  files: CollectionFiles
  blobs: Record<string, Blob>
  errors: string[]
}

/**
 * Reads a picked folder (its collection.json and the files it names), with the same checks Cloud
 * runs, so the writer learns what is wrong before anything is uploaded.
 */
export async function prepareShare(picked: File[]): Promise<PreparedShare> {
  const byPath = new Map<string, File>()
  for (const f of picked) {
    const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name
    byPath.set(
      rel
        .split('/')
        .slice(rel.includes('/') ? 1 : 0)
        .join('/'),
      f,
    )
  }
  const empty = { collection: null, parsed: null, files: {}, blobs: {} }
  const json = byPath.get('collection.json')
  if (!json) return { ...empty, errors: ['collection.json: missing from the folder'] }
  let raw: unknown
  try {
    raw = JSON.parse(await json.text())
  } catch {
    return { ...empty, errors: ['collection.json: not valid JSON'] }
  }
  const parsed = parseCollection(raw)
  if (!parsed.ok) return { ...empty, collection: raw, errors: parsed.errors }
  const c = parsed.collection
  const files: CollectionFiles = {}
  const blobs: Record<string, Blob> = {}
  const errors: string[] = []
  for (const p of collectionPaths(c)) {
    const f = byPath.get(p)
    if (!f) {
      errors.push(`${p}: missing from the folder`)
      continue
    }
    files[p] = { sha256: await hex(await f.arrayBuffer()), bytes: f.size }
    blobs[p] = f
  }
  if (!errors.length) errors.push(...checkCollectionFiles(c, files))
  return { collection: raw, parsed: c, files, blobs, errors }
}

/** Where shared files and collections go; Shiro Cloud's API in the app. */
export interface ShareTarget {
  putFile(sha256: string, data: Uint8Array): Promise<void>
  share(collection: unknown, files: CollectionFiles): Promise<{ listing: { status: string } }>
}

/** Uploads each file of a prepared folder, then shares the collection. */
export async function share(
  to: ShareTarget,
  p: PreparedShare,
  progress?: (done: number, of: number) => void,
) {
  const paths = Object.keys(p.files)
  let done = 0
  progress?.(done, paths.length)
  for (const path of paths) {
    await to.putFile(p.files[path]!.sha256, new Uint8Array(await p.blobs[path]!.arrayBuffer()))
    progress?.(++done, paths.length)
  }
  return to.share(p.collection, p.files)
}
