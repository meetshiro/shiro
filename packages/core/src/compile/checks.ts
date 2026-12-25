/**
 * Checks before export (docs/export-styles): a short list under the Export button, each line
 * leading to its fix. They read the edition as it will compile.
 */
import { plain, type Block, type Book } from './ast'
import { isbnDigits, validIsbn, type PublishInfo, type SeriesContext } from './book'
import { STORE_NAMES, type StoreId } from './editions'
import { embeds, type Embedding } from './fonts'
import type { ImageReport } from './kdp'
import { KDP_PAGES, type CompileSettings } from './presets'
import { screenPictures } from './screens'

export type CheckLevel = 'ok' | 'warn' | 'error'

/** Where a check's fix is. */
export type CheckFix = 'details' | 'cover' | 'style' | 'stores' | 'write' | 'images' | 'edition'

export interface ExportCheck {
  id:
    | 'markers'
    | 'alt'
    | 'resolution'
    | 'missing-images'
    | 'font-missing'
    | 'font-licence'
    | 'store-links'
    | 'cover'
    | 'isbn'
    | 'pages'
    | 'accessible'
    | 'empty'
    | 'screen-long'
    | 'screen-empty'
  level: CheckLevel
  vars?: Record<string, string | number>
  fix?: CheckFix
}

export interface CheckInput {
  book: Book
  settings: CompileSettings
  publish: PublishInfo
  series?: SeriesContext | null
  /** The stores the edition comes out for. */
  stores?: StoreId[]
  /** Markers left in the text: TK, highlights, open suggestions. */
  markers?: number
  /** Print images, as `imageReport` read them. */
  images?: ImageReport | null
  /** The style's families: found, and what their licence allows. */
  fonts?: { family: string; found: boolean; embedding?: Embedding }[]
  /** Pages of the last print layout, when known. */
  pages?: number | null
  hasCover?: boolean
  /** A KDP print edition: paperback or hardcover. */
  binding?: 'paperback' | 'hardcover' | null
}

function imagesIn(bs: Block[], out: { alt: string }[]) {
  for (const b of bs) {
    if (b.t === 'image') out.push({ alt: b.alt })
    // A screen's picture: the photo's words are its alternative text.
    else if (b.t === 'screen') {
      for (const f of b.fields) if (f.src) out.push({ alt: plain(f.runs) })
    } else if (b.t === 'quote' || b.t === 'callout' || b.t === 'verse' || b.t === 'letter')
      imagesIn(b.blocks, out)
    else if (b.t === 'list') b.items.forEach((i) => imagesIn(i, out))
  }
}

/** The checks for one edition, worst first. */
export function exportChecks(i: CheckInput): ExportCheck[] {
  const out: ExportCheck[] = []
  const { book, settings: s } = i
  const ebook = s.format === 'epub'
  const print = s.format === 'pdf'
  if (!book.sections.some((x) => x.role === 'body' && x.blocks.length))
    out.push({ id: 'empty', level: 'error', fix: 'edition' })
  if (i.markers) out.push({ id: 'markers', level: 'warn', vars: { n: i.markers }, fix: 'write' })

  // Images: alternative text in ebooks, resolution in print.
  const imgs: { alt: string }[] = []
  for (const sec of book.sections) {
    imagesIn(sec.blocks, imgs)
    if (sec.image && sec.image.src !== book.design?.headingImage) imgs.push({ alt: sec.image.alt })
  }
  const noAlt = imgs.filter((x) => !x.alt.trim()).length
  if (ebook && noAlt) out.push({ id: 'alt', level: 'warn', vars: { n: noAlt }, fix: 'images' })
  if (i.images?.missing)
    out.push({ id: 'missing-images', level: 'warn', vars: { n: i.images.missing }, fix: 'images' })
  if (print && i.images?.low)
    out.push({
      id: 'resolution',
      level: 'warn',
      vars: { n: i.images.low, dpi: i.images.lowest ?? 0 },
      fix: 'images',
    })

  // Fonts: found, and allowed in this format.
  for (const f of i.fonts ?? []) {
    if (!f.found)
      out.push({ id: 'font-missing', level: 'warn', vars: { family: f.family }, fix: 'style' })
    else if (f.embedding && (ebook || print) && !embeds(f.embedding, print ? 'pdf' : 'epub'))
      out.push({ id: 'font-licence', level: 'error', vars: { family: f.family }, fix: 'style' })
  }

  // Store links: this edition's stores, for the books its back matter names.
  if (ebook && (i.stores?.length || s.back.alsoBy || s.back.readingOrder || s.back.teaser)) {
    const others = i.series?.books.filter((b) => !b.current) ?? []
    for (const store of i.stores ?? []) {
      const missing = others.filter((b) => !b.links?.[store] && !b.links?.other).map((b) => b.title)
      if (missing.length)
        out.push({
          id: 'store-links',
          level: 'warn',
          vars: {
            store: STORE_NAMES[store] || store,
            books: missing.join(', '),
            n: missing.length,
          },
          fix: 'stores',
        })
    }
  }

  if (ebook && i.hasCover === false) out.push({ id: 'cover', level: 'warn', fix: 'cover' })
  const isbn = ebook ? i.publish.ebookIsbn || i.publish.isbn : i.publish.isbn
  if (isbn && (!isbnDigits(isbn) || !validIsbn(isbn)))
    out.push({ id: 'isbn', level: 'error', vars: { isbn }, fix: 'details' })
  if (print && i.binding && i.pages) {
    const r = KDP_PAGES[i.binding]
    if (i.pages < r.min || i.pages > r.max)
      out.push({
        id: 'pages',
        level: 'error',
        vars: { n: i.pages, min: r.min, max: r.max },
        fix: 'edition',
      })
  }
  // Story screens: one with nothing typed in it, and, in print, one too long for a page (a
  // screen is never split across pages, so a longer one would run off it).
  const screens: Extract<Block, { t: 'screen' }>[] = []
  const findScreens = (bs: Block[]) => {
    for (const b of bs)
      if (b.t === 'screen') screens.push(b)
      else if (b.t === 'list') b.items.forEach(findScreens)
      else if ('blocks' in b && Array.isArray(b.blocks)) findScreens(b.blocks as Block[])
  }
  for (const sec of book.sections) findScreens(sec.blocks)
  const blank = screens.filter((b) => !b.fields.some((f) => plain(f.runs).trim() || f.src)).length
  if (blank) out.push({ id: 'screen-empty', level: 'warn', vars: { n: blank }, fix: 'write' })
  const long = screens.filter(
    (b) =>
      b.fields.reduce((n, f) => n + plain(f.runs).length + 40, 0) +
        (screenPictures(b.fields).length ? 900 : 0) >
      2200,
  ).length
  if (print && long) out.push({ id: 'screen-long', level: 'warn', vars: { n: long }, fix: 'write' })
  if (ebook && !noAlt) out.push({ id: 'accessible', level: 'ok' })
  const rank = { error: 0, warn: 1, ok: 2 }
  return out.sort((a, b) => rank[a.level] - rank[b.level])
}
