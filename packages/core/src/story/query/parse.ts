import { isOrderKind, type OrderKind } from '../order'
import {
  QueryError,
  SOURCES,
  type Cond,
  type Expr,
  type Measure,
  type Op,
  type Query,
  type Source,
} from './types'

/**
 * The query language's text form (docs/analysis section 9.1), read into its JSON form (9.2).
 * Keywords are English in both languages. Names in quotes that match a World entry or one of its
 * aliases are written by id, so a rename never breaks a saved query.
 */

type Tok =
  | { t: 'str'; v: string; at: number }
  | { t: 'num'; v: number; at: number }
  | { t: 'dur'; v: number; at: number }
  | { t: 'word'; v: string; at: number }
  | { t: 'item'; v: string; at: number }
  | { t: 'op'; v: string; at: number }
  | { t: 'end'; at: number }

const UNIT: Record<string, number> = { m: 1, h: 60, d: 1440, w: 10080 }
const QUOTES: Record<string, string> = { '"': '"', '“': '”', "'": "'", '«': '»' }

function lex(s: string): Tok[] {
  const out: Tok[] = []
  let i = 0
  while (i < s.length) {
    const c = s[i]!
    if (/\s/.test(c)) {
      i++
      continue
    }
    const close = QUOTES[c]
    if (close) {
      const end = s.indexOf(close, i + 1)
      if (end < 0) throw new QueryError('A quote is not closed.', i)
      out.push({ t: 'str', v: s.slice(i + 1, end).replace(/^\s+|\s+$/g, ''), at: i })
      i = end + 1
      continue
    }
    if (c === '$') {
      const m = /^\$(?:\.([\w.]+))?/.exec(s.slice(i))!
      out.push({ t: 'item', v: m[1] ?? '', at: i })
      i += m[0].length
      continue
    }
    const two = s.slice(i, i + 2)
    if (two === '!=' || two === '<=' || two === '>=') {
      out.push({ t: 'op', v: two, at: i })
      i += 2
      continue
    }
    if ('=<>+-()[],'.includes(c)) {
      // A minus sign before a digit, after an operator or at the start, is part of the number.
      const prev = out[out.length - 1]
      if (c === '-' && /\d/.test(s[i + 1] ?? '') && (!prev || prev.t === 'op')) {
        const m = /^-\d+(?:\.\d+)?/.exec(s.slice(i))!
        out.push({ t: 'num', v: Number(m[0]), at: i })
        i += m[0].length
        continue
      }
      out.push({ t: 'op', v: c, at: i })
      i++
      continue
    }
    const m = /^[\w][\w.:-]*/.exec(s.slice(i))
    if (!m) throw new QueryError(`Shiro does not know "${c}" here.`, i)
    const w = m[0]
    if (/^\d+(?:\.\d+)?$/.test(w)) out.push({ t: 'num', v: Number(w), at: i })
    else if (/^\d+(?:\.\d+)?[mhdw]$/.test(w))
      out.push({ t: 'dur', v: Number(w.slice(0, -1)) * UNIT[w.slice(-1)]!, at: i })
    else out.push({ t: 'word', v: w, at: i })
    i += w.length
  }
  out.push({ t: 'end', at: s.length })
  return out
}

export interface ParseOptions {
  /** A name in quotes as an entry id (`entry:<id>`), when it names one. */
  entryId?: (name: string) => string | null
}

/** Paths whose values are text, never entry names: their strings are left as written. */
const TEXT_PATHS = new Set([
  'title',
  'text',
  'synopsis',
  'status',
  'label',
  'chapter',
  'book',
  'check',
  'severity',
  'message',
  'quote',
  'note',
  'by',
  'stance',
  'how',
  'kind',
  'shelf',
  'state',
  'type',
  'keywords',
  'story_time',
])

const lastSegment = (p: string) => p.split('.').pop() ?? p
const ENDS = new Set(['as', 'by', 'show', 'order', 'limit', 'and', 'or'])

class Parser {
  private i = 0
  constructor(
    private readonly toks: Tok[],
    private readonly opts: ParseOptions,
  ) {}

  private get cur(): Tok {
    return this.toks[this.i]!
  }
  private peek(n = 1): Tok {
    return this.toks[Math.min(this.i + n, this.toks.length - 1)]!
  }
  private isWord(w: string, t: Tok = this.cur): boolean {
    return t.t === 'word' && t.v.toLowerCase() === w
  }
  private isOp(o: string, t: Tok = this.cur): boolean {
    return t.t === 'op' && t.v === o
  }
  private word(w: string) {
    if (!this.isWord(w)) throw this.fail(`Expected "${w}".`)
    this.i++
  }
  private op(o: string) {
    if (!this.isOp(o)) throw this.fail(`Expected "${o}".`)
    this.i++
  }
  private fail(msg: string) {
    return new QueryError(msg, this.cur.at)
  }

  done(): boolean {
    return this.cur.t === 'end'
  }

  query(): Query {
    const src = this.cur
    if (src.t !== 'word' || !SOURCES.includes(src.v.toLowerCase() as Source))
      throw this.fail(
        'A query starts with scenes, chapters, books, entries, facts, marks or findings.',
      )
    this.i++
    const q: Query = { source: src.v.toLowerCase() as Source }
    const ty = this.cur
    if (
      ty.t === 'word' &&
      !['where', 'as', 'in', 'by', 'show', 'order', 'limit'].includes(ty.v.toLowerCase())
    ) {
      q.type = ty.v
      this.i++
    }
    if (this.isWord('where')) {
      this.i++
      q.where = this.cond()
    }
    for (;;) {
      if (this.isWord('as') && this.isWord('of', this.peek())) {
        this.i += 2
        q.asOf = this.position()
      } else if (this.isWord('in')) {
        this.i++
        if (this.isWord('order')) this.i++
        const k = this.cur
        const kind = k.t === 'word' ? (k.v.startsWith('field:') ? k.v : k.v.toLowerCase()) : ''
        if (!isOrderKind(kind))
          throw this.fail('Orders are reading, story, chronology, release or field:<key>.')
        q.order = kind as OrderKind
        this.i++
        if (this.isWord('order')) this.i++
      } else if (this.isWord('by')) {
        this.i++
        const g = this.cur
        if (g.t !== 'word') throw this.fail('Group by chapter, book, pov, label, status or a path.')
        q.by = g.v
        this.i++
      } else if (this.isWord('show')) {
        this.i++
        const m = this.cur
        const measures: Measure[] = ['count', 'sum', 'avg', 'min', 'max', 'first', 'last', 'list']
        if (m.t !== 'word' || !measures.includes(m.v.toLowerCase() as Measure))
          throw this.fail('Show count, sum, avg, min, max, first, last or list.')
        this.i++
        const measure = m.v.toLowerCase() as Measure
        if (measure === 'count') q.show = { measure }
        else {
          const p = this.cur
          if (p.t !== 'word') throw this.fail(`Show ${measure} of which path?`)
          this.i++
          q.show = { measure, path: p.v }
        }
      } else if (this.isWord('order') && this.isWord('by', this.peek())) {
        this.i += 2
        const p = this.cur
        if (p.t !== 'word') throw this.fail('Order by which path?')
        this.i++
        q.sort = { path: p.v }
        if (this.isWord('desc')) {
          this.i++
          q.sort.desc = true
        } else if (this.isWord('asc')) this.i++
      } else if (this.isWord('limit')) {
        this.i++
        const n = this.cur
        if (n.t !== 'num' || n.v < 0) throw this.fail('Limit takes a number.')
        this.i++
        q.limit = Math.floor(n.v)
      } else break
    }
    return q
  }

  private position(): string {
    const t = this.cur
    if (t.t === 'word') {
      this.i++
      return t.v.toLowerCase() === 'here' ||
        t.v.toLowerCase() === 'start' ||
        t.v.toLowerCase() === 'end'
        ? t.v.toLowerCase()
        : t.v
    }
    if (t.t === 'str') {
      this.i++
      return t.v.startsWith('[[') ? t.v : `[[${t.v}]]`
    }
    throw this.fail('As of a scene, here, start or end.')
  }

  cond(): Cond {
    const list = [this.and()]
    while (this.isWord('or')) {
      this.i++
      list.push(this.and())
    }
    return list.length === 1 ? list[0]! : { any: list }
  }

  private and(): Cond {
    const list = [this.unary()]
    while (this.isWord('and')) {
      this.i++
      list.push(this.unary())
    }
    return list.length === 1 ? list[0]! : { all: list }
  }

  private unary(): Cond {
    if (this.isWord('not')) {
      this.i++
      return { not: this.unary() }
    }
    if (this.isOp('(')) {
      this.i++
      const c = this.cond()
      this.op(')')
      return c
    }
    if (this.isWord('exists')) {
      this.i++
      if (this.isOp('(')) {
        this.i++
        const q = this.query()
        this.op(')')
        return { exists: q }
      }
      return { exists: this.query() }
    }
    const fn = this.cur.t === 'word' ? this.cur.v.toLowerCase() : ''
    if (['marked', 'knows', 'before', 'after'].includes(fn) && this.isOp('(', this.peek())) {
      this.i += 2
      if (fn === 'marked') {
        const k = this.cur
        if (k.t !== 'word' && k.t !== 'str') throw this.fail('marked(kind) takes a mark kind.')
        this.i++
        this.op(')')
        return { marked: k.v }
      }
      const a = this.expr()
      if (fn === 'knows') {
        this.op(',')
        const b = this.expr()
        this.op(')')
        return { knows: [a, b] }
      }
      this.op(')')
      return fn === 'before' ? { before: a } : { after: a }
    }
    return this.comparison()
  }

  private comparison(): Cond {
    const left = this.expr()
    let op: Op | null = null
    if (this.isWord('is')) {
      this.i++
      if (this.isWord('not')) {
        this.i++
        this.word('empty')
        return this.make(left, 'is not empty')
      }
      this.word('empty')
      return this.make(left, 'is empty')
    }
    const t = this.cur
    if (t.t === 'op' && ['=', '!=', '<', '<=', '>', '>='].includes(t.v)) {
      op = t.v as Op
      this.i++
    } else if (this.isWord('has')) {
      this.i++
      op = 'has'
      if (this.isWord('any')) {
        this.i++
        op = 'has any'
      } else if (this.isWord('all')) {
        this.i++
        op = 'has all'
      }
    } else if (this.isWord('contains')) {
      this.i++
      op = 'contains'
    } else if (
      this.isWord('in') &&
      (this.isOp('[', this.peek()) || this.peek().t === 'item' || this.peek().t === 'str')
    ) {
      this.i++
      op = 'in'
    }
    if (!op) return { truthy: left }
    const right = this.expr(op !== 'contains' ? left : undefined)
    return this.make(left, op, right)
  }

  private make(left: Expr, op: Op, right?: Expr): Cond {
    if ('path' in left && (!right || 'value' in right))
      return right ? { path: left.path, op, value: right.value } : { path: left.path, op }
    return right ? { left, op, right } : { left, op }
  }

  expr(against?: Expr): Expr {
    let e = this.term(against)
    while (this.isOp('-') || this.isOp('+')) {
      const minus = this.isOp('-')
      this.i++
      const r = this.term()
      e = minus ? { minus: [e, r] } : { plus: [e, r] }
    }
    return e
  }

  private literal(v: string, against?: Expr): unknown {
    const path =
      against && 'path' in against ? against.path : against && 'item' in against ? against.item : ''
    if (!path || TEXT_PATHS.has(lastSegment(path))) return v
    return this.opts.entryId?.(v) ?? v
  }

  private term(against?: Expr): Expr {
    const t = this.cur
    if (t.t === 'str') {
      this.i++
      return { value: this.literal(t.v, against) }
    }
    if (t.t === 'num') {
      this.i++
      return { value: t.v }
    }
    if (t.t === 'dur') {
      this.i++
      return { duration: t.v }
    }
    if (t.t === 'item') {
      this.i++
      return { item: t.v }
    }
    if (this.isOp('[')) {
      this.i++
      const list: unknown[] = []
      while (!this.isOp(']')) {
        const x = this.term(against)
        if (!('value' in x)) throw this.fail('A list holds values.')
        list.push(x.value)
        if (this.isOp(',')) this.i++
        else if (!this.isOp(']')) throw this.fail('Expected "," or "]".')
      }
      this.i++
      return { value: list }
    }
    if (t.t === 'word') {
      const w = t.v.toLowerCase()
      if (w === 'true' || w === 'false') {
        this.i++
        return { value: w === 'true' }
      }
      if (w === 'here' || w === 'start' || w === 'end') {
        this.i++
        return { position: w }
      }
      if (w === 'reader') {
        this.i++
        return { reader: true }
      }
      if (w === 'fact' && this.isOp('(', this.peek())) {
        this.i += 2
        const a = this.expr()
        this.op(',')
        const ty = this.cur
        if (ty.t !== 'word' && ty.t !== 'str')
          throw this.fail('fact(entry, type) takes a fact type.')
        this.i++
        this.op(')')
        return { fact: [a, ty.v] }
      }
      if (ENDS.has(w)) throw this.fail(`Expected a path or a value before "${t.v}".`)
      this.i++
      return { path: t.v }
    }
    throw this.fail(
      t.t === 'end' ? 'The query stops too soon.' : `Unexpected "${(t as { v: unknown }).v}".`,
    )
  }
}

/** Reads a query's text form. Throws a `QueryError` with where it went wrong. */
export function parseQuery(text: string, opts: ParseOptions = {}): Query {
  const p = new Parser(lex(text), opts)
  const q = p.query()
  if (!p.done()) throw new QueryError('Shiro did not understand the end of this query.', -1)
  return { v: 1, ...q }
}

/** Reads a condition alone, as a check's `expect` holds it. */
export function parseCondition(text: string, opts: ParseOptions = {}): Cond {
  const p = new Parser(lex(text), opts)
  const c = p.cond()
  if (!p.done()) throw new QueryError('Shiro did not understand the end of this condition.', -1)
  return c
}

/** A query as files hold it: the JSON form, or text. Null when it is neither. */
export function readQuery(v: unknown, opts: ParseOptions = {}): Query | null {
  if (typeof v === 'string') {
    try {
      return parseQuery(v, opts)
    } catch {
      return null
    }
  }
  if (v && typeof v === 'object' && SOURCES.includes((v as Query).source)) return v as Query
  return null
}

// ---------------------------------------------------------------- back to text

const q = (s: string) => `"${s.replace(/"/g, '“')}"`

function valueText(v: unknown, nameOf: (id: string) => string | null): string {
  if (typeof v === 'string') {
    if (v.startsWith('entry:')) return q(nameOf(v.slice(6)) ?? v)
    return q(v)
  }
  if (Array.isArray(v)) return `[${v.map((x) => valueText(x, nameOf)).join(', ')}]`
  return String(v)
}

function exprText(e: Expr, nameOf: (id: string) => string | null): string {
  if ('path' in e) return e.path
  if ('item' in e) return e.item ? `$.${e.item}` : '$'
  if ('value' in e) return valueText(e.value, nameOf)
  if ('position' in e) return e.position
  if ('reader' in e) return 'reader'
  if ('duration' in e) {
    const d = e.duration
    return d % 10080 === 0
      ? `${d / 10080}w`
      : d % 1440 === 0
        ? `${d / 1440}d`
        : d % 60 === 0
          ? `${d / 60}h`
          : `${d}m`
  }
  if ('minus' in e) return `${exprText(e.minus[0], nameOf)} - ${exprText(e.minus[1], nameOf)}`
  if ('plus' in e) return `${exprText(e.plus[0], nameOf)} + ${exprText(e.plus[1], nameOf)}`
  return `fact(${exprText(e.fact[0], nameOf)}, ${e.fact[1]})`
}

export function conditionText(c: Cond, nameOf: (id: string) => string | null = () => null): string {
  const inner = (x: Cond) =>
    'all' in x || 'any' in x ? `(${conditionText(x, nameOf)})` : conditionText(x, nameOf)
  if ('all' in c) return c.all.map(inner).join(' and ')
  if ('any' in c) return c.any.map(inner).join(' or ')
  if ('not' in c) return `not ${inner(c.not)}`
  if ('exists' in c) return `exists (${queryText(c.exists, nameOf)})`
  if ('marked' in c) return `marked(${c.marked})`
  if ('knows' in c) return `knows(${exprText(c.knows[0], nameOf)}, ${exprText(c.knows[1], nameOf)})`
  if ('before' in c) return `before(${exprText(c.before, nameOf)})`
  if ('after' in c) return `after(${exprText(c.after, nameOf)})`
  if ('truthy' in c) return exprText(c.truthy, nameOf)
  const left = 'path' in c ? c.path : exprText(c.left, nameOf)
  if (c.op === 'is empty' || c.op === 'is not empty') return `${left} ${c.op}`
  const right = 'path' in c ? valueText(c.value, nameOf) : c.right ? exprText(c.right, nameOf) : ''
  return `${left} ${c.op} ${right}`
}

/** A query in its text form, entries by name: what the builders show under their menus. */
export function queryText(qy: Query, nameOf: (id: string) => string | null = () => null): string {
  const parts: string[] = [qy.source]
  if (qy.type) parts.push(qy.type)
  if (qy.where) parts.push('where', conditionText(qy.where, nameOf))
  if (qy.asOf) parts.push('as of', qy.asOf)
  if (qy.order) parts.push('in', qy.order, 'order')
  if (qy.by) parts.push('by', qy.by)
  if (qy.show) parts.push('show', qy.show.measure, ...(qy.show.path ? [qy.show.path] : []))
  if (qy.sort) parts.push('order by', qy.sort.path, ...(qy.sort.desc ? ['desc'] : []))
  if (qy.limit !== undefined) parts.push('limit', String(qy.limit))
  return parts.join(' ')
}
