import type { CslItem, CslName } from './citations'

/**
 * Adding sources: DOI and ISBN lookups (only when the writer asks, never in the background) and
 * BibTeX, RIS and CSL JSON imports, which is what Zotero exports.
 */
export type Fetch = (
  url: string,
  init?: { headers?: Record<string, string> },
) => Promise<{
  ok: boolean
  json(): Promise<unknown>
}>

/** "10.1000/xyz", "doi:10.1000/xyz" or a doi.org link → the bare DOI. */
export function parseDoi(s: string): string | null {
  const m = /(10\.\d{4,9}\/[^\s"<>]+)/i.exec(s.trim())
  return m ? m[1]!.replace(/[.,;]+$/, '') : null
}

/** ISBN-10 or ISBN-13 with or without hyphens, checksum verified. */
export function parseIsbn(s: string): string | null {
  const d = s.replace(/[^0-9Xx]/g, '').toUpperCase()
  if (d.length === 13 && /^\d{13}$/.test(d)) {
    const sum = [...d].reduce((acc, c, i) => acc + Number(c) * (i % 2 ? 3 : 1), 0)
    return sum % 10 === 0 ? d : null
  }
  if (d.length === 10 && /^\d{9}[\dX]$/.test(d)) {
    const sum = [...d].reduce((acc, c, i) => acc + (c === 'X' ? 10 : Number(c)) * (10 - i), 0)
    return sum % 11 === 0 ? d : null
  }
  return null
}

/** Asks doi.org for CSL JSON (content negotiation, served by Crossref, DataCite and others). */
export async function lookupDoi(doi: string, fetch: Fetch): Promise<CslItem | null> {
  const res = await fetch(`https://doi.org/${encodeURIComponent(doi).replace(/%2F/g, '/')}`, {
    headers: { Accept: 'application/vnd.citationstyles.csl+json' },
  })
  if (!res.ok) return null
  return cleanCsl((await res.json()) as Record<string, unknown>)
}

/** Asks Open Library for a book by ISBN. */
export async function lookupIsbn(isbn: string, fetch: Fetch): Promise<CslItem | null> {
  const res = await fetch(
    `https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`,
  )
  if (!res.ok) return null
  const data = (await res.json()) as Record<string, Record<string, unknown>>
  const b = data[`ISBN:${isbn}`]
  if (!b) return null
  const names = (b.authors as { name: string }[] | undefined) ?? []
  const pubs = (b.publishers as { name: string }[] | undefined) ?? []
  const places = (b.publish_places as { name: string }[] | undefined) ?? []
  const date = typeof b.publish_date === 'string' ? /\d{4}/.exec(b.publish_date)?.[0] : undefined
  return {
    type: 'book',
    title: [b.title, b.subtitle].filter(Boolean).join(': '),
    author: names.map((n) => splitPersonName(n.name)),
    publisher: pubs[0]?.name,
    'publisher-place': places[0]?.name,
    issued: date ? { 'date-parts': [[Number(date)]] } : undefined,
    ISBN: isbn,
  }
}

const CSL_KEYS = [
  'type',
  'author',
  'editor',
  'title',
  'container-title',
  'publisher',
  'publisher-place',
  'issued',
  'volume',
  'issue',
  'page',
  'DOI',
  'ISBN',
  'URL',
  'accessed',
] as const

/** Keeps the CSL fields Shiro formats, so front matter stays readable. */
export function cleanCsl(raw: Record<string, unknown>): CslItem {
  const out: Record<string, unknown> = {}
  for (const k of CSL_KEYS) {
    let v = raw[k]
    if (Array.isArray(v) && (k === 'title' || k === 'container-title' || k === 'ISBN')) v = v[0]
    if (v !== undefined && v !== null && v !== '') out[k] = v
  }
  for (const k of ['author', 'editor'] as const)
    if (Array.isArray(out[k]))
      out[k] = (out[k] as Record<string, unknown>[]).map((n) => {
        const name: CslName = {}
        if (typeof n.family === 'string') name.family = n.family
        if (typeof n.given === 'string') name.given = n.given
        if (typeof n.literal === 'string') name.literal = n.literal
        return name
      })
  return out as CslItem
}

/** "A. Roger Ekirch" → { given: "A. Roger", family: "Ekirch" }; "Ekirch, A. Roger" too. */
export function splitPersonName(s: string): CslName {
  const t = s.trim()
  if (t.includes(',')) {
    const [family, given] = t.split(',', 2).map((x) => x.trim())
    return { family, given }
  }
  const i = t.lastIndexOf(' ')
  return i < 0 ? { family: t } : { given: t.slice(0, i), family: t.slice(i + 1) }
}

// ---------------------------------------------------------------- imports

export interface Imported {
  key?: string
  item: CslItem
}

const BIB_TYPES: Record<string, string> = {
  article: 'article-journal',
  book: 'book',
  incollection: 'chapter',
  inbook: 'chapter',
  inproceedings: 'paper-conference',
  online: 'webpage',
  misc: 'document',
  techreport: 'report',
  phdthesis: 'thesis',
}

/** Reads BibTeX or BibLaTeX entries (Zotero's "Export Collection… BibTeX"). */
export function parseBibtex(text: string): Imported[] {
  const out: Imported[] = []
  const re = /@(\w+)\s*\{\s*([^,\s]+)\s*,/g
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const type = m[1]!.toLowerCase()
    if (type === 'comment' || type === 'string' || type === 'preamble') continue
    // Read fields up to the brace that closes the entry.
    const fields: Record<string, string> = {}
    let i = re.lastIndex
    let depth = 1
    let body = ''
    for (; i < text.length && depth > 0; i++) {
      const c = text[i]
      if (c === '{') depth++
      else if (c === '}') depth--
      if (depth > 0) body += c
    }
    re.lastIndex = i
    const fre = /(\w+)\s*=\s*(\{((?:[^{}]|\{[^{}]*\})*)\}|"([^"]*)"|(\d+))/g
    for (let f = fre.exec(body); f; f = fre.exec(body))
      fields[f[1]!.toLowerCase()] = (f[3] ?? f[4] ?? f[5] ?? '')
        .replace(/[{}]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
    const names = (s?: string) => (s ? s.split(/\s+and\s+/).map(splitPersonName) : undefined)
    const y = fields.year ?? /\d{4}/.exec(fields.date ?? '')?.[0]
    out.push({
      key: m[2],
      item: cleanCsl({
        type: BIB_TYPES[type] ?? 'document',
        author: names(fields.author),
        editor: names(fields.editor),
        title: fields.title,
        'container-title': fields.journal ?? fields.journaltitle ?? fields.booktitle,
        publisher: fields.publisher,
        'publisher-place': fields.address ?? fields.location,
        issued: y ? { 'date-parts': [[Number(y)]] } : undefined,
        volume: fields.volume,
        issue: fields.number,
        page: fields.pages?.replace(/--/g, '–'),
        DOI: fields.doi,
        ISBN: fields.isbn,
        URL: fields.url,
      }),
    })
  }
  return out
}

const RIS_TYPES: Record<string, string> = {
  JOUR: 'article-journal',
  BOOK: 'book',
  CHAP: 'chapter',
  CONF: 'paper-conference',
  ELEC: 'webpage',
  RPRT: 'report',
  THES: 'thesis',
}

/** Reads RIS records. */
export function parseRis(text: string): Imported[] {
  const out: Imported[] = []
  let cur: Record<string, string[]> | null = null
  for (const line of text.split(/\r?\n/)) {
    const m = /^([A-Z][A-Z0-9]) {2}- ?(.*)$/.exec(line)
    if (!m) continue
    const [, tag, value] = m as unknown as [string, string, string]
    if (tag === 'TY') cur = { TY: [value.trim()] }
    else if (tag === 'ER' && cur) {
      const g = (t: string) => cur![t]?.[0]
      const y = /\d{4}/.exec(g('PY') ?? g('Y1') ?? g('DA') ?? '')?.[0]
      out.push({
        key: g('ID'),
        item: cleanCsl({
          type: RIS_TYPES[g('TY') ?? ''] ?? 'document',
          author: [...(cur.AU ?? []), ...(cur.A1 ?? [])].map(splitPersonName),
          title: g('TI') ?? g('T1'),
          'container-title': g('JO') ?? g('T2') ?? g('JF'),
          publisher: g('PB'),
          'publisher-place': g('CY'),
          issued: y ? { 'date-parts': [[Number(y)]] } : undefined,
          volume: g('VL'),
          issue: g('IS'),
          page: g('SP') ? [g('SP'), g('EP')].filter(Boolean).join('–') : undefined,
          DOI: g('DO'),
          ISBN: g('SN'),
          URL: g('UR'),
        }),
      })
      cur = null
    } else if (cur) (cur[tag] ??= []).push(value.trim())
  }
  return out
}

/** Reads CSL JSON: one item or an array. */
export function parseCslJson(text: string): Imported[] {
  const data = JSON.parse(text) as unknown
  const list = Array.isArray(data) ? data : [data]
  return list
    .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
    .map((x) => ({
      key: typeof x.id === 'string' ? x.id : undefined,
      item: cleanCsl(x),
    }))
}

/** Picks the parser from the text itself. */
export function parseReferences(text: string): Imported[] {
  const t = text.trim()
  if (t.startsWith('[') || t.startsWith('{')) return parseCslJson(t)
  if (/^TY {2}-/m.test(t)) return parseRis(t)
  if (/@\w+\s*\{/.test(t)) return parseBibtex(t)
  return []
}
