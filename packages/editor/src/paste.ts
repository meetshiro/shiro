import {
  guessLegacy,
  hasRuby,
  joinsTight,
  legacyFont,
  legacyToUnicode,
  type LegacyFont,
  type Spelling,
} from '@shiro/core'
import { Extension } from '@tiptap/core'
import { DOMSerializer, Fragment, Slice, type Node as PMNode, type Schema } from '@tiptap/pm/model'
import { Plugin, PluginKey, TextSelection, type EditorState } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import { docToMarkdown, markdownToDoc, type PMNode as JSONNode } from './markdown'
import { readJapanese } from './ruby'
import { fixTypographyText, type TypographyLang, type TypographyOptions } from './typography'

/**
 * Pasting and copying. HTML from Word, Google Docs and the web is cleaned before the editor reads
 * it: Word's list paragraphs become lists, Word and Docs footnotes become Shiro footnotes, comments
 * and their anchors go, fonts, colours, sizes and empty spacer paragraphs go, and italics, bold,
 * underline, headings and links stay. Plain text that reads as Markdown (AI chat replies) is read as
 * Markdown. Copied text keeps its footnotes as numbered notes at the end.
 */
export interface PasteOptions {
  /** Fix quotes, dashes and French spacing in pasted text, as typing does. */
  typography?: () => boolean
  lang?: TypographyLang
  /** The project's spelling, for spacing that follows a region (Quebec's). */
  spelling?: Spelling
  dashes?: boolean
}

export const pasteKey = new PluginKey('shiroPaste')

/** Whether some HTML came from Word (or Outlook). */
const fromWord = (html: string) =>
  /urn:schemas-microsoft-com:office|class="?Mso|mso-[a-z-]+:/i.test(html)

/** Cleans pasted HTML so the editor's schema reads it as the writer meant. */
export function cleanPastedHTML(html: string): string {
  if (typeof DOMParser === 'undefined') return html
  // Word's conditional comments and its XML islands carry no text.
  const source = html
    .replace(/<!--\[if[\s\S]*?<!\[endif\]-->/gi, '')
    .replace(/<xml>[\s\S]*?<\/xml>/gi, '')
    .replace(/<\/?o:p>/gi, '')
  const doc = new DOMParser().parseFromString(source, 'text/html')
  const body = doc.body
  readLegacyFonts(body)
  body.querySelectorAll('style, meta, link, script, title').forEach((n) => n.remove())
  const notes = new Map<string, string>()
  takeWordNotes(body, notes)
  takeDocsNotes(body, notes)
  dropComments(body)
  if (fromWord(html)) wordLists(body)
  // Footnote calls: Word's and Docs' links to their notes become Shiro footnotes.
  body.querySelectorAll<HTMLAnchorElement>('a[href]').forEach((a) => {
    const id = /#_?ftn(\d+)$|#ftnt(\d+)$/.exec(a.getAttribute('href') ?? '')
    const n = id?.[1] ?? id?.[2]
    if (!n || !notes.has(n)) return
    const sup = doc.createElement('sup')
    sup.setAttribute('data-footnote', n)
    sup.setAttribute('data-text', notes.get(n)!)
    const outer = a.closest('sup') ?? a
    outer.replaceWith(sup)
  })
  // Looks only: colours, fonts and sizes go; emphasis the schema reads from the style stays.
  body.querySelectorAll<HTMLElement>('[style]').forEach((el) => {
    const keep = ['font-style', 'font-weight', 'text-decoration', 'text-align']
      .map((p) => {
        const v = el.style.getPropertyValue(p)
        return v ? `${p}:${v}` : ''
      })
      .filter(Boolean)
      .join(';')
    if (keep) el.setAttribute('style', keep)
    else el.removeAttribute('style')
  })
  body.querySelectorAll('[class]').forEach((el) => el.removeAttribute('class'))
  body.querySelectorAll('font').forEach((el) => el.replaceWith(...el.childNodes))
  // Spacer paragraphs (Docs puts an empty one between every two).
  body.querySelectorAll('p').forEach((p) => {
    // One holding a full-width space is a blank line a Japanese writer left.
    if (!p.textContent?.replace(/[^\S\u3000]/g, '') && !p.querySelector('img')) p.remove()
  })
  return body.innerHTML
}

/**
 * Hindi typed in a font from before Unicode (Kruti Dev) as real letters, before the fonts go: the
 * font is in the element's style, in a `<font face>`, or in a class Word writes in its style sheet.
 */
function readLegacyFonts(body: HTMLElement) {
  const doc = body.ownerDocument
  const css = [...doc.querySelectorAll('style')].map((s) => s.textContent ?? '').join('\n')
  const classes = new Map<string, LegacyFont | null>()
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const family = /font-family:\s*([^;]+)/i.exec(m[2]!)?.[1]
    if (!family) continue
    for (const c of m[1]!.matchAll(/\.([\w-]+)/g)) classes.set(c[1]!, fontNamed(family))
  }
  const own = (el: Element): LegacyFont | null | undefined => {
    const family =
      /font-family:\s*([^;]+)/i.exec(el.getAttribute('style') ?? '')?.[1] ?? el.getAttribute('face')
    if (family) return fontNamed(family)
    for (const c of el.classList) if (classes.has(c)) return classes.get(c)
    return undefined
  }
  const texts: { nodes: Text[]; font: LegacyFont }[] = []
  let last: { font: LegacyFont; block: Element | null } | null = null
  const walk = (n: Node, font: LegacyFont | null) => {
    if (n.nodeType === 3) {
      const t = n as Text
      if (!t.data) return
      const block = t.parentElement?.closest('p, div, li, td, h1, h2, h3, h4, h5, h6') ?? null
      if (!font) last = null
      // A word split over several runs is read whole: its letters are not in reading order.
      else if (last && last.font === font && last.block === block)
        texts[texts.length - 1]!.nodes.push(t)
      else {
        texts.push({ nodes: [t], font })
        last = { font, block }
      }
      return
    }
    if (n.nodeType !== 1 || /^(style|script)$/i.test((n as Element).tagName)) return
    const f = own(n as Element)
    n.childNodes.forEach((c) => walk(c, f === undefined ? font : f))
  }
  walk(body, null)
  for (const { nodes, font } of texts) {
    // The runs break between words when they can, so emphasis stays on its own words.
    let i = 0
    while (i < nodes.length) {
      let j = i
      let text = nodes[i]!.data
      while (j + 1 < nodes.length && /\S$/.test(text) && /^\S/.test(nodes[j + 1]!.data))
        text += nodes[++j]!.data
      nodes[i]!.data = legacyToUnicode(text, font)
      for (let k = i + 1; k <= j; k++) nodes[k]!.data = ''
      i = j + 1
    }
  }
}
/** The first font of a CSS list, if it is one from before Unicode. */
const fontNamed = (family: string) =>
  legacyFont(
    family
      .split(',')[0]!
      .replace(/["']|&quot;/g, '')
      .trim(),
  )

/** Word's notes at the end of the paste: `<div id=ftn1>`, taken out by number. */
function takeWordNotes(body: HTMLElement, notes: Map<string, string>) {
  body.querySelectorAll<HTMLElement>('div[id^="ftn"], div[id^="edn"]').forEach((div) => {
    const n = /(\d+)$/.exec(div.id)?.[1]
    if (!n) return
    div.querySelectorAll('a[href*="_ftnref"], a[href*="_ednref"]').forEach((a) => a.remove())
    notes.set(n, noteText(div))
    div.remove()
  })
  body.querySelectorAll('hr').forEach((hr) => {
    // The rule Word draws above its notes.
    if (!hr.nextElementSibling && hr.previousElementSibling) hr.remove()
  })
}

/** Docs' notes: paragraphs that start with a link back to the call (`#ftnt_ref1`). */
function takeDocsNotes(body: HTMLElement, notes: Map<string, string>) {
  body.querySelectorAll<HTMLAnchorElement>('a[href^="#ftnt_ref"]').forEach((a) => {
    const n = /(\d+)$/.exec(a.getAttribute('href') ?? '')?.[1]
    const p = a.closest('p, div')
    if (!n || !p) return
    a.remove()
    notes.set(n, noteText(p as HTMLElement))
    const holder = p.parentElement
    p.remove()
    if (holder && holder !== body && !holder.textContent?.trim()) holder.remove()
  })
}

/** A note's text as inline Markdown: emphasis kept, the rest plain. */
function noteText(el: HTMLElement): string {
  const walk = (n: Node): string => {
    if (n.nodeType === 3) return (n.textContent ?? '').replace(/\s+/g, ' ')
    if (!(n instanceof HTMLElement)) return ''
    const inner = [...n.childNodes].map(walk).join('')
    const st = n.getAttribute('style') ?? ''
    if (/^(em|i)$/i.test(n.tagName) || /font-style:\s*italic/.test(st)) return `*${inner}*`
    if (/^(strong|b)$/i.test(n.tagName) || /font-weight:\s*(bold|[7-9]00)/.test(st))
      return `**${inner}**`
    if (/^(p|div)$/i.test(n.tagName)) return `${inner}\n\n`
    return inner
  }
  return walk(el)
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\u00a0/g, ' ').trim())
    .filter(Boolean)
    .join('\n\n')
}

/** Comments and their anchors, from Word and from Docs. */
function dropComments(body: HTMLElement) {
  body
    .querySelectorAll('[style*="mso-element:comment"], .msocomtxt, span.MsoCommentReference')
    .forEach((n) => n.remove())
  body.querySelectorAll('a[href^="#_msocom"], a[name^="_msoanchor"]').forEach((n) => n.remove())
  body.querySelectorAll<HTMLAnchorElement>('a[href^="#cmnt"]').forEach((a) => {
    const holder = a.closest('div')
    // At the end, the comment's own text: remove it whole. In the text, the call: remove it.
    if (a.id.startsWith('cmnt') && !a.id.startsWith('cmnt_ref') && holder) holder.remove()
    else (a.closest('sup') ?? a).remove()
  })
}

/** Word's list paragraphs (`mso-list:l0 level1`), runs of them turned into real lists. */
function wordLists(body: HTMLElement) {
  const doc = body.ownerDocument
  const paras = [...body.querySelectorAll<HTMLElement>('p')].filter((p) =>
    /mso-list:\s*l\d+\s+level\d+/i.test(p.getAttribute('style') ?? ''),
  )
  let list: HTMLElement | null = null
  let last: HTMLElement | null = null
  for (const p of paras) {
    const marker = p.querySelector('[style*="mso-list:Ignore"], [style*="mso-list: Ignore"]')
    const sign = marker?.textContent?.trim() ?? ''
    marker?.remove()
    const ordered = /^[\da-z]+[.)]$/i.test(sign)
    const contiguous = last && last.nextElementSibling === p
    if (!list || !contiguous || (list.tagName === 'OL') !== ordered) {
      list = doc.createElement(ordered ? 'ol' : 'ul')
      p.before(list)
    }
    const li = doc.createElement('li')
    const inner = doc.createElement('p')
    inner.append(...p.childNodes)
    li.append(inner)
    list.append(li)
    p.replaceWith(doc.createComment('li'))
    last = list
  }
  body.querySelectorAll('*').forEach((el) => {
    for (const c of [...el.childNodes]) if (c.nodeType === 8 && c.textContent === 'li') c.remove()
  })
}

/** Whether plain text looks like Markdown worth reading as such (an AI reply, a note). */
export function looksLikeMarkdown(text: string): boolean {
  return (
    /(^|\n)#{1,6} \S/.test(text) ||
    /\*\*[^*\n]+\*\*/.test(text) ||
    /(^|\n)\s*([-*+]|\d+[.)]) \S/.test(text) ||
    /\[[^\]\n]+\]\([^)\s]+\)/.test(text) ||
    /(^|\n)```/.test(text) ||
    /(^|\n)> \S/.test(text) ||
    /(^|[\s(])\*[^*\s][^*\n]*\*(?=[\s.,;:!?)]|$)/.test(text)
  )
}

/**
 * Plain text with one paragraph a line and no blank line anywhere (a .txt manuscript), made ready
 * to be read as Markdown, where a single line break is a space: read as it is, one line that
 * starts with a dash would make a list, and every line after it would join its last item. A blank
 * line is put before each line of prose. Text that has blank lines is Markdown as written.
 */
export function paragraphPerLine(text: string): string {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  if (lines.length < 2 || lines.some((l) => !l.trim())) return text
  // A line that Markdown reads by its first characters: a list item, a quote, a heading, a table
  // row, code. It follows the line before it as written.
  const marked = (l: string) => /^\s*([-*+]|\d+[.)])\s|^\s*(>|#{1,6}\s|\||```|~~~)|^ {4}/.test(l)
  let fenced = false
  const out: string[] = []
  for (const [i, line] of lines.entries()) {
    const fence = /^\s*(```|~~~)/.test(line)
    if (i > 0 && !fenced && !marked(line)) out.push('')
    out.push(line)
    if (fence) fenced = !fenced
  }
  return out.join('\n')
}

/** A slice of Markdown, ready to paste. */
function markdownSlice(schema: Schema, markdown: string): Slice | null {
  try {
    const doc = schema.nodeFromJSON(markdownToDoc(markdown))
    return new Slice(doc.content, 1, 1)
  } catch {
    return null
  }
}

/**
 * Japanese plain text (a page of a serial, a file from another editor): a paragraph a line, its
 * readings and dots read, and the blank lines kept where the text has lines without one between.
 */
function japaneseSlice(schema: Schema, text: string): Slice {
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n')
  const kept = lines.some((l, i) => i > 0 && l.trim() && lines[i - 1]!.trim())
  const nodes = lines
    .filter((l) => l.trim() || kept)
    .map((l) =>
      schema.nodeFromJSON({
        type: 'paragraph',
        content: readJapanese(l.trim() ? l : '　').map((p) => ({
          type: 'text',
          text: p.text,
          marks: p.marks.filter((m) => schema.marks[m.type]),
        })),
      }),
    )
  return new Slice(Fragment.from(nodes), 1, 1)
}

/** What a passage dragged from the stash carries: its Markdown. */
export const STASH_MIME = 'application/x-shiro-stash'

/**
 * Puts a passage of Markdown into the text at `pos` (the stash's passages, dropped or inserted),
 * and selects it. False when the text cannot take it.
 */
export function insertMarkdown(view: EditorView, pos: number, markdown: string): boolean {
  if (!view.editable) return false
  const slice = markdownSlice(view.state.schema, markdown)
  if (!slice) return false
  const $pos = view.state.doc.resolve(pos)
  // Words dropped inside a line keep a space from the words around them.
  const inline = slice.content.childCount === 1 && $pos.parent.isTextblock
  const before = inline ? $pos.parent.textBetween(0, $pos.parentOffset, undefined, ' ') : ''
  const after = inline
    ? $pos.parent.textBetween($pos.parentOffset, $pos.parent.content.size, undefined, ' ')
    : ''
  try {
    const tr = view.state.tr.replaceRange(pos, pos, slice)
    let start = tr.mapping.map(pos, -1)
    let end = tr.mapping.map(pos, 1)
    const text = tr.doc.textBetween(start, end, undefined, ' ')
    if (inline && /[\p{L}\p{M}\p{N}]/u.test(after[0] ?? '') && !joinsTight(text, after))
      tr.insertText(' ', end)
    if (inline && before && !/\s$/.test(before) && !joinsTight(before, text)) {
      tr.insertText(' ', start)
      start++
      end++
    }
    tr.setSelection(TextSelection.between(tr.doc.resolve(start), tr.doc.resolve(end)))
    view.dispatch(tr.scrollIntoView())
    view.focus()
    return true
  } catch {
    return false
  }
}

/** Pasted text with its quotes, dashes and spaces fixed, marks and nodes left as they were. */
function fixSlice(slice: Slice, lang: TypographyLang, opts: TypographyOptions): Slice {
  const map = (frag: Fragment): Fragment => {
    const out: PMNode[] = []
    frag.forEach((n) => {
      if (n.isText) {
        const code = n.marks.some((m) => m.type.name === 'code')
        out.push(code ? n : n.type.schema.text(fixTypographyText(n.text!, lang, opts), n.marks))
      } else if (n.type.spec.code) out.push(n)
      else out.push(n.copy(map(n.content)))
    })
    return Fragment.from(out)
  }
  return new Slice(map(slice.content), slice.openStart, slice.openEnd)
}

/** The selection as Markdown, for "Copy as Markdown". */
export function selectionMarkdown(state: EditorState): string {
  const { from, to } = state.selection
  if (from === to) return ''
  // Cut from the document, so words from inside one paragraph keep a paragraph around them.
  return docToMarkdown(state.doc.cut(from, to).toJSON() as JSONNode)
}

/** Plain text of a slice, footnote calls as [n] and their text as numbered notes at the end. */
export function plainWithNotes(slice: Slice, lang?: TypographyLang): string {
  const notes: string[] = []
  const blocks: string[] = []
  let line = ''
  const flush = () => {
    blocks.push(line)
    line = ''
  }
  const walk = (n: PMNode) => {
    if (n.isText) line += n.text
    else if (n.type.name === 'footnote') {
      notes.push(String(n.attrs.text ?? ''))
      line += `[${notes.length}]`
    } else if (n.type.name === 'hardBreak') line += '\n'
    else if (n.isLeaf) line += n.type.spec.leafText?.(n) ?? ''
    else if (n.isTextblock) {
      n.forEach(walk)
      flush()
    } else n.forEach(walk)
  }
  slice.content.forEach(walk)
  if (line) flush()
  // Japanese paragraphs follow one another; a blank one is a line of its own, already there.
  const text =
    lang === 'ja'
      ? blocks
          .map((b) => (b.trim() ? b : ''))
          .join('\n')
          .replace(/^\n+|\s+$/g, '')
      : blocks.join('\n\n').trim()
  if (!notes.length) return text
  const md = notes.map((t, i) => `[${i + 1}] ${t.replace(/[*_]/g, '')}`)
  return `${text}\n\n${md.join('\n')}`
}

export const ShiroPaste = Extension.create<PasteOptions>({
  name: 'shiroPaste',
  addOptions() {
    return { typography: () => false, lang: 'en', dashes: true }
  },
  addProseMirrorPlugins() {
    const opts = this.options
    return [
      new Plugin({
        key: pasteKey,
        props: {
          transformPastedHTML: (html) => cleanPastedHTML(html),
          transformPastedText(text, plain) {
            // Kruti Dev text with no font to tell it, in a Hindi book: its commonest words do.
            const font = !plain && opts.lang === 'hi' ? guessLegacy(text) : null
            return font ? legacyToUnicode(text, font) : text
          },
          clipboardTextParser(text, $context, plain, view) {
            // Shift held (paste as plain text): the text as it is, in paragraphs.
            if ($context.parent.type.spec.code) return null!
            if (plain || !looksLikeMarkdown(text))
              return !plain && (opts.lang === 'ja' || hasRuby(text))
                ? japaneseSlice(view.state.schema, text)
                : null!
            return markdownSlice(view.state.schema, paragraphPerLine(text)) ?? null!
          },
          transformPasted(slice) {
            return opts.typography?.()
              ? fixSlice(slice, opts.lang ?? 'en', {
                  dashes: opts.dashes !== false,
                  spelling: opts.spelling,
                })
              : slice
          },
          clipboardTextSerializer: (slice) => plainWithNotes(slice, opts.lang),
          // A passage dragged from the stash: its Markdown where it is dropped.
          handleDrop(view, event) {
            const md = event.dataTransfer?.getData(STASH_MIME)
            if (!md) return false
            event.preventDefault()
            const at = view.posAtCoords({ left: event.clientX, top: event.clientY })
            if (at) insertMarkdown(view, at.pos, md)
            return true
          },
        },
      }),
    ]
  },
})

/** Copies the selection as Markdown. */
export async function copyAsMarkdown(view: EditorView): Promise<boolean> {
  const md = selectionMarkdown(view.state)
  if (!md) return false
  try {
    await navigator.clipboard.writeText(md)
    return true
  } catch {
    return false
  }
}

/** The selection as HTML, for tests and for copying elsewhere. */
export function selectionHTML(view: EditorView): string {
  const div = document.createElement('div')
  div.append(
    DOMSerializer.fromSchema(view.state.schema).serializeFragment(
      view.state.selection.content().content,
    ),
  )
  return div.innerHTML
}
