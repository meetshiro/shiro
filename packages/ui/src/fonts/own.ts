// Fonts the writer adds for their manuscript: a .ttf, .otf, .woff or .woff2 from this computer.
// They stay on this device (IndexedDB, in the desktop app's webview too), like My space's files,
// and are never uploaded. A font is named after its file, and its family is kept apart from the
// app's own (`Own <id>`) so a writer's "Garamond" never replaces Shiro's.

export interface OwnFont {
  id: string
  name: string
  blob: Blob
  added: number
}

export const ACCEPT_FONTS =
  '.ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2,application/x-font-ttf,application/font-woff'
/** A font file over this is refused: a whole family with every script rarely needs more. */
export const MAX_FONT_BYTES = 20 * 1024 * 1024

/** Whether a file looks like a font Shiro can load. */
export function isFontFile(f: { name: string; type: string }): boolean {
  return /\.(ttf|otf|woff2?)$/i.test(f.name) || /^font\/|font-woff|x-font-ttf/.test(f.type)
}

/** A font's name from its file: "LibreCaslon-Regular.ttf" reads "LibreCaslon". */
export function fontNameOf(file: string): string {
  return (
    file
      .replace(/\.[^.]+$/, '')
      .replace(/[-_ ](Regular|Book|Roman|Normal)$/i, '')
      .replace(/[-_]+/g, ' ')
      .trim() || file
  )
}

export const ownFamily = (id: string) => `Own ${id}`

const DB = 'shiro-fonts'
const STORE = 'fonts'
let db: Promise<IDBDatabase> | null = null
function open(): Promise<IDBDatabase> {
  return (db ??= new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1)
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' })
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  }))
}
async function run<T>(
  mode: IDBTransactionMode,
  f: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const s = (await open()).transaction(STORE, mode).objectStore(STORE)
  return new Promise<T>((resolve, reject) => {
    const r = f(s)
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}

export const ownFontsAvailable = () => typeof indexedDB !== 'undefined'

export async function listOwnFonts(): Promise<OwnFont[]> {
  if (!ownFontsAvailable()) return []
  const all = await run<OwnFont[]>('readonly', (s) => s.getAll())
  return all.sort((a, b) => a.added - b.added)
}
export async function putOwnFont(f: OwnFont): Promise<void> {
  await run('readwrite', (s) => s.put(f))
}
export async function deleteOwnFont(id: string): Promise<void> {
  await run('readwrite', (s) => s.delete(id))
}

const loaded = new Map<string, FontFace>()
/** Puts the font in the document under its own family; false when the file is not a font. */
export async function loadOwnFont(f: Pick<OwnFont, 'id' | 'blob'>): Promise<boolean> {
  const fonts = globalThis.document?.fonts
  if (!fonts || typeof FontFace === 'undefined') return false
  if (loaded.has(f.id)) return true
  try {
    const face = await new FontFace(ownFamily(f.id), await f.blob.arrayBuffer()).load()
    fonts.add(face)
    loaded.set(f.id, face)
    return true
  } catch {
    return false
  }
}
export function unloadOwnFont(id: string): void {
  const face = loaded.get(id)
  if (face) globalThis.document?.fonts?.delete(face)
  loaded.delete(id)
}
