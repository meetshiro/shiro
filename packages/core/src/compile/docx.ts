// Word output with the docx library (handoff section 3): standard manuscript format for agents
// and editors (Times 12 pt, double spaced, one-inch margins, "Name / TITLE / page" heads), or a
// book layout at the trim size. Footnotes are real Word footnotes.
import { langOf, LOCALE_TAGS, type Language } from '../language'
import { uprightPieces } from '../japanese/book'
import { GENKO, gridLines, gridPages } from '../japanese/genko'
import type { Block, Book, Run, Section } from './ast'
import type { BookImages } from './images'
import { pageSize, type CompileSettings } from './presets'
import { lines } from './runs'
import { screenParts, screenPlainLines, type ScreenPart } from './screens'
import { screenName, screenWords } from './screens-html'
import { PRINT_FONT } from './typst'
import { surnameOf } from '../pennames'
import { openingLabel } from './design'
import { familyOf, type ElementStyle } from './styles'

const TWIP = 1440

/** Writes the book as a .docx file's bytes. */

/**
 * The first page of a manuscript, in the book's language: "about 80,000 words", "by {author}".
 * Japanese puts no spaces between the words and the number.
 */
const MANUSCRIPT_WORDS: Record<Language, { count: string; by: string }> = {
  en: { count: 'about {n} words', by: 'by {author}' },
  fr: { count: 'environ {n} mots', by: 'par {author}' },
  de: { count: 'ca. {n} Wörter', by: 'von {author}' },
  es: { count: 'unas {n} palabras', by: 'de {author}' },
  hi: { count: 'लगभग {n} शब्द', by: '{author} द्वारा' },
  // Japanese counts sheets of 400-character paper, exactly: prizes set their length in them.
  ja: { count: '400字詰原稿用紙換算{n}枚', by: '{author}' },
}

/**
 * Word sets Devanagari with the run's complex-script font and Japanese with its East Asian font, and
 * checks their spelling by the matching language slot. The book's Latin fonts have neither script,
 * so those slots get a font that ships with Word: Mangal for Hindi, Yu Mincho for Japanese.
 */
const SCRIPT_FONTS: Partial<Record<Language, { cs?: string; eastAsia?: string }>> = {
  hi: { cs: 'Mangal' },
  ja: { eastAsia: 'Yu Mincho' },
}
const fontFor = (latin: string, language: string) => {
  const f = SCRIPT_FONTS[langOf(language)]
  return f
    ? { ascii: latin, hAnsi: latin, cs: f.cs ?? latin, eastAsia: f.eastAsia ?? latin }
    : latin
}
const languageFor = (language: string, tag: string) => {
  const lang = langOf(language)
  return lang === 'ja'
    ? { value: tag, eastAsia: tag }
    : lang === 'hi'
      ? { value: tag, bidirectional: tag }
      : { value: tag }
}

function wordCountLine(language: string, n: number): string {
  const lang = langOf(language)
  return MANUSCRIPT_WORDS[lang].count.replace('{n}', n.toLocaleString(LOCALE_TAGS[lang]))
}

export async function toDocx(
  book: Book,
  s: CompileSettings,
  images: BookImages = new Map(),
): Promise<Uint8Array> {
  const d = await import('docx')
  const ms = s.manuscript
  const ja = langOf(book.meta.language) === 'ja'
  const vertical = !!book.vertical
  /** A Japanese manuscript: a grid of characters and lines, as each prize asks for. */
  const grid =
    ms && ja && s.grid && s.grid.chars > 0 && s.grid.lines > 0 ? sheet(s.grid, vertical) : null
  const page = grid
    ? grid.page
    : ms
      ? book.meta.language === 'en'
        ? { w: 8.5, h: 11 }
        : // A4 outside English.
          { w: 8.27, h: 11.69 }
      : pageSize(s.trim, false)
  const margin = grid
    ? grid.margin
    : ms
      ? { top: TWIP, bottom: TWIP, left: TWIP, right: TWIP }
      : { top: 0.75 * TWIP, bottom: 0.75 * TWIP, left: 0.875 * TWIP, right: 0.625 * TWIP }
  /** The text area, in pixels at 96 to the inch, as Word sizes images. */
  const area = {
    w: ((page.w * TWIP - margin.left - margin.right) / TWIP) * 96,
    h: ((page.h * TWIP - margin.top - margin.bottom) / TWIP) * 96,
  }
  const design = ms ? undefined : book.design
  const font = ms ? 'Times New Roman' : design ? design.fonts.body : PRINT_FONT
  const headingFont = design ? design.fonts.heading : font
  const size = grid ? grid.size : Math.round((ms ? 12 : s.fontSize) * 2)
  const line = grid ? grid.pitch : Math.round(240 * (ms ? 2 : s.leading))
  const indent = ms ? 0.5 * TWIP : 0.3 * TWIP
  const footnotes: Record<number, { children: InstanceType<typeof d.Paragraph>[] }> = {}
  let footId = 0
  let revision = 0
  const stamp = new Date().toISOString()

  const runs = (
    rs: Run[],
    sec: Section,
    extra: { italics?: boolean; bold?: boolean; smallCaps?: boolean; size?: number } = {},
  ) => {
    const out: (
      | InstanceType<typeof d.TextRun>
      | InstanceType<typeof d.FootnoteReferenceRun>
      | InstanceType<typeof d.ExternalHyperlink>
      | InstanceType<typeof d.CommentRangeStart>
      | InstanceType<typeof d.CommentRangeEnd>
      | InstanceType<typeof d.InsertedTextRun>
      | InstanceType<typeof d.DeletedTextRun>
    )[] = []
    for (const r of rs) {
      // Tracked changes and comments, for an editor in Word.
      if (r.commentStart !== undefined) {
        out.push(new d.CommentRangeStart(r.commentStart))
        continue
      }
      if (r.commentEnd !== undefined) {
        out.push(new d.CommentRangeEnd(r.commentEnd))
        out.push(new d.TextRun({ children: [new d.CommentReference(r.commentEnd)] }))
        continue
      }
      if (r.br) {
        out.push(new d.TextRun({ text: '', break: 1 }))
        continue
      }
      if (r.note) {
        if (book.notes === 'footnotes') {
          const note = sec.notes.find((n) => n.n === r.note)
          if (!note) continue
          const id = ++footId
          footnotes[id] = { children: [new d.Paragraph({ children: runs(note.runs, sec) })] }
          out.push(new d.FootnoteReferenceRun(id))
        } else out.push(new d.TextRun({ text: String(r.note), superScript: true }))
        continue
      }
      if (r.ruby && !r.ins && !r.del) {
        out.push(
          rubyRun(d, r.text, r.ruby, extra.size ?? size, {
            ...(r.strong || extra.bold ? { bold: true } : {}),
          }),
        )
        continue
      }
      if (vertical && !r.ins && !r.del && !r.href && !r.code) {
        // Figures of two digits stand upright in one square.
        const cut = uprightPieces(r.text)
        if (cut.length > 1 || cut[0]?.upright) {
          for (const p of cut)
            if (p.upright) out.push(uprightRun(d, p.text, extra.size))
            else out.push(...runs([{ ...r, text: p.text }], sec, extra))
          continue
        }
      }
      // Manuscript format underlines what will be italic in print.
      const em = !!r.em || !!extra.italics
      const run = new d.TextRun({
        text: r.text,
        ...(ms && em ? { underline: {} } : em ? { italics: true } : {}),
        ...(r.strong || extra.bold ? { bold: true } : {}),
        ...(r.u ? { underline: {} } : {}),
        ...(r.s ? { strike: true } : {}),
        ...(r.code ? { font: 'Courier New' } : {}),
        // Sesame dots, which Word calls commas.
        ...(r.dots ? { emphasisMark: { type: 'comma' as never } } : {}),
        ...(extra.smallCaps ? { smallCaps: true } : {}),
        ...(extra.size ? { size: extra.size } : {}),
      })
      if (r.ins || r.del) {
        const opts = {
          text: r.text,
          id: ++revision,
          author: book.meta.author || 'Shiro',
          date: stamp,
          ...(ms && em ? { underline: {} } : em ? { italics: true } : {}),
          ...(r.strong || extra.bold ? { bold: true } : {}),
        }
        out.push(r.del ? new d.DeletedTextRun(opts) : new d.InsertedTextRun(opts))
        continue
      }
      out.push(r.href ? new d.ExternalHyperlink({ link: r.href, children: [run] }) : run)
    }
    return out
  }

  const P = d.Paragraph
  type Child = InstanceType<typeof d.Paragraph> | InstanceType<typeof d.Table>
  type ParaOptions = Exclude<ConstructorParameters<typeof d.Paragraph>[0], string>
  const center = d.AlignmentType.CENTER
  const left = d.AlignmentType.LEFT
  /** Where blocks sit: indents from each side, and, inside special blocks, no first-line indent. */
  interface Box {
    left: number
    right: number
    flat?: boolean
    /** Paragraph settings shared by every paragraph in the box (a callout's border and shading). */
    para?: ParaOptions
  }
  const BOX: Box = { left: 0, right: 0 }
  /** Half a line of space around a displayed block. */
  const gap = () => new P({ children: [], spacing: { line: 120 } })
  const apart = (cs: Child[]): Child[] => [gap(), ...cs, gap()]
  const inset = (box: Box) => ({
    ...(box.left ? { left: box.left } : {}),
    ...(box.right ? { right: box.right } : {}),
  })
  const gray = (fill: string) => ({ type: d.ShadingType.CLEAR, color: 'auto', fill })
  const edge = (sz: number, color: string) => ({
    style: d.BorderStyle.SINGLE,
    size: sz,
    color,
    space: 6,
  })
  /** An image at a share of the text width, no taller than `maxH` of the text area. */
  const picture = (src: string, alt: string, width = 100, maxH = 0.8) => {
    const img = images.get(src)
    if (!img || !img.width || !img.height) return null
    let w = (area.w * width) / 100
    let h = (w * img.height) / img.width
    if (h > area.h * maxH) {
      w *= (area.h * maxH) / h
      h = area.h * maxH
    }
    return new d.ImageRun({
      type: img.type === 'image/png' ? 'png' : img.type === 'image/gif' ? 'gif' : 'jpg',
      data: img.data,
      transformation: { width: Math.round(w), height: Math.round(h) },
      altText: { name: alt || img.name, description: alt, title: alt },
    })
  }
  /** A line set as one of the style's elements: its font, size, slant, weight, case and spacing. */
  const styledRun = (text: string, e: ElementStyle) =>
    new d.TextRun({
      text,
      font: fontFor(familyOf(design!, e), book.meta.language),
      size: Math.round(size * (e.size ?? 1)),
      italics: !!e.italic,
      bold: !!e.bold,
      ...(e.case === 'upper'
        ? { allCaps: true }
        : e.case === 'small-caps'
          ? { smallCaps: true }
          : {}),
      ...(e.tracking ? { characterSpacing: Math.round(e.tracking * size * 10) } : {}),
    })
  const alignOf = (e: ElementStyle) =>
    e.align === 'left'
      ? d.AlignmentType.LEFT
      : e.align === 'right'
        ? d.AlignmentType.RIGHT
        : e.align === 'justify'
          ? d.AlignmentType.JUSTIFIED
          : d.AlignmentType.CENTER
  const blocks = (bs: Block[], sec: Section, opening = false, box: Box = BOX): Child[] => {
    let open = opening
    return bs.flatMap((b): Child[] => {
      switch (b.t) {
        case 'p': {
          const first = open || !!b.first
          open = false
          return [
            new P({
              children: runs(b.runs, sec),
              indent: { firstLine: ja || box.flat || (first && !ms) ? 0 : indent, ...inset(box) },
              ...(box.flat
                ? { alignment: left }
                : ms
                  ? {}
                  : { alignment: d.AlignmentType.JUSTIFIED }),
              ...box.para,
            }),
          ]
        }
        case 'h':
          return [
            new P({
              children: runs(b.runs, sec),
              heading: d.HeadingLevel.HEADING_2,
              alignment: center,
            }),
          ]
        case 'break':
          return [
            new P({ children: [new d.TextRun(s.sceneBreak.trim() || ' ')], alignment: center }),
          ]
        case 'quote': {
          const q = { ...box, left: box.left + indent, right: box.right + indent }
          return [
            ...blocks(b.blocks, sec, true, q),
            ...(b.by
              ? [
                  new P({
                    children: runs([{ text: '— ' }, ...b.by], sec, { italics: true }),
                    alignment: d.AlignmentType.RIGHT,
                    indent: inset(q),
                  }),
                ]
              : []),
          ]
        }
        case 'callout': {
          // One bordered, shaded box: Word joins paragraphs that share a border.
          const warn = b.kind === 'warning'
          const c: Box = {
            left: box.left + 240,
            right: box.right + 240,
            flat: true,
            para: {
              border: {
                top: edge(4, '999999'),
                bottom: edge(4, '999999'),
                right: edge(4, '999999'),
                left: edge(warn ? 24 : 16, warn ? '000000' : '595959'),
              },
              shading: gray('F2F2F2'),
              spacing: { line: Math.round(line * 0.9) },
            },
          }
          return apart([
            ...(b.title
              ? [
                  new P({
                    children: runs(b.title, sec, { bold: true }),
                    indent: inset(c),
                    alignment: left,
                    keepNext: true,
                    ...c.para,
                  }),
                ]
              : []),
            ...blocks(b.blocks, sec, false, c),
          ])
        }
        case 'verse': {
          // A paragraph per line, so a long line wraps under itself (a hanging indent).
          const v = { left: box.left + indent * 1.5 + 360, right: box.right }
          return apart(
            b.blocks.flatMap((x, i): Child[] => {
              if (x.t !== 'p') return blocks([x], sec, false, { ...v, flat: true })
              const ls = lines(x.runs)
              return ls.map(
                (l, j) =>
                  new P({
                    children: runs(l, sec),
                    indent: { ...inset(v), hanging: 360 },
                    alignment: left,
                    ...(j === ls.length - 1 && i < b.blocks.length - 1
                      ? { spacing: { after: line } }
                      : { keepNext: j < ls.length - 1 }),
                  }),
              )
            }),
          )
        }
        case 'script': {
          // In the book's own type: headings and names in small capitals, speech indented.
          const center = d.AlignmentType.CENTER
          // A play: speech runs the full measure, directions are in italics, acts are centred.
          const stage = !!b.style
          const speech = stage ? box : { left: box.left + 1440, right: box.right + 1440 }
          return apart(
            b.els
              .filter((e) => e.role !== 'break')
              .map((e, i, all) => {
                const next = all[i + 1]
                const tight =
                  (e.role === 'character' || e.role === 'parenthetical') &&
                  (next?.role === 'dialogue' || next?.role === 'parenthetical')
                const spacing = { after: tight ? 0 : 160 }
                switch (e.role) {
                  case 'heading':
                  case 'transition':
                    return new P({
                      children: runs(e.runs, sec, { smallCaps: true }),
                      alignment:
                        e.role === 'transition' ? d.AlignmentType.RIGHT : stage ? center : left,
                      indent: inset(box),
                      keepNext: true,
                      spacing: { before: e.role === 'heading' ? 240 : 0, after: 160 },
                    })
                  case 'character':
                    return new P({
                      children: runs(e.runs, sec, { smallCaps: true }),
                      alignment: center,
                      indent: inset(box),
                      keepNext: true,
                      spacing,
                    })
                  case 'parenthetical':
                    return new P({
                      children: runs(e.runs, sec, { italics: true }),
                      alignment: center,
                      indent: inset(box),
                      keepNext: true,
                      spacing,
                    })
                  case 'dialogue':
                  case 'lyric':
                    return new P({
                      children: runs(e.runs, sec, e.role === 'lyric' ? { italics: true } : {}),
                      alignment: left,
                      indent: inset(speech),
                      spacing,
                    })
                  default:
                    return new P({
                      children: runs(
                        e.runs,
                        sec,
                        stage && e.role === 'action' ? { italics: true } : {},
                      ),
                      alignment: e.role === 'centered' ? center : left,
                      indent: inset(box),
                      spacing,
                    })
                }
              }),
          )
        }
        case 'letter':
          return apart(
            blocks(b.blocks, sec, false, {
              left: box.left + indent,
              right: box.right + indent,
              flat: true,
              para: { spacing: { after: 160 } },
            }),
          )
        case 'screen': {
          const parts = screenParts(b.kind, b.app, b.fields, screenWords(book.meta.language))
          const name = screenName(b, book.meta.language)
          // Standard manuscript format: a plain labelled block, as agents and editors ask.
          if (ms)
            return apart([
              new P({
                children: [new d.TextRun({ text: `[${name.toLocaleUpperCase()}]` })],
                indent: inset({ ...box, left: box.left + indent }),
                keepNext: true,
              }),
              ...screenPlainLines(parts).map(
                (l, i, all) =>
                  new P({
                    children: [new d.TextRun({ text: l })],
                    indent: inset({ ...box, left: box.left + indent }),
                    alignment: left,
                    keepNext: i < all.length - 1,
                  }),
              ),
            ])
          // A grey box, as Word joins paragraphs that share a border; it keeps to one page.
          const c: Box = {
            left: box.left + 360,
            right: box.right + 360,
            flat: true,
            para: {
              border: {
                top: edge(4, 'A6A6A6'),
                bottom: edge(4, 'A6A6A6'),
                left: edge(4, 'A6A6A6'),
                right: edge(4, 'A6A6A6'),
              },
              shading: gray('F5F5F5'),
              spacing: { line: 260, after: 60 },
              keepNext: true,
              keepLines: true,
            },
          }
          const small = Math.round(size * 0.8)
          const para = (
            children: (ReturnType<typeof runs>[number] | InstanceType<typeof d.ImageRun>)[],
            more: ParaOptions = {},
            at = c,
          ) => new P({ children, indent: inset(at), alignment: left, ...at.para, ...more })
          const part = (p: ScreenPart, at: Box): Child[] => {
            switch (p.p) {
              case 'head':
                return [
                  para(
                    [
                      ...runs(p.title, sec, { bold: true }),
                      ...(p.app
                        ? [
                            new d.TextRun({
                              text: `   ${p.app.toLocaleUpperCase()}`,
                              size: small,
                              color: '595959',
                            }),
                          ]
                        : []),
                    ],
                    {},
                    at,
                  ),
                  ...(p.sub ? [para(runs(p.sub, sec, { size: small }), {}, at)] : []),
                ]
              case 'photo': {
                const img = p.src ? picture(p.src, p.alt, 70, 0.4) : null
                return [
                  para(
                    img ? [img] : [new d.TextRun({ text: `[${p.alt}]`, italics: true })],
                    { alignment: center },
                    at,
                  ),
                  ...(p.over
                    ? [
                        para(
                          runs(p.over.title, sec, { bold: true, size: Math.round(size * 1.25) }),
                          {},
                          at,
                        ),
                        ...(p.over.sub
                          ? [para(runs(p.over.sub, sec, { size: small }), {}, at)]
                          : []),
                      ]
                    : []),
                ]
              }
              case 'text': {
                const look: Parameters<typeof runs>[2] =
                  p.cls === 'headline'
                    ? { bold: true, size: Math.round(size * 1.4) }
                    : p.cls === 'title' || p.cls === 'name'
                      ? { bold: true }
                      : p.cls === 'lead'
                        ? { italics: true }
                        : p.cls === 'big'
                          ? { size: Math.round(size * 1.15) }
                          : p.cls === 'clock'
                            ? { size: Math.round(size * 2) }
                            : p.cls === 'app' || p.cls === 'kicker'
                              ? { smallCaps: true, size: small }
                              : p.cls === 'small'
                                ? { size: small }
                                : {}
                return [
                  para(runs(p.runs, sec, look), p.cls === 'clock' ? { alignment: center } : {}, at),
                ]
              }
              case 'meta':
                return [
                  para(
                    p.items.flatMap((x, i) => [
                      ...(i ? [new d.TextRun({ text: ' · ', size: small })] : []),
                      ...runs(x, sec, { size: small }),
                    ]),
                    {},
                    at,
                  ),
                ]
              case 'rows':
                return p.rows.map((r) =>
                  para(
                    [
                      new d.TextRun({ text: `${r.label}  `, color: '595959', size: small }),
                      ...runs(r.runs, sec),
                    ],
                    {},
                    at,
                  ),
                )
              case 'chips':
                return [para([new d.TextRun({ text: p.items.join('  ·  '), size: small })], {}, at)]
              case 'stars':
                return [
                  para([new d.TextRun({ text: '★'.repeat(p.n) + '☆'.repeat(5 - p.n) })], {}, at),
                ]
              case 'rule':
                return []
              case 'item': {
                const inner: Box = { ...at, left: at.left + (p.depth ?? 0) * 360 }
                return p.parts.flatMap((x, i) =>
                  part(
                    x,
                    i === 0
                      ? {
                          ...inner,
                          para: { ...inner.para, spacing: { line: 260, before: 120, after: 60 } },
                        }
                      : inner,
                  ),
                )
              }
            }
          }
          return apart(parts.flatMap((p) => part(p, c)))
        }
        case 'texts':
          return apart(
            b.messages.flatMap((m): Child[] => [
              ...(m.head && m.from && !m.me
                ? [
                    new P({
                      children: [new d.TextRun({ text: m.from, size: Math.round(size * 0.75) })],
                      indent: inset(box),
                      keepNext: true,
                      spacing: { before: 120 },
                    }),
                  ]
                : []),
              new P({
                children: runs(m.runs, sec, { size: Math.round(size * 0.9) }),
                alignment: m.me ? d.AlignmentType.RIGHT : left,
                indent: m.me
                  ? { left: box.left + 1.5 * TWIP, right: box.right }
                  : { left: box.left, right: box.right + 1.5 * TWIP },
                spacing: { after: 80, line: 240 },
                ...(m.me
                  ? { shading: gray('E6E6E6') }
                  : {
                      border: {
                        top: edge(4, '808080'),
                        bottom: edge(4, '808080'),
                        left: edge(4, '808080'),
                        right: edge(4, '808080'),
                      },
                    }),
              }),
            ]),
          )
        case 'table': {
          const cols = Math.max(1, b.head.length, ...b.rows.map((r) => r.length))
          const align = (i: number) =>
            b.align[i] === 'center' ? center : b.align[i] === 'right' ? d.AlignmentType.RIGHT : left
          const row = (cells: Run[][], head: boolean) =>
            new d.TableRow({
              tableHeader: head,
              cantSplit: true,
              children: Array.from(
                { length: cols },
                (_x, i) =>
                  new d.TableCell({
                    children: [
                      new P({
                        children: runs(cells[i] ?? [], sec, head ? { bold: true } : {}),
                        alignment: align(i),
                        spacing: { line: 240 },
                      }),
                    ],
                    margins: { top: 60, bottom: 60, left: 100, right: 100 },
                  }),
              ),
            })
          return apart([
            new d.Table({
              width: { size: 100, type: d.WidthType.PERCENTAGE },
              rows: [
                ...(b.head.length ? [row(b.head, true)] : []),
                ...b.rows.map((r) => row(r, false)),
              ],
            }),
          ])
        }
        case 'list':
          return b.items.flatMap((item, i) =>
            item.flatMap((x): Child[] =>
              x.t === 'p'
                ? [
                    new P({
                      children: [
                        new d.TextRun(b.ordered ? `${i + (b.start ?? 1)}. ` : '• '),
                        ...runs(x.runs, sec),
                      ],
                      indent: {
                        left: box.left + indent,
                        ...(box.right ? { right: box.right } : {}),
                      },
                      ...box.para,
                    }),
                  ]
                : // A list inside the item, a quote, a table, a picture: written one step in.
                  blocks([x], sec, false, { ...box, left: box.left + indent }),
            ),
          )
        case 'center': {
          const sz = {
            title: size * 2,
            subtitle: Math.round(size * 1.3),
            large: Math.round(size * 1.3),
            small: Math.round(size * 0.85),
          }[b.size ?? 'large']
          return [
            new P({
              children: runs(b.runs, sec, {
                ...(b.size ? { size: sz } : {}),
                ...(b.size === 'subtitle' ? { italics: true } : {}),
              }),
              alignment: center,
            }),
          ]
        }
        case 'space':
          return [
            new P({ children: [], spacing: { before: Math.round(b.lines * 240 * s.leading) } }),
          ]
        case 'image': {
          // Word has no facing pages to lay a spread across: it takes a page of its own.
          const whole = b.page || b.spread
          const run = whole
            ? picture(b.src, b.alt, 100, b.caption.length ? 0.85 : 0.95)
            : picture(b.src, b.alt, b.width)
          if (!run) return []
          const caption = b.caption.length
            ? [
                new P({
                  children: runs(b.caption, sec, { italics: true, size: Math.round(size * 0.85) }),
                  alignment: center,
                  spacing: { after: 240 },
                }),
              ]
            : []
          return [
            new P({
              children: [run],
              alignment: center,
              keepNext: caption.length > 0,
              spacing: { before: 240, after: caption.length ? 120 : 240, line: 240 },
              ...(whole ? { pageBreakBefore: true } : {}),
            }),
            ...caption,
            ...(whole ? [new P({ children: [new d.PageBreak()] })] : []),
          ]
        }
      }
    })
  }
  const endnotes = (sec: Section, notes: { n: number; runs: Run[] }[]) =>
    notes.map((n) => new P({ children: [new d.TextRun(`${n.n}. `), ...runs(n.runs, sec)] }))

  const pageBreak = () => new P({ children: [new d.PageBreak()] })
  const children: Child[] = []
  const words = book.sections
    .filter((x) => x.role === 'body')
    .reduce((n, x) => n + countBlockWords(x.blocks), 0)

  let before: Section['kind'] | null = null
  for (const sec of book.sections) {
    // A prize counts pages: the chapters of a Japanese manuscript follow one another.
    const runsOn = !!grid && sec.kind === 'chapter' && before === 'chapter'
    before = sec.kind
    if (children.length && !runsOn) children.push(pageBreak())
    switch (sec.kind) {
      case 'title':
        if (grid) {
          children.push(
            new P({ children: [new d.TextRun(`\u3000\u3000\u3000${book.meta.title}`)] }),
            new P({ children: [] }),
            ...(book.meta.author
              ? [
                  new P({
                    children: [new d.TextRun(book.meta.author)],
                    alignment: d.AlignmentType.RIGHT,
                  }),
                ]
              : []),
            new P({ children: [] }),
            new P({
              children: [new d.TextRun(wordCountLine(book.meta.language, sheets(book)))],
              alignment: d.AlignmentType.RIGHT,
            }),
          )
        } else if (ms) {
          // First page of a manuscript: contact at top left, word count at top right, title halfway.
          children.push(
            new P({ children: [new d.TextRun(book.meta.author || ' ')], spacing: { line: 240 } }),
            new P({
              children: [new d.TextRun(wordCountLine(book.meta.language, roundWords(words)))],
              alignment: d.AlignmentType.RIGHT,
            }),
            new P({ children: [], spacing: { before: 4 * TWIP } }),
            new P({ children: [new d.TextRun(book.meta.title.toUpperCase())], alignment: center }),
            ...(book.meta.author
              ? [
                  new P({
                    children: [
                      new d.TextRun(
                        MANUSCRIPT_WORDS[langOf(book.meta.language)].by.replace(
                          '{author}',
                          book.meta.author,
                        ),
                      ),
                    ],
                    alignment: center,
                  }),
                ]
              : []),
          )
        } else children.push(...blocks(sec.blocks, sec))
        break
      case 'part':
      case 'chapter': {
        const heading = sec.title ?? sec.label ?? ''
        if (grid) {
          if (runsOn) children.push(new P({ children: [] }))
          const told = [sec.label, sec.title].filter(Boolean).join('　')
          if (told)
            children.push(
              new P({
                children: [new d.TextRun({ text: `\u3000\u3000\u3000${told}`, size })],
                heading: d.HeadingLevel.HEADING_1,
                alignment: left,
                spacing: { after: 0 },
              }),
              new P({ children: [] }),
            )
          children.push(...blocks(sec.blocks, sec))
          if (book.notes === 'chapter' && sec.notes.length)
            children.push(new P({ children: [] }), ...endnotes(sec, sec.notes))
          break
        }
        const art = sec.image ? picture(sec.image.src, sec.image.alt, sec.image.width, 0.3) : null
        children.push(
          new P({
            children: art ? [art] : [],
            alignment: center,
            spacing: { before: art ? 0.75 * TWIP : ms ? 2.5 * TWIP : 1.5 * TWIP, line: 240 },
            ...(art ? { keepNext: true } : {}),
          }),
        )
        if (art) children.push(new P({ children: [], spacing: { before: 0.4 * TWIP } }))
        if (design) {
          const label = openingLabel(sec, design)
          const part = sec.kind === 'part'
          const lab = part ? design.elements.part : design.elements.label
          const el = part ? design.elements.part : design.elements.title
          if (sec.title && label)
            children.push(new P({ children: [styledRun(label, lab)], alignment: alignOf(lab) }))
          const e = sec.title ? el : lab
          children.push(
            new P({
              children: [styledRun(sec.title ?? label ?? sec.label ?? '', e)],
              heading: d.HeadingLevel.HEADING_1,
              alignment: alignOf(e),
              spacing: { after: Math.round((e.below ?? 2) * 240) },
            }),
          )
          children.push(...blocks(sec.blocks, sec, sec.kind === 'chapter'))
          if (book.notes === 'chapter' && sec.notes.length)
            children.push(new P({ children: [] }), ...endnotes(sec, sec.notes))
          break
        }
        if (sec.title && sec.label)
          children.push(new P({ children: [new d.TextRun(sec.label)], alignment: center }))
        children.push(
          new P({
            children: [new d.TextRun({ text: heading, size: ms ? size : Math.round(size * 1.5) })],
            heading: d.HeadingLevel.HEADING_1,
            alignment: center,
            spacing: { after: 480 },
          }),
        )
        children.push(...blocks(sec.blocks, sec, sec.kind === 'chapter'))
        if (book.notes === 'chapter' && sec.notes.length)
          children.push(new P({ children: [] }), ...endnotes(sec, sec.notes))
        break
      }
      case 'notes':
        children.push(
          new P({
            children: [new d.TextRun(sec.title ?? '')],
            heading: d.HeadingLevel.HEADING_1,
            alignment: center,
          }),
          ...endnotes(
            sec,
            book.sections.flatMap((x) => x.notes),
          ),
        )
        break
      default:
        if (sec.title)
          children.push(
            new P({
              children: [new d.TextRun(sec.title)],
              heading: d.HeadingLevel.HEADING_1,
              alignment: center,
              spacing: { after: 480 },
            }),
          )
        children.push(...blocks(sec.blocks, sec))
    }
  }

  const surname = surnameOf(book.meta.authorSort || book.meta.author)
  const head =
    ms && !grid
      ? new d.Header({
          children: [
            new P({
              alignment: d.AlignmentType.RIGHT,
              children: [
                new d.TextRun(
                  `${[surname, shortTitle(book.meta.title).toUpperCase()].filter(Boolean).join(' / ')} / `,
                ),
                new d.TextRun({ children: [d.PageNumber.CURRENT] }),
              ],
            }),
          ],
        })
      : undefined
  const doc = new d.Document({
    ...(book.comments?.length
      ? {
          comments: {
            children: book.comments.map((text, id) => ({
              id,
              author: book.meta.author || 'Shiro',
              date: new Date(stamp),
              children: [new d.Paragraph({ children: [new d.TextRun(text)] })],
            })),
          },
        }
      : {}),
    creator: book.meta.author || 'Shiro',
    title: book.meta.title,
    ...(book.meta.description ? { description: book.meta.description } : {}),
    styles: {
      // The grid measures its squares by the Normal style's own size, not the document's default.
      ...(grid
        ? { paragraphStyles: [{ id: 'Normal', name: 'Normal', quickFormat: true, run: { size } }] }
        : {}),
      default: {
        document: {
          run: {
            font: fontFor(font, book.meta.language),
            size,
            // Word checks spelling in the text's language and region, as Shiro did.
            language: languageFor(book.meta.language, book.meta.tag),
          },
          paragraph: {
            spacing: {
              line,
              before: 0,
              after: 0,
              // A line keeps its square of the grid, whatever readings stand beside it.
              ...(grid ? { lineRule: d.LineRuleType.EXACT } : {}),
            },
          },
        },
        heading1: {
          run: {
            font: fontFor(headingFont, book.meta.language),
            size: Math.round(size * 1.5),
            bold: false,
            color: '000000',
          },
          paragraph: { alignment: center, spacing: { after: 480 } },
        },
        heading2: {
          run: {
            font: fontFor(headingFont, book.meta.language),
            size: Math.round(size * 1.15),
            bold: false,
            color: '000000',
          },
          paragraph: { alignment: center, spacing: { before: 240, after: 240 } },
        },
      },
    },
    footnotes,
    sections: [
      {
        properties: {
          titlePage: ms,
          ...(grid
            ? { grid: { type: d.DocumentGridType.LINES_AND_CHARS, linePitch: grid.pitch } }
            : {}),
          page: {
            size:
              page.w > page.h
                ? {
                    // Word writes a landscape page's sides the other way round.
                    width: Math.round(page.h * TWIP),
                    height: Math.round(page.w * TWIP),
                    orientation: d.PageOrientation.LANDSCAPE,
                  }
                : { width: Math.round(page.w * TWIP), height: Math.round(page.h * TWIP) },
            margin,
            ...(vertical
              ? { textDirection: d.PageTextDirectionType.TOP_TO_BOTTOM_RIGHT_TO_LEFT }
              : {}),
          },
        },
        ...(head ? { headers: { default: head, first: new d.Header({ children: [] }) } } : {}),
        ...(!ms || grid
          ? {
              footers: {
                default: new d.Footer({
                  children: [
                    new P({
                      alignment: center,
                      children: [new d.TextRun({ children: [d.PageNumber.CURRENT] })],
                    }),
                  ],
                }),
              },
            }
          : {}),
        children,
      },
    ],
  })
  return d.Packer.pack(doc, 'uint8array')
}

type Docx = typeof import('docx')

/**
 * An A4 page (on its side for vertical text) as a grid: the largest type that fits it with
 * margins of about 2 cm, in half points, the pitch of its lines in twips, and margins that leave
 * exactly the grid.
 */
function sheet(g: { chars: number; lines: number }, vertical: boolean) {
  const page = vertical ? { w: 11.69, h: 8.27 } : { w: 8.27, h: 11.69 }
  const long = vertical ? page.h : page.w
  const across = vertical ? page.w : page.h
  const least = 0.75
  // Half points: 144 to the inch. Lines stand at least 1.4 times the type apart, for readings.
  const size = Math.floor(
    Math.min(((long - 2 * least) * 144) / g.chars, ((across - 2 * least) * 144) / g.lines / 1.4),
  )
  const pitch = Math.floor(((across - 2 * least) * TWIP) / g.lines)
  // A hair over the grid, so rounding never drops a character or a line.
  const alongRest = Math.floor((long * TWIP - g.chars * size * 10 - 10) / 2)
  const acrossRest = Math.floor((across * TWIP - g.lines * pitch - 10) / 2)
  return {
    page,
    size,
    pitch,
    margin: vertical
      ? { top: alongRest, bottom: alongRest, left: acrossRest, right: acrossRest, footer: 400 }
      : { top: acrossRest, bottom: acrossRest, left: alongRest, right: alongRest, footer: 400 },
  }
}

/** Sheets of 400-character paper the book's text takes. */
function sheets(book: Book): number {
  let n = 0
  const walk = (bs: Block[]) => {
    for (const b of bs)
      if (b.t === 'p' || b.t === 'h' || b.t === 'center')
        for (const l of lines(b.runs)) n += gridLines(l.map((r) => r.text).join(''), GENKO.chars)
      else if (b.t === 'break') n++
      else if ('blocks' in b) walk(b.blocks)
      else if (b.t === 'list') b.items.forEach(walk)
  }
  for (const s of book.sections) if (s.role === 'body') walk(s.blocks)
  return gridPages(n)
}

/** An element of WordprocessingML the library has no class for. */
function element(
  d: Docx,
  name: string,
  attrs: Record<string, string | number> = {},
  children: InstanceType<Docx['XmlComponent']>[] = [],
) {
  return new d.BuilderElement({
    name,
    attributes: Object.fromEntries(
      Object.entries(attrs).map(([k, value]) => [k, { key: `w:${k}`, value }]),
    ),
    children,
  })
}

/** Words with their reading beside them, as Word's own phonetic guide writes them. */
function rubyRun(
  d: Docx,
  base: string,
  reading: string,
  size: number,
  look: { bold?: boolean },
): InstanceType<Docx['TextRun']> {
  const half = Math.round(size / 2)
  const ruby = element(d, 'w:ruby', {}, [
    element(d, 'w:rubyPr', {}, [
      element(d, 'w:rubyAlign', { val: 'distributeSpace' }),
      element(d, 'w:hps', { val: half }),
      element(d, 'w:hpsRaise', { val: size - 2 }),
      element(d, 'w:hpsBaseText', { val: size }),
      element(d, 'w:lid', { val: 'ja-JP' }),
    ]),
    element(d, 'w:rt', {}, [new d.TextRun({ text: reading, size: half })]),
    element(d, 'w:rubyBase', {}, [new d.TextRun({ text: base, size, ...look })]),
  ])
  return new d.TextRun({ children: [ruby as never] })
}

/** Two or three half-width signs side by side in one square of a vertical line. */
function uprightRun(d: Docx, text: string, size?: number): InstanceType<Docx['TextRun']> {
  const run = new d.TextRun({ text, ...(size ? { size } : {}), noProof: true })
  ;(run as unknown as { properties: { push(x: unknown): void } }).properties.push(
    element(d, 'w:eastAsianLayout', { id: 1, vert: 1, vertCompress: 1 }),
  )
  return run
}

const words = (runs: Run[]) =>
  runs
    .map((r) => (r.br ? ' ' : r.text))
    .join('')
    .split(/\s+/)
    .filter(Boolean).length

function countBlockWords(bs: Block[]): number {
  let n = 0
  for (const b of bs) {
    if (b.t === 'p' || b.t === 'h' || b.t === 'center') n += words(b.runs)
    else if (b.t === 'quote' || b.t === 'callout' || b.t === 'verse' || b.t === 'letter')
      n += countBlockWords(b.blocks)
    else if (b.t === 'texts') n += b.messages.reduce((m, x) => m + words(x.runs), 0)
    else if (b.t === 'screen') n += b.fields.reduce((m, x) => m + words(x.runs), 0)
    else if (b.t === 'table') n += [b.head, ...b.rows].flat().reduce((m, c) => m + words(c), 0)
    else if (b.t === 'list') n += b.items.reduce((m, i) => m + countBlockWords(i), 0)
  }
  return n
}

/** Manuscript word counts are rounded: to the nearest 100, or 1,000 past 10,000. */
export function roundWords(n: number): number {
  const step = n >= 10000 ? 1000 : 100
  return Math.max(step, Math.round(n / step) * step)
}

function shortTitle(t: string): string {
  const words = t.split(/\s+/)
  return words.length > 3 ? words.slice(0, 3).join(' ') : t
}
