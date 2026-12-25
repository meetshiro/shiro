// The text of a document kept in the World or Research (world/documents.ts): Word, OpenDocument
// and RTF as Markdown, a web page without its tags, Markdown and plain text as they are.
import { XMLParser } from 'fast-xml-parser'
import { TEXT_EXTENSIONS, fileExtension } from '../world/documents'
import { splitHeadings } from './novelcrafter'
import {
  guessLanguage,
  plainTitle,
  type ImportNode,
  type ImportPlan,
  type ReportItem,
} from './plan'
import { legacyFont, legacyToUnicode, type LegacyFont } from '../hindi/legacy'
import { rtfToMarkdown } from './rtf'
import { planWord } from './word'
import { unzipXml } from './zip'

const MARKDOWN = ['md', 'markdown']

export interface DocumentText {
  text: string
  /** Markdown to render, or plain text to show as it is (a table of values, code). */
  format: 'markdown' | 'plain'
}

/** A document's text, or null for a file Shiro does not read. Throws on a damaged file. */
export async function documentText(name: string, data: Uint8Array): Promise<DocumentText | null> {
  const ext = fileExtension(name)
  if (ext === 'docx') return { text: await wordText(name, data), format: 'markdown' }
  if (ext === 'odt') return { text: openDocumentText(data), format: 'markdown' }
  if (ext === 'rtf')
    return {
      text: rtfToMarkdown(new TextDecoder('latin1').decode(data)).markdown,
      format: 'markdown',
    }
  if (!TEXT_EXTENSIONS.includes(ext)) return null
  const raw = new TextDecoder()
    .decode(data)
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
  if (MARKDOWN.includes(ext)) return { text: raw, format: 'markdown' }
  if (ext === 'html' || ext === 'htm') return { text: htmlText(raw), format: 'plain' }
  return { text: raw, format: 'plain' }
}

/**
 * A document's text as Markdown to render: plain text escaped, so it reads as written, its blank
 * lines between paragraphs and its other lines kept.
 */
export function documentMarkdown(d: DocumentText): string {
  if (d.format === 'markdown') return d.text
  return d.text
    .trim()
    .split(/\n\s*\n/)
    .map((para) =>
      para
        .split('\n')
        .map((line) =>
          line
            .replace(/([\\`*_[\]{}<>#+|~!=-])/g, '\\$1')
            .replace(/^(\d+)([.)])/, '$1\\$2')
            // Indented lines would be code: their spaces are kept as spaces that do not break.
            .replace(/^[ \t]+/, (s) => '\u00a0'.repeat(s.replace(/\t/g, '    ').length)),
        )
        .join('\\\n'),
    )
    .join('\n\n')
}

/** A Word document's text as Markdown, its headings kept. */
export async function wordText(name: string, data: Uint8Array): Promise<string> {
  const plan = await planWord(name, data)
  return [...plan.manuscript, ...plan.notes].map((n) => nodeText(n, 1)).join('\n\n')
}

function nodeText(n: ImportNode, depth: number): string {
  // The import numbers untitled chapters and scenes: those numbers are not the document's.
  const head =
    n.title && !/^\d+$/.test(n.title) ? `${'#'.repeat(Math.min(depth, 6))} ${n.title}` : ''
  return [head, n.body ?? '', ...n.children.map((c) => nodeText(c, depth + 1))]
    .filter((s) => s.trim())
    .join('\n\n')
}

type XmlNode = Record<string, unknown> & { ':@'?: Record<string, string> }

const odfParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '',
  preserveOrder: true,
  trimValues: false,
  parseTagValue: false,
  parseAttributeValue: false,
})

/** An OpenDocument text (.odt): its headings, paragraphs, lists and tables as Markdown. */
export function openDocumentText(data: Uint8Array): string {
  const xml = unzipXml(data)['content.xml']
  if (!xml) throw new Error('No content.xml')
  const tagOf = (n: XmlNode) => Object.keys(n).find((k) => k !== ':@')!
  const kids = (n: XmlNode): XmlNode[] => {
    const v = n[tagOf(n)]
    return Array.isArray(v) ? (v as XmlNode[]) : []
  }
  // Each text style's font, for Hindi typed in a font from before Unicode (Kruti Dev).
  const fonts = new Map<string, LegacyFont | null>()
  const parents = new Map<string, string>()
  const seek = (nodes: XmlNode[]) => {
    for (const n of nodes) {
      if (tagOf(n) === 'style:style') {
        const name = n[':@']?.['style:name'] ?? ''
        const props = kids(n).find((k) => tagOf(k) === 'style:text-properties')?.[':@']
        const font = props?.['style:font-name'] ?? props?.['fo:font-family']
        if (font) fonts.set(name, legacyFont(font))
        const parent = n[':@']?.['style:parent-style-name']
        if (parent) parents.set(name, parent)
      } else if (tagOf(n) !== '#text' && tagOf(n) !== 'office:text') seek(kids(n))
    }
  }
  const fontOf = (style: string | undefined): LegacyFont | null | undefined => {
    for (let s = style, i = 0; s && i < 20; s = parents.get(s), i++)
      if (fonts.has(s)) return fonts.get(s)
    return undefined
  }
  const inline = (nodes: XmlNode[], font: LegacyFont | null = null): string =>
    nodes
      .map((n) => {
        const t = tagOf(n)
        if (t === '#text') {
          const s = String(n['#text'] ?? '')
          return font ? legacyToUnicode(s, font) : s
        }
        if (t === 'text:s') return ' '.repeat(Number(n[':@']?.['text:c'] ?? 1) || 1)
        if (t === 'text:tab') return '\t'
        if (t === 'text:line-break') return '\n'
        if (t === 'text:note') return ''
        return inline(kids(n), fontOf(n[':@']?.['text:style-name']) ?? font)
      })
      .join('')
  const of = (n: XmlNode) => fontOf(n[':@']?.['text:style-name']) ?? null
  const out: string[] = []
  const block = (nodes: XmlNode[], list = 0) => {
    for (const n of nodes) {
      const t = tagOf(n)
      if (t === 'text:h') {
        const level = Math.min(6, Number(n[':@']?.['text:outline-level'] ?? 1) || 1)
        const text = inline(kids(n), of(n)).trim()
        if (text) out.push(`${'#'.repeat(level)} ${text}`)
      } else if (t === 'text:p') {
        const text = inline(kids(n), of(n)).trim()
        if (text) out.push(list ? `${'  '.repeat(list - 1)}- ${text}` : text)
      } else if (t === 'text:list') block(kids(n), list + 1)
      else if (t === 'table:table') {
        const rows = kids(n)
          .flatMap((r) => (tagOf(r) === 'table:table-header-rows' ? kids(r) : [r]))
          .filter((r) => tagOf(r) === 'table:table-row')
          .map((r) =>
            kids(r)
              .filter((c) => tagOf(c) === 'table:table-cell')
              .map((c) =>
                kids(c)
                  .map((p) => inline(kids(p), of(p)).trim())
                  .filter(Boolean)
                  .join(' ')
                  .replace(/\|/g, '\\|'),
              ),
          )
          .filter((r) => r.length)
        if (!rows.length) continue
        const cols = Math.max(...rows.map((r) => r.length))
        const line = (r: string[]) =>
          `| ${Array.from({ length: cols }, (_x, i) => r[i] ?? '').join(' | ')} |`
        out.push(
          [
            line(rows[0]!),
            line(Array.from({ length: cols }, () => '---')),
            ...rows.slice(1).map(line),
          ].join('\n'),
        )
      } else if (t !== '#text' && t !== 'office:annotation') block(kids(n), list)
    }
  }
  const styles = unzipXml(data)['styles.xml']
  if (styles) seek(odfParser.parse(new TextDecoder().decode(styles)) as XmlNode[])
  const content = odfParser.parse(new TextDecoder().decode(xml)) as XmlNode[]
  seek(content)
  block(content)
  return out.join('\n\n')
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
}

/** A web page's text: its tags, scripts and styles gone, one line a block. */
function htmlText(html: string): string {
  return html
    .replace(/<(script|style|head|template)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|tr|blockquote|section|article|header|footer)\s*>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] === '#') {
        const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))
        return Number.isFinite(code) ? String.fromCodePoint(code) : m
      }
      return ENTITIES[e.toLowerCase()] ?? m
    })
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/**
 * A document's Markdown as a book: its headings make the chapters (its deepest level the scenes,
 * with more than one), and scene break lines (or `marker`) split the scenes, as a Markdown file's.
 */
function documentPlan(
  kind: 'rtf' | 'odt',
  name: string,
  markdown: string,
  report: ReportItem[],
  marker = '',
): ImportPlan {
  const m = marker.trim()
  // A scene break line comes out of RTF escaped, as Markdown keeps a lone "***" literal ("\*\*\*").
  const plain = (l: string) => l.replace(/\\([*#~_-])/g, '$1').trim()
  const isBreak = (l: string) =>
    m ? plain(l) === m : /^(\*\s*\*\s*\*|-{3,}|#|⁂|\*)$/.test(plain(l))
  const text = markdown
    .split('\n')
    .map((l) => (isBreak(l) ? '***' : l))
    .join('\n')
  return {
    kind,
    title: plainTitle(name.replace(/\.(rtf|odt)$/i, '')),
    language: guessLanguage(text),
    type: 'novel',
    manuscript: splitHeadings(text),
    notes: [],
    entries: [],
    files: [],
    labels: [],
    statuses: [],
    report,
  }
}

/** An RTF file as a book: paragraphs, emphasis, links, footnotes and comments; pictures left out. */
export function planRtf(
  name: string,
  data: Uint8Array,
  opts: { marker?: string } = {},
): ImportPlan {
  const r = rtfToMarkdown(new TextDecoder('latin1').decode(data))
  const report: ReportItem[] = r.pictures ? [{ key: 'pictures', count: r.pictures }] : []
  if (r.legacy) report.push({ key: 'legacyHindi', count: r.legacy })
  return documentPlan('rtf', name, r.markdown, report, opts.marker)
}

/** An OpenDocument text (.odt) as a book, from its headings, paragraphs, lists and tables. */
export function planOdt(
  name: string,
  data: Uint8Array,
  opts: { marker?: string } = {},
): ImportPlan {
  return documentPlan('odt', name, openDocumentText(data), [], opts.marker)
}
