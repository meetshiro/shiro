// Markdown <-> editor documents. The vault stores plain Markdown; the editor works on
// ProseMirror JSON. Wikilinks, CriticMarkup and %%private notes%% pass through as text; footnotes
// (`[^1]` and `[^1]: text`) become footnote nodes holding their text. Block quotes whose first
// line names a kind (`> [!note] Title`, `> [!verse]`, `> [!texts] Sam`) are callout nodes, and
// pipe tables are tables. Images (`![alt](path "caption"){width=50%}`) become image blocks. A
// paragraph that is only `%%? question%%` becomes a prompt node (docs/templates).
import {
  ATTRIBUTION,
  cjkEmphasis,
  INDENT,
  imageMarkdown,
  imagePath,
  indentWidth,
  isCjk,
  joinsTight,
  isHighlightColor,
  keepsIndent,
  keepsLines,
  lineIndents,
  momentLine,
  momentName,
  proseAndScripts,
  missingFields,
  readImageAttrs,
  SCREEN_SPECS,
  screenKind,
  screenLineKey,
  specialFamily,
  specialMarker,
  splitSender,
  type ImageAttrs,
} from '@shiro/core'
import { readJapanese, writeJapanese } from './ruby'
import MarkdownIt from 'markdown-it'
import { docToScript, scriptNodes } from './script'
type Token = ReturnType<InstanceType<typeof MarkdownIt>['parse']>[number]

export interface PMMark {
  type: string
  attrs?: Record<string, unknown>
}
export interface PMNode {
  type: string
  attrs?: Record<string, unknown>
  content?: PMNode[]
  text?: string
  marks?: PMMark[]
}

// Strikethrough (`~~`) is read, with CriticMarkup's own `{~~`, `~>` and `~~}` kept out of it, and
// `==highlight==` too, with `{==` and `==}` kept out; highlights in other colours are
// `<mark class="green">`. Underline is written as <u>.
const md = cjkEmphasis(
  new MarkdownIt('commonmark', { html: true, linkify: false, typographer: false })
    .enable('table')
    .enable('strikethrough'),
)

/** CriticMarkup's delimiters, read as plain text before strike or highlight can take them. */
md.inline.ruler.before('strikethrough', 'critic_delims', (state, silent) => {
  const src = state.src.slice(state.pos, state.pos + 3)
  const m = /^(\{~~|~~\}|~>|\{==|==\}|\{\+\+|\+\+\}|\{--|--\}|\{>>|<<\})/.exec(src)
  if (!m) return false
  // Its own token, so markdown-it does not join it to the text around it.
  if (!silent) state.push('critic', '', 0).content = m[1]!
  state.pos += m[1]!.length
  return true
})

/**
 * `[[Name]]`: a link to a note, a scene or an entry, read as the text it is. Its target is read
 * from the file by Shiro's link index and by other programs, so nothing in it is Markdown: an
 * underscore or an asterisk there is neither emphasis nor escaped. A backslash that earlier
 * versions wrote before one is taken out.
 */
md.inline.ruler.before('escape', 'wikilink', (state, silent) => {
  const src = state.src
  if (src.charCodeAt(state.pos) !== 0x5b || src.charCodeAt(state.pos + 1) !== 0x5b) return false
  const m = /^\[\[([^[\]\n]+)\]\](?!\()/.exec(src.slice(state.pos, state.posMax))
  if (!m) return false
  if (!silent) state.push('text', '', 0).content = `[[${m[1]!.replace(/\\([\\*_`])/g, '$1')}]]`
  state.pos += m[0].length
  return true
})

/** `==text==`: a highlight, its inside read as Markdown. */
md.inline.ruler.before('emphasis', 'highlight', (state, silent) => {
  const start = state.pos
  const src = state.src
  if (src.charCodeAt(start) !== 0x3d || src.charCodeAt(start + 1) !== 0x3d) return false
  if (src[start - 1] === '{' || src[start - 1] === '=' || src[start + 2] === '=') return false
  if (/\s/.test(src[start + 2] ?? ' ')) return false
  let end = -1
  for (let i = start + 2; i < state.posMax - 1; i++)
    if (src[i] === '=' && src[i + 1] === '=' && src[i + 2] !== '}' && !/\s/.test(src[i - 1]!)) {
      end = i
      break
    }
  if (end < 0) return false
  if (!silent) {
    state.push('mark_open', 'mark', 1)
    const max = state.posMax
    state.pos = start + 2
    state.posMax = end
    state.md.inline.tokenize(state)
    state.posMax = max
    state.push('mark_close', 'mark', -1)
  }
  state.pos = end + 2
  return true
})

const INLINE_HTML: Record<string, string> = {
  u: 'underline',
  s: 'strike',
  del: 'strike',
  ins: 'underline',
}

/**
 * Inline tokens to editor nodes. `lines`: a line break in the source is a line break. `images`:
 * images come out as image nodes, else as their text.
 */
function inline(tokens: Token[], opts: { lines?: boolean; images?: boolean } = {}): PMNode[] {
  const lines = opts.lines || asLines
  const out: PMNode[] = []
  /** Characters of the next text token that were read as an image's attributes. */
  let skip = 0
  const marks: PMMark[] = []
  const push = (text: string) => {
    if (!text) return
    const node: PMNode = { type: 'text', text }
    if (marks.length) node.marks = marks.map((m) => ({ ...m }))
    const prev = out[out.length - 1]
    if (
      prev?.type === 'text' &&
      JSON.stringify(prev.marks ?? []) === JSON.stringify(node.marks ?? [])
    )
      prev.text += text
    else out.push(node)
  }
  const open = (m: PMMark) => marks.push(m)
  const close = (type: string) => {
    const i = marks.map((m) => m.type).lastIndexOf(type)
    if (i >= 0) marks.splice(i, 1)
  }
  /** CriticMarkup: where each open suggestion closes, by token index, and what to close. */
  const closes = new Map<number, string>()
  let comment: { until: number; text: string; links: string[] } | null = null
  /** A substitution in progress: its `~>` turns the removal into the addition. */
  let sub = -1
  for (const [i, t] of tokens.entries()) {
    if (comment) {
      if (i < comment.until) {
        comment.text += writtenToken(t, comment.links)
        continue
      }
      out.push({ type: 'criticComment', attrs: { text: comment.text.trim() } })
      comment = null
      continue
    }
    if (t.type === 'critic' && closes.has(i)) {
      close(closes.get(i)!)
      closes.delete(i)
      if (sub === i) sub = -1
      continue
    }
    if (t.type === 'critic' && t.content === '~>' && sub > i) {
      close('criticDel')
      open({ type: 'criticAdd', attrs: { sub: true } })
      continue
    }
    // A suggestion does not open inside another: the second opener is text, or each save
    // would close one more time than it opens.
    const opening = t.type === 'critic' && !closes.size ? CRITIC[t.content] : undefined
    if (opening) {
      const end = tokens.findIndex(
        (x, j) => j > i && x.type === 'critic' && x.content === opening.close,
      )
      const mid =
        opening.mark === 'sub'
          ? tokens.findIndex((x, j) => j > i && j < end && x.content === '~>')
          : 0
      if (end > i && mid >= 0) {
        if (opening.mark === 'comment') comment = { until: end, text: '', links: [] }
        else if (opening.mark === 'sub') {
          open({ type: 'criticDel', attrs: { sub: true } })
          closes.set(end, 'criticAdd')
          sub = end
        } else {
          open({ type: opening.mark })
          closes.set(end, opening.mark)
        }
        continue
      }
    }
    switch (t.type) {
      case 'text':
        for (const p of readJapanese(t.content.slice(skip), out[out.length - 1])) {
          marks.push(...p.marks)
          push(p.text)
          marks.length -= p.marks.length
        }
        skip = 0
        break
      case 'softbreak':
        if (lines) out.push({ type: 'hardBreak' })
        // Japanese has no space where a line of it was broken.
        else if (
          !joinsTight(
            out[out.length - 1]?.text ?? '',
            tokens.slice(i + 1).find((x) => x.content)?.content ?? '',
          )
        )
          push(' ')
        break
      case 'hardbreak':
        out.push({ type: 'hardBreak' })
        break
      case 'em_open':
        open({ type: 'italic' })
        break
      case 'em_close':
        close('italic')
        break
      case 'strong_open':
        open({ type: 'bold' })
        break
      case 'strong_close':
        close('bold')
        break
      case 'link_open':
        open({ type: 'link', attrs: { href: t.attrGet('href'), title: t.attrGet('title') } })
        break
      case 'link_close':
        close('link')
        break
      case 's_open':
        open({ type: 'strike', attrs: { markup: '~~' } })
        break
      case 's_close':
        close('strike')
        break
      case 'mark_open':
        open({ type: 'highlight' })
        break
      case 'mark_close':
        close('highlight')
        break
      case 'code_inline':
        marks.push({ type: 'code' })
        push(t.content)
        close('code')
        break
      case 'html_inline': {
        // A passage in another language: `<span lang="fr">`, closed by the next `</span>`.
        const lang = /^<span\s+lang="([a-zA-Z-]{2,10})"\s*>$/i.exec(t.content)
        if (lang) {
          open({ type: 'lang', attrs: { lang: lang[1]!.toLowerCase() } })
          break
        }
        if (/^<\/span>$/i.test(t.content) && marks.some((x) => x.type === 'lang')) {
          close('lang')
          break
        }
        // A highlight in a colour other than yellow: `<mark class="green">`, closed by `</mark>`.
        const hl = /^<mark\s+class="([a-z]+)"\s*>$/i.exec(t.content)
        if (hl && isHighlightColor(hl[1]!.toLowerCase())) {
          open({ type: 'highlight', attrs: { color: hl[1]!.toLowerCase() } })
          break
        }
        if (/^<\/mark>$/i.test(t.content) && marks.some((x) => x.type === 'highlight')) {
          close('highlight')
          break
        }
        const m = /^<(\/?)([a-z]+)\s*\/?>$/i.exec(t.content)
        const mark = m ? INLINE_HTML[m[2]!.toLowerCase()] : undefined
        if (m && m[2]!.toLowerCase() === 'br') out.push({ type: 'hardBreak' })
        else if (mark && m![1]) close(mark)
        else if (mark === 'strike') open({ type: mark, attrs: { markup: '<s>' } })
        else if (mark) open({ type: mark })
        else {
          // Any other tag or comment: kept as written, never escaped.
          const node: PMNode = { type: 'htmlInline', attrs: { html: t.content } }
          if (marks.length) node.marks = marks.map((x) => ({ ...x }))
          out.push(node)
        }
        break
      }
      case 'image': {
        // The attributes written after it, `{width=50%}`, belong to the image.
        const next = tokens[i + 1]
        const read = next?.type === 'text' ? readImageAttrs(next.content) : null
        if (read) skip = read.length
        const attrs: ImageAttrs = {
          src: imagePath(String(t.attrGet('src') ?? '')),
          alt: (t.children ?? [])
            .map((c) => (c.type === 'softbreak' || c.type === 'hardbreak' ? ' ' : c.content))
            .join(''),
          caption: String(t.attrGet('title') ?? ''),
          width: read?.width ?? 100,
          placement: read?.placement ?? 'inline',
        }
        if (opts.images) out.push({ type: 'image', attrs: { ...attrs } })
        else push(imageMarkdown(attrs))
        break
      }
      default:
        if (t.content) push(t.content)
    }
  }
  return out
}

/** CriticMarkup's openings, what closes each, and what it becomes. */
const CRITIC: Record<string, { close: string; mark: string }> = {
  '{++': { close: '++}', mark: 'criticAdd' },
  '{--': { close: '--}', mark: 'criticDel' },
  '{==': { close: '==}', mark: 'criticHighlight' },
  '{~~': { close: '~~}', mark: 'sub' },
  '{>>': { close: '<<}', mark: 'comment' },
}

/** Where an image may stand as a block of its own: in the scene's text, a quote or a list item. */
const IMAGE_PARENTS = new Set(['doc', 'blockquote', 'sceneSection', 'listItem'])

/**
 * A paragraph holding images, cut around them: the text before and after each image stays a
 * paragraph, the image becomes a block of its own.
 */
function cutAroundImages(content: PMNode[]): PMNode[] {
  const out: PMNode[] = []
  let text: PMNode[] = []
  const flush = () => {
    while (text[0]?.type === 'hardBreak') text.shift()
    while (text[text.length - 1]?.type === 'hardBreak') text.pop()
    const first = text[0]
    if (first?.type === 'text') text[0] = { ...first, text: first.text!.trimStart() }
    const last = text[text.length - 1]
    if (last?.type === 'text') text[text.length - 1] = { ...last, text: last.text!.trimEnd() }
    text = text.filter((n) => n.type !== 'text' || n.text)
    if (text.length) out.push({ type: 'paragraph', content: text })
    text = []
  }
  for (const n of content) {
    if (n.type !== 'image') text.push(n)
    else {
      flush()
      out.push(n)
    }
  }
  flush()
  return out
}

// Footnote definitions as compile reads them: `[^id]: text`, indented lines continuing it, and
// further paragraphs after a blank line, indented by four spaces (or a tab).
const FOOTNOTE_DEF =
  /^\[\^([^\]\s]+)\]:[ \t]*(.*(?:\n(?: {2,}|\t).*|(?:\n[ \t]*)+\n(?: {4}|\t)(?=\S).*)*)\n?/gm

/** A definition's text: its paragraphs, each on one line, apart by a blank line. */
const noteText = (raw: string) =>
  raw
    .split(/\n[ \t]*\n/)
    .map((p) => p.replace(/\s*\n\s*/g, ' ').trim())
    .filter(Boolean)
    .join('\n\n')

/** A note's text as a definition: paragraphs after the first indented by four spaces. */
const noteDef = (text: string) =>
  text
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s*\n\s*/g, ' ').trim())
    .filter(Boolean)
    .map((p, i) => (i ? `    ${p}` : p))
    .join('\n\n')
const FOOTNOTE_REF = /\[\^([^\]\s]+)\]/g

/**
 * An inline token inside a reviewer's comment, as it was written: the comment is kept as its
 * Markdown, so a link keeps its address and emphasis its marks. A line break is a space.
 */
function writtenToken(t: Token, links: string[]): string {
  switch (t.type) {
    case 'softbreak':
    case 'hardbreak':
      return ' '
    case 'code_inline':
      return `${t.markup}${t.content}${t.markup}`
    case 'link_open': {
      const title = t.attrGet('title')
      const quoted = title ? ` "${String(title).replace(/"/g, '\\"')}"` : ''
      links.push(`${String(t.attrGet('href') ?? '')}${quoted}`)
      return '['
    }
    case 'link_close':
      return `](${links.pop() ?? ''})`
    default:
      return t.content || t.markup || ''
  }
}

/**
 * Takes the footnote definitions out of a scene's Markdown. A definition no reference uses stays
 * in the text, so nothing the writer typed is lost.
 */
export function splitFootnotes(markdown: string): {
  body: string
  notes: Map<string, string>
  /** Each used definition as written, for the ones the document cannot hold (`markdownToDoc`). */
  written: Map<string, string>
} {
  const all = new Map<string, string>()
  const written = new Map<string, string>()
  for (const m of markdown.matchAll(FOOTNOTE_DEF)) {
    all.set(m[1]!, noteText(m[2]!))
    written.set(m[1]!, m[0].trimEnd())
  }
  if (!all.size) return { body: markdown, notes: all, written }
  const used = new Set(
    [...markdown.replace(FOOTNOTE_DEF, '').matchAll(FOOTNOTE_REF)].map((m) => m[1]!),
  )
  const notes = new Map([...all].filter(([id]) => used.has(id)))
  // The others stay as text; escaped, or Markdown would read them as link definitions and drop them.
  const body = markdown.replace(FOOTNOTE_DEF, (m, id: string) => (notes.has(id) ? '' : `\\${m}`))
  return { body, notes, written }
}

/** The ids of the notes a document holds: its footnote nodes, and its images' captions. */
function heldNotes(node: PMNode, into = new Set<string>()): Set<string> {
  if (node.type === 'footnote') into.add(String(node.attrs?.id))
  if (node.type === 'image')
    for (const id of Object.keys((node.attrs?.notes as Record<string, string>) ?? {})) into.add(id)
  for (const c of node.content ?? []) heldNotes(c, into)
  return into
}

/** The notes an image's caption calls, by id, in order. */
function captionRefs(image: PMNode): string[] {
  return [...String(image.attrs?.caption ?? '').matchAll(FOOTNOTE_REF)].map((m) => m[1]!)
}

/** The text of a note an image's caption calls, if the image holds it. */
function heldNote(image: PMNode, id: string): string | undefined {
  const held = image.attrs?.notes as Record<string, string> | undefined
  return held && Object.hasOwn(held, id) ? held[id] : undefined
}

/** Turns `[^id]` in the text into footnote nodes, for the notes that have a definition. */
function linkNotes(node: PMNode, notes: Map<string, string>) {
  if (!node.content) return
  const out: PMNode[] = []
  for (const child of node.content) {
    if (child.type === 'image') {
      // A caption keeps its calls as written; the image holds the text of the notes they call.
      const held: Record<string, string> = {}
      for (const m of captionRefs(child)) if (notes.has(m)) held[m] = notes.get(m)!
      if (Object.keys(held).length) child.attrs = { ...child.attrs, notes: held }
      out.push(child)
      continue
    }
    if (child.type !== 'text' || !child.text?.includes('[^')) {
      linkNotes(child, notes)
      out.push(child)
      continue
    }
    let last = 0
    const text = child.text
    const piece = (s: string) => {
      if (s) out.push({ ...child, text: s })
    }
    for (const m of text.matchAll(FOOTNOTE_REF)) {
      if (!notes.has(m[1]!)) continue
      piece(text.slice(last, m.index))
      out.push({ type: 'footnote', attrs: { id: m[1]!, text: notes.get(m[1]!) ?? '' } })
      last = m.index + m[0].length
    }
    piece(text.slice(last))
  }
  node.content = out
}

/**
 * Whether every line break is a line break, read and written (`{ lines: true }`), as in a form's
 * field: a description typed in a text box kept its lines with one newline each, and the text
 * shown from it (`previewHtml`) breaks there. Set only for the length of one call.
 */
let asLines = false
function withLines<T>(on: boolean | undefined, f: () => T): T {
  if (!on) return f()
  const was = asLines
  asLines = true
  try {
    return f()
  } finally {
    asLines = was
  }
}

const PROMPT = /^%%\?[ \t]*([\s\S]*?)[ \t]*%%$/
const CELL_ALIGN = /text-align:\s*(left|center|right)/

/**
 * Parses vault Markdown into an editor document. With `lines`, a line break inside a paragraph is
 * a line break rather than a space.
 */
export function markdownToDoc(markdown: string, opts: { lines?: boolean } = {}): PMNode {
  return withLines(opts.lines, () => parseMarkdown(markdown))
}
function parseMarkdown(markdown: string): PMNode {
  const { body, notes, written } = splitFootnotes(markdown)
  const doc = parseBody(body, notes, true)
  // A note called only from where the document keeps text as written (a special block's title,
  // a quote's attribution, an HTML block, a reviewer's comment) has no footnote node to hold
  // its text, and the definition was taken out of the body: without this it would be gone at the
  // next save. It stays as it is written, at the end, in a block the editor keeps byte for byte.
  if (notes.size) {
    const held = heldNotes(doc)
    for (const [id] of notes)
      if (!held.has(id))
        (doc.content ??= []).push({ type: 'htmlBlock', attrs: { html: written.get(id)! } })
  }
  return doc
}

/**
 * Markdown without its footnote definitions, with the notes they hold. `empty`: a text with no
 * blocks becomes one empty paragraph, as an editor needs; off for a part of a text.
 */
export function parseBody(body: string, notes: Map<string, string>, empty: boolean): PMNode {
  const pieces = proseAndScripts(body)
  if (pieces.length === 1 && 'prose' in pieces[0]!) return parseProse(body, notes, empty)
  // Script passages (`> [!script]`) are Fountain: one paragraph a line, as in a script scene.
  const root: PMNode = { type: 'doc', content: [] }
  for (const p of pieces)
    root.content!.push(
      ...('script' in p
        ? [{ type: 'callout', attrs: { kind: p.kind, title: '' }, content: scriptNodes(p.script) }]
        : (parseProse(p.prose, notes, false).content ?? [])),
    )
  if (empty && !root.content!.length) root.content = [{ type: 'paragraph' }]
  return root
}

/**
 * A line that reads as a link reference definition (`[label]: address`) and that no reference
 * link uses. Markdown takes definitions out of the text, so one the writer typed as prose
 * ("[Maya]: No."), a list of sources or the comment idiom `[//]: # (…)` would be gone at the next
 * save. Such a line is escaped before parsing and stays what it is: a paragraph.
 */
function keepUnusedDefinitions(body: string): string {
  if (!/^ {0,3}\[[^\]\n^][^\]\n]*\]:/m.test(body)) return body
  const used = (label: string) => {
    const want = label.trim().replace(/\s+/g, ' ').toLowerCase()
    for (const m of body.matchAll(/\]\[([^\]\n]*)\]|\[([^\]\n]+)\]\[\]/g))
      if ((m[1] || m[2] || '').trim().replace(/\s+/g, ' ').toLowerCase() === want) return true
    return false
  }
  let fence: string | null = null
  return body
    .split('\n')
    .map((line) => {
      const f = /^ {0,3}(`{3,}|~{3,})/.exec(line)
      if (f) {
        if (!fence) fence = f[1]![0]!
        else if (f[1]![0] === fence) fence = null
        return line
      }
      if (fence) return line
      const d = /^( {0,3})\[([^\]\n^][^\]\n]*)\]:/.exec(line)
      return d && !used(d[2]!) ? `${d[1]}\\${line.slice(d[1]!.length)}` : line
    })
    .join('\n')
}

function parseProse(source: string, notes: Map<string, string>, empty: boolean): PMNode {
  const body = keepUnusedDefinitions(source)
  const tokens = md.parse(body, {})
  const root: PMNode = { type: 'doc', content: [] }
  const stack: PMNode[] = [root]
  // Open block quotes, and whether their first line has been read for a kind.
  const quotes: { node: PMNode; read: boolean }[] = []
  const top = () => stack[stack.length - 1]!
  const add = (n: PMNode) => (top().content ??= []).push(n)
  const enter = (n: PMNode) => {
    add(n)
    stack.push(n)
  }
  const kindHere = () => {
    for (let i = quotes.length - 1; i >= 0; i--)
      if (quotes[i]!.node.type === 'callout') return String(quotes[i]!.node.attrs?.kind)
    return null
  }
  for (const t of tokens) {
    switch (t.type) {
      case 'paragraph_open':
        enter({ type: 'paragraph' })
        break
      case 'heading_open':
        enter({ type: 'heading', attrs: { level: Number(t.tag.slice(1)) } })
        break
      case 'blockquote_open': {
        const node: PMNode = { type: 'blockquote' }
        enter(node)
        quotes.push({ node, read: false })
        break
      }
      case 'bullet_list_open':
        enter({ type: 'bulletList' })
        break
      case 'ordered_list_open':
        enter({ type: 'orderedList', attrs: { start: Number(t.attrGet('start') ?? 1) } })
        break
      case 'list_item_open':
        enter({ type: 'listItem' })
        break
      case 'table_open':
        enter({ type: 'table' })
        break
      case 'tr_open':
        enter({ type: 'tableRow' })
        break
      case 'th_open':
      case 'td_open': {
        const align = CELL_ALIGN.exec(String(t.attrGet('style') ?? ''))?.[1] ?? null
        enter({ type: t.type === 'th_open' ? 'tableHeader' : 'tableCell', attrs: { align } })
        break
      }
      case 'th_close':
      case 'td_close': {
        const cell = stack.pop()!
        if (!cell.content?.length) cell.content = [{ type: 'paragraph' }]
        break
      }
      case 'blockquote_close': {
        const q = quotes.pop()
        stack.pop()
        if (q?.node.type === 'callout') finishCallout(q.node)
        break
      }
      case 'paragraph_close':
      case 'heading_close':
      case 'bullet_list_close':
      case 'ordered_list_close':
      case 'list_item_close':
      case 'table_close':
      case 'tr_close':
        stack.pop()
        break
      case 'inline': {
        // A template's prompt: a top-level paragraph that is only `%%? question%%`.
        const prompt =
          top().type === 'paragraph' && stack.length === 2 ? PROMPT.exec(t.content.trim()) : null
        if (prompt) {
          const p = top()
          p.type = 'prompt'
          p.attrs = { text: prompt[1]!.trim() }
          break
        }
        // A moment (moments.ts): a top-level paragraph that is only `%%moment: Name%%`.
        const moment =
          top().type === 'paragraph' && stack.length === 2 ? momentName(t.content.trim()) : null
        if (moment !== null) {
          const p = top()
          p.type = 'moment'
          if (moment) p.content = [{ type: 'text', text: moment }]
          break
        }
        let children = t.children ?? []
        // Source lines before the text: the first line, when it only named the kind.
        let skip = 0
        const q = quotes[quotes.length - 1]
        const parent = stack[stack.length - 2]
        if (q && !q.read) {
          q.read = true
          const marker =
            top().type === 'paragraph' && parent === q.node && q.node.content?.length === 1
              ? specialMarker(t.content.split('\n')[0]!)
              : null
          if (marker) {
            q.node.type = 'callout'
            q.node.attrs = {
              kind: marker.kind,
              title: marker.title,
              ...(marker.style ? { style: marker.style } : {}),
            }
            const cut = children.findIndex((c) => c.type === 'softbreak' || c.type === 'hardbreak')
            children = cut < 0 ? [] : children.slice(cut + 1)
            skip = 1
            // The first line held only the kind and title: no paragraph for it.
            if (!children.length) {
              q.node.content = []
              break
            }
          }
        }
        const kind = kindHere()
        // In a quote, an attribution on the line right under the text is a paragraph of its own.
        if (kind && specialFamily(kind) === 'quote' && top().type === 'paragraph') {
          const cut = children.findLastIndex((c) => c.type === 'softbreak')
          if (cut > 0 && ATTRIBUTION.test(children[cut + 1]?.content ?? '')) {
            top().content = inline(children.slice(0, cut))
            stack.pop()
            enter({ type: 'paragraph' })
            children = children.slice(cut + 1)
          }
        }
        // A task in a bulleted list: `[ ]` or `[x]` before the item's text.
        const item = top().type === 'listItem' ? top() : parent?.type === 'listItem' ? parent : null
        if (item && !item.content?.length && children[0]?.type === 'text') {
          const list = stack[stack.indexOf(item) - 1]
          const task = /^\[([ xX])\](?: |$)/.exec(children[0].content)
          if (task && list?.type === 'bulletList') {
            item.attrs = { ...item.attrs, checked: task[1] !== ' ' }
            const rest = children[0].content.slice(task[0].length)
            children = [
              Object.assign(Object.create(Object.getPrototypeOf(children[0])), children[0], {
                content: rest,
              }),
              ...children.slice(1),
            ]
          }
        }
        // Tight list items have no paragraph tokens: their text comes straight in.
        const tight = top().type === 'listItem'
        const lift =
          tight || (top().type === 'paragraph' && !!parent && IMAGE_PARENTS.has(parent.type))
        let content = inline(children, { lines: !!kind && keepsLines(kind), images: lift })
        if (kind && keepsIndent(kind) && t.map)
          content = indentLines(
            content,
            lineIndents(body, t.map[0] + skip, t.map[1], quotes.length),
          )
        if (tight && content.some((n) => n.type === 'image')) {
          cutAroundImages(content).forEach((n) => add(n))
          break
        }
        if (lift && content.some((n) => n.type === 'image')) {
          // The paragraph stays on the stack, out of the document, until its closing token.
          const siblings = parent!.content!
          siblings.splice(siblings.lastIndexOf(top()), 1, ...cutAroundImages(content))
          break
        }
        // Tight list items and table cells have no paragraph tokens; wrap their text.
        const wrap = ['listItem', 'tableCell', 'tableHeader'].includes(top().type)
        if (wrap) add({ type: 'paragraph', ...(content.length ? { content } : {}) })
        else if (content.length) top().content = [...(top().content ?? []), ...content]
        break
      }
      case 'hr':
        add({ type: 'horizontalRule' })
        break
      case 'code_block':
      case 'fence': {
        const kind = kindHere()
        // In verse, four spaces before a stanza are its indent, not code.
        if (t.type === 'code_block' && kind && keepsIndent(kind)) {
          add({ type: 'paragraph', content: indentedCode(t.content) })
          break
        }
        const code = t.content.replace(/\n$/, '')
        add({
          type: 'codeBlock',
          attrs:
            t.type === 'fence'
              ? { language: t.info.trim() || null, fence: t.markup }
              : { language: null, fence: null },
          ...(code ? { content: [{ type: 'text', text: code }] } : {}),
        })
        break
      }
      case 'html_block':
        add({ type: 'htmlBlock', attrs: { html: t.content.replace(/\n+$/, '') } })
        break
    }
  }
  if (empty && !root.content!.length) root.content = [{ type: 'paragraph' }]
  if (notes.size) linkNotes(root, notes)
  return root
}

// ---------------------------------------------------------------- blocks and their Markdown

/**
 * One top-level block of a scene's Markdown (live editing, live.ts): where its text is, and the
 * editor blocks it reads as (most often one; a paragraph cut around images, several).
 */
export interface SourceBlock {
  from: number
  to: number
  nodes: PMNode[]
}

export interface BlockMap {
  blocks: SourceBlock[]
  /** The footnote definitions at the end of the text, if any: where they are. */
  notes: { from: number; to: number } | null
  /** The notes the definitions hold, by id. */
  defs: Map<string, string>
}

/**
 * The top-level blocks of a scene's Markdown, each with the editor blocks it reads as, such that
 * reading each block alone gives the same document as reading the whole text. Null when that
 * does not hold (a link defined once and used elsewhere, footnote definitions between blocks):
 * the text is then written whole, still as the smallest edit.
 */
export function blockMap(markdown: string, known?: Map<string, string>): BlockMap | null {
  const all = [...markdown.matchAll(FOOTNOTE_DEF)]
  // A part of a text, read with the whole text's notes: it may hold no definition itself.
  if (known && all.length) return null
  const defs = known ?? splitFootnotes(markdown).notes
  let end = markdown.length
  let notes: BlockMap['notes'] = null
  if (all.length) {
    // Only notes the text uses, all at the end, as Shiro writes them.
    if (all.some((m) => !defs.has(m[1]!))) return null
    const from = all[0]!.index
    const rest = markdown.slice(from).replace(FOOTNOTE_DEF, '')
    if (rest.trim()) return null
    const last = all[all.length - 1]!
    let to = last.index + last[0].length
    while (to > from && /\s/.test(markdown[to - 1]!)) to--
    notes = { from, to }
    end = from
  }
  const main = markdown.slice(0, end)
  const lineStarts = [0]
  for (let i = 0; i < main.length; i++) if (main[i] === '\n') lineStarts.push(i + 1)
  const blocks: SourceBlock[] = []
  for (const t of md.parse(main, {})) {
    if (t.level !== 0 || t.nesting === -1 || !t.map) continue
    const from = lineStarts[t.map[0]]!
    let to = t.map[1] < lineStarts.length ? lineStarts[t.map[1]]! : main.length
    while (to > from && (main[to - 1] === '\n' || main[to - 1] === '\r')) to--
    const nodes = parseBody(main.slice(from, to), defs, false).content ?? []
    blocks.push({ from, to, nodes })
  }
  // Whatever lies between the blocks must be blank, and the blocks alone must read as the whole.
  let at = 0
  for (const b of blocks) {
    if (main.slice(at, b.from).trim()) return null
    at = b.to
  }
  if (main.slice(at).trim()) return null
  const whole = parseBody(main, defs, false).content ?? []
  const parts = blocks.flatMap((b) => b.nodes)
  if (JSON.stringify(whole) !== JSON.stringify(parts)) return null
  // A note called only from where the blocks keep text as written (a special block's title, an
  // attribution) is held by no block: its definition stays as written, which only the whole
  // text can do (`markdownToDoc`). Block by block, a call would be numbered onto its id.
  if (!known && defs.size) {
    const held = heldNotes({ type: 'doc', content: whole })
    for (const id of defs.keys()) if (!held.has(id)) return null
  }
  return { blocks, notes, defs }
}

/** Each line of verse or a letter with the indent it was written with, as no-break spaces. */
function indentLines(content: PMNode[], indents: number[]): PMNode[] {
  const lines: PMNode[][] = [[]]
  for (const n of content) {
    if (n.type === 'hardBreak') lines.push([])
    else lines[lines.length - 1]!.push(n)
  }
  // A line break the source does not show (`<br>`): leave the lines as they are.
  if (lines.length !== indents.length) return content
  return lines.flatMap((line, i) => {
    const pad = INDENT.repeat(indents[i]!)
    const [first, ...rest] = line
    const head =
      first?.type === 'text'
        ? [{ ...first, text: pad + (first.text ?? '').replace(/^[ \t\u00a0]+/, '') }, ...rest]
        : [...(pad ? [{ type: 'text', text: pad }] : []), ...line]
    return [
      ...(i ? [{ type: 'hardBreak' }] : []),
      ...head.filter((n) => n.type !== 'text' || n.text),
    ]
  })
}

/** An indented code block in verse: its lines, each four spaces further in. */
function indentedCode(code: string): PMNode[] {
  return code
    .replace(/\n$/, '')
    .split('\n')
    .flatMap((line, i) => {
      const nodes = inline(md.parseInline(line.trim(), {})[0]?.children ?? [])
      const pad = { type: 'text', text: INDENT.repeat(4 + indentWidth(line)) }
      return [...(i ? [{ type: 'hardBreak' }] : []), pad, ...nodes]
    })
}

const isBold = (n: PMNode) => !!n.marks?.some((m) => m.type === 'bold')

/** The sender a message starts with (`**Maya:**`), if it starts with one. */
export function messageSender(nodes: PMNode[] = []): string | undefined {
  return splitSender(
    nodes.map((n) => ({ text: n.type === 'text' ? (n.text ?? '') : '', strong: isBold(n) })),
  ).from
}

/**
 * A callout as read: a quote's last paragraph starting with a dash becomes its attribution
 * (kept in `title`), and in text messages, a line starting with a sender starts a message.
 */
function finishCallout(node: PMNode) {
  const family = specialFamily(String(node.attrs?.kind ?? ''))
  if (family === 'screen') return finishScreen(node)
  const content = node.content ?? []
  if (family === 'quote') {
    const last = content[content.length - 1]
    const first = last?.content?.[0]
    if (
      content.length > 1 &&
      last?.type === 'paragraph' &&
      first?.type === 'text' &&
      ATTRIBUTION.test(first.text ?? '') &&
      !last.content!.some((n) => n.type === 'footnote')
    ) {
      const by = serializeInline(last.content).replace(ATTRIBUTION, '').trim()
      node.attrs = { ...node.attrs, title: by }
      content.pop()
    }
  }
  if (family === 'texts')
    node.content = content.flatMap((p) => {
      if (p.type !== 'paragraph' || !p.content) return [p]
      const out: PMNode[] = [{ ...p, content: [] }]
      p.content.forEach((n, i, all) => {
        if (n.type === 'hardBreak' && messageSender(all.slice(i + 1)))
          out.push({ ...p, content: [] })
        else out[out.length - 1]!.content!.push(n)
      })
      return out.map((x) => (x.content!.length ? x : { type: 'paragraph' }))
    })
  if (!node.content?.length) node.content = [{ type: 'paragraph' }]
}

/**
 * A story screen as read (core's screens.ts): each line of its paragraphs is a field, `key: value`,
 * or the body when it has no key; `picture:` is the photo's file. Fields it lacks are added empty.
 */
function finishScreen(node: PMNode) {
  const kind = screenKind(String(node.attrs?.kind ?? ''))!
  const photo = SCREEN_SPECS[kind].photo
  const fields: PMNode[] = []
  const field = (key: string, content: PMNode[], src = ''): PMNode => ({
    type: 'screenField',
    attrs: { key, src },
    ...(content.length ? { content } : {}),
  })
  const add = (lines: PMNode[][]) => {
    for (const l of lines) {
      const first = l[0]
      const k =
        first?.type === 'text' && !isBold(first) && !first.marks?.some((m) => m.type === 'code')
          ? screenLineKey(kind, first.text ?? '')
          : null
      if (!k) {
        if (l.length) fields.push(field('text', l))
        continue
      }
      const rest = (k.rest ? [{ ...first!, text: k.rest }, ...l.slice(1)] : l.slice(1)).filter(
        (n) => n.type !== 'text' || n.text,
      )
      if (k.key === 'picture') {
        const src = rest
          .map((n) => n.text ?? '')
          .join('')
          .trim()
        const at = photo ? fields.findLast((f) => f.attrs?.key === photo) : undefined
        if (at) at.attrs = { ...at.attrs, src }
        else if (photo) fields.push(field(photo, [], src))
        continue
      }
      fields.push(field(k.key, rest))
    }
  }
  for (const p of node.content ?? []) {
    if (p.type !== 'paragraph') {
      // A list or another block in a screen: its words as the body.
      const text = serializeBlocks([p]).trim()
      if (text) fields.push(field('text', [{ type: 'text', text }]))
      continue
    }
    const lines: PMNode[][] = [[]]
    for (const n of p.content ?? []) {
      if (n.type === 'hardBreak') lines.push([])
      else lines[lines.length - 1]!.push(n)
    }
    add(lines)
  }
  for (const m of missingFields(
    kind,
    fields.map((f) => String(f.attrs?.key)),
  ))
    fields.splice(m.at, 0, field(m.key, []))
  node.type = 'screen'
  node.attrs = { kind, app: String(node.attrs?.title ?? '') }
  node.content = fields
}

// ------------------------------------------------------------------ serializing

const MARK_ORDER = [
  'criticDel',
  'criticAdd',
  'criticHighlight',
  'lang',
  // Outside links and emphasis: a highlighted run with bold words in it is written as one.
  'highlight',
  'link',
  'bold',
  'italic',
  'strike',
  'underline',
  'code',
  // Written into the text itself (`writeJapanese`), before the marks are.
  'dots',
  'ruby',
]
const DELIM: Record<string, [string, string]> = {
  bold: ['**', '**'],
  italic: ['*', '*'],
  strike: ['~~', '~~'],
  highlight: ['==', '=='],
  criticAdd: ['{++', '++}'],
  criticDel: ['{--', '--}'],
  criticHighlight: ['{==', '==}'],
  underline: ['<u>', '</u>'],
  code: ['`', '`'],
}

/** Two tildes or equals signs that would read as strike or highlight, not CriticMarkup's own. */
const escapePairs = (text: string) =>
  text.replace(/~~|==/g, (m, at: number, all: string) =>
    all[at - 1] === '{' || all[at + 2] === '}' ? m : `\\${m[0]}\\${m[1]}`,
  )

function escapeText(text: string, cell = false): string {
  const plain = (t: string) =>
    escapePairs(t.replace(/[\\*_`]/g, '\\$&').replace(/<(?=[a-zA-Z/!])/g, '\\<'))
  // A wikilink is written as it is (see the `wikilink` rule): only the text around it is escaped.
  const out = text
    .split(/(\[\[[^[\]\n]+\]\](?!\())/)
    .map((part, i) => (i % 2 ? part : plain(part)))
    .join('')
  return cell ? out.replace(/\|/g, '\\|') : out
}

function escapeLineStart(line: string): string {
  return (
    line
      .replace(/^(\s*)([#>+])/, '$1\\$2')
      .replace(/^(\s*)\[!/, '$1\\[!')
      // "[Maya]: No." would read as a link definition, which Markdown takes out of the text.
      // A footnote definition no call uses is kept by other means (`splitFootnotes`).
      .replace(/^(\s*)\[(?=[^\]\n^][^\]\n]*\]:)/, '$1\\[')
      .replace(/^(\s*)-(\s|$)/, '$1\\-$2')
      .replace(/^(\s*)(\d+)([.)])(\s|$)/, '$1$2\\$3$4')
      .replace(/^(\s*)(=+|-{3,})\s*$/, (_m, s, r) => `${s}\\${r}`)
  )
}

function markKey(m: PMMark): string {
  if (m.type === 'lang') return `lang:${m.attrs?.lang}`
  if (m.type === 'highlight') return `highlight:${m.attrs?.color ?? ''}`
  return m.type === 'link' ? `link:${m.attrs?.href}` : m.attrs?.sub ? `${m.type}:sub` : m.type
}

/**
 * Footnotes as written: numbered ids are renumbered in reading order, named ones (`[^ekirch]`)
 * keep their name, and each note's text is written once at the end of the scene.
 */
export interface NotesOut {
  ids: string[]
  next: number
  defs: [string, string][]
}

function planNotes(doc: PMNode): NotesOut {
  return planFromRefs(noteRefs(doc), keptNoteIds(doc))
}

/**
 * The ids of the definitions a document keeps as written (`markdownToDoc`: notes it cannot hold).
 * No call is numbered or named with one of them: two definitions with one id would lose one.
 */
export function keptNoteIds(doc: PMNode): Set<string> {
  const ids = new Set<string>()
  for (const n of doc.content ?? []) {
    const m = n.type === 'htmlBlock' && /^\[\^([^\]\s]+)\]:/.exec(String(n.attrs?.html ?? ''))
    if (m) ids.add(m[1]!)
  }
  return ids
}

/** A footnote call as written, in reading order: its id and its note's text. */
export interface NoteRef {
  id: string
  text: string
}

/** The footnote calls in a block (or a document), in reading order. */
export function noteRefs(doc: PMNode): NoteRef[] {
  const refs: NoteRef[] = []
  const walk = (n: PMNode) => {
    if (n.type === 'footnote')
      refs.push({ id: String(n.attrs?.id ?? ''), text: String(n.attrs?.text ?? '') })
    if (n.type === 'image')
      for (const id of captionRefs(n)) {
        const text = heldNote(n, id)
        if (text !== undefined) refs.push({ id, text })
      }
    n.content?.forEach(walk)
  }
  walk(doc)
  return refs
}

/** The ids each call is written with, and the definitions, from the calls in reading order. */
export function planFromRefs(refs: NoteRef[], taken: ReadonlySet<string> = new Set()): NotesOut {
  const out: NotesOut = { ids: [], next: 0, defs: [] }
  const seen = new Map<string, string>()
  const named = new Set<string>()
  let n = 0
  for (const r of refs) {
    const key = `${r.id}\u0000${r.text}`
    let id = seen.get(key)
    if (!id) {
      const keep = r.id && !/^\d+$/.test(r.id) && !named.has(r.id) && !taken.has(r.id)
      if (!keep)
        do n++
        while (taken.has(String(n)))
      id = keep ? r.id : String(n)
      if (keep) named.add(id)
      seen.set(key, id)
      out.defs.push([id, noteDef(r.text)])
    }
    out.ids.push(id)
  }
  return out
}

/**
 * Inline nodes with only the marks Markdown writes: the authorship mark (and any other the file
 * cannot hold) is dropped, and the text it split is joined again, so it never changes the file.
 */
function markdownInline(nodes: PMNode[]): PMNode[] {
  const out: PMNode[] = []
  for (const n of nodes) {
    if (n.type !== 'text') {
      out.push(n)
      continue
    }
    const marks = (n.marks ?? []).filter((m) => MARK_ORDER.includes(m.type))
    const last = out[out.length - 1]
    if (last?.type === 'text' && JSON.stringify(last.marks ?? []) === JSON.stringify(marks))
      last.text = (last.text ?? '') + (n.text ?? '')
    else out.push({ ...n, ...(marks.length ? { marks } : { marks: undefined }) })
  }
  return out
}

/** Where a link leads, as Markdown reads it back: the address, then the title if it has one. */
function linkTarget(href: string, title?: string | null): string {
  let depth = 0
  let balanced = true
  for (const c of href) {
    if (c === '(') depth++
    else if (c === ')' && --depth < 0) balanced = false
  }
  // An address with a space or an unpaired parenthesis is written between angle brackets, or
  // the link would end there and the rest would land in the text.
  const plain = !/[\s<>]/.test(href) && balanced && depth === 0
  const address = plain
    ? href
    : `<${href.replace(/[\r\n]+/g, ' ').replace(/[<>]/g, (c) => (c === '<' ? '%3C' : '%3E'))}>`
  return title ? `${address} "${title.replace(/[\\"]/g, '\\$&')}"` : address
}

/** The marks Markdown writes with a pair of signs that must touch a word: `**`, `*`, `~~`. */
const touches = (m: PMMark) =>
  m.type === 'bold' || m.type === 'italic' || (m.type === 'strike' && m.attrs?.markup !== '<s>')

/**
 * Emphasis as Markdown can write it. The signs of bold, italics and strike only count beside a
 * word: around a space alone they are written as asterisks that come back as text, and so is
 * `*suite—*mot` (a sign between punctuation and a letter). So a space that alone carries such
 * a mark loses it, and punctuation at the edge of the mark, against a letter outside it, is
 * written outside the mark. Against a Japanese letter it stays inside (`cjkEmphasis`).
 */
function writableEmphasis(nodes: PMNode[]): PMNode[] {
  const has = (n: PMNode | undefined, m: PMMark) =>
    n?.type === 'text' && !!n.marks?.some((x) => markKey(x) === markKey(m))
  const without = (n: PMNode, drop: PMMark[], text: string): PMNode => ({
    ...n,
    text,
    marks: n.marks?.filter((x) => !drop.some((d) => markKey(d) === markKey(x))),
  })
  const out: PMNode[] = []
  for (const [i, n] of nodes.entries()) {
    const text = n.type === 'text' ? (n.text ?? '') : ''
    const prev = nodes[i - 1]
    const next = nodes[i + 1]
    const starts = (n.marks ?? []).filter((m) => touches(m) && !has(prev, m))
    const ends = (n.marks ?? []).filter((m) => touches(m) && !has(next, m))
    if (!text || (!starts.length && !ends.length)) {
      out.push(n)
      continue
    }
    if (!text.trim()) {
      // Only spaces: they carry no mark that starts or ends on them.
      out.push(without(n, [...starts, ...ends], text))
      continue
    }
    const before = prev?.type === 'text' ? (prev.text ?? '').slice(-1) : ''
    const after = next?.type === 'text' ? (next.text ?? '')[0] : ''
    const lead =
      starts.length && /[\p{L}\p{M}\p{N}]/u.test(before) && !isCjk(before)
        ? /^[\p{P}\p{S}]+/u.exec(text)?.[0]
        : ''
    const rest = text.slice(lead?.length ?? 0)
    const tail =
      ends.length && /[\p{L}\p{M}\p{N}]/u.test(after ?? '') && !isCjk(after ?? '')
        ? /[\p{P}\p{S}]+$/u.exec(rest)?.[0]
        : ''
    const core = rest.slice(0, rest.length - (tail?.length ?? 0))
    if (lead) out.push(without(n, starts, lead))
    if (core) out.push({ ...n, text: core })
    if (tail) out.push(without(n, ends, tail))
  }
  return out
}

/**
 * A substitution is written `{~~old~>new~~}`: its two halves side by side. A half left alone (the
 * other one deleted by hand, or cut off by a line break or a split of the paragraph) is written
 * as a plain deletion or addition. Half a substitution in the file reads back as text.
 */
function pairSubstitutions(nodes: PMNode[]): PMNode[] {
  const half = (n: PMNode | undefined, type: string) =>
    n?.type === 'text' && !!n.marks?.some((m) => m.type === type && m.attrs?.sub)
  const alone = (n: PMNode): PMNode => ({
    ...n,
    marks: n.marks?.map((m) => (m.attrs?.sub ? { type: m.type } : m)),
  })
  const out = [...nodes]
  for (let i = 0; i < out.length;) {
    let old = i
    while (half(out[old], 'criticDel')) old++
    let end = old
    while (half(out[end], 'criticAdd')) end++
    // Both halves: as they are. One only: plain.
    if (old === i || end === old) for (let k = i; k < end; k++) out[k] = alone(out[k]!)
    i = Math.max(end, i + 1)
  }
  return out
}

/**
 * Inline nodes as Markdown. `lines`: line breaks are plain new lines (verse, letters, messages);
 * `cell`: in a table cell, line breaks are `<br>` and pipes are escaped.
 */
function serializeInline(
  all: PMNode[] = [],
  notes?: NotesOut,
  mode: { lines?: boolean; cell?: boolean; br?: boolean } = {},
): string {
  const nodes = pairSubstitutions(
    markdownInline(writeJapanese(writableEmphasis(markdownInline(all)))),
  )
  let out = ''
  const open: PMMark[] = []
  const closeTo = (keep: number) => {
    while (open.length > keep) {
      const m = open.pop()!
      out +=
        m.type === 'link'
          ? `](${linkTarget(String(m.attrs?.href ?? ''), m.attrs?.title as string | null)})`
          : m.type === 'code'
            ? `${m.attrs?.pad ?? ''}${m.attrs?.fence ?? '`'}`
            : m.type === 'lang'
              ? '</span>'
              : m.type === 'strike' && m.attrs?.markup === '<s>'
                ? '</s>'
                : m.type === 'highlight' && m.attrs?.color
                  ? '</mark>'
                  : m.attrs?.sub
                    ? m.type === 'criticDel'
                      ? '~>'
                      : '~~}'
                    : (DELIM[m.type]?.[1] ?? '')
    }
  }
  const isCodeNode = (n: PMNode | undefined) =>
    n?.type === 'text' && !!n.marks?.some((m) => m.type === 'code')
  for (const [idx, n] of nodes.entries()) {
    if (n.type === 'hardBreak') {
      closeTo(0)
      out += mode.cell || mode.br ? '<br>' : mode.lines ? '\n' : '\\\n'
      continue
    }
    if (n.type === 'criticComment') {
      closeTo(0)
      out += `{>>${String(n.attrs?.text ?? '')}<<}`
      continue
    }
    if (n.type === 'footnote') {
      closeTo(0)
      if (notes) out += `[^${notes.ids[notes.next++]}]`
      continue
    }
    const raw = n.type === 'htmlInline'
    if (!raw && (n.type !== 'text' || !n.text)) continue
    const marks = [...(n.marks ?? [])]
      .filter((m) => MARK_ORDER.includes(m.type))
      .sort((a, b) => MARK_ORDER.indexOf(a.type) - MARK_ORDER.indexOf(b.type))
    let same = 0
    while (
      same < open.length &&
      same < marks.length &&
      markKey(open[same]!) === markKey(marks[same]!)
    )
      same++
    // Code and suggestions keep their spaces where they are.
    const isCode = marks.some((m) => m.type === 'code' || m.type.startsWith('critic'))
    // Keep spaces outside emphasis: "**word **" is not bold in Markdown.
    let text = raw ? String(n.attrs?.html ?? '') : n.text!
    const lead = !raw && !isCode && marks.length > same ? /^\s*/.exec(text)![0] : ''
    closeTo(same)
    if (lead) {
      out += lead
      text = text.slice(lead.length)
    }
    for (const m of marks.slice(same)) {
      if (m.type === 'code') {
        let run = ''
        for (let j = idx; isCodeNode(nodes[j]); j++) run += nodes[j]!.text ?? ''
        const { fence, pad } = codeFence(run)
        out += fence + pad
        open.push({ ...m, attrs: { fence, pad } })
        continue
      }
      out +=
        m.type === 'link'
          ? '['
          : m.type === 'lang'
            ? `<span lang="${String(m.attrs?.lang ?? 'en')}">`
            : m.type === 'strike' && m.attrs?.markup === '<s>'
              ? '<s>'
              : m.type === 'highlight' && m.attrs?.color
                ? `<mark class="${String(m.attrs.color)}">`
                : m.attrs?.sub
                  ? m.type === 'criticDel'
                    ? '{~~'
                    : ''
                  : (DELIM[m.type]?.[0] ?? '')
      open.push(m)
    }
    if (raw || marks.some((m) => m.type === 'code')) {
      // In a table cell a pipe ends the cell, in code too: it is written `\\|`, as tables read it.
      out += mode.cell && !raw ? text.replace(/\|/g, '\\|') : text
      continue
    }
    if (isCode) {
      out += escapeText(text, mode.cell)
      continue
    }
    const trail = /\s*$/.exec(text)![0]
    const core = text.slice(0, text.length - trail.length)
    // In a link's text, a bracket would end the text or start another link.
    const inLink = marks.some((m) => m.type === 'link')
    const written = escapeText(core, mode.cell)
    out += inLink ? written.replace(/[[\]]/g, '\\$&') : written
    if (trail) {
      // Spaces go outside emphasis; tags (`<mark class>`, `<span lang>`) may hold them.
      let keep = 0
      while (
        keep < open.length &&
        (open[keep]!.type === 'lang' ||
          (open[keep]!.type === 'highlight' && open[keep]!.attrs?.color))
      )
        keep++
      closeTo(keep)
      out += trail
    }
  }
  closeTo(0)
  return out
}

/**
 * A block as Markdown. In verse and letters, line breaks are new lines (`lines`) and a line's
 * indent is written as no-break spaces (`indent`), which Markdown keeps.
 */
export function serializeBlock(
  node: PMNode,
  notes?: NotesOut,
  mode: { lines?: boolean; indent?: boolean } = {},
): string {
  const c = node.content ?? []
  switch (node.type) {
    case 'paragraph': {
      // A line break at the very end holds nothing after it: written, its backslash would end the
      // paragraph and come back as a character of the text.
      let inline = c
      if (!mode.lines) {
        let end = c.length
        while (end && c[end - 1]!.type === 'hardBreak') end--
        inline = c.slice(0, end)
      }
      return (
        serializeInline(inline, notes, { lines: mode.lines || asLines })
          .split('\n')
          .map((l) =>
            mode.indent ? INDENT.repeat(indentWidth(l)) + l.replace(/^[ \t\u00a0]+/, '') : l,
          )
          // A tab or spaces before a paragraph's first word (pasted from a text file) cannot be
          // written: with four spaces or a tab the paragraph would read back as a block of code.
          .map((l, i) =>
            i === 0 && !mode.indent && !mode.lines ? l.replace(/^(?: {4,}| {0,3}\t)[ \t]*/, '') : l,
          )
          .map((l, i) => (i === 0 || !l.startsWith(' ') ? escapeLineStart(l) : l))
          .join('\n')
      )
    }
    case 'prompt':
      return `%%? ${String(node.attrs?.text ?? '')
        .replace(/\s+/g, ' ')
        .replace(/%%/g, '%')
        .trim()}%%`
    case 'moment':
      return momentLine(c.map((x) => x.text ?? '').join(''))
    case 'heading':
      // One line: a break inside a heading is written as the tag Markdown reads back as one.
      return `${'#'.repeat(Number(node.attrs?.level ?? 1))} ${serializeInline(c, notes, { br: true })}`
    case 'blockquote':
      return serializeBlocks(c, notes)
        .split('\n')
        .map((l) => (l ? `> ${l}` : '>'))
        .join('\n')
    case 'callout': {
      const kind = String(node.attrs?.kind || 'note')
      // A script passage: its lines as written, Fountain's own marks and nothing escaped.
      if (specialFamily(kind) === 'script')
        return [`[!${kind}]`, ...docToScript({ type: 'doc', content: c }).split('\n')]
          .map((l) => (l ? `> ${l}` : '>'))
          .join('\n')
      const title = oneLine(String(node.attrs?.title ?? ''))
      const quote = specialFamily(kind) === 'quote'
      const style = String(node.attrs?.style ?? '')
      const head = `[!${kind}${style ? `|${style}` : ''}]${title && !quote ? ` ${title}` : ''}`
      const body = c
        .filter((n, i) => !(c.length === 1 && i === 0 && n.type === 'paragraph' && !n.content))
        .map((n) =>
          serializeBlock(n, notes, { lines: keepsLines(kind), indent: keepsIndent(kind) }),
        )
      const all = [head, [...body, ...(quote && title ? [`— ${title}`] : [])].join('\n\n')]
      return all
        .filter(Boolean)
        .join('\n')
        .split('\n')
        .map((l) => (l ? `> ${l}` : '>'))
        .join('\n')
    }
    case 'screen':
      return serializeScreen(node, notes)
    case 'table':
      return serializeTable(node, notes)
    case 'horizontalRule':
      return '***'
    case 'image':
      return imageMarkdown({
        src: String(node.attrs?.src ?? ''),
        alt: String(node.attrs?.alt ?? ''),
        // Calls of the notes the image holds take the numbers planned in reading order.
        caption: String(node.attrs?.caption ?? '').replace(
          new RegExp(FOOTNOTE_REF.source, 'g'),
          (m, id: string) =>
            notes && heldNote(node, id) !== undefined ? `[^${notes.ids[notes.next++]}]` : m,
        ),
        width: Number(node.attrs?.width ?? 100),
        placement: (node.attrs?.placement as ImageAttrs['placement']) ?? 'inline',
      })
    case 'codeBlock':
      return verbatim(serializeCode(node))
    case 'htmlBlock':
      return verbatim(String(node.attrs?.html ?? ''))
    case 'bulletList':
    case 'orderedList': {
      const start = Number(node.attrs?.start ?? 1)
      return c
        .map((item, i) => {
          const task = item.attrs?.checked
          const marker =
            node.type === 'bulletList'
              ? task === true
                ? '- [x] '
                : task === false
                  ? '- [ ] '
                  : '- '
              : `${start + i}. `
          const body = serializeBlocks(item.content ?? [], notes)
          return body
            .split('\n')
            .map((l, j) => (j === 0 ? marker + l : l ? ' '.repeat(marker.length) + l : l))
            .join('\n')
        })
        .join('\n')
    }
    default:
      return serializeInline(c, notes)
  }
}

/** A code block as written: fenced (the fence made longer than any inside), or indented. */
function serializeCode(node: PMNode): string {
  const text = (node.content ?? []).map((t) => t.text ?? '').join('')
  const fence = node.attrs?.fence
  if (fence === null)
    return text
      .split('\n')
      .map((l) => (l ? `    ${l}` : l))
      .join('\n')
  const mark = typeof fence === 'string' && fence ? fence : '```'
  const ch = mark[0]!
  const longest = Math.max(
    0,
    ...[...text.matchAll(new RegExp(`^[ \\t]*(\\${ch}+)`, 'gm'))].map((m) => m[1]!.length),
  )
  const open = longest >= mark.length ? ch.repeat(longest + 1) : mark
  const info = node.attrs?.language ? String(node.attrs.language) : ''
  return `${open}${info}\n${text}${text ? '\n' : ''}${open}`
}

/** The backticks around a code span, longer than any run inside, and the space it needs. */
function codeFence(text: string): { fence: string; pad: string } {
  const longest = Math.max(0, ...[...text.matchAll(/`+/g)].map((m) => m[0].length))
  const fence = '`'.repeat(longest + 1)
  const pad =
    text.startsWith('`') || text.endsWith('`') || (/^ .* $/s.test(text) && /\S/.test(text))
      ? ' '
      : ''
  return { fence, pad }
}

const oneLine = (s: string) => s.replace(/\s*\n\s*/g, ' ').trim()

/**
 * A story screen as its file keeps it: `> [!post] Pinwheel`, then a line per field. The body's
 * paragraphs and each comment (prompt, result…) are paragraphs of their own; empty fields are
 * left out.
 */
function serializeScreen(node: PMNode, notes?: NotesOut): string {
  const kind = screenKind(String(node.attrs?.kind ?? '')) ?? 'post'
  const g = SCREEN_SPECS[kind].group
  const starts = g?.start ?? []
  const groupKeys = g ? [...g.start, ...g.rest] : []
  let inPart = false
  const chunks: string[][] = [[]]
  for (const f of node.content ?? []) {
    const key = String(f.attrs?.key ?? 'text')
    const src = String(f.attrs?.src ?? '')
    const text = oneLine(serializeInline(f.content, notes))
    if (key === 'text') {
      if (text) chunks.push([text], [])
      inPart = false
      continue
    }
    if (!text && !src) continue
    // Each comment (prompt, result…) is a paragraph of its own.
    const grouped = groupKeys.includes(key)
    if (grouped && (starts.includes(key) || !inPart) && chunks[chunks.length - 1]!.length)
      chunks.push([])
    inPart = grouped
    const cur = chunks[chunks.length - 1]!
    cur.push(text ? `${key}: ${text}` : `${key}:`)
    if (src) cur.push(`picture: ${src}`)
  }
  const app = oneLine(String(node.attrs?.app ?? ''))
  const body = chunks.filter((c) => c.length).map((c) => c.join('\n'))
  return [`[!${kind}]${app ? ` ${app}` : ''}`, body.join('\n\n')]
    .filter(Boolean)
    .join('\n')
    .split('\n')
    .map((l) => (l ? `> ${l}` : '>'))
    .join('\n')
}

/** A table with merged cells, as HTML: a pipe table cannot hold them, and they must not be lost. */
function htmlTable(node: PMNode, notes?: NotesOut): string {
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const rows = (node.content ?? []).map((r) => {
    const cells = (r.content ?? []).map((c) => {
      const tag = c.type === 'tableHeader' ? 'th' : 'td'
      const span = (k: string) => (Number(c.attrs?.[k] ?? 1) > 1 ? ` ${k}="${c.attrs?.[k]}"` : '')
      const inner = (c.content ?? [])
        .map((p) => esc(serializeInline(p.content, notes, { cell: true })))
        .join('<br>')
      return `<${tag}${span('colspan')}${span('rowspan')}>${inner}</${tag}>`
    })
    return `<tr>${cells.join('')}</tr>`
  })
  return `<table>\n${rows.join('\n')}\n</table>`
}

/** A pipe table: the first row is the header, its cells' alignment the columns'. */
function serializeTable(node: PMNode, notes?: NotesOut): string {
  const merged = (node.content ?? []).some((r) =>
    (r.content ?? []).some(
      (c) => Number(c.attrs?.colspan ?? 1) > 1 || Number(c.attrs?.rowspan ?? 1) > 1,
    ),
  )
  if (merged) return htmlTable(node, notes)
  const rows = (node.content ?? []).map((r) => r.content ?? [])
  const cols = Math.max(1, ...rows.map((r) => r.length))
  const cell = (c: PMNode | undefined) =>
    (c?.content ?? [])
      .map((p) => serializeInline(p.content, notes, { cell: true }))
      .filter(Boolean)
      .join('<br>')
      .trim()
  const line = (r: PMNode[]) =>
    `| ${Array.from({ length: cols }, (_x, i) => cell(r[i])).join(' | ')} |`
  const rule = Array.from({ length: cols }, (_x, i) => {
    const a = rows[0]?.[i]?.attrs?.align
    return a === 'center' ? ':---:' : a === 'right' ? '---:' : a === 'left' ? ':---' : '---'
  })
  return [line(rows[0] ?? []), `| ${rule.join(' | ')} |`, ...rows.slice(1).map(line)].join('\n')
}

function serializeBlocks(nodes: PMNode[], notes?: NotesOut): string {
  return nodes.map((n) => serializeBlock(n, notes)).join('\n\n')
}

/** The footnote definitions of a plan, as written at the end of a scene. */
export function notesMarkdown(notes: NotesOut): string {
  return notes.defs.map(([id, text]) => (text ? `[^${id}]: ${text}` : `[^${id}]:`)).join('\n')
}

/**
 * Writes an editor document as vault Markdown, ending with one newline. With `lines`, a line break
 * inside a paragraph is written as a plain new line, as `markdownToDoc` reads it back with `lines`.
 */
export function docToMarkdown(doc: PMNode, opts: { lines?: boolean } = {}): string {
  return withLines(opts.lines, () => writeMarkdown(doc))
}
function writeMarkdown(doc: PMNode): string {
  const blocks = (doc.content ?? []).filter(
    (n, i, all) => !(i === all.length - 1 && n.type === 'paragraph' && !n.content?.length),
  )
  const notes = planNotes(doc)
  return tidy([serializeBlocks(blocks, notes), notesMarkdown(notes)].filter(Boolean).join('\n\n'))
}

/** The blocks' Markdown as the file holds it: one blank line between blocks, one newline at the end. */
function tidy(blocks: string): string {
  const text = blocks
    // Blank lines between blocks become one; inside code and HTML they stay as written.
    .split(VERBATIM_RE)
    .map((part, i) => (i % 2 ? part : part.replace(/\n{3,}/g, '\n\n')))
    .join('')
    .trimEnd()
  return text ? `${text}\n` : ''
}

/**
 * Each block's Markdown, kept for as long as the block stands. A ProseMirror node never changes
 * (an edit makes new ones for what it touched and keeps the rest), so what a block was written as
 * once is what it is written as again, as long as its footnotes are written with the same ids:
 * those are numbered in reading order, so a note added above moves the numbers below it. Kept
 * with each block, then: the calls it holds, the id of a definition it keeps as written, and its
 * Markdown with the ids it was last written with.
 */
interface BlockNotes {
  refs: NoteRef[]
  /** A definition kept as written (`keptNoteIds`): its id is given to no call. */
  kept: string | null
}
const blockNotes = new WeakMap<object, BlockNotes>()
const written = new WeakMap<object, { ids: string; md: string }>()

/** What `contentMarkdown` reads of a ProseMirror node: its children, and itself as JSON. */
interface BlockParent {
  forEach(
    f: (child: { toJSON(): unknown; type: { name: string }; content: { size: number } }) => void,
  ): void
  toJSON(): unknown
}

/**
 * The Markdown of a document's or a scene section's blocks, the same text as `docToMarkdown`
 * writes for them. It is asked on every key, for the scene being typed in: only the blocks that
 * changed are written again (and those whose footnote numbers moved), so a key costs the same in
 * a long scene as in a short one, with footnotes and pictures in it or not. One footnote used to
 * have the whole scene written again at every key.
 */
export function contentMarkdown(parent: BlockParent): string {
  const kids: Parameters<Parameters<BlockParent['forEach']>[0]>[0][] = []
  parent.forEach((k) => kids.push(k))
  const last = kids[kids.length - 1]
  if (last && last.type.name === 'paragraph' && last.content.size === 0) kids.pop()
  // The calls of the whole text, in reading order, and where each block's start among them.
  const at: number[] = []
  const refs: NoteRef[] = []
  const taken = new Set<string>()
  const jsons = new Map<object, PMNode>()
  const jsonOf = (k: (typeof kids)[number]) => {
    let json = jsons.get(k)
    if (!json) jsons.set(k, (json = k.toJSON() as PMNode))
    return json
  }
  for (const k of kids) {
    let notes = blockNotes.get(k)
    if (!notes) {
      const json = jsonOf(k)
      const m = json.type === 'htmlBlock' && /^\[\^([^\]\s]+)\]:/.exec(String(json.attrs?.html))
      notes = { refs: noteRefs(json), kept: m ? m[1]! : null }
      blockNotes.set(k, notes)
    }
    at.push(refs.length)
    for (const r of notes.refs) refs.push(r)
    if (notes.kept !== null) taken.add(notes.kept)
  }
  const plan = planFromRefs(refs, taken)
  const parts: string[] = []
  kids.forEach((k, i) => {
    const n = blockNotes.get(k)!.refs.length
    const ids = n ? plan.ids.slice(at[i], at[i]! + n).join('\u0000') : ''
    const hit = written.get(k)
    if (hit && hit.ids === ids) return void parts.push(hit.md)
    const md = serializeBlock(jsonOf(k), { ...plan, next: at[i]! })
    written.set(k, { ids, md })
    parts.push(md)
  })
  return tidy([parts.join('\n\n'), notesMarkdown(plan)].filter(Boolean).join('\n\n'))
}

/**
 * Around text written as it is (code, HTML): Unicode noncharacters, which no text interchanged
 * holds, so they can only be ours. Removed before the Markdown leaves.
 */
const VERBATIM_OPEN = '\ufdd0'
const VERBATIM_CLOSE = '\ufdd1'
const VERBATIM_RE = /\ufdd0([^\ufdd0\ufdd1]*)\ufdd1/
function verbatim(text: string): string {
  return /[\ufdd0\ufdd1]/.test(text) ? text : `${VERBATIM_OPEN}${text}${VERBATIM_CLOSE}`
}
