// A script printed as the industry prints it (docs/script, "Export"): Courier 12 on Letter (A4 in
// French), 55 lines to a page, speech in its narrow column, names set in, page numbers top right
// from page two, (MORE) and (CONT'D) where a speech crosses a page. Shiro breaks the pages itself,
// from the same line counts the editor's footer uses, so Typst only sets what it is given. The
// same elements write Final Draft (.fdx), Fountain and Word with script styles.
import type { Block, Book, Run, ScriptEl } from './ast'
import { bookString } from './book'
import { SCREENPLAY_PAGE, writeFountain, type ScriptElement } from '../script/fountain'
import { lines as runLines } from './runs'
import { typstText } from './typst'
import { SCRIPT_FONT } from './fonts'

// ---------------------------------------------------------------- the script in a book

export interface ScriptDocument {
  title: string
  author: string
  /** Set for the stage: names centred, directions set in. */
  stage: boolean
  els: ScriptEl[]
}

/** The book's text as one script: script blocks as they are, anything else as action. */
export function scriptDocument(book: Book): ScriptDocument {
  const els: ScriptEl[] = []
  let stage = false
  const fromBlocks = (blocks: readonly Block[]) => {
    for (const b of blocks) {
      switch (b.t) {
        case 'script':
          if (b.style) stage = true
          els.push(...b.els)
          break
        case 'p':
          els.push({ role: 'action', runs: b.runs })
          break
        case 'h':
          els.push({ role: 'heading', runs: b.runs })
          break
        case 'center':
          els.push({ role: 'centered', runs: b.runs })
          break
        case 'quote':
        case 'verse':
        case 'letter':
        case 'callout':
          fromBlocks(b.blocks)
          break
        case 'list':
          for (const item of b.items) fromBlocks(item)
          break
      }
    }
  }
  for (const s of book.sections) if (s.role === 'body') fromBlocks(s.blocks)
  return {
    title: book.meta.title,
    author: book.meta.author,
    stage,
    els: els.filter((e) => e.role !== 'break' || els.length),
  }
}

// ---------------------------------------------------------------- the page

/** Where each element sits, in characters from the left margin, and how wide it runs. */
interface Place {
  x: number
  w: number
  align?: 'right' | 'center'
  upper?: boolean
  bold?: boolean
  italic?: boolean
}

/** The text column: six inches of Courier at ten characters an inch. */
const WIDTH = 60

const SCREEN: Record<ScriptEl['role'], Place> = {
  heading: { x: 0, w: 60, upper: true, bold: true },
  action: { x: 0, w: 60 },
  character: { x: 22, w: 38, upper: true },
  parenthetical: { x: 16, w: 25 },
  dialogue: { x: 10, w: 35 },
  lyric: { x: 10, w: 35, italic: true },
  transition: { x: 0, w: 60, align: 'right', upper: true },
  centered: { x: 0, w: 60, align: 'center' },
  break: { x: 0, w: 60 },
}

const STAGE: Record<ScriptEl['role'], Place> = {
  heading: { x: 0, w: 60, align: 'center', upper: true, bold: true },
  action: { x: 15, w: 45, italic: true },
  character: { x: 0, w: 60, align: 'center', upper: true },
  parenthetical: { x: 15, w: 45, italic: true },
  dialogue: { x: 0, w: 55 },
  lyric: { x: 5, w: 50, italic: true },
  transition: { x: 0, w: 60, align: 'right', upper: true },
  centered: { x: 0, w: 60, align: 'center' },
  break: { x: 0, w: 60 },
}

/** Dual dialogue: each speech in a half of the column. */
const HALF: Partial<Record<ScriptEl['role'], Place>> = {
  character: { x: 7, w: 21, upper: true },
  parenthetical: { x: 3, w: 24 },
  dialogue: { x: 0, w: 28 },
  lyric: { x: 0, w: 28, italic: true },
}
const RIGHT_HALF = 31

/** One piece of a printed line: where it starts and what it says. */
export interface PrintedSegment {
  x: number
  runs: Run[]
  bold?: boolean
  italic?: boolean
  /** A scene number, printed in both margins. */
  number?: string
}

/** A printed line; an empty one is a blank line. */
export type PrintedLine = PrintedSegment[]

const plain = (runs: readonly Run[]) => runs.map((r) => r.text).join('')
const visible = (runs: readonly Run[]) => [...plain(runs)].length

/** Runs in capitals. */
const upper = (runs: readonly Run[]): Run[] =>
  runs.map((r) => ({ ...r, text: r.text.toUpperCase() }))

/** Wraps runs at `width` characters, at spaces; a line break run starts a new line. */
export function wrapRuns(runs: readonly Run[], width: number): Run[][] {
  const out: Run[][] = []
  for (const line of runLines([...runs])) {
    // Words with their style, each followed by the space before the next.
    const words: Run[][] = [[]]
    for (const r of line) {
      const parts = r.text.split(/( +)/)
      for (const p of parts) {
        if (!p) continue
        if (/^ +$/.test(p)) words.push([])
        else words[words.length - 1]!.push({ ...r, text: p })
      }
    }
    let cur: Run[] = []
    let len = 0
    for (const w of words.filter((x) => x.length)) {
      const n = visible(w)
      if (len && len + 1 + n > width) {
        out.push(cur)
        cur = []
        len = 0
      }
      // A word longer than the line is cut where the line ends.
      let word = w
      let wn = n
      while (!len && wn > width) {
        const text = plain(word)
        out.push([{ ...word[0]!, text: [...text].slice(0, width).join('') }])
        word = [{ ...word[0]!, text: [...text].slice(width).join('') }]
        wn -= width
      }
      if (len) {
        cur.push({ ...word[0]!, text: ' ' })
        len++
      }
      cur.push(...word)
      len += wn
    }
    out.push(cur)
  }
  return out
}

/** An element's printed lines at its place. */
function setLines(e: ScriptEl, p: Place, dx = 0): PrintedLine[] {
  const runs = p.upper ? upper(e.runs) : e.runs
  return wrapRuns(runs, p.w).map((r, i) => {
    const n = visible(r)
    const x =
      p.align === 'right'
        ? p.x + p.w - n
        : p.align === 'center'
          ? p.x + Math.max(0, Math.floor((p.w - n) / 2))
          : p.x
    const seg: PrintedSegment = { x: x + dx, runs: r }
    if (p.bold) seg.bold = true
    if (p.italic) seg.italic = true
    if (i === 0 && e.number) seg.number = e.number
    return [seg]
  })
}

/** What goes on the page together: a heading, a paragraph, a speech, two speeches side by side. */
interface Unit {
  kind: 'heading' | 'action' | 'speech' | 'dual' | 'other'
  lines: PrintedLine[]
  /** Blank lines before it. */
  before: number
  /** A speech: its cue's text, to say it again on the next page, and the cue's place. */
  cue?: { runs: Run[]; x: number }
}

function units(els: readonly ScriptEl[], stage: boolean): Unit[] {
  const at = stage ? STAGE : SCREEN
  const out: Unit[] = []
  for (let i = 0; i < els.length; i++) {
    const e = els[i]!
    if (e.role === 'break') continue
    if (e.role === 'character') {
      // The speech: the cue and its parentheticals and lines, and the speech beside it if dual.
      const speech = (from: number, side?: 'left' | 'right') => {
        const part: ScriptEl[] = [els[from]!]
        let j = from + 1
        while (
          j < els.length &&
          (els[j]!.role === 'dialogue' ||
            els[j]!.role === 'parenthetical' ||
            els[j]!.role === 'lyric')
        )
          part.push(els[j++]!)
        const dx = side === 'right' ? RIGHT_HALF : 0
        const lines = part.flatMap((x) => setLines(x, (side && HALF[x.role]) || at[x.role], dx))
        return { lines, next: j }
      }
      const right = els.findIndex((x, k) => k > i && x.role === 'character')
      const left = speech(i, e.dual === 'left' ? 'left' : undefined)
      const other = e.dual === 'left' && right === left.next && els[right]!.dual === 'right'
      if (other) {
        const r = speech(right, 'right')
        const rows = Math.max(left.lines.length, r.lines.length)
        const lines: PrintedLine[] = []
        for (let k = 0; k < rows; k++) lines.push([...(left.lines[k] ?? []), ...(r.lines[k] ?? [])])
        out.push({ kind: 'dual', lines, before: 1 })
        i = r.next - 1
      } else {
        const place = at.character
        out.push({
          kind: 'speech',
          lines: left.lines,
          before: 1,
          cue: { runs: upper(e.runs), x: place.align === 'center' ? -1 : place.x },
        })
        i = left.next - 1
      }
      continue
    }
    out.push({
      kind: e.role === 'heading' ? 'heading' : e.role === 'action' ? 'action' : 'other',
      lines: setLines(e, at[e.role]),
      before: e.role === 'heading' ? 2 : 1,
    })
  }
  return out
}

export interface ScriptPagesOptions {
  /** Lines of text on a page. */
  lines?: number
  stage?: boolean
  /** The words for (MORE) and (CONT'D), in the book's language. */
  more?: string
  contd?: string
}

/**
 * The script broken into pages: a heading never ends a page, a paragraph breaks only with two
 * lines each side, and a speech breaks at the end of a sentence with (MORE) under it and its cue
 * again, (CONT'D), on the next page. Dual dialogue and short elements move whole.
 */
export function breakScriptPages(
  els: readonly ScriptEl[],
  o: ScriptPagesOptions = {},
): PrintedLine[][] {
  const max = o.lines ?? SCREENPLAY_PAGE.lines
  const more = o.more ?? '(MORE)'
  const contd = o.contd ?? "(CONT'D)"
  const pages: PrintedLine[][] = [[]]
  const page = () => pages[pages.length - 1]!
  const room = () => max - page().length
  const newPage = () => {
    if (page().length) pages.push([])
  }
  const put = (u: Unit, lines: PrintedLine[]) => {
    if (page().length) for (let k = 0; k < u.before; k++) page().push([])
    page().push(...lines)
  }
  const list = units(els, !!o.stage)
  for (let i = 0; i < list.length; i++) {
    const u = list[i]!
    const gap = page().length ? u.before : 0
    // A heading keeps the first two lines of what follows on its page.
    const next = list[i + 1]
    const keep = u.kind === 'heading' && next ? next.before + Math.min(2, next.lines.length) : 0
    if (gap + u.lines.length + keep <= room()) {
      put(u, u.lines)
      continue
    }
    const avail = room() - gap
    if (u.kind === 'action' && avail >= 2 && u.lines.length - avail >= 2) {
      put(u, u.lines.slice(0, avail))
      pages.push([])
      page().push(...u.lines.slice(avail))
      continue
    }
    if (u.kind === 'speech' && u.cue) {
      // The cue, at least two lines of speech and (MORE) here; a sentence's end to break at.
      const body = u.lines.slice(1)
      let cut = -1
      for (let k = Math.min(body.length - 2, avail - 2); k >= 2; k--) {
        const end = plain(body[k - 1]!.flatMap((s) => s.runs)).trimEnd()
        if (/[.!?…»”"')]$/.test(end)) {
          cut = k
          break
        }
      }
      if (cut > 0) {
        const cueX = u.lines[0]![0]!.x
        put(u, [u.lines[0]!, ...body.slice(0, cut), [{ x: cueX, runs: [{ text: more }] }]])
        pages.push([])
        const again = [...u.cue.runs, { text: ` ${contd}` }]
        page().push([{ x: cueX, runs: again }], ...body.slice(cut))
        continue
      }
    }
    newPage()
    page().push(...u.lines)
  }
  return pages.filter((p, i) => p.length || i === 0)
}

// ---------------------------------------------------------------- PDF

/** Courier at 12 points: ten characters an inch, six lines an inch. */
const CH = 7.2
const LINE = 12

function typstRuns(runs: readonly Run[]): string {
  return runs
    .map((r) => {
      if (!r.text) return ''
      let t = typstText(r.text)
      if (r.u) t = `#underline[${t}]`
      if (r.strong) t = `#strong[${t}]`
      if (r.em) t = `#emph[${t}]`
      return t
    })
    .join('')
}

function typstLine(line: PrintedLine): string {
  if (!line.length) return `#block(height: ${LINE}pt)[]`
  const segs = line.map((s) => {
    let body = typstRuns(s.runs)
    if (s.bold) body = `#strong[${body}]`
    if (s.italic) body = `#emph[${body}]`
    const n = s.number ? typstText(s.number) : ''
    return [
      `#place(top + left, dx: ${(s.x * CH).toFixed(1)}pt)[${body}]`,
      ...(n
        ? [
            `#place(top + left, dx: -0.75in)[${n}]`,
            `#place(top + left, dx: ${(WIDTH * CH + 0.375 * 72).toFixed(1)}pt)[${n}]`,
          ]
        : []),
    ].join('')
  })
  return `#block(height: ${LINE}pt, width: 100%)[${segs.join('')}]`
}

/** The title page: the title in capitals a third of the way down, then who wrote it. */
function titlePage(doc: ScriptDocument, lang: Book['meta']['language']): string {
  const title = typstText(doc.title.toUpperCase())
  const by = doc.author
    ? `#v(${LINE * 3}pt)\n#align(center)[${typstText(bookString(lang, 'writtenBy'))}]\n#v(${LINE}pt)\n#align(center)[${typstText(doc.author)}]`
    : ''
  return `#v(3in)\n#align(center)[#underline[${title}]]\n${by}\n#pagebreak()`
}

/** The script as a Typst source: the pages already broken, each line where it prints. */
export function toScriptTypst(book: Book, opts: { titlePage?: boolean } = {}): string {
  const doc = scriptDocument(book)
  const lang = book.meta.language
  // A4 outside English.
  const a4 = lang !== 'en'
  const pages = breakScriptPages(doc.els, {
    stage: doc.stage,
    more: bookString(lang, 'scriptMore'),
    contd: bookString(lang, 'scriptContd'),
  })
  const head = [
    `#set document(title: ${JSON.stringify(doc.title)}, author: ${JSON.stringify(doc.author)})`,
    `#set page(${a4 ? 'paper: "a4"' : 'width: 8.5in, height: 11in'}, margin: (left: 1.5in, right: ${a4 ? '0.77in' : '1in'}, top: 1in, bottom: 0.75in), header-ascent: 0.5in - ${LINE}pt, header: context { let n = counter(page).get().first() - ${opts.titlePage === false ? 0 : 1}; if n > 1 { align(right)[#n.] } })`,
    `#set text(font: (${JSON.stringify(SCRIPT_FONT)}, "Courier New", "DejaVu Sans Mono"), size: 12pt, lang: ${JSON.stringify(lang)}, hyphenate: false, top-edge: 9pt, bottom-edge: -3pt)`,
    `#set par(leading: 0pt, spacing: 0pt, justify: false)`,
    `#set block(spacing: 0pt)`,
  ]
  const body = pages.map((p) => p.map(typstLine).join('\n')).join('\n#pagebreak()\n')
  return [...head, ...(opts.titlePage === false ? [] : [titlePage(doc, lang)]), body].join('\n')
}

// ---------------------------------------------------------------- Fountain

/** Runs as Fountain writes emphasis. */
export function fountainRuns(runs: readonly Run[]): string {
  return runs
    .map((r) => {
      if (r.br) return '\n'
      let t = r.text.replace(/([*_\\])/g, '\\$1')
      if (!t) return ''
      if (r.u) t = `_${t}_`
      if (r.strong) t = `**${t}**`
      if (r.em) t = `*${t}*`
      return t
    })
    .join('')
}

/** The script as a Fountain file, its title page first. */
export function toFountain(book: Book): string {
  const doc = scriptDocument(book)
  const elements: ScriptElement[] = doc.els
    .filter((e) => e.role !== 'break' || true)
    .map((e) => ({
      role: e.role,
      lines: runLines(e.runs).map(fountainRuns),
      ...(e.dual ? { dual: e.dual } : {}),
      ...(e.number ? { number: e.number } : {}),
    }))
  const title = [
    `Title: ${doc.title}`,
    ...(doc.author ? ['Credit: Written by', `Author: ${doc.author}`] : []),
  ]
  return `${title.join('\n')}\n\n${writeFountain(elements)}`
}

// ---------------------------------------------------------------- Final Draft

const FDX_TYPE: Record<ScriptEl['role'], string> = {
  heading: 'Scene Heading',
  action: 'Action',
  character: 'Character',
  parenthetical: 'Parenthetical',
  dialogue: 'Dialogue',
  transition: 'Transition',
  centered: 'Action',
  lyric: 'Lyrics',
  break: 'Action',
}

const xml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function fdxText(runs: readonly Run[]): string {
  return runs
    .map((r) => {
      if (r.br) return '<Text>\n</Text>'
      if (!r.text) return ''
      const style = [r.strong && 'Bold', r.em && 'Italic', r.u && 'Underline'].filter(Boolean)
      return `<Text${style.length ? ` Style="${style.join('+')}"` : ''}>${xml(r.text)}</Text>`
    })
    .join('')
}

function fdxParagraph(e: ScriptEl): string {
  const attrs = [`Type="${FDX_TYPE[e.role]}"`]
  if (e.role === 'centered') attrs.push('Alignment="Center"')
  if (e.number) attrs.push(`Number="${xml(e.number)}"`)
  return `    <Paragraph ${attrs.join(' ')}>${fdxText(e.runs)}</Paragraph>`
}

/** The script as a Final Draft file (.fdx): one paragraph per element, dual dialogue paired. */
export function toFdx(book: Book): string {
  const doc = scriptDocument(book)
  const out: string[] = []
  const els = doc.els.filter((e) => e.role !== 'break')
  const speech = (from: number) => {
    let j = from + 1
    while (j < els.length && ['dialogue', 'parenthetical', 'lyric'].includes(els[j]!.role)) j++
    return j
  }
  for (let i = 0; i < els.length; i++) {
    const e = els[i]!
    const leftEnd = e.role === 'character' && e.dual === 'left' ? speech(i) : -1
    if (leftEnd > 0 && els[leftEnd]?.role === 'character' && els[leftEnd]!.dual === 'right') {
      // Both speeches inside one DualDialogue paragraph, as Final Draft keeps them.
      const end = speech(leftEnd)
      const pair = els.slice(i, end).map((x) => `      ${fdxParagraph(x).trimStart()}`)
      out.push(
        `    <Paragraph>\n     <DualDialogue>\n${pair.join('\n')}\n     </DualDialogue>\n    </Paragraph>`,
      )
      i = end - 1
      continue
    }
    out.push(fdxParagraph(e))
  }
  const titleLines = [
    `    <Paragraph Alignment="Center"><Text>${xml(doc.title.toUpperCase())}</Text></Paragraph>`,
    ...(doc.author
      ? [
          `    <Paragraph Alignment="Center"><Text>${xml(bookString(book.meta.language, 'writtenBy'))}</Text></Paragraph>`,
          `    <Paragraph Alignment="Center"><Text>${xml(doc.author)}</Text></Paragraph>`,
        ]
      : []),
  ]
  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="no" ?>',
    `<FinalDraft DocumentType="Script" Template="No" Version="5">`,
    '  <Content>',
    ...out,
    '  </Content>',
    '  <TitlePage>',
    '   <Content>',
    ...titleLines,
    '   </Content>',
    '  </TitlePage>',
    '</FinalDraft>',
    '',
  ].join('\n')
}

// ---------------------------------------------------------------- Word

/** Word paragraph styles for a script, named as screenwriting software names them. */
export const SCRIPT_STYLES: Record<Exclude<ScriptEl['role'], 'break'>, string> = {
  heading: 'Scene Heading',
  action: 'Action',
  character: 'Character',
  parenthetical: 'Parenthetical',
  dialogue: 'Dialogue',
  transition: 'Transition',
  centered: 'Centered',
  lyric: 'Lyrics',
}

/** The script as a .docx whose paragraphs carry script styles, for producers who ask for Word. */
export async function toScriptDocx(book: Book): Promise<Uint8Array> {
  const d = await import('docx')
  const doc = scriptDocument(book)
  const lang = book.meta.language
  const at = doc.stage ? STAGE : SCREEN
  const TW = 144 // twips in a character of Courier 12
  const id = (role: keyof typeof SCRIPT_STYLES) => SCRIPT_STYLES[role].replace(/\s/g, '')
  const paragraphStyles = (Object.keys(SCRIPT_STYLES) as (keyof typeof SCRIPT_STYLES)[]).map(
    (role) => {
      const p = at[role]
      const keepNext = role === 'heading' || role === 'character' || role === 'parenthetical'
      return {
        id: id(role),
        name: SCRIPT_STYLES[role],
        basedOn: 'Normal',
        next: role === 'character' || role === 'parenthetical' ? 'Dialogue' : 'Action',
        quickFormat: true,
        run: {
          font: SCRIPT_FONT,
          size: 24,
          ...(p.bold ? { bold: true } : {}),
          ...(p.italic ? { italics: true } : {}),
          ...(p.upper ? { allCaps: true } : {}),
        },
        paragraph: {
          indent: {
            left: p.align === 'center' ? 0 : p.x * TW,
            right: p.align ? 0 : Math.max(0, (WIDTH - p.x - p.w) * TW),
          },
          ...(p.align === 'right'
            ? { alignment: d.AlignmentType.RIGHT }
            : p.align === 'center'
              ? { alignment: d.AlignmentType.CENTER }
              : {}),
          spacing: { line: 240, lineRule: d.LineRuleType.EXACT },
          ...(keepNext ? { keepNext: true, keepLines: true } : {}),
        },
      }
    },
  )
  const runs = (rs: readonly Run[]) =>
    rs.map((r) =>
      r.br
        ? new d.TextRun({ text: '', break: 1 })
        : new d.TextRun({
            text: r.text,
            ...(r.em ? { italics: true } : {}),
            ...(r.strong ? { bold: true } : {}),
            ...(r.u ? { underline: {} } : {}),
          }),
    )
  const els = doc.els.filter(
    (e): e is ScriptEl & { role: keyof typeof SCRIPT_STYLES } => e.role !== 'break',
  )
  const body = els.map((e, i) => {
    const prev = els[i - 1]
    const inSpeech =
      (e.role === 'dialogue' || e.role === 'parenthetical' || e.role === 'lyric') &&
      (prev?.role === 'character' || prev?.role === 'parenthetical' || prev?.role === 'dialogue')
    const before = i === 0 || inSpeech ? 0 : e.role === 'heading' ? 480 : 240
    return new d.Paragraph({ style: id(e.role), children: runs(e.runs), spacing: { before } })
  })
  const center = (text: string, before = 0) =>
    new d.Paragraph({
      alignment: d.AlignmentType.CENTER,
      spacing: { before },
      children: [new d.TextRun({ text, font: SCRIPT_FONT, size: 24 })],
    })
  const title = [
    center(doc.title.toUpperCase(), 4320),
    ...(doc.author ? [center(bookString(lang, 'writtenBy'), 720), center(doc.author, 240)] : []),
  ]
  // A4 outside English.
  const a4 = lang !== 'en'
  const file = new d.Document({
    creator: doc.author || 'Shiro',
    title: doc.title,
    styles: {
      default: { document: { run: { font: SCRIPT_FONT, size: 24 } } },
      paragraphStyles,
    },
    sections: [
      {
        properties: {
          titlePage: true,
          page: {
            size: a4 ? { width: 11906, height: 16838 } : { width: 12240, height: 15840 },
            margin: { top: 1440, bottom: 1080, left: 2160, right: a4 ? 1109 : 1440, header: 720 },
          },
        },
        headers: {
          first: new d.Header({ children: [] }),
          default: new d.Header({
            children: [
              new d.Paragraph({
                alignment: d.AlignmentType.RIGHT,
                children: [
                  new d.TextRun({
                    children: [d.PageNumber.CURRENT, '.'],
                    font: SCRIPT_FONT,
                    size: 24,
                  }),
                ],
              }),
            ],
          }),
        },
        children: [...title, new d.Paragraph({ children: [new d.PageBreak()] }), ...body],
      },
    ],
  })
  return new Uint8Array(await d.Packer.toArrayBuffer(file))
}
