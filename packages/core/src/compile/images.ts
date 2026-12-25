// Images in the manuscript. A scene keeps an image as Markdown on a line of its own:
//
//   ![A harbour at dawn](assets/images/harbour.jpg "Port Laurent, 1952"){width=50%}
//
// The alt text is what screen readers say, the title prints as the caption, and the attributes
// set the width (a share of the text column; the full column when absent) and where the image
// goes: in the text, on a page of its own (`.full-page`), across two facing pages in print
// (`.spread`) or at the head of its chapter (`.chapter-heading`). The file lives in the project, under `assets/images/`, which a cloud
// project keeps in its blob store.
import type { VaultFs } from '../vault/fs'
import { referencedPathsIn } from '../sync/referenced'
import type { Vault } from '../vault/vault'
import type { Block, Book } from './ast'
import { screenPictures } from './screens'
import { marginsFor, TRIMS, type CompileSettings } from './presets'

export type ImagePlacement = 'inline' | 'page' | 'spread' | 'chapter'

export interface ImageAttrs {
  /** Path inside the project. */
  src: string
  alt: string
  caption: string
  /** Share of the text column, 10 to 100. */
  width: number
  placement: ImagePlacement
}

/** Where images added in Write are kept in the project. */
export const IMAGE_DIR = 'assets/images'

/** The widths Write offers, as a share of the text column. */
export const IMAGE_WIDTHS = [25, 50, 75, 100] as const

const CLASS: Record<string, ImagePlacement> = {
  'full-page': 'page',
  spread: 'spread',
  'chapter-heading': 'chapter',
}
const CLASS_OF: Record<ImagePlacement, string> = {
  inline: '',
  page: '.full-page',
  spread: '.spread',
  chapter: '.chapter-heading',
}

/**
 * Reads the attributes written after an image, `{width=50% .full-page}`, at the start of `text`.
 * Returns null when the text does not start with them.
 */
export function readImageAttrs(
  text: string,
): { width: number; placement: ImagePlacement; length: number } | null {
  const m = /^\{([^{}\n]*)\}/.exec(text)
  if (!m) return null
  let width = 100
  let placement: ImagePlacement = 'inline'
  for (const part of m[1]!.trim().split(/\s+/)) {
    const w = /^width\s*=\s*"?(\d{1,3})%?"?$/i.exec(part)
    if (w) width = clampWidth(Number(w[1]))
    else if (part.startsWith('.') && CLASS[part.slice(1)]) placement = CLASS[part.slice(1)]!
  }
  return { width, placement, length: m[0].length }
}

export function clampWidth(n: number): number {
  return Number.isFinite(n) ? Math.min(100, Math.max(10, Math.round(n))) : 100
}

/** An image as the scene's Markdown keeps it. */
export function imageMarkdown(a: ImageAttrs): string {
  const src = /[\s()<>]/.test(a.src)
    ? `<${a.src.replace(/[<>]/g, (c) => encodeURIComponent(c))}>`
    : a.src
  const alt = a.alt.replace(/\s*\n\s*/g, ' ').replace(/[\\[\]]/g, '\\$&')
  const caption = a.caption.replace(/\s*\n\s*/g, ' ').trim()
  const title = caption ? ` "${caption.replace(/[\\"]/g, '\\$&')}"` : ''
  const attrs = [
    a.width && a.width !== 100 ? `width=${clampWidth(a.width)}%` : '',
    CLASS_OF[a.placement] ?? '',
  ].filter(Boolean)
  return `![${alt}](${src}${title})${attrs.length ? `{${attrs.join(' ')}}` : ''}`
}

/** markdown-it percent-encodes link targets; the project's paths are kept as written. */
export function imagePath(src: string): string {
  try {
    return decodeURI(src)
  } catch {
    return src
  }
}

/** What print asks of an image: 300 pixels for each inch it takes on the page. */
export const PRINT_DPI = 300

/**
 * Pixels per inch an image prints at in a print layout: in the text, at its share of the text
 * column; on a page of its own, as large as the text area allows; across two pages, covering both.
 */
export function printDpi(
  size: { width: number; height: number },
  a: Pick<ImageAttrs, 'width' | 'placement'>,
  s: Pick<CompileSettings, 'trim'>,
): number {
  const trim = TRIMS[s.trim]
  const m = marginsFor(s.trim, 200, false)
  const area = { w: trim.w - m.inside - m.outside, h: trim.h - m.top - m.bottom }
  if (!size.width || !size.height) return 0
  switch (a.placement) {
    case 'spread':
      return Math.round(Math.min(size.width / (2 * trim.w), size.height / trim.h))
    case 'page':
      return Math.round(Math.max(size.width / area.w, size.height / area.h))
    default:
      return Math.round(size.width / ((area.w * (a.width || 100)) / 100))
  }
}

// ---------------------------------------------------------------- files

export type ImageType = 'image/png' | 'image/jpeg' | 'image/gif'

export interface ImageInfo {
  type: ImageType
  /** Pixels. */
  width: number
  height: number
}

/**
 * The type and size of an image every output can carry (PNG, JPEG, GIF), read from its first
 * bytes. Null for anything else.
 */
export function imageInfo(data: Uint8Array): ImageInfo | null {
  const at = (i: number) => data[i] ?? 0
  const be16 = (i: number) => (at(i) << 8) | at(i + 1)
  const be32 = (i: number) =>
    ((at(i) << 24) | (at(i + 1) << 16) | (at(i + 2) << 8) | at(i + 3)) >>> 0
  if (at(0) === 0x89 && at(1) === 0x50 && at(2) === 0x4e && at(3) === 0x47 && data.length >= 24)
    return { type: 'image/png', width: be32(16), height: be32(20) }
  if (at(0) === 0x47 && at(1) === 0x49 && at(2) === 0x46 && data.length >= 10)
    return { type: 'image/gif', width: at(6) | (at(7) << 8), height: at(8) | (at(9) << 8) }
  if (at(0) === 0xff && at(1) === 0xd8) {
    // The size is in the first start-of-frame segment.
    let i = 2
    while (i + 9 < data.length) {
      if (at(i) !== 0xff) {
        i++
        continue
      }
      const marker = at(i + 1)
      if (marker === 0xff) {
        i++
        continue
      }
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        i += 2
        continue
      }
      const len = be16(i + 2)
      const sof = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)
      if (sof) return { type: 'image/jpeg', width: be16(i + 7), height: be16(i + 5) }
      i += 2 + len
    }
    return null
  }
  return null
}

export const IMAGE_EXT: Record<ImageType, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
}

export interface BookImage extends ImageInfo {
  /** The file's name inside an EPUB or a Typst project: `img1.jpg`. */
  name: string
  data: Uint8Array
}

/** The images a book shows, by their path in the project. */
export type BookImages = Map<string, BookImage>

/** Every image path the book shows, in reading order. */
export function bookImagePaths(book: Book): string[] {
  const out = new Set<string>()
  const walk = (bs: Block[]) => {
    for (const b of bs) {
      if (b.t === 'image') out.add(b.src)
      else if (b.t === 'screen') screenPictures(b.fields).forEach((p) => out.add(p))
      // Every block that holds blocks: a quote, and a letter, a callout or verse, whose
      // pictures were left out of every export.
      else if ('blocks' in b) walk(b.blocks)
      else if (b.t === 'list') b.items.forEach(walk)
    }
  }
  for (const sec of book.sections) {
    if (sec.image) out.add(sec.image.src)
    walk(sec.blocks)
  }
  const o = book.design?.ornament
  if (o && 'src' in o) out.add(o.src)
  return [...out]
}

/**
 * Reads the book's images from the project. A missing or unreadable image is left out. A path
 * that starts `name:` is read from `others[name]`: the series' folder (`series:`), or another book
 * of a box set.
 */
export async function readBookImages(
  book: Book,
  fs: VaultFs,
  others: Record<string, VaultFs> = {},
): Promise<BookImages> {
  const images: BookImages = new Map()
  for (const src of bookImagePaths(book)) {
    const m = /^([a-z0-9-]+):(.*)$/i.exec(src)
    const from = m ? others[m[1]!] : fs
    if (!from) continue
    try {
      const data = await from.readBytes(m ? m[2]! : src)
      const info = imageInfo(data)
      if (!info) continue
      images.set(src, {
        ...info,
        data,
        name: `img${images.size + 1}.${IMAGE_EXT[info.type]}`,
      })
    } catch {
      // Left out of the book.
    }
  }
  return images
}

/** Bytes as base64, for images carried inside a single HTML page. */
export function base64(data: Uint8Array): string {
  let s = ''
  for (let i = 0; i < data.length; i += 0x8000)
    s += String.fromCharCode(...data.subarray(i, i + 0x8000))
  return btoa(s)
}

export const dataUrl = (img: BookImage) => `data:${img.type};base64,${base64(img.data)}`

/**
 * Images in the project's image folder that nothing in the project mentions any more: no scene,
 * note, World entry, whiteboard, alternative, history entry, comment, trashed text, cover or pen
 * name. Uses the same rule as Shiro Cloud's file sweep (sync/referenced.ts), so an image the app
 * could still bring back is never offered for removal.
 */
export async function unusedImages(vault: Vault): Promise<string[]> {
  const files: string[] = []
  const walk = async (dir: string) => {
    for (const e of await vault.fs.list(dir).catch(() => [])) {
      const path = `${dir}/${e.name}`
      if (e.kind === 'dir') await walk(path)
      else files.push(path)
    }
  }
  await walk(IMAGE_DIR)
  if (!files.length) return []
  const used = await referencedPathsIn(vault.fs, files)
  return files.filter((f) => !used.has(f))
}
