// Language-aware typography, applied as the writer types. English gets curly quotes; French gets
// guillemets with non-breaking spaces, a non-breaking space before : ; ! ? and the dialogue dash.
// Quebec French (fr-CA) puts no space before ; ! ? (OQLF). Hindi gets curly quotes and the danda
// (।) for a | typed against a word; Japanese gets 「」 and 『』, with no spaces.
import { spaceBeforeMarks, type Spelling } from '@shiro/core'

export type TypographyLang = 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'

export const NBSP = '\u00a0'
/** Narrow no-break space, used in French before ; ! ? */
export const NNBSP = '\u202f'

export interface TypographyRule {
  /** Matches the text just before the cursor, the typed character last. Always ends with `$`. */
  find: RegExp
  /** Replacement for the whole match. */
  replace: (m: RegExpMatchArray) => string
}

export interface TypographyOptions {
  /** Turn -- into an en dash and --- into an em dash. */
  dashes?: boolean
  /** The project's spelling: `fr-CA` keeps ; ! ? against the word. Absent: France's spacing. */
  spelling?: Spelling
}

const OPEN = '(^|[\\s(\\[{—–\u00a0])'

const shared = (opts: TypographyOptions): TypographyRule[] => [
  { find: /\.\.\.$/, replace: () => '…' },
  ...(opts.dashes === false
    ? []
    : [
        { find: /–-$/, replace: () => '—' },
        { find: /(?<!^)--$/, replace: () => '–' },
      ]),
]

const english = (opts: TypographyOptions): TypographyRule[] => [
  // ’tis, ’em, rock ’n’ roll, ’90s: once the word shows, the opening quote was an apostrophe.
  {
    find: new RegExp(
      `${OPEN}‘(tis|twas|til|em|cause|cos|n|bout|round|nuff|scuse|kay|neath|gainst)([^\\p{L}’])$`,
      'iu',
    ),
    replace: (m) => `${m[1]}’${m[2]}${m[3] === "'" ? '’' : m[3]}`,
  },
  { find: new RegExp(`${OPEN}‘(\\d)$`), replace: (m) => `${m[1]}’${m[2]}` },
  { find: new RegExp(`${OPEN}"$`), replace: (m) => `${m[1]}“` },
  { find: /"$/, replace: () => '”' },
  { find: new RegExp(`${OPEN}'$`), replace: (m) => `${m[1]}‘` },
  { find: /'$/, replace: () => '’' },
  ...shared(opts),
]

const french = (opts: TypographyOptions): TypographyRule[] => [
  // Dialogue: a dash at the start of a paragraph becomes the tiret de dialogue.
  { find: /^[-–] $/, replace: () => `—${NBSP}` },
  { find: /^--$/, replace: () => '—' },
  { find: /^— $/, replace: () => `—${NBSP}` },
  { find: new RegExp(`${OPEN}"$`), replace: (m) => `${m[1]}«${NBSP}` },
  { find: /[ \u00a0]?"$/, replace: () => `${NBSP}»` },
  { find: /<<$/, replace: () => `«${NBSP}` },
  { find: /[ \u00a0]?>>$/, replace: () => `${NBSP}»` },
  { find: /«[ ]$/, replace: () => `«${NBSP}` },
  { find: /'$/, replace: () => '’' },
  ...(!spaceBeforeMarks(opts.spelling)
    ? // Quebec: a plain space before ; ! ? goes; a narrow one the writer chose stays.
      [{ find: / ([!?;])$/, replace: (m: RegExpMatchArray) => m[1]! }]
    : [
        // A plain space before ; ! ? becomes a narrow no-break space; none at all gets one.
        { find: / ([!?;])$/, replace: (m: RegExpMatchArray) => `${NNBSP}${m[1]}` },
        {
          find: /([^\s\u00a0\u202f!?;:])([!?;])$/u,
          replace: (m: RegExpMatchArray) => `${m[1]}${NNBSP}${m[2]}`,
        },
      ]),
  // Before a colon, a no-break space; not in times (12:30) or URLs (https:).
  { find: / :$/, replace: () => `${NBSP}:` },
  { find: /(?<!https?)([^\s\u00a0\u202f\d!?;:/])(:)$/u, replace: (m) => `${m[1]}${NBSP}:` },
  ...shared(opts),
]

/**
 * Quotes that open after a space or a bracket and close elsewhere: German „…“ and ‚…‘ (Swiss
 * German «…» and ‹…›), Spanish «…» in Spain and “…” in the Americas, ‘…’ inside.
 */
const quoting = (
  opts: TypographyOptions,
  q: { open: string; close: string; open1: string; close1: string },
): TypographyRule[] => [
  { find: new RegExp(`${OPEN}"$`), replace: (m) => `${m[1]}${q.open}` },
  { find: /"$/, replace: () => q.close },
  { find: new RegExp(`${OPEN}'$`), replace: (m) => `${m[1]}${q.open1}` },
  // With an inner quote open, a ' closes it; else it is an apostrophe ("geht's", "Andrea's").
  {
    find: new RegExp(`${q.open1}([^${q.open1}${q.close1}\\n]*)'$`),
    replace: (m) => `${q.open1}${m[1]}${q.close1}`,
  },
  { find: /'$/, replace: () => '’' },
  ...shared(opts),
]

const german = (opts: TypographyOptions): TypographyRule[] =>
  opts.spelling === 'de-CH'
    ? quoting(opts, { open: '«', close: '»', open1: '‹', close1: '›' })
    : quoting(opts, { open: '„', close: '“', open1: '‚', close1: '‘' })

const spanish = (opts: TypographyOptions): TypographyRule[] => [
  // Dialogue: a dash at the start of a paragraph becomes the raya.
  { find: /^[-–] ?$/, replace: () => '—' },
  ...(opts.spelling === 'es-ES'
    ? quoting(opts, { open: '«', close: '»', open1: '“', close1: '”' })
    : quoting(opts, { open: '“', close: '”', open1: '‘', close1: '’' })),
]

/** Hindi: curly quotes “ ” and ‘ ’, and a | typed right after a Devanagari word becomes the danda. */
const hindi = (opts: TypographyOptions): TypographyRule[] => [
  { find: /(?<=\p{Script=Devanagari})\|$/u, replace: () => '।' },
  ...quoting(opts, { open: '“', close: '”', open1: '‘', close1: '’' }),
]

/**
 * Japanese: " opens 「 and closes it, ' opens 『 and closes it (an apostrophe in a Latin word stays
 * one). Japanese has no spaces, so a quote opens wherever no quote is open. Each rule replaces the
 * typed mark only, so the words before it keep their formatting.
 */
const japanese = (opts: TypographyOptions): TypographyRule[] => [
  { find: /(?<=「[^「」\n]*)"$/, replace: () => '」' },
  { find: /"$/, replace: () => '「' },
  { find: /(?<=『[^『』\n]*)'$/, replace: () => '』' },
  { find: /(?<=\p{Script=Latin})'$/u, replace: () => '’' },
  { find: /'$/, replace: () => '『' },
  // Ellipses and dashes go by two; the marks a Japanese keyboard gives become them.
  { find: /(?:\.\.\.|・・・|。。。)$/, replace: () => '……' },
  ...(opts.dashes === false
    ? []
    : [
        {
          find: /(?:(?<=[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}ー、。「」『』！？])|^\u3000?)--$/u,
          replace: (m: RegExpMatchArray) => m[0].replace('--', '――'),
        },
      ]),
  ...shared(opts),
]

export function typographyRules(
  lang: TypographyLang,
  opts: TypographyOptions = {},
): TypographyRule[] {
  if (lang === 'fr') return french(opts)
  if (lang === 'de') return german(opts)
  if (lang === 'es') return spanish(opts)
  if (lang === 'hi') return hindi(opts)
  if (lang === 'ja') return japanese(opts)
  return english(opts)
}

/** Applies the first matching rule to the text before the cursor. Returns null when none matches. */
export function applyRules(
  before: string,
  rules: TypographyRule[],
): { text: string; from: number } | null {
  for (const r of rules) {
    const m = before.match(r.find)
    if (m && m.index !== undefined) return { text: r.replace(m), from: m.index }
  }
  return null
}

/** Types `text` character by character through the rules, as the editor would. Paragraphs split on newlines. */
export function typeText(text: string, lang: TypographyLang, opts: TypographyOptions = {}): string {
  const rules = typographyRules(lang, opts)
  return text
    .split('\n')
    .map((para) => {
      let out = ''
      for (const ch of para) {
        out += ch
        const hit = applyRules(out, rules)
        if (hit) out = out.slice(0, hit.from) + hit.text
      }
      return out
    })
    .join('\n')
}

/** Words an English apostrophe starts (’tis, ’em, rock ’n’ roll), not an opening quote. */
const ELISIONS =
  /^(?:tis|twas|til|em|cause|cos|coz|n|bout|round|nuff|scuse|kay|ere|neath|gainst|tween|im|er|e)\b/i

/** Whether a quote mark at `i` in `text` opens a quotation (after a space, a bracket, a dash). */
const opensAt = (text: string, i: number) => i === 0 || /[\s([{—–\u00a0]/.test(text[i - 1]!)

/**
 * Fixes the typography of finished text (pasted, imported, from elsewhere): curly quotes and
 * apostrophes (leading elisions and decades as apostrophes), three dots, dashes, and in French
 * guillemets and the spaces before ; : ! ?. Text in URLs keeps its colons.
 */
export function fixTypographyText(
  text: string,
  lang: TypographyLang,
  opts: TypographyOptions = {},
): string {
  let t = text.replace(/\.\.\./g, lang === 'ja' ? '……' : '…')
  if (opts.dashes !== false && lang === 'ja')
    t = t.replace(/(?<=[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}ー、。「」『』！？])-{2,3}/gu, '――')
  if (opts.dashes !== false) t = t.replace(/---/g, '—').replace(/--/g, '–')
  // Apostrophes inside a word, then leading ones: ’tis, ’90s. Japanese has no spaces between
  // words: only a Latin word holds an apostrophe.
  t =
    lang === 'ja'
      ? t.replace(/(\p{Script=Latin})'(\p{Script=Latin})/gu, '$1’$2')
      : t.replace(/(\p{L})'(\p{L})/gu, '$1’$2')
  t = t.replace(/'(?=\d{2}s?\b)/g, '’')
  t = [...t]
    .map((c, i, all) =>
      c === "'" && opensAt(t, i) && ELISIONS.test(all.slice(i + 1, i + 8).join('')) ? '’' : c,
    )
    .join('')
  if (lang === 'fr') {
    t = t.replace(/"([^"\n]*)"/g, (_m, inner: string) => `«${NBSP}${inner.trim()}${NBSP}»`)
    t = t.replace(/«[ \u00a0\u202f]*/g, `«${NBSP}`).replace(/[ \u00a0\u202f]*»/g, `${NBSP}»`)
    // Not in URLs: a ? or ! with no space after it inside a word stays as it is. Quebec takes a
    // plain or wide space away and keeps a narrow one.
    t = spaceBeforeMarks(opts.spelling)
      ? t.replace(/([^\s/=&\u00a0\u202f])[ \u00a0\u202f]*([;!?]+)(?=\s|$|[»”)])/g, `$1${NNBSP}$2`)
      : t.replace(/([^\s/=&\u00a0\u202f])[ \u00a0]+([;!?]+)(?=\s|$|[»”)])/g, '$1$2')
    t = t.replace(/(\p{L}|[»)])[ \u202f]*:(?!\/\/)(?=\s|$)/gu, `$1${NBSP}:`)
    t = t.replace(/'/g, '’')
    t = t.replace(/(^|\n)[-–] /g, `$1—${NBSP}`)
  } else if (lang === 'de' || lang === 'es') {
    const [open, close, open1, close1] =
      lang === 'de'
        ? opts.spelling === 'de-CH'
          ? ['«', '»', '‹', '›']
          : ['„', '“', '‚', '‘']
        : opts.spelling === 'es-ES'
          ? ['«', '»', '“', '”']
          : ['“', '”', '‘', '’']
    let inner = false
    t = [...t]
      .map((c, i) => {
        if (c === '\n') inner = false
        if (c === '"') return opensAt(t, i) ? open : close
        if (c !== "'") return c
        if (opensAt(t, i)) return ((inner = true), open1)
        // With an inner quote open, a ' that no letter follows closes it; else an apostrophe.
        if (inner && !/\p{L}/u.test(t[i + 1] ?? '')) return ((inner = false), close1)
        return '’'
      })
      .join('')
    if (lang === 'es') t = t.replace(/(^|\n)[-–] /g, '$1—')
  } else if (lang === 'ja') {
    // 「」 for "…", 『』 for '…', each paragraph on its own; a quote opens where none is open.
    let open = false
    let open1 = false
    t = [...t]
      .map((c) => {
        if (c === '\n') open = open1 = false
        if (c === '"') {
          open = !open
          return open ? '「' : '」'
        }
        if (c === "'") {
          open1 = !open1
          return open1 ? '『' : '』'
        }
        return c
      })
      .join('')
  } else {
    t = [...t]
      .map((c, i) =>
        c === '"' ? (opensAt(t, i) ? '“' : '”') : c === "'" ? (opensAt(t, i) ? '‘' : '’') : c,
      )
      .join('')
  }
  return t
}

/** Common slips, by language, put right when the word is finished (Backspace takes it back). */
export const TYPOS: Record<TypographyLang, Record<string, string>> = {
  en: {
    teh: 'the',
    adn: 'and',
    hte: 'the',
    taht: 'that',
    wich: 'which',
    recieve: 'receive',
    beleive: 'believe',
    becuase: 'because',
    seperate: 'separate',
    definately: 'definitely',
    occured: 'occurred',
    untill: 'until',
    thier: 'their',
    freind: 'friend',
    wierd: 'weird',
    tommorow: 'tomorrow',
    accross: 'across',
    goverment: 'government',
    alot: 'a lot',
    noone: 'no one',
    truely: 'truly',
    begining: 'beginning',
  },
  // Hindi: misspellings common in typed Hindi, each with one standard spelling.
  hi: {
    कृप्या: 'कृपया',
    आर्शीवाद: 'आशीर्वाद',
    आशिर्वाद: 'आशीर्वाद',
    उज्वल: 'उज्ज्वल',
    अत्याधिक: 'अत्यधिक',
    अनाधिकार: 'अनधिकार',
    प्रदर्शिनी: 'प्रदर्शनी',
    स्त्रोत: 'स्रोत',
    सहस्त्र: 'सहस्र',
    प्रमाणिक: 'प्रामाणिक',
    इतिहासिक: 'ऐतिहासिक',
    पुज्य: 'पूज्य',
    अनुग्रहित: 'अनुगृहीत',
    दुरावस्था: 'दुरवस्था',
    अंतर्ध्यान: 'अंतर्धान',
    ज्योत्सना: 'ज्योत्स्ना',
    उपलक्ष: 'उपलक्ष्य',
    मंत्रीमंडल: 'मंत्रिमंडल',
    प्रज्ज्वलित: 'प्रज्वलित',
    पैत्रिक: 'पैतृक',
  },
  fr: {
    parmis: 'parmi',
    malgrès: 'malgré',
    apparament: 'apparemment',
    developpement: 'développement',
    aggréable: 'agréable',
    connection: 'connexion',
    parceque: 'parce que',
    language: 'langage',
    dailleurs: 'd’ailleurs',
    aujourdhui: 'aujourd’hui',
    biensur: 'bien sûr',
  },
  de: {
    seperat: 'separat',
    vieleicht: 'vielleicht',
    wiederspiegeln: 'widerspiegeln',
    standart: 'Standard',
    nähmlich: 'nämlich',
    vorraus: 'voraus',
    wiederrum: 'wiederum',
    agressiv: 'aggressiv',
    rythmus: 'Rhythmus',
    tollerant: 'tolerant',
    entgültig: 'endgültig',
    poblem: 'Problem',
    garnicht: 'gar nicht',
    zuende: 'zu Ende',
  },
  es: {
    aver: 'a ver',
    porfavor: 'por favor',
    enserio: 'en serio',
    atravez: 'a través',
    sinembargo: 'sin embargo',
    osea: 'o sea',
    asique: 'así que',
    tambien: 'también',
    despues: 'después',
    deberia: 'debería',
    habia: 'había',
  },
  // Japanese is typed through an input method and has no spaces to end a word: no slips to put right.
  ja: {},
}

export interface AutocorrectOptions {
  /** Common slips put right. */
  typos?: boolean
  /** A capital at the start of a sentence, and TWo CApitals made one. */
  capitals?: boolean
  /** The writer's own: an abbreviation and what it stands for (`tk` → `to come`). */
  replacements?: [string, string][]
}

// The danda ends a Hindi sentence as a full stop does.
const END = '([\\s.,;:!?…»”“)।])'
/** Words ending in a full stop that do not end a sentence. */
const ABBREV =
  '(?<!\\b(?:e\\.g|i\\.e|etc|Mr|Mrs|Ms|Dr|St|vs|cf|p|pp|no|vol|M|Mme|Mlle|Dr|av|apr|J\\.-C))'

/** Keeps a word's capital: a slip typed with one is put right with one. */
const sameCase = (typed: string, right: string) =>
  typed[0] === typed[0]!.toUpperCase() && typed[0] !== typed[0]!.toLowerCase()
    ? right[0]!.toUpperCase() + right.slice(1)
    : right

/** Autocorrect as input rules, run when a word is finished. */
export function autocorrectRules(lang: TypographyLang, opts: AutocorrectOptions): TypographyRule[] {
  const out: TypographyRule[] = []
  const own = new Map(
    (opts.replacements ?? []).filter(([a, b]) => a && b).map(([a, b]) => [a.toLowerCase(), b]),
  )
  const slips = new Map(Object.entries(opts.typos ? TYPOS[lang] : {}))
  /** A finished word put right: the writer's replacement as written, a slip in the case typed. */
  const fix = (word: string) =>
    own.get(word.toLowerCase()) ??
    (slips.has(word.toLowerCase()) ? sameCase(word, slips.get(word.toLowerCase())!) : word)
  if (opts.capitals) {
    // A sentence's first word, once finished, starts with a capital (and is put right too).
    out.push({
      find: new RegExp(`(^|${ABBREV}[.!?…]["”»’)]*\\s+)(\\p{Ll}[\\p{L}’'-]*)${END}$`, 'u'),
      replace: (m) => {
        const w = fix(m[2]!)
        return `${m[1]}${w[0]!.toUpperCase()}${w.slice(1)}${m[3]}`
      },
    })
    // TWo CApitals at the start of a word: the second made small.
    out.push({
      find: new RegExp(`(^|[^\\p{L}])(\\p{Lu})(\\p{Lu})(\\p{Ll}{2,})${END}$`, 'u'),
      replace: (m) => `${m[1]}${m[2]}${m[3]!.toLowerCase()}${m[4]}${m[5]}`,
    })
  }
  const keys = [...own.keys(), ...slips.keys()]
  if (keys.length) {
    const esc = keys.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
    out.push({
      // Not inside a word: a Devanagari vowel sign (a mark) belongs to the word before.
      find: new RegExp(`(^|[^\\p{L}\\p{M}\\p{N}_])(${esc})${END}$`, 'iu'),
      replace: (m) => `${m[1]}${fix(m[2]!)}${m[3]}`,
    })
  }
  return out
}
