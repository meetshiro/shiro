import {
  articleName,
  clipDay,
  cssUrls,
  decodePage,
  pageCopyName,
  pageResourceUrls,
  safeTitle,
  singleFilePage,
  splitPersonName,
  type CslItem,
  type CslName,
  type PageResource,
} from '@shiro/core'
import { useBackend } from '../backend/types'

/**
 * Clipping a web page (docs: Inbox and research capture, phase 3): the article read out of it as
 * Markdown with its pictures, a copy of the page as it looked, and its citation details. Shiro
 * fetches a page only when the writer asks, never in the background.
 */

/** What came back for an address: where it ended up, its type and its bytes. */
export interface Got {
  url: string
  type: string
  data: Uint8Array
}
export type Getter = (url: string) => Promise<Got>

/** Pages bigger than this are not kept. */
const MAX_PAGE = 8 * 1024 * 1024
const MAX_FILE = 4 * 1024 * 1024
const MAX_ALL = 24 * 1024 * 1024
const MAX_FILES = 80

/**
 * Gets an address the platform's way: past CORS on desktop, through Shiro Cloud on the web for a
 * signed-in writer, else the browser's own fetch. Call it in setup (it reads the backend there).
 */
export function pageGetter(): Getter {
  const backend = useBackend()
  return async (url) => {
    if (backend.getPage) return backend.getPage(url)
    if (backend.cloud?.reachable) return backend.cloud.getPage(url)
    const res = await (backend.fetch ?? fetch)(url, { redirect: 'follow' })
    if (!res.ok) throw new Error(`${res.status}`)
    return {
      url: res.url || url,
      type: res.headers.get('content-type') ?? '',
      data: new Uint8Array(await res.arrayBuffer()),
    }
  }
}

// --- Reading the article ---

const DROP =
  'script,style,noscript,template,iframe,object,embed,svg,canvas,form,button,input,select,textarea,nav,aside,footer,dialog,[hidden],[aria-hidden="true"],[role="navigation"],[role="banner"],[role="contentinfo"],[role="complementary"],[role="dialog"]'
const NOISE =
  /(^|[\s_-])(comments?|share|sharing|social|related|recommend|promo|advert|ads?|sponsor|newsletter|subscribe|signup|cookie|consent|sidebar|menu|breadcrumbs?|pagination|popup|modal|toolbar|byline-share|outbrain|taboola)($|[\s_-])/i

const textOf = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim()

/** The element holding the article: an <article>, the main part, or where the paragraphs are. */
function articleRoot(doc: Document): Element {
  const marked = doc.querySelector('[itemprop="articleBody"]')
  if (marked && textOf(marked).length > 200) return marked
  const articles = [...doc.querySelectorAll('article')].sort(
    (a, b) => textOf(b).length - textOf(a).length,
  )
  if (articles[0] && textOf(articles[0]).length > 200) return articles[0]
  const scores = new Map<Element, number>()
  for (const p of doc.querySelectorAll('p, pre, blockquote')) {
    const n = textOf(p).length
    if (n < 25) continue
    const s = 1 + Math.min(n / 100, 3) + (textOf(p).match(/,/g)?.length ?? 0) * 0.1
    const parent = p.parentElement
    if (parent) scores.set(parent, (scores.get(parent) ?? 0) + s)
    const grand = parent?.parentElement
    if (grand) scores.set(grand, (scores.get(grand) ?? 0) + s / 2)
  }
  let best: Element | null = null
  let top = 0
  for (const [el, s] of scores)
    if (s > top) {
      best = el
      top = s
    }
  return (
    best ??
    doc.querySelector('main, [role="main"], #content, .content') ??
    doc.body ??
    doc.documentElement
  )
}

function clean(root: Element) {
  for (const el of [...root.querySelectorAll(DROP)]) el.remove()
  for (const el of [...root.querySelectorAll('[class], [id]')]) {
    const name = `${el.getAttribute('class') ?? ''} ${el.getAttribute('id') ?? ''}`
    if (!NOISE.test(name)) continue
    // A box with real text in it stays, whatever it is called.
    if (el.querySelectorAll('p').length > 2 && textOf(el).length > 600) continue
    el.remove()
  }
}

interface MdState {
  base: string
  pictures: Map<string, string>
  names: (url: string) => string
}

const esc = (s: string) => s.replace(/([\\`*_[\]])/g, '\\$1')

function inline(node: Node, st: MdState): string {
  if (node.nodeType === 3) return esc((node.textContent ?? '').replace(/\s+/g, ' '))
  if (node.nodeType !== 1) return ''
  const el = node as Element
  const tag = el.tagName.toLowerCase()
  const kids = () => [...el.childNodes].map((c) => inline(c, st)).join('')
  const wrap = (m: string) => {
    const s = kids()
    const t = s.trim()
    if (!t) return s
    return s.replace(t, `${m}${t}${m}`)
  }
  switch (tag) {
    case 'br':
      return '\n'
    case 'em':
    case 'i':
    case 'cite':
      return wrap('*')
    case 'strong':
    case 'b':
      return wrap('**')
    case 'code':
    case 'kbd':
      return `\`${(el.textContent ?? '').replace(/`/g, "'")}\``
    case 'sup':
      return `^${kids().trim()}^`
    case 'a': {
      const s = kids()
      const href = el.getAttribute('href')
      if (!href || href.startsWith('#') || /^javascript:/i.test(href) || !s.trim()) return s
      try {
        return `[${s.trim()}](${new URL(href, st.base).toString().replace(/\)/g, '%29')})`
      } catch {
        return s
      }
    }
    case 'img':
      return picture(el, st)
    default:
      if (isBlock(tag)) return `\n${block(el, st)}\n`
      return kids()
  }
}

function picture(el: Element, st: MdState): string {
  const src =
    el.getAttribute('src') && !el.getAttribute('src')!.startsWith('data:')
      ? el.getAttribute('src')!
      : (el.getAttribute('data-src') ??
        el.getAttribute('srcset')?.split(',')[0]?.trim().split(/\s+/)[0])
  if (!src) return ''
  let url: string
  try {
    url = new URL(src, st.base).toString()
  } catch {
    return ''
  }
  if (!/^https?:/.test(url)) return ''
  const alt = (el.getAttribute('alt') ?? '').replace(/[[\]\n]/g, ' ').trim()
  if (!st.pictures.has(url)) st.pictures.set(url, st.names(url))
  return `![${alt}](<${st.pictures.get(url)}>)`
}

const BLOCKS = new Set([
  'p',
  'div',
  'section',
  'article',
  'main',
  'header',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'ul',
  'ol',
  'li',
  'blockquote',
  'pre',
  'hr',
  'figure',
  'figcaption',
  'table',
  'tr',
  'dl',
  'dt',
  'dd',
  'details',
  'summary',
])
const isBlock = (tag: string) => BLOCKS.has(tag)

function blocks(el: Element, st: MdState): string[] {
  const out: string[] = []
  let run = ''
  const flush = () => {
    const t = run
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
    if (t) out.push(t)
    run = ''
  }
  for (const c of el.childNodes) {
    if (c.nodeType === 1 && isBlock((c as Element).tagName.toLowerCase())) {
      flush()
      const b = block(c as Element, st)
      if (b.trim()) out.push(b)
    } else run += inline(c, st)
  }
  flush()
  return out
}

function block(el: Element, st: MdState): string {
  const tag = el.tagName.toLowerCase()
  const line = () =>
    [...el.childNodes]
      .map((c) => inline(c, st))
      .join('')
      .replace(/\s+/g, ' ')
      .trim()
  switch (tag) {
    case 'h1':
    case 'h2':
    case 'h3':
    case 'h4':
    case 'h5':
    case 'h6': {
      const t = line()
      return t ? `${'#'.repeat(Math.max(2, Number(tag[1])))} ${t}` : ''
    }
    case 'p':
    case 'summary':
    case 'dt':
      return [...el.childNodes]
        .map((c) => inline(c, st))
        .join('')
        .replace(/[ \t]*\n[ \t]*/g, '  \n')
        .replace(/[ \t]+/g, ' ')
        .trim()
    case 'hr':
      return '---'
    case 'pre':
      return `\`\`\`\n${(el.textContent ?? '').replace(/\n$/, '')}\n\`\`\``
    case 'blockquote':
      return blocks(el, st)
        .join('\n\n')
        .split('\n')
        .map((l) => (l ? `> ${l}` : '>'))
        .join('\n')
    case 'ul':
    case 'ol': {
      let n = 0
      return [...el.children]
        .filter((li) => li.tagName.toLowerCase() === 'li')
        .map((li) => {
          n++
          const mark = tag === 'ol' ? `${n}.` : '-'
          const body = blocks(li, st).join('\n\n')
          return body
            .split('\n')
            .map((l, i) =>
              i === 0 ? `${mark} ${l}` : l ? `${' '.repeat(mark.length + 1)}${l}` : '',
            )
            .join('\n')
        })
        .filter((l) => l.trim() !== '-' && l.trim())
        .join('\n')
    }
    case 'figure': {
      const parts = blocks(el, st)
      return parts.join('\n\n')
    }
    case 'figcaption': {
      const t = line()
      return t ? `*${t.replace(/^\*|\*$/g, '')}*` : ''
    }
    case 'table': {
      const rows = [...el.querySelectorAll('tr')].map((tr) =>
        [...tr.children].map((td) =>
          inline(td, st).replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim(),
        ),
      )
      if (!rows.length) return ''
      const width = Math.max(...rows.map((r) => r.length))
      const fill = (r: string[]) => [...r, ...Array(width - r.length).fill('')]
      const md = rows.map((r) => `| ${fill(r).join(' | ')} |`)
      md.splice(1, 0, `|${' --- |'.repeat(width)}`)
      return md.join('\n')
    }
    default:
      return blocks(el, st).join('\n\n')
  }
}

// --- Citation details ---

function metas(doc: Document, ...names: string[]): string[] {
  const out: string[] = []
  for (const n of names)
    for (const m of doc.querySelectorAll(`meta[name="${n}" i], meta[property="${n}" i]`)) {
      const v = m.getAttribute('content')?.trim()
      if (v) out.push(v)
    }
  return out
}

function jsonLd(doc: Document): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = []
  const take = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(take)
    else if (v && typeof v === 'object') {
      const o = v as Record<string, unknown>
      if (Array.isArray(o['@graph'])) take(o['@graph'])
      else out.push(o)
    }
  }
  for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      take(JSON.parse(s.textContent ?? ''))
    } catch {
      // A page's broken data is left out.
    }
  }
  const types = (o: Record<string, unknown>) =>
    ([] as unknown[]).concat(o['@type'] ?? []).map(String)
  return out.filter((o) =>
    types(o).some((t) =>
      /Article|BlogPosting|Report|ScholarlyArticle|WebPage|Book|Chapter/.test(t),
    ),
  )
}

const nameOf = (v: unknown): string[] =>
  Array.isArray(v)
    ? v.flatMap(nameOf)
    : typeof v === 'string'
      ? [v]
      : v && typeof v === 'object' && typeof (v as { name?: unknown }).name === 'string'
        ? [(v as { name: string }).name]
        : []

function person(s: string): CslName {
  const t = s.replace(/^by\s+/i, '').trim()
  return /\s/.test(t) || t.includes(',') ? splitPersonName(t) : { literal: t }
}

function dateParts(s: string): { 'date-parts': number[][] } | undefined {
  const m = /^(\d{4})(?:[-/](\d{1,2})(?:[-/](\d{1,2}))?)?/.exec(s.trim())
  if (!m) return undefined
  return {
    'date-parts': [
      [Number(m[1]), ...(m[2] ? [Number(m[2])] : []), ...(m[3] ? [Number(m[3])] : [])],
    ],
  }
}

/** A page's citation details from its meta tags and structured data, the way Zotero reads them. */
export function pageCitation(doc: Document, url: string): CslItem & { language?: string } {
  const ld = jsonLd(doc)[0] ?? {}
  const site =
    metas(
      doc,
      'citation_journal_title',
      'citation_conference_title',
      'og:site_name',
      'application-name',
    )[0] ??
    nameOf(ld.publisher)[0] ??
    nameOf(ld.isPartOf)[0]
  let title =
    metas(doc, 'citation_title', 'dc.title', 'og:title', 'twitter:title')[0] ??
    (typeof ld.headline === 'string' ? ld.headline : undefined) ??
    doc.querySelector('h1')?.textContent?.trim() ??
    doc.title.trim()
  if (site && title.endsWith(site))
    title = title.slice(0, -site.length).replace(/\s*[|–—·-]\s*$/, '')
  const authors = [
    ...new Set(
      metas(doc, 'citation_author').length
        ? metas(doc, 'citation_author')
        : nameOf(ld.author).length
          ? nameOf(ld.author)
          : metas(
              doc,
              'author',
              'dc.creator',
              'article:author',
              'parsely-author',
              'sailthru.author',
            ).filter((a) => !/^https?:/.test(a)),
    ),
  ]
    .flatMap((a) => (a.includes(';') ? a.split(';') : [a]))
    .map((a) => a.trim())
    .filter(Boolean)
    .slice(0, 12)
  const date =
    metas(
      doc,
      'citation_publication_date',
      'citation_date',
      'citation_online_date',
      'article:published_time',
      'dc.date',
      'date',
      'pubdate',
    )[0] ??
    (typeof ld.datePublished === 'string' ? ld.datePublished : undefined) ??
    doc.querySelector('time[datetime]')?.getAttribute('datetime') ??
    undefined
  const doi = metas(doc, 'citation_doi', 'dc.identifier', 'prism.doi')
    .map((d) => /10\.\d{4,9}\/\S+/.exec(d)?.[0])
    .find(Boolean)
  const journal = metas(doc, 'citation_journal_title')[0]
  const pub = metas(doc, 'citation_publisher', 'dc.publisher')[0]
  const lang = doc.documentElement.getAttribute('lang')?.slice(0, 2)
  const item: CslItem & { language?: string } = {
    type: journal ? 'article-journal' : 'webpage',
    title: title.replace(/\s+/g, ' ').trim() || undefined,
    ...(authors.length ? { author: authors.map(person) } : {}),
    ...(site ? { 'container-title': site } : {}),
    ...(pub ? { publisher: pub } : {}),
    ...(date && dateParts(date) ? { issued: dateParts(date) } : {}),
    ...(metas(doc, 'citation_volume')[0] ? { volume: metas(doc, 'citation_volume')[0] } : {}),
    ...(metas(doc, 'citation_issue')[0] ? { issue: metas(doc, 'citation_issue')[0] } : {}),
    ...(doi ? { DOI: doi } : {}),
    URL: metas(doc, 'citation_public_url', 'og:url')[0]?.startsWith('http')
      ? metas(doc, 'citation_public_url', 'og:url')[0]
      : url,
    ...(lang ? { language: lang } : {}),
  }
  return JSON.parse(JSON.stringify(item)) as CslItem
}

/** The article in a page, as Markdown, with the pictures it shows. */
export function readArticle(
  html: string,
  url: string,
  names: (url: string, n: number) => string = (_u, n) => `picture ${n}.jpg`,
): { title: string; csl: CslItem; markdown: string; pictures: Map<string, string> } {
  // Parsed inert: nothing in it loads or runs.
  const doc = new DOMParser().parseFromString(
    html
      .replace(/<link\b[^>]*>/gi, '')
      .replace(/<script\b(?![^>]*ld\+json)[\s\S]*?<\/script\s*>/gi, ''),
    'text/html',
  )
  const csl = pageCitation(doc, url)
  const root = articleRoot(doc)
  clean(root)
  let n = 0
  const st: MdState = { base: url, pictures: new Map(), names: (u) => names(u, ++n) }
  let body = block(root, st)
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  const title = csl.title ?? ''
  // The page's own heading is the title: it is not repeated.
  const first = body.split('\n')[0] ?? ''
  if (title && first.replace(/^#+\s*/, '').replace(/\\/g, '') === title)
    body = body.slice(first.length).trim()
  const by = (csl.author ?? []).map(
    (a) => a.literal ?? [a.given, a.family].filter(Boolean).join(' '),
  )
  const head = [
    `# ${esc(title || url)}`,
    [by.join(', '), csl['container-title']].filter(Boolean).join(' · '),
    `<${csl.URL ?? url}>`,
  ]
    .filter(Boolean)
    .join('\n\n')
  return { title, csl, markdown: `${head}\n\n${body}\n`, pictures: st.pictures }
}

// --- Clipping ---

export interface Clip {
  title: string
  csl: CslItem
  day: string
  /** The article, its pictures and the copy of the page, named for a Source's assets. */
  files: { name: string; data: Uint8Array }[]
}

const EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/svg+xml': 'svg',
}

/** Several at a time, up to a limit. */
async function eachLimited<T>(items: T[], n: number, fn: (x: T) => Promise<void>) {
  const queue = [...items]
  await Promise.all(
    Array.from({ length: Math.min(n, queue.length) }, async () => {
      while (queue.length) await fn(queue.shift()!)
    }),
  )
}

/**
 * Clips a page: fetches it (on the writer's click), reads its article and citation, fetches the
 * pictures and styles it needs and keeps a copy of it. A PDF comes back as the PDF itself.
 */
export async function clipPage(
  address: string,
  get: Getter,
  opts: {
    at?: Date
    keepPage?: boolean
    /** The page as the writer sees it, already in hand (the browser extension): not fetched again. */
    html?: string
    /** Only this part of the page (its HTML), as the article: a selection. */
    only?: string
  } = {},
): Promise<Clip> {
  const at = opts.at ?? new Date()
  let url = address
  let html: string
  let size: number
  if (opts.html !== undefined) {
    html = opts.html
    size = html.length
  } else {
    const got = await get(address)
    url = got.url || address
    if (/pdf/i.test(got.type) || new TextDecoder().decode(got.data.subarray(0, 5)) === '%PDF-') {
      const name = decodeURIComponent(new URL(url).pathname.split('/').pop() || 'document.pdf')
      const title = name.replace(/\.pdf$/i, '')
      return {
        title,
        csl: { type: 'webpage', title, URL: url },
        day: clipDay(at),
        files: [{ name: /\.pdf$/i.test(name) ? name : `${name}.pdf`, data: got.data }],
      }
    }
    if (got.data.length > MAX_PAGE) throw new Error('too-big')
    html = decodePage(got.data, /charset=([\w-]+)/i.exec(got.type)?.[1])
    size = got.data.length
  }
  // A selection is the article; the page's head still gives its citation.
  const source =
    opts.only === undefined
      ? html
      : html.replace(/<body[\s\S]*$/i, '') + `<body><article>${opts.only}</article></body></html>`
  const stem = () => safeTitle(title).slice(0, 80)
  let title = ''
  const read = readArticle(source, url, (u, n) => {
    const ext = /\.(jpe?g|png|gif|webp|avif|svg)(?:$|\?)/i.exec(new URL(u).pathname)?.[1] ?? 'jpg'
    return `picture ${n}.${ext.toLowerCase().replace('jpeg', 'jpg')}`
  })
  title = read.title || new URL(url).hostname
  // read.markdown named its pictures before the title was known: name them again.
  let markdown = read.markdown
  const pictures = new Map<string, string>()
  for (const [u, name] of read.pictures) {
    const fixed = name.replace(/^picture /, `${stem()} `)
    pictures.set(u, fixed)
    markdown = markdown.split(`(<${name}>)`).join(`(<${fixed}>)`)
  }

  const got2 = new Map<string, PageResource>()
  const asked = new Set<string>()
  let total = size
  const fetchOne = async (u: string) => {
    if (asked.has(u) || asked.size >= MAX_FILES || total > MAX_ALL) return
    asked.add(u)
    try {
      const r = await get(u)
      if (r.data.length > MAX_FILE) return
      total += r.data.length
      got2.set(u, { url: u, type: r.type, data: r.data })
    } catch {
      // A picture that will not come is left as a link.
    }
  }
  const want = opts.keepPage === false ? { css: [], files: [] } : pageResourceUrls(html, url)
  await eachLimited(want.css, 4, fetchOne)
  const more = want.css.flatMap((c) => {
    const r = got2.get(c)
    return r ? cssUrls(new TextDecoder().decode(r.data), c) : []
  })
  await eachLimited([...pictures.keys(), ...want.files, ...more], 6, fetchOne)

  const files: Clip['files'] = [
    { name: articleName(stem()), data: new TextEncoder().encode(markdown) },
  ]
  for (const [u, name] of pictures) {
    const r = got2.get(u)
    if (!r) {
      markdown = markdown.split(`(<${name}>)`).join(`(<${u}>)`)
      continue
    }
    const ext = EXT[r.type.split(';')[0]!.trim()]
    const fixed = ext ? name.replace(/\.\w+$/, `.${ext}`) : name
    if (fixed !== name) markdown = markdown.split(`(<${name}>)`).join(`(<${fixed}>)`)
    files.push({ name: fixed, data: r.data })
  }
  files[0] = { name: files[0]!.name, data: new TextEncoder().encode(markdown) }
  if (opts.keepPage !== false)
    files.push({
      name: pageCopyName(stem(), at),
      data: new TextEncoder().encode(singleFilePage(html, url, [...got2.values()], { at })),
    })
  return { title, csl: read.csl, day: clipDay(at), files }
}

// --- A link's card ---

const MAX_CARD_IMAGE = 2 * 1024 * 1024
const CARD_TYPES: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/avif': '.avif',
}

export interface LinkCard {
  title?: string
  site?: string
  image?: { name: string; data: Uint8Array }
}

/**
 * A link's card in the Inbox: the page's title, its site and the picture it offers for sharing
 * (`og:image`). Read when the writer catches the link in Shiro or asks for it, never in the
 * background, as for a clip.
 */
export async function linkCard(url: string, get: Getter): Promise<LinkCard> {
  const got = await get(url)
  if (got.data.length > MAX_PAGE || !/html/i.test(got.type || 'text/html')) return {}
  const doc = new DOMParser().parseFromString(decodePage(got.data, charset(got.type)), 'text/html')
  const site = metas(doc, 'og:site_name', 'application-name')[0]
  let title = metas(doc, 'og:title', 'twitter:title')[0] ?? doc.title.trim()
  if (site && title.endsWith(site) && title !== site)
    title = title.slice(0, -site.length).replace(/\s*[|–—·-]\s*$/, '')
  const out: LinkCard = {
    ...(title ? { title: title.replace(/\s+/g, ' ').trim() } : {}),
    site: site?.trim() || new URL(got.url || url).hostname.replace(/^www\./, ''),
  }
  const src = metas(doc, 'og:image', 'og:image:url', 'twitter:image')[0]
  if (!src) return out
  try {
    const at = new URL(src, got.url || url)
    if (!/^https?:$/.test(at.protocol)) return out
    const img = await get(at.toString())
    const type = (img.type.split(';')[0] ?? '').trim().toLowerCase()
    const ext = CARD_TYPES[type]
    if (ext && img.data.length && img.data.length <= MAX_CARD_IMAGE)
      out.image = { name: `card${ext}`, data: img.data }
  } catch {
    // The card without its picture.
  }
  return out
}

const charset = (type: string) => /charset=([^;\s]+)/i.exec(type)?.[1]
