// Print PDF source in Typst (handoff section 3). The engine runs where the app runs (Typst
// compiled to WebAssembly), so this module only writes the source: page size and margins from
// the trim and page count, running heads, chapter openings on right-hand pages, widow and orphan
// control, and notes.
import { langOf } from '../language'
import { regionOf } from '../spelling'
import type { Block, Book, IndexEntry, Run, Section } from './ast'
import { bookString } from './book'
import { openingLabel } from './design'
import { HINDI_BODY, HINDI_BOLD } from '../hindi/book'
import { hasDevanagari, hasJapanese, libraryFont, PRINT_JAPANESE } from './fonts'
import type { BookImages } from './images'
import { ornamentSvg } from './ornaments'
import { marginsFor, pageSize, type CompileSettings } from './presets'
import { chapterOpening, lastLetter, lines } from './runs'
import { screenParts, type ScreenPart } from './screens'
import { screenWords } from './screens-html'
import { familyOf, hasSmallCaps, type Design, type ElementStyle } from './styles'
import { typstImagePath, typstString as str, typstText } from './typst-text'
import { toVerticalTypst } from './typst-vertical'

export { typstImagePath, typstText }

/** The family name of the bundled book face. */
export const PRINT_FONT = 'EB Garamond'

/** Where a bundled ornament sits in the Typst project. */
export const typstOrnamentPath = (id: string) => `/ornaments/${id}.svg`

/**
 * The files a Typst source refers to, by their path in the Typst project: the book's images and
 * its style's ornament.
 */
export function typstFiles(
  images: BookImages | undefined,
  book?: Pick<Book, 'design'>,
): Record<string, Uint8Array> {
  const out: Record<string, Uint8Array> = {}
  for (const img of images?.values() ?? []) out[typstImagePath(img.name)] = img.data
  const o = book?.design?.ornament
  if (o && !('src' in o))
    out[typstOrnamentPath(o.id)] = new TextEncoder().encode(ornamentSvg(o, '#000000'))
  return out
}

/** Text settings for an element, as Typst `text()` arguments. */
function textArgs(d: Design, e: ElementStyle, size = true): string {
  const args = [`font: (${str(familyOf(d, e))}, ${str(PRINT_FONT)})`]
  if (size && e.size !== undefined) args.push(`size: ${e.size}em`)
  args.push(`style: ${e.italic ? '"italic"' : '"normal"'}`)
  args.push(`weight: ${e.bold ? '"bold"' : '"regular"'}`)
  if (e.tracking !== undefined) args.push(`tracking: ${e.tracking}em`)
  return args.join(', ')
}

/** Content in an element's case: capitals, small capitals (drawn when the font has none). */
function inCase(d: Design, e: ElementStyle, body: string): string {
  if (e.case === 'upper') return `#upper[${body}]`
  if (e.case === 'small-caps')
    return hasSmallCaps(familyOf(d, e))
      ? `#smallcaps[${body}]`
      : `#text(size: 0.8em, tracking: 0.04em)[#upper[${body}]]`
  return body
}

/** Content set as an element: its font, size, slant, weight, spacing and case. */
const styled = (d: Design, e: ElementStyle, body: string, size = true) =>
  `#text(${textArgs(d, e, size)})[${inCase(d, e, body)}]`

const typstAlign = (a: ElementStyle['align'], fallback = 'center') =>
  a === 'left' || a === 'right' || a === 'center' ? a : fallback

/**
 * Writes the book as a Typst document. `pages` is the page count of the last layout (or an
 * estimate), which sets the gutter KDP asks for. Images are referred to by `typstImagePath`;
 * `typstFiles` gives the files to compile with it.
 */
export function toTypst(
  book: Book,
  s: CompileSettings,
  pages: number,
  images: BookImages = new Map(),
): string {
  if (book.vertical) return toVerticalTypst(book, s, pages, images)
  const { meta } = book
  const lang = meta.language
  const region = regionOf(meta.tag)
  const m = marginsFor(s.trim, pages, s.bleed)
  const size = pageSize(s.trim, s.bleed)
  const bleed = s.bleed ? 0.125 : 0
  const leading = Math.max(0.3, s.leading - 0.65)
  const recto = s.recto
  const design = book.design
  const out: string[] = []
  // Dashes, dots and figures from a Latin face sit low and narrow among kana.
  const own = design && !libraryFont(design.fonts.body) ? `${str(design.fonts.body)}, ` : ''
  const japaneseFace = `(${own}${str(PRINT_JAPANESE)}, ${str(PRINT_FONT)},)`

  const runs = (rs: Run[], sec: Section): string =>
    rs
      .map((r) => {
        // Each call ends with a semicolon: without it, a "(" or ".word" that follows in the text
        // ("*f*(x)", "*example*.com") would be read as its arguments or a field, and the whole
        // book would fail to compile.
        if (r.br) return '#linebreak();'
        // An index mark: its page, for the index at the back.
        if (r.index) return `#metadata(${str(r.index)})<index-mark>`
        if (r.note) {
          if (book.notes === 'footnotes') {
            const note = sec.notes.find((n) => n.n === r.note)
            return note ? `#footnote[${runs(note.runs, sec)}];` : ''
          }
          return `#super[${r.note}];`
        }
        let t = r.code ? `#raw(${str(r.text)})` : typstText(r.text)
        if (!t) return ''
        if (r.ruby) t = `#ruby(${str(r.ruby)})[${t}]`
        else if (r.dots) t = `#dots(${str(r.text)})`
        const plain = !r.code
        if (r.em) t = `#emph[${t}]`
        if (r.strong) t = `#strong[${t}]`
        if (r.u) t = `#underline[${t}]`
        if (r.s) t = `#strike[${t}]`
        if (r.href) t = `#link(${str(r.href)})[${t}]`
        return plain && t === typstText(r.text) ? t : `${t};`
      })
      .join('')

  // A Japanese paragraph has its indent in the text.
  const ja = langOf(book.meta.language) === 'ja'
  const hi = langOf(book.meta.language) === 'hi'
  const para = (body: string, first: boolean) => {
    // A paragraph starting "1984." would read as a numbered list.
    const safe = body.replace(/^(\d+)\./, '$1\\.')
    return first || ja ? `#par(first-line-indent: 0pt)[${safe}]` : `#par[${safe}]`
  }

  const blocks = (bs: Block[], sec: Section, opening = false): string => {
    let open = opening
    return bs
      .map((b): string => {
        switch (b.t) {
          case 'p': {
            if (open) {
              open = false
              if (!ja && (s.dropCaps || s.smallCaps)) {
                const o = chapterOpening(b.runs)
                // A raised initial: it stands on the first line and rises above it.
                const letter = lastLetter(o.initial)
                const initial = s.dropCaps
                  ? `${typstText(o.initial.slice(0, o.initial.length - letter.length))}#text(${design ? `font: (${str(design.fonts.heading)}, ${str(PRINT_FONT)}), ` : ''}size: 2.8em, top-edge: "baseline", bottom-edge: "baseline")[${typstText(letter)}];`
                  : typstText(o.initial)
                const lead = !s.smallCaps
                  ? runs(o.lead, sec)
                  : design
                    ? `${styled(design, design.elements.opening, runs(o.lead, sec), false)};`
                    : `#smallcaps[${runs(o.lead, sec)}];`
                return `${s.dropCaps ? '#v(1.2em)\n' : ''}${para(`${initial}${lead}${runs(o.rest, sec)}`, true)}`
              }
            }
            open = false
            return para(runs(b.runs, sec), !!b.first)
          }
          case 'h':
            return `#heading(level: ${Math.min(6, b.level + 1)}, outlined: false)[${runs(b.runs, sec)}]`
          case 'break': {
            const o = design?.ornament
            if (design && o) {
              const b = design.elements.break
              const at = `above: ${b.above ?? 1}em, below: ${b.below ?? 1}em`
              const path =
                'src' in o
                  ? images.has(o.src)
                    ? typstImagePath(images.get(o.src)!.name)
                    : null
                  : typstOrnamentPath(o.id)
              if (path)
                return `#align(${typstAlign(b.align)}, block(${at})[#image(${str(path)}, height: ${(0.8 * (b.size ?? 1)).toFixed(2)}em)])`
            }
            if (design && s.sceneBreak.trim()) {
              const b = design.elements.break
              return `#align(${typstAlign(b.align)}, block(above: ${b.above ?? 1}em, below: ${b.below ?? 1}em)[${styled(design, b, typstText(s.sceneBreak))}])`
            }
            return s.sceneBreak.trim()
              ? `#align(center, block(above: 1em, below: 1em)[${typstText(s.sceneBreak)}])`
              : '#v(1em)'
          }
          case 'quote': {
            const q = design ? `#set text(${textArgs(design, design.elements.quote)})\n` : ''
            return `#pad(left: 1.5em, right: 1.5em)[\n${q}${blocks(b.blocks, sec)}${b.by ? `\n\n#align(right)[#emph[— ${runs(b.by, sec)}]]` : ''}\n]`
          }
          case 'callout': {
            const edge = b.kind === 'warning' ? '3pt + luma(0)' : '2pt + luma(90)'
            return `#block(width: 100%, above: 1.2em, below: 1.2em, inset: (x: 0.9em, y: 0.7em), fill: luma(246), stroke: (left: ${edge}, rest: 0.5pt + luma(160)), radius: 2pt)[\n#set par(first-line-indent: 0pt, justify: false)\n${b.title ? `#strong[${runs(b.title, sec)}]\n\n` : ''}${blocks(b.blocks, sec)}\n]`
          }
          case 'verse': {
            // Each line its own paragraph, so a line too long for the page wraps under itself.
            const stanzas = b.blocks.map((x) =>
              x.t === 'p'
                ? lines(x.runs)
                    .map((l) => `#par[${runs(l, sec).replace(/^(\d+)\./, '$1\\.')}]`)
                    .join('\n')
                : blocks([x], sec),
            )
            return `#pad(left: 2em)[\n#set par(first-line-indent: 0pt, justify: false, hanging-indent: 1.5em, spacing: ${leading.toFixed(2)}em)\n#set text(hyphenate: false)\n${stanzas.join('\n#v(1em)\n')}\n]`
          }
          case 'script': {
            // In the book's own type: headings and names in small capitals, speech indented.
            const sc = (r: string) => `#smallcaps[${r}]`
            // A play: speech runs the full measure, directions are in italics, acts are centred.
            const stage = !!b.style
            const pad = stage ? '0%' : '15%'
            const els = b.els
              .filter((e) => e.role !== 'break')
              .map((e) => {
                const r = runs(e.runs, sec)
                switch (e.role) {
                  case 'heading':
                    return `#block(above: 1.4em, below: 0.9em)[${stage ? `#align(center)[${sc(r)}]` : sc(r)}]`
                  case 'character':
                    return `#block(above: 0.9em, below: 0.3em)[#align(center)[${sc(r)}]]`
                  case 'parenthetical':
                    return `#block(above: 0.3em, below: 0.3em)[#align(center)[#emph[${r}]]]`
                  case 'dialogue':
                    return `#block(above: 0.3em, below: 0.9em)[#pad(x: ${pad})[${r}]]`
                  case 'lyric':
                    return `#block(above: 0.3em, below: 0.9em)[#pad(x: ${pad})[#emph[${r}]]]`
                  case 'transition':
                    return `#block(above: 0.9em, below: 0.9em)[#align(right)[${sc(r)}]]`
                  case 'centered':
                    return `#block(above: 0.9em, below: 0.9em)[#align(center)[${r}]]`
                  default:
                    return `#block(above: 0.9em, below: 0.9em)[${stage && e.role === 'action' ? `#emph[${r}]` : r}]`
                }
              })
            return `#block(above: 1.4em, below: 1.4em)[\n#set par(first-line-indent: 0pt, justify: false)\n${els.join('\n')}\n]`
          }
          case 'letter':
            return `#block(above: 1.4em, below: 1.4em)[#pad(x: 1.5em)[\n#set par(first-line-indent: 0pt, justify: false, spacing: 0.9em)\n${blocks(b.blocks, sec)}\n]]`
          case 'texts': {
            // The conversation's look, in print as a shape: green chats are squarer, cards rounder.
            const radius = b.style === 'green' ? '0.3em' : b.style === 'cards' ? '0.9em' : '0.7em'
            const msgs = b.messages.map((m) => {
              const bubble = m.me ? 'fill: luma(225)' : 'stroke: 0.5pt + luma(110)'
              const sender =
                m.head && m.from && !m.me
                  ? `#par[#text(size: 0.75em, tracking: 0.04em)[${typstText(m.from)}]]\n`
                  : ''
              return `${sender}#align(${m.me ? 'right' : 'left'})[#pad(${m.me ? 'left' : 'right'}: 25%)[#box(${bubble}, inset: (x: 0.7em, y: 0.4em), radius: ${radius})[#set align(left)\n${runs(m.runs, sec)}]]]`
            })
            return `#block(width: 100%, above: 1.2em, below: 1.2em)[\n#set par(first-line-indent: 0pt, justify: false, spacing: 0.35em)\n#set text(size: 0.9em)\n${msgs.join('\n\n')}\n]`
          }
          case 'screen':
            return screenTypst(
              screenParts(b.kind, b.app, b.fields, screenWords(book.meta.language)),
              b.kind,
              (rs) => runs(rs, sec),
              (src) => (images.has(src) ? str(typstImagePath(images.get(src)!.name)) : null),
            )
          case 'table': {
            const cols = Math.max(1, b.head.length, ...b.rows.map((r) => r.length))
            const pad = (r: Run[][]) => [...r, ...Array.from({ length: cols - r.length }, () => [])]
            const align = Array.from({ length: cols }, (_x, i) => b.align[i] ?? 'left')
            const head = b.head.length
              ? `table.header(${pad(b.head)
                  .map((c) => `[#strong[${runs(c, sec)}]]`)
                  .join(', ')}), `
              : ''
            const body = b.rows.flatMap((r) => pad(r).map((c) => `[${runs(c, sec)}]`)).join(', ')
            return `#block(above: 1.2em, below: 1.2em)[\n#set par(first-line-indent: 0pt, justify: false)\n#set text(size: 0.9em)\n#align(center)[#table(columns: ${cols}, align: (${align.join(', ')},), stroke: 0.5pt + luma(110), inset: 0.45em, ${head}${body})]\n]`
          }
          case 'list':
            return `#${b.ordered ? 'enum' : 'list'}(${b.ordered && b.start !== undefined ? `start: ${b.start}, ` : ''}${b.items.map((i) => `[${blocks(i, sec)}]`).join(', ')})`
          case 'center': {
            const sz =
              { title: '2.2em', subtitle: '1.25em', large: '1.3em', small: '0.85em' }[
                b.size ?? 'large'
              ] ?? '1em'
            const body = runs(b.runs, sec)
            return `#align(center)[#text(size: ${b.size ? sz : '1em'})[${b.size === 'subtitle' ? `#emph[${body}]` : body}]]`
          }
          case 'space':
            return `#v(${(b.lines * s.leading).toFixed(2)}em)`
          case 'image': {
            const img = images.get(b.src)
            if (!img) return ''
            const path = str(typstImagePath(img.name))
            const cap = b.caption.length ? `[${runs(b.caption, sec)}]` : ''
            const caption = cap ? `, caption: ${cap}` : ''
            const alt = str(b.alt)
            if (b.spread) return spread(path, alt, cap)
            // A page of its own: as large as the page takes once the caption is set under it.
            if (b.page)
              return `#pagebreak(weak: true)
#layout(size => {
  let gap = ${cap ? `measure(block(width: size.width, text(size: 0.85em, style: "italic", ${cap}))).height + 14pt` : '0pt'}
  let h = calc.min(size.height - gap, size.width * ${(img.height / img.width).toFixed(4)})
  align(center + horizon, figure(image(${path}, height: h, alt: ${alt}), supplement: none, numbering: none${caption}))
})
#pagebreak(weak: true)`
            return `#figure(image(${path}, width: ${b.width ?? 100}%, alt: ${str(b.alt)}), supplement: none, numbering: none${caption})`
          }
        }
      })
      .join('\n\n')
  }

  /**
   * Across two facing pages: the image covers both, edge to edge, from a left-hand page; each page
   * shows its half. The caption sits at the foot of the right-hand page.
   */
  const spread = (path: string, alt: string, cap: string) => {
    const w = `${size.w}in`
    const h = `${size.h}in`
    const img = `image(${path}, width: ${size.w * 2}in, height: ${h}, fit: "cover", alt: ${alt})`
    // Each half is placed from the page's corner, over the margins: the outside one on the left.
    const half = (left: number, dx: string, extra = '') =>
      `#metadata("spread") <spread>\n#place(top + left, dx: -${left.toFixed(3)}in, dy: -${(m.top + bleed).toFixed(3)}in, box(width: ${w}, height: ${h}, clip: true)[#place(top + left, dx: ${dx}, ${img})${extra}])`
    const caption = cap
      ? `#place(bottom + right, dx: -${m.outside}in, dy: -${(m.bottom / 2).toFixed(3)}in, block(fill: white, inset: 5pt, text(size: 0.8em, style: "italic", ${cap})))`
      : ''
    return [
      '#pagebreak(to: "even", weak: true)',
      half(m.outside + bleed, '0pt'),
      '#pagebreak()',
      half(m.inside, `-${w}`, caption),
      '#pagebreak()',
    ].join('\n')
  }

  /** The image above a chapter's heading. */
  const headImage = (sec: Section) => {
    const img = sec.image && images.get(sec.image.src)
    if (!sec.image || !img) return ''
    return `#align(center, image(${str(typstImagePath(img.name))}, width: ${sec.image.width ?? 100}%, alt: ${str(sec.image.alt)}))\n#v(1.6em)`
  }

  const endnotes = (sec: Section, notes: { n: number; runs: Run[] }[]) =>
    notes.length
      ? `#block(above: 2em)[#set text(size: 0.88em)\n#set par(first-line-indent: 0pt)\n${notes
          .map((n) => `${n.n}.#h(0.5em)${runs(n.runs, sec)}`)
          .join('\n\n')}]`
      : ''

  /**
   * The index: two columns, a letter over each group, each term with the pages its marks fall on
   * (each page once, linked to the mark). The pages are read from the laid-out book.
   */
  const indexSection = (sec: Section) => {
    const term = (rs: Run[]) => runs(rs, sec)
    const see = (e: IndexEntry) =>
      e.see.length
        ? `${e.key ? '; ' : ', '}#emph[${typstText(bookString(lang, e.key ? 'seeAlso' : 'see'))}] ${e.see.map(term).join('; ')}`
        : ''
    const entry = (e: IndexEntry) =>
      [
        `#par[${term(e.term)}${e.key ? `#index-pages(${str(e.key)})` : ''}${see(e)}]`,
        ...e.subs.map((x) => `#pad(left: 1em)[#par[${term(x.term)}#index-pages(${str(x.key)})]]`),
      ].join('\n')
    const groups = (sec.index ?? []).map((g) =>
      [
        g.letter
          ? `#block(above: 1.1em, below: 0.5em, sticky: true)[#strong[${typstText(g.letter)}]]`
          : '',
        ...g.entries.map(entry),
      ]
        .filter(Boolean)
        .join('\n'),
    )
    return [
      '#pagebreak(weak: true)',
      '#metadata("start") <chapter-start>',
      '#v(10%)',
      `#heading(level: 1, outlined: true)[${typstText(sec.title ?? '')}]`,
      // Each page once, in order, linked to the first mark on it.
      `#context {
  let pages = (:)
  for m in query(<index-mark>) {
    let p = counter(page).at(m.location()).first()
    let have = pages.at(m.value, default: ())
    if not have.any(x => x.at(0) == p) { have.push((p, m.location())) }
    pages.insert(m.value, have)
  }
  let index-pages(k) = {
    let have = pages.at(k, default: ())
    if have.len() > 0 [, #have.map(x => link(x.at(1), str(x.at(0)))).join(", ")]
  }
  set text(size: 0.88em)
  set par(first-line-indent: 0pt, justify: false, hanging-indent: 1.5em, spacing: 0.4em)
  columns(2, gutter: 1.5em)[
${groups.join('\n\n')}
  ]
}`,
      '#metadata("end") <chapter-end>',
    ].join('\n')
  }

  /** A chapter or part opening in the book's style: image, ornament, number, rule and title. */
  const designedHeading = (sec: Section, d: Design, start: boolean): string => {
    const part = sec.kind === 'part'
    const label = openingLabel(sec, d)
    const el = part ? d.elements.part : d.elements.title
    const lab = part ? d.elements.part : d.elements.label
    const img = sec.image && images.get(sec.image.src)
    const band = !part && d.opening.band && img
    const head: string[] = []
    if (band)
      head.push(
        `#block(width: 100%, height: 24%, clip: true, image(${str(typstImagePath(img.name))}, width: 100%, height: 100%, fit: "cover", alt: ${str(sec.image!.alt)}))`,
        '#v(1.2em)',
      )
    else {
      head.push(part ? '#v(30%)' : img ? '#v(6%)' : `#v(${Math.round(d.opening.drop * 100)}%)`)
      if (img) head.push(headImage(sec))
    }
    const o = d.ornament
    if (!part && d.opening.ornament && o && !('src' in o))
      head.push(
        `#align(center, block(below: 0.9em)[#image(${str(typstOrnamentPath(o.id))}, height: 1.2em)])`,
      )
    // The heading the contents and the PDF's bookmarks list: the title, else the number.
    const titled = !!sec.title
    const headingText = typstText(sec.title ?? label ?? sec.label ?? '')
    const headingEl = titled ? el : lab
    if (titled && label)
      head.push(
        `#align(${typstAlign(lab.align)}, block(below: ${lab.below ?? 0.4}em)[${styled(d, lab, typstText(label))}])`,
      )
    if (!part && d.opening.rule && titled && label)
      head.push(
        `#align(center, block(below: ${lab.below ?? 0.6}em, line(length: 3em, stroke: 0.5pt)))`,
      )
    head.push(
      `#[#show heading.where(level: 1): it => align(${typstAlign(headingEl.align)}, block(above: 0pt, below: ${headingEl.below ?? 2}em, text(${textArgs(d, headingEl)})[${inCase(d, headingEl, '#it.body')}]))\n#heading(level: 1, outlined: true, bookmarked: true)[${headingText}]]`,
    )
    const notes = book.notes === 'chapter' ? endnotes(sec, sec.notes) : ''
    return [
      `#pagebreak(to: ${recto || start ? '"odd"' : 'none'}, weak: true)`,
      start ? '#counter(page).update(1)\n#metadata("body") <body-start>' : '',
      '#metadata("start") <chapter-start>',
      part ? '#metadata("part") <part-start>' : '',
      '#counter(footnote).update(0)',
      ...head,
      blocks(sec.blocks, sec, sec.kind === 'chapter'),
      notes,
      '#metadata("end") <chapter-end>',
    ]
      .filter(Boolean)
      .join('\n')
  }

  out.push(`// Compiled by Shiro. Edit the book in Shiro; this file is rewritten on every compile.
#set document(title: ${str(meta.title)}${meta.author ? `, author: ${str(meta.author)}` : ''})
#let book-title = ${str(meta.title)}
#let book-author = ${str(meta.author)}
#let is-blank(p) = {
  let ends = query(<chapter-end>).map(x => x.location().page())
  let starts = query(<chapter-start>).map(x => x.location().page())
  ends.any(e => e == p - 1) and starts.any(s => s == p + 1)
}
#let is-spread(p) = query(<spread>).any(x => x.location().page() == p)
#let in-body(p) = {
  let b = query(<body-start>)
  b.len() > 0 and p >= b.first().location().page()
}
#set page(
  width: ${size.w}in,
  height: ${size.h}in,
  binding: left,
  margin: (inside: ${m.inside}in, outside: ${(m.outside + bleed).toFixed(3)}in, top: ${(m.top + bleed).toFixed(3)}in, bottom: ${(m.bottom + bleed).toFixed(3)}in),
  header: context {
    let p = here().page()
    let starts = query(<chapter-start>).map(x => x.location().page())
    if ${s.headers ? 'true' : 'false'} and in-body(p) and not starts.contains(p) and not is-blank(p) and not is-spread(p) {
      set text(size: 0.72em${hi ? '' : ', tracking: 0.08em'})
      if calc.even(p) { align(left, upper(book-author)) } else { align(right, upper(book-title)) }
    }
  },
  footer: context {
    let p = here().page()
    let parts = query(<part-start>).map(x => x.location().page())
    if in-body(p) and not is-blank(p) and not parts.contains(p) and not is-spread(p) {
      set text(size: 0.8em)
      align(center, counter(page).display("1"))
    }
  },
)
#set text(font: ${ja ? japaneseFace : hi && !design ? `(${str(HINDI_BODY)}, ${str(PRINT_FONT)})` : design ? `(${str(design.fonts.body)}, ${str(PRINT_FONT)})` : `(${str(PRINT_FONT)})`}, size: ${(s.fontSize * (design?.elements.body.size ?? 1)).toFixed(2)}pt, lang: ${str(lang)}, region: ${str(region)}, hyphenate: ${!hi}, costs: (widow: 1000%, orphan: 1000%))
#set par(justify: ${design && design.elements.body.align && design.elements.body.align !== 'justify' ? 'false' : 'true'}, leading: ${leading.toFixed(2)}em, spacing: ${leading.toFixed(2)}em, first-line-indent: (amount: ${design?.elements.body.indent ?? 1.2}em, all: true))
${
  ja
    ? `#let ruby(reading, body) = context {
  let r = text(size: 0.5em, reading)
  box(width: calc.max(measure(body).width, measure(r).width), {
    place(top + center, dy: -0.62em, r)
    align(center, body)
  })
}
#let dots(words) = for c in words.clusters() { ruby("・", c) }
`
    : ''
}${
    hasDevanagari(book)
      ? // A face without its bold or its italic borrows another's.
        (
          [
            ['strong', 'bold', HINDI_BOLD],
            ['emph', 'italic', HINDI_BODY],
          ] as const
        )
          .filter(([, face]) => {
            const f = libraryFont(hi ? (design?.fonts.body ?? HINDI_BODY) : HINDI_BODY)
            return f && !(f.script === 'hi' && f.files[face])
          })
          .map(
            ([mark, , font]) =>
              `#show ${mark}: it => { show regex("[\\p{Devanagari}\\u{200c}\\u{200d} ]+"): set text(font: ${str(font)}); it }\n`,
          )
          .join('')
      : ''
  }#set footnote.entry(separator: line(length: 25%, stroke: 0.4pt))
#show footnote.entry: set text(size: 0.85em)
#show heading: set text(weight: "regular")
#show figure: set block(above: 1.4em, below: 1.4em)
#show figure.caption: set text(size: 0.85em, style: "italic")
#show figure.caption: set par(first-line-indent: 0pt, justify: false)
#show heading.where(level: 1): it => align(center, block(above: 0pt, below: 2.4em, text(size: 1.5em, it.body)))
${
  design
    ? `#show heading.where(level: 2): it => align(${typstAlign(design.elements.subhead.align)}, block(above: 1.6em, below: 1em, text(${textArgs(design, design.elements.subhead)})[${inCase(design, design.elements.subhead, '#it.body')}]))`
    : '#show heading.where(level: 2): it => align(center, block(above: 1.6em, below: 1em, text(size: 1.15em, it.body)))'
}
#show outline.entry.where(level: 1): set block(above: 0.8em)
`)

  let bodyStarted = false
  for (const [i, sec] of book.sections.entries()) {
    const first = i === 0
    switch (sec.kind) {
      case 'title':
        out.push(`${first ? '' : '#pagebreak(weak: true)\n'}${blocks(sec.blocks, sec)}`)
        break
      case 'copyright':
        out.push(
          `#pagebreak(to: "even", weak: true)\n#align(bottom)[\n#set text(size: 0.8em)\n#set par(justify: false, spacing: 0.8em)\n${blocks(
            sec.blocks.filter((b) => b.t !== 'space'),
            sec,
          )}\n]`,
        )
        break
      case 'dedication':
      case 'epigraph':
        out.push(`#pagebreak(to: "odd", weak: true)\n${blocks(sec.blocks, sec)}`)
        break
      case 'toc':
        out.push(
          `#pagebreak(to: ${sec.role === 'front' && recto ? '"odd"' : 'none'}, weak: true)\n#metadata("start") <chapter-start>\n#v(10%)\n#align(center, text(size: 1.5em)[${typstText(sec.title ?? bookString(lang, 'contents'))}])\n#v(2em)\n#outline(title: none, depth: 1)\n#metadata("end") <chapter-end>`,
        )
        break
      case 'part':
      case 'chapter': {
        if (design) {
          out.push(designedHeading(sec, design, !bodyStarted))
          bodyStarted = true
          break
        }
        const start = !bodyStarted
        bodyStarted = true
        const heading = sec.title ?? sec.label ?? ''
        const label =
          sec.title && sec.label
            ? `#align(center, text(size: 0.95em${hi ? '' : ', tracking: 0.06em'})[${typstText(sec.label)}])\n#v(0.6em)\n`
            : ''
        const notes = book.notes === 'chapter' ? endnotes(sec, sec.notes) : ''
        out.push(
          [
            `#pagebreak(to: ${recto || start ? '"odd"' : 'none'}, weak: true)`,
            start ? '#counter(page).update(1)\n#metadata("body") <body-start>' : '',
            '#metadata("start") <chapter-start>',
            sec.kind === 'part' ? '#metadata("part") <part-start>' : '',
            '#counter(footnote).update(0)',
            sec.kind === 'part'
              ? '#v(30%)'
              : sec.image && images.has(sec.image.src)
                ? '#v(6%)'
                : '#v(18%)',
            headImage(sec),
            `${label}#heading(level: 1, outlined: true, bookmarked: true)[${typstText(heading)}]`,
            blocks(sec.blocks, sec, sec.kind === 'chapter'),
            notes,
            '#metadata("end") <chapter-end>',
          ]
            .filter(Boolean)
            .join('\n'),
        )
        break
      }
      case 'notes': {
        const all = book.sections.flatMap((x) => x.notes)
        out.push(
          `#pagebreak(weak: true)\n#metadata("start") <chapter-start>\n#v(10%)\n#heading(level: 1, outlined: true)[${typstText(sec.title ?? '')}]\n${endnotes(sec, all)}\n#metadata("end") <chapter-end>`,
        )
        break
      }
      case 'index':
        out.push(indexSection(sec))
        break
      default:
        out.push(
          `#pagebreak(weak: true)\n#metadata("start") <chapter-start>\n#v(10%)\n#heading(level: 1, outlined: true)[${typstText(sec.title ?? '')}]\n${blocks(sec.blocks, sec)}\n#metadata("end") <chapter-end>`,
        )
    }
  }
  const source = `${out.join('\n\n')}\n`
  // Letters of another script come from its own face: the others have no sign for them.
  const more = [
    ...(hasDevanagari(book) ? [HINDI_BODY] : []),
    ...(hasJapanese(book) ? [PRINT_JAPANESE] : []),
  ]
  return more.length
    ? source.replaceAll(`${str(PRINT_FONT)})`, `${[PRINT_FONT, ...more].map(str).join(', ')})`)
    : source
}

/** Pages in a PDF, counted from its page objects. */
export function pdfPageCount(pdf: Uint8Array): number {
  const text = new TextDecoder('latin1').decode(pdf)
  return (text.match(/\/Type\s*\/Page(?![a-zA-Z])/g) ?? []).length
}

/** A five-pointed star as a Typst polygon, `size` across, filled or outlined. */
function typstStar(filled: boolean, size = 0.9): string {
  const pts: string[] = []
  for (let i = 0; i < 10; i++) {
    const r = (i % 2 ? 0.2 : 0.5) * size
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    pts.push(
      `(${(size / 2 + r * Math.cos(a)).toFixed(3)}em, ${(size / 2 + r * Math.sin(a)).toFixed(3)}em)`,
    )
  }
  const look = filled ? 'fill: luma(40)' : 'stroke: 0.5pt + luma(110)'
  return `#box(baseline: 15%, polygon(${look}, ${pts.join(', ')}))`
}

/**
 * A story screen for print (screens.ts): a grey card drawn like the app, in the book's type, black
 * ink only. It stays on one page when it fits.
 */
export function screenTypst(
  parts: ScreenPart[],
  kind: string,
  runs: (rs: Run[]) => string,
  img: (src: string) => string | null,
): string {
  const small = (body: string) => `#text(size: 0.8em, fill: luma(90))[${body}]`
  // Kindle-proof symbols are not in every print font: hearts are left to the words beside them.
  const clean = (rs: Run[]) => rs.filter((r) => r.text.trim() !== '♥')
  const text = (p: Extract<ScreenPart, { p: 'text' }>): string => {
    const r = runs(clean(p.runs))
    switch (p.cls) {
      case 'app':
      case 'kicker':
        return `#par[#text(size: 0.72em, tracking: 0.08em, weight: "bold", fill: luma(70))[#upper[${r}]]]`
      case 'title':
        return `#par[#text(size: 1.1em, weight: "bold")[${r}]]`
      case 'headline':
        return `#par[#text(size: 1.45em, weight: "bold")[${r}]]`
      case 'lead':
        return `#par[#emph[${r}]]`
      case 'small':
        return `#par[${small(r)}]`
      case 'query':
        return `#block(width: 100%, stroke: 0.5pt + luma(140), radius: 1em, inset: (x: 0.8em, y: 0.35em))[${r}]`
      case 'clock':
        return `#align(center)[#text(size: 2.4em)[${r}]]`
      case 'name':
        return `#par[#strong[${r}]]`
      case 'link':
        return `#par[#underline[${r}]]`
      case 'big':
        return `#par[#text(size: 1.15em)[${r}]]`
      default:
        return `#par[${r}]`
    }
  }
  const part = (p: ScreenPart): string => {
    switch (p.p) {
      case 'head': {
        const av = p.initial
          ? `circle(radius: 0.95em, fill: luma(70), inset: 0pt)[#set align(center + horizon)\n#text(fill: white, weight: "bold", size: 0.9em)[${typstText(p.initial)}]]`
          : '[]'
        const who = `[#strong[${runs(p.title)}]${p.sub ? ` \\ ${small(runs(p.sub))}` : ''}]`
        const app = p.app
          ? `[#text(size: 0.7em, tracking: 0.08em, weight: "bold", fill: luma(70))[#upper[${typstText(p.app)}]]]`
          : '[]'
        return `#grid(columns: (auto, 1fr, auto), column-gutter: 0.55em, align: horizon, ${av}, ${who}, ${app})`
      }
      case 'photo': {
        const path = p.src ? img(p.src) : null
        const over = p.over
          ? `#text(size: 1.3em, weight: "bold")[${runs(p.over.title)}]${p.over.sub ? ` \\ #text(size: 0.85em)[${runs(p.over.sub)}]` : ''}`
          : ''
        if (path && over)
          return `#block(width: 100%, radius: 6pt, clip: true)[#image(${path}, width: 100%, alt: ${str(p.alt)})#place(bottom + left, block(width: 100%, fill: rgb(0, 0, 0, 60%), inset: (x: 0.8em, y: 0.6em))[#set text(fill: white)\n${over}])]`
        if (path)
          return `#block(width: 100%, radius: 4pt, clip: true)[#image(${path}, width: 100%, alt: ${str(p.alt)})]`
        return `#block(width: 100%, inset: (x: 1em, y: ${over ? '2.4em' : '1.3em'}), stroke: (thickness: 0.5pt, paint: luma(140), dash: "dashed"), radius: 4pt)[#align(center)[#emph[${typstText(p.alt)}]]${over ? `\n#v(1.2em)\n${over}` : ''}]`
      }
      case 'text':
        return text(p)
      case 'meta':
        return `#par[${small(p.items.map((i) => runs(clean(i))).join(' · '))}]`
      case 'rows':
        return `#grid(columns: (auto, 1fr), column-gutter: 0.7em, row-gutter: 0.3em, ${p.rows
          .map((r) => `[${small(typstText(r.label))}], [${runs(r.runs)}]`)
          .join(', ')})`
      case 'chips':
        return `#par[${p.items
          .map(
            (i) =>
              `#box(stroke: 0.5pt + luma(110), radius: 1em, inset: (x: 0.6em, y: 0.2em))[#text(size: 0.85em)[${typstText(i)}]]`,
          )
          .join('#h(0.3em)')}]`
      case 'stars':
        return `#par[${Array.from({ length: 5 }, (_x, i) => typstStar(i < p.n)).join('#h(0.15em)')}]`
      case 'rule':
        return '#line(length: 100%, stroke: 0.5pt + luma(170))'
      case 'item': {
        const inner = p.parts.map(part).join('\n')
        switch (p.cls) {
          case 'prompt':
          case 'note':
            return `#block(width: 100%, fill: luma(232), radius: 6pt, inset: (x: 0.7em, y: 0.55em))[${inner}]`
          case 'post':
            return `#pad(left: ${(p.depth ?? 0) * 1.2}em)[#block(stroke: (left: 0.5pt + luma(150)), inset: (left: 0.6em, y: 0.1em))[${inner}]]`
          default:
            return `#block(above: 0.6em)[${inner}]`
        }
      }
    }
  }
  const pad = kind === 'profile' ? '(x: 0.8em, y: 0.8em)' : '(x: 0.9em, y: 0.75em)'
  return `#block(width: 100%, breakable: false, above: 1.2em, below: 1.2em, inset: ${pad}, fill: luma(246), stroke: 0.5pt + luma(170), radius: 8pt)[\n#set par(first-line-indent: 0pt, justify: false, spacing: 0.5em)\n#set text(size: 0.9em, hyphenate: false)\n${parts.map(part).join('\n')}\n]`
}
