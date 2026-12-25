import { countWords as bookWords, spaceBeforeMarks, type Spelling } from '@shiro/core'
import { countWords as latinWords, fixProse } from './text'

/**
 * Guards (AI System section 5): rules written as code that run on every AI edit before it lands,
 * with no model involved. Fixable guards fix; the others flag the proposal or change set.
 */

export type GuardId = 'typography' | 'banned' | 'tells' | 'names' | 'tense' | 'length'

export interface GuardFinding {
  guard: GuardId
  /** Short, for the card: "“tapestry of” is on the AI-tells list". */
  message: string
  fixed?: boolean
}

export interface GuardSettings {
  banned: string[]
  tells: string[]
  /** Em dashes allowed per 1,000 words. */
  emDashes: number
  enabled: Record<GuardId, boolean>
}

export interface GuardInput {
  /** The new text. */
  text: string
  /** The text it replaces, if any. */
  before?: string
  /** The scene around it, for POV and tense. */
  scene?: string
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  /** The book's spelling, for typography that follows a region (Quebec's spacing). */
  spelling?: Spelling
  /** World names and aliases, as of this book. */
  names: string[]
  /** Names from later books, which must not appear. */
  laterNames?: string[]
  /** Requested length in words, or a range for /continue. */
  length?: { min: number; max: number }
  /** Rewrite length targets ("shorten") are checked against `before`. */
  settings: GuardSettings
}

/** Decision A6: 40 phrases and 3 em dashes per 1,000 words, in English and French, editable. */
export const AI_TELLS = {
  en: [
    'a testament to',
    'tapestry of',
    'delve',
    'delved',
    'delving',
    'in the realm of',
    'a symphony of',
    'a dance of',
    'it is worth noting',
    "it's worth noting",
    'navigate the complexities',
    'nestled',
    'palpable tension',
    'a sense of',
    'whispered promises',
    'unspoken words',
    'the weight of',
    'sent shivers down',
    'a stark reminder',
    'little did',
    'in a world where',
    'every fiber of',
    'barely above a whisper',
    'released a breath',
    "a breath she didn't know",
    'eyes sparkling with',
    'intricate dance',
    'ever-evolving',
    'vibrant tapestry',
    'beacon of hope',
    'testament to the',
    'the air was thick with',
    'mind raced',
    'heart pounded in',
    'unwavering',
    'embark on a journey',
    'boundless',
    'intertwined destinies',
    'echoed through the',
    'a myriad of',
  ],
  fr: [
    'un témoignage de',
    'une tapisserie de',
    'plonger dans',
    'dans le domaine de',
    'une symphonie de',
    'une danse de',
    'il convient de noter',
    'il est important de noter',
    'naviguer dans les complexités',
    'niché',
    'une tension palpable',
    'un sentiment de',
    'des promesses murmurées',
    'des mots non dits',
    'le poids de',
    'un frisson parcourut',
    'un rappel brutal',
    'dans un monde où',
    'chaque fibre de',
    'à peine plus fort qu’un murmure',
    'relâcha un souffle',
    'des yeux pétillants',
    'une danse complexe',
    'en constante évolution',
    'une tapisserie vibrante',
    'une lueur d’espoir',
    'l’air était chargé de',
    'son esprit s’emballa',
    'son cœur battait la chamade',
    'inébranlable',
    'se lancer dans un voyage',
    'sans limites',
    'des destins entrelacés',
    'résonna à travers',
    'une myriade de',
    'au cœur de',
    'force est de constater',
    'il est à noter',
    'un véritable',
    'en somme',
  ],
  de: [
    'ein zeugnis von',
    'ein teppich aus',
    'ein geflecht aus',
    'eintauchen in',
    'im reich der',
    'eine symphonie aus',
    'ein tanz aus',
    'es ist erwähnenswert',
    'es ist wichtig zu beachten',
    'es sei darauf hingewiesen',
    'eingebettet in',
    'eingebettet zwischen',
    'greifbare spannung',
    'spürbare spannung',
    'ein gefühl von',
    'geflüsterte versprechen',
    'unausgesprochene worte',
    'das gewicht der',
    'ein schauer lief',
    'eine eindringliche erinnerung',
    'in einer welt, in der',
    'jede faser',
    'kaum mehr als ein flüstern',
    'kaum lauter als ein flüstern',
    'atmete aus, ohne zu wissen',
    'augen funkelten vor',
    'ein komplexer tanz',
    'sich ständig weiterentwickelnd',
    'ein lebendiges geflecht',
    'ein leuchtfeuer der hoffnung',
    'ein hoffnungsschimmer',
    'die luft war erfüllt von',
    'die luft war schwer von',
    'gedanken rasten',
    'unerschütterlich',
    'eine reise antreten',
    'grenzenlos',
    'verflochtene schicksale',
    'hallte durch',
    'eine myriade von',
    'im herzen von',
    'letzten endes',
  ],
  es: [
    'un testimonio de',
    'un tapiz de',
    'adentrarse en',
    'profundizar en',
    'en el reino de',
    'una sinfonía de',
    'una danza de',
    'cabe destacar',
    'vale la pena señalar',
    'es importante señalar',
    'navegar las complejidades',
    'enclavado',
    'enclavada',
    'una tensión palpable',
    'una sensación de',
    'promesas susurradas',
    'palabras no dichas',
    'el peso de',
    'un escalofrío recorrió',
    'un crudo recordatorio',
    'en un mundo donde',
    'cada fibra de',
    'apenas un susurro',
    'apenas más alto que un susurro',
    'un aliento que no sabía',
    'ojos brillantes de',
    'una danza intrincada',
    'en constante evolución',
    'un tapiz vibrante',
    'un faro de esperanza',
    'un rayo de esperanza',
    'el aire estaba cargado de',
    'su mente se aceleró',
    'inquebrantable',
    'emprender un viaje',
    'sin límites',
    'destinos entrelazados',
    'resonó a través de',
    'una miríada de',
    'en el corazón de',
    'en definitiva',
    'sin lugar a dudas',
  ],
  hi: [
    'का ताना-बाना',
    'जीवंत ताना-बाना',
    'की गहराई में उतर',
    'की सिम्फनी',
    'जटिल नृत्य',
    'यह ध्यान देने योग्य है',
    'यह ध्यान रखना महत्वपूर्ण है',
    'की जटिलताओं से निपट',
    'की गोद में बसा',
    'फुसफुसाए वादे',
    'अनकहे शब्द',
    'रीढ़ में सिहरन',
    'कठोर अनुस्मारक',
    'एक ऐसी दुनिया में जहाँ',
    'रोकी हुई साँस',
    'निरंतर विकसित',
    'उम्मीद की किरण',
    'आशा की किरण',
    'आशा का प्रकाशस्तंभ',
    'उम्मीद का प्रकाशस्तंभ',
    'दिमाग़ तेज़ी से दौड़',
    'दिमाग तेजी से दौड़',
    'दिल ज़ोरों से धड़क',
    'अटूट संकल्प',
    'एक यात्रा पर निकल',
    'गुँथी हुई नियति',
    'इसमें कोई संदेह नहीं कि',
    'कुल मिलाकर',
  ],
  // Japanese has no spaces: these are found anywhere in the text, not as whole words.
  ja: [
    'の証である',
    '織りなす',
    'タペストリー',
    '深く掘り下げ',
    'の交響曲',
    '注目に値する',
    '複雑さを乗り越え',
    '複雑に絡み合',
    '息をのむような',
    'ささやかれた約束',
    '語られなかった言葉',
    '背筋に冷たいものが',
    '知る由もなかった',
    'ささやきほどの声',
    '希望の光',
    '希望の灯',
    '思考が駆け巡',
    '早鐘を打',
    '揺るぎない',
    '旅に乗り出',
    '無限の可能性',
    '運命が交錯',
    '絶えず進化する',
    '物語を紡',
    '結論として',
  ],
}

export const DEFAULT_GUARDS: GuardSettings = {
  banned: [],
  tells: [],
  emDashes: 3,
  enabled: { typography: true, banned: true, tells: true, names: true, tense: true, length: true },
}

export interface GuardResult {
  text: string
  findings: GuardFinding[]
  /** A length guard failed: the step is retried once. */
  retry: boolean
}

export function runGuards(input: GuardInput): GuardResult {
  const s = input.settings
  const findings: GuardFinding[] = []
  let text = input.text
  if (s.enabled.typography) {
    const fixed = fixTypography(text, input.lang, input.spelling)
    if (fixed !== text) {
      findings.push({ guard: 'typography', message: 'typography', fixed: true })
      text = fixed
    }
  }
  const lower = text.toLowerCase()
  const beforeLower = (input.before ?? '').toLowerCase()
  // Japanese runs its words together: a phrase is found anywhere. A Devanagari word goes on
  // through its vowel signs (marks), so those count as inside the word.
  const edge = input.lang === 'ja' ? ['', ''] : ['(?<![\\p{L}\\p{M}])', '(?![\\p{L}\\p{M}])']
  const has = (phrase: string) => {
    const p = phrase.toLowerCase()
    const re = new RegExp(`${edge[0]}${escape(p)}${edge[1]}`, 'u')
    // Only what the edit adds counts; the writer's own words are theirs.
    return re.test(lower) && !re.test(beforeLower)
  }
  if (s.enabled.banned)
    for (const w of s.banned)
      if (w.trim() && has(w.trim())) findings.push({ guard: 'banned', message: w.trim() })
  if (s.enabled.tells) {
    for (const w of [...AI_TELLS[input.lang], ...s.tells])
      if (has(w)) findings.push({ guard: 'tells', message: w })
    const words = countWords(text, input.lang)
    // Japanese writes its dash doubled (――, ——): a run counts once.
    const dash = input.lang === 'ja' ? /[—―]+/g : /—/g
    const dashes = (text.match(dash) ?? []).length - (input.before?.match(dash) ?? []).length
    if (words > 0 && dashes > 0 && (dashes / words) * 1000 > s.emDashes)
      findings.push({ guard: 'tells', message: `${dashes} —` })
  }
  if (s.enabled.names) {
    for (const n of misspelledNames(text, input.names, input.before ?? ''))
      findings.push({ guard: 'names', message: `${n.found} → ${n.name}` })
    for (const n of input.laterNames ?? [])
      if (n && has(n)) findings.push({ guard: 'names', message: n })
  }
  // The tense is read from English verbs: other languages are left alone, never misread.
  if (s.enabled.tense && input.scene && input.lang === 'en') {
    const a = tenseOf(input.scene)
    const b = tenseOf(text)
    if (a && b && a !== b) findings.push({ guard: 'tense', message: `${a} → ${b}` })
  }
  let retry = false
  if (s.enabled.length && input.length) {
    const n = countWords(text, input.lang)
    if (n < input.length.min || n > input.length.max) {
      findings.push({ guard: 'length', message: String(n) })
      retry = true
    }
  }
  return { text, findings, retry }
}

/**
 * Words as the book counts them: in Hindi a word keeps its vowel signs, in Japanese each kana and
 * kanji is one. Other languages keep the count they always had.
 */
function countWords(text: string, lang: GuardInput['lang']): number {
  return lang === 'hi' || lang === 'ja' ? bookWords(text) : latinWords(text)
}

function escape(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * French spacing, German „quotes“, Spanish «comillas», Japanese 「かぎ括弧」 and English curly
 * quotes (Hindi uses them too), the rules typing already follows. Quebec French (`fr-CA`) keeps
 * ; ! ? against the word.
 */
export function fixTypography(
  text: string,
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
  spelling?: Spelling,
): string {
  return fixProse(text, (prose) => fixMarks(prose, lang, spelling))
}

function fixMarks(
  text: string,
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
  spelling?: Spelling,
): string {
  let t = text
  if (lang === 'fr') {
    t = t.replace(/"([^"\n]+)"/g, '«\u00a0$1\u00a0»')
    // Leave URLs alone: no space before a "?" with no space after it inside a word.
    const before = spaceBeforeMarks(spelling) ? '\u202f' : ''
    t = t.replace(/([^\s/=&])[ \u00a0\u202f]*([;!?]+)(?=\s|$|[»”)])/g, `$1${before}$2`)
    t = t.replace(/(\p{L}|[»)])[ \u202f]*:(?!\/\/)(?=\s|$)/gu, '$1\u00a0:')
    t = t.replace(/«[ \u00a0\u202f]*/g, '«\u00a0').replace(/[ \u00a0\u202f]*»/g, '\u00a0»')
    t = t.replace(/(\p{L})'(\p{L})/gu, '$1’$2')
  } else if (lang === 'de') {
    // „so“ and ‚so‘; an apostrophe stays ’. Dashes in prose take spaces: " – ".
    t = t.replace(/(^|[\s([{—–\uE000])"/g, '$1„').replace(/"/g, '“')
    t = t.replace(/(\p{L})'(\p{L})/gu, '$1’$2')
    t = t.replace(/(^|[\s([{—–\uE000])'/g, '$1‚').replace(/'/g, '‘')
    return t.replace(/\.\.\./g, '…').replace(/ -- /g, ' – ')
  } else if (lang === 'es') {
    // Comillas «so», then “so” inside them.
    t = t.replace(/(^|[\s([{—–\uE000¿¡])"/g, '$1«').replace(/"/g, '»')
    t = t.replace(/(\p{L})'(\p{L})/gu, '$1’$2')
    t = t.replace(/(^|[\s([{—–\uE000«])'/g, '$1“').replace(/'/g, '”')
  } else if (lang === 'ja') {
    // 「so」, and 『so』 inside them; ！ and ？ full width after Japanese. An apostrophe stays ’.
    t = quotesJa(t)
    t = t.replace(/(\p{L})'(\p{L})/gu, '$1’$2')
    t = t.replace(
      /([\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}ー」』])([!?])/gu,
      (_, a: string, m: string) => a + (m === '!' ? '！' : '？'),
    )
    return t.replace(/\.\.\./g, '…')
  } else {
    t = t.replace(/(^|[\s([{—–\uE000])"/g, '$1“').replace(/"/g, '”')
    t = t.replace(/(\p{L})'(\p{L})/gu, '$1’$2')
    t = t.replace(/(^|[\s([{—–\uE000])'/g, '$1‘').replace(/'/g, '’')
  }
  return t.replace(/\.\.\./g, '…').replace(/ -- /g, '—')
}

/**
 * Straight double quotes in pairs become 「」, or 『』 inside an open 「」. Left alone when they
 * do not pair up: an odd one out cannot be told open from closed.
 */
function quotesJa(text: string): string {
  if (!text.includes('"') || (text.match(/"/g) ?? []).length % 2) return text
  const open: string[] = []
  let out = ''
  for (const c of text) {
    if (c === '"') {
      if (open[open.length - 1] === '"') {
        open.pop()
        out += open.length ? '』' : '」'
      } else {
        out += open.length ? '『' : '「'
        open.push('"')
      }
    } else {
      if (c === '「' || c === '『') open.push(c)
      else if ((c === '」' || c === '』') && open.length && open[open.length - 1] !== '"')
        open.pop()
      out += c
    }
  }
  return out
}

function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) d[0]![j] = j
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i]![j] = Math.min(
        d[i - 1]![j]! + 1,
        d[i]![j - 1]! + 1,
        d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      )
  return d[a.length]![b.length]!
}

/** Capitalised words one or two letters away from a World name ("Josss" for "Joss"). */
export function misspelledNames(
  text: string,
  names: string[],
  before = '',
): { found: string; name: string }[] {
  const known = new Set(names.flatMap((n) => n.split(/\s+/)).filter((w) => w.length >= 4))
  const words = new Set(text.match(/\p{Lu}[\p{L}’'-]{3,}/gu) ?? [])
  const out: { found: string; name: string }[] = []
  for (const w of words) {
    if (known.has(w) || before.includes(w)) continue
    for (const k of known) {
      const limit = k.length >= 7 ? 2 : 1
      if (
        Math.abs(k.length - w.length) <= limit &&
        distance(w.toLowerCase(), k.toLowerCase()) <= limit
      ) {
        out.push({ found: w, name: k })
        break
      }
    }
  }
  return out
}

/** Rough narrative tense from common auxiliaries, outside dialogue. Null when unclear. */
export function tenseOf(text: string): 'past' | 'present' | null {
  const narration = text.replace(/[“"«][^”"»]*[”"»]/g, ' ').toLowerCase()
  const past = (
    narration.match(/\b(was|were|had|did|said|went|looked|walked|turned|felt|knew|saw)\b/g) ?? []
  ).length
  const present = (
    narration.match(/\b(is|are|has|does|says|goes|looks|walks|turns|feels|knows|sees)\b/g) ?? []
  ).length
  if (past + present < 4) return null
  if (past > present * 3) return 'past'
  if (present > past * 3) return 'present'
  return null
}
