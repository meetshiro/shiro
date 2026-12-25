import {
  CITATION_STYLES,
  citationText,
  citedKeys,
  type CitationStyle,
  type CslItem,
} from './citations'
import { isDocument } from './documents'
import type { Entry } from './world'

/** A Source's citation key, "ekirch2005". */
export function sourceKey(e: Entry): string | null {
  return typeof e.data.key === 'string' && e.data.key ? e.data.key : null
}

/** A Source's CSL fields; the entry's name stands in for a missing title. */
export function sourceItem(e: Entry): CslItem {
  const csl = (e.data.csl && typeof e.data.csl === 'object' ? e.data.csl : {}) as CslItem
  return { ...csl, title: csl.title ?? e.name }
}

export type ClaimStatus = 'verified' | 'needs-source' | 'disputed'

/** Keys of the Sources a Claim rests on. */
export function claimSources(e: Entry): string[] {
  const v = e.data.sources
  const list = Array.isArray(v) ? v : typeof v === 'string' ? [v] : []
  return list
    .filter((x): x is string => typeof x === 'string' && !!x)
    .map((x) => x.replace(/^@/, ''))
}

/** A Claim with no source needs one, whatever its stored verdict says. */
export function claimStatus(e: Entry): ClaimStatus {
  if (!claimSources(e).length) return 'needs-source'
  if (e.data.verdict === 'disputed') return 'disputed'
  return e.data.verdict === 'verified' ? 'verified' : 'needs-source'
}

/** For each citation key, the documents that cite it, in the order given. */
export function citationsByKey(docs: { id: string; body: string }[]): Map<string, string[]> {
  const out = new Map<string, string[]>()
  for (const d of docs)
    for (const k of citedKeys(d.body)) {
      const list = out.get(k)
      if (list) list.push(d.id)
      else out.set(k, [d.id])
    }
  return out
}

/** What a highlight is for: its colour on the page and in the Source's list. */
export const SOURCE_HIGHLIGHT_COLORS = ['quote', 'evidence', 'check', 'idea'] as const
export type SourceHighlightColor = (typeof SOURCE_HIGHLIGHT_COLORS)[number]

export interface Highlight {
  text: string
  /** "p. 301", "12:30". */
  locator: string
  /** Where it is used, as a scene title. */
  usedIn?: string
  /** Quote by default. */
  color?: SourceHighlightColor
  /** The writer's note on it. */
  note?: string
  /** In the Source's PDF: the page (from 1) and where on it, as boxes [x, y, w, h] in fractions of the page. */
  page?: number
  rects?: [number, number, number, number][]
  /** On a web page: a link straight back to the passage (a text fragment, `#:~:text=`). */
  link?: string
}

const num = (x: unknown) => typeof x === 'number' && Number.isFinite(x)

export function highlights(e: Entry): Highlight[] {
  const v = e.data.highlights
  if (!Array.isArray(v)) return []
  return v
    .filter((h): h is Record<string, unknown> => !!h && typeof h === 'object')
    .map((h) => {
      const rects = Array.isArray(h.rects)
        ? h.rects.filter(
            (r): r is [number, number, number, number] =>
              Array.isArray(r) && r.length === 4 && r.every(num),
          )
        : []
      return {
        text: typeof h.text === 'string' ? h.text : '',
        locator:
          typeof h.locator === 'string'
            ? h.locator
            : typeof h.locator === 'number'
              ? String(h.locator)
              : '',
        ...(typeof h.used_in === 'string' ? { usedIn: h.used_in } : {}),
        ...((SOURCE_HIGHLIGHT_COLORS as readonly unknown[]).includes(h.color)
          ? { color: h.color as SourceHighlightColor }
          : {}),
        ...(typeof h.note === 'string' && h.note ? { note: h.note } : {}),
        ...(num(h.page) && (h.page as number) >= 1 ? { page: Math.floor(h.page as number) } : {}),
        ...(rects.length ? { rects } : {}),
        ...(typeof h.link === 'string' && /^https?:\/\//.test(h.link) ? { link: h.link } : {}),
      }
    })
    .filter((h) => h.text)
}

/** A highlight as it is written in the Source's front matter. */
export function highlightData(h: Highlight): Record<string, unknown> {
  const round = (x: number) => Math.round(x * 10000) / 10000
  return {
    text: h.text,
    locator: h.locator,
    ...(h.usedIn ? { used_in: h.usedIn } : {}),
    ...(h.color && h.color !== 'quote' ? { color: h.color } : {}),
    ...(h.note ? { note: h.note } : {}),
    ...(h.page ? { page: h.page } : {}),
    ...(h.rects?.length ? { rects: h.rects.map((r) => r.map(round)) } : {}),
    ...(h.link ? { link: h.link } : {}),
  }
}

/** The Source's own document: its first PDF. */
export function sourcePdf(e: Entry): string | null {
  return e.media.find((p) => p.toLowerCase().endsWith('.pdf')) ?? null
}

/**
 * A document the Source keeps that Shiro reads as text: Word, OpenDocument, RTF or a text file.
 * Markdown and web pages are left to a clipped page's article and copy (sourceArticle, sourcePage).
 */
export function sourceDocument(e: Entry): string | null {
  return e.media.find((p) => isDocument(p) && !/\.(md|html?)$/i.test(p)) ?? null
}

/** How the PDF's pages map to the printed ones: "PDF page 1 is p. 245" is an offset of 244. */
export function pageOffset(e: Entry): number {
  const v = e.data.page_offset
  return typeof v === 'number' && Number.isInteger(v) ? v : 0
}

/**
 * The locator for a page of a Source's PDF: its printed label when the PDF has one ("xii", "301"),
 * otherwise its number moved by the Source's offset.
 */
export function pageLocator(page: number, label?: string | null, offset = 0): string {
  const l = label?.trim()
  if (l && l !== String(page)) return `p. ${l}`
  return `p. ${page + offset}`
}

/** A highlight's citation in Pandoc's form: `[@ekirch2005, p. 301]`. */
export function highlightCitation(key: string, h: Highlight): string {
  const loc = h.locator.trim()
  return citationText([
    {
      key,
      locator: /^\d+([–-]\d+)?$/.test(loc) ? `p. ${loc}` : loc,
      prefix: '',
      suffix: '',
      suppressAuthor: false,
    },
  ])
}

/** A highlight as a block quote with its citation, for dropping into the text. */
export function highlightQuote(key: string, h: Highlight): string {
  const text = h.text.replace(/\s+/g, ' ').trim()
  return `> ${text} ${highlightCitation(key, h)}`
}

/** The project's citation style, from `project.json` (`citations.style`). Chicago notes by default. */
export function citationStyleOf(project: object): CitationStyle {
  const s = (project as { citations?: { style?: string } }).citations?.style
  return (CITATION_STYLES as readonly string[]).includes(s ?? '')
    ? (s as CitationStyle)
    : 'chicago-notes'
}
