import type { Messages } from './messages'
import type { Locale } from './locale'

// The interface's words on a touch screen. The strings are written for a pointer and a computer
// ("Click", "this computer"); a phone or a tablet hears "Tap" and "this device" instead, in every
// language, from one list of rules rather than a second copy of each string. A string a rule would
// garble has its own words in `OWN`. test/touch-words.test.ts holds that no "click" is left.

/** A finger and no pointer: a phone or a tablet, in the app or a browser. */
export const TOUCH = '(hover: none) and (pointer: coarse)'

type Rule = [RegExp, string]
const RULES: Record<Locale, Rule[]> = {
  en: [
    // Keys a phone has not got.
    [/, or press Alt with (the arrow keys|an arrow key),/g, ','],
    [/ Enter opens it\.$/g, ''],
    [/Shift and right-click/g, 'Shift and a long press'],
    [/Right-click /g, 'Touch and hold '],
    [/right-click /g, 'touch and hold '],
    [/ouble-click/g, 'ouble-tap'],
    [/\bClick/g, 'Tap'],
    [/\bclicked\b/g, 'tapped'],
    [/\bclick/g, 'tap'],
    [/\bHover one\b/g, 'Tap one'],
    [/\bthis computer/g, 'this device'],
    [/\bThis computer/g, 'This device'],
  ],
  fr: [
    [/, ou appuyez sur Alt (et les flèches|avec une flèche),/g, ''],
    [/ Entrée l’ouvre\.$/g, ''],
    [/Clic droit/g, 'Appui long'],
    [/clic droit/g, 'appui long'],
    [/Double-cliquez (?=sur |pour )/g, 'Appuyez deux fois '],
    [/Double-cliquez /g, 'Appuyez deux fois sur '],
    [/double-clic/g, 'double appui'],
    [/Cliquez (?=sur |pour |dessus|encore|ailleurs|plutôt|avec )/g, 'Appuyez '],
    [/cliquez (?=sur |pour |dessus|encore|ailleurs|plutôt|avec )/g, 'appuyez '],
    [/Cliquez /g, 'Appuyez sur '],
    [/cliquez /g, 'appuyez sur '],
    [/Cliquer/g, 'Appuyer'],
    [/cliquer/g, 'appuyer'],
    [/cliqués/g, 'touchés'],
    [/\bclic\b/g, 'appui'],
    [/Survolez-en une/g, 'Touchez-en une'],
    [/\bcet ordinateur/g, 'cet appareil'],
    [/\bCet ordinateur/g, 'Cet appareil'],
  ],
  de: [
    [/ oder drück Alt mit (den Pfeiltasten|einer Pfeiltaste),/g, ','],
    [/ Enter öffnet sie\.$/g, ''],
    [/Rechtsklick auf/g, 'Langer Druck auf'],
    [/Rechtsklick/g, 'langer Druck'],
    [/Doppelklicke auf/g, 'Tippe doppelt auf'],
    [/Doppelklicken/g, 'Doppeltippen'],
    [/doppelklicken/g, 'doppelt tippen'],
    [/Doppelklick/g, 'Doppeltippen'],
    [/angeklickt/g, 'angetippt'],
    [/\bKlick (die|den|zwei) ([^,.:]*?) an\b/g, 'Tippe auf $1 $2'],
    [/\bklick (die|den|zwei) ([^,.:]*?) an\b/g, 'tippe auf $1 $2'],
    [/\bKlick (?=(die|den|zwei) )/g, 'Tippe auf '],
    [/\bklick (?=(die|den|zwei) )/g, 'tippe auf '],
    [/\bKlick (?=(auf|darauf)\b)/g, 'Tippe '],
    [/\bklick(?=,? )/g, 'tippe'],
    [/\bKlicke/g, 'Tippe'],
    [/\bklicke/g, 'tippe'],
    [/\bklickst/g, 'tippst'],
    [/\bKlick\b/g, 'Tipp'],
    [/\bdiesem Computer/g, 'diesem Gerät'],
    [/\bdieses Computers/g, 'dieses Geräts'],
    [/\bdiese[nr] Computer/g, 'dieses Gerät'],
    [/\bDieser Computer/g, 'Dieses Gerät'],
  ],
  es: [
    [/, o pulsa Alt con (las flechas|una tecla de flecha),/g, ','],
    [/ Intro la abre\.$/g, ''],
    [/Clic derecho en una/g, 'Mantén pulsada una'],
    [/, en los recodos del camino y luego en la/g, ', los recodos del camino y luego la'],
    [/recodos y luego en la/g, 'recodos y luego la'],
    [/hagas clic en/g, 'toques'],
    [/clic derecho/g, 'pulsación larga'],
    [/(les )?hiciste clic/g, 'los tocaste'],
    [/haces clic en/g, 'tocas'],
    [/Haz doble clic en/g, 'Toca dos veces'],
    [/haz doble clic en/g, 'toca dos veces'],
    [/Haz doble clic/g, 'Toca dos veces'],
    [/haz doble clic/g, 'toca dos veces'],
    [/Haz clic en alguien/g, 'Toca a alguien'],
    [/Haz clic en él\b/g, 'Tócalo'],
    [/haz clic en él\b/g, 'tócalo'],
    [/Haz clic en él/g, 'Tócalo'],
    [/haz clic en él/g, 'tócalo'],
    [/Haz clic en ella/g, 'Tócala'],
    [/haz clic en ella/g, 'tócala'],
    [/Haz clic en/g, 'Toca'],
    [/haz clic en/g, 'toca'],
    [/Haz clic/g, 'Toca'],
    [/haz clic/g, 'toca'],
    [/hacer clic en/g, 'tocar'],
    [/hacer clic/g, 'tocar'],
    [/\bclic\b/g, 'toque'],
    [/\bClic\b/g, 'Toque'],
    [/\beste (equipo|ordenador)\b/g, 'este dispositivo'],
    [/\bEste (equipo|ordenador)\b/g, 'Este dispositivo'],
  ],
  hi: [
    [/, या Alt के साथ (तीर वाली कुंजियाँ|ऐरो कुंजियाँ|कोई ऐरो कुंजी) दबाएँ/g, ''],
    [/ Enter से वह खुलता है।$/g, ''],
    [/पर राइट-क्लिक करें/g, 'को देर तक दबाएँ'],
    [/राइट-क्लिक करने/g, 'देर तक दबाने'],
    [/क्लिक/g, 'टैप'],
    [/(इस|इसी|यह) कंप्यूटर/g, '$1 डिवाइस'],
  ],
  ja: [
    [/ドラッグするか、Altと矢印キーを押すと、/g, 'ドラッグすると、'],
    [/ドラッグするか、Altと矢印キーで/g, 'ドラッグして'],
    [/ドラッグするか、Altを押しながら矢印キーを押してください/g, 'ドラッグしてください'],
    [/Enterで開きます。$/g, ''],
    [/右クリック/g, '長押し'],
    [/クリック/g, 'タップ'],
    [/このコンピューター/g, 'このデバイス'],
  ],
}

/** "Your computer" stays where it is one (a book kept there); here it is the device in hand. */
const DEVICE: Record<Locale, Rule> = {
  en: [/your computer/g, 'your device'],
  fr: [/(votre |l’)ordinateur/g, 'votre appareil'],
  de: [/deines Computers/g, 'deines Geräts'],
  es: [/(tu|el|del) equipo/g, 'tu dispositivo'],
  hi: [/कंप्यूटर/g, 'डिवाइस'],
  ja: [/コンピューター/g, 'デバイス'],
}
const DEVICE_KEYS = /(^|\.)(themeHint|motionHint)$/

/** Strings with words of their own on a touch screen, by key. */
const OWN: Record<Locale, Record<string, string>> = {
  en: { 'shiro.placeholder': 'Ask Shiro', photo: 'Tap to choose an image' },
  fr: { 'shiro.placeholder': 'Demander à Shiro', photo: 'Appuyez pour choisir une image' },
  de: { 'shiro.placeholder': 'Shiro fragen', photo: 'Tippe, um ein Bild zu wählen' },
  es: { 'shiro.placeholder': 'Pregunta a Shiro', photo: 'Toca para elegir una imagen' },
  hi: { 'shiro.placeholder': 'Shiro से पूछें', photo: 'इमेज चुनने के लिए टैप करें' },
  ja: { 'shiro.placeholder': 'Shiroに聞く', photo: 'タップして画像を選択' },
}
/** Both drop areas for a picture: nothing is dropped there with a finger. */
const PICK_IMAGE = ['publish.cover.hint', 'settings.penNames.photoChoose']
/** A mouse with a key held, and steps done on a computer's own screen. */
const KEEP = /(^|\.)(clickHint|clineAdd)$/

export function touchText(locale: Locale, key: string, text: string): string {
  if (KEEP.test(key)) return text
  if (PICK_IMAGE.includes(key)) return OWN[locale].photo!
  const own = OWN[locale][key]
  if (own) return own
  const rules = DEVICE_KEYS.test(key) ? [...RULES[locale], DEVICE[locale]] : RULES[locale]
  return rules.reduce((s, [from, to]) => s.replace(from, to), text)
}

/** A language's strings as a touch screen says them. */
export function touchWords(locale: Locale, m: Messages): Messages {
  const walk = (v: unknown, path: string): unknown =>
    typeof v === 'string'
      ? touchText(locale, path, v)
      : Array.isArray(v)
        ? v.map((x, i) => walk(x, `${path}.${i}`))
        : v && typeof v === 'object'
          ? Object.fromEntries(
              Object.entries(v).map(([k, x]) => [k, walk(x, path ? `${path}.${k}` : k)]),
            )
          : v
  return walk(m, '') as Messages
}
