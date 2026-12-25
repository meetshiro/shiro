import { hindiSlip, tidyDevanagari } from '@shiro/core'

// The Hindi word list is a flat one: it lacks many forms of words it knows (चिल्लाऊँगा, खिड़कियों),
// and holds a few slips (मे, नही). A word is right when it is there in its own form or in the one it
// is made from, and is not one of the slips.

export const devanagari = (w: string) => /\p{sc=Devanagari}/u.test(w)

/** Endings a verb takes on its stem. */
const VERB = [
  ...[
    'ना',
    'ने',
    'नी',
    'ता',
    'ते',
    'ती',
    'तीं',
    'कर',
    'के',
    'ा',
    'े',
    'ी',
    'ीं',
    'ो',
    'ें',
    'ूँ',
    'ूं',
  ],
  ...[
    'ूँगा',
    'ूंगा',
    'ूँगी',
    'ूंगी',
    'ेगा',
    'ेगी',
    'ेंगे',
    'ेंगी',
    'ोगे',
    'ोगी',
    'िए',
    'िएगा',
    'िये',
  ],
  ...[
    'या',
    'ए',
    'ये',
    'ई',
    'यी',
    'ईं',
    'यीं',
    'ओ',
    'एँ',
    'एं',
    'ऊँ',
    'ऊं',
    'ऊँगा',
    'ऊंगा',
    'ऊँगी',
    'ऊंगी',
  ],
  ...['एगा', 'एगी', 'एँगे', 'एंगे', 'एँगी', 'एंगी', 'ओगे', 'ओगी', 'इए', 'इएगा', 'इये'],
  ...[
    'ाना',
    'ाने',
    'ानी',
    'ाता',
    'ाते',
    'ाती',
    'ाकर',
    'ाया',
    'ाए',
    'ाई',
    'ाईं',
    'ाएगा',
    'ाएगी',
    'ाएँगे',
  ],
  ...['वाना', 'वाने', 'वानी', 'वाता', 'वाते', 'वाती', 'वाकर', 'वाया', 'वाए', 'वाई'],
].sort((a, b) => b.length - a.length)

/** Endings of a noun, and the word each is made from. */
const NOUN: [ending: string, from: string[]][] = [
  ['ियों', ['ी', 'ि']],
  ['ियाँ', ['ी', 'ि']],
  ['ियां', ['ी', 'ि']],
  ['ियो', ['ी']],
  ['ुओं', ['ू', 'ु']],
  ['ुएँ', ['ू', 'ु']],
  ['ुएं', ['ू', 'ु']],
  ['ाओं', ['ा']],
  ['ाएँ', ['ा']],
  ['ाएं', ['ा']],
  ['ओं', ['']],
  ['एँ', ['']],
  ['एं', ['']],
  ['ों', ['', 'ा']],
  ['ें', ['']],
  ['े', ['ा']],
  ['ी', ['ा']],
]

/** Common words the list lacks, each here once in its plain form. */
const MISSING = new Set(
  `भला भले भली तेजी तेज़ी ताकत ताक़त दिक्कत दिक़्क़त नाक दादा दादी बाग बाग़ बाग़ी बागी दरबार दरबारी कचरा नाकाम बेचारा
नंगा शास्त्री कार्यरत शिवलिंग बेगम बंदा मर्यादा चंदा ज्ञानी विवश ताला किनारा कैदी क़ैदी लंबा लम्बा शिरकत विगत जमीनी
ज़मीनी साब शिवरात्रि बयान बयाँ बयां करारा विदा विलुप्त खूनी ख़ूनी सूना खबर ख़बर पुष्पा कार्यप्रणाली उदाहरण धूप भैया भैय्या
रोजी रोज़ी विस्थापित ताना जायजा जायज़ा बेवा नादान बालन मशक्कत मशक़्क़त बदहाली बेबस बेबसी अनुशासित हौसला पढ़ाई सरणी
झूठ मुँह मुंह कौन-सा यार मित्र दोस्त फ़ोन फोन फ़िल्म फिल्म मोबाइल स्मार्टफ़ोन स्मार्टफोन ऐप सेल्फ़ी सेल्फी प्रोफ़ाइल प्रोफाइल राइफ़ल
राइफल स्टूडेंट एक्टर एक्टिंग रिचार्ज कैमरा कॉफ़ी कॉफी लैपटॉप
भागना जीतना पालना झेलना टालना भाँपना सिसकना हाँफना काँपना ठिठकना झिझकना सहलाना फुसफुसाना बुदबुदाना बड़बड़ाना खिलखिलाना
लड़खड़ाना तिलमिलाना हिचकिचाना झुँझलाना मुस्कुराना मुस्कराना`
    .split(/\s+/)
    .map((w) => w.normalize('NFC')),
)

/** The same word written the other ways Hindi allows (the prose report holds a book to one). */
function forms(w: string): string[] {
  const out = [w]
  const add = (x: string) => !out.includes(x) && out.push(x)
  add(w.replace(/ँ/g, 'ं'))
  add(w.replace(/ं/g, 'ँ'))
  add(w.replace(/\u093c/g, '').normalize('NFC'))
  add(w.replace(/ये$/, 'ए').replace(/यी$/, 'ई'))
  return out
}

/** Whether `w` is a Hindi word, given what the word list knows. */
export function hindiWord(raw: string, known: (w: string) => boolean): boolean {
  const w = raw.normalize('NFC').replace(/[\u200c\u200d]/g, '')
  if (hindiSlip(w) || tidyDevanagari(w) !== w) return false
  // Halves joined by a hyphen are two words: धीरे-धीरे.
  if (w.includes('-')) return w.split('-').every((p) => !p || hindiWord(p, known))
  const any = (x: string) =>
    forms(x).some((f) => MISSING.has(f) || known(f) || known(f.normalize('NFD')))
  if (any(w)) return true
  for (const e of VERB)
    if (w.endsWith(e)) {
      const stem = w.slice(0, -e.length)
      if (stem.length >= 2 && any(`${stem}ना`)) return true
    }
  for (const [e, from] of NOUN)
    if (w.endsWith(e)) {
      const stem = w.slice(0, -e.length)
      if (stem.length >= 2 && from.some((f) => any(stem + f))) return true
    }
  return false
}

/** What a word could be: its known correction first, then the list's own, none of them a slip. */
export function suggestHindi(raw: string, suggest: (w: string) => string[]): string[] {
  const w = raw.normalize('NFC')
  const tidy = tidyDevanagari(w)
  const first = [hindiSlip(w), tidy !== w ? tidy : null].filter((x) => x !== null)
  const rest = suggest(w)
    .map((s) => s.normalize('NFC'))
    .filter((s) => s !== w && !hindiSlip(s) && tidyDevanagari(s) === s && !s.includes(' '))
  return [...new Set([...first, ...rest])].slice(0, 6)
}
