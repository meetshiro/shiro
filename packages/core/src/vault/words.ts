// Word counts for manuscripts. Counts what writers count: "l'eau" is one word, "well-known" is
// one word, numbers count, punctuation and markup do not. A word keeps its combining marks, so
// Hindi's vowel signs and virama stay inside it ("हिन्दी" is one word). Japanese is written without
// spaces, so each kanji and kana counts as one, as word processors count Japanese and Chinese.

import { stripRuby } from '../japanese/ruby'

const CJK = '\\p{sc=Han}\\p{sc=Hiragana}\\p{sc=Katakana}\\u30fc'
const PART = `(?:(?![${CJK}])[\\p{L}\\p{N}])[\\p{M}]*(?:(?![${CJK}])[\\p{L}\\p{M}\\p{N}])*`
const WORD = new RegExp(`[${CJK}]|${PART}(?:[’'-]${PART})*`, 'gu')
/** `![alt](path "caption"){width=50%}` */
const IMAGE =
  /!\[(?:\\.|[^\]\\])*\]\((?:<[^>\n]*>|[^)\s]*)(?:\s+"(?:\\.|[^"\\])*")?\)(?:\{[^{}\n]*\})?/g

/**
 * Strips what never counts: front matter-like fences, CriticMarkup comments, %%private notes%%,
 * images with their alt text and caption, inline HTML tags and comments, and what is markup and
 * not words: the mark of a footnote (its text counts), the address of a link, the target of a
 * wikilink that shows other words, and the words a substitution takes out, and the readings over Japanese words.
 */
function stripMarkup(text: string): string {
  return (
    stripRuby(text)
      .replace(IMAGE, ' ')
      .replace(/%%[\s\S]*?%%/g, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/\{>>[\s\S]*?<<\}/g, ' ')
      .replace(/\{--[\s\S]*?--\}/g, ' ')
      .replace(/\{~~[\s\S]*?~>([\s\S]*?)~~\}/g, '$1')
      .replace(/\[@[^\]]*\]/g, ' ')
      .replace(/\[\^[^\]\s]+\]:?/g, ' ')
      .replace(/\[\[(?:[^\]|\n]*\|)?([^\]\n]*)\]\]/g, '$1')
      .replace(/\]\((?:<[^>\n]*>|[^)\s]*)(?:\s+"(?:\\.|[^"\\])*")?\)/g, '] ')
      // Inline HTML tags (`<u>`, `<mark class="green">`, `<span lang="fr">`): their words stay.
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<\/?[a-zA-Z][^<>\n]*>/g, '')
  )
}

export function countWords(text: string): number {
  return stripMarkup(text).match(WORD)?.length ?? 0
}

/**
 * The characters of a text as a writer counts them, with and without spaces: a line break never
 * counts, and a character of two code units (an emoji, a rare ideogram) is one. Counted in one
 * pass with nothing built: it is asked at every pause in typing, for the whole scene.
 */
export function countChars(text: string): { all: number; solid: number } {
  let all = 0
  let solid = 0
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    if (c === 0x0a) continue
    // The first half of a pair: counted with its second half.
    if (c >= 0xd800 && c <= 0xdbff) {
      const d = text.charCodeAt(i + 1)
      if (d >= 0xdc00 && d <= 0xdfff) i++
    }
    all++
    if (!isSpace(c)) solid++
  }
  return { all, solid }
}

/** What `\s` matches. */
function isSpace(c: number): boolean {
  return (
    c === 0x20 ||
    (c >= 0x09 && c <= 0x0d) ||
    c === 0xa0 ||
    c === 0x1680 ||
    (c >= 0x2000 && c <= 0x200a) ||
    c === 0x2028 ||
    c === 0x2029 ||
    c === 0x202f ||
    c === 0x205f ||
    c === 0x3000 ||
    c === 0xfeff
  )
}
