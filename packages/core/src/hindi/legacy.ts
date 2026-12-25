import { LEGACY, TO_KRUTI, type LegacyFont } from './legacy-data'
import { tidyDevanagari } from './proof'

export type { LegacyFont } from './legacy-data'

// Hindi typed before Unicode, in Kruti Dev, DevLys, Chanakya or Walkman Chanakya: the file holds
// "jke" and the font draws राम. Opened anywhere else it reads as nonsense, so it is turned into
// real letters on the way in.

const C = '[\\u0915-\\u0939\\u0958-\\u095f]\\u093c?'
/** Consonants joined into one letter, and the signs it may carry. */
const CLUSTER = `${C}(?:\\u094d[\\u200c\\u200d]?${C})*`
const SIGNS = '(?:\\u094d[\\u200c\\u200d]?|[\\u093e-\\u094c\\u0962\\u0963\\u0901-\\u0903]*)'

/** What a font names itself in a document: "Kruti Dev 010", "DevLys 040", "Chanakya". */
export function legacyFont(name: string | undefined): LegacyFont | null {
  const n = (name ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
  if (/^(?:krutidev|krutipad|kruti|krdev)/.test(n)) return 'krutidev'
  if (/^devlys/.test(n)) return 'devlys'
  if (/^walkman.*chanakya/.test(n)) return 'walkman'
  // Chanakya Unicode and Chanakya Uni hold real letters.
  if (/^chanakya/.test(n) && !/uni/.test(n)) return 'chanakya'
  return null
}

interface Table {
  map: Map<string, string>
  longest: number
}
const tables = new Map<string, Table>()
function table(id: string, ...from: string[]): Table {
  let t = tables.get(id)
  if (!t) {
    const map = new Map<string, string>()
    for (const s of from) {
      const all = s.split(' ')
      for (let i = 0; i + 1 < all.length; i += 2) map.set(all[i]!, all[i + 1]!)
    }
    t = { map, longest: Math.max(...[...map.keys()].map((k) => k.length)) }
    tables.set(id, t)
  }
  return t
}
function swap(text: string, { map, longest }: Table): string {
  let out = ''
  for (let i = 0; i < text.length;) {
    let n = Math.min(longest, text.length - i)
    for (; n > 0; n--) {
      const to = map.get(text.slice(i, i + n))
      if (to !== undefined) {
        out += to
        break
      }
    }
    if (!n) out += text[i]
    i += n || 1
  }
  return out
}

/** The code each font types a short i in, and its mark for an r over the letter. */
const MARKS: Record<LegacyFont, [string, string]> = {
  krutidev: ['f', 'Z'],
  devlys: ['f', 'Z'],
  walkman: ['f', 'Z'],
  chanakya: ['ç', 'ü'],
}

/** Word keeps some of these fonts' letters in a private range: the byte each stands for, as text. */
const plainBytes = (s: string) =>
  s.replace(/[\uf020-\uf0ff]+/g, (m) =>
    new TextDecoder('windows-1252').decode(Uint8Array.from(m, (c) => c.charCodeAt(0) - 0xf000)),
  )

/** Text typed in a legacy font, as Unicode. */
export function legacyToUnicode(text: string, font: LegacyFont = 'krutidev'): string {
  // Real letters set in such a font by mistake are real letters still.
  if (/[\u0900-\u097f]/.test(text)) return text
  const [i, reph] = MARKS[font]
  let t = plainBytes(text)
  // Word turns the straight quotes these fonts draw ष् and श् with into curly ones.
  if (font !== 'chanakya') t = t.replace(/[“”](?=k)/g, '"').replace(/[‘’](?=k)/g, "'")
  t = swap(
    t,
    font === 'devlys' ? table(font, LEGACY.krutidev, LEGACY.devlys) : table(font, LEGACY[font]),
  )
  // The short i stands before its letters in these fonts, and after them in Unicode.
  if (font !== 'chanakya')
    t = t
      .replace(new RegExp(`Æ(${CLUSTER})`, 'gu'), 'र्$1ि')
      .replace(new RegExp(`É(${CLUSTER})`, 'gu'), 'र्$1िं')
      .replace(new RegExp(`Ç(${CLUSTER})`, 'gu'), '$1िं')
  t = t
    .replace(new RegExp(`${i}(${CLUSTER})`, 'gu'), '$1ि')
    // The hook over a letter is an r said before it.
    .replace(new RegExp(`(?<![\\u094d\\u200c\\u200d])(${CLUSTER}${SIGNS})${reph}`, 'gu'), 'र्$1')
    .replaceAll(i, 'ि')
  // A colon and a visarga are one key: after a space, or after a word of telling, it is a colon.
  t = t
    .replace(/ ः/g, ':')
    .replace(/ः(?=[\s“"‘]*(?:[“"‘]|$|\n))/gu, (m, at: number) =>
      /(?:त|नम|पुन|प्राय|प्रात|स्वत|क्रमश|मूलत|वस्तुत|छ)$/u.test(t.slice(Math.max(0, at - 8), at))
        ? m
        : `:${m.slice(1)}`,
    )
  return tidyDevanagari(t)
}

/** Unicode text for a page set in Kruti Dev. What the font cannot draw stays as it is. */
export function unicodeToKruti(text: string): string {
  const t = text
    .normalize('NFC')
    .replace(new RegExp(`(?<![\\u094d\\u200c\\u200d])र्(${CLUSTER}${SIGNS})`, 'gu'), '$1Z')
    .replace(new RegExp(`(?<![\\u094d\\u200c\\u200d])(${CLUSTER})ि`, 'gu'), 'f$1')
    .replace(/…/g, '...')
    .replace(/[–—]/g, '-')
  return swap(t, table('to', TO_KRUTI)).replace(/ः/g, '%')
}

/** The commonest words of any Hindi page, as Kruti Dev and its kin hold them. */
const KRUTI_WORDS =
  /(?<![A-Za-z])(?:ds|dh|dk|dks|gS|gSa|esa|ls|vkSj|us|ij|Hkh|ugha|Fkk|Fkh|Fks|og|;g|fd|,d|rks|gh|eSa|mlds|mldh|mlus|dj|gks|x;k|jgk|jgh)(?![A-Za-z])/g
const CHANAKYA_WORDS = /(?:·ð¤|·Ô¤|·¤æ|·¤è|·¤æð|ãñU?|×ð´|âð|¥æñÚU|Ùð|Âý|ÙãUè´|Íæ)/g

/** The legacy font some text without a font name reads as, or null when it is not Hindi in one. */
export function guessLegacy(text: string): LegacyFont | null {
  const sample = text.slice(0, 20000)
  if (/[\u0900-\u097f]/.test(sample)) return null
  const words = sample.split(/\s+/).filter(Boolean).length
  if (words < 4) return null
  if ((sample.match(KRUTI_WORDS)?.length ?? 0) >= Math.max(2, words / 12)) return 'krutidev'
  if ((sample.match(CHANAKYA_WORDS)?.length ?? 0) >= Math.max(3, words / 8)) return 'chanakya'
  return null
}
