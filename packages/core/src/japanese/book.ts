// What a compiled Japanese book needs that a Latin one does not: indents as full-width spaces,
// readings and dots on its words, upright figures in vertical lines. Every output shares this.
import type { Block, Book, Run } from '../compile/ast'
import { uprightSpans } from './vertical'

/** A line that opens on a bracket or a dash takes no indent. */
const FLAT = /^[\u3000「『（〔［【〈《“〝―—…]/u

/**
 * A Japanese book's paragraphs with their indent written in them, as manuscripts and ebooks have
 * it. A writer who typed the full-width spaces keeps exactly theirs; a text without a single one
 * (typed for the web, or in Shiro with none) gets one before each paragraph that is not speech.
 */
export function indentJapanese(book: Book): Book {
  const has = (bs: Block[]): boolean =>
    bs.some((b) =>
      b.t === 'p'
        ? /^\u3000+[^\u3000]/u.test(b.runs[0]?.text ?? '')
        : b.t === 'quote' && has(b.blocks),
    )
  const body = book.sections.filter((s) => s.role === 'body')
  const typed = body.some((s) => has(s.blocks))
  const each = (bs: Block[]): Block[] =>
    bs.map((b): Block => {
      if (b.t === 'quote') return { ...b, blocks: each(b.blocks) }
      if (b.t !== 'p') return b
      const p = { ...b }
      delete p.first
      const text = p.runs.map((r) => r.text).join('')
      if (typed || !text.trim() || FLAT.test(text)) return p
      return { ...p, runs: [{ text: '　' }, ...p.runs] }
    })
  return {
    ...book,
    sections: book.sections.map((s) => (s.role === 'body' ? { ...s, blocks: each(s.blocks) } : s)),
  }
}

/** A run cut so that each figure standing upright in one square is a piece of its own. */
export function uprightPieces(text: string): { text: string; upright: boolean }[] {
  const out: { text: string; upright: boolean }[] = []
  let at = 0
  for (const s of uprightSpans(text)) {
    if (s.from > at) out.push({ text: text.slice(at, s.from), upright: false })
    out.push({ text: text.slice(s.from, s.to), upright: true })
    at = s.to
  }
  if (at < text.length) out.push({ text: text.slice(at), upright: false })
  return out
}

/** A run's words as HTML with their reading, dots and upright figures. `esc` escapes text. */
export function japaneseHtml(r: Run, esc: (s: string) => string, vertical: boolean): string {
  const words = vertical
    ? uprightPieces(r.text)
        .map((p) => (p.upright ? `<span class="tcy">${esc(p.text)}</span>` : esc(p.text)))
        .join('')
    : esc(r.text)
  // Brackets for a reader that shows no ruby.
  const read = r.ruby ? `<ruby>${words}<rp>（</rp><rt>${esc(r.ruby)}</rt><rp>）</rp></ruby>` : words
  return r.dots ? `<em class="dots">${read}</em>` : read
}

/**
 * The style a Japanese page adds, last: indents are in the text, lines break by its rules. `fonts`
 * is false when an export style names them.
 */
export function japaneseCss(vertical: boolean, epub: boolean, fonts = true): string {
  const css = `
body { ${fonts ? `font-family: ${JAPANESE_FONTS.mincho}, serif; ` : ''}line-break: strict; -webkit-line-break: strict; -epub-line-break: strict; word-break: normal; overflow-wrap: anywhere; hyphens: none; -webkit-hyphens: none; line-height: 1.8; }
p, p.first { text-indent: 0; hanging-punctuation: allow-end; }
rt { font-size: 0.5em; text-emphasis: none; -webkit-text-emphasis: none; }
em.dots { font-style: normal; text-emphasis: filled sesame; -webkit-text-emphasis: filled sesame; -epub-text-emphasis: filled sesame; }`
  if (!vertical) return css
  return `${css}
html { writing-mode: vertical-rl; -webkit-writing-mode: vertical-rl; -epub-writing-mode: vertical-rl; }
body { ${epub ? '' : 'max-width: none; max-height: 40em; margin: auto; '}text-orientation: mixed; -webkit-text-orientation: mixed; -epub-text-orientation: mixed; }
.tcy { text-combine-upright: all; -webkit-text-combine: horizontal; -epub-text-combine: horizontal; }
h1, h2, h3 { text-align: start; margin: 0 1em 0 2em; padding-top: 2em; line-height: 1.5; }
h1 .title { margin: 0 0.4em 0 0; }
.part h1 { margin: 0 30% 0 0; }
.title-page, .title-page .center { margin: 0 auto; text-align: center; }
.title-page { margin-right: 20%; }
.copyright { margin: 0; }
.dedication, .epigraph { margin: 0 25% 0 0; padding: 2em 0; }
.break { margin: 0 1em; }
hr.space { margin: 0 0.75em; }
blockquote { margin: 0 1em; padding-top: 2em; }
.callout { margin: 0 1em; padding: 0.9em 0.6em; }
.verse { margin: 0 1em; padding-top: 2em; }
.verse .line { padding-left: 0; padding-top: 1.5em; text-indent: -1.5em; }
.letter { margin: 0 1em; padding: 1.5em 0; }
figure, figure.full-page { margin: 0 1.2em; }
figure img { max-height: 100%; }
nav li { margin: 0 0.4em; }
section.notes { margin: 0 2em 0 0; }`
}

/**
 * The Japanese faces a device has: Apple's, Windows', Morisawa's universal-design ones, Android's
 * and Linux's. Named, since a reader or browser left to choose may take a Chinese one. Fixed
 * width only: a proportional face breaks the grid.
 */
export const JAPANESE_FONTS = {
  mincho:
    '"Hiragino Mincho ProN", "Yu Mincho", "BIZ UDMincho", "MS Mincho", "Noto Serif CJK JP", "Noto Serif JP", "Source Han Serif JP"',
  gothic:
    '"Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic", "BIZ UDGothic", "Meiryo", "Noto Sans CJK JP", "Noto Sans JP", "Source Han Sans JP"',
} as const
