// The checks a Hindi manuscript goes through before it is sent: the danda and the spaces around it,
// letters typed in the wrong order, the slips every editor corrects (की for कि, मे for में), endings
// written apart, and one word spelled two ways. The rules follow the Central Hindi Directorate's
// standard spelling. Where two spellings are both in use (गए and गये, हिंदी and हिन्दी), the one this
// book uses most is the book's own.

import type { VariantCounts } from '../japanese/proof'

/** What a finding is about: its own line in the report's tooltip. */
export type HindiKind =
  'danda' | 'dandaSpace' | 'doubleDanda' | 'visarga' | 'letters' | 'slip' | 'ki' | 'joined'

export interface HindiHit {
  from: number
  to: number
  rule: 'notation' | 'variant'
  kind?: HindiKind
  fix?: string
}

const D = '\\u0900-\\u0963\\u0970-\\u097f'
const DIGIT = '0-9\\u0966-\\u096f'
/** Not inside a word: Devanagari marks are no word characters for \b. */
const START = `(?<![${D}\\u200c\\u200d])`
const END = `(?![${D}\\u200c\\u200d])`

// ---------------------------------------------------------------- letters

/** Matras and vowels typed as two keys for one letter: what each pair means. */
const PAIRS: [RegExp, string][] = [
  [/अा/g, 'आ'],
  [/अो|आे/g, 'ओ'],
  [/अौ|आै/g, 'औ'],
  [/अॉ|आॅ/g, 'ऑ'],
  [/एे/g, 'ऐ'],
  [/ाे/g, 'ो'],
  [/ाै/g, 'ौ'],
  [/ाॅ/g, 'ॉ'],
  [/([\u093e-\u094c\u0901-\u0903\u093c\u094d])\1+/g, '$1'],
  // A nasal mark or a nukta typed after what should follow it.
  [/([\u0901\u0902])([\u093e-\u094c])/g, '$2$1'],
  [/([\u093e-\u094c])\u093c/g, '\u093c$1'],
]

/** Devanagari put right where its keys went in the wrong order or came twice; one form for each letter. */
export function tidyDevanagari(s: string): string {
  let t = s.normalize('NFC')
  for (const [re, to] of PAIRS) t = t.replace(re, to)
  return t
}

// ---------------------------------------------------------------- slips

/** Wrong in any sentence: each has one right form. Words that are also words of their own stay out. */
const SLIPS: Record<string, string> = Object.fromEntries(
  `मे में|मै मैं|नही नहीं|नहि नहीं|यहा यहाँ|वहा वहाँ|उन्होने उन्होंने|इन्होने इन्होंने|जिन्होने जिन्होंने
किन्होने किन्होंने|दोनो दोनों|तीनो तीनों|चारो चारों|हजारो हजारों|लाखो लाखों|सैकडो सैकड़ों|सैकडों सैकड़ों|वर्षो वर्षों
लडका लड़का|लडकी लड़की|लडके लड़के|लडकियाँ लड़कियाँ|लडकियां लड़कियां|लडकों लड़कों|लडाई लड़ाई|बडा बड़ा|बडी बड़ी|बडे बड़े
पढना पढ़ना|पढता पढ़ता|पढती पढ़ती|पढते पढ़ते|पढा पढ़ा|पढी पढ़ी|पढकर पढ़कर|पढाई पढ़ाई|चढना चढ़ना|चढा चढ़ा|चढकर चढ़कर|बढना बढ़ना
बढा बढ़ा|बढी बढ़ी|बढकर बढ़कर|छोडना छोड़ना|छोडा छोड़ा|छोडकर छोड़कर|तोडना तोड़ना|तोडा तोड़ा|दौडना दौड़ना|दौडा दौड़ा|दौडकर दौड़कर
खडा खड़ा|खडी खड़ी|खडे खड़े|पडा पड़ा|पडी पड़ी|पडे पड़े|पडता पड़ता|पडती पड़ती|थोडा थोड़ा|थोडी थोड़ी|थोडे थोड़े|घोडा घोड़ा|पेड पेड़
सडक सड़क|कपडे कपड़े|कपडा कपड़ा|भीड भीड़|पहाड पहाड़|दरवाजो दरवाज़ों|आँखो आँखों|आंखो आंखों|हाथो हाथों|लोगो लोगों|शब्दो शब्दों
श्रृंगार शृंगार|श्रृंखला शृंखला|ग्यान ज्ञान|शक्ती शक्ति|चिन्ह चिह्न|कृप्या कृपया|आर्शीवाद आशीर्वाद|आशिर्वाद आशीर्वाद|उज्वल उज्ज्वल
पूज्यनीय पूजनीय|अत्याधिक अत्यधिक|कोसिस कोशिश|क्रपा कृपा|अतिथी अतिथि|कवियत्री कवयित्री|रितु ऋतु|निरोग नीरोग|सन्यासी संन्यासी
सन्यास संन्यास|प्रशाद प्रसाद|ब्राम्हण ब्राह्मण|आव्हान आह्वान|प्रसिध्द प्रसिद्ध|युध्द युद्ध|शुध्द शुद्ध|बुध्दि बुद्धि|विरुध्द विरुद्ध|व्दारा द्वारा
क्योंकी क्योंकि|हालाँकी हालाँकि|हालांकी हालांकि|जबकी जबकि|ताकी ताकि|चूँकी चूँकि|चूंकी चूंकि|बल्की बल्कि|यानी_की यानी_कि`
    .split(/[|\n]/)
    .map((p) => p.replace(/_/g, ' ').split(/ (?=[^ ]+$)/) as [string, string])
    .filter(([a, b]) => a && b && a !== b),
)
delete SLIPS['यानी की']
// "लोगो" is also a logo, and "रितु" a name: the writer knows.
delete SLIPS['लोगो']
delete SLIPS['रितु']

/** The right form of a common slip (नही → नहीं), or null when the word is not one. */
export const hindiSlip = (word: string): string | null =>
  Object.hasOwn(SLIPS, word) ? SLIPS[word]! : null

const SLIP = new RegExp(
  `${START}(?:${Object.keys(SLIPS)
    .sort((a, b) => b.length - a.length)
    .join('|')})${END}`,
  'gu',
)

/** Words that end in a visarga, or hold one, often typed with a colon. */
const VISARGA =
  /(?<![\u0900-\u097f])(अत|पुन|प्राय|प्रात|स्वत|अंतत|अन्तत|मूलत|संभवत|सम्भवत|विशेषत|मुख्यत|सामान्यत|साधारणत|क्रमश|शब्दश|अक्षरश|अंशत|पूर्णत|फलत|वस्तुत|अंत|नि|दु):(?=[\u0900-\u097f\s,।?!]|$)/gu
/** Stems that need their other half: "दु:ख", "नि:शब्द", "अंत:करण", never "अंत: " alone. */
const HALVES = new Set(['अंत', 'नि', 'दु'])
/** A visarga in a colon's place: "उसने कहाः". */
const COLON =
  /(?<=(?:कहा|कही|बोला|बोली|बोले|पूछा|लिखा|सोचा|प्रश्न|उत्तर|नाम|पता|जैसे|प्रकार|शीर्षक|दृश्य|समय|स्थान))\u0903(?=\s|$)/gu

/** After a verb of saying or thinking, "की" that opens a clause is "कि". */
const KI = new RegExp(
  `(?<=${START}(?:कहा|कहते हैं|कहता है|कहती है|बोला|बोली|सोचा|सोचता|सोचती|पूछा|बताया|समझाया|लगा|चाहता था|चाहती थी|चाहता हूँ|चाहती हूँ|जानता था|जानती थी|मालूम था|पता था|पता चला|इतना|इतनी) )की(?= (?:वह|वो|वे|यह|ये|मैं|हम|तुम|आप|तू|उस|उसे|उसने|उसका|उसकी|उसके|उन्हें|मुझे|मेरा|मेरी|मेरे|हमें|तुम्हें|कोई|कुछ|क्या|कहाँ|क्यों|कैसे|अब|अगर|जब|यहाँ|वहाँ|सब|इस|इसे|आज|कल)${END})`,
  'gu',
)

const PRONOUN = [
  // The pronoun's case ending is written on it: उसने, मुझको, तुमसे, आपका, उसमें.
  new RegExp(`${START}(उस|इस|जिस|किस|उन|इन|जिन|किन|हम|तुम|आप) (ने|को|से)(?=[\\s,।?!’”]|$)`, 'gu'),
  new RegExp(`${START}(उस|इस|जिस|किस|उन|इन|जिन|किन|आप) (का|के|की)(?=[\\s,।?!’”]|$)`, 'gu'),
  new RegExp(`${START}(मुझ|तुझ) (को|से|में)(?=[\\s,।?!’”]|$)`, 'gu'),
  new RegExp(`${START}(मैं|तू|उन्हों|इन्हों|जिन्हों|किन्हों) (ने)(?=[\\s,।?!’”]|$)`, 'gu'),
]
/** "देख कर": the verb and its कर are one word, unless कर is a verb of its own ("काम कर रहा"). */
const KAR = new RegExp(
  `${START}(जा|खा|देख|सुन|उठ|बैठ|आ|सोच|लिख|पढ़|बोल|चल|मिल|निकल|हँस|हंस|मुस्करा|मुस्कुरा|पी|छोड़|पकड़|समझ|लौट|पहुँच|पहुंच|घबरा|चौंक|झुक|रो|दौड़|उतर|चढ़|खोल|लगा|बना|बुला|डर|कह|ले|दे|हो) कर(?=[\\s,।]|$)(?! (?:रह|दि|दी|दे|ले|लि|ली|सक|चुक|डाल|पा|ता|ती|ते|बैठ|गुज़र|गुजर))`,
  'gu',
)

// ---------------------------------------------------------------- one word, two ways

/** Pairs that differ only by a dot and are two words. */
const APART = new Set(
  'हंस हँस राज राज़ सजा सज़ा तेज तेज़ गौर ग़ौर बाग बाग़ फन फ़न गज गज़ जरा ज़रा कमर क़मर अंगना अँगना जीना ज़ीना नाज नाज़ बाज बाज़ खाना ख़ाना खान ख़ान कर क़र जंग ज़ंग फलक फ़लक कद क़द रोज रोज़ सागर साग़र खुदा ख़ुदा काश क़ाश बंदी बँदी ढाल ढाई गरज ग़रज़ गरज़ कलम क़लम पंक पँक दिये दिए ताक ताक़ बदन जवान ज़बान जबान'.split(
    ' ',
  ),
)
const CLASS: [RegExp, string][] = [
  [/ङ्(?=[क-घ])/g, '\u0902'],
  [/ञ्(?=[च-झ])/g, '\u0902'],
  [/ण्(?=[ट-ढ])/g, '\u0902'],
  [/न्(?=[त-ध])/g, '\u0902'],
  [/म्(?=[प-भ])/g, '\u0902'],
]
/** One key for the spellings of a word that are all in use: nasals, nukta, ये and ए. */
export function hindiKey(word: string): string {
  let w = word
    .normalize('NFD')
    .replace(/\u093c/g, '')
    .replace(/\u0901/g, '\u0902')
  for (const [re, to] of CLASS) w = w.replace(re, to)
  return w
    .replace(/(?<=[\u0915-\u0939\u0905-\u0914]|[\u093e-\u094c])ये(?=\u0902?$)/u, 'ए')
    .replace(/(?<=[\u0915-\u0939\u0905-\u0914]|[\u093e-\u094c])यी(?=\u0902?$)/u, 'ई')
}
/** Words with another spelling in use, by their form; anything else has no key to compare. */
const MAY_VARY = /[\u0901\u0902\u093c]|[ङञणनम]्|य[ेी]|[एई]\u0902?$|[खगजफकडढ]/u
const WORD = /[\u0900-\u0963\u0970-\u097f\u200c\u200d]{2,}/gu

function eachWord(text: string, found: (key: string, form: string, at: number) => void) {
  for (const m of text.matchAll(WORD)) {
    const form = m[0].normalize('NFC').replace(/[\u200c\u200d]/g, '')
    if (!MAY_VARY.test(form) || APART.has(form)) continue
    found(hindiKey(form), form, m.index)
  }
}

export function hindiVariantCounts(text: string): VariantCounts {
  const out: VariantCounts = {}
  eachWord(text, (key, form) => {
    const k = `${key}\t${form}`
    out[k] = (out[k] ?? 0) + 1
  })
  return out
}

/** Speech keeps its grammar: a character may say "मेरे को" and drop an ending. */
const speechIn = (text: string) =>
  [...text.matchAll(/“[^”\n]*”?|"[^"\n]*"?/gu)].map((m) => [m.index, m.index + m[0].length])

/** A short form that ends in a full stop: डॉ. शर्मा, पं. नेहरू. */
export const ABBREVIATION =
  /(?:^|[\s(“"])(?:डॉ|डा|प्रो|पं|श्री|श्रीमती|कु|सु|मि|रु|कि|मी|ग्रा|ई|वि|सं|पृ|उ|प्र|म|न|बी|ए|एम|एल|जे|के|पी|आर|एस|सी|डी|टी|वी|जी|एच|एन|लि|नं|इ)$/u

/**
 * What a Hindi text, one paragraph a line, would have corrected. `book` counts the whole book's
 * spellings (`hindiVariantCounts`), so a scene is held to what the book does elsewhere.
 */
export function proofHindi(text: string, book?: VariantCounts): HindiHit[] {
  const out: HindiHit[] = []
  const speech = speechIn(text)
  const spoken = (at: number) => speech.some(([a, b]) => at >= a! && at < b!)
  const note = (from: number, to: number, kind: HindiKind, fix?: string) => {
    if (!out.some((h) => h.from < to && from < h.to))
      out.push({ from, to, rule: 'notation', kind, ...(fix === undefined ? {} : { fix }) })
  }
  const each = (re: RegExp, kind: HindiKind, fix: (m: RegExpMatchArray) => string | null) => {
    for (const m of text.matchAll(re)) {
      const to = fix(m)
      if (to !== null && to !== m[0]) note(m.index!, m.index! + m[0].length, kind, to)
    }
  }

  // ---- letters: a word whose keys went in the wrong order looks right in some fonts only
  each(/[\u0900-\u097f\u200c\u200d]+/gu, 'letters', (m) => {
    const to = tidyDevanagari(m[0])
    // The same letters stored another way are no mistake to show.
    return to === m[0].normalize('NFC') ? null : to
  })

  // ---- the danda
  each(new RegExp(`(?<=[${D}${DIGIT}”’)] ?)\\|\\|`, 'gu'), 'doubleDanda', () => '॥')
  each(/।\s?।(?!।)/gu, 'doubleDanda', () => '॥')
  each(new RegExp(`(?<=[${D}${DIGIT}”’)]) ?\\|(?=\\s|[”’"]|$)`, 'gmu'), 'danda', () => '।')
  // A full stop ends a Hindi sentence only in books that use it throughout.
  const stops = [
    ...text.matchAll(new RegExp(`(?<=[${D}])\\.(?=\\s|[”’"]|$)(?!\\.)`, 'gmu')),
  ].filter((m) => !ABBREVIATION.test(text.slice(Math.max(0, m.index - 12), m.index)))
  const dandas = text.match(/।/g)?.length ?? 0
  if (dandas > stops.length) for (const m of stops) note(m.index, m.index + 1, 'danda', '।')
  each(
    new RegExp(`(?<=[${D}${DIGIT}”’)])[ \\u00a0]+(?=[।?!,;](?!\\d))`, 'gu'),
    'dandaSpace',
    () => '',
  )
  each(new RegExp(`।(?=[${D}“‘])`, 'gu'), 'dandaSpace', () => '। ')

  // ---- visarga and colon
  each(VISARGA, 'visarga', (m) => {
    const goesOn = /[\u0900-\u097f]/u.test(text[m.index! + m[0].length] ?? '')
    return HALVES.has(m[1]!) && !goesOn ? null : `${m[1]}ः`
  })
  each(COLON, 'visarga', () => ':')

  // ---- words
  each(SLIP, 'slip', (m) => SLIPS[m[0]]!)
  each(KI, 'ki', () => 'कि')
  for (const re of [...PRONOUN, KAR])
    each(re, 'joined', (m) => (spoken(m.index!) ? null : m[0].replace(' ', '')))

  // ---- one word, two ways
  const words = new Map<string, Map<string, number[]>>()
  eachWord(text, (key, form, at) => {
    const forms = words.get(key) ?? new Map<string, number[]>()
    words.set(key, forms)
    forms.set(form, [...(forms.get(form) ?? []), at])
  })
  const elsewhere = new Map<string, Map<string, number>>()
  for (const [k, n] of Object.entries(book ?? {})) {
    const [key, form] = k.split('\t') as [string, string]
    if (!words.has(key)) continue
    elsewhere.set(key, (elsewhere.get(key) ?? new Map<string, number>()).set(form, n))
  }
  for (const [key, forms] of words) {
    const totals = new Map<string, number>()
    for (const [f, ats] of forms) totals.set(f, ats.length)
    // The book's counts hold this scene too, as last saved: the larger figure stands.
    for (const [f, n] of elsewhere.get(key) ?? []) totals.set(f, Math.max(n, totals.get(f) ?? 0))
    if (totals.size < 2) continue
    const best = Math.max(...totals.values())
    const tied = [...totals].filter(([, n]) => n === best).map(([f]) => f)
    const main = tied.length > 1 ? (tied.find(isStandard) ?? tied[0]!) : tied[0]!
    for (const [form, ats] of forms)
      if (form !== main)
        for (const at of ats)
          if (!out.some((h) => h.from < at + form.length && at < h.to))
            out.push({ from: at, to: at + form.length, rule: 'variant', fix: main })
  }
  return out.sort((a, b) => a.from - b.from)
}

/** The Directorate's form, between two used as often: ए and ई, the dot for a nasal, ँ where it is said. */
const isStandard = (f: string) =>
  !/(?:ये|यी)\u0902?$/u.test(f) && !/ङ्[क-घ]|ञ्[च-झ]|ण्[ट-ढ]|न्[त-ध]|म्[प-भ]/u.test(f)
