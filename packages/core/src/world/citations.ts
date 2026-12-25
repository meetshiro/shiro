import { ACCENTS } from '../marks'
/**
 * Citations in the manuscript, written the way Pandoc reads them (`[see @ekirch2005, p. 301]`),
 * and rendered in the project's style. A citation stores the source's key, never a copy of its
 * text, so fixing a source updates every place it is cited. Numbering is computed, never stored.
 *
 * The five built-in styles are formatted here. Arbitrary `.csl` files need a full CSL processor
 * and are not supported yet.
 */

export interface CslName {
  family?: string
  given?: string
  literal?: string
}

export interface CslItem {
  type?: string
  author?: CslName[]
  editor?: CslName[]
  title?: string
  'container-title'?: string
  publisher?: string
  'publisher-place'?: string
  issued?: { 'date-parts'?: (number | string)[][]; literal?: string } | number | string
  volume?: string | number
  issue?: string | number
  page?: string
  DOI?: string
  ISBN?: string
  URL?: string
  /** When a web page was read, for its citation. */
  accessed?: { 'date-parts'?: (number | string)[][] }
}

export type CitationStyle = 'chicago-notes' | 'chicago-author-date' | 'apa' | 'mla' | 'harvard'
export const CITATION_STYLES: readonly CitationStyle[] = [
  'chicago-notes',
  'chicago-author-date',
  'apa',
  'mla',
  'harvard',
]

export function isNoteStyle(s: CitationStyle): boolean {
  return s === 'chicago-notes'
}

export interface CiteItem {
  key: string
  prefix: string
  /** "301", "chap. 2", "12:30". */
  locator: string
  suffix: string
  /** `-@key`: the author is already named in the sentence. */
  suppressAuthor: boolean
}

export interface Citation {
  from: number
  to: number
  raw: string
  items: CiteItem[]
}

const GROUP = /\[([^[\]]*?-?@[\p{L}\p{M}\p{N}_][^[\]]*)\]/gu
const ITEM = /^(.*?)(-?)@([\p{L}\p{M}\p{N}_][\p{L}\p{M}\p{N}_:.#$%&+?<>~/-]*)(?:,\s*(.*))?$/u

/** Every bracketed citation in a text. */
export function parseCitations(text: string): Citation[] {
  const out: Citation[] = []
  for (const m of text.matchAll(GROUP)) {
    const items = m[1]!
      .split(';')
      .map((part): CiteItem | null => {
        const p = ITEM.exec(part.trim())
        if (!p) return null
        const rest = (p[4] ?? '').trim()
        // "p. 301, for a critique": the locator ends at the first comma.
        const comma = rest.indexOf(',')
        return {
          key: p[3]!.replace(/[.:]+$/, ''),
          prefix: p[1]!.trim(),
          locator: (comma >= 0 ? rest.slice(0, comma) : rest).trim(),
          suffix: comma >= 0 ? rest.slice(comma + 1).trim() : '',
          suppressAuthor: p[2] === '-',
        }
      })
      .filter((x): x is CiteItem => !!x)
    if (items.length) out.push({ from: m.index, to: m.index + m[0].length, raw: m[0], items })
  }
  return out
}

/** Writes a citation back in Pandoc's form. */
export function citationText(items: CiteItem[]): string {
  return `[${items
    .map((i) =>
      [
        i.prefix,
        `${i.suppressAuthor ? '-' : ''}@${i.key}${i.locator ? `, ${i.locator}` : ''}${i.suffix ? `, ${i.suffix}` : ''}`,
      ]
        .filter(Boolean)
        .join(' '),
    )
    .join('; ')}]`
}

/** Every key cited in a text, once each. */
export function citedKeys(text: string): string[] {
  return [...new Set(parseCitations(text).flatMap((c) => c.items.map((i) => i.key)))]
}

// ---------------------------------------------------------------- formatting

type Lang = 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
const AND: Record<Lang, string> = { en: 'and', fr: 'et', de: 'und', es: 'y', hi: 'और', ja: '・' }
/** The last two names joined: "Smith and Lee"; Japanese joins names with ・ and no spaces. */
const and = (lang: Lang, a: string, b: string) =>
  lang === 'ja' ? `${a}${AND.ja}${b}` : `${a} ${AND[lang]} ${b}`

export function year(item: CslItem): string {
  const i = item.issued
  if (typeof i === 'number') return String(i)
  if (typeof i === 'string') return /\d{4}/.exec(i)?.[0] ?? i
  const y = i?.['date-parts']?.[0]?.[0]
  return y !== undefined ? String(y) : (i?.literal ?? 'n.d.')
}

const family = (n: CslName) => n.literal ?? n.family ?? ''
const full = (n: CslName) => n.literal ?? [n.given, n.family].filter(Boolean).join(' ')
const inverted = (n: CslName) => n.literal ?? [n.family, n.given].filter(Boolean).join(', ')
const initials = (given = '', dots = true) =>
  given
    .split(/\s+/)
    .filter(Boolean)
    .map((g) => (g.length === 2 && g.endsWith('.') ? g : `${g[0]}${dots ? '.' : ''}`))
    .join(dots ? ' ' : '')

function joinNames(names: string[], lang: Lang, comma = true): string {
  if (names.length <= 1) return names[0] ?? ''
  if (names.length === 2) return and(lang, names[0]!, names[1]!)
  if (lang === 'ja') return names.join(AND.ja)
  return and(lang, `${names.slice(0, -1).join(', ')}${comma ? ',' : ''}`, names[names.length - 1]!)
}

/** Authors for in-text citations: "Ekirch", "Smith and Lee", "Smith et al.". */
function shortAuthors(item: CslItem, lang: Lang, etAlFrom = 3): string {
  const a = item.author ?? item.editor ?? []
  if (!a.length) return shortTitle(item)
  if (a.length >= etAlFrom) return `${family(a[0]!)} et al.`
  return joinNames(a.map(family), lang, false)
}

function shortTitle(item: CslItem): string {
  const t = item.title ?? ''
  return t.split(/[:.?]/)[0]!.trim()
}

/** Locator without a "p." the style adds itself. */
function bare(locator: string): string {
  return locator.replace(/^(p|pp)\.\s*/i, '')
}
function pageLabel(locator: string): string {
  if (!locator) return ''
  if (/^(p|pp)\.\s/i.test(locator)) return locator
  return /^\d+([–-]\d+)?$/.test(locator)
    ? `${/[–-]/.test(locator) ? 'pp.' : 'p.'} ${locator}`
    : locator
}

const isPart = (item: CslItem) =>
  [
    'article-journal',
    'article-magazine',
    'article-newspaper',
    'chapter',
    'paper-conference',
    'webpage',
    'post-weblog',
  ].includes(item.type ?? '')

/** In-text citation for author-date styles, e.g. "(Ekirch 2005, 301)". Null for note styles. */
export function renderInText(
  cite: Citation,
  style: CitationStyle,
  lookup: (key: string) => CslItem | undefined,
  lang: Lang = 'en',
): string {
  const parts = cite.items.map((i) => {
    const item = lookup(i.key)
    if (!item) return `${i.key}?`
    const who = i.suppressAuthor
      ? ''
      : shortAuthors(item, lang, style === 'mla' ? 3 : style === 'chicago-author-date' ? 4 : 3)
    const y = year(item)
    let s: string
    switch (style) {
      case 'apa':
      case 'harvard':
        s = [who, y, i.locator ? pageLabel(i.locator) : ''].filter(Boolean).join(', ')
        break
      case 'mla':
        s = [who, i.locator ? bare(i.locator) : ''].filter(Boolean).join(' ')
        break
      default:
        s = `${[who, y].filter(Boolean).join(' ')}${i.locator ? `, ${bare(i.locator)}` : ''}`
    }
    return [i.prefix, s, i.suffix].filter(Boolean).join(' ')
  })
  return `(${parts.join('; ')})`
}

/**
 * A footnote for note styles. `seen` holds keys already cited in the same numbering scope, for
 * short forms; `previous` is the key cited in the note just before, for "Ibid.".
 */
export function renderNote(
  cite: Citation,
  lookup: (key: string) => CslItem | undefined,
  seen: Set<string>,
  previous: string | null,
  lang: Lang = 'en',
): string {
  const parts = cite.items.map((i) => {
    const item = lookup(i.key)
    if (!item) return `${i.key}?`
    let s: string
    if (cite.items.length === 1 && previous === i.key) {
      s = i.locator ? `Ibid., ${bare(i.locator)}` : 'Ibid.'
    } else if (seen.has(i.key)) {
      const t = isPart(item) ? `“${shortTitle(item)}”` : `*${shortTitle(item)}*`
      s = [shortAuthors(item, lang, 4), t, i.locator ? bare(i.locator) : '']
        .filter(Boolean)
        .join(', ')
    } else {
      s = chicagoNote(item, lang, i.locator)
    }
    seen.add(i.key)
    return [i.prefix, s, i.suffix].filter(Boolean).join(' ')
  })
  return `${parts.join('; ')}.`
}

function chicagoNote(item: CslItem, lang: Lang, locator: string): string {
  const authors = joinNames((item.author ?? []).map(full), lang)
  const pub = [item['publisher-place'], item.publisher].filter(Boolean).join(': ')
  const y = year(item)
  if (isPart(item)) {
    const vol = [item.volume, item.issue ? `no. ${item.issue}` : ''].filter(Boolean).join(', ')
    return [
      authors,
      `“${item.title ?? ''},” *${item['container-title'] ?? ''}*${vol ? ` ${vol}` : ''} (${y})${locator ? `: ${bare(locator)}` : ''}`,
    ]
      .filter(Boolean)
      .join(', ')
  }
  return `${[authors, `*${item.title ?? ''}*`].filter(Boolean).join(', ')} (${[pub, y].filter(Boolean).join(', ')})${locator ? `, ${bare(locator)}` : ''}`
}

/** One bibliography entry, in Markdown (titles in `*italics*`). */
export function renderReference(item: CslItem, style: CitationStyle, lang: Lang = 'en'): string {
  const a = item.author ?? []
  const y = year(item)
  const title = item.title ?? ''
  const container = item['container-title'] ?? ''
  const pub = item.publisher ?? ''
  const place = item['publisher-place'] ?? ''
  const link = item.DOI ? `https://doi.org/${item.DOI}` : (item.URL ?? '')
  const vol = [item.volume, item.issue ? `(${item.issue})` : ''].join('')
  const end = (s: string) => (/[.?!]$/.test(s) ? s : `${s}.`)
  switch (style) {
    case 'apa': {
      const names = a.map((n) => n.literal ?? `${n.family}, ${initials(n.given)}`)
      const who =
        names.length > 1
          ? `${names.slice(0, -1).join(', ')}, & ${names[names.length - 1]}`
          : (names[0] ?? '')
      return isPart(item)
        ? [
            end(who),
            `(${y}).`,
            end(title),
            `*${container}*${vol ? `, *${item.volume}*${item.issue ? `(${item.issue})` : ''}` : ''}${item.page ? `, ${item.page}` : ''}.`,
            link,
          ]
            .filter(Boolean)
            .join(' ')
        : [end(who), `(${y}).`, `*${end(title)}*`, pub ? end(pub) : '', link]
            .filter(Boolean)
            .join(' ')
    }
    case 'harvard': {
      const names = a.map(
        (n) => n.literal ?? `${n.family}, ${initials(n.given, true).replace(/ /g, '')}`,
      )
      const who = joinNames(names, lang, false)
      return isPart(item)
        ? `${who} (${y}) ‘${title}’, *${container}*${vol ? `, ${vol}` : ''}${item.page ? `, pp. ${item.page}` : ''}.${link ? ` Available at: ${link}.` : ''}`
        : `${who} (${y}) *${title}*. ${[place, pub].filter(Boolean).join(': ')}${place || pub ? '.' : ''}`.trim()
    }
    case 'mla': {
      const who =
        a.length === 0
          ? ''
          : a.length === 1
            ? inverted(a[0]!)
            : a.length === 2
              ? and(lang, lang === 'ja' ? inverted(a[0]!) : `${inverted(a[0]!)},`, full(a[1]!))
              : `${inverted(a[0]!)}, et al`
      return isPart(item)
        ? [
            who ? end(who) : '',
            `“${end(title)}”`,
            `*${container}*,`,
            [
              item.volume ? `vol. ${item.volume}` : '',
              item.issue ? `no. ${item.issue}` : '',
              y,
              item.page ? `pp. ${item.page}` : '',
            ]
              .filter(Boolean)
              .join(', ') + '.',
          ]
            .filter(Boolean)
            .join(' ')
        : [who ? end(who) : '', `*${end(title)}*`, `${[pub, y].filter(Boolean).join(', ')}.`]
            .filter(Boolean)
            .join(' ')
    }
    default: {
      // Chicago: notes and bibliography, or author-date (year right after the names).
      const names = a.map((n, i) => (i === 0 ? inverted(n) : full(n)))
      const who = joinNames(names, lang)
      const ad = style === 'chicago-author-date'
      if (isPart(item))
        return [
          who ? end(who) : '',
          ad ? `${y}.` : '',
          `“${end(title)}”`,
          `*${container}*${vol ? ` ${item.volume}` : ''}${item.issue ? `, no. ${item.issue}` : ''}${ad ? '' : ` (${y})`}${item.page ? `: ${item.page}` : ''}.`,
          link ? end(link) : '',
        ]
          .filter(Boolean)
          .join(' ')
      return [
        who ? end(who) : '',
        ad ? `${y}.` : '',
        `*${end(title)}*`,
        `${[place, pub].filter(Boolean).join(': ')}${ad ? '' : `${place || pub ? ', ' : ''}${y}`}.`,
      ]
        .filter((s) => s && s !== '.')
        .join(' ')
    }
  }
}

/** Sort key for a bibliography: first author's family name, then year, then title. */
export function referenceSortKey(item: CslItem): string {
  const a = item.author?.[0]
  return `${(a ? family(a) : (item.title ?? '')).toLowerCase()}|${year(item)}|${(item.title ?? '').toLowerCase()}`
}

/**
 * Note numbers for every citation in reading order. `chapters` lists, in order, each chapter's
 * documents; numbering restarts per chapter unless `perBook`.
 */
export function numberNotes(
  chapters: { id: string; body: string }[][],
  perBook = false,
): Map<string, number[]> {
  const out = new Map<string, number[]>()
  let n = 0
  for (const docs of chapters) {
    if (!perBook) n = 0
    for (const d of docs)
      out.set(
        d.id,
        parseCitations(d.body).map(() => ++n),
      )
  }
  return out
}

/** A citation key in the usual form: first author's family name and the year, "ekirch2005". */
export function makeKey(item: CslItem, taken: Set<string> = new Set()): string {
  const a = item.author?.[0]
  const base =
    `${(a ? family(a) : (item.title ?? 'source').split(/\s+/)[0]!) ?? 'source'}${year(item).replace(/\D/g, '')}`
      .normalize('NFD')
      .replace(ACCENTS, '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '') || 'source'
  let key = base
  for (let i = 0; taken.has(key); i++) key = `${base}${String.fromCharCode(97 + i)}`
  return key
}
