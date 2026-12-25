import { parseDeckPack, type DeckPack } from '@shiro/core'

// Decks kept on this device (docs/decks.md): each pack the writer holds, per account, and the
// files it names by sha256, in IndexedDB `shiro-decks`. Kept here, a deck opens offline; it never
// goes in a project. Like a nook, what is on a device stays there after a refund.

const DB = 'shiro-decks'
const PACKS = 'packs'
const FILES = 'files'

interface KeptPack {
  key: string
  account: string
  pack: DeckPack
}

let db: Promise<IDBDatabase> | null = null
function open(): Promise<IDBDatabase> {
  return (db ??= new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1)
    r.onupgradeneeded = () => {
      r.result.createObjectStore(PACKS, { keyPath: 'key' }).createIndex('account', 'account')
      r.result.createObjectStore(FILES)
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

/** The packs kept for an account, in series order. */
export async function keptPacks(account: string): Promise<DeckPack[]> {
  if (!available()) return []
  const rows = await run<KeptPack[]>(PACKS, 'readonly', (s) =>
    s.index('account').getAll(IDBKeyRange.only(account)),
  )
  return rows.map((r) => parseDeckPack(r.pack)).filter((p): p is DeckPack => !!p)
}

/** Keeps exactly these packs for an account: a deck no longer held leaves the shelf. */
export async function keepPacks(account: string, packs: DeckPack[]): Promise<void> {
  if (!available()) return
  const keys = await run<IDBValidKey[]>(PACKS, 'readonly', (s) =>
    s.index('account').getAllKeys(IDBKeyRange.only(account)),
  )
  const want = new Set(packs.map((p) => `${account}:${p.id}`))
  for (const k of keys) if (!want.has(String(k))) await run(PACKS, 'readwrite', (s) => s.delete(k))
  for (const pack of packs)
    await run(PACKS, 'readwrite', (s) =>
      s.put({ key: `${account}:${pack.id}`, account, pack } satisfies KeptPack),
    )
}

export async function hasFile(sha: string): Promise<boolean> {
  if (!available()) return false
  return (await run<number>(FILES, 'readonly', (s) => s.count(sha))) > 0
}

export async function readFile(sha: string): Promise<Blob | null> {
  if (!available()) return null
  return (await run<Blob | undefined>(FILES, 'readonly', (s) => s.get(sha))) ?? null
}

/** A file's type from its first bytes: the faces are WebP, PNG or JPEG; the workbook a PDF. */
export function sniff(data: Uint8Array): string {
  const at = (i: number, s: string) => [...s].every((ch, k) => data[i + k] === ch.charCodeAt(0))
  if (at(0, 'RIFF') && at(8, 'WEBP')) return 'image/webp'
  if (at(1, 'PNG')) return 'image/png'
  if (data[0] === 0xff && data[1] === 0xd8) return 'image/jpeg'
  if (at(0, '%PDF')) return 'application/pdf'
  if (at(0, '<svg') || at(0, '<?xml')) return 'image/svg+xml'
  if (at(4, 'ftyp')) return 'video/mp4'
  return 'application/octet-stream'
}

export async function sha256(data: Uint8Array): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', data as BufferSource))
  return [...d].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** Keeps a file once its bytes match its name. */
export async function keepFile(sha: string, data: Uint8Array): Promise<Blob> {
  if ((await sha256(data)) !== sha) throw new Error('deck-file-mismatch')
  const blob = new Blob([data as BlobPart], { type: sniff(data) })
  if (available()) await run(FILES, 'readwrite', (s) => s.put(blob, sha))
  return blob
}
