import {
  IMAGE_DIR,
  IMAGE_EXT,
  imageInfo,
  type ImageAttrs,
  type ImageInfo,
  type VaultFs,
} from '@shiro/core'
import { onBeforeUnmount, ref } from 'vue'
import { useBackend } from '../backend/types'
import { useWorkspaceStore } from '../stores/workspace'
import { useI18n } from 'vue-i18n'
import { mimeOf, missingFileUrl } from './useMediaUrl'

/**
 * An image as every output can carry it: PNG, JPEG and GIF files are kept as they are; anything
 * else the browser can draw (WebP, AVIF, SVG, HEIC on Apple systems) is drawn once and kept as PNG.
 */
export async function bookReadyImage(
  data: Uint8Array,
  type: string,
): Promise<{ data: Uint8Array; ext: string }> {
  const info = imageInfo(data)
  if (info) return { data, ext: IMAGE_EXT[info.type] }
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type }))
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    // An SVG without a size of its own is drawn at a size that prints well.
    const w = img.naturalWidth || 2400
    const h = img.naturalHeight || Math.round(w * 0.75)
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    canvas.getContext('2d')!.drawImage(img, 0, 0, w, h)
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/png'))
    if (!blob) throw new Error('unreadable')
    return { data: new Uint8Array(await blob.arrayBuffer()), ext: 'png' }
  } finally {
    URL.revokeObjectURL(url)
  }
}

/**
 * A lighter copy of an image for reading on a screen (review links): no wider than `max` pixels.
 * Smaller images are kept as they are.
 */
export async function screenImage(data: Uint8Array, max = 1600): Promise<Uint8Array> {
  const info = imageInfo(data)
  if (!info || (info.width <= max && data.length <= 1_500_000)) return data
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type: info.type }))
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const w = Math.min(max, info.width)
    const h = Math.round((info.height * w) / info.width)
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    canvas.getContext('2d')!.drawImage(img, 0, 0, w, h)
    const type = info.type === 'image/jpeg' ? 'image/jpeg' : 'image/png'
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, type, 0.85))
    return blob ? new Uint8Array(await blob.arrayBuffer()) : data
  } catch {
    return data
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** A file name for an image in the project: its own name, lower case, without spaces. */
export function imageStem(name: string): string {
  const dot = name.lastIndexOf('.')
  const stem = (dot > 0 ? name.slice(0, dot) : name)
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}_-]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  return stem || 'image'
}

const same = (a: Uint8Array, b: Uint8Array) =>
  a.length === b.length && a.every((x, i) => x === b[i])

/**
 * Saves an image to the project's `assets/images/` and returns its path. An image already there
 * with the same bytes is used again rather than copied.
 */
export async function saveImage(
  fs: VaultFs,
  name: string,
  data: Uint8Array,
  type = mimeOf(name),
): Promise<string> {
  return saveReady(fs, name, await bookReadyImage(data, type))
}

async function saveReady(
  fs: VaultFs,
  name: string,
  ready: { data: Uint8Array; ext: string },
): Promise<string> {
  await fs.mkdir(IMAGE_DIR)
  const stem = imageStem(name)
  for (let n = 1; ; n++) {
    const path = `${IMAGE_DIR}/${stem}${n > 1 ? `-${n}` : ''}.${ready.ext}`
    if (!(await fs.exists(path))) {
      await fs.writeBytes(path, ready.data)
      return path
    }
    if (same(await fs.readBytes(path).catch(() => new Uint8Array()), ready.data)) return path
  }
}

/** Every image already in the project, by path. */
export async function projectImages(fs: VaultFs): Promise<string[]> {
  const out: string[] = []
  for (const e of await fs.list(IMAGE_DIR).catch(() => []))
    if (e.kind === 'file' && /\.(png|jpe?g|gif)$/i.test(e.name)) out.push(`${IMAGE_DIR}/${e.name}`)
  return out
}

/** The bytes carried in a `data:` address, and their type. */
export function dataBytes(src: string): { data: Uint8Array; type: string } | null {
  const m = /^data:([^;,]*)((?:;[^;,]*)*?)(;base64)?,(.*)$/is.exec(src)
  if (!m) return null
  const body = m[3] ? atob(m[4]!) : decodeURIComponent(m[4]!)
  return { data: Uint8Array.from(body, (c) => c.charCodeAt(0)), type: m[1] || 'image/png' }
}

/** A file name for an image on the web: the last part of its address. */
export function webImageName(src: string): string {
  try {
    const last = new URL(src).pathname.split('/').filter(Boolean).pop()
    return last ? decodeURIComponent(last) : 'image'
  } catch {
    return 'image'
  }
}

/**
 * Images for Write's editor: URLs that show the project's images, and saving the files the writer
 * pastes, drops or picks. URLs are revoked when the editor goes away.
 */
export function useManuscriptImages() {
  const { t } = useI18n()
  const workspace = useWorkspaceStore()
  const backend = useBackend()
  const urls = new Map<string, Promise<string | null>>()
  const error = ref<'read' | 'save' | 'web' | null>(null)

  function resolve(src: string): Promise<string | null> | string | null {
    // An image carried in its address shows as it is; one on the web is not fetched to show it.
    if (/^data:image\//i.test(src)) return src
    if (/^[a-z]+:/i.test(src)) return null
    let url = urls.get(src)
    if (!url) {
      const fs = workspace.vault?.fs
      url = (async () => {
        if (!fs) return null
        try {
          const data = await fs.readBytes(src)
          return URL.createObjectURL(new Blob([data as BlobPart], { type: mimeOf(src) }))
        } catch {
          // Not readable here: the image names its file instead of showing nothing.
          return missingFileUrl(src, t('missingFile'))
        }
      })()
      urls.set(src, url)
    }
    return url
  }

  /** Saves files to the project; those that are not images the outputs can carry are left out. */
  async function upload(files: File[]): Promise<Partial<ImageAttrs>[]> {
    const fs = workspace.vault?.fs
    if (!fs) return []
    error.value = null
    const out: Partial<ImageAttrs>[] = []
    for (const f of files) {
      let ready: { data: Uint8Array; ext: string }
      try {
        ready = await bookReadyImage(new Uint8Array(await f.arrayBuffer()), f.type)
      } catch {
        error.value = 'read'
        continue
      }
      try {
        out.push({ src: await saveReady(fs, f.name || 'image', ready) })
      } catch {
        error.value = 'save'
      }
    }
    return out
  }

  /**
   * Saves a copy of an image on the web, or carried in its address, to the project: when the
   * writer pastes it from a web page or asks for a copy. Nothing is fetched otherwise.
   */
  async function download(src: string): Promise<Partial<ImageAttrs> | null> {
    const fs = workspace.vault?.fs
    if (!fs) return null
    error.value = null
    let got: { data: Uint8Array; type: string; name: string }
    try {
      const inline = dataBytes(src)
      if (inline) got = { ...inline, name: 'image' }
      else {
        const res = await (backend.fetch ?? fetch)(src)
        if (!res.ok) throw new Error(String(res.status))
        got = {
          data: new Uint8Array(await res.arrayBuffer()),
          type: res.headers.get('content-type')?.split(';')[0] ?? mimeOf(src),
          name: webImageName(src),
        }
      }
    } catch {
      error.value = 'web'
      return null
    }
    try {
      return { src: await saveImage(fs, got.name, got.data, got.type) }
    } catch {
      error.value = 'read'
      return null
    }
  }

  /** The size in pixels of an image in the project, or null when it cannot be read. */
  async function size(src: string): Promise<ImageInfo | null> {
    try {
      const fs = workspace.vault?.fs
      return fs ? imageInfo(await fs.readBytes(src)) : null
    } catch {
      return null
    }
  }

  onBeforeUnmount(() => {
    for (const u of urls.values()) void u.then((x) => x && URL.revokeObjectURL(x))
  })

  return { resolve, upload, download, size, error }
}
