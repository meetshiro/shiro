import manifest from './music.json'

// Shiro's own focus music beyond the one track that ships in the app: downloaded the first time it
// plays, from Shiro's mirror (a public bucket, as for spelling dictionaries), checked against the
// sha256 the app was built with, then kept on the device so it plays offline from then on.

export const MUSIC_MIRROR = 'https://focus.meetshiro.com'
const CACHE = 'shiro-focus-music-v1'

export interface PublishedTrack {
  /** Path on the mirror, such as `still-water/green-reeds.mp3`. */
  path: string
  sha256: string
  bytes: number
  loop: [number, number]
  lufs: number
  scale: string
  /** When each chord starts, in seconds, and its notes (0 = C, root first). */
  chords: { at: number; notes: number[] }[]
}

/** Every published track by its path, from `studio/publish.py`. */
export const PUBLISHED: Record<string, PublishedTrack> = Object.fromEntries(
  (manifest as unknown as PublishedTrack[]).map((t) => [t.path, t]),
)

/** Whether a track's file is one of Shiro's published tracks, to be downloaded. */
export const isPublished = (file: string) => file in PUBLISHED

export const mirrorUrl = (path: string) => `${MUSIC_MIRROR}/${path}`

async function sha256(data: ArrayBuffer): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', data)
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

async function openCache(): Promise<Cache | null> {
  try {
    return typeof caches === 'undefined' ? null : await caches.open(CACHE)
  } catch {
    return null
  }
}

/** Whether a published track is already on the device. */
export async function isKept(path: string): Promise<boolean> {
  const cache = await openCache()
  return !!(await cache?.match(mirrorUrl(path)).catch(() => undefined))
}

const pending = new Map<string, Promise<ArrayBuffer>>()

/**
 * A published track's bytes: from the device when it is kept there, otherwise downloaded, checked
 * and kept. Rejects when it cannot be downloaded or is not the file Shiro published.
 */
export function fetchPublished(path: string): Promise<ArrayBuffer> {
  let p = pending.get(path)
  if (p) return p
  const t = PUBLISHED[path]
  if (!t) return Promise.reject(new Error(`Not a published track: ${path}`))
  p = (async () => {
    const url = mirrorUrl(path)
    const cache = await openCache()
    const kept = await cache?.match(url).catch(() => undefined)
    if (kept) return kept.arrayBuffer()
    const r = await fetch(url)
    if (!r.ok) throw new Error(`${r.status}`)
    const data = await r.arrayBuffer()
    if ((await sha256(data)) !== t.sha256)
      throw new Error('The file is not the one Shiro published')
    await cache
      ?.put(url, new Response(data.slice(0), { headers: { 'Content-Type': 'audio/mpeg' } }))
      .catch(() => {})
    return data
  })()
  pending.set(path, p)
  p.finally(() => pending.delete(path)).catch(() => {})
  return p
}
