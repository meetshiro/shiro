import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate'

/**
 * Copies to give (docs/reader-delivery, step 3): the files a copy carries, checked before the
 * server keeps them, and the stamp a download through a reader's own link gets.
 */

export type CopyFileKind = 'epub' | 'pdf'
export const COPY_FILE_KINDS: readonly CopyFileKind[] = ['epub', 'pdf']
export const COPY_FILE_MAX_BYTES: Record<CopyFileKind, number> = {
  epub: 50 * 1024 * 1024,
  pdf: 100 * 1024 * 1024,
}
/** Downloads per reader's own link when the writer does not choose. */
export const COPY_PER_READER = 3
/** Kindle sends a reader may ask for, per reader's link or per address on an open copy. */
export const COPY_KINDLE_PER_READER = 3
/** And per copy, in an hour. */
export const COPY_KINDLE_PER_HOUR = 20

const MIMETYPE = 'application/epub+zip'

function unzip(data: Uint8Array): Record<string, Uint8Array> | null {
  try {
    return unzipSync(data)
  } catch {
    return null
  }
}

/** Where the OPF is, from `META-INF/container.xml`. */
function opfPath(files: Record<string, Uint8Array>): string | null {
  const c = files['META-INF/container.xml']
  if (!c) return null
  const m = /<rootfile\b[^>]*\bfull-path="([^"]+)"/.exec(strFromU8(c))
  return m && files[m[1]!] ? m[1]! : null
}

/**
 * Whether bytes are an EPUB: a zip whose first entry is `mimetype`, holding
 * `application/epub+zip`, with `META-INF/container.xml` naming an OPF that is there.
 */
export function checkEpub(data: Uint8Array): boolean {
  // The first local file header names `mimetype`, as the format asks.
  if (data.length < 60 || data[0] !== 0x50 || data[1] !== 0x4b || data[2] !== 0x03) return false
  const nameLen = data[26]! | (data[27]! << 8)
  if (strFromU8(data.subarray(30, 30 + nameLen)) !== 'mimetype') return false
  const files = unzip(data)
  if (!files?.mimetype || strFromU8(files.mimetype).trim() !== MIMETYPE) return false
  return !!opfPath(files)
}

/** Whether bytes are a PDF: `%PDF-` at the start and `%%EOF` near the end. */
export function checkPdf(data: Uint8Array): boolean {
  if (data.length < 16) return false
  if (strFromU8(data.subarray(0, 5)) !== '%PDF-') return false
  const tail = strFromU8(data.subarray(Math.max(0, data.length - 1024)))
  return tail.includes('%%EOF')
}

export function checkCopyFile(kind: CopyFileKind, data: Uint8Array): boolean {
  return kind === 'epub' ? checkEpub(data) : checkPdf(data)
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** The line at the top of the copyright page. */
export function copyForText(name: string, lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'): string {
  if (lang === 'fr') return `Exemplaire de\u00a0: ${name}`
  if (lang === 'de') return `Exemplar für ${name}`
  if (lang === 'es') return `Ejemplar para ${name}`
  return `Copy for ${name}`
}

/** The page the stamp goes on: the copyright page, else the first page in the spine. */
function stampPage(files: Record<string, Uint8Array>, opf: string): string | null {
  const copyright = Object.keys(files).find((f) => /copyright[^/]*\.x?html$/i.test(f))
  if (copyright) return copyright
  const text = strFromU8(files[opf]!)
  const base = opf.includes('/') ? opf.slice(0, opf.lastIndexOf('/') + 1) : ''
  const first = /<itemref\b[^>]*\bidref="([^"]+)"/.exec(text)?.[1]
  if (!first) return null
  const item = new RegExp(
    `<item\\b[^>]*\\bid="${first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*>`,
  ).exec(text)?.[0]
  const href = item && /\bhref="([^"]+)"/.exec(item)?.[1]
  if (!href) return null
  const path = base + decodeURIComponent(href)
  return files[path] ? path : null
}

/**
 * Stamps an EPUB for one reader: "Copy for {name}" at the top of the copyright page, and
 * `shiro:copy-for` in the OPF with the date. The book's text does not change. Returns the bytes
 * unchanged when the file cannot be read as an EPUB.
 */
export function watermarkEpub(
  data: Uint8Array,
  name: string,
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
  at: Date = new Date(),
): Uint8Array {
  const files = unzip(data)
  const opf = files && opfPath(files)
  if (!files || !opf) return data
  const line = copyForText(name, lang)
  const page = stampPage(files, opf)
  if (page) {
    const html = strFromU8(files[page]!)
    const stamped = html.replace(
      /<body\b[^>]*>/i,
      (m) =>
        `${m}\n<p class="shiro-copy-for" style="text-align:center;font-size:0.8em;margin:0 0 1.5em">${esc(line)}</p>`,
    )
    files[page] = strToU8(stamped)
  }
  const meta = `<meta property="shiro:copy-for">${esc(name)}</meta>\n<meta property="shiro:copy-date">${at.toISOString().slice(0, 10)}</meta>\n`
  let text = strFromU8(files[opf]!)
  // The `shiro` prefix, declared once on the package element.
  if (!/prefix="[^"]*shiro:/.test(text))
    text = text.replace(/<package\b([^>]*)>/, (m, attrs: string) =>
      /\bprefix="/.test(attrs)
        ? m.replace(/\bprefix="/, 'prefix="shiro: https://meetshiro.com/ns/epub# ')
        : `<package${attrs} prefix="shiro: https://meetshiro.com/ns/epub#">`,
    )
  text = text.replace(/<\/metadata>/, `${meta}</metadata>`)
  files[opf] = strToU8(text)
  // `mimetype` first and stored, as readers expect.
  const out: Zippable = { mimetype: [files.mimetype ?? strToU8(MIMETYPE), { level: 0 }] }
  for (const [k, v] of Object.entries(files)) if (k !== 'mimetype') out[k] = v
  return zipSync(out, { level: 6 })
}

/** A file name for a download: the title, made safe. */
export function copyFileName(title: string, kind: CopyFileKind): string {
  const base =
    title
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^\w\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .slice(0, 80) || 'book'
  return `${base}.${kind}`
}

/** Which store's steps the download page opens first, from the browser. */
export type ReadingApp = 'kindle' | 'kobo' | 'apple' | 'google' | 'other'
export function guessReadingApp(userAgent: string): ReadingApp {
  if (/Kindle|Silk/i.test(userAgent)) return 'kindle'
  if (/Kobo/i.test(userAgent)) return 'kobo'
  if (/iPhone|iPad|Macintosh/i.test(userAgent)) return 'apple'
  if (/Android/i.test(userAgent)) return 'google'
  return 'other'
}
