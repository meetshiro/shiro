// My space's files: the pictures, videos and animated pages a writer brings as backgrounds, and
// their own music. They stay on this device (IndexedDB, in the desktop app's webview too), never
// in a project and never uploaded.

export type MediaKind = 'image' | 'video' | 'html'

export interface MyItem {
  id: string
  kind: MediaKind | 'audio'
  name: string
  type: string
  blob: Blob
  added: number
  /** Audio: its loudness, measured once when it was added. */
  lufs?: number
}

/** Files the writer can bring, by what they are used as. */
export const ACCEPT = {
  background:
    'image/png,image/jpeg,image/webp,image/avif,image/gif,video/mp4,video/webm,.html,.htm,text/html',
  music:
    'audio/wav,audio/x-wav,audio/mpeg,audio/ogg,audio/flac,audio/x-flac,audio/mp4,audio/aac,.wav,.mp3,.ogg,.opus,.flac,.m4a',
}

/** What a file is, from its type or name; null when Shiro cannot show or play it. */
export function kindOf(file: { name: string; type: string }): MyItem['kind'] | null {
  const t = file.type.toLowerCase()
  const n = file.name.toLowerCase()
  if (t.startsWith('image/') || /\.(png|jpe?g|webp|avif|gif)$/.test(n)) return 'image'
  if (t.startsWith('video/') || /\.(mp4|webm)$/.test(n)) return 'video'
  if (t === 'text/html' || /\.html?$/.test(n)) return 'html'
  if (t.startsWith('audio/') || /\.(wav|mp3|ogg|opus|flac|m4a)$/.test(n)) return 'audio'
  return null
}

/** A file's name without its extension, for a title. */
export const titleOf = (name: string) =>
  name
    .replace(/\.[^.]+$/, '')
    .replace(/[-_]+/g, ' ')
    .trim() || name

const DB = 'shiro-focus'
const STORE = 'items'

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

export const available = () => typeof indexedDB !== 'undefined'

export async function listItems(): Promise<MyItem[]> {
  if (!available()) return []
  const all = await run<MyItem[]>('readonly', (s) => s.getAll())
  return all.sort((a, b) => a.added - b.added)
}

export async function addItem(item: MyItem): Promise<void> {
  await run('readwrite', (s) => s.put(item))
}

export async function removeItem(id: string): Promise<void> {
  await run('readwrite', (s) => s.delete(id))
}

/**
 * An animated page as a background: it runs with its own scripts in a sandboxed frame, and this
 * policy keeps it off the network and away from Shiro.
 */
export const SCENE_CSP =
  "default-src 'none'; script-src 'unsafe-inline' blob:; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:"

export function sandboxed(html: string): string {
  const meta = `<meta http-equiv="Content-Security-Policy" content="${SCENE_CSP}">`
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (m) => `${m}${meta}`)
  return `<!doctype html><html><head>${meta}<style>html,body{margin:0;height:100%;overflow:hidden}</style></head><body>${html}</body></html>`
}
