// The pre-upload checklist for Amazon KDP (spec section 11): what KDP asks for, checked from
// the project, so the upload goes through the first time.
import type { VaultFs } from '../vault/fs'
import type { Block, Book } from './ast'
import { isbnDigits, validIsbn, type PublishInfo, type SeriesContext } from './book'
import { imageInfo, PRINT_DPI, printDpi, type ImagePlacement } from './images'
import { KDP_PAGES, KDP_TRIMS, type TrimId } from './presets'
import { authorOf } from '../pennames'

export type CheckState = 'ok' | 'todo' | 'optional'

/** The three books KDP makes from one manuscript, each with its own upload. */
export type KdpFormat = 'ebook' | 'paperback' | 'hardcover'

/** The page of KDP's upload form that asks for a check: Details, then Content. */
export type KdpPage = 'details' | 'content'

/** KDP's longest description, in characters. */
export const KDP_DESCRIPTION_MAX = 4000
/** KDP's keyword boxes. */
export const KDP_KEYWORDS = 7

export interface KdpCheck {
  id:
    | 'title'
    | 'author'
    | 'description'
    | 'keywords'
    | 'cover'
    | 'coverSize'
    | 'toc'
    | 'language'
    | 'series'
    | 'isbn'
    | 'ai'
    | 'trim'
    | 'pages'
    | 'images'
    | 'imageResolution'
    | 'markers'
  state: CheckState
  /** Where KDP's upload form asks for it. */
  page: KdpPage
  /** Values for the message, such as the cover's size. */
  vars?: Record<string, string | number>
}

export interface KdpInput {
  title: string
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  publish: PublishInfo
  /** The cover image's size in pixels, when there is one. */
  cover?: { width: number; height: number } | null
  /** The ebook preset includes a contents page. */
  toc: boolean
  series?: SeriesContext | null
  /**
   * Print: the trim size and the page count of the last print compile. Without it the list is
   * the Kindle ebook's, which alone needs a working table of contents and its own ISBN.
   */
  print?: { trim: TrimId; pages: number | null; binding: 'paperback' | 'hardcover' }
  /** The images the book shows, from `imageReport`. */
  images?: ImageReport | null
  /** Markers left in the text: TK placeholders, highlights, suggestions not yet resolved. */
  markers?: number
}

export interface ImageReport {
  /** Images in the scenes the book compiles. */
  count: number
  /** Not found in the project, or on the web: the book leaves them out. */
  missing: number
  web: number
  /** Below 300 dpi in print at the trim size, and the lowest resolution. */
  low: number
  lowest: number | null
}

/** What the book's images are worth in print: found, in the project, sharp enough at `trim`. */
export async function imageReport(book: Book, fs: VaultFs, trim: TrimId): Promise<ImageReport> {
  const out: ImageReport = { count: 0, missing: 0, web: 0, low: 0, lowest: null }
  const sizes = new Map<string, { width: number; height: number } | null>()
  const check = async (src: string, width: number, placement: ImagePlacement) => {
    out.count++
    if (/^[a-z]+:/i.test(src)) {
      out.web++
      return
    }
    if (!sizes.has(src))
      sizes.set(src, imageInfo(await fs.readBytes(src).catch(() => new Uint8Array())))
    const size = sizes.get(src)
    if (!size) {
      out.missing++
      return
    }
    const dpi = printDpi(size, { width, placement }, { trim })
    if (dpi < PRINT_DPI) {
      out.low++
      out.lowest = Math.min(out.lowest ?? dpi, dpi)
    }
  }
  const walk = async (bs: Block[]) => {
    for (const b of bs) {
      if (b.t === 'quote') await walk(b.blocks)
      else if (b.t === 'list') for (const i of b.items) await walk(i)
      else if (b.t === 'image')
        await check(b.src, b.width ?? 100, b.spread ? 'spread' : b.page ? 'page' : 'inline')
    }
  }
  for (const sec of book.sections) {
    if (sec.image) await check(sec.image.src, sec.image.width ?? 100, 'chapter')
    await walk(sec.blocks)
  }
  return out
}

/**
 * What KDP asks for one format, in the order of its upload form: Details, then Content. KDP's
 * ebook cover: 1,600 × 2,560 px is ideal; 625 × 1,000 px is the minimum.
 */
export function kdpChecklist(i: KdpInput): KdpCheck[] {
  const p = i.publish
  const description = p.description?.trim() ?? ''
  const keywords = p.keywords?.length ?? 0
  const out: KdpCheck[] = [
    { id: 'language', page: 'details', state: 'ok', vars: { language: i.language } },
    { id: 'title', page: 'details', state: i.title.trim() ? 'ok' : 'todo' },
  ]
  if (i.series)
    out.push({
      id: 'series',
      page: 'details',
      state: i.series.name.trim() && i.series.number ? 'ok' : 'todo',
    })
  out.push(
    { id: 'author', page: 'details', state: authorOf(p, i.language).name ? 'ok' : 'todo' },
    {
      id: 'description',
      page: 'details',
      state: description && description.length <= KDP_DESCRIPTION_MAX ? 'ok' : 'todo',
      vars: {
        count: description.length,
        max: KDP_DESCRIPTION_MAX,
        hint: description.length > KDP_DESCRIPTION_MAX ? 'descriptionLong' : 'description',
      },
    },
    {
      id: 'keywords',
      page: 'details',
      state: keywords && keywords <= KDP_KEYWORDS ? 'ok' : 'todo',
      vars: { count: keywords },
    },
  )
  // Content: the manuscript, then the cover, the AI question, the ISBN and print options.
  if (!i.print) out.push({ id: 'toc', page: 'content', state: i.toc ? 'ok' : 'todo' })
  if (i.markers !== undefined)
    out.push({
      id: 'markers',
      page: 'content',
      state: i.markers ? 'todo' : 'ok',
      vars: { count: i.markers, hint: i.markers ? 'markersTodo' : 'markers' },
    })
  const im = i.images
  if (im?.count) {
    const left = im.missing + im.web
    out.push({
      id: 'images',
      page: 'content',
      state: left ? 'todo' : 'ok',
      vars: {
        count: im.count,
        missing: im.missing,
        web: im.web,
        hint: left ? 'imagesTodo' : 'images',
      },
    })
    if (i.print)
      out.push({
        id: 'imageResolution',
        page: 'content',
        state: im.low ? 'todo' : 'ok',
        vars: {
          count: im.low,
          dpi: im.lowest ?? 0,
          trim: i.print.trim,
          hint: im.low ? 'imageResolutionTodo' : 'imageResolution',
        },
      })
  }
  out.push({ id: 'cover', page: 'content', state: p.cover ? 'ok' : 'todo' })
  if (p.cover && i.cover) {
    const { width: w, height: h } = i.cover
    const ratio = h / w
    out.push({
      id: 'coverSize',
      page: 'content',
      state: w >= 625 && h >= 1000 && ratio >= 1.5 && ratio <= 1.7 ? 'ok' : 'todo',
      vars: { width: w, height: h },
    })
  }
  out.push({ id: 'ai', page: 'content', state: p.aiUse ? 'ok' : 'todo' })
  // The ebook's own ISBN for Kindle, the print one for paper; both optional.
  const isbn = i.print ? p.isbn : p.ebookIsbn
  out.push({
    id: 'isbn',
    page: 'content',
    state: isbnDigits(isbn)
      ? validIsbn(isbn!)
        ? 'ok'
        : 'todo'
      : isbn?.trim()
        ? 'todo'
        : 'optional',
    vars: { hint: i.print ? 'isbn' : 'isbnEbook' },
  })
  if (i.print) {
    const { binding, trim, pages } = i.print
    out.push({
      id: 'trim',
      page: 'content',
      state: KDP_TRIMS[binding].includes(trim) ? 'ok' : 'todo',
      vars: { trim },
    })
    // Not counted yet is still to do: KDP sizes the cover's spine from it.
    const range = KDP_PAGES[binding]
    out.push({
      id: 'pages',
      page: 'content',
      state: pages !== null && pages >= range.min && pages <= range.max ? 'ok' : 'todo',
      vars: {
        pages: pages ?? 0,
        min: range.min,
        max: range.max,
        hint: pages === null ? 'pagesTodo' : 'pages',
      },
    })
  }
  return out
}
