import { legacyToUnicode } from './legacy'

// Two keyboards Hindi is typed on, by the place of the key, so they work whatever layout the
// computer is set to: InScript, the Indian government's standard, and Remington, the typewriter's,
// which is the one Kruti Dev is typed on.

/** The Latin sign each key gives on an American keyboard, plain and with Shift. */
const US: Record<string, string> = {
  Backquote: '`~',
  Digit1: '1!',
  Digit2: '2@',
  Digit3: '3#',
  Digit4: '4$',
  Digit5: '5%',
  Digit6: '6^',
  Digit7: '7&',
  Digit8: '8*',
  Digit9: '9(',
  Digit0: '0)',
  Minus: '-_',
  Equal: '=+',
  BracketLeft: '[{',
  BracketRight: ']}',
  Backslash: '\\|',
  Semicolon: ';:',
  Quote: '\'"',
  Comma: ',<',
  Period: '.>',
  Slash: '/?',
}

/** The sign a key gives on an American keyboard, or '' for a key that writes nothing. */
export function usKey(code: string, shift: boolean): string {
  if (/^Key[A-Z]$/.test(code)) return shift ? code[3]! : code[3]!.toLowerCase()
  return US[code]?.[shift ? 1 : 0] ?? ''
}

const pairs = (s: string) => new Map(s.split(' ').map((p) => [p[0]!, p.slice(1)] as const))
/**
 * InScript. Shift and the last key give a question mark in place of य़, which Hindi does not use
 * and which leaves the layout with no question mark at all.
 */
const INSCRIPT = pairs(
  '`ॊ ~ऒ !ऍ @ॅ #्र $र् %ज्ञ ^त्र &क्ष *श्र (( )) -- _ः =ृ +ऋ ' +
    'qौ Qऔ wै Wऐ eा Eआ rी Rई tू Tऊ yब Yभ uह Uङ iग Iघ oद Oध pज Pझ [ड {ढ ]़ }ञ \\ॉ |ऑ ' +
    'aो Aओ sे Sए d् Dअ fि Fइ gु Gउ hप Hफ jर Jऱ kक Kख lत Lथ ;च :छ \'ट "ठ ' +
    'zॆ Zऎ xं Xँ cम Cण vन Vऩ bव Bऴ nल Nळ mस Mश ,, <ष .. >। /य ??',
)

export type HindiKeyboard = 'inscript' | 'remington' | 'gail'

/** Where the typewriter layout of Windows' Indic keyboards (Remington GAIL) differs from Kruti Dev's. */
const GAIL = pairs('!A )_ =` (= *) -( &* Ak `+ \\¼ #% +~ |½ ~| _- %&')

export const inscript = (sign: string): string => INSCRIPT.get(sign) ?? sign

/**
 * The typewriter layout: letters are built from halves and strokes, and the short i is struck
 * before its letter, so the word typed so far is read again with every key. `keys` are the keys
 * struck since the word began.
 */
export const remington = (keys: string, gail = false): string =>
  legacyToUnicode(gail ? [...keys].map((k) => GAIL.get(k) ?? k).join('') : keys, 'krutidev')

/** What each key of a layout writes, plain and with Shift, for the chart a writer reads. */
export function keyboardChart(
  kind: HindiKeyboard,
): { code: string; plain: string; shift: string }[][] {
  const rows = [
    ['Backquote', ...'1234567890'.split('').map((d) => `Digit${d}`), 'Minus', 'Equal'],
    [...'QWERTYUIOP'.split('').map((l) => `Key${l}`), 'BracketLeft', 'BracketRight', 'Backslash'],
    [...'ASDFGHJKL'.split('').map((l) => `Key${l}`), 'Semicolon', 'Quote'],
    [...'ZXCVBNM'.split('').map((l) => `Key${l}`), 'Comma', 'Period', 'Slash'],
  ]
  const read = (code: string, shift: boolean) => {
    const k = usKey(code, shift)
    if (kind === 'inscript') return inscript(k)
    return k === 'Z' ? 'र्' : remington(k, kind === 'gail')
  }
  return rows.map((r) =>
    r.map((code) => ({ code, plain: read(code, false), shift: read(code, true) })),
  )
}
