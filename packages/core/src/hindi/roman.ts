import { tidyDevanagari } from './proof'

// Hindi typed in Latin letters, the way it is typed on a phone: "mujhe nahi pata" for मुझे नहीं पता.
// Everyone spells it their own way, so what is typed is not a code to be learnt: it is compared with
// the words of the language, commonest first, and with the book's own names. A word no list knows is
// spelled out letter by letter.

// ---------------------------------------------------------------- letters to letters

const CONSONANT: Record<string, string> = {
  क: 'k',
  ख: 'kh',
  ग: 'g',
  घ: 'gh',
  ङ: 'n',
  च: 'ch',
  छ: 'chh',
  ज: 'j',
  झ: 'jh',
  ञ: 'n',
  ट: 't',
  ठ: 'th',
  ड: 'd',
  ढ: 'dh',
  ण: 'n',
  त: 't',
  थ: 'th',
  द: 'd',
  ध: 'dh',
  न: 'n',
  प: 'p',
  फ: 'ph',
  ब: 'b',
  भ: 'bh',
  म: 'm',
  य: 'y',
  र: 'r',
  ल: 'l',
  व: 'v',
  श: 'sh',
  ष: 'sh',
  स: 's',
  ह: 'h',
  ळ: 'l',
}
const NUKTA: Record<string, string> = { क: 'q', ख: 'kh', ग: 'g', ज: 'z', ड: 'r', ढ: 'rh', फ: 'f' }
const VOWEL: Record<string, string> = {
  अ: 'a',
  आ: 'aa',
  इ: 'i',
  ई: 'ee',
  उ: 'u',
  ऊ: 'oo',
  ऋ: 'ri',
  ए: 'e',
  ऐ: 'ai',
  ओ: 'o',
  औ: 'au',
  ऑ: 'o',
  ऍ: 'e',
}
const SIGN: Record<string, string> = {
  'ा': 'aa',
  'ि': 'i',
  'ी': 'ee',
  'ु': 'u',
  'ू': 'oo',
  'ृ': 'ri',
  'े': 'e',
  'ै': 'ai',
  'ो': 'o',
  'ौ': 'au',
  'ॉ': 'o',
  'ॅ': 'e',
}

/** One sound of a word: a consonant, a vowel, or the a a consonant carries unless told otherwise. */
type Sound = { s: string; kind: 'c' | 'v' | 'a' | 'n' }

/** How a Hindi word is said, in Latin letters, with the silent a's left out: करना is "karnaa". */
export function romanOf(word: string, flapAsD = false): string {
  const w = [...word.normalize('NFD')]
  const out: Sound[] = []
  for (let i = 0; i < w.length; i++) {
    const c = w[i]!
    if (CONSONANT[c]) {
      let s = CONSONANT[c]!
      let next = w[i + 1]
      if (next === '\u093c') {
        s = (flapAsD && /[डढ]/.test(c) ? undefined : NUKTA[c]) ?? s
        next = w[++i + 1]
      }
      out.push({ s, kind: 'c' })
      if (next === '\u094d') i++
      else if (next && SIGN[next]) out.push({ s: SIGN[w[++i]!]!, kind: 'v' })
      else out.push({ s: 'a', kind: 'a' })
    } else if (VOWEL[c]) out.push({ s: VOWEL[c]!, kind: 'v' })
    else if (c === '\u0902' || c === '\u0901') out.push({ s: 'n', kind: 'n' })
    else if (c === '\u0903') out.push({ s: 'h', kind: 'n' })
  }
  // ज्ञ is said "gya".
  for (let i = 0; i + 1 < out.length; i++)
    if (out[i]!.s === 'j' && out[i + 1]!.s === 'n' && out[i + 1]!.kind === 'c' && w.includes('ञ')) {
      out[i]!.s = 'g'
      out[i + 1]!.s = 'y'
    }
  // The a at the end of a word is silent, and so is one between a vowel's syllable and the next.
  const vowels = out.filter((x) => x.kind === 'v' || x.kind === 'a').length
  const last = out[out.length - 1]
  if (vowels > 1 && last?.kind === 'a') {
    const joined = out[out.length - 3]?.kind === 'c'
    if (!joined) out.pop()
  }
  for (let i = out.length - 2; i > 1; i--)
    if (
      out[i]!.kind === 'a' &&
      out[i - 1]!.kind === 'c' &&
      (out[i - 2]!.kind === 'v' || out[i - 2]!.kind === 'a') &&
      out[i + 1]!.kind === 'c' &&
      (out[i + 2]?.kind === 'v' || out[i + 2]?.kind === 'a')
    )
      out.splice(i, 1)
  return out.map((x) => x.s).join('')
}

/** The spellings people use for one sound, made one: "chhoti", "choti" and "chotee" meet. */
const fold = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z]/g, '')
    .replace(/chh/g, 'ch')
    .replace(/ee|ea(?=[^aeiou]|$)|ii/g, 'i')
    .replace(/oo|uu/g, 'u')
    .replace(/aa+/g, 'a')
    .replace(/w/g, 'v')
    .replace(/ph/g, 'f')
    .replace(/z/g, 'j')
    .replace(/q/g, 'k')
    .replace(/x/g, 'ksh')
    .replace(/c(?!h)/g, 'k')
    .replace(/dny|jny|gny/g, 'gy')
    .replace(/m(?=[bpfv])/g, 'n')
    .replace(/ay(?=[^aeiou]|$)/g, 'ai')
    .replace(/ou/g, 'au')
    .replace(/([a-z])\1/g, '$1')
/** What is left of a word that nobody spells differently: its consonants, but for h and nasals. */
const bones = (folded: string) =>
  folded
    .replace(/sh/g, 's')
    .replace(/n(?=[^aeiou]|$)/g, '')
    .replace(/[aeiouyh]/g, '')
    .replace(/v/g, 'b')
    .replace(/([a-z])\1/g, '$1')

/** How far what was typed is from how a word is said, in slips. */
function distance(a: string, b: string, limit: number): number {
  let prev = new Float32Array(b.length + 1)
  let now = new Float32Array(b.length + 1)
  for (let j = 1; j <= b.length; j++) prev[j] = prev[j - 1]! + gap(b, j - 1)
  for (let i = 1; i <= a.length; i++) {
    now[0] = prev[0]! + gap(a, i - 1)
    let best = now[0]!
    for (let j = 1; j <= b.length; j++) {
      now[j] = Math.min(
        prev[j]! + gap(a, i - 1),
        now[j - 1]! + gap(b, j - 1),
        prev[j - 1]! + swap(a[i - 1]!, b[j - 1]!),
      )
      if (now[j]! < best) best = now[j]!
    }
    if (best > limit) return Infinity
    ;[prev, now] = [now, prev]
  }
  return prev[b.length]!
}
/** What leaving a letter out costs: an unsaid a and a nasal are left out all the time. */
function gap(s: string, i: number): number {
  const c = s[i]!
  if (c === 'a') return i === s.length - 1 ? 0.75 : 0.4
  if (c === 'n') return /[^aeiou]|^$/.test(s[i + 1] ?? '') ? 0.35 : 1
  if (c === 'h') return 0.6
  if (c === 'y') return 0.4
  return 1
}
const NEAR = new Set([
  'ie',
  'ei',
  'uo',
  'ou',
  'bv',
  'vb',
  'dr',
  'rd',
  'iy',
  'yi',
  'vu',
  'uv',
  'ae',
  'ea',
  'mn',
  'nm',
])
const swap = (a: string, b: string) => (a === b ? 0 : NEAR.has(a + b) ? 0.5 : 1.2)

// ---------------------------------------------------------------- letter by letter

const SPELL: [string, string][] = Object.entries({
  ksh: 'क्ष',
  chh: 'छ',
  gya: 'ज्ञ',
  shr: 'श्र',
  kh: 'ख',
  gh: 'घ',
  ch: 'च',
  jh: 'झ',
  th: 'थ',
  dh: 'ध',
  ph: 'फ',
  bh: 'भ',
  sh: 'श',
  Th: 'ठ',
  Dh: 'ढ',
  Sh: 'ष',
  k: 'क',
  q: 'क़',
  g: 'ग',
  c: 'क',
  j: 'ज',
  z: 'ज़',
  T: 'ट',
  D: 'ड',
  N: 'ण',
  t: 'त',
  d: 'द',
  n: 'न',
  p: 'प',
  f: 'फ़',
  b: 'ब',
  m: 'म',
  y: 'य',
  r: 'र',
  R: 'ड़',
  l: 'ल',
  L: 'ल',
  v: 'व',
  w: 'व',
  s: 'स',
  S: 'श',
  h: 'ह',
  x: 'क्स',
}).sort((a, b) => b[0].length - a[0].length) as [string, string][]
const SAID: [string, string, string][] = [
  ['aa', 'आ', 'ा'],
  ['ai', 'ऐ', 'ै'],
  ['au', 'औ', 'ौ'],
  ['ou', 'औ', 'ौ'],
  ['ee', 'ई', 'ी'],
  ['ii', 'ई', 'ी'],
  ['oo', 'ऊ', 'ू'],
  ['uu', 'ऊ', 'ू'],
  ['A', 'आ', 'ा'],
  ['I', 'ई', 'ी'],
  ['U', 'ऊ', 'ू'],
  ['a', 'अ', ''],
  ['i', 'इ', 'ि'],
  ['u', 'उ', 'ु'],
  ['e', 'ए', 'े'],
  ['o', 'ओ', 'ो'],
] as [string, string, string][]
/** Two consonants typed together that are written joined: a stop with y, r, l or v, s with a stop. */
const JOINS =
  /^(?:(?:[kgcjtdpbTDsf]|kh|gh|ch|th|dh|bh|sh|ph)[yrv]|(?:s|sh)(?:[tkpnmlT]|th)|[kpgbf]l|[mnlr]y|[td]v|kt|pt|gn|tn)$/

/** A word spelled out as it is typed, for one no list has: a name, a word of the writer's own. */
export function spellOut(typed: string): string {
  let out = ''
  let open = false // The last letter is a consonant with nothing said after it yet.
  let was = ''
  let i = 0
  const word = /[A-Z]/.test(typed.slice(1)) ? typed : typed.toLowerCase()
  while (i < word.length) {
    const rest = word.slice(i)
    const v = SAID.find(([k]) => rest.startsWith(k))
    if (v) {
      const end = i + v[0].length >= word.length
      // A single a at the end of a word is a long one: "raja" is राजा.
      out += open
        ? v[0] === 'a' && end && i > 1
          ? 'ा'
          : end && v[0] === 'i' && i > 1
            ? 'ी'
            : v[2]
        : v[1]
      open = false
      was = ''
      i += v[0].length
      continue
    }
    const c = SPELL.find(([k]) => rest.startsWith(k))
    if (!c) {
      out += word[i]!
      i++
      open = false
      continue
    }
    const more = word[i + c[0].length]
    if (/^[nm]$/.test(c[0]) && out && !open && (!more || /[kgcjtdTDpbsf]/.test(more))) {
      // A nasal before another consonant is a dot; at the end of a name it is a letter.
      if (more) {
        out += 'ं'
        i += c[0].length
        was = ''
        continue
      }
    }
    if (
      open &&
      (was === c[0] || JOINS.test(was + c[0]) || (was === 'r' && more && /[aeiou]/.test(more)))
    )
      out += '्'
    out += c[1]
    if (c[0] === 'gya') out += i + 3 >= word.length ? 'ा' : ''
    open = c[0] !== 'gya'
    was = c[0]
    i += c[0].length
  }
  return tidyDevanagari(out)
}

// ---------------------------------------------------------------- the words

interface Entry {
  word: string
  said: string
  /** 0 for the commonest word, 1 for the rarest. */
  rank: number
}

/** The short words everyone types their own way, and what they nearly always mean. */
const SHORT: Record<string, string> = Object.fromEntries(
  `main मैं|mai मैं|mein में|me में|mei में|men में|hum हम|ham हम|ki की|ke के|ka का|ko को|se से|ne ने|pe पे|par पर|pr पर
to तो|toh तो|bhi भी|hi ही|he है|hai है|hain हैं|h है|tha था|thi थी|the थे|wo वो|woh वो|vo वो|wah वह|vah वह|ye ये|yeh यह|yah यह
aur और|or और|maa माँ|ma माँ|haan हाँ|han हाँ|na ना|naa ना|nahi नहीं|nahin नहीं|nai नहीं|kya क्या|kyu क्यों|kyun क्यों|kyon क्यों|kyunki क्योंकि
usse उससे|isse इससे|kisse किससे|jisse जिससे|unhe उन्हें|inhe इन्हें|tumhe तुम्हें|hume हमें|humein हमें|apne अपने|koi कोई|kuch कुछ|kuchh कुछ
gaon गाँव|gaav गाँव|gaanv गाँव|gaya गया|gayi गई|gai गई|gaye गए|gae गए|aaya आया|aayi आई|aai आई|aaye आए|aae आए|hua हुआ|hui हुई|hue हुए|huye हुए|liye लिए|kiye किए|diye दिए
chahiye चाहिए|police पुलिस|phone फ़ोन|fon फ़ोन|office ऑफ़िस|school स्कूल|doctor डॉक्टर|time टाइम|train ट्रेन|bus बस|ok ओके`
    .split(/[|\n]/)
    .map((p) => p.split(' ') as [string, string]),
)
/** After these, "ki" is the "that" of what is said or thought. */
const SAYS =
  /(?:कहा|कहते|कहता|कहती|बोला|बोली|बोले|सोचा|सोचता|सोचती|पूछा|बताया|लगा|लगता|है|था|थी|हैं|हूँ|हूं|चाहता|चाहती|पता|मालूम|इतना|इतनी|क्यों|जब|बल|ता)[,\s]*$/u

/** What a writer picks and types: the words Hindi typed in Latin letters is read with. */
/** English words as Hindi writes them, typed as English spells them. */
const LOANS: Record<string, string> = Object.fromEntries(
  `station स्टेशन|train ट्रेन|bus बस|car कार|school स्कूल|college कॉलेज|doctor डॉक्टर|hospital अस्पताल|police पुलिस
phone फ़ोन|mobile मोबाइल|office ऑफ़िस|film फ़िल्म|photo फ़ोटो|hotel होटल|party पार्टी|ticket टिकट|taxi टैक्सी|driver ड्राइवर
engineer इंजीनियर|message मैसेज|class क्लास|teacher टीचर|computer कंप्यूटर|time टाइम|sorry सॉरी|please प्लीज़|table टेबल
glass गिलास|bottle बोतल|cycle साइकिल|madam मैडम|uncle अंकल|aunty आंटी|ice आइस|cream क्रीम|coffee कॉफ़ी|tea टी
light लाइट|road रोड|bag बैग|book बुक|news न्यूज़|cinema सिनेमा|market मार्केट|minute मिनट|second सेकंड|nurse नर्स`
    .split(/[|\n]/)
    .map((p) => p.trim().split(' ') as [string, string]),
)

export class HindiReader {
  private byBones = new Map<string, Entry[]>()
  private known = new Map<string, Entry>()
  private own = new Set<string>()
  /** What this writer chose before for what they typed: it comes first from then on. */
  private chosen = new Map<string, string>()

  /** `words`, commonest first. */
  constructor(words: readonly string[]) {
    const all = Math.log(words.length + 1)
    words.forEach((w, i) => this.put(w, Math.log(i + 1) / all))
  }

  private put(word: string, rank: number) {
    const w = word.normalize('NFC')
    const had = this.known.get(w)
    if (had) {
      had.rank = Math.min(had.rank, rank)
      return
    }
    const e: Entry = { word: w, said: fold(romanOf(w)), rank }
    this.known.set(w, e)
    this.shelve(e)
    // ड़ and ढ़ are typed "r" by some and "d" by most.
    if (/[डढ]\u093c/u.test(w)) this.shelve({ ...e, said: fold(romanOf(w, true)) })
  }

  private shelve(e: Entry) {
    const k = bones(e.said)
    const list = this.byBones.get(k)
    if (list) list.push(e)
    else this.byBones.set(k, [e])
  }

  /** The book's own words: the names of its characters and places, what it already says. */
  learn(words: Iterable<string>, rank = 0.4) {
    for (const w of words)
      if (/^[\u0900-\u0963\u0970-\u097f\u200c\u200d]{2,}$/u.test(w)) {
        this.put(w, rank)
        this.own.add(w.normalize('NFC'))
      }
  }

  /** A choice to be offered first next time. */
  choose(typed: string, word: string) {
    this.chosen.set(typed.toLowerCase(), word)
  }
  get choices(): Record<string, string> {
    return Object.fromEntries(this.chosen)
  }

  /** What some Latin letters can stand for, the likeliest first. `before`: the text they follow. */
  read(typed: string, max = 5, before = ''): string[] {
    const t = fold(typed)
    if (!t) return []
    const low = typed.toLowerCase()
    const limit = 0.6 + t.length * 0.22
    const found: { word: string; score: number }[] = []
    for (const e of this.byBones.get(bones(t)) ?? []) {
      const d = distance(t, e.said, limit)
      if (d > limit) continue
      // Which sound was meant: "z" is ज़, "aa" is ा, a capital is a letter of the roof of the mouth.
      let score = d * 1.5 + e.rank * 2.2
      if (/z/.test(low) && !/\u093c/.test(e.word)) score += 0.25
      if (/aa/.test(low) && !/[ाआ]/.test(e.word)) score += 1
      if (/ee|ii/.test(low) && !/[ीई]/.test(e.word)) score += 0.5
      if (/oo|uu/.test(low) && !/[ूऊ]/.test(e.word)) score += 0.4
      if (/chh/.test(low) && !/[छ]|च्छ/.test(e.word)) score += 0.6
      if (/(?:^|[^c])ch(?!h)/.test(low) && /छ/.test(e.word)) score += 0.5
      if (/[TDN]/.test(typed.slice(1)) && !/[टठडढण]/.test(e.word)) score += 0.8
      if (/[^aeiou]i$/.test(low) && /ि$/.test(e.word)) score += 0.1
      if (/y[aeou]/.test(low) && !/[यएई]/.test(e.word)) score += 0.8
      if (this.own.has(e.word)) score -= 0.3
      found.push({ word: e.word, score })
    }
    found.sort((a, b) => a.score - b.score)
    const out = found.map((f) => f.word)
    const common = SHORT[low] ?? LOANS[low]
    if (common) out.unshift(common)
    if (low === 'ki') out.splice(SAYS.test(before) ? 0 : 1, 0, 'कि')
    const picked = this.chosen.get(low)
    if (picked) out.unshift(picked)
    // चिल्लाकर is typed "chillakar": the long a before कर is seldom typed long.
    const spelled = spellOut(typed.replace(/(?<=[a-z]{2})akar$/, 'aakar'))
    // Letter by letter is always on offer; it leads when no word is close.
    if (!common && (!found.length || found[0]!.score > 3)) out.splice(picked ? 1 : 0, 0, spelled)
    // Unknown, a "t" may be either of two letters: खटखटाया is typed "khatkhataya".
    if (!found.length && /[td]/.test(typed))
      out.push(spellOut(typed.replace(/t/g, 'T').replace(/d/g, 'D')))
    const list = [...new Set(out)]
    const at = list.indexOf(spelled)
    if (at < 0 || at >= max) return [...list.slice(0, max - 1), spelled]
    return list.slice(0, max)
  }
}
