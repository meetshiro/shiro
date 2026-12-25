import MarkdownIt from 'markdown-it'

type Md = InstanceType<typeof MarkdownIt>
type State = InstanceType<Md['inline']['State']>

/** A kanji, a kana, or a full-width sign. */
const CJK = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\u3000-\u303f\u30fb-\u30ff\uff01-\uff60…―]/u

/** Whether a character is Japanese (or Chinese) writing. */
export const isCjk = (c: string) => CJK.test(c)

/**
 * Emphasis against Japanese text. CommonMark tells the start of a `**` from its end by the spaces
 * around it, and Japanese has none: `これは**「重要」**です` was read as asterisks. A sign beside a
 * Japanese character counts as beside a space, as in the "CJK-friendly" amendment other readers
 * follow. Text in other scripts reads as before.
 */
export function cjkEmphasis(md: Md): Md {
  const Base = md.inline.State
  class Cjk extends Base {
    override scanDelims(start: number, canSplitWord: boolean): ReturnType<State['scanDelims']> {
      const r = super.scanDelims(start, canSplitWord)
      // Underscores never mark part of a word.
      if (!canSplitWord || (r.can_open && r.can_close)) return r
      const before = this.src[start - 1] ?? ' '
      const after = this.src[start + r.length] ?? ' '
      return {
        length: r.length,
        can_open: r.can_open || (!/\s/.test(after) && CJK.test(before)),
        can_close: r.can_close || (!/\s/.test(before) && CJK.test(after)),
      }
    }
  }
  md.inline.State = Cjk
  return md
}
