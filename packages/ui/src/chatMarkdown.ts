// Shiro's chat replies as Markdown blocks, for the chat to show without HTML. Every piece of text
// keeps where it sits in the reply (`from`, `to`), so a reply still streaming can mark the stretch
// that just arrived. The marks themselves (`**`, `#`, `- `) are left out of the pieces.

export interface MdMarks {
  b?: true
  i?: true
  s?: true
  code?: true
  /** A web link the text points to (http, https or mailto only). */
  href?: string
}

/** Text shown as is: `text.slice(from, to)` of the reply. */
export interface MdSpan extends MdMarks {
  from: number
  to: number
}

/** A line's spans; lines in one block are shown with a line break between them. */
export type MdLine = MdSpan[]

export type MdBlock =
  | { kind: 'p'; from: number; lines: MdLine[] }
  | { kind: 'h'; from: number; level: number; lines: MdLine[] }
  | { kind: 'quote'; from: number; lines: MdLine[] }
  | { kind: 'code'; from: number; lines: MdLine[] }
  | { kind: 'hr'; from: number }
  | { kind: 'ul' | 'ol'; from: number; items: MdItem[] }
  | { kind: 'table'; from: number; head: MdLine[]; rows: MdLine[][] }

export interface MdItem {
  from: number
  /** How far the item is nested, from 0. */
  depth: number
  /** The number an ordered item was written with. */
  n?: number
  lines: MdLine[]
}

interface Line {
  from: number
  text: string
}

const BULLET = /^(\s*)([-*+]|(\d{1,9})[.)])\s+/
const HEADING = /^(#{1,6})\s+/
const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/
const FENCE = /^\s{0,3}(`{3,}|~{3,})/
const QUOTE = /^\s{0,3}>\s?/
const TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/

function lines(text: string): Line[] {
  const out: Line[] = []
  let from = 0
  for (const part of text.split('\n')) {
    out.push({ from, text: part })
    from += part.length + 1
  }
  return out
}

/** The reply's blocks, in order. */
export function chatBlocks(text: string): MdBlock[] {
  const all = lines(text)
  const out: MdBlock[] = []
  let para: MdBlock | null = null
  let list: Extract<MdBlock, { kind: 'ul' | 'ol' }> | null = null
  const end = () => {
    para = null
    list = null
  }
  for (let k = 0; k < all.length; k++) {
    const l = all[k]!
    const s = l.text
    if (!s.trim()) {
      end()
      continue
    }
    const fence = FENCE.exec(s)
    if (fence) {
      end()
      const block: MdBlock = { kind: 'code', from: l.from, lines: [] }
      for (k++; k < all.length; k++) {
        const c = all[k]!
        if (c.text.trim().startsWith(fence[1]!)) break
        block.lines.push(c.text ? [{ from: c.from, to: c.from + c.text.length, code: true }] : [])
      }
      out.push(block)
      continue
    }
    const heading = HEADING.exec(s)
    if (heading) {
      end()
      const at = heading[0].length
      const body = s.slice(at).replace(/\s+#+\s*$/, '')
      out.push({
        kind: 'h',
        from: l.from,
        level: heading[1]!.length,
        lines: [inline(s, at, at + body.length, l.from)],
      })
      continue
    }
    if (RULE.test(s)) {
      end()
      out.push({ kind: 'hr', from: l.from })
      continue
    }
    const next = all[k + 1]
    if (s.includes('|') && next && TABLE_RULE.test(next.text) && next.text.includes('|')) {
      end()
      const block: Extract<MdBlock, { kind: 'table' }> = {
        kind: 'table',
        from: l.from,
        head: cells(l),
        rows: [],
      }
      for (k += 2; k < all.length && all[k]!.text.includes('|') && all[k]!.text.trim(); k++)
        block.rows.push(cells(all[k]!))
      k--
      out.push(block)
      continue
    }
    const quote = QUOTE.exec(s)
    if (quote) {
      const piece = inline(s, quote[0].length, s.length, l.from)
      const last = out.at(-1)
      if (last?.kind === 'quote' && para === last) last.lines.push(piece)
      else {
        end()
        para = { kind: 'quote', from: l.from, lines: [piece] }
        out.push(para)
      }
      continue
    }
    const bullet = BULLET.exec(s)
    if (bullet) {
      const kind = bullet[3] ? 'ol' : 'ul'
      const depth = Math.floor(bullet[1]!.replace(/\t/g, '  ').length / 2)
      const item: MdItem = {
        from: l.from,
        depth,
        ...(bullet[3] ? { n: Number(bullet[3]) } : {}),
        lines: [inline(s, bullet[0].length, s.length, l.from)],
      }
      const current = list as Extract<MdBlock, { kind: 'ul' | 'ol' }> | null
      // A nested list of the other kind stays in the list it belongs to.
      if (current && (current.kind === kind || depth > 0)) current.items.push(item)
      else {
        para = null
        list = { kind, from: l.from, items: [item] }
        out.push(list)
      }
      continue
    }
    const current = list as Extract<MdBlock, { kind: 'ul' | 'ol' }> | null
    if (current && /^\s/.test(s)) {
      const lead = s.length - s.trimStart().length
      current.items.at(-1)!.lines.push(inline(s, lead, s.length, l.from))
      continue
    }
    list = null
    const piece = inline(s, 0, s.length, l.from)
    const open = para as MdBlock | null
    if (open && open.kind === 'p') open.lines.push(piece)
    else {
      para = { kind: 'p', from: l.from, lines: [piece] }
      out.push(para)
    }
  }
  return out
}

/** A table row's cells, without the pipes around them. */
function cells(l: Line): MdLine[] {
  const s = l.text
  const out: MdLine[] = []
  let start = 0
  let stop = s.length
  const first = s.indexOf('|')
  if (!s.slice(0, first).trim()) start = first + 1
  const last = s.lastIndexOf('|')
  if (last >= start && !s.slice(last + 1).trim()) stop = last
  let at = start
  for (let i = start; i <= stop; i++) {
    if (i === stop || (s[i] === '|' && s[i - 1] !== '\\')) {
      const cell = s.slice(at, i)
      const lead = cell.length - cell.trimStart().length
      out.push(inline(s, at + lead, at + cell.trimEnd().length, l.from))
      at = i + 1
    }
  }
  return out
}

const SPACE = /\s/
const PUNCT = /[!-/:-@[-`{-~]/
const WORD = /[\p{L}\p{M}\p{N}]/u

/** Where a run marked with `d` that opens at `open` (just after the marks) closes, or -1. */
function closing(s: string, d: string, open: number, to: number): number {
  if (open >= to || SPACE.test(s[open]!)) return -1
  for (let i = open + 1; i + d.length <= to; i++) {
    if (s[i] === '`') {
      const tick = s.indexOf('`', i + 1)
      if (tick !== -1 && tick < to) i = tick
      continue
    }
    if (s[i] === '\\') {
      i++
      continue
    }
    if (!s.startsWith(d, i) || SPACE.test(s[i - 1]!)) continue
    // A single mark is not part of a double one, and an underscore is not inside a word.
    if (d.length === 1 && (s[i + 1] === d || s[i - 1] === d)) {
      if (s[i + 1] === d) i++
      continue
    }
    if (d[0] === '_' && WORD.test(s[i + d.length] ?? '')) continue
    return i
  }
  return -1
}

/** The spans of `s.slice(from, to)`, a line starting at `base` in the reply. */
function inline(s: string, from: number, to: number, base: number, marks: MdMarks = {}): MdSpan[] {
  const out: MdSpan[] = []
  let start = from
  const flush = (end: number) => {
    if (end > start) push(out, { ...marks, from: base + start, to: base + end })
  }
  for (let i = from; i < to; i++) {
    const c = s[i]!
    if (c === '\\' && i + 1 < to && PUNCT.test(s[i + 1]!)) {
      flush(i)
      start = i + 1
      i++
      continue
    }
    if (c === '`') {
      let n = 1
      while (s[i + n] === '`') n++
      const ticks = '`'.repeat(n)
      const close = s.indexOf(ticks, i + n)
      if (close !== -1 && close + n <= to) {
        flush(i)
        let a = i + n
        let b = close
        if (s[a] === ' ' && s[b - 1] === ' ' && b - a > 2) {
          a++
          b--
        }
        if (b > a) push(out, { ...marks, code: true, from: base + a, to: base + b })
        i = close + n - 1
        start = close + n
        continue
      }
      i += n - 1
      continue
    }
    if (c === '[' && s[i + 1] === '[') {
      const close = s.indexOf(']]', i + 2)
      if (close !== -1 && close + 2 <= to) {
        flush(i)
        const bar = s.indexOf('|', i + 2)
        const a = bar !== -1 && bar < close ? bar + 1 : i + 2
        if (close > a) push(out, { ...marks, from: base + a, to: base + close })
        i = close + 1
        start = close + 2
        continue
      }
    }
    if (c === '[') {
      const m = /^\[([^\]]+)\]\(\s*<?([^\s)>]+)>?(?:\s+"[^"]*")?\s*\)/.exec(s.slice(i, to))
      if (m) {
        flush(i)
        const href = /^(https?:|mailto:)/i.test(m[2]!) ? { href: m[2]! } : {}
        out.push(...inline(s, i + 1, i + 1 + m[1]!.length, base, { ...marks, ...href }))
        i += m[0].length - 1
        start = i + 1
        continue
      }
    }
    if (c === 'h' && !marks.href && /^https?:\/\//.test(s.slice(i, i + 8))) {
      const before = s[i - 1]
      if (!before || !WORD.test(before)) {
        const m = /^https?:\/\/[^\s<>()]+/.exec(s.slice(i, to))!
        const url = m[0].replace(/[.,;:!?'"]+$/, '')
        flush(i)
        push(out, { ...marks, href: url, from: base + i, to: base + i + url.length })
        i += url.length - 1
        start = i + 1
        continue
      }
    }
    if (c === '*' || c === '_' || c === '~') {
      let n = 1
      while (s[i + n] === c) n++
      if (c === '~' && n !== 2) {
        i += n - 1
        continue
      }
      // An underscore inside a word is just an underscore.
      if (c === '_' && WORD.test(s[i - 1] ?? '')) {
        i += n - 1
        continue
      }
      const tries = c === '~' ? [2] : n >= 3 ? [3, 2, 1] : n === 2 ? [2, 1] : [1]
      let done = false
      for (const len of tries) {
        const d = c.repeat(len)
        const close = closing(s, d, i + len, to)
        if (close === -1) continue
        flush(i)
        const more: MdMarks =
          c === '~'
            ? { s: true }
            : len === 3
              ? { b: true, i: true }
              : len === 2
                ? { b: true }
                : { i: true }
        // Marks left over before this run (`***a** b*`) are shown as written.
        if (n > len) push(out, { ...marks, from: base + i, to: base + i + n - len })
        out.push(...inline(s, i + n, close, base, { ...marks, ...more }))
        i = close + len - 1
        start = close + len
        done = true
        break
      }
      if (!done) i += n - 1
      continue
    }
  }
  flush(to)
  return out
}

/** Adds a span, joined to the one before when they read as one. */
function push(out: MdSpan[], span: MdSpan) {
  const last = out.at(-1)
  if (
    last &&
    last.to === span.from &&
    last.b === span.b &&
    last.i === span.i &&
    last.s === span.s &&
    last.code === span.code &&
    last.href === span.href
  )
    last.to = span.to
  else out.push(span)
}
