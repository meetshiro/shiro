// A scene written the way each publishing site reads it. Every Japanese site has its own signs for
// a reading over a word and for emphasis dots, and none reads another's reliably: this is the
// conversion writers do by hand, or with a separate tool, for each chapter they post.
import type { Block, Run } from '../compile/ast'
import { parseBody } from '../compile/markdown'
import { escapeRuby } from './ruby'

export const PLATFORMS = [
  'narou',
  'kakuyomu',
  'alphapolis',
  'pixiv',
  'novelup',
  'hameln',
  'aozora',
  'plain',
] as const
export type Platform = (typeof PLATFORMS)[number]

/** The names the sites go by; `plain` has none (readings in brackets, for anywhere else). */
export const PLATFORM_NAMES: Record<Exclude<Platform, 'plain'>, string> = {
  narou: '小説家になろう',
  kakuyomu: 'カクヨム',
  alphapolis: 'アルファポリス',
  pixiv: 'pixiv',
  novelup: 'ノベルアップ＋',
  hameln: 'ハーメルン',
  aozora: '青空文庫',
}

/**
 * What a site takes: the longest base and reading of a ruby, and the longest chapter, in
 * characters. Absent where the site states none.
 */
export const PLATFORM_LIMITS: Record<
  Platform,
  { base?: number; reading?: number; chapter?: number }
> = {
  narou: { base: 10, reading: 10, chapter: 70000 },
  kakuyomu: { base: 20, reading: 50 },
  alphapolis: { chapter: 100000 },
  pixiv: { chapter: 300000 },
  novelup: { base: 50, reading: 50, chapter: 70000 },
  hameln: { base: 20, reading: 20 },
  aozora: {},
  plain: {},
}

/**
 * The blank lines between paragraphs: as in the manuscript, one between speech and narration (how
 * serials are laid out for a phone), or none (a prize).
 */
export type PlatformSpacing = 'none' | 'speech' | 'all'

export interface PlatformOptions {
  spacing?: PlatformSpacing
  /** The line that stands for a section break. */
  sceneBreak?: string
}

export interface PlatformIssue {
  kind: 'base' | 'reading' | 'chapter' | 'space' | 'both'
  /** The words it is about, or for a chapter its length. */
  text: string
  max?: number
}

export interface PlatformText {
  text: string
  /** Characters as the site shows them, without spaces, line breaks or readings. */
  characters: number
  issues: PlatformIssue[]
}

/** A sign that takes no dot. */
const NO_DOT = /[\s\p{P}\p{S}\u3000]/u

function rubyFor(site: Platform, base: string, reading: string): string {
  switch (site) {
    case 'alphapolis':
      return `#${base}__${reading}__#`
    case 'pixiv':
      return `[[rb:${base} > ${reading}]]`
    case 'plain':
      return `${base}（${reading}）`
    default:
      return `｜${base}《${reading}》`
  }
}

function dotsFor(site: Platform, text: string): string {
  switch (site) {
    case 'pixiv':
      return `[[emphasismark:${text}>﹅]]`
    case 'aozora':
      return `${text}［＃「${text}」に傍点］`
    case 'plain':
      return text
    // No dots of their own: one reading of a dot over each character.
    case 'narou':
    case 'novelup':
      return [...text].map((c) => (NO_DOT.test(c) ? c : `｜${c}《・》`)).join('')
    default:
      return `《《${text}》》`
  }
}

/** Words as they are, kept from reading as the site's signs. */
function plainFor(site: Platform, text: string): string {
  if (site === 'plain' || site === 'pixiv' || site === 'aozora') return text
  const t = escapeRuby(text)
  // Shōsetsuka ni Narō takes kana in brackets after kanji for a reading.
  return site === 'narou'
    ? t.replace(
        /(?<=[\p{sc=Han}々])([（(])(?=[\p{sc=Hiragana}\p{sc=Katakana}ー・]{1,10}[）)])/gu,
        '｜$1',
      )
    : t
}

/** A scene's (or a chapter's) Markdown as a site reads it, and what the site would refuse. */
export function platformText(
  markdown: string,
  site: Platform,
  opts: PlatformOptions = {},
): PlatformText {
  const issues: PlatformIssue[] = []
  const limits = PLATFORM_LIMITS[site]
  const once = new Set<string>()
  const flag = (i: PlatformIssue) => {
    const k = `${i.kind}\t${i.text}`
    if (!once.has(k)) {
      once.add(k)
      issues.push(i)
    }
  }
  let characters = 0
  const line = (rs: Run[]): string =>
    rs
      .map((r) => {
        if (r.br) return '\n'
        if (r.note) return `（${r.note}）`
        characters += r.text.replace(/\s/gu, '').length
        if (r.ruby) {
          if (limits.base && [...r.text].length > limits.base)
            flag({ kind: 'base', text: r.text, max: limits.base })
          if (limits.reading && [...r.ruby].length > limits.reading)
            flag({ kind: 'reading', text: r.ruby, max: limits.reading })
          if (site === 'narou' && /\s/u.test(r.ruby)) flag({ kind: 'space', text: r.ruby })
          // No site takes a reading and dots over the same words: the reading stays.
          if (r.dots && site !== 'plain') flag({ kind: 'both', text: r.text })
          return rubyFor(site, r.text, r.ruby)
        }
        return r.dots ? dotsFor(site, r.text) : plainFor(site, r.text)
      })
      .join('')

  /** Lines as posted; an empty string is a blank line, `break` a line for a section break. */
  const out: string[] = []
  const walk = (bs: Block[]) => {
    for (const b of bs)
      switch (b.t) {
        case 'p':
        case 'center':
          // A paragraph of a full-width space alone is a blank line the writer left.
          out.push(line(b.runs).replace(/^[\s\u3000]+$/u, ''))
          break
        case 'h': {
          const h = line(b.runs)
          out.push(site === 'aozora' ? `${h}［＃「${h}」は中見出し］` : h)
          break
        }
        case 'break':
          out.push('', opts.sceneBreak ?? '　　　＊', '')
          break
        case 'quote':
        case 'callout':
        case 'verse':
        case 'letter':
          walk(b.blocks)
          break
        case 'list':
          b.items.forEach(walk)
          break
        case 'texts':
          for (const m of b.messages) out.push(`${m.from ? `${m.from}「` : '「'}${line(m.runs)}」`)
          break
        case 'script':
          for (const e of b.els) if (e.role !== 'break') out.push(line(e.runs))
          break
        case 'table':
          for (const row of [b.head, ...b.rows]) if (row.length) out.push(row.map(line).join('　'))
          break
        case 'screen':
          for (const f of b.fields) if (f.runs.length) out.push(line(f.runs))
          break
        default:
      }
  }
  walk(parseBody(markdown, { noteCount: 0, notes: [] }))

  const speaks = (l: string) => /^\u3000*[「『（]/u.test(l)
  const spacing = opts.spacing ?? 'none'
  const lines: string[] = []
  out.forEach((l, i) => {
    const prev = out[i - 1]
    if (prev && l && (spacing === 'all' || (spacing === 'speech' && speaks(prev) !== speaks(l))))
      lines.push('')
    lines.push(l)
  })
  const text = `${lines.join('\n').replace(/^\n+|\n+$/g, '')}\n`
  if (limits.chapter && characters > limits.chapter)
    issues.unshift({ kind: 'chapter', text: String(characters), max: limits.chapter })
  return { text, characters, issues }
}
