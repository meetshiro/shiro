// Word (.docx) import: text with italics, bold, underline and strikethrough; comments and
// tracked changes as CriticMarkup; footnotes; split into chapters and scenes at headings, page
// breaks or a marker line (spec section 11).
import { isJapaneseChapter } from './japanese'
import { XMLParser } from 'fast-xml-parser'
import {
  guessLanguage,
  isChapterLine,
  plainTitle,
  type ImportNode,
  type ImportPlan,
  type ReportItem,
} from './plan'
import { legacyFont, legacyToUnicode, type LegacyFont } from '../hindi/legacy'
import { readLegacy, spansToMarkdown, type RtfSpan } from './rtf'
import { unzipXml } from './zip'

export type SplitMode = 'headings' | 'pagebreaks' | 'marker'

export interface WordOptions {
  split?: SplitMode
  /** The line that separates scenes, such as "***" or "#". */
  marker?: string
}

type Node = Record<string, unknown> & { ':@'?: Record<string, string> }

/** Ends a paragraph's part of a comment that goes on in the next paragraph (never written out). */
const CARRIED = '\u0001'

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '',
  preserveOrder: true,
  trimValues: false,
  parseTagValue: false,
  parseAttributeValue: false,
})

const tagOf = (n: Node) => Object.keys(n).find((k) => k !== ':@')!
const kids = (n: Node): Node[] => (n[tagOf(n)] as Node[]) ?? []
const attr = (n: Node, a: string) => n[':@']?.[`w:${a}`] ?? n[':@']?.[a]
const find = (n: Node, tag: string) => kids(n).find((k) => tagOf(k) === tag)

interface Para {
  /** Heading level from the paragraph's style, 0 for body text. */
  level: number
  title: boolean
  pageBefore: boolean
  /** Markdown text. */
  md: string
  plain: string
}

export async function planWord(
  name: string,
  data: Uint8Array,
  opts: WordOptions = {},
): Promise<ImportPlan> {
  const zip = unzipXml(data)
  const dec = new TextDecoder()
  const xml = (p: string) => (zip[p] ? (parser.parse(dec.decode(zip[p])) as Node[]) : [])
  const report: ReportItem[] = []

  // Styles: which style ids are headings, by outline level or name.
  const levels = new Map<string, number>()
  const titleStyles = new Set<string>()
  for (const root of xml('word/styles.xml'))
    for (const s of tagOf(root) === 'w:styles' ? kids(root) : [])
      if (tagOf(s) === 'w:style') {
        const id = attr(s, 'styleId') ?? ''
        const nm = String(attr(find(s, 'w:name') ?? {}, 'val') ?? '').toLowerCase()
        const ppr = find(s, 'w:pPr')
        const ol = ppr ? find(ppr, 'w:outlineLvl') : undefined
        const m = /^(heading|titre)\s*(\d)$/.exec(nm)
        if (ol) levels.set(id, Number(attr(ol, 'val')) + 1)
        else if (m) levels.set(id, Number(m[2]))
        if (nm === 'title' || nm === 'titre') titleStyles.add(id)
      }

  // Fonts, only to know Hindi typed in one from before Unicode (Kruti Dev): the run's, else its
  // style's and what that is based on, else its paragraph's, else the document's.
  const styleFonts = new Map<string, string>()
  const basedOn = new Map<string, string>()
  let usual = ''
  let plainStyle = ''
  const fontIn = (rpr: Node | undefined): string | undefined => {
    const f = rpr && find(rpr, 'w:rFonts')
    const name = f && (attr(f, 'ascii') ?? attr(f, 'hAnsi'))
    return name ? String(name) : undefined
  }
  for (const root of xml('word/styles.xml'))
    for (const s of tagOf(root) === 'w:styles' ? kids(root) : []) {
      if (tagOf(s) === 'w:docDefaults') {
        const d = find(s, 'w:rPrDefault')
        usual = fontIn(d && find(d, 'w:rPr')) ?? ''
      }
      if (tagOf(s) !== 'w:style') continue
      const id = String(attr(s, 'styleId') ?? '')
      const font = fontIn(find(s, 'w:rPr'))
      if (font) styleFonts.set(id, font)
      const base = attr(find(s, 'w:basedOn') ?? {}, 'val')
      if (base) basedOn.set(id, String(base))
      if (attr(s, 'type') === 'paragraph' && String(attr(s, 'default') ?? '') === '1')
        plainStyle = id
    }
  const styleFont = (id: string): string | undefined => {
    for (let s: string | undefined = id, i = 0; s && i < 20; s = basedOn.get(s), i++)
      if (styleFonts.has(s)) return styleFonts.get(s)
    return undefined
  }

  // What reading a paragraph counts and looks up. Declared before the footnotes and comments are
  // read: their paragraphs go through `paraText` too, and may hold links, pictures or notes.
  let noteCount = 0
  const notes: string[] = []
  let textBoxes = 0
  /** Stretches of Hindi typed in a font from before Unicode, read as real letters. */
  let legacy = 0
  /** Tables with merged cells or tables inside them, kept as simple tables. */
  let tables = 0
  /** Link targets by relationship id; each part of the document has its own. */
  const relsOf = (path: string) => {
    const out = new Map<string, string>()
    for (const root of xml(path))
      for (const r of kids(root))
        if (tagOf(r) === 'Relationship') out.set(String(attr(r, 'Id')), String(attr(r, 'Target')))
    return out
  }
  const comments = new Map<string, string>()
  const footnotes = new Map<string, string>()
  /** Comments whose marked text has begun and not ended yet: it can run over paragraphs. */
  const openComments: string[] = []
  /** The comments whose marked text ends somewhere. */
  const commentEnds = new Set<string>()
  for (const part of ['word/document.xml', 'word/footnotes.xml'])
    if (zip[part])
      for (const m of dec.decode(zip[part]).matchAll(/<w:commentRangeEnd\b[^>]*\bw:id="([^"]*)"/g))
        commentEnds.add(m[1]!)
  let rels = relsOf('word/_rels/comments.xml.rels')
  for (const root of xml('word/comments.xml'))
    for (const c of kids(root))
      if (tagOf(c) === 'w:comment')
        comments.set(
          String(attr(c, 'id')),
          kids(c)
            .map((p) => paraText(p).plain)
            .join(' ')
            .trim(),
        )
  rels = relsOf('word/_rels/footnotes.xml.rels')
  for (const root of xml('word/footnotes.xml'))
    for (const f of kids(root))
      if (tagOf(f) === 'w:footnote' && Number(attr(f, 'id')) > 0)
        footnotes.set(
          String(attr(f, 'id')),
          kids(f)
            .map((p) => paraText(p).md)
            .join(' ')
            .trim(),
        )
  rels = relsOf('word/_rels/document.xml.rels')

  /** One paragraph's text as Markdown, with its marks and CriticMarkup. */
  function paraText(p: Node): {
    md: string
    plain: string
    pageBreak: boolean
    afterBreak: string
  } {
    const spans: RtfSpan[] = []
    const ppr = find(p, 'w:pPr')
    const ownFont =
      styleFont(String(attr((ppr && find(ppr, 'w:pStyle')) ?? {}, 'val') ?? plainStyle)) ?? usual
    /** The words alone, each stretch with its font. */
    const bare: RtfSpan[] = []
    let pageBreak = false
    let afterBreak = false
    const after: RtfSpan[] = []
    const push = (
      text: string,
      marks: {
        i?: boolean
        b?: boolean
        u?: boolean
        s?: boolean
        raw?: boolean
        font?: LegacyFont | null
      },
    ) => {
      if (!text) return
      const font = marks.font ?? null
      if (!marks.raw) {
        const before = bare[bare.length - 1]
        if (before && (before.font ?? null) === font) before.text += text
        else bare.push({ text, i: false, b: false, u: false, s: false, font })
      }
      const into = afterBreak ? after : spans
      // Word cuts one word into several runs (spelling marks, revision ids): runs with the same
      // marks are one span, or "Hel" and "lo" in italics would come out as *Hel**lo*.
      const last = into[into.length - 1]
      if (
        last &&
        !last.raw &&
        !marks.raw &&
        last.i === !!marks.i &&
        last.b === !!marks.b &&
        last.u === !!marks.u &&
        last.s === !!marks.s &&
        (last.font ?? null) === font
      ) {
        last.text += text
        return
      }
      into.push({
        text,
        i: !!marks.i,
        b: !!marks.b,
        u: !!marks.u,
        s: !!marks.s,
        ...(marks.raw ? { raw: true } : {}),
        ...(font ? { font } : {}),
      })
    }
    const run = (r: Node, href?: string) => {
      const rpr = find(r, 'w:rPr')
      const on = (t: string) => {
        const x = rpr && find(rpr, t)
        return !!x && !['0', 'false', 'none'].includes(String(attr(x, 'val') ?? 'true'))
      }
      const marks = {
        i: on('w:i'),
        b: on('w:b'),
        u: on('w:u'),
        s: on('w:strike') || on('w:dstrike'),
        font: legacyFont(
          fontIn(rpr) ??
            styleFont(String(attr((rpr && find(rpr, 'w:rStyle')) ?? {}, 'val') ?? '')) ??
            ownFont,
        ),
      }
      for (const k of kids(r)) {
        const t = tagOf(k)
        if (t === 'w:t' || t === 'w:delText') {
          const txt = kids(k)
            .map((x) => String(x['#text'] ?? ''))
            .join('')
          if (href)
            push(`[${marks.font ? legacyToUnicode(txt, marks.font) : txt}](${href})`, { raw: true })
          else push(txt, marks)
        } else if (t === 'w:tab') push('\t', marks)
        // A non-breaking hyphen is a character of the word; a soft hyphen is only a place to break.
        else if (t === 'w:noBreakHyphen') push('\u2011', marks)
        else if (t === 'w:cr') push('\n', {})
        else if (t === 'w:sym') {
          // A symbol by its code. Symbol fonts keep theirs in a private range that means nothing
          // in any other font: those are left out.
          const code = parseInt(String(attr(k, 'char') ?? ''), 16)
          if (code >= 0x20 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xf8ff))
            push(String.fromCodePoint(code), marks)
        } else if (t === 'w:br') {
          if (attr(k, 'type') === 'page') {
            pageBreak = true
            afterBreak = true
          } else push('\n', {})
        } else if (t === 'w:footnoteReference') {
          const text = footnotes.get(String(attr(k, 'id')))
          if (text !== undefined) {
            notes.push(text)
            push(`[^${++noteCount}]`, { raw: true })
          }
        } else if (t === 'mc:AlternateContent' || t === 'w:drawing' || t === 'w:pict') textBoxes++
      }
    }
    const walk = (nodes: Node[], href?: string) => {
      for (const k of nodes) {
        const t = tagOf(k)
        if (t === 'w:r') run(k, href)
        // Text moved with Track Changes on is a deletion where it was and an insertion where it went.
        else if (t === 'w:ins' || t === 'w:moveTo') {
          push('{++', { raw: true })
          walk(kids(k), href)
          push('++}', { raw: true })
        } else if (t === 'w:del' || t === 'w:moveFrom') {
          push('{--', { raw: true })
          walk(kids(k), href)
          push('--}', { raw: true })
        } else if (t === 'w:hyperlink') {
          const id = attr(k, 'r:id') ?? k[':@']?.['r:id']
          walk(kids(k), id ? rels.get(String(id)) : undefined)
        } else if (t === 'w:commentRangeStart') {
          // A range that never ends marks nothing.
          const id = String(attr(k, 'id'))
          if (commentEnds.has(id)) {
            openComments.push(id)
            push('{==', { raw: true })
          }
        } else if (t === 'w:commentRangeEnd') {
          const id = String(attr(k, 'id'))
          const at = openComments.indexOf(id)
          if (at >= 0) {
            openComments.splice(at, 1)
            push(`==}{>>${(comments.get(id) ?? '').replace(/<<\}/g, '')}<<}`, { raw: true })
          }
        } else if (
          t === 'w:smartTag' ||
          t === 'w:sdt' ||
          t === 'w:sdtContent' ||
          t === 'w:customXml' ||
          t === 'w:fldSimple'
        )
          walk(kids(k), href)
      }
    }
    // A comment on text that runs over several paragraphs: each paragraph's part is marked, and
    // the comment comes after the last. CriticMarkup marks do not cross paragraphs.
    push('{=='.repeat(openComments.length), { raw: true })
    walk(kids(p))
    push(`==}${CARRIED}`.repeat(openComments.length), { raw: true })
    legacy += readLegacy(spans) + readLegacy(after)
    readLegacy(bare)
    const plain = bare.map((s) => s.text).join('')
    const clean = (s: string) =>
      s
        .replace(new RegExp(`\\{==([\\s\\S]*?)==\\}(?!\\{>>|${CARRIED})`, 'g'), '$1')
        .replaceAll(CARRIED, '')
    return {
      md: clean(spansToMarkdown(spans)),
      plain,
      pageBreak,
      afterBreak: clean(spansToMarkdown(after)),
    }
  }

  /**
   * A Word table as a pipe table, its first row the header. Merged cells are spread over the
   * columns they cover and nested tables flattened into their cell; both are reported.
   */
  function tableMarkdown(tbl: Node): string {
    let merged = false
    const cellText = (c: Node): string =>
      kids(c)
        .flatMap((k) => {
          if (tagOf(k) === 'w:p') return [paraText(k).md]
          if (tagOf(k) === 'w:tbl') {
            merged = true
            return kids(k)
              .filter((r) => tagOf(r) === 'w:tr')
              .map((r) =>
                kids(r)
                  .filter((x) => tagOf(x) === 'w:tc')
                  .map(cellText)
                  .join(' '),
              )
          }
          return []
        })
        .map((x) => x.trim())
        .filter(Boolean)
        .join('<br>')
        .replace(/\n/g, '<br>')
        .replace(/\|/g, '\\|')
    const rows = kids(tbl)
      .filter((r) => tagOf(r) === 'w:tr')
      .map((r) =>
        kids(r)
          .filter((c) => tagOf(c) === 'w:tc')
          .flatMap((c) => {
            const pr = find(c, 'w:tcPr')
            const span = Number(attr((pr && find(pr, 'w:gridSpan')) ?? {}, 'val') ?? 1) || 1
            if (span > 1 || (pr && find(pr, 'w:vMerge'))) merged = true
            return [cellText(c), ...Array.from({ length: span - 1 }, () => '')]
          }),
      )
      .filter((r) => r.length)
    if (!rows.length) return ''
    if (merged) tables++
    const cols = Math.max(...rows.map((r) => r.length))
    const line = (r: string[]) =>
      `| ${Array.from({ length: cols }, (_x, i) => r[i] ?? '').join(' | ')} |`
    return [
      line(rows[0]!),
      line(Array.from({ length: cols }, () => '---')),
      ...rows.slice(1).map(line),
    ].join('\n')
  }

  const paras: Para[] = []
  /** The paragraph before this one closed a section that ends its page. */
  let sectionEnded = false
  const walkBody = (nodes: Node[]) => {
    for (const n of nodes) {
      const t = tagOf(n)
      if (t === 'w:p') {
        const ppr = find(n, 'w:pPr')
        const style = String(attr((ppr && find(ppr, 'w:pStyle')) ?? {}, 'val') ?? '')
        const ol = ppr && find(ppr, 'w:outlineLvl')
        const level = levels.get(style) ?? (ol ? Number(attr(ol, 'val')) + 1 : 0)
        const pageBefore = !!(ppr && find(ppr, 'w:pageBreakBefore')) || sectionEnded
        // A section's break is on its last paragraph: the page turns after it. A continuous
        // section (other columns or margins) turns none.
        const sect = ppr && find(ppr, 'w:sectPr')
        sectionEnded = !!sect && attr(find(sect, 'w:type') ?? {}, 'val') !== 'continuous'
        const r = paraText(n)
        paras.push({
          level: level > 6 ? 0 : level,
          title: titleStyles.has(style),
          pageBefore,
          md: r.md,
          plain: r.plain,
        })
        if (r.pageBreak)
          paras.push({
            level: 0,
            title: false,
            pageBefore: true,
            md: r.afterBreak,
            plain: r.afterBreak,
          })
      } else if (t === 'w:tbl') {
        const md = tableMarkdown(n)
        if (md) paras.push({ level: 0, title: false, pageBefore: false, md, plain: md })
      } else if (t === 'w:sdt' || t === 'w:sdtContent' || t === 'w:customXml') walkBody(kids(n))
    }
  }
  const doc = xml('word/document.xml')
  const body = doc
    .flatMap((d) => (tagOf(d) === 'w:document' ? kids(d) : []))
    .find((k) => tagOf(k) === 'w:body')
  if (body) walkBody(kids(body))

  // A document without heading styles whose chapters are paragraphs of their own ("CHAPTER I. I
  // GO TO STYLES", "Chapter 3"), as a book saved from a web page or a plain text often is: those
  // paragraphs open its chapters, as headings would. Two at least, and none ending as a sentence
  // does unless it is only the word and its number ("Chapter 3."), so that prose that starts
  // with the word ("Chapter one opens.") stays prose. A short line alone before the first is the
  // book's title, as the Title style would say.
  const chapterLine = (t: string) =>
    isJapaneseChapter(t) ||
    (isChapterLine(t) && (!/[.!?…,;:]$/.test(t.trim()) || /^\S+\s+\S+\.$/.test(t.trim())))
  if ((!opts.split || opts.split === 'headings') && !paras.some((p) => p.level)) {
    const lines = paras.filter((p) => !p.title && chapterLine(p.plain))
    if (lines.length >= 2) {
      for (const p of lines) p.level = 1
      const before = paras.slice(0, paras.indexOf(lines[0]!)).filter((p) => p.plain.trim())
      const lone = before.length === 1 ? before[0]! : null
      if (
        lone &&
        !paras.some((p) => p.title) &&
        lone.plain.trim().split(/\s+/).length <= 12 &&
        !/[.!?…:;,]$/.test(lone.plain.trim())
      )
        lone.title = true
    }
  }

  // Title: the Title style, or the document properties, or the file name.
  let title = paras.find((p) => p.title)?.plain.trim() ?? ''
  if (!title)
    for (const root of xml('docProps/core.xml'))
      for (const k of kids(root))
        if (tagOf(k) === 'dc:title')
          title = kids(k)
            .map((x) => String(x['#text'] ?? ''))
            .join('')
            .trim()
  title ||= plainTitle(name)

  const split =
    opts.split ??
    (paras.some((p) => p.level)
      ? 'headings'
      : paras.some((p) => p.pageBefore)
        ? 'pagebreaks'
        : 'marker')
  const marker = (opts.marker ?? '').trim()
  const isMarker = (p: Para) =>
    marker ? p.plain.trim() === marker : /^\s*(\*\s*\*\s*\*|#|⁂|\*)\s*$/.test(p.plain)
  const top = Math.min(...paras.filter((p) => p.level).map((p) => p.level), 9)

  const manuscript: ImportNode[] = []
  let chapter: ImportNode | null = null
  let scene: { title: string; lines: string[] } | null = null
  let n = 0
  const flushScene = () => {
    if (!scene) return
    const text = scene.lines
      .join('\n\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
    if (text || scene.title) {
      const node: ImportNode = {
        title: scene.title || `${++n}`,
        kind: 'scene',
        body: text,
        meta: {},
        children: [],
      }
      if (chapter) chapter.children.push(node)
      else manuscript.push(node)
    }
    scene = null
  }
  const newChapter = (t: string) => {
    flushScene()
    chapter = { title: t, kind: 'folder', meta: {}, children: [] }
    manuscript.push(chapter)
  }
  for (const p of paras) {
    if (p.title) continue
    if (split === 'headings' && p.level === top) {
      newChapter(p.plain.trim())
      continue
    }
    if (split === 'headings' && p.level === top + 1) {
      flushScene()
      scene = { title: p.plain.trim(), lines: [] }
      continue
    }
    if (split === 'pagebreaks' && p.pageBefore) newChapter('')
    if (isMarker(p)) {
      flushScene()
      continue
    }
    if (p.level && split !== 'headings') {
      newChapter(p.plain.trim())
      continue
    }
    scene ??= { title: '', lines: [] }
    if (p.md.trim() || scene.lines.length)
      scene.lines.push(p.level ? `${'#'.repeat(p.level)} ${p.md}` : p.md)
  }
  flushScene()
  // Number untitled chapters and scenes.
  let ch = 0
  for (const c of manuscript)
    if (c.kind === 'folder') {
      ch++
      if (!c.title) c.title = `${ch}`
      c.children.forEach((s, k) => {
        if (/^\d+$/.test(s.title)) s.title = `${k + 1}`
      })
    }
  // Footnote definitions go at the end of the scene that calls them.
  if (notes.length) {
    const all: ImportNode[] = []
    const walk = (ns: ImportNode[]) =>
      ns.forEach((x) => (x.kind === 'folder' ? walk(x.children) : all.push(x)))
    walk(manuscript)
    for (const s of all) {
      const ids = [...(s.body ?? '').matchAll(/\[\^(\d+)\]/g)].map((m) => Number(m[1]))
      if (ids.length)
        s.body = `${s.body}\n\n${ids.map((i) => `[^${i}]: ${notes[i - 1] ?? ''}`).join('\n')}`
    }
  }
  if (textBoxes) report.push({ key: 'textBoxes', count: textBoxes })
  if (legacy) report.push({ key: 'legacyHindi', count: legacy })
  if (tables) report.push({ key: 'complexLayout', count: tables })

  return {
    kind: 'docx',
    title,
    language: guessLanguage(paras.map((p) => p.plain).join('\n')),
    type: 'novel',
    manuscript,
    notes: [],
    entries: [],
    files: [],
    labels: [],
    statuses: [],
    report,
  }
}
