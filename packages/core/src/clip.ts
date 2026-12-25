import MarkdownIt from 'markdown-it'
import type { Entry } from './world/world'

/**
 * Web clips (docs: Inbox and research capture, phase 3). A page the writer keeps is stored as two
 * files on a Source, beside its other media: the article as Markdown (`… article.md`, its
 * pictures next to it) and the page as it looked, one HTML file with its pictures and styles
 * inside (`… page 2026-11-05.html`). Scrivener's saved web pages come in as the second kind.
 *
 * Reading the article out of a page needs a DOM, so that part lives in the app; what is here
 * works on strings and bytes and runs anywhere.
 */

/** A file the page needs: a picture, a style sheet, a font. */
export interface PageResource {
  url: string
  type: string
  data: Uint8Array
}

/** Bytes as base64, without Node's Buffer. */
export function toBase64(data: Uint8Array): string {
  let s = ''
  for (let i = 0; i < data.length; i += 0x8000)
    s += String.fromCharCode(...data.subarray(i, i + 0x8000))
  return btoa(s)
}

const dataUrl = (r: PageResource) =>
  `data:${(r.type || 'application/octet-stream').split(';')[0]};base64,${toBase64(r.data)}`

const resolve = (ref: string, base: string) => {
  try {
    return new URL(ref.trim().replace(/&amp;/g, '&'), base).toString()
  } catch {
    return null
  }
}

/** The day a copy was taken, `2026-11-05`, in local time. */
export function clipDay(at: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${at.getFullYear()}-${p(at.getMonth() + 1)}-${p(at.getDate())}`
}

/** A day as CSL's date, `{ 'date-parts': [[2026, 11, 5]] }`. */
export function cslDay(day: string): { 'date-parts': number[][] } {
  return { 'date-parts': [day.split('-').map(Number)] }
}

/** Names a kept copy carries its day in: `Lamps page 2026-11-05.html`. */
export function pageCopyName(title: string, at: Date): string {
  return `${title} page ${clipDay(at)}.html`
}

export function articleName(title: string): string {
  return `${title} article.md`
}

/** CSS with its `url(…)` references swapped for the files given, and its own imports dropped. */
function inlineCss(css: string, base: string, find: (u: string) => PageResource | undefined) {
  return css
    .replace(/@import[^;]+;/g, '')
    .replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (all, _q: string, ref: string) => {
      if (/^(data|blob):/i.test(ref)) return all
      const u = resolve(ref, base)
      const r = u ? find(u) : undefined
      return r ? `url("${dataUrl(r)}")` : all
    })
}

/**
 * The page as one HTML file that opens anywhere with nothing to fetch: its scripts, frames and
 * event handlers taken out, its style sheets and pictures put inside, its links left pointing at
 * the web. A line at the top says where and when it was taken.
 */
export function singleFilePage(
  html: string,
  url: string,
  resources: PageResource[],
  opts: { at: Date; note?: string } = { at: new Date() },
): string {
  const byUrl = new Map(resources.map((r) => [r.url.split('#')[0]!, r]))
  const find = (u: string) => byUrl.get(u.split('#')[0]!)
  const decoder = new TextDecoder()
  let out = html
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<script\b[^>]*\/>/gi, '')
    .replace(/<noscript\b[\s\S]*?<\/noscript\s*>/gi, '')
    .replace(/<(iframe|frame|object|embed)\b[\s\S]*?(<\/\1\s*>|\/>)/gi, '')
    .replace(/<base\b[^>]*>/gi, '')
    .replace(/<meta\b[^>]*http-equiv\s*=\s*["']?(refresh|content-security-policy)[^>]*>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src|action)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"')
  // Style sheets: a link becomes the sheet itself.
  out = out.replace(/<link\b[^>]*>/gi, (tag) => {
    if (!/rel\s*=\s*["']?[^"'>]*stylesheet/i.test(tag)) {
      return /rel\s*=\s*["']?[^"'>]*(preload|prefetch|modulepreload|manifest)/i.test(tag) ? '' : tag
    }
    const href = /href\s*=\s*(["'])([^"']*)\1/i.exec(tag)?.[2]
    const u = href ? resolve(href, url) : null
    const r = u ? find(u) : undefined
    if (!r) return tag
    return `<style>${inlineCss(decoder.decode(r.data), u!, find)}</style>`
  })
  out = out.replace(
    /<style\b([^>]*)>([\s\S]*?)<\/style\s*>/gi,
    (_a, attrs: string, css: string) => {
      return `<style${attrs}>${inlineCss(css, url, find)}</style>`
    },
  )
  out = out.replace(/\sstyle\s*=\s*(["'])([\s\S]*?)\1/gi, (_a, q: string, css: string) => {
    return ` style=${q}${inlineCss(css, url, find).replace(new RegExp(q, 'g'), q === '"' ? "'" : '"')}${q}`
  })
  // Pictures and other files the markup points at.
  out = out.replace(
    /(<(?:img|source|input|video|audio|image)\b[^>]*?\s(?:src|poster|href|xlink:href)\s*=\s*)(["'])([^"']*)\2/gi,
    (all, head: string, q: string, ref: string) => {
      const u = resolve(ref, url)
      const r = u ? find(u) : undefined
      return r ? `${head}${q}${dataUrl(r)}${q}` : all
    },
  )
  out = out.replace(
    /\s(srcset)\s*=\s*(["'])([^"']*)\2/gi,
    (_a, _n: string, q: string, set: string) => {
      // One picture is enough in a copy: the first candidate that came with the page.
      const first = set
        .split(',')
        .map((c) => c.trim().split(/\s+/)[0]!)
        .map((c) => resolve(c, url))
        .find((u) => u && find(u))
      return first ? ` srcset=${q}${dataUrl(find(first)!)}${q}` : ''
    },
  )
  // Links stay on the web.
  out = out.replace(
    /(<a\b[^>]*?\shref\s*=\s*)(["'])([^"']*)\2/gi,
    (all, head: string, q: string, ref: string) => {
      if (/^(#|mailto:|tel:|data:)/i.test(ref)) return all
      const u = resolve(ref, url)
      return u ? `${head}${q}${u.replace(/"/g, '&quot;')}${q}` : all
    },
  )
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')
  const head = `<meta charset="utf-8"><meta name="shiro-clip" content="${esc(url)}" data-at="${opts.at.toISOString()}"><base href="${esc(url)}" target="_blank">`
  const banner = `<div style="all:initial;display:block;font:13px/1.4 system-ui,sans-serif;padding:6px 12px;background:#f3f1ec;color:#3b3a36;border-bottom:1px solid #d9d6cf">${esc(opts.note ?? `${url} · ${clipDay(opts.at)}`)}</div>`
  out = out.replace(/<meta\b[^>]*charset[^>]*>/gi, '')
  out = /<head\b[^>]*>/i.test(out)
    ? out.replace(/<head\b[^>]*>/i, (h) => `${h}${head}`)
    : `${head}${out}`
  out = /<body\b[^>]*>/i.test(out)
    ? out.replace(/<body\b[^>]*>/i, (b) => `${b}${banner}`)
    : `${banner}${out}`
  return /^\s*<!doctype/i.test(out) ? out : `<!doctype html>\n${out}`
}

/** The files a page's markup and inline styles point at, as full addresses, pictures first. */
export function pageResourceUrls(html: string, url: string): { css: string[]; files: string[] } {
  const css = new Set<string>()
  const files = new Set<string>()
  const clean = html
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<noscript\b[\s\S]*?<\/noscript\s*>/gi, '')
  for (const m of clean.matchAll(/<link\b[^>]*>/gi)) {
    if (!/rel\s*=\s*["']?[^"'>]*stylesheet/i.test(m[0])) continue
    const href = /href\s*=\s*(["'])([^"']*)\1/i.exec(m[0])?.[2]
    const u = href ? resolve(href, url) : null
    if (u && /^https?:/.test(u)) css.add(u)
  }
  for (const m of clean.matchAll(
    /<(?:img|source|video)\b[^>]*?\s(?:src|poster)\s*=\s*(["'])([^"']*)\1/gi,
  )) {
    const u = resolve(m[2]!, url)
    if (u && /^https?:/.test(u)) files.add(u)
  }
  for (const m of clean.matchAll(/\ssrcset\s*=\s*(["'])([^"']*)\1/gi)) {
    const first = m[2]!.split(',')[0]?.trim().split(/\s+/)[0]
    const u = first ? resolve(first, url) : null
    if (u && /^https?:/.test(u)) files.add(u)
  }
  for (const u of cssUrls(clean, url)) files.add(u)
  return { css: [...css], files: [...files] }
}

/** The pictures and fonts a style sheet points at. */
export function cssUrls(css: string, base: string): string[] {
  const out: string[] = []
  for (const m of css.matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g)) {
    if (/^(data|blob):/i.test(m[2]!)) continue
    const u = resolve(m[2]!, base)
    if (u && /^https?:/.test(u)) out.push(u)
  }
  return out
}

/** Where a kept page came from and when, read back from the copy. */
export function pageCopyInfo(html: string): { url?: string; at?: string } {
  const m = /<meta name="shiro-clip" content="([^"]*)" data-at="([^"]*)"/.exec(html)
  if (m)
    return {
      url: m[1]!
        .replace(/&quot;/g, '"')
        .replace(/&lt;/g, '<')
        .replace(/&amp;/g, '&'),
      at: m[2],
    }
  return {}
}

// --- A Source's clip files ---

const PAGE = /\.html?$/i
const DAY = /(\d{4}-\d{2}-\d{2})\.html?$/i

/** The Source's kept copy of a page: its newest HTML file. */
export function sourcePage(e: Entry): string | null {
  const pages = e.media.filter((p) => PAGE.test(p))
  return (
    pages.sort((a, b) => (DAY.exec(b)?.[1] ?? '').localeCompare(DAY.exec(a)?.[1] ?? ''))[0] ?? null
  )
}

/** The day the copy was taken, from its name or the Source's `accessed` date. */
export function sourcePageDay(e: Entry, page = sourcePage(e)): string | null {
  const day = page ? DAY.exec(page)?.[1] : undefined
  if (day) return day
  const parts = (e.data.csl as { accessed?: { 'date-parts'?: unknown[][] } } | undefined)
    ?.accessed?.['date-parts']?.[0]
  if (!parts || parts.length < 3) return null
  const p = (n: unknown) => String(n).padStart(2, '0')
  return `${parts[0]}-${p(parts[1])}-${p(parts[2])}`
}

/** The article read out of the page, in Markdown. */
export function sourceArticle(e: Entry): string | null {
  return e.media.find((p) => /\.md$/i.test(p)) ?? null
}

// --- Safari web archives (Scrivener keeps saved web pages as these) ---

export interface WebArchive {
  url: string
  type: string
  encoding?: string
  data: Uint8Array
  resources: PageResource[]
}

type PlistValue =
  null | boolean | number | string | Uint8Array | Date | PlistValue[] | { [k: string]: PlistValue }

/** Reads an Apple binary property list (`bplist00`). */
export function readBinaryPlist(buf: Uint8Array): PlistValue {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  if (new TextDecoder().decode(buf.subarray(0, 8)) !== 'bplist00')
    throw new Error('Not a binary plist')
  const t = buf.length - 32
  const offsetSize = buf[t + 6]!
  const refSize = buf[t + 7]!
  const uint = (at: number, size: number) => {
    let n = 0
    for (let i = 0; i < size; i++) n = n * 256 + buf[at + i]!
    return n
  }
  const count = uint(t + 8, 8)
  const top = uint(t + 16, 8)
  const table = uint(t + 24, 8)
  const offsets = Array.from({ length: count }, (_, i) => uint(table + i * offsetSize, offsetSize))
  const seen = new Set<number>()
  const read = (ref: number): PlistValue => {
    if (seen.has(ref)) throw new Error('Loop in plist')
    seen.add(ref)
    try {
      return readAt(offsets[ref]!)
    } finally {
      seen.delete(ref)
    }
  }
  const length = (at: number): [number, number] => {
    const low = buf[at]! & 0x0f
    if (low !== 0x0f) return [low, at + 1]
    const size = 1 << (buf[at + 1]! & 0x0f)
    return [uint(at + 2, size), at + 2 + size]
  }
  const readAt = (at: number): PlistValue => {
    const m = buf[at]!
    const hi = m >> 4
    switch (hi) {
      case 0x0:
        return m === 0x09 ? true : m === 0x08 ? false : null
      case 0x1: {
        const size = 1 << (m & 0x0f)
        return uint(at + 1, size)
      }
      case 0x2:
        return (m & 0x0f) === 2 ? view.getFloat32(at + 1) : view.getFloat64(at + 1)
      case 0x3:
        return new Date(Date.UTC(2001, 0, 1) + view.getFloat64(at + 1) * 1000)
      case 0x4: {
        const [n, start] = length(at)
        return buf.subarray(start, start + n)
      }
      case 0x5: {
        const [n, start] = length(at)
        return new TextDecoder('latin1').decode(buf.subarray(start, start + n))
      }
      case 0x6: {
        const [n, start] = length(at)
        let s = ''
        for (let i = 0; i < n; i++) s += String.fromCharCode(view.getUint16(start + i * 2))
        return s
      }
      case 0x8:
        return uint(at + 1, (m & 0x0f) + 1)
      case 0xa: {
        const [n, start] = length(at)
        return Array.from({ length: n }, (_, i) => read(uint(start + i * refSize, refSize)))
      }
      case 0xd: {
        const [n, start] = length(at)
        const out: Record<string, PlistValue> = {}
        for (let i = 0; i < n; i++) {
          const k = read(uint(start + i * refSize, refSize))
          out[String(k)] = read(uint(start + (n + i) * refSize, refSize))
        }
        return out
      }
      default:
        return null
    }
  }
  return read(top)
}

/** A Safari web archive: the page, and the pictures, styles and frames saved with it. */
export function readWebArchive(buf: Uint8Array): WebArchive | null {
  let root: PlistValue
  try {
    root = readBinaryPlist(buf)
  } catch {
    return null
  }
  const obj = (v: PlistValue) =>
    v &&
    typeof v === 'object' &&
    !(v instanceof Uint8Array) &&
    !(v instanceof Date) &&
    !Array.isArray(v)
      ? v
      : null
  const res = (v: PlistValue): PageResource | null => {
    const r = obj(v)
    const data = r?.WebResourceData
    if (!r || !(data instanceof Uint8Array)) return null
    return {
      url: String(r.WebResourceURL ?? ''),
      type: String(r.WebResourceMIMEType ?? ''),
      data,
    }
  }
  const top = obj(root)
  if (!top) return null
  const main = res(top.WebMainResource ?? null)
  if (!main) return null
  const resources: PageResource[] = []
  const walk = (a: PlistValue) => {
    const o = obj(a)
    if (!o) return
    for (const s of Array.isArray(o.WebSubresources) ? o.WebSubresources : []) {
      const r = res(s)
      if (r) resources.push(r)
    }
    for (const f of Array.isArray(o.WebSubframeArchives) ? o.WebSubframeArchives : []) walk(f)
  }
  walk(root)
  const enc = obj(top.WebMainResource ?? null)?.WebResourceTextEncodingName
  return {
    ...main,
    ...(typeof enc === 'string' && enc ? { encoding: enc } : {}),
    resources,
  }
}

/** Text in the encoding a page says it is in, UTF-8 when it says nothing Shiro knows. */
export function decodePage(data: Uint8Array, encoding?: string): string {
  const head = new TextDecoder('latin1').decode(data.subarray(0, 2048))
  const named = encoding || /<meta[^>]+charset\s*=\s*["']?([\w-]+)/i.exec(head)?.[1] || 'utf-8'
  try {
    return new TextDecoder(named.toLowerCase()).decode(data)
  } catch {
    return new TextDecoder().decode(data)
  }
}

/** A web archive as one HTML page, as Shiro keeps pages. */
export function webArchivePage(a: WebArchive, at: Date): string {
  return singleFilePage(decodePage(a.data, a.encoding), a.url, a.resources, { at })
}

// --- Reading a clip ---

const reader = new MarkdownIt('commonmark', { html: false, linkify: true }).enable([
  'table',
  'strikethrough',
])
reader.validateLink = (url) =>
  /^(https?:|mailto:|#|data:image\/)/i.test(url) || !/^[a-z][\w+.-]*:/i.test(url)

/**
 * A clip's article as HTML for reading: no markup of the page's own gets through. Pictures named
 * beside the article are given addresses by `picture` (blob URLs in the app).
 */
export function articleHtml(markdown: string, picture: (name: string) => string | null): string {
  const env = {}
  const tokens = reader.parse(markdown, env)
  for (const t of tokens)
    for (const c of t.children ?? []) {
      if (c.type === 'image') {
        const src = String(c.attrGet('src') ?? '')
        const local = /^[a-z][\w+.-]*:/i.test(src) ? null : picture(decodeURIComponent(src))
        if (local) c.attrSet('src', local)
        else if (!/^(https?:|data:image\/)/i.test(src)) c.attrSet('src', '')
      }
      if (c.type === 'link_open') {
        c.attrSet('target', '_blank')
        c.attrSet('rel', 'noopener noreferrer')
      }
    }
  return reader.renderer.render(tokens, reader.options, env)
}
