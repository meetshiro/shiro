import type { ProseLang } from './lexicon'

/**
 * The forms a word may come from, by stripping common endings: "running" from "run", "happily"
 * from "happy", "mangeaient" from "manger", "lentement" from "lent". Spelling rules of thumb, so
 * some forms are not words; looked up in a word list, those simply match nothing. The word
 * itself comes first. Shared by the frequency check and the script that builds its list.
 */
export function baseForms(word: string, lang: ProseLang): string[] {
  const out = new Set<string>([word])
  const add = (w: string, min = 3) => {
    if (w.length >= min) out.add(w)
  }
  if (lang === 'fr') {
    for (const w of [...frenchRoots(word)]) {
      add(w)
      // A plural or a feminine adverb: "lentement" from "lente", then "lent".
      for (const v of frenchRoots(w)) add(v)
    }
    return [...out]
  }
  // No word list in German or Spanish yet: the word itself.
  if (lang !== 'en') return [...out]
  const irregular = IRREGULAR_EN.get(word)
  if (irregular) out.add(irregular)
  // British spellings, through their American form: "colour", "realised", "centre".
  const american = word
    .replace(/(?<=\p{L}{2})our(?=s?$|ed$|ing$|ite|ful|less|able)/u, 'or')
    .replace(/(?<=\p{L}{3})is(e|es|ed|ing|ation|ations)$/u, 'iz$1')
    .replace(/(?<=\p{L}{3})tre(s?)$/u, 'ter$1')
  if (american !== word) return [...new Set([word, ...baseForms(american, lang)])]
  const w = word
  const undouble = (s: string) =>
    /([b-df-hj-np-tv-z])\1$/.test(s) && !/(?:ll|ss|ff|zz)$/.test(s) ? s.slice(0, -1) : s
  const strip = (end: string, then = '') => {
    if (!w.endsWith(end) || w.length - end.length < 2) return
    const stem = w.slice(0, -end.length)
    add(stem + then)
    if (!then) {
      add(`${stem}e`)
      add(undouble(stem))
    }
  }
  if (!w.endsWith('ss')) strip('s')
  strip('es')
  strip('ies', 'y')
  strip('ed')
  strip('ied', 'y')
  strip('ing')
  strip('er')
  strip('est')
  strip('ier', 'y')
  strip('iest', 'y')
  strip('ly')
  strip('ily', 'y')
  strip('ly', 'le')
  strip('ness')
  strip('iness', 'y')
  strip('ment')
  strip("n't")
  return [...out]
}

/** English irregular verbs: the past and the participle, for their base form. */
const IRREGULAR_EN = new Map<string, string>()
for (const line of `
  arise arose arisen|awake awoke awoken|bear bore borne born|beat beaten|become became|begin
  began begun|bend bent|bet|bid|bind bound|bite bit bitten|bleed bled|blow blew blown|break broke
  broken|breed bred|bring brought|build built|burn burnt|burst|buy bought|catch caught|choose
  chose chosen|cling clung|come came|cost|creep crept|cut|deal dealt|dig dug|do did done|draw drew
  drawn|dream dreamt|drink drank drunk|drive drove driven|eat ate eaten|fall fell fallen|feed fed|
  feel felt|fight fought|find found|flee fled|fling flung|fly flew flown|forbid forbade forbidden|
  forget forgot forgotten|forgive forgave forgiven|freeze froze frozen|get got gotten|give gave
  given|go went gone|grind ground|grow grew grown|hang hung|have had|hear heard|hide hid hidden|
  hit|hold held|hurt|keep kept|kneel knelt|know knew known|lay laid|lead led|lean leant|leap leapt|
  learn learnt|leave left|lend lent|let|lie lay lain|light lit|lose lost|make made|mean meant|meet
  met|pay paid|put|quit|read|ride rode ridden|ring rang rung|rise rose risen|run ran|say said|see
  saw seen|seek sought|sell sold|send sent|set|shake shook shaken|shed|shine shone|shoot shot|show
  shown|shrink shrank shrunk|shut|sing sang sung|sink sank sunk|sit sat|slay slew slain|sleep
  slept|slide slid|sling slung|slink slunk|smell smelt|speak spoke spoken|speed sped|spell spelt|
  spend spent|spill spilt|spin spun|spit spat|split|spread|spring sprang sprung|stand stood|steal
  stole stolen|stick stuck|sting stung|stink stank stunk|stride strode stridden|strike struck|
  string strung|strive strove striven|swear swore sworn|sweep swept|swell swollen|swim swam swum|
  swing swung|take took taken|teach taught|tear tore torn|tell told|think thought|throw threw
  thrown|tread trod trodden|understand understood|wake woke woken|wear wore worn|weave wove woven|
  weep wept|win won|wind wound|wring wrung|write wrote written
`
  .replace(/\s+/g, ' ')
  .split('|')) {
  const [base, ...forms] = line.trim().split(' ')
  for (const f of forms) if (f !== base) IRREGULAR_EN.set(f, base!)
}

const VERB_ENDINGS = [
  'erai',
  'eras',
  'era',
  'erons',
  'erez',
  'eront',
  'erais',
  'erait',
  'erions',
  'eriez',
  'eraient',
  'issaient',
  'issait',
  'issais',
  'issant',
  'issent',
  'issons',
  'issez',
  'aient',
  'ais',
  'ait',
  'ions',
  'iez',
  'ant',
  'ent',
  'ons',
  'ez',
  'èrent',
  'irent',
  'âmes',
  'ées',
  'és',
  'ée',
  'é',
  'is',
  'it',
  'ie',
  'ies',
  'i',
  'es',
  'e',
  'a',
  'as',
  'ai',
]

/** French: a plural, a feminine, a conjugated verb or an adverb in -ment, one step back. */
function frenchRoots(w: string): string[] {
  const out: string[] = []
  const end = (s: string) => w.endsWith(s) && w.length - s.length >= 2
  const cut = (s: string) => w.slice(0, -s.length)
  if (end('eaux')) out.push(cut('x'))
  else if (end('aux')) out.push(`${cut('aux')}al`)
  if (end('s') || end('x')) out.push(w.slice(0, -1))
  if (end('e')) out.push(cut('e'))
  if (end('es')) out.push(cut('es'))
  if (end('ve')) out.push(`${cut('ve')}f`)
  if (end('euse')) out.push(`${cut('euse')}eux`)
  if (end('ère')) out.push(`${cut('ère')}er`)
  if (end('enne')) out.push(cut('ne'))
  if (end('elle')) out.push(cut('le'))
  if (end('ment')) out.push(cut('ment'))
  for (const v of VERB_ENDINGS)
    if (end(v)) {
      const stem = cut(v)
      out.push(`${stem}er`, `${stem}ir`, `${stem}r`, `${stem}re`)
    }
  return out
}
