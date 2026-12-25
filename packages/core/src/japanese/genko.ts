// Lengths as Japanese publishing counts them: characters on a grid. A prize asks for "100 sheets of
// 400-character paper", a contest for pages of 40 characters by 40 lines: both count the lines the
// text takes, so a line of dialogue of six characters takes a whole line. Readings (ruby) and
// marks never count.
import { plainProse } from '../prose/analyze'

/** A page as a grid: characters to a line, lines to a page. */
export interface PageGrid {
  chars: number
  lines: number
}

/** 400-character manuscript paper (原稿用紙), the measure every prize converts to. */
export const GENKO: PageGrid = { chars: 20, lines: 20 }

/** Marks that never start a line (JLREQ's line-start prohibition): they hang at the end of the last. */
const NO_START =
  /[、。，．・：；？！!?,.)\]）］｝〕〉》」』】〙〗〟’”ー々ゝゞヽヾ…‥―—ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ]/u
/** Of those, the ones manuscript paper hangs in the margin or in the last square: at most two. */
const HANGS = /[、。，．」』）〕】]/u
/** Brackets that never end a line. */
const NO_END = /[([（［｛〔〈《「『【〘〖〝‘“]/u

/** How wide a character is, in squares: half for Latin letters, digits and half-width kana. */
const squares = (c: string) => (/[\u0020-\u007e\uff61-\uff9f]/.test(c) ? 0.5 : 1)

/** The lines one paragraph takes on a grid, with the line-breaking rules of manuscript paper. */
export function gridLines(paragraph: string, chars: number): number {
  const cs = [...paragraph]
  if (!cs.length) return 1
  let lines = 1
  let used = 0
  let start = 0
  let i = 0
  while (i < cs.length) {
    const w = squares(cs[i]!)
    if (used + w <= chars) {
      used += w
      i++
      continue
    }
    // The line is full. Closing marks hang on it; else what may not start the next line takes the
    // character before it along, and an opening bracket left at the end goes down with its words.
    let hung = 0
    while (i < cs.length && hung < 2 && HANGS.test(cs[i]!)) {
      hung++
      i++
    }
    if (i >= cs.length) break
    let at = i
    if (!hung) {
      while (at > start + 1 && NO_START.test(cs[at]!)) at--
      while (at > start + 1 && NO_END.test(cs[at - 1]!)) at--
      // A run of marks as long as the line: it breaks where it must.
      if (at <= start + 1) at = i
    }
    lines++
    start = at
    i = at
    used = 0
  }
  return lines
}

/** The lines a text takes on a grid: each line of it is a paragraph, an empty one a blank line. */
export function textLines(text: string, chars: number): number {
  if (!text.trim()) return 0
  return text
    .replace(/\n+$/, '')
    .split('\n')
    .reduce((n, p) => n + gridLines(p, chars), 0)
}

/** Stand in for a paragraph's indent and for a section break while the markup is taken out. */
const INDENT = '\uE030'
const BREAK = '\uE031'

/**
 * A scene's Markdown as the lines its manuscript shows: one paragraph a line with its indent, a
 * line for a section break, no markup and no readings.
 */
export const manuscriptText = (markdown: string): string =>
  plainProse(
    markdown
      .replace(/^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/gm, `\n${BREAK}\n`)
      .replace(/^\u3000+/gm, (m) => INDENT.repeat(m.length)),
  )
    .replaceAll(INDENT, '\u3000')
    .replaceAll(BREAK, '\u3000')

/** Pages of a grid, from the lines the text takes. Any part of a page is a page. */
export const gridPages = (lines: number, grid: PageGrid = GENKO): number =>
  Math.ceil(lines / grid.lines)
