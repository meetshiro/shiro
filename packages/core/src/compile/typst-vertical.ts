// A Japanese book in vertical lines, as Typst source. Typst sets text across the page only, so the
// lines are laid out here: characters down a column by the rules of Japanese line breaking, columns
// from right to left, readings and dots beside them, figures of two or three standing up in one
// square, longer Latin words on their side. Typst gets finished pages and draws them.
import { uprightSpans } from '../japanese/vertical'
import type { Block, Book, IndexEntry, Run, Section } from './ast'
import { bookString } from './book'
import { libraryFont, PRINT_JAPANESE } from './fonts'
import type { BookImages } from './images'
import { marginsFor, pageSize, type CompileSettings } from './presets'
import { typstImagePath, typstString as str, typstText } from './typst-text'

/** One square of a column, or several for a Latin word on its side. */
interface Cell {
  text: string
  /** Squares it takes down the column. */
  n: number
  kind: 'char' | 'upright' | 'side'
  /** Cells under one reading share it. */
  ruby?: { text: string }
  dots?: boolean
  strong?: boolean
  /** Index terms marked at this square: the page it lands on is theirs. */
  marks?: string[]
}

interface Column {
  cells: Cell[]
  /** Squares left empty above, and the text's size over the body's. */
  indent: number
  size: number
  at: 'start' | 'center' | 'end'
  /** A full column, spread to its foot when a line-break rule left it short. */
  full: boolean
  /** Squares it had to fill. */
  room: number
}

type Item =
  | { t: 'column'; column: Column }
  | { t: 'gap'; lines: number }
  | { t: 'image'; src: string; alt: string; w: number; h: number }
  | { t: 'imagePage'; src: string; alt: string }
  | { t: 'break'; odd: boolean; number?: 'start'; plain?: boolean }
  | { t: 'mark'; id: string; title: string }

/** Marks that never start a line, and brackets that never end one (JLREQ). */
const NO_START =
  /^[、。，．・：；？！!?,.)\]）］｝〕〉》」』】〙〗〟’”ー々ゝゞヽヾぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ]/u
const NO_END = /[([（［｛〔〈《「『【〘〖〝‘“]$/u
/** Marks that may hang under the column instead of starting the next. */
const HANGS = /^[、。，．]$/u
/** Two of these in a row are one mark. */
const PAIR = /^[…‥―—]$/u

/** Runs as cells: each full-width character a square, half-width words together. */
function cells(runs: Run[]): Cell[] {
  const out: Cell[] = []
  /** Marks before the first square, for it; any other is on the page of the square it follows. */
  const first: string[] = []
  for (const r of runs) {
    if (r.index) {
      const last = out[out.length - 1]
      if (last) last.marks = [...(last.marks ?? []), r.index]
      else first.push(r.index)
    }
    if (r.br || !r.text) {
      if (r.note) out.push({ text: `（${r.note}）`, n: 1, kind: 'upright' })
      continue
    }
    const ruby = r.ruby ? { text: r.ruby } : undefined
    const base = { ...(ruby ? { ruby } : {}), ...(r.strong ? { strong: true } : {}) }
    const upright = new Map(uprightSpans(r.text).map((s) => [s.from, s.to]))
    for (let i = 0; i < r.text.length;) {
      const to = upright.get(i)
      if (to) {
        out.push({ text: r.text.slice(i, to), n: 1, kind: 'upright', ...base })
        i = to
        continue
      }
      const word = /^[\u0021-\u007e\u00a1-\u024f’]+(?: +[\u0021-\u007e\u00a1-\u024f’]+)*/u.exec(
        r.text.slice(i),
      )?.[0]
      if (word) {
        // A letter or a figure alone stands up, as its full-width form does.
        if (word.length === 1) out.push({ text: word, n: 1, kind: 'upright', ...base })
        else {
          // Broken at its spaces, a word longer than a column where it must be.
          for (const part of word.split(/(?<= )/).flatMap((w) => w.match(/.{1,24}/gu) ?? []))
            out.push({ text: part, n: Math.ceil(part.length * 0.52), kind: 'side', ...base })
        }
        i += word.length
        continue
      }
      const c = String.fromCodePoint(r.text.codePointAt(i)!)
      i += c.length
      if (/^\p{M}$/u.test(c) && out.length) {
        out[out.length - 1]!.text += c
        continue
      }
      if (c === '\n') continue
      out.push({
        text: c === ' ' ? '　' : c,
        n: 1,
        kind: 'char',
        ...base,
        ...(r.dots && /[\p{L}\p{N}]/u.test(c) ? { dots: true } : {}),
      })
    }
  }
  if (first.length && out[0]) out[0].marks = [...first, ...(out[0].marks ?? [])]
  return out
}

/** Whether the column may end between these two cells. */
function breaks(a: Cell, b: Cell): boolean {
  if (NO_START.test(b.text) && b.kind !== 'side') return false
  if (NO_END.test(a.text)) return false
  if (PAIR.test(a.text) && a.text === b.text) return false
  // A short word keeps its reading in one piece.
  return !(a.ruby && a.ruby === b.ruby && a.ruby.text.length <= 12)
}

/** One paragraph as columns of `room` squares. */
export function verticalColumns(
  runs: Run[],
  room: number,
  o: { indent?: number; size?: number; at?: Column['at']; hanging?: number } = {},
): Column[] {
  const { indent = 0, size = 1, at = 'start', hanging = 0 } = o
  const out: Column[] = []
  const push = (cs: Cell[], full: boolean) => {
    const more = out.length ? hanging : 0
    out.push({ cells: cs, indent: indent + more, size, at, full, room: space() })
  }
  const space = () => Math.max(2, Math.floor(room / size) - indent - (out.length ? hanging : 0))
  // A line break in the text starts a column.
  const parts: Run[][] = [[]]
  for (const r of runs)
    if (r.br) parts.push([])
    else parts[parts.length - 1]!.push(r)
  for (const part of parts) {
    let rest = cells(part)
    if (!rest.length) push([], false)
    while (rest.length) {
      const max = space()
      let used = 0
      let k = 0
      while (k < rest.length && used + rest[k]!.n <= max) used += rest[k++]!.n
      if (k >= rest.length) {
        push(rest, false)
        break
      }
      k = Math.max(1, k)
      if (HANGS.test(rest[k]!.text)) k++
      else {
        let b = k
        while (b > 1 && !breaks(rest[b - 1]!, rest[b]!)) b--
        // A run of marks as long as the column: it breaks where it must.
        if (b > 1 || breaks(rest[0]!, rest[1]!)) k = b
      }
      push(rest.slice(0, k), true)
      rest = rest.slice(k)
    }
  }
  return out
}

const num = (n: number) => String(Number(n.toFixed(3)))

/** A column's characters, one under the other. */
function down(cs: Cell[], lead: number): string {
  const body = cs
    .map((c) => {
      const t = typstText(c.text)
      const x =
        c.kind === 'upright'
          ? `#upright[${t}]`
          : c.kind === 'side'
            ? `#side(${c.n + (c.n - 1) * lead})[${t}]`
            : c.text === '　'
              ? '#blank'
              : t
      return c.strong ? `#bold[${x}]` : x
    })
    .join('\\\n')
  return `#down(${num(lead)})[${body}]`
}

/** A column drawn at `x`, `y` points from the page's corner. */
function drawColumn(c: Column, x: number, y: number, pt: number): string {
  if (!c.cells.length) return ''
  const size = pt * c.size
  const tall = c.cells.reduce((n, k) => n + k.n, 0)
  const hung = c.full && HANGS.test(c.cells[c.cells.length - 1]!.text) && tall > c.room ? 1 : 0
  const steps = tall - hung
  // Short of its foot by a rule: the characters are spread, never more than a quarter each.
  const lead =
    c.full && steps > 1 && steps < c.room ? Math.min(0.25, (c.room - steps) / (steps - 1)) : 0
  const step = 1 + lead
  const start =
    c.at === 'start'
      ? c.indent
      : c.indent + (c.at === 'end' ? c.room - tall : Math.max(0, (c.room - tall) / 2))
  const top = y + start * size
  const out = [`#at(${num(x)}pt, ${num(top)}pt, ${num(size)}pt)[${down(c.cells, lead)}]`]
  // Readings and dots stand to the right of the column, at half its size.
  let i = 0
  let at = 0
  while (i < c.cells.length) {
    const k = c.cells[i]!
    let n = k.n
    let j = i + 1
    if (k.ruby) {
      while (j < c.cells.length && c.cells[j]!.ruby === k.ruby) n += c.cells[j++]!.n
      // The part of the reading over this column, when its words go on in the next.
      const chars = [...k.ruby.text]
      const height = n * step - lead
      const free = height - chars.length * 0.5
      // A reading shorter than its words is spaced along them.
      const gap = free > 0 ? free / chars.length : 0
      const from = at * step + (free > 0 ? gap / 2 : free / 2)
      const kana = chars.map((t) => ({ text: t, n: 1, kind: 'char' as const }))
      out.push(
        `#at(${num(x + size)}pt, ${num(top + from * size)}pt, ${num(size / 2)}pt)[${down(kana, gap * 2)}]`,
      )
    } else if (k.dots)
      out.push(
        `#at(${num(x + size)}pt, ${num(top + (at * step + 0.25) * size)}pt, ${num(size / 2)}pt)[#down(0)[﹅]]`,
      )
    at += n
    i = j
  }
  return out.join('\n')
}

/** What a block says, as paragraphs, for the ones vertical print has no drawing of. */
function said(b: Block): Run[][] {
  const space: Run = { text: '　' }
  const joined = (cs: Run[][]) => cs.flatMap((c, i) => (i ? [space, ...c] : c))
  switch (b.t) {
    case 'table':
      return [...(b.head.length ? [b.head] : []), ...b.rows].map(joined)
    case 'script':
      return b.els.filter((e) => e.role !== 'break').map((e) => e.runs)
    case 'texts':
      return b.messages.map((m) => [
        ...(m.from && m.head && !m.me ? [{ text: m.from, strong: true }, space] : []),
        ...m.runs,
      ])
    case 'screen':
      return b.fields.map((f) => [
        {
          text: Object.values(f)
            .filter((v) => typeof v === 'string')
            .join('　'),
        },
      ])
    default:
      return []
  }
}

/**
 * The book as Typst source, in vertical lines, bound on the right. `pages` is the page count of the
 * last layout, for the gutter.
 */
export function toVerticalTypst(
  book: Book,
  s: CompileSettings,
  pages: number,
  images: BookImages = new Map(),
): string {
  const pt = s.fontSize
  const size = pageSize(s.trim, s.bleed)
  const m = marginsFor(s.trim, pages, s.bleed)
  const bleed = s.bleed ? 0.125 : 0
  const width = (size.w - bleed - m.inside - m.outside) * 72
  const height = (size.h - 2 * bleed - m.top - m.bottom) * 72
  const pitch = pt * Math.max(1.5, s.leading)
  const room = Math.floor(height / pt)
  const lines = Math.max(1, Math.floor((width - pt) / pitch) + 1)
  // What the grid leaves is shared by the margins on both sides.
  const spare = (width - ((lines - 1) * pitch + pt)) / 2
  const lang = book.meta.language

  const flow = (bs: Block[], indent = 0, scale = 1): Item[] => {
    const col = (runs: Run[], o: Parameters<typeof verticalColumns>[2] = {}): Item[] =>
      verticalColumns(runs, room, { indent, size: scale, ...o }).map((column) => ({
        t: 'column',
        column,
      }))
    return bs.flatMap((b): Item[] => {
      switch (b.t) {
        case 'p':
          return col(b.runs)
        case 'h':
          return [
            { t: 'gap', lines: 1 },
            ...col(
              b.runs.map((r) => ({ ...r, strong: true })),
              { indent: indent + 2 },
            ),
            { t: 'gap', lines: 1 },
          ]
        case 'break':
          return s.sceneBreak.trim()
            ? [
                { t: 'gap', lines: 1 },
                ...col([{ text: s.sceneBreak.trim() }], { at: 'center' }),
                { t: 'gap', lines: 1 },
              ]
            : [{ t: 'gap', lines: 1 }]
        case 'quote':
        case 'letter':
          return [
            { t: 'gap', lines: 1 },
            ...flow(b.blocks, indent + 2, scale),
            ...(b.t === 'quote' && b.by ? col([{ text: '――' }, ...b.by], { at: 'end' }) : []),
            { t: 'gap', lines: 1 },
          ]
        case 'callout':
          return [
            { t: 'gap', lines: 1 },
            ...(b.title
              ? col(
                  b.title.map((r) => ({ ...r, strong: true })),
                  { indent: indent + 1 },
                )
              : []),
            ...flow(b.blocks, indent + 2, scale),
            { t: 'gap', lines: 1 },
          ]
        case 'verse':
          return [
            { t: 'gap', lines: 1 },
            ...b.blocks.flatMap((x, i): Item[] => [
              ...(i ? [{ t: 'gap' as const, lines: 1 }] : []),
              ...(x.t === 'p'
                ? col(x.runs, { indent: indent + 2, hanging: 1 })
                : flow([x], indent + 2, scale)),
            ]),
            { t: 'gap', lines: 1 },
          ]
        case 'list':
          return b.items.flatMap((item, i) => {
            const mark = b.ordered ? `${(b.start ?? 1) + i}\u3000` : '・'
            const [head, ...rest] = item
            const runs = head?.t === 'p' ? head.runs : []
            return [
              ...col([{ text: mark }, ...runs], { hanging: 1 }),
              ...flow(head?.t === 'p' ? rest : item, indent + 1, scale),
            ]
          })
        case 'center': {
          const k = { title: 2.2, subtitle: 1.25, large: 1.3, small: 0.85 }[b.size ?? 'large']
          return col(b.runs, { at: 'center', size: b.size ? k : scale })
        }
        case 'space':
          return [{ t: 'gap', lines: Math.max(1, Math.round(b.lines / 2)) }]
        case 'image': {
          const img = images.get(b.src)
          if (!img) return []
          const src = typstImagePath(img.name)
          const caption = b.caption.length ? col(b.caption, { size: 0.85, at: 'end' }) : []
          if (b.page || b.spread) return [{ t: 'imagePage', src, alt: b.alt }, ...caption]
          const w0 = width * ((b.width ?? 100) / 100)
          const ratio = img.height / img.width
          const w = Math.min(w0, height / ratio)
          return [{ t: 'image', src, alt: b.alt, w, h: w * ratio }, ...caption]
        }
        default:
          return [
            { t: 'gap', lines: 1 },
            ...said(b).flatMap((r) => col(r, { indent: indent + 2, hanging: 1 })),
            { t: 'gap', lines: 1 },
          ]
      }
    })
  }

  const notes = (list: { n: number; runs: Run[] }[]): Item[] =>
    list.length
      ? [
          { t: 'gap', lines: 2 },
          ...list.flatMap((n) =>
            verticalColumns([{ text: `（${n.n}）` }, ...n.runs], room, {
              size: 0.85,
              hanging: 2,
            }).map((column): Item => ({ t: 'column', column })),
          ),
        ]
      : []

  const titled = (sec: Section, title: string, label = ''): Item[] => {
    const part = sec.kind === 'part'
    const img = sec.image && images.get(sec.image.src)
    const big = (text: string, k: number): Item[] =>
      verticalColumns([{ text }], room, { indent: 3, size: k }).map((column) => ({
        t: 'column',
        column,
      }))
    const w = img ? Math.min(width * 0.6, height / (img.height / img.width)) : 0
    return [
      { t: 'mark', id: sec.id, title: title || label },
      ...(img
        ? [
            {
              t: 'image' as const,
              src: typstImagePath(img.name),
              alt: sec.image!.alt,
              w,
              h: (w * img.height) / img.width,
            },
          ]
        : []),
      { t: 'gap', lines: part ? Math.floor(lines / 3) : 1 },
      ...(label && title ? big(label, 1) : []),
      ...big(title || label, part ? 1.8 : 1.4),
      { t: 'gap', lines: 3 },
    ]
  }

  /** The index: a letter over each group, each term with the pages its marks fall on. */
  const indexItems = (sec: Section, pages: Map<string, number[]>): Item[] => {
    const line = (runs: Run[], key?: string, indent = 0): Item[] => {
      const on = (key && pages.get(key)) || []
      const last: Run[] = on.length ? [{ text: `\u3000${on.join('、')}` }] : []
      return verticalColumns([...runs, ...last], room, { indent, size: 0.88, hanging: 2 }).map(
        (column) => ({ t: 'column', column }),
      )
    }
    const see = (e: IndexEntry): Run[] =>
      e.see.length
        ? [
            { text: `\u3000${bookString(lang, e.key ? 'seeAlso' : 'see')}\u3000` },
            ...e.see.flatMap((x, i) => (i ? [{ text: '、' }, ...x] : x)),
          ]
        : []
    return (sec.index ?? []).flatMap((g) => [
      { t: 'gap' as const, lines: 1 },
      ...(g.letter ? line([{ text: g.letter, strong: true }]) : []),
      ...g.entries.flatMap((e) => [
        ...line(e.term, e.key),
        ...(e.see.length ? line(see(e), undefined, 1) : []),
        ...e.subs.flatMap((x) => line(x.term, x.key, 1)),
      ]),
    ])
  }

  /** The whole book, once to learn where chapters and terms fall and once with their pages. */
  const items = (where: Map<string, number>, marked: Map<string, number[]>): Item[] => {
    const out: Item[] = []
    let started = false
    for (const sec of book.sections) {
      switch (sec.kind) {
        case 'title':
        case 'dedication':
        case 'epigraph':
          out.push({ t: 'break', odd: sec.kind !== 'title', plain: true })
          out.push({ t: 'gap', lines: Math.floor(lines / 4) }, ...flow(sec.blocks))
          break
        case 'copyright':
          out.push({ t: 'break', odd: false, plain: true })
          out.push(
            ...flow(
              sec.blocks.filter((b) => b.t !== 'space'),
              0,
              0.8,
            ),
          )
          break
        case 'toc':
          out.push({ t: 'break', odd: s.recto && sec.role === 'front', plain: true })
          out.push(...titled(sec, sec.title ?? bookString(lang, 'contents')))
          for (const x of book.sections) {
            if (!x.toc || x === sec) continue
            const page = where.has(x.id) ? String(where.get(x.id)) : ''
            const [column] = verticalColumns([{ text: x.toc }], room - 4)
            const free = room - column!.cells.reduce((n, c) => n + c.n, 0) - (page ? 1 : 0)
            if (page && free > 1)
              column!.cells.push(
                ...Array.from({ length: free }, () => ({
                  text: '…',
                  n: 1,
                  kind: 'char' as const,
                })),
                { text: page, n: 1, kind: 'upright' },
              )
            out.push({ t: 'column', column: { ...column!, full: false } })
          }
          break
        case 'index':
          out.push({ t: 'break', odd: false }, ...titled(sec, sec.title ?? ''))
          out.push(...indexItems(sec, marked))
          break
        case 'notes':
          out.push({ t: 'break', odd: false }, ...titled(sec, sec.title ?? ''))
          out.push(...notes(book.sections.flatMap((x) => x.notes)))
          break
        case 'part':
        case 'chapter':
          out.push({
            t: 'break',
            odd: s.recto || !started,
            ...(started ? {} : { number: 'start' as const }),
          })
          started = true
          out.push(...titled(sec, sec.title ?? '', sec.label), ...flow(sec.blocks))
          // Notes at the foot of a vertical page have no room of their own: the chapter's end.
          if (book.notes !== 'book') out.push(...notes(sec.notes))
          break
        default:
          out.push({ t: 'break', odd: false }, ...titled(sec, sec.title ?? ''))
          out.push(...flow(sec.blocks))
      }
    }
    return out
  }

  interface Page {
    draw: string[]
    number: number | null
    title: string
    opens: boolean
  }
  const layout = (list: Item[]) => {
    const out: Page[] = []
    const where = new Map<string, number>()
    /** The pages each index term is marked on, each once, in order. */
    const marked = new Map<string, number[]>()
    let page: Page | null = null
    let line = 0
    let number: number | null = null
    let plain = true
    let title = ''
    const next = () => {
      if (number !== null && page) number++
      page = { draw: [], number: plain ? null : number, title, opens: false }
      out.push(page)
      line = 0
    }
    /** The right edge of the text on this page: the binding is on the right of odd pages. */
    const right = () => {
      const odd = out.length % 2 === 1
      return (odd ? size.w - m.inside : size.w - m.outside - bleed) * 72 - spare
    }
    const top = (m.top + bleed) * 72
    const take = (n: number) => {
      if (!page || (line && line + n > lines)) next()
      const at = line
      line += n
      return at
    }
    for (const it of list)
      switch (it.t) {
        case 'break': {
          // The page after this one starts here, on a left-hand page when chapters do.
          if (it.odd && out.length % 2 === 1) {
            plain = true
            if (number !== null) number++
            out.push({ draw: [], number: null, title: '', opens: false })
          }
          if (it.number) {
            number = 0
          }
          plain = !!it.plain
          title = ''
          page = null
          if (number !== null) number++
          page = { draw: [], number: plain ? null : number, title, opens: true }
          out.push(page)
          line = 0
          break
        }
        case 'mark':
          if (!page) next()
          title = it.title
          if (number !== null && !plain) where.set(it.id, number)
          page!.draw.push(`#mark[${typstText(it.title)}]`)
          break
        case 'gap':
          // Nothing is left empty at the top of a page that goes on.
          if (page && (line || (page as Page).opens)) line = Math.min(lines, line + it.lines)
          break
        case 'column': {
          const wide = Math.max(1, Math.ceil((it.column.size * pt) / pitch - 0.2))
          const at = take(wide)
          const x =
            right() - at * pitch - pt - ((wide - 1) * pitch) / 2 - ((it.column.size - 1) * pt) / 2
          page!.draw.push(drawColumn(it.column, x, top, pt))
          for (const key of it.column.cells.flatMap((c) => c.marks ?? [])) {
            const on = marked.get(key) ?? []
            if (number !== null && !plain && !on.includes(number)) marked.set(key, [...on, number])
          }
          break
        }
        case 'image': {
          const wide = Math.min(lines, Math.ceil((it.w + pt) / pitch))
          const at = take(wide)
          const x = right() - at * pitch - (wide * pitch) / 2 - it.w / 2
          page!.draw.push(
            `#place(top + left, dx: ${num(x)}pt, dy: ${num(top + (height - it.h) / 2)}pt, image(${str(it.src)}, width: ${num(it.w)}pt, alt: ${str(it.alt)}))`,
          )
          break
        }
        case 'imagePage':
          if (!page || line) next()
          page!.draw.push(
            `#place(top + left, dx: ${num(right() + spare - width)}pt, dy: ${num(top)}pt, box(width: ${num(width)}pt, height: ${num(height)}pt, align(center + horizon, image(${str(it.src)}, width: 100%, height: 100%, fit: "contain", alt: ${str(it.alt)}))))`,
          )
          line = lines
          break
      }
    return { pages: out, where, marked }
  }

  const once = layout(items(new Map(), new Map()))
  const { pages: laid } = layout(items(once.where, once.marked))
  const own = book.design?.fonts.body
  const fonts = [...(own && !libraryFont(own) ? [own] : []), PRINT_JAPANESE]
  const foot = (size.h - bleed - m.bottom / 2) * 72
  const head = (bleed + m.top / 2) * 72
  const sheet = (p: Page, i: number) => {
    const odd = i % 2 === 0
    const out = [...p.draw]
    if (p.number !== null) {
      out.push(
        `#place(top + left, dy: ${num(foot)}pt, box(width: 100%, align(center, text(size: 0.8em)[${p.number}])))`,
      )
      if (s.headers && !p.opens) {
        const words = odd ? p.title : book.meta.title
        const edge = (m.outside + (odd ? bleed : bleed)) * 72
        out.push(
          `#place(top + ${odd ? 'left' : 'right'}, dx: ${odd ? '' : '-'}${num(edge)}pt, dy: ${num(head)}pt, text(size: 0.72em)[${typstText(words)}])`,
        )
      }
    }
    return out.filter(Boolean).join('\n') || '#hide[.]'
  }
  return `// Compiled by Shiro. Edit the book in Shiro; this file is rewritten on every compile.
#set document(title: ${str(book.meta.title)}${book.meta.author ? `, author: ${str(book.meta.author)}` : ''})
#set page(width: ${size.w}in, height: ${size.h}in, binding: right, margin: 0pt)
#set text(font: (${fonts.map(str).join(', ')},), size: ${num(pt)}pt, lang: "ja", hyphenate: false, cjk-latin-spacing: none)
#show heading: it => place(hide(text(size: 1pt, it.body)))
#let mark(body) = heading(level: 1, outlined: true, bookmarked: true, body)
#let at(x, y, size, body) = place(top + left, dx: x, dy: y, { set text(size: size); body })
#let down(lead, body) = box(width: 1em, {
  set text(top-edge: 0.88em, bottom-edge: -0.12em, features: ("vert",))
  set par(leading: lead * 1em, spacing: 0pt, justify: false, first-line-indent: 0pt, linebreaks: "simple")
  set align(center)
  body
})
#let blank = box(width: 1em, height: 1em)
#let upright(body) = box(width: 1em, height: 1em, context {
  let w = measure(body).width
  let k = if w > 1em.to-absolute() { 1em.to-absolute() / w * 100% } else { 100% }
  place(center + horizon, scale(x: k, reflow: true, body))
})
#let side(n, body) = box(width: 1em, height: n * 1em, place(center + horizon, rotate(90deg, reflow: true, box(body))))
#let bold(body) = text(stroke: 0.03em, body)

${laid.map(sheet).join('\n#pagebreak()\n')}
`
}
