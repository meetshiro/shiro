import type { VaultFs } from '@shiro/core'
import { ref } from 'vue'
import { openPdf } from '../../pdf'

/**
 * What the Inbox shows of an item's files (inbox pick 4A): a picture as itself, a PDF by its first
 * page, a memo as its waveform. Each is read once a session and kept, by file system and path.
 */

const PICTURE = /\.(png|jpe?g|gif|webp|avif|svg)$/i
const SOUND = /\.(mp3|m4a|wav|ogg|webm|aac)$/i
export const isPicture = (p: string) => PICTURE.test(p)
export const isSound = (p: string) => SOUND.test(p)
export const isPdf = (p: string) => /\.pdf$/i.test(p)

const TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  svg: 'image/svg+xml',
}

type Cache<T> = WeakMap<VaultFs, Map<string, Promise<T>>>
function kept<T>(cache: Cache<T>, fs: VaultFs, path: string, make: () => Promise<T>): Promise<T> {
  let m = cache.get(fs)
  if (!m) cache.set(fs, (m = new Map()))
  let p = m.get(path)
  if (!p) {
    p = make()
    m.set(path, p)
    // A failure is not kept: the file may be there the next time (another device's upload).
    p.catch(() => m!.delete(path))
  }
  return p
}

const urls: Cache<string> = new WeakMap()
/** A picture's address in this window. */
export function pictureUrl(fs: VaultFs, path: string): Promise<string> {
  return kept(urls, fs, path, async () => {
    const bytes = await fs.readBytes(path)
    const ext = path.slice(path.lastIndexOf('.') + 1).toLowerCase()
    return URL.createObjectURL(new Blob([bytes.slice().buffer], { type: TYPES[ext] ?? '' }))
  })
}

const pages: Cache<{ url: string; pages: number }> = new WeakMap()
/** A PDF's first page as a picture, `width` pixels wide, and how many pages it has. */
export function pdfFirstPage(fs: VaultFs, path: string, width = 360) {
  return kept(pages, fs, path, async () => {
    const task = await openPdf(await fs.readBytes(path))
    try {
      const d = await task.promise
      const page = await d.getPage(1)
      const base = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: width / base.width })
      const canvas = document.createElement('canvas')
      canvas.width = Math.floor(viewport.width)
      canvas.height = Math.floor(viewport.height)
      await page.render({ canvas, viewport }).promise
      const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/png'))
      if (!blob) throw new Error('no picture')
      return { url: URL.createObjectURL(blob), pages: d.numPages }
    } finally {
      void task.destroy()
    }
  })
}

const waves: Cache<{ peaks: number[]; seconds: number }> = new WeakMap()
/** A memo's loudness in `bars` steps from 0 to 1, and its length. */
export function memoWave(fs: VaultFs, path: string, bars = 48) {
  return kept(waves, fs, path, async () => {
    const bytes = await fs.readBytes(path)
    const Ctx =
      globalThis.OfflineAudioContext ??
      (globalThis as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
        .webkitOfflineAudioContext
    if (!Ctx) throw new Error('no audio')
    const ctx = new Ctx(1, 1, 44100)
    const audio = await ctx.decodeAudioData(bytes.slice().buffer)
    const data = audio.getChannelData(0)
    const step = Math.max(1, Math.floor(data.length / bars))
    const peaks: number[] = []
    for (let b = 0; b < bars; b++) {
      let sum = 0
      const from = b * step
      for (let i = from; i < Math.min(data.length, from + step); i++) sum += data[i]! * data[i]!
      peaks.push(Math.sqrt(sum / step))
    }
    const top = Math.max(...peaks, 1e-6)
    return { peaks: peaks.map((p) => Math.max(0.08, p / top)), seconds: audio.duration }
  })
}

// One memo plays at a time, in the card and on the page alike.
export const playing = ref<string | null>(null)
let player: { audio: HTMLAudioElement; url: string } | null = null
export function stopPlaying() {
  if (player) {
    player.audio.pause()
    URL.revokeObjectURL(player.url)
  }
  player = null
  playing.value = null
}
export async function playMemo(fs: VaultFs, path: string, key: string) {
  const was = playing.value
  stopPlaying()
  if (was === key) return
  const bytes = await fs.readBytes(path)
  const url = URL.createObjectURL(new Blob([bytes.slice().buffer]))
  const audio = new Audio(url)
  player = { audio, url }
  playing.value = key
  audio.onended = stopPlaying
  await audio.play().catch(stopPlaying)
}
