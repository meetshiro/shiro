// Ruby (furigana) and emphasis dots (bōten) in a scene's Markdown, in the notation Japanese writers
// already type and post: `｜漢字《かんじ》` for a reading over words, `漢字《かんじ》` when the words are
// all kanji and the reading all kana, `《《言葉》》` for dots beside words. A file stays readable in any
// editor, and goes to Kakuyomu as it is. A 《 that opens neither is written `｜《`.

/** A stretch of text with its reading over it, with dots beside it, or as it is. */
export interface RubyPiece {
  text: string
  /** The reading printed over (in vertical text, to the right of) the words. */
  ruby?: string
  /** Emphasis dots, one beside each character. */
  dots?: boolean
}

/** What a reading may sit over without a ｜ before it: kanji, with 々〆ヶ〇. */
const KANJI = '\\p{sc=Han}々〆ヶ〇'
/** What a reading is written in, for the form without ｜: kana, and the marks between them. */
const KANA = '\\p{sc=Hiragana}\\p{sc=Katakana}ー・゛゜ 　'

/**
 * The notation: an escaped 《, dots, a marked ruby, a kanji ruby. The parts of a ruby hold no
 * brackets and no line break; a base after ｜ is at most 60 characters, so a stray ｜ takes nothing.
 */
const SOURCE =
  `[｜|](《+)|` +
  // Dotted words may hold readings of their own.
  `《《((?:[^《》\\n｜|]|[｜|][^《》\\n｜|]{1,60}《[^《》\\n]{1,60}》)+)》》|` +
  `[｜|]([^《》\\n｜|]{1,60})《([^《》\\n]{1,60})》|` +
  `([${KANJI}]+)《([${KANA}]+)》`
const notation = () => new RegExp(SOURCE, 'gu')

/** Whether a text may hold the notation: asked before the work of reading it. */
export const hasRuby = (text: string): boolean => text.includes('《')

/** A text as its pieces, in order; one plain piece when it holds none of the notation. */
export function rubyPieces(text: string): RubyPiece[] {
  if (!hasRuby(text)) return text ? [{ text }] : []
  const out: RubyPiece[] = []
  const plain = (t: string) => {
    const last = out[out.length - 1]
    if (!t) return
    if (last && last.ruby === undefined && !last.dots) last.text += t
    else out.push({ text: t })
  }
  let at = 0
  for (const m of text.matchAll(notation())) {
    plain(text.slice(at, m.index))
    at = m.index + m[0].length
    if (m[1]) plain(m[1])
    else if (m[2]) for (const p of rubyPieces(m[2])) out.push({ ...p, dots: true })
    else out.push({ text: (m[3] ?? m[5])!, ruby: (m[4] ?? m[6])!.trim() })
  }
  plain(text.slice(at))
  return out
}

/** The words alone: readings gone, dotted words kept. What is counted, searched and read aloud. */
export function stripRuby(text: string): string {
  return hasRuby(text)
    ? rubyPieces(text)
        .map((p) => p.text)
        .join('')
    : text
}

/** Plain words written so that none of them reads back as the notation. */
export function escapeRuby(text: string): string {
  if (!hasRuby(text)) return text
  // Only what would be read as the notation is marked: 《題名》 in running text stays as typed.
  const reads = rubyPieces(text)
  if (reads.length === 1 && reads[0]!.text === text) return text
  return text.replace(/《+/g, '｜$&')
}

/** One piece in Shiro's notation. */
export function writeRuby(p: RubyPiece): string {
  const words = p.ruby ? `｜${p.text}《${p.ruby}》` : p.text
  if (p.dots) return `《《${words}》》`
  if (p.ruby) return words
  return escapeRuby(p.text)
}

/** Whether words and a reading can be written in the notation (no brackets, bars or line breaks). */
export const canRuby = (base: string, reading: string): boolean =>
  /^[^《》\n｜|]{1,60}$/u.test(base) && /^[^《》\n]{1,60}$/u.test(reading.trim())

/**
 * A line break in the source between two Japanese characters, which stands for nothing: Markdown
 * reads a line break as a space, and Japanese has none between its words.
 */
const WIDE =
  '\\p{sc=Han}\\p{sc=Hiragana}\\p{sc=Katakana}\\u3000-\\u303f\\u30fb-\\u30ff\\uff01-\\uff60…‥―—'
export const CJK_BREAK = new RegExp(`(?<=[${WIDE}])[ \\t]*\\n[ \\t]*(?=[${WIDE}])`, 'gu')
const ENDS_WIDE = new RegExp(`[${WIDE}]$`, 'u')
const STARTS_WIDE = new RegExp(`^[${WIDE}]`, 'u')
/** Whether a line break between these two texts is no space at all: both sides are Japanese. */
export const joinsTight = (before: string, after: string): boolean =>
  ENDS_WIDE.test(before) && STARTS_WIDE.test(after)
