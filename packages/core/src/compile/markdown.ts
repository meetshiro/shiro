// Vault Markdown to compile blocks. Private notes and CriticMarkup deletions and comments are
// dropped, insertions and substitutions are kept, wikilinks print their text, citations are
// rendered in the project's style, and footnotes become numbered notes.
import MarkdownIt from 'markdown-it'
import { parseCitations, type Citation } from '../world/citations'
import { cjkEmphasis } from '../japanese/markdown'
import { joinsTight, rubyPieces } from '../japanese/ruby'
import type { CellAlign, Block, Note, Run, ScriptEl } from './ast'
import { readScript, scriptElements, scriptRuns, type ScriptStyle } from '../script/fountain'
import { imagePath, readImageAttrs } from './images'
import { lines } from './runs'
import { screenFields, screenKind } from './screens'
import {
  ATTRIBUTION,
  INDENT,
  indentWidth,
  keepsIndent,
  keepsLines,
  lineIndents,
  messageSides,
  proseAndScripts,
  scriptKindStyle,
  specialFamily,
  specialMarker,
  splitSender,
  textStyle,
} from './special'

type Token = ReturnType<InstanceType<typeof MarkdownIt>['parse']>[number]

const md = cjkEmphasis(
  new MarkdownIt('commonmark', { html: true, linkify: false, typographer: false }).enable('table'),
)

/** How a citation prints: text in the line (author-date styles) or a note (note styles). */
export type CiteRender = (cite: Citation) => { note: boolean; text: string }

export interface ParseContext {
  /** Number of the last note in the current scope; advanced as notes are found. */
  noteCount: number
  /** Notes found, in order. */
  notes: Note[]
  cite?: CiteRender
  /**
   * Keep CriticMarkup as Word's tracked changes and comments (DOCX for an editor): additions
   * and removals become runs marked `ins` and `del`, and notes become comments, collected here.
   */
  track?: { comments: string[] }
  /**
   * Print's index: the keys for a mark's text (`%%index: Term%%`), and for the entry a wikilink
   * points to when that entry is indexed. Without it, marks are private notes like any other.
   */
  index?: { mark: (text: string) => string[]; linked?: (target: string) => string | null }
  /** The scene is a script (screenplay or stage play), set by this preset: its body is Fountain. */
  script?: ScriptStyle
  /**
   * A line break in the source is a line break in print, as in a text written in a field and
   * shown with its lines (an epigraph's verse), rather than a space as in a scene.
   */
  lines?: boolean
}

const OPEN = ''
const CLOSE = ''
const SLOT = /([FCI])(\d+)/g

/** Markers for tracked changes while a scene is parsed: in, out, comment from, comment to. */
const T_INS = '\uE010'
const T_INS_END = '\uE011'
const T_DEL = '\uE012'
const T_DEL_END = '\uE013'
const T_COMMENT = /\uE014(\d+)\uE015|\uE016(\d+)\uE017/g
const TRACK = /[\uE010-\uE013]|\uE014(\d+)\uE015|\uE016(\d+)\uE017/g

/** CriticMarkup kept as markers for Word's tracked changes and comments. */
function trackSource(text: string, comments: string[]): string {
  const note = (c: string) => comments.push(c.trim()) - 1
  return (
    text
      .replace(/\{==([\s\S]*?)==\}\{>>([\s\S]*?)<<\}/g, (_m, x: string, c: string) => {
        const n = note(c)
        return `\uE014${n}\uE015${x}\uE016${n}\uE017`
      })
      .replace(/\{>>([\s\S]*?)<<\}/g, (_m, c: string) => {
        const n = note(c)
        return `\uE014${n}\uE015\uE016${n}\uE017`
      })
      .replace(/\{\+\+([\s\S]*?)\+\+\}/g, `${T_INS}$1${T_INS_END}`)
      .replace(/\{--([\s\S]*?)--\}/g, `${T_DEL}$1${T_DEL_END}`)
      .replace(/\{~~([\s\S]*?)~>([\s\S]*?)~~\}/g, `${T_DEL}$1${T_DEL_END}${T_INS}$2${T_INS_END}`)
      .replace(/\{==([\s\S]*?)==\}/g, '$1')
      // Highlights (`==words==`, `<mark class="green">`) are the writer's own marks: the words stay.
      .replace(/(?<![{=\\])==(?![\s=])([^\n]*?)(?<![\s\\])==(?![=}])/g, '$1')
      .replace(/<mark(?:\s[^>]*)?>|<\/mark>/gi, '')
  )
}

/** Runs split at the tracking markers: each run in, out or neither, comments as empty runs. */
function trackRuns(runs: Run[], state: { ins: boolean; del: boolean }): Run[] {
  const out: Run[] = []
  for (const r of runs) {
    if (!/[\uE010-\uE017]/.test(r.text)) {
      out.push({ ...r, ...(state.ins ? { ins: true } : {}), ...(state.del ? { del: true } : {}) })
      continue
    }
    let last = 0
    const piece = (to: number) => {
      if (to > last)
        out.push({
          ...r,
          text: r.text.slice(last, to),
          ...(state.ins ? { ins: true } : {}),
          ...(state.del ? { del: true } : {}),
        })
    }
    for (const m of r.text.matchAll(TRACK)) {
      piece(m.index)
      last = m.index + m[0].length
      if (m[0] === T_INS) state.ins = true
      else if (m[0] === T_INS_END) state.ins = false
      else if (m[0] === T_DEL) state.del = true
      else if (m[0] === T_DEL_END) state.del = false
      else if (m[1] !== undefined) out.push({ text: '', commentStart: Number(m[1]) })
      else if (m[2] !== undefined) out.push({ text: '', commentEnd: Number(m[2]) })
    }
    piece(r.text.length)
  }
  return out
}
void T_COMMENT

/** An index mark (print): `%%index: Term%%`. See `bookindex.ts`. */
export const INDEX_MARK = /%%index:[ \t]*([\s\S]*?)[ \t]*%%/gi

/** A wikilink: `[[Target]]`, `[[Target#Heading]]`, `[[Target|words]]`. */
const WIKILINK = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g

/** Removes what never compiles and resolves CriticMarkup to the current text. */
export function cleanSource(text: string): string {
  return (
    text
      .replace(/%%[\s\S]*?%%/g, '')
      .replace(/\{>>[\s\S]*?<<\}/g, '')
      .replace(/\{--[\s\S]*?--\}/g, '')
      .replace(/\{\+\+([\s\S]*?)\+\+\}/g, '$1')
      .replace(/\{~~[\s\S]*?~>([\s\S]*?)~~\}/g, '$1')
      .replace(/\{==([\s\S]*?)==\}/g, '$1')
      // Highlights (`==words==`, `<mark class="green">`) are the writer's own marks: the words stay.
      .replace(/(?<![{=\\])==(?![\s=])([^\n]*?)(?<![\s\\])==(?![=}])/g, '$1')
      .replace(/<mark(?:\s[^>]*)?>|<\/mark>/gi, '')
      .replace(WIKILINK, (_m, target: string, alias?: string) => (alias ?? target).trim())
  )
}

/** Parses one scene's Markdown into blocks; notes are numbered from `ctx.noteCount`. */
/**
 * A text without the characters no book format takes: control characters that a paste from Word
 * or a text import leaves in a scene (a form feed between pages, a vertical tab for a soft
 * return). XML forbids them, so one of them made an EPUB chapter a file that strict readers and
 * stores refuse.
 */
export function printable(text: string): string {
  const unfit = (n: number) =>
    (n < 32 && n !== 9 && n !== 10 && n !== 13) || n === 0xfffe || n === 0xffff
  let clean = true
  for (let i = 0; clean && i < text.length; i++) clean = !unfit(text.charCodeAt(i))
  if (clean) return text
  let out = ''
  for (let i = 0; i < text.length; i++) if (!unfit(text.charCodeAt(i))) out += text[i]
  return out
}

export function parseBody(body: string, ctx: ParseContext): Block[] {
  body = printable(body)
  // Index marks, before private notes go: each becomes a slot for the keys it names.
  const marks: string[][] = []
  const slot = (keys: string[]) => (keys.length ? `${OPEN}I${marks.push(keys) - 1}${CLOSE}` : '')
  if (ctx.index) {
    const { mark, linked } = ctx.index
    body = body.replace(INDEX_MARK, (_m, t: string) => slot(mark(t)))
    // A wikilink to an indexed entry indexes it, whatever words it prints.
    if (linked)
      body = body.replace(WIKILINK, (m, target: string) => {
        const key = linked(target)
        return key ? `${slot([key])}${m}` : m
      })
  }
  // In Fountain, `[[...]]` is the writer's note, never printed (not a link to the Notebook).
  if (ctx.script) body = body.replace(/\[\[[\s\S]*?\]\]/g, '')
  let text = cleanSource(ctx.track ? trackSource(body, ctx.track.comments) : body)
  // Footnote definitions: `[^id]: text`, with indented lines continuing it, and further
  // paragraphs after a blank line, indented four spaces (read as one run of the note's text).
  const defs = new Map<string, string>()
  text = text.replace(
    /^\[\^([^\]\s]+)\]:[ \t]*(.*(?:\n(?: {2,}|\t).*|(?:\n[ \t]*)+\n(?: {4}|\t)(?=\S).*)*)/gm,
    (_m, id: string, t: string) => {
      defs.set(id, t.replace(/\n\s+/g, ' ').trim())
      return ''
    },
  )
  const slots: { kind: 'F' | 'C'; id?: string; cite?: Citation }[] = []
  const cites = ctx.cite ? parseCitations(text) : []
  // Replace from the end so offsets stay valid.
  for (let i = cites.length - 1; i >= 0; i--) {
    const c = cites[i]!
    slots.push({ kind: 'C', cite: c })
    text = `${text.slice(0, c.from)}${OPEN}C${slots.length - 1}${CLOSE}${text.slice(c.to)}`
  }
  text = text.replace(/\[\^([^\]\s]+)\]/g, (m, id: string) => {
    if (!defs.has(id)) return m
    slots.push({ kind: 'F', id })
    return `${OPEN}F${slots.length - 1}${CLOSE}`
  })

  const expand = (runs: Run[]): Run[] => {
    const out: Run[] = []
    for (const r of runs) {
      if (!r.text.includes(OPEN)) {
        out.push(r)
        continue
      }
      let last = 0
      for (const m of r.text.matchAll(SLOT)) {
        if (m.index > last) out.push({ ...r, text: r.text.slice(last, m.index) })
        last = m.index + m[0].length
        if (m[1] === 'I') {
          for (const key of marks[Number(m[2])] ?? []) out.push({ text: '', index: key })
          continue
        }
        const slot = slots[Number(m[2])]!
        if (slot.kind === 'C') {
          const rendered = ctx.cite!(slot.cite!)
          if (rendered.note) {
            const n = ++ctx.noteCount
            ctx.notes.push({ n, runs: inlineMarkdown(rendered.text) })
            out.push({ text: '', note: n })
          } else out.push({ ...r, text: rendered.text })
        } else {
          const n = ++ctx.noteCount
          // A note's own text may hold index marks.
          ctx.notes.push({ n, runs: expand(inlineMarkdown(defs.get(slot.id!) ?? '')) })
          out.push({ text: '', note: n })
        }
      }
      if (last < r.text.length) out.push({ ...r, text: r.text.slice(last) })
    }
    return out
  }
  // Notes are numbered in reading order: expand blocks in order.
  // A script scene is Fountain throughout; a prose scene may hold script passages (`> [!script]`).
  const parsed = ctx.script
    ? scriptBlocks(text, ctx.script)
    : proseAndScripts(text).flatMap((p) =>
        'script' in p
          ? scriptBlocks(p.script, scriptKindStyle(p.kind))
          : toBlocks(md.parse(p.prose, {}), p.prose, !!ctx.lines),
      )
  let blocks = mapRuns(parsed, expand)
  if (marks.length) blocks = foldLoneMarks(blocks)
  if (!ctx.track) return blocks
  const state = { ins: false, del: false }
  return mapRuns(blocks, (rs) => trackRuns(rs, state))
}

/**
 * A Fountain body as one script block. Notes, sections, synopses and the boneyard are the
 * writer's, never printed; everything else keeps its role and its line breaks.
 */
export function scriptBlocks(text: string, style: ScriptStyle = 'screenplay'): Block[] {
  const els: ScriptEl[] = []
  for (const e of scriptElements(readScript(text, { stage: style !== 'screenplay' }))) {
    if (e.role === 'note' || e.role === 'section' || e.role === 'synopsis') continue
    const runs: Run[] = []
    e.lines.forEach((l, i) => {
      if (i) runs.push({ text: '', br: true })
      runs.push(...scriptRuns(l))
    })
    const el: ScriptEl = { role: e.role, runs }
    if (e.dual) el.dual = e.dual
    if (e.number) el.number = e.number
    els.push(el)
  }
  return els.length ? [{ t: 'script', els, ...(style !== 'screenplay' ? { style } : {}) }] : []
}

/** Applies `f` to every list of runs in the blocks, in reading order. */
export function mapRuns(blocks: Block[], f: (r: Run[]) => Run[]): Block[] {
  return blocks.map((b): Block => {
    switch (b.t) {
      case 'p':
      case 'h':
      case 'center':
        return { ...b, runs: f(b.runs) }
      case 'quote':
        return { ...b, blocks: mapRuns(b.blocks, f), ...(b.by ? { by: f(b.by) } : {}) }
      case 'callout':
        return { ...b, ...(b.title ? { title: f(b.title) } : {}), blocks: mapRuns(b.blocks, f) }
      case 'verse':
      case 'letter':
        return { ...b, blocks: mapRuns(b.blocks, f) }
      case 'texts':
        return { ...b, messages: b.messages.map((m) => ({ ...m, runs: f(m.runs) })) }
      case 'screen':
        return { ...b, fields: b.fields.map((x) => ({ ...x, runs: f(x.runs) })) }
      case 'script':
        return { ...b, els: b.els.map((e) => ({ ...e, runs: f(e.runs) })) }
      case 'table':
        return { ...b, head: b.head.map(f), rows: b.rows.map((r) => r.map(f)) }
      case 'list':
        return { ...b, items: b.items.map((i) => mapRuns(i, f)) }
      case 'image':
        return { ...b, caption: f(b.caption) }
      default:
        return b
    }
  })
}

/** Inline Markdown (emphasis, strong, underline, links) to runs. */
export function inlineMarkdown(text: string): Run[] {
  const tokens = md.parseInline(cleanSource(text), {})
  return inlineRuns(tokens[0]?.children ?? [])
}

/** The names of HTML's own elements: any other word in angle brackets is the writer's text. */
const HTML_TAGS = new Set(
  (
    'a abbr address area article aside audio b base bdi bdo big blockquote body br button canvas ' +
    'caption center cite code col colgroup data datalist dd del details dfn dialog div dl dt em ' +
    'embed fieldset figcaption figure font footer form h1 h2 h3 h4 h5 h6 head header hgroup hr ' +
    'html i iframe img input ins kbd label legend li link main map mark menu meta meter nav ' +
    'noscript object ol optgroup option output p param picture pre progress q rp rt ruby s samp ' +
    'script section select slot small source span strike strong style sub summary sup svg table ' +
    'tbody td template textarea tfoot th thead time title tr track tt u ul var video wbr'
  ).split(' '),
)

/** Whether a tag as written is HTML (or a comment, a declaration), not words in angle brackets. */
function isHtml(tag: string): boolean {
  const name = /^<\/?([a-zA-Z][a-zA-Z0-9-]*)/.exec(tag)?.[1]
  return name ? HTML_TAGS.has(name.toLowerCase()) : true
}

const HTML_MARKS: Record<string, keyof Run> = {
  u: 'u',
  ins: 'u',
  s: 's',
  del: 's',
  em: 'em',
  i: 'em',
  b: 'strong',
  strong: 'strong',
}

/** Inline tokens to runs; with `lines`, a line break in the source is a line break in print. */
function inlineRuns(tokens: Token[], lines = false): Run[] {
  const out: Run[] = []
  const on: Partial<Record<'em' | 'strong' | 'u' | 's', number>> = {}
  let href: string | undefined
  const push = (text: string, extra: Partial<Run> = {}) => {
    if (!text && !extra.br) return
    const r: Run = { text }
    for (const k of ['em', 'strong', 'u', 's'] as const) if (on[k]) r[k] = true
    if (href) r.href = href
    Object.assign(r, extra)
    const prev = out[out.length - 1]
    if (prev && !prev.br && !r.br && !prev.note && sameMarks(prev, r)) prev.text += r.text
    else out.push(r)
  }
  const toggle = (k: 'em' | 'strong' | 'u' | 's', open: boolean) => {
    on[k] = Math.max(0, (on[k] ?? 0) + (open ? 1 : -1))
  }
  for (const [i, t] of tokens.entries()) {
    switch (t.type) {
      case 'text':
        for (const p of rubyPieces(t.content))
          push(p.text, {
            ...(p.ruby ? { ruby: p.ruby } : {}),
            ...(p.dots ? { dots: true } : {}),
          })
        break
      case 'softbreak':
        if (lines) push('', { br: true })
        // Japanese has no space where a line of it was broken.
        else if (!joinsTight(out[out.length - 1]?.text ?? '', textAfter(tokens, i))) push(' ')
        break
      case 'hardbreak':
        push('', { br: true })
        break
      case 'em_open':
      case 'em_close':
        toggle('em', t.type === 'em_open')
        break
      case 'strong_open':
      case 'strong_close':
        toggle('strong', t.type === 'strong_open')
        break
      case 'link_open':
        href = String(t.attrGet('href') ?? '') || undefined
        break
      case 'link_close':
        href = undefined
        break
      case 'code_inline':
        push(t.content, { code: true })
        break
      case 'image':
        break
      case 'html_inline': {
        const m = /^<(\/?)([a-z]+)\s*\/?>$/i.exec(t.content)
        const tag = m?.[2]!.toLowerCase()
        if (tag === 'br') push('', { br: true })
        else if (tag && HTML_MARKS[tag]) toggle(HTML_MARKS[tag] as 'em', !m![1])
        // Words in angle brackets that are no HTML ("He typed <enter>", "<<Bonjour>>") are text.
        else if (!isHtml(t.content)) push(t.content)
        break
      }
      default:
        if (t.content) push(t.content)
    }
  }
  return out
}

/** The first words after a token, whatever marks open before them. */
const textAfter = (tokens: Token[], i: number) =>
  tokens.slice(i + 1).find((t) => t.content && !t.type.startsWith('html'))?.content ?? ''

function sameMarks(a: Run, b: Run): boolean {
  return (
    // Two readings side by side stay two, even alike.
    !a.ruby &&
    !b.ruby &&
    !!a.dots === !!b.dots &&
    !!a.em === !!b.em &&
    !!a.strong === !!b.strong &&
    !!a.u === !!b.u &&
    !!a.s === !!b.s &&
    !!a.code === !!b.code &&
    a.href === b.href &&
    !a.note &&
    !b.note
  )
}

/** The text of an image's alt, as markdown-it parsed it. */
function altText(t: Token): string {
  return (t.children ?? [])
    .map((c) => (c.type === 'softbreak' || c.type === 'hardbreak' ? ' ' : c.content))
    .join('')
}

/**
 * A paragraph holding images: each image becomes a block of its own, with the text before and
 * after it as paragraphs. The attributes written after an image (`{width=50%}`) are read here.
 */
function imageBlocks(children: Token[]): Block[] {
  const out: Block[] = []
  let text: Token[] = []
  const flush = () => {
    const runs = inlineRuns(text)
    if (runs.some((r) => r.note || r.text.trim())) out.push({ t: 'p', runs: trimRuns(runs) })
    text = []
  }
  for (let i = 0; i < children.length; i++) {
    const c = children[i]!
    if (c.type !== 'image') {
      text.push(c)
      continue
    }
    flush()
    const next = children[i + 1]
    const attrs = next?.type === 'text' ? readImageAttrs(next.content) : null
    if (attrs) {
      const rest = Object.assign(Object.create(Object.getPrototypeOf(next)), next) as Token
      rest.content = next!.content.slice(attrs.length)
      children = [...children.slice(0, i + 1), rest, ...children.slice(i + 2)]
    }
    const width = attrs?.width ?? 100
    out.push({
      t: 'image',
      src: imagePath(String(c.attrGet('src') ?? '')),
      alt: altText(c),
      caption: inlineMarkdown(String(c.attrGet('title') ?? '')),
      ...(width < 100 ? { width } : {}),
      ...(attrs?.placement === 'page' ? { page: true } : {}),
      ...(attrs?.placement === 'spread' ? { spread: true } : {}),
      ...(attrs?.placement === 'chapter' ? { chapter: true } : {}),
    })
  }
  flush()
  return out
}

/** No line break or space at either end of a paragraph cut around an image. */
function trimRuns(runs: Run[]): Run[] {
  const out = [...runs]
  while (out[0]?.br) out.shift()
  while (out[out.length - 1]?.br) out.pop()
  if (out[0] && !out[0].note) out[0] = { ...out[0], text: out[0].text.trimStart() }
  const last = out.length - 1
  if (out[last] && !out[last].note) out[last] = { ...out[last], text: out[last].text.trimEnd() }
  return out.filter((r) => r.note || r.br || r.text)
}

const BREAK_LINE = /^\s*(?:#|⁂|\*\s*\*\s*\*|\*|~)\s*$/

interface OpenQuote {
  parent: Block[]
  block: Extract<Block, { t: 'quote' }>
  /** Its first line has been read: a kind there makes it a special block. */
  read: boolean
  kind?: string
  title?: Run[]
  style?: string
}

const MARKER_PREFIX = /^\s*\[![^\]]*\][+-]?\s*/

function toBlocks(tokens: Token[], src: string, lines = false): Block[] {
  const root: Block[] = []
  const stack: Block[][] = [root]
  const lists: Extract<Block, { t: 'list' }>[] = []
  const quotes: OpenQuote[] = []
  let table: { block: Extract<Block, { t: 'table' }>; row: Run[][] | null; head: boolean } | null =
    null
  let heading = 0
  for (const t of tokens) {
    const top = stack[stack.length - 1]!
    switch (t.type) {
      case 'heading_open':
        heading = Number(t.tag.slice(1))
        break
      case 'heading_close':
        heading = 0
        break
      case 'inline': {
        if (table?.row) {
          table.row.push(inlineRuns(t.children ?? []))
          break
        }
        let children = t.children ?? []
        // Source lines before the text: the first line, when it only named the kind.
        let skip = 0
        const q = quotes[quotes.length - 1]
        if (q && !q.read) {
          q.read = true
          const marker =
            !heading && top === q.block.blocks ? specialMarker(t.content.split('\n')[0]!) : null
          if (marker) {
            // The first line names the kind and holds the title; the text starts on the next.
            const cut = children.findIndex((c) => c.type === 'softbreak' || c.type === 'hardbreak')
            const head = cut < 0 ? children : children.slice(0, cut)
            children = cut < 0 ? [] : children.slice(cut + 1)
            skip = 1
            q.kind = marker.kind
            if (marker.style) q.style = marker.style
            q.title = stripMarker(inlineRuns(head))
            if (!children.length) break
          }
        }
        const kind = [...quotes].reverse().find((x) => x.kind)?.kind
        // In a quote, an attribution on the line right under the text is a paragraph of its own.
        if (kind && specialFamily(kind) === 'quote' && !heading) {
          const cut = children.findLastIndex((c) => c.type === 'softbreak')
          if (cut > 0 && ATTRIBUTION.test(children[cut + 1]?.content ?? '')) {
            top.push({ t: 'p', runs: inlineRuns(children.slice(0, cut)) })
            children = children.slice(cut + 1)
          }
        }
        if (!heading && children.some((c) => c.type === 'image')) {
          top.push(...imageBlocks(children))
          break
        }
        let runs = inlineRuns(children, lines || (!!kind && keepsLines(kind)))
        if (kind && keepsIndent(kind) && t.map)
          runs = indentRuns(runs, lineIndents(src, t.map[0] + skip, t.map[1], quotes.length))
        // A lone "#" is a manuscript scene break, not an empty heading.
        if (heading && !t.content.trim() && stack.length === 1) top.push({ t: 'break' })
        else if (heading) top.push({ t: 'h', level: heading, runs })
        else if (BREAK_LINE.test(t.content) && stack.length === 1) top.push({ t: 'break' })
        else if (runs.length) top.push({ t: 'p', runs })
        break
      }
      case 'hr':
        top.push({ t: 'break' })
        break
      case 'blockquote_open': {
        const q: Extract<Block, { t: 'quote' }> = { t: 'quote', blocks: [] }
        top.push(q)
        stack.push(q.blocks)
        quotes.push({ parent: top, block: q, read: false })
        break
      }
      case 'blockquote_close': {
        stack.pop()
        const q = quotes.pop()
        if (q?.kind)
          q.parent[q.parent.lastIndexOf(q.block)] = special(
            q.kind,
            q.title ?? [],
            q.block.blocks,
            q.style,
          )
        break
      }
      case 'table_open': {
        const block: Extract<Block, { t: 'table' }> = { t: 'table', align: [], head: [], rows: [] }
        top.push(block)
        table = { block, row: null, head: false }
        break
      }
      case 'thead_open':
        if (table) table.head = true
        break
      case 'thead_close':
        if (table) table.head = false
        break
      case 'tr_open':
        if (table) table.row = []
        break
      case 'tr_close':
        if (table?.row) {
          if (table.head && !table.block.head.length) table.block.head = table.row
          else table.block.rows.push(table.row)
          table.row = null
        }
        break
      case 'th_open':
        if (table?.head) table.block.align.push(cellAlign(String(t.attrGet('style') ?? '')))
        break
      case 'table_close':
        table = null
        break
      case 'bullet_list_open':
      case 'ordered_list_open': {
        const l: Extract<Block, { t: 'list' }> = {
          t: 'list',
          ordered: t.type === 'ordered_list_open',
          items: [],
        }
        // "3. Third step" starts at 3: the book prints the list's own numbers.
        const from = t.attrGet('start')
        const start = from === null ? 1 : Number(from)
        if (l.ordered && Number.isInteger(start) && start !== 1) l.start = start
        top.push(l)
        lists.push(l)
        break
      }
      case 'bullet_list_close':
      case 'ordered_list_close':
        lists.pop()
        break
      case 'list_item_open': {
        const item: Block[] = []
        lists[lists.length - 1]!.items.push(item)
        stack.push(item)
        break
      }
      case 'list_item_close':
        stack.pop()
        break
      case 'fence':
      case 'code_block': {
        const kind = [...quotes].reverse().find((x) => x.kind)?.kind
        // In verse, four spaces before a stanza are its indent, not code.
        if (t.type === 'code_block' && kind && keepsIndent(kind))
          top.push({ t: 'p', runs: indentedLines(t.content) })
        else top.push({ t: 'p', runs: [{ text: t.content.replace(/\n$/, ''), code: true }] })
        break
      }
      case 'html_block': {
        // HTML tags go and what they hold stays; angle brackets that are no HTML are text.
        const text = t.content.replace(/<[^>]+>/g, (tag) => (isHtml(tag) ? '' : tag)).trim()
        if (text) top.push({ t: 'p', runs: [{ text }] })
        break
      }
    }
  }
  return root
}

/** An indented code block's lines as lines of verse, each four spaces further in. */
function indentedLines(code: string): Run[] {
  return code
    .replace(/\n$/, '')
    .split('\n')
    .flatMap((line, i) => {
      const runs = inlineRuns(md.parseInline(line.trim(), {})[0]?.children ?? [])
      const pad = INDENT.repeat(4 + indentWidth(line))
      const [first, ...rest] = runs
      const head =
        first && !first.note
          ? [{ ...first, text: pad + first.text }, ...rest]
          : [{ text: pad }, ...runs]
      return [...(i ? [{ text: '', br: true }] : []), ...head]
    })
}

/** Gives each line of verse or a letter the indent it was written with, as no-break spaces. */
function indentRuns(runs: Run[], indents: number[]): Run[] {
  const out = lines(runs)
  // A line break the source does not show (`<br>`): leave the lines as they are.
  if (out.length !== indents.length) return runs
  return out.flatMap((line, i) => {
    const [first, ...rest] = line
    const text = (first?.text ?? '').replace(/^[ \t\u00a0]+/, '')
    const pad = INDENT.repeat(indents[i]!)
    const head: Run[] =
      first && !first.note ? [{ ...first, text: pad + text }] : pad ? [{ text: pad }] : []
    const body = first && !first.note ? rest : line
    return [...(i ? [{ text: '', br: true }] : []), ...head, ...body].filter(
      (r) => r.text || r.br || r.note,
    )
  })
}

function cellAlign(style: string): CellAlign {
  const m = /text-align:\s*(left|center|right)/.exec(style)
  return (m?.[1] as CellAlign) ?? null
}

function stripMarker(runs: Run[]): Run[] {
  const [first, ...rest] = runs
  if (!first) return []
  const text = first.text.replace(MARKER_PREFIX, '')
  return text || first.br || first.note ? [{ ...first, text }, ...rest] : rest
}

/** A block quote whose first line named a kind, as the block it stands for. */
function special(kind: string, title: Run[], blocks: Block[], style?: string): Block {
  switch (specialFamily(kind)) {
    case 'verse':
      return { t: 'verse', blocks }
    case 'letter':
      return { t: 'letter', blocks }
    case 'quote':
      return withAttribution(blocks, title)
    case 'texts':
      return {
        t: 'texts',
        messages: messages(blocks, plainText(title)),
        ...(textStyle(style) !== 'bubbles' ? { style: textStyle(style) } : {}),
      }
    case 'screen': {
      const k = screenKind(kind)!
      return {
        t: 'screen',
        kind: k,
        app: plainText(title).trim(),
        fields: screenFields(k, paras(blocks)),
      }
    }
    case 'script':
      // A passage inside another quote, read as Markdown already: its lines kept, as verse.
      return { t: 'verse', blocks }
    default:
      return { t: 'callout', kind, ...(title.length ? { title } : {}), blocks }
  }
}

const plainText = (runs: Run[]) => runs.map((r) => r.text).join('')

/**
 * A quote whose last paragraph starts with a dash ("— Mary Shelley") prints it as its
 * attribution. Without one, the title on the quote's first line is the attribution.
 */
export function withAttribution(
  blocks: Block[],
  title: Run[] = [],
): Extract<Block, { t: 'quote' }> {
  const last = blocks[blocks.length - 1]
  if (blocks.length > 1 && last?.t === 'p' && ATTRIBUTION.test(last.runs[0]?.text ?? '')) {
    const [first, ...rest] = last.runs
    const lead = first!.text.replace(ATTRIBUTION, '')
    const by = lead ? [{ ...first!, text: lead }, ...rest] : rest
    return { t: 'quote', blocks: blocks.slice(0, -1), ...(by.length ? { by } : {}) }
  }
  return { t: 'quote', blocks, ...(title.length ? { by: title } : {}) }
}

/** Paragraphs of a texts block as messages: a line that starts with a sender starts a message. */
/** The paragraphs inside blocks, lists and quotes included, in order. */
const paras = (bs: Block[]): Run[][] =>
  bs.flatMap((b) =>
    b.t === 'p' || b.t === 'h' || b.t === 'center'
      ? [b.runs]
      : b.t === 'list'
        ? b.items.flatMap(paras)
        : 'blocks' in b
          ? paras(b.blocks)
          : [],
  )

function messages(blocks: Block[], owner: string): Extract<Block, { t: 'texts' }>['messages'] {
  const out: { from?: string; runs: Run[] }[] = []
  for (const runs of paras(blocks)) {
    let current: { from?: string; runs: Run[] } | null = null
    let line: Run[] = []
    const flush = () => {
      if (!line.length && current) return
      const s = splitSender(line)
      if (s.from || !current) {
        current = { ...(s.from ? { from: s.from } : {}), runs: s.runs }
        out.push(current)
      } else current.runs.push({ text: '', br: true }, ...line)
      line = []
    }
    for (const r of runs) {
      if (r.br) flush()
      else line.push(r)
    }
    flush()
  }
  const sides = messageSides(
    out.map((m) => m.from),
    owner,
  )
  return out.map((m, i) => ({ ...sides[i]!, runs: m.runs }))
}

/**
 * A paragraph that holds nothing but index marks (a mark on a line of its own) prints nothing:
 * its marks move to the start of the next paragraph or heading, or the end of the one before.
 */
export function foldLoneMarks(blocks: Block[]): Block[] {
  const out: Block[] = []
  let carry: Run[] = []
  for (const b of blocks) {
    if (b.t === 'p' && b.runs.length && b.runs.every((r) => r.index)) {
      carry.push(...b.runs)
      continue
    }
    if (carry.length && (b.t === 'p' || b.t === 'h')) {
      out.push({ ...b, runs: [...carry, ...b.runs] })
      carry = []
    } else out.push(b)
  }
  if (carry.length) {
    const i = out.findLastIndex((b) => b.t === 'p' || b.t === 'h')
    if (i >= 0) {
      const b = out[i] as Extract<Block, { t: 'p' | 'h' }>
      out[i] = { ...b, runs: [...b.runs, ...carry] }
    }
  }
  return out
}
