/**
 * The marks a letter can lose and stay the same letter to someone searching, in text split into
 * letters and marks (NFD): accents, Arabic and Hebrew points, the nukta. Never all of `\p{M}`: the
 * vowels of Devanagari are marks too, and without them की, का and के are one word; nor the dots
 * that make が of か.
 */
export const ACCENTS =
  /(?=\p{M})(?![\u3099\u309a])[\p{sc=Inherited}\p{sc=Latin}\p{sc=Greek}\p{sc=Cyrillic}\p{sc=Arabic}\p{sc=Hebrew}]|\u093c/gu

/** The consonants each nasal letter is written before, when it is not written as a dot. */
const NASALS: [string, string][] = [
  ['ङ', '\u0915-\u0918'],
  ['ञ', '\u091a-\u091d'],
  ['ण', '\u091f-\u0922'],
  ['न', '\u0924-\u0927'],
  ['म', '\u092a-\u092d'],
]
const NASAL = `(?:[\u0901\u0902]|${NASALS.map(([n, c]) => `${n}\u094d(?=[${c}])`).join('|')})`
/** Letters with their nukta in one character, by the letter without it. */
const WHOLE: Record<string, string> = {
  न: '\u0929',
  र: '\u0931',
  क: '\u0958',
  ख: '\u0959',
  ग: '\u095a',
  ज: '\u095b',
  ड: '\u095c',
  ढ: '\u095d',
  फ: '\u095e',
  य: '\u095f',
}

/**
 * The pattern of a Hindi text that finds it however it is spelled: with or without its nukta (ज़रा,
 * जरा), its nasal as a dot, a chandrabindu or a letter (हिंदी, हिन्दी; आँख, आंख), and its letters
 * stored in one character or two. Null for text without Devanagari.
 */
export function devanagariPattern(text: string): string | null {
  if (!/[\u0900-\u097f]/.test(text)) return null
  const t = text.normalize('NFD')
  let out = ''
  for (let i = 0; i < t.length; i++) {
    const c = t[i]!
    const nasal = NASALS.find(([n]) => n === c)
    if (c === '\u093c') continue
    if (c === '\u0901' || c === '\u0902') out += NASAL
    else if (nasal && t[i + 1] === '\u094d' && new RegExp(`[${nasal[1]}]`).test(t[i + 2] ?? '')) {
      out += NASAL
      i++
    } else if (/[\u0915-\u0939]/.test(c))
      out += WHOLE[c] ? `(?:${c}\u093c?|${WHOLE[c]})` : `${c}\u093c?`
    else out += c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  }
  return out
}
