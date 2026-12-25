import { ACCENTS } from '../marks'
import {
  ABBREVIATIONS,
  BE_EN,
  BE_ES,
  BE_FR,
  CLICHES,
  DEGREE_EN,
  DETERMINERS_DE,
  DETERMINERS_ES,
  DETERMINERS_FR,
  EASY_READ_ABBREVIATIONS,
  FEELINGS_EN,
  FILLERS,
  foldIndic,
  GLUE,
  INTRANSITIVE_EN,
  KNOWN_ACRONYMS,
  LINKING_EN,
  NOT_ADVERBS_EN,
  NOT_ADVERBS_ES,
  NOT_ADVERBS_FR,
  NOT_PASSIVE_DE,
  NOT_PASSIVE_EN,
  NOT_PASSIVE_ES,
  NOT_PASSIVE_FR,
  NUMBER_PARTS,
  NUMBER_WORDS,
  PARTICIPLES_DE,
  PARTICIPLES_EN,
  PARTICIPLES_ES,
  PARTICIPLES_FR,
  PERCENTAGES,
  REFLEXIVE_FR,
  SIMPLER,
  STRONG_LANGUAGE,
  TAG_SUBJECTS,
  TAGS,
  WERDEN_DE,
  type ProseLang,
} from './lexicon'
import { hindiVariantCounts, proofHindi } from '../hindi/proof'
import { proofJapanese, speechIn, variantCounts, type VariantCounts } from '../japanese/proof'
import { CJK_BREAK, stripRuby } from '../japanese/ruby'
import { PROSE_DEFAULTS, type ProseRule, type ProseSettings } from './settings'

/** Words a text needs before its grade means much: below, it is too short to measure. */
export const READING_MIN_WORDS = 100
/** Easy Read keeps sentences to this many words. */
const EASY_READ_WORDS = 15

/**
 * The prose report: readability, sentence lengths and style checks over plain text, in English,
 * French, German, Spanish, Hindi and Japanese. Everything here is counting and word lists, with no
 * model: the same text always gives the same report. Offsets are into the text given; the editor
 * maps them back to the page.
 *
 * Not every check exists in every language. The reading grade (and the hard sentences, reading
 * ease and LIX that go with it) is a formula made for English, French, German and Spanish: Hindi
 * and Japanese have none (hasReadingGrade). Japanese is written without spaces, so it is counted
 * as Shiro counts its words, one kanji or kana at a time (see vault/words.ts): its phrase lists
 * (clichés, plainer words, weakeners) match character by character, and the checks that need
 * real words (echoes, frequent and overused words, repeated phrases, sentence starters, sticky
 * sentences, Easy Read's long sentences) are off for it (hasWordChecks).
 */

/** Languages a reading grade is made for: Flesch-Kincaid and its French, German, Spanish kin. */
const GRADED: ReadonlySet<ProseLang> = new Set<ProseLang>(['en', 'fr', 'de', 'es'])
/** Whether the report gives a reading grade (with hard sentences, ease and LIX) in a language. */
export const hasReadingGrade = (lang: ProseLang): boolean => GRADED.has(lang)
/** Whether the checks that count whole words (echoes, starters, repeated phrases…) run. */
export const hasWordChecks = (lang: ProseLang): boolean => lang !== 'ja'
/** Scripts without capitals: a capital tells no name, so the book's own names do. */
/** Languages whose manuscript signs and double spellings are checked (japanese and hindi/proof). */
const proofed = (lang: ProseLang) => lang === 'ja' || lang === 'hi'

const CASELESS: ReadonlySet<ProseLang> = new Set<ProseLang>(['hi', 'ja'])

export interface ProseRange {
  from: number
  to: number
}

/** One passage a check flags. */
export interface ProseFinding extends ProseRange {
  rule: ProseRule
  text: string
  /** A plainer word, or "said" for a dialogue tag; in a Japanese check, what to write instead. */
  hint?: string
  /** What ties repeated findings together: the word an echo repeats, the sign a check is about. */
  key?: string
  /** Stays the same while the words and their sentence do: what "Ignore here" keeps. */
  id: string
}

export interface ProseSentence extends ProseRange {
  words: number
  grade: number
  level: 'ok' | 'hard' | 'veryHard'
  /** Mostly inside quotation marks or a dialogue dash. */
  dialogue: boolean
}

export interface ProseCount {
  word: string
  count: number
}

export interface ProseReport {
  lang: ProseLang
  stats: {
    letters: number
    characters: number
    words: number
    sentences: number
    paragraphs: number
    syllables: number
    readingSeconds: number
    /** Words inside dialogue. */
    dialogueWords: number
  }
  readability: {
    /** School grade (US years of schooling) needed to read the text comfortably. */
    grade: number
    /**
     * Flesch reading ease in English, Kandel and Moles in French, Amstad in German, Fernández
     * Huerta in Spanish: 100 is easiest.
     */
    ease: number
    /** Läsbarhetsindex: sentence length plus share of long words; the same scale in any language. */
    lix: number
    /** Young: below the readers' floor (a children's book that reads younger than them). */
    level: GradeLevel
  }
  sentences: ProseSentence[]
  /** Average sentence length in words, and how much lengths vary (standard deviation). */
  lengths: { mean: number; spread: number }
  findings: ProseFinding[]
  /** Findings left out because the writer ignored them here. */
  dismissed: number
  dialogue: ProseRange[]
  tags: { plain: number; other: number; verbs: ProseCount[] }
  /** The words sentences start with, most frequent first. */
  starters: ProseCount[]
  /** The most frequent words that carry meaning. */
  frequent: ProseCount[]
  echoes: ProseCount[]
  /** Words used far more often here than in the whole book. */
  overused: (ProseCount & { ratio: number })[]
  /** Word groups repeated within the text. */
  phrases: ProseCount[]
  /** Nouns, verbs and adjectives, for the linguistic focus; only with a tagger. */
  parts: Record<'noun' | 'verb' | 'adjective', ProseRange[]> | null
}

/** How often each word appears in the whole book, to tell an overused word from a common one. */
export interface ProseBaseline {
  words: number
  counts: Map<string, number>
  /** Japanese and Hindi: how often the book writes each form of a word that has several (japanese/proof). */
  variants?: VariantCounts
}

/** A word's part of speech and dictionary form, as a tagger reads it in its sentence. */
export interface ProseTag {
  pos: 'noun' | 'verb' | 'adjective' | 'adverb' | 'other'
  /** The dictionary form: "run" for "ran". */
  root?: string
  /** A past participle used as a verb ("was written"), not as an adjective ("was tired"). */
  participle?: boolean
  /** A person's or a place's name. */
  name?: boolean
}

/**
 * Reads parts of speech for one language. Without one, the checks go by spelling and word
 * lists; with one, adverbs, the passive and echoes go by what each word is in its sentence.
 */
export interface ProseTagger {
  lang: ProseLang
  /** Changes when the tagger does, so paragraphs read with another one are read again. */
  id: string
  /** One tag per word of the paragraph, in order. */
  tag(paragraph: string, words: ProseRange[]): (ProseTag | undefined)[]
}

/**
 * How common words are in one language, for the rare word check (`wordRanks` in
 * `@shiro/core/frequency`). Passed in like the tagger, since the list is large.
 */
export interface ProseWordRanks {
  lang: ProseLang
  /** The last rank the list tells apart: a cutoff past it cannot be told. */
  size: number
  /** 1 for the most common word, Infinity for one the list does not have. */
  rank(word: string): number
}

export interface ProseOptions {
  lang: ProseLang
  settings?: ProseSettings
  baseline?: ProseBaseline | null
  tagger?: ProseTagger | null
  ranks?: ProseWordRanks | null
  /** Words the book itself knows (its Notebook's names and terms): never rare. */
  known?: readonly string[]
  /** Acronyms spelled out earlier in the book (ProseBook `explainedIn`): the reader knows them. */
  explained?: readonly string[]
  /** Ids of findings the writer chose to ignore where they are. */
  dismissed?: ReadonlySet<string>
}

// ---------------------------------------------------------------- tokens

interface Token extends ProseRange {
  raw: string
  /** Lower case, straight apostrophes, œ and æ spelled out: what lists are matched against. */
  lower: string
  /** `lower` without an elided article or pronoun ("l'instant" is "instant"), or a possessive. */
  norm: string
  /** The elided word before the apostrophe, if any ("l", "s", "qu"). */
  elided: string
  stem: string
  sentence: number
  paragraph: number
  /** Position in the sentence, from 0. */
  index: number
  dialogue: boolean
  pos?: ProseTag
}

/**
 * A word, as countWords (vault/words.ts) counts it: combining marks stay inside it (Hindi's vowel
 * signs), and each kanji or kana is a word of its own.
 */
const CJK = '\\p{sc=Han}\\p{sc=Hiragana}\\p{sc=Katakana}\\u30fc'
const PART = `(?:(?![${CJK}])[\\p{L}\\p{N}])[\\p{M}]*(?:(?![${CJK}])[\\p{L}\\p{M}\\p{N}])*`
const WORD = new RegExp(`[${CJK}]|${PART}(?:['’-]${PART})*`, 'gu')
/** A word without its apostrophes and hyphens, where acronyms are looked for. */
const LETTERS = new RegExp(`[${CJK}]|${PART}`, 'gu')
/** Two kanji or kana or more: words that spell out an acronym in Japanese. */
const CJK_RUN = new RegExp(`[${CJK}]{2,}`, 'u')
const ELISION = /^(l|d|j|m|t|s|n|c|qu|jusqu|lorsqu|puisqu|quoiqu)'(?=\p{L})/u
/** Reading speed, in words a minute; in Japanese, characters a minute (about 400 to 600). */
const READING_WPM: Record<ProseLang, number> = {
  en: 250,
  fr: 250,
  de: 250,
  es: 250,
  hi: 250,
  ja: 500,
}

/** Folds a word or phrase for matching: lower case, straight apostrophes, ligatures spelled out. */
export function foldProse(s: string): string {
  return foldIndic(s)
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .replace(/\s+/g, ' ')
    .trim()
}

function normalize(lower: string, lang: ProseLang): { norm: string; elided: string } {
  if (lang === 'fr') {
    const m = ELISION.exec(lower)
    return m ? { norm: lower.slice(m[0].length), elided: m[1]! } : { norm: lower, elided: '' }
  }
  if (lang === 'en') return { norm: lower.replace(/'s$/, ''), elided: '' }
  return { norm: lower, elided: '' }
}

/** A light stem, so "look", "looks" and "looked" echo one another. */
export function stemProse(word: string, lang: ProseLang): string {
  let w = word
  if (lang === 'fr') {
    if (w.length > 4) w = w.replace(/(?:es|s|x)$/, '')
    if (w.length > 4) w = w.replace(/e$/, '')
    return w
  }
  if (lang === 'es') {
    // "mirada", "mirado", "miradas": one stem.
    if (w.length > 4) w = w.replace(/(?:es|s)$/, '')
    if (w.length > 4) w = w.replace(/[aoe]$/, '')
    return w
  }
  if (lang === 'de') {
    // "sagte", "sagten", "sagt"; "Hauses", "Häuser" stays apart from "Haus", as umlauts do.
    if (w.length > 4) w = w.replace(/(?:ern|en|er|em|es|e|n|s)$/, '')
    return w
  }
  if (lang === 'hi') {
    // Plural, oblique and gender endings (folded, see foldIndic): "लड़का", "लड़के", "लड़कों";
    // "बात", "बातें"; "कहा", "कही".
    if (w.length > 3) w = w.replace(/(?:ियों|ियां|ाओं|ाएं|ुओं|ों|ें|ां|ीं)$/, '')
    if (w.length > 3) w = w.replace(/[ाेी]$/, '')
    return w
  }
  // A kanji or a kana is its own word.
  if (lang === 'ja') return w
  if (w.length > 4 && w.endsWith('ies')) return `${w.slice(0, -3)}y`
  if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3)
  else if (w.length > 4 && w.endsWith('ed')) w = w.slice(0, -2)
  else if (w.length > 4 && w.endsWith('es') && /(?:ch|sh|ss|x|z)es$/.test(w)) w = w.slice(0, -2)
  else if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us'))
    w = w.slice(0, -1)
  // "stopped", "running": one letter of the doubled consonant goes with the ending.
  if (w !== word && /([b-df-hj-np-tv-z])\1$/.test(w) && !/(?:ll|ss|ff|zz)$/.test(w))
    w = w.slice(0, -1)
  return w.replace(/e$/, '')
}

const VOWELS_FR = /[aeiouyàâäéèêëîïôöùûüÿœæ]+/g
const VOWELS_DE = /[aeiouyäöü]+/g
const VOWELS_ES = /[aeiouáéíóúü]+/g

/** Syllables in a word: a spelling rule of thumb, as readability formulas expect. */
export function syllables(word: string, lang: ProseLang): number {
  if (/^\p{N}+$/u.test(word)) return 1
  if (lang === 'hi') {
    // Each consonant not joined to the next by a virama, and each independent vowel, is a
    // syllable (an akshara); a final consonant without a vowel sign loses its vowel ("कमल" is
    // ka-mal), as Hindi speaks it.
    const akshara = /[\u0915-\u0939\u0958-\u095F](?!\u093C?\u094D)|[\u0904-\u0914\u0960\u0961]/gu
    const n = word.match(akshara)?.length ?? 0
    const silent = n > 1 && /[\u0915-\u0939\u0958-\u095F]\u093C?$/u.test(word) ? 1 : 0
    return Math.max(1, n - silent)
  }
  // A kana is a mora; a kanji is counted as one too (its reading is not in the text).
  if (lang === 'ja') return Math.max(1, [...word].length)
  if (lang === 'fr') {
    const w = word.toLowerCase().replace(/[^\p{L}]/gu, '')
    let n = w.match(VOWELS_FR)?.length ?? 0
    // A final mute e: "porte" is one syllable, "portes" too.
    if (n > 1 && /[^aeiouyàâäéèêëîïôöùûüÿœæ]es?$/.test(w)) n--
    return Math.max(1, n)
  }
  if (lang === 'de') {
    // "ei", "ie", "au", "eu", "äu" are one sound: a vowel group is a syllable.
    const w = word.toLowerCase().replace(/[^\p{L}]/gu, '')
    return Math.max(1, w.match(VOWELS_DE)?.length ?? 0)
  }
  if (lang === 'es') {
    const w = word.toLowerCase().replace(/[^\p{L}]/gu, '')
    let n = w.match(VOWELS_ES)?.length ?? 0
    // Two strong vowels, or a stressed í or ú beside a vowel, are two syllables: "po-e-ta", "dí-a".
    n += w.match(/[aeoáéó](?=[aeoáéó])/g)?.length ?? 0
    n += w.match(/[íú](?=[aeiouáéó])|[aeiouáéó](?=[íú])/g)?.length ?? 0
    return Math.max(1, n)
  }
  let w = word
    .normalize('NFD')
    .replace(ACCENTS, '')
    .toLowerCase()
    .replace(/[^a-z]/g, '')
  if (!w) return 1
  if (w.length <= 3) return 1
  w = w.replace(/(?:[^laeiouy]es|[^td]ed|[^laeiouy]e)$/, '').replace(/^y/, '')
  return Math.max(1, w.match(/[aeiouy]{1,2}/g)?.length ?? 1)
}

interface Paragraph extends ProseRange {
  /** Sentence ranges, in order. */
  sentences: ProseRange[]
}

/** Splits a paragraph into sentences, keeping "Mr. Hale" and “Stop!” he said. together. */
const segmenters = new Map<ProseLang, Intl.Segmenter>()
const abbreviations = new Map<ProseLang, Set<string>>()

function splitSentences(text: string, from: number, to: number, lang: ProseLang): ProseRange[] {
  let segmenter = segmenters.get(lang)
  if (!segmenter)
    segmenters.set(lang, (segmenter = new Intl.Segmenter(lang, { granularity: 'sentence' })))
  let abbrev = abbreviations.get(lang)
  if (!abbrev) abbreviations.set(lang, (abbrev = new Set(ABBREVIATIONS[lang])))
  const out: ProseRange[] = []
  for (const s of segmenter.segment(text.slice(from, to))) {
    let a = from + s.index
    let b = a + s.segment.length
    while (a < b && /\s/.test(text[a]!)) a++
    while (b > a && /\s/.test(text[b - 1]!)) b--
    if (a === b) continue
    const prev = out[out.length - 1]
    if (prev) {
      // Speech then its tag ("“Stop!” he said."), or a title before a name, is one sentence.
      const lead = /^[\s"'“”«»‘’„‚¿¡—–(-]*(\p{L})/u.exec(text.slice(a, b))?.[1]
      const last = /([\p{L}\p{M}]+)\.$/u.exec(text.slice(prev.from, prev.to))?.[1]
      // Japanese: speech, then what is said of it: 「行こう。」と彼は言った。
      const after =
        lang === 'ja' &&
        /[」』]$/.test(text.slice(prev.from, prev.to)) &&
        /^(?:と|って|っと)/.test(text.slice(a, b))
      if (
        (lead && lead !== lead.toUpperCase()) ||
        (last && abbrev.has(foldIndic(last.toLowerCase()))) ||
        after
      ) {
        prev.to = b
        continue
      }
    }
    out.push({ from: a, to: b })
  }
  return out
}

const CLOSERS: Record<string, string> = {
  '“': '”',
  '«': '»',
  '‘': '’',
  '"': '"',
  // German: „so“, ‚so‘, and »so« in books.
  '„': '“',
  '‚': '‘',
  '»': '«',
  // Japanese: 「so」, and 『so』 inside.
  '「': '」',
  '『': '』',
}

/**
 * Dialogue: text in quotation marks, and paragraphs that open with a dash (the French and
 * Spanish way). A quotation left open closes at the end of its paragraph.
 */
function dialogueIn(text: string, paragraphs: Paragraph[], lang: ProseLang): ProseRange[] {
  const out: ProseRange[] = []
  for (const p of paragraphs) {
    if (/[—–―]/.test(text[p.from]!)) {
      if (lang !== 'es') {
        out.push({ from: p.from, to: p.to })
        continue
      }
      // Spanish sets the narrator's words off with dashes inside the speech:
      // "—Ven aquí —susurró ella—. ¿Vienes?" The speech is what lies outside them.
      let at = p.from
      let speech = true
      for (let i = p.from + 1; i < p.to; i++) {
        if (!/[—–―]/.test(text[i]!)) continue
        if (speech) {
          // An aside opens on a dash after a space: " —susurró".
          if (!/\s/.test(text[i - 1] ?? '')) continue
          if (i > at) out.push({ from: at, to: i })
          speech = false
        } else {
          speech = true
          at = i + 1
        }
      }
      if (speech && at < p.to) out.push({ from: at, to: p.to })
      continue
    }
    let open: { at: number; closer: string } | null = null
    for (let i = p.from; i < p.to; i++) {
      const c = text[i]!
      if (open) {
        if (c !== open.closer) continue
        // ’ is also an apostrophe: it closes a quotation only when no letter follows.
        if (c === '’' && /\p{L}/u.test(text[i + 1] ?? '')) continue
        out.push({ from: open.at, to: i + 1 })
        open = null
      } else if (c in CLOSERS) {
        if (c === '‘' && /\p{L}/u.test(text[i - 1] ?? '')) continue
        open = { at: i, closer: CLOSERS[c]! }
      }
    }
    if (open) out.push({ from: open.at, to: p.to })
  }
  return out
}

function tokenize(text: string, paragraphs: Paragraph[], dialogue: ProseRange[], lang: ProseLang) {
  const tokens: Token[] = []
  const sentences: ProseRange[] = []
  let d = 0
  paragraphs.forEach((p, pi) => {
    for (const s of p.sentences) {
      const si = sentences.push(s) - 1
      let index = 0
      for (const m of text.slice(s.from, s.to).matchAll(WORD)) {
        const from = s.from + m.index
        const raw = m[0]
        const lower = foldProse(raw)
        const { norm, elided } = normalize(lower, lang)
        while (d < dialogue.length && dialogue[d]!.to <= from) d++
        const inside = !!dialogue[d] && dialogue[d]!.from <= from
        tokens.push({
          from,
          to: from + raw.length,
          raw,
          lower,
          norm,
          elided,
          stem: stemProse(norm, lang),
          sentence: si,
          paragraph: pi,
          index: index++,
          dialogue: inside,
        })
      }
    }
  })
  return { tokens, sentences }
}

// ---------------------------------------------------------------- phrases

interface Phrase {
  words: string[]
  hint?: string
  /** Counts only as a verb ("permit", not "a permit"). */
  verb?: boolean
}

/**
 * Phrases from a list, indexed by their first word. A leading or trailing `*` is dropped. In
 * Japanese, each kanji or kana is a word (see WORD), so a phrase is split into them.
 */
function phraseIndex(list: string[], withHints = false, lang?: ProseLang): Map<string, Phrase[]> {
  const out = new Map<string, Phrase[]>()
  for (const line of list) {
    const [head, right] = withHints ? line.split('=') : [line]
    const verb = /\(verb\)/.test(head ?? '')
    const left = (head ?? '').replace(/\(verb\)/, '')
    const folded = foldProse(left)
    const words =
      lang === 'ja'
        ? [...folded.matchAll(WORD)].map((m) => m[0])
        : folded.split(' ').filter(Boolean)
    while (words[0] === '*') words.shift()
    while (words[words.length - 1] === '*') words.pop()
    if (!words.length) continue
    const hint = right?.trim()
    const p: Phrase = { words, ...(hint ? { hint } : {}), ...(verb ? { verb } : {}) }
    out.set(words[0]!, [...(out.get(words[0]!) ?? []), p])
  }
  for (const list of out.values()) list.sort((a, b) => b.words.length - a.words.length)
  return out
}

/** Every match of the phrases, longest first, without overlaps, each within one sentence. */
function matchPhrases(tokens: Token[], index: Map<string, Phrase[]>) {
  const out: { first: number; last: number; hint?: string; verb?: boolean }[] = []
  for (let i = 0; i < tokens.length; i++) {
    for (const p of index.get(tokens[i]!.lower) ?? []) {
      const last = i + p.words.length - 1
      const end = tokens[last]
      if (!end || end.sentence !== tokens[i]!.sentence) continue
      if (!p.words.every((w, k) => w === '*' || w === tokens[i + k]!.lower)) continue
      out.push({
        first: i,
        last,
        ...(p.hint ? { hint: p.hint } : {}),
        ...(p.verb ? { verb: true } : {}),
      })
      i = last
      break
    }
  }
  return out
}

// ---------------------------------------------------------------- readability

/**
 * How much a syllable weighs in each language's reading ease against Flesch's 84.6: Kandel and
 * Moles (French) 73.6, Amstad (German) 58.5, Fernández Huerta (Spanish) 60, since words run
 * longer in those languages.
 */
const SYLLABLE_WEIGHT: Partial<Record<ProseLang, number>> = {
  en: 84.6,
  fr: 73.6,
  de: 58.5,
  es: 60,
}

/**
 * Grade from sentence length and syllables per word: Flesch-Kincaid, scaled for the language. 0
 * in a language without a grade (see hasReadingGrade).
 */
function gradeOf(wordsPerSentence: number, syllablesPerWord: number, lang: ProseLang) {
  const w = SYLLABLE_WEIGHT[lang]
  if (w === undefined) return 0
  const weight = 11.8 * (w / 84.6)
  return 0.39 * wordsPerSentence + weight * syllablesPerWord - 15.59
}

function easeOf(wordsPerSentence: number, syllablesPerWord: number, lang: ProseLang) {
  if (!GRADED.has(lang)) return 0
  if (lang === 'fr') return 207 - 1.015 * wordsPerSentence - 73.6 * syllablesPerWord
  if (lang === 'de') return 180 - wordsPerSentence - 58.5 * syllablesPerWord
  if (lang === 'es') return 206.84 - 1.02 * wordsPerSentence - 60 * syllablesPerWord
  return 206.835 - 1.015 * wordsPerSentence - 84.6 * syllablesPerWord
}

const round1 = (n: number) => Math.round(n * 10) / 10

/** How a grade sits against the readers' band: what the prose report and the Board colour by. */
export type GradeLevel = 'good' | 'fair' | 'hard' | 'young'

export function gradeLevel(
  grade: number,
  words: number,
  settings: Pick<ProseSettings, 'targetGrade' | 'floorGrade'>,
): GradeLevel {
  // Too few words to tell a young text from a few short lines: no floor below 100.
  if (settings.floorGrade > 0 && words >= READING_MIN_WORDS && grade < settings.floorGrade)
    return 'young'
  if (grade <= settings.targetGrade) return 'good'
  return grade <= settings.targetGrade + 3 ? 'fair' : 'hard'
}

/** What a grade is counted from. Summed over scenes, they give a chapter's grade as one text. */
export interface ProseCounts {
  words: number
  /** Sentences with at least one word. */
  sentences: number
  syllables: number
}

/**
 * A text's counts as the prose report makes them (plain text, one paragraph per line), without
 * the checks: cheap enough to run over every scene of a book.
 */
export function proseCounts(text: string, lang: ProseLang): ProseCounts {
  const out: ProseCounts = { words: 0, sentences: 0, syllables: 0 }
  for (const line of text.split('\n')) {
    const p = line.trim()
    if (!/[\p{L}\p{N}]/u.test(p)) continue
    for (const s of splitSentences(p, 0, p.length, lang)) {
      let n = 0
      for (const m of p.slice(s.from, s.to).matchAll(WORD)) {
        n++
        out.syllables += syllables(normalize(foldProse(m[0]), lang).norm, lang)
      }
      out.words += n
      if (n) out.sentences++
    }
  }
  return out
}

/**
 * A text's grade from its counts, as the prose report gives it (0 without words), and how it sits
 * against the readers' band.
 */
export function countsGrade(
  c: ProseCounts,
  lang: ProseLang,
  settings: Pick<ProseSettings, 'targetGrade' | 'floorGrade'>,
): { grade: number; level: GradeLevel } {
  const grade =
    c.words && c.sentences
      ? Math.max(0, gradeOf(c.words / c.sentences, c.syllables / c.words, lang))
      : 0
  // Without a grade there is nothing to hold against the readers' band: never "young".
  const level = GRADED.has(lang) ? gradeLevel(grade, c.words, settings) : 'good'
  return { grade: round1(grade), level }
}

// ---------------------------------------------------------------- one paragraph

/** What stays the same for every paragraph of a run: the settings and the lists they make. */
interface Context {
  lang: ProseLang
  settings: ProseSettings
  off: Set<ProseRule>
  ignore: Set<string>
  glue: Set<string>
  plainTags: Set<string>
  otherTags: Set<string>
  cliches: Map<string, Phrase[]>
  simpler: Map<string, Phrase[]>
  fillers: Map<string, Phrase[]>
  /** Strong language: whole words, and stems that match any ending. */
  strong: { words: Set<string>; stems: string[] }
  tagger: ProseTagger | null
}

interface SentenceRead extends ProseRange {
  words: number
  grade: number
  level: ProseSentence['level']
  dialogue: boolean
  /** Its first word, as an index into the tokens; -1 without words. */
  first: number
}

/** A paragraph read on its own: everything that does not look beyond it. Offsets are its own. */
interface ParagraphRead {
  tokens: Token[]
  syllables: number[]
  sentences: SentenceRead[]
  dialogue: ProseRange[]
  findings: ProseFinding[]
  /** Dialogue tags found, each as its verb and whether it is a plain one. */
  tags: [string, boolean][]
  /** Groups of two to four words within a sentence, with where each starts. */
  grams: Map<string, number[]>
}

const SOFT_EN = new Set(['not', 'never', 'also', 'already', 'just', 'often', 'always', 'still'])
const SOFT_FR = new Set(
  'pas plus jamais déjà souvent toujours bien très aussi encore tout vite été'.split(' '),
)
const SOFT_ES = new Set(
  'no nunca jamás ya siempre también muy tan bien más menos todavía aún casi bastante demasiado poco'.split(
    ' ',
  ),
)
const DEGREE_ES = new Set('muy tan bastante demasiado más menos poco'.split(' '))
/** What ends a German clause after a participle: "wurde gefangen und eingesperrt". */
const CLAUSE_END_DE = new Set('und oder aber denn sondern doch'.split(' '))
/** Verbs that may follow a German passive participle: "gebaut worden", "gebaut werden können". */
const AFTER_PARTICIPLE_DE = new Set(
  'worden werden wird wurde wurden würde würden sein ist war können konnte müssen musste sollen sollte dürfen durfte wollen wollte'.split(
    ' ',
  ),
)

/** A German past participle as a passive takes it: "gebaut", "gefunden", "zerstört". */
function participleDe(t: Token): boolean {
  const w = t.norm
  if (t.raw[0] !== t.raw[0]!.toLowerCase() || NOT_PASSIVE_DE.has(w)) return false
  if (PARTICIPLES_DE.has(w)) return true
  return /^(?:\p{L}*ge\p{L}{2,}|(?:be|ver|zer|ent|er|emp|miss|durch|über|unter|hinter|wider|voll)\p{L}{2,})t$/u.test(
    w,
  )
}

/** A Spanish past participle, in any gender and number: "construido", "escritas". */
function participleEs(w: string): string | null {
  for (const b of [w, w.replace(/s$/, ''), w.replace(/as?$/, 'o')])
    if ((b.length >= 5 && /(?:ado|ido|ído)$/.test(b)) || PARTICIPLES_ES.has(b)) return b
  return null
}

/** The id a finding keeps while its words and its sentence stay the same: what "Ignore" stores. */
export function proseFindingId(rule: ProseRule, text: string, sentence: string): string {
  return findingId(rule, text, foldProse(sentence))
}
const findingId = (rule: ProseRule, text: string, folded: string) =>
  `${rule}\u0001${foldProse(text)}\u0001${folded}`

const DETERMINERS_EN = new Set(
  'a an the his her my their our your its this that these those every each no one fishing'.split(
    ' ',
  ),
)
const BY_WHEN = new Set(
  'now then far morning night noon evening dawn dusk midnight tomorrow tonight'.split(' '),
)
const PRONOUNS_EN = new Set('he she they i we you it'.split(' '))
const KIND_EN = new Set(
  'what this that these those some any the a an every no one which another same'.split(' '),
)

/**
 * Whether an English weakener weakens here: "just" meaning a moment ago, "a little" or "a lot of"
 * before a noun, "what kind of", "rather than" and "the very end" do not.
 */
function weakens(
  tokens: Token[],
  first: number,
  last: number,
  before: (i: number) => Token | undefined,
  after: (i: number) => Token | undefined,
): boolean {
  const phrase = tokens
    .slice(first, last + 1)
    .map((t) => t.norm)
    .join(' ')
  const prev = before(first)?.norm ?? ''
  const next = after(last)
  if (phrase === 'just')
    return (
      !/^(?:had|has|have|having|'d)$/.test(prev) &&
      !/^(?:now|then|as|in|before|after|when)$/.test(next?.norm ?? '')
    )
  if (phrase === 'a little' || phrase === 'a bit' || phrase === 'a lot')
    return next?.norm !== 'of' && next?.pos?.pos !== 'noun'
  if (phrase === 'kind of' || phrase === 'sort of') return !KIND_EN.has(prev)
  if (phrase === 'rather') return next?.norm !== 'than'
  if (phrase === 'very') return !DETERMINERS_EN.has(prev)
  return true
}

/** A swear word or a slur, in any common form. */
function isStrong(w: string, strong: Context['strong']): boolean {
  if (!w) return false
  if (strong.words.has(w) || (/[sx]$/.test(w) && strong.words.has(w.slice(0, -1)))) return true
  return strong.stems.some((s) => w.startsWith(s))
}

/** A number written in words: "seven", "twenty-one", "dix-neuf"; not "one" or "un" alone. */
function numberInWords(w: string, lang: ProseLang): boolean {
  const parts = w.split('-')
  return (
    parts.some((x) => NUMBER_WORDS[lang].has(x)) &&
    parts.every((x) => NUMBER_WORDS[lang].has(x) || NUMBER_PARTS[lang].has(x))
  )
}

/** Two capitals or more, maybe digits, maybe a plural s: GDP, ONU, CO2, PDFs. */
const ACRONYM = /^(\p{Lu}[\p{Lu}\p{N}]*\p{Lu}[\p{Lu}\p{N}]*)s?$/u
const ROMAN = /^M{0,4}(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})$/

/**
 * Whether an acronym is spelled out where it is: in brackets after its words ("gross domestic
 * product (GDP)"), or followed by them in brackets ("GDP (gross domestic product)").
 */
function spelledOut(text: string, from: number, to: number): boolean {
  // Japanese brackets are full width, and its words have no spaces: "人工知能（AI）".
  const before = text.slice(Math.max(0, from - 3), from)
  if (/[(（]\s*$/.test(before) && /^\s*[),;）、]/.test(text.slice(to))) return true
  const m = /^\s*[(（]([^()（）]{2,160})[)）]/.exec(text.slice(to, to + 180))
  if (!m) return false
  const inside = m[1]!.trim()
  return inside.split(/\s+/).length >= 2 || CJK_RUN.test(inside)
}

/** The acronyms a text spells out somewhere (see spelledOut), each once. */
export function acronymsSpelledOut(text: string): string[] {
  const out = new Set<string>()
  for (const m of text.matchAll(LETTERS)) {
    const key = ACRONYM.exec(m[0])?.[1]
    if (key && !out.has(key) && spelledOut(text, m.index, m.index + m[0].length)) out.add(key)
  }
  return [...out]
}

function readParagraph(p: string, cx: Context): ParagraphRead {
  const { lang, settings } = cx
  const para = { from: 0, to: p.length, sentences: splitSentences(p, 0, p.length, lang) }
  const dialogue = dialogueIn(p, [para], lang)
  const { tokens, sentences: ranges } = tokenize(p, [para], dialogue, lang)
  if (cx.tagger) {
    const tags = cx.tagger.tag(p, tokens)
    tokens.forEach((t, i) => {
      const tag = tags[i]
      if (!tag) return
      t.pos = tag
      // The dictionary form: "ran" and "running" echo "run".
      if (tag.root) t.stem = stemProse(foldProse(tag.root), lang)
    })
  }
  const findings: ProseFinding[] = []
  const add = (rule: ProseRule, from: number, to: number, extra: Partial<ProseFinding> = {}) => {
    const t = p.slice(from, to)
    if (cx.off.has(rule) || cx.ignore.has(foldProse(t))) return
    const s = ranges.find((r) => r.from <= from && from < r.to) ?? { from, to }
    findings.push({
      rule,
      from,
      to,
      text: t,
      id: proseFindingId(rule, t, p.slice(s.from, s.to)),
      ...extra,
    })
  }
  const span = (a: Token, b: Token = a) => [a.from, b.to] as const
  const isGlue = (t: Token) => cx.glue.has(t.norm) || cx.glue.has(t.lower)
  const tagged = !!cx.tagger

  const bySentence: Token[][] = ranges.map(() => [])
  tokens.forEach((t) => bySentence[t.sentence]!.push(t))
  const sylls = tokens.map((t) => syllables(t.norm, lang))
  const sentenceSylls = ranges.map(() => 0)
  tokens.forEach((t, i) => (sentenceSylls[t.sentence]! += sylls[i]!))

  // ---- sentences: length, grade, hard to read
  let firstAt = 0
  const sentences: SentenceRead[] = ranges.map((r, i) => {
    const ws = bySentence[i]!
    const n = ws.length
    const grade = n ? gradeOf(n, sentenceSylls[i]! / n, lang) : 0
    const level: ProseSentence['level'] =
      n < settings.minWords
        ? 'ok'
        : grade >= settings.veryHardGrade
          ? 'veryHard'
          : grade >= settings.hardGrade
            ? 'hard'
            : 'ok'
    const first = n ? firstAt : -1
    firstAt += n
    const inDialogue = ws.filter((t) => t.dialogue).length
    return {
      ...r,
      words: n,
      grade: round1(grade),
      level,
      dialogue: n > 0 && inDialogue * 2 > n,
      first,
    }
  })
  for (const s of sentences) if (s.words && s.level !== 'ok') add(s.level, s.from, s.to)

  // ---- word lists: clichés, plainer words, weakeners
  const covered = new Set<number>()
  for (const m of matchPhrases(tokens, cx.cliches))
    add('cliche', ...span(tokens[m.first]!, tokens[m.last]!))
  const before = (i: number) =>
    tokens[i - 1]?.sentence === tokens[i]!.sentence ? tokens[i - 1] : undefined
  const after = (i: number) =>
    tokens[i + 1]?.sentence === tokens[i]!.sentence ? tokens[i + 1] : undefined
  for (const m of matchPhrases(tokens, cx.simpler)) {
    // "a fishing permit", "his purchase": the noun, not the wordy verb.
    const t = tokens[m.first]!
    const noun = t.pos ? t.pos.pos === 'noun' : DETERMINERS_EN.has(before(m.first)?.norm ?? '')
    if (m.verb && noun) continue
    add('simpler', ...span(t, tokens[m.last]!), m.hint ? { hint: m.hint } : {})
  }
  for (const m of matchPhrases(tokens, cx.fillers)) {
    if (lang === 'en' && !weakens(tokens, m.first, m.last, before, after)) continue
    for (let k = m.first; k <= m.last; k++) covered.add(k)
    add('filler', ...span(tokens[m.first]!, tokens[m.last]!))
  }

  // ---- adverbs
  tokens.forEach((t, i) => {
    if (covered.has(i) || cx.ignore.has(t.norm)) return
    if (lang === 'en' && tagged) {
      // The tagger knows "lonely" and "friendly" are adjectives, and Kelly a name.
      const adverb = t.pos?.pos === 'adverb' && t.norm.endsWith('ly') && !t.pos.name
      if (adverb && t.norm !== 'only' && !LINKING_EN.has(t.norm)) add('adverb', ...span(t))
      return
    }
    const name = t.index > 0 && t.raw[0] !== t.raw[0]!.toLowerCase()
    if (name) return
    if (lang === 'en') {
      const adverb = t.norm.length >= 5 && t.norm.endsWith('ly')
      if (adverb && !NOT_ADVERBS_EN.has(t.norm) && !LINKING_EN.has(t.norm))
        add('adverb', ...span(t))
      return
    }
    const prev = tokens[i - 1]
    if (lang === 'es') {
      // "lentamente"; not "la mente" nor "aumente".
      if (
        t.norm.length >= 8 &&
        t.norm.endsWith('mente') &&
        !NOT_ADVERBS_ES.has(t.norm) &&
        !(prev && prev.sentence === t.sentence && DETERMINERS_ES.has(prev.norm))
      )
        add('adverb', ...span(t))
      return
    }
    // German adverbs have no ending of their own ("schnell" is also "quick"): none are flagged.
    if (lang !== 'fr') return
    if (
      t.norm.length >= 6 &&
      t.norm.endsWith('ment') &&
      !t.norm.endsWith('issement') &&
      !t.elided &&
      !NOT_ADVERBS_FR.has(t.norm) &&
      !(prev && prev.sentence === t.sentence && DETERMINERS_FR.has(prev.norm))
    )
      add('adverb', ...span(t))
  })

  // ---- passive voice: a form of "be" (être, ser), maybe an adverb, then a past participle;
  // in German, a form of "werden" and a participle at the end of its clause
  let passiveUntil = -1
  /** Whether a comma, a colon or a dash stands between two words: a new clause. */
  const broken = (a: Token, b: Token) =>
    a.sentence !== b.sentence || /[,;:()–—]/.test(p.slice(a.to, b.from))
  if (lang === 'de')
    tokens.forEach((t, i) => {
      if (i <= passiveUntil || !WERDEN_DE.has(t.norm)) return
      // "dass er gesehen wurde", "ist gebaut worden": the participle just before.
      const prev = tokens[i - 1]
      if (prev && !broken(prev, t) && participleDe(prev)) {
        add('passive', ...span(prev, t))
        passiveUntil = i
        return
      }
      // "Er wurde gestern von der Polizei gefunden": the participle closes the clause.
      for (let k = i + 1; k <= i + 12; k++) {
        const n = tokens[k]
        if (!n || broken(tokens[k - 1]!, n) || CLAUSE_END_DE.has(n.norm) || WERDEN_DE.has(n.norm))
          return
        if (!participleDe(n)) continue
        let end = k
        while (tokens[end + 1] && !broken(tokens[end]!, tokens[end + 1]!)) {
          const after = tokens[end + 1]!.norm
          if (!AFTER_PARTICIPLE_DE.has(after)) break
          // "wird gegangen sein", "wird es gemacht haben": a future perfect, not a passive.
          if (end === k && (after === 'sein' || after === 'haben')) return
          end++
        }
        const last = tokens[end + 1]
        if (last && !broken(tokens[end]!, last) && !CLAUSE_END_DE.has(last.norm)) continue
        add('passive', ...span(t, n))
        passiveUntil = end
        return
      }
    })
  else if (lang === 'es')
    tokens.forEach((t, i) => {
      if (i <= passiveUntil || !BE_ES.has(t.norm)) return
      let j = i + 1
      let degree = false
      // "ha sido construido", "está siendo vigilada": the participle follows "sido".
      if (/^(?:sido|siendo)$/.test(tokens[j]?.norm ?? '')) j++
      for (let skip = 0; skip < 2; skip++) {
        const n = tokens[j]
        if (!n || n.sentence !== t.sentence) return
        const soft = SOFT_ES.has(n.norm) || (n.norm.endsWith('mente') && n.norm.length >= 8)
        if (!soft) break
        degree ||= DEGREE_ES.has(n.norm)
        j++
      }
      const n = tokens[j]
      if (!n || n.sentence !== t.sentence) return
      const base = participleEs(n.norm)
      if (!base || base === 'sido') return
      // "fue querido por todos" is a passive; "era muy querido", "es aburrido" describe.
      let agent = false
      for (let k = j + 1; k <= j + 4 && tokens[k]?.sentence === t.sentence; k++)
        if (tokens[k]!.norm === 'por') {
          agent = true
          break
        }
      if (!agent && (degree || NOT_PASSIVE_ES.has(base))) return
      add('passive', ...span(t, n))
      passiveUntil = j
    })
  // Hindi's passive ("लिखा गया") reads like its compound verbs ("चला गया"), and Japanese has no
  // words to match: neither is looked for.
  if (lang === 'en' || lang === 'fr')
    tokens.forEach((t, i) => {
      if (i <= passiveUntil) return
      const be = lang === 'en' ? BE_EN.has(t.norm) : BE_FR.has(t.norm) && !/^[ld]$/.test(t.elided)
      if (!be) return
      if (lang === 'fr') {
        const p1 = tokens[i - 1]
        const p2 = tokens[i - 2]
        const reflexive =
          /^[smt]$/.test(t.elided) ||
          (p1?.sentence === t.sentence &&
            REFLEXIVE_FR.has(p1.norm) &&
            // "nous sommes vaincus" is a passive; "nous nous sommes levés" is not.
            (!/^(?:nous|vous)$/.test(p1.norm) || p2?.norm === p1.norm))
        if (reflexive) return
      }
      let j = i + 1
      let degree = false
      for (let skip = 0; skip < 2; skip++) {
        const n = tokens[j]
        if (!n || n.sentence !== t.sentence) return
        const soft =
          lang === 'en'
            ? SOFT_EN.has(n.norm) ||
              (tagged ? n.pos?.pos === 'adverb' : n.norm.endsWith('ly') && n.norm.length >= 5)
            : SOFT_FR.has(n.norm) || (n.norm.endsWith('ment') && n.norm.length >= 6)
        if (!soft || (lang === 'en' && (n.norm === 'being' || n.norm === 'been'))) break
        degree ||= DEGREE_EN.has(n.norm)
        j++
      }
      // "was being watched", "has been eaten": the participle follows the second "be".
      if (lang === 'en' && /^(?:being|been)$/.test(tokens[j]?.norm ?? '')) j++
      const p = tokens[j]
      if (!p || p.sentence !== t.sentence) return
      if (lang === 'en') {
        const w = p.norm
        // An agent ("by the gardener") makes it a passive whatever the participle looks like.
        let agent = false
        for (let k = j + 1; k <= j + 4 && tokens[k]?.sentence === t.sentence; k++) {
          if (tokens[k]!.norm !== 'by') continue
          // "by now", "by morning", "by the time" say when, not who.
          const next = tokens[k + 1]?.norm ?? ''
          agent = !BY_WHEN.has(next) && !(next === 'the' && tokens[k + 2]?.norm === 'time')
          break
        }
        const form = PARTICIPLES_EN.has(w) || (w.length >= 4 && w.endsWith('ed'))
        if (!form || INTRANSITIVE_EN.has(w)) return
        // A feeling ("was frustrated with it") or a degree ("slightly frayed") makes an adjective.
        if (!agent && (FEELINGS_EN.has(w) || NOT_PASSIVE_EN.has(w) || degree)) return
        // The tagger reads "was tired" as an adjective; it is wrong often enough on -ed words
        // ("was painted blue") that only an irregular participle it calls an adjective is left out.
        if (!agent && tagged && !p.pos?.participle && !w.endsWith('ed')) return
      } else {
        const w = p.norm
        const base = [w, w.replace(/s$/, ''), w.replace(/es$/, ''), w.replace(/e$/, '')]
        const participle = base.some(
          (b) => (b.length >= 3 && b.endsWith('é')) || PARTICIPLES_FR.has(b),
        )
        if (!participle || base.some((b) => NOT_PASSIVE_FR.has(b))) return
      }
      add('passive', ...span(t, p))
      passiveUntil = j
    })

  // ---- dialogue tags: a speech verb next to a quotation, or inverted ("dit-elle")
  const tags: [string, boolean][] = []
  const nearDialogue = (i: number) => {
    const t = tokens[i]!
    for (const dir of [-1, 1]) {
      let gap = 0
      for (let k = i + dir; ; k += dir) {
        const n = tokens[k]
        if (!n) break
        // Another sentence counts only where the quotation itself is: “Why?” Tom asked.
        if (n.sentence !== t.sentence && !n.dialogue) break
        if (n.dialogue) {
          // English: speech that ended with a full stop, or a new sentence opened by a pronoun,
          // is followed by an action, not a tag: “Fine.” He laughed.
          if (lang === 'en' && dir === -1 && n.sentence !== t.sentence) {
            const s = ranges[n.sentence]!
            const ended = /\.[”"’']*\s*$/.test(p.slice(s.from, s.to))
            const opener = tokens.find((k) => k.sentence === t.sentence)
            if (ended || (opener && PRONOUNS_EN.has(opener.lower))) break
          }
          if (gap <= 3) return true
          break
        }
        if (++gap > 3) break
      }
    }
    return false
  }
  tokens.forEach((t, i) => {
    const [verb, subject] = t.norm.split(/-(?:t-)?/)
    const inverted = !!subject && TAG_SUBJECTS.has(subject)
    const v = inverted ? verb! : t.norm
    const isPlain = cx.plainTags.has(v)
    if (!isPlain && !cx.otherTags.has(v)) return
    if (!inverted && (t.dialogue || !nearDialogue(i))) return
    tags.push([v, isPlain])
    if (!isPlain)
      add('tag', t.from, t.from + (inverted ? verb!.length : t.raw.length), {
        hint: TAGS[lang].plain[0]!,
      })
  })

  // ---- sticky sentences: mostly glue words
  if (hasWordChecks(lang))
    ranges.forEach((r, i) => {
      const ws = bySentence[i]!
      if (ws.length < 12) return
      const g = ws.filter(isGlue).length
      if ((g / ws.length) * 100 >= settings.sticky) add('sticky', r.from, r.to)
    })

  // ---- strong language, for young readers: whole words, not a name ("Dick")
  if (!cx.off.has('language'))
    for (const t of tokens) {
      // German writes every noun with a capital ("Scheiße"): a capital is no sign of a name.
      const capital = lang !== 'de' && t.index > 0 && t.raw[0] !== t.raw[0]!.toLowerCase()
      if (t.pos?.name || capital) continue
      if (t.norm.split('-').some((w) => isStrong(w, cx.strong))) add('language', ...span(t))
    }

  // ---- Easy Read: digits, short sentences, no semicolons, brackets, abbreviations or percentages
  if (!cx.off.has('easyread')) {
    // Japanese counts characters, not words: Easy Read's word limit does not apply.
    if (hasWordChecks(lang))
      for (const s of sentences)
        if (s.words > EASY_READ_WORDS) add('easyread', s.from, s.to, { hint: 'long' })
    tokens.forEach((t, i) => {
      // "pour cent" is a percentage, found below.
      if (t.norm === 'cent' && tokens[i - 1]?.norm === 'pour') return
      if (t.norm === 'ciento' && tokens[i - 1]?.norm === 'por') return
      if (numberInWords(t.norm, lang)) add('easyread', ...span(t), { hint: 'number' })
    })
    const marks: [RegExp, string][] = [
      [/;/g, 'semicolon'],
      [/\([^()]*\)|\[[^[\]]*\]|（[^（）]*）/g, 'brackets'],
      [EASY_READ_ABBREVIATIONS[lang], 'abbreviation'],
      [PERCENTAGES[lang], 'percent'],
    ]
    for (const [re, hint] of marks)
      for (const m of p.matchAll(re)) add('easyread', m.index, m.index + m[0].length, { hint })
  }

  // ---- word groups, for repeated phrases: at least one word that carries meaning (not a name)
  const carries = tokens.map(
    (t) =>
      !isGlue(t) &&
      !cx.plainTags.has(t.norm) &&
      (t.pos ? !t.pos.name : lang === 'de' || t.raw[0] === t.raw[0]!.toLowerCase()),
  )
  const grams = new Map<string, number[]>()
  // Japanese "words" are characters: groups of them are not phrases.
  if (hasWordChecks(lang))
    for (let n = 2; n <= 4; n++)
      for (let i = 0; i + n <= tokens.length; i++) {
        if (tokens[i + n - 1]!.sentence !== tokens[i]!.sentence) continue
        let key = tokens[i]!.lower
        let carried = carries[i]
        for (let k = i + 1; k < i + n; k++) {
          key += ` ${tokens[k]!.lower}`
          carried ||= carries[k]
        }
        if (!carried) continue
        const at = grams.get(key)
        if (at) at.push(i)
        else grams.set(key, [i])
      }

  return { tokens, syllables: sylls, sentences, dialogue, findings, tags, grams }
}

// ---------------------------------------------------------------- the report

/**
 * Reads texts again and again as they change. Paragraphs are read once and kept while their text
 * stays the same, so after an edit only the paragraph typed in is read again; what looks across
 * paragraphs (echoes, repeated phrases, starters, frequencies) is then counted from the words
 * already read.
 */
export class ProseAnalyzer {
  private cache = new Map<string, ParagraphRead>()
  private context: Context | null = null
  private contextKey = ''
  /** Ranks looked up, kept while the list is the same. */
  private ranks: ProseWordRanks | null = null
  private rankMemo = new Map<string, number>()
  private known: readonly string[] | undefined
  private knownSet = new Set<string>()
  private knownPartSet: Set<string> | null = null

  private rankOf(ranks: ProseWordRanks, word: string): number {
    if (ranks !== this.ranks) {
      this.ranks = ranks
      this.rankMemo.clear()
    }
    let r = this.rankMemo.get(word)
    if (r === undefined) this.rankMemo.set(word, (r = ranks.rank(word)))
    return r
  }

  private knownWords(known: readonly string[] | undefined): Set<string> {
    if (known !== this.known) {
      this.known = known
      this.knownSet = new Set((known ?? []).map(foldProse))
      this.knownPartSet = null
    }
    return this.knownSet
  }

  /** Each word of the words the book knows: "राम प्रसाद" is "राम" and "प्रसाद". */
  private knownParts(known: readonly string[] | undefined): Set<string> {
    const whole = this.knownWords(known)
    if (!this.knownPartSet) {
      this.knownPartSet = new Set<string>()
      for (const k of whole) for (const m of k.matchAll(WORD)) this.knownPartSet.add(m[0])
    }
    return this.knownPartSet
  }

  private contextFor(opts: ProseOptions): Context {
    const lang = opts.lang
    const settings = opts.settings ?? PROSE_DEFAULTS
    const tagger = opts.tagger?.lang === lang ? opts.tagger : null
    const key = JSON.stringify([lang, settings, tagger?.id ?? null])
    if (this.context && key === this.contextKey) return this.context
    this.cache.clear()
    this.contextKey = key
    this.context = {
      lang,
      settings,
      off: new Set(settings.off),
      ignore: new Set(settings.ignore.map(foldProse)),
      glue: new Set(GLUE[lang]),
      plainTags: new Set(TAGS[lang].plain),
      otherTags: new Set([...TAGS[lang].other, ...(settings.extra.tag ?? []).map(foldProse)]),
      cliches: phraseIndex([...CLICHES[lang], ...(settings.extra.cliche ?? [])], false, lang),
      simpler: phraseIndex([...SIMPLER[lang], ...(settings.extra.simpler ?? [])], true, lang),
      fillers: phraseIndex([...FILLERS[lang], ...(settings.extra.filler ?? [])], false, lang),
      strong: {
        words: new Set(STRONG_LANGUAGE[lang].filter((w) => !w.endsWith('*'))),
        stems: STRONG_LANGUAGE[lang].filter((w) => w.endsWith('*')).map((w) => w.slice(0, -1)),
      },
      tagger,
    }
    return this.context
  }

  /** The prose report for a text: plain text, one paragraph per line. */
  analyze(text: string, opts: ProseOptions): ProseReport {
    const cx = this.contextFor(opts)
    const { lang, settings, ignore } = cx
    const plainTags = cx.plainTags

    // ---- paragraphs, each read once while its text is unchanged
    const tokens: Token[] = []
    const sylls: number[] = []
    const ranges: SentenceRead[] = []
    const dialogue: ProseRange[] = []
    const findings: ProseFinding[] = []
    const tagCounts = new Map<string, number>()
    let plain = 0
    let other = 0
    let paragraphs = 0
    const read: { read: ParagraphRead; tokenBase: number }[] = []
    const next = new Map<string, ParagraphRead>()
    let start = 0
    for (let i = 0; i <= text.length; i++) {
      if (i < text.length && text[i] !== '\n') continue
      let a = start
      let b = i
      start = i + 1
      while (a < b && /\s/.test(text[a]!)) a++
      while (b > a && /\s/.test(text[b - 1]!)) b--
      const p = text.slice(a, b)
      if (!/[\p{L}\p{N}]/u.test(p)) continue
      const one = next.get(p) ?? this.cache.get(p) ?? readParagraph(p, cx)
      next.set(p, one)
      read.push({ read: one, tokenBase: tokens.length })
      const sentenceBase = ranges.length
      const tokenBase = tokens.length
      for (const t of one.tokens)
        tokens.push({
          ...t,
          from: t.from + a,
          to: t.to + a,
          sentence: t.sentence + sentenceBase,
          paragraph: paragraphs,
        })
      sylls.push(...one.syllables)
      for (const s of one.sentences)
        ranges.push({
          ...s,
          from: s.from + a,
          to: s.to + a,
          first: s.first < 0 ? -1 : s.first + tokenBase,
        })
      for (const d of one.dialogue) dialogue.push({ from: d.from + a, to: d.to + a })
      for (const f of one.findings) findings.push({ ...f, from: f.from + a, to: f.to + a })
      for (const [v, isPlain] of one.tags) {
        tagCounts.set(v, (tagCounts.get(v) ?? 0) + 1)
        if (isPlain) plain++
        else other++
      }
      paragraphs++
    }
    this.cache = next

    const folded = new Map<number, string>()
    /** A finding on words from `a` to `b`, which belong to one sentence. */
    const add = (rule: ProseRule, a: Token, b: Token, extra: Partial<ProseFinding> = {}) => {
      const t = text.slice(a.from, b.to)
      if (cx.off.has(rule) || (ignore.size && ignore.has(foldProse(t)))) return
      let sentence = folded.get(a.sentence)
      if (sentence === undefined) {
        const s = ranges[a.sentence]!
        folded.set(a.sentence, (sentence = foldProse(text.slice(s.from, s.to))))
      }
      findings.push({
        rule,
        from: a.from,
        to: b.to,
        text: t,
        id: findingId(rule, t, sentence),
        ...extra,
      })
    }
    const isGlue = (t: Token) => cx.glue.has(t.norm) || cx.glue.has(t.lower)
    const sentences: ProseSentence[] = ranges
      .filter((s) => s.words > 0)
      .map(({ first: _first, ...s }) => s)

    // ---- names: words never written in lower case, or that the tagger knows as names; in a
    // script without capitals, the words of the names the book knows (its Notebook)
    const lowered = new Set<string>()
    if (CASELESS.has(lang)) {
      const names = this.knownParts(opts.known)
      for (const t of tokens) if (!names.has(t.norm)) lowered.add(t.stem)
    } else for (const t of tokens) if (t.raw[0] === t.raw[0]!.toLowerCase()) lowered.add(t.stem)
    // German nouns all take a capital: one after an article ("der alte Hund") is no name.
    if (lang === 'de')
      tokens.forEach((t, i) => {
        for (let k = i - 1; k >= Math.max(0, i - 3) && tokens[k]!.sentence === t.sentence; k--) {
          const b = tokens[k]!
          if (DETERMINERS_DE.has(b.norm)) {
            lowered.add(t.stem)
            break
          }
          if (b.raw[0] !== b.raw[0]!.toLowerCase()) break
        }
      })
    const isName = (t: Token) => !!t.pos?.name || !lowered.has(t.stem)
    const content = (t: Token) =>
      !isGlue(t) &&
      !plainTags.has(t.norm) &&
      t.norm.length >= settings.minLength &&
      !/^\p{N}+$/u.test(t.norm) &&
      !ignore.has(t.norm)

    // ---- rare words: past the readers' share of the language's most common words
    const ranks = opts.ranks?.lang === lang ? opts.ranks : null
    // A language without a list (size 0) has no rare word check.
    if (ranks && ranks.size > 0 && settings.rareRank > 0 && !cx.off.has('rare')) {
      const known = this.knownWords(opts.known)
      const cutoff = Math.min(settings.rareRank, ranks.size)
      for (const t of tokens) {
        const w = t.norm
        if (w.length < 3 || /\p{N}/u.test(w) || ignore.has(w) || t.pos?.name) continue
        if (known.has(w) || known.has(w.replace(/[sx]$/, ''))) continue
        const raw = t.elided ? t.raw.slice(t.elided.length + 1) : t.raw
        const capital = raw[0] !== raw[0]!.toLowerCase()
        // A capital inside a sentence is a name ("Mira", "l'Europe").
        if (capital && (t.index > 0 || t.elided)) continue
        // The tagger knows "sang" is "sing".
        const root = t.pos?.root ? foldProse(t.pos.root) : ''
        const r = Math.min(this.rankOf(ranks, w), root ? this.rankOf(ranks, root) : Infinity)
        // At the start of a sentence, a capitalised word the list does not know and the text
        // never writes in lower case is a name too.
        if (r > cutoff && !(capital && r === Infinity && !lowered.has(t.stem))) add('rare', t, t)
      }
    }

    // ---- acronyms: the first use of each, unless spelled out there (non-fiction)
    if (!cx.off.has('acronym')) {
      // Spelled out in an earlier scene: the reader met it there.
      const seen = new Set<string>(opts.explained ?? [])
      const shouted = new Map<number, boolean>()
      /** A sentence mostly in capitals is a heading or a shout, not acronyms. */
      const shouting = (s: number) => {
        let v = shouted.get(s)
        if (v === undefined) {
          const ws = tokens.filter((t) => t.sentence === s)
          const caps = ws.filter(
            (t) => /\p{Lu}/u.test(t.raw) && t.raw === t.raw.toUpperCase(),
          ).length
          shouted.set(s, (v = caps >= 3 && caps * 2 >= ws.length))
        }
        return v
      }
      for (const t of tokens) {
        const raw = t.elided ? t.raw.slice(t.elided.length + 1) : t.raw
        const key = ACRONYM.exec(raw)?.[1]
        if (!key || seen.has(key) || shouting(t.sentence)) continue
        seen.add(key)
        if (KNOWN_ACRONYMS[lang].has(key) || ROMAN.test(key)) continue
        if (!spelledOut(text, t.from, t.to)) add('acronym', t, t)
      }
    }

    // ---- echoes: the same word again within a few words
    const lastSeen = new Map<string, number>()
    const echoed = new Set<number>()
    const wordChecks = hasWordChecks(lang)
    tokens.forEach((t, i) => {
      if (!wordChecks || !content(t) || isName(t)) return
      const prev = lastSeen.get(t.stem)
      if (prev !== undefined && i - prev <= settings.echoWindow) {
        echoed.add(prev)
        echoed.add(i)
      }
      lastSeen.set(t.stem, i)
    })
    const echoCounts = new Map<string, number>()
    const shown = new Map<string, string>()
    for (const i of [...echoed].sort((a, b) => a - b)) {
      const t = tokens[i]!
      echoCounts.set(t.stem, (echoCounts.get(t.stem) ?? 0) + 1)
      if (!shown.has(t.stem)) shown.set(t.stem, t.norm)
      add('echo', t, t, { key: t.stem })
    }

    // ---- word frequency, and words overused against the book
    const freq = new Map<string, number>()
    const forms = new Map<string, Map<string, number>>()
    for (const t of tokens) {
      if (!wordChecks || !content(t)) continue
      freq.set(t.stem, (freq.get(t.stem) ?? 0) + 1)
      const f = forms.get(t.stem) ?? new Map<string, number>()
      const form = isName(t) ? t.raw.replace(/['’]s$/, '') : t.norm
      f.set(form, (f.get(form) ?? 0) + 1)
      forms.set(t.stem, f)
    }
    const formOf = (stem: string) =>
      [...(forms.get(stem) ?? new Map<string, number>())].sort((a, b) => b[1] - a[1])[0]?.[0] ??
      stem
    const words = tokens.length
    const overused: ProseReport['overused'] = []
    const base = opts.baseline
    if (base && base.words >= words * 2 && words > 0) {
      for (const [stem, count] of freq) {
        if (count < 3 || !lowered.has(stem)) continue
        const inBook = base.counts.get(stem) ?? 0
        const ratio = inBook ? count / words / (inBook / base.words) : Infinity
        if (ratio >= settings.overuse)
          overused.push({
            word: formOf(stem),
            count,
            ratio: Number.isFinite(ratio) ? round1(ratio) : 0,
          })
      }
      overused.sort((a, b) => (b.ratio || 1e9) - (a.ratio || 1e9) || b.count - a.count)
      overused.splice(12)
      const keep = new Set(overused.map((o) => o.word))
      for (const t of tokens)
        if (content(t) && keep.has(formOf(t.stem))) add('overused', t, t, { key: t.stem })
    }

    // ---- repeated phrases: two to four words, at least one of them carrying meaning
    const threshold = Math.max(3, Math.round(words / 2000))
    // Counted from each paragraph's own groups, then placed for the few repeated enough.
    const gramCounts = new Map<string, number>()
    for (const r of read)
      for (const [key, at] of r.read.grams)
        gramCounts.set(key, (gramCounts.get(key) ?? 0) + at.length)
    // Only the most repeated groups are placed: the report shows ten.
    const candidates = new Set(
      [...gramCounts]
        .filter(([key, n]) => n >= threshold && !ignore.has(key))
        .sort((a, b) => b[1] - a[1])
        .slice(0, 200)
        .map(([key]) => key),
    )
    const grams = new Map<string, number[]>()
    for (const r of read)
      for (const [key, at] of r.read.grams) {
        if (!candidates.has(key)) continue
        const all = grams.get(key) ?? []
        for (const i of at) all.push(i + r.tokenBase)
        grams.set(key, all)
      }
    // The longest groups first; a shorter one inside a kept group, as often, adds nothing.
    const repeated = [...grams].sort(
      (a, b) => b[0].split(' ').length - a[0].split(' ').length || b[1].length - a[1].length,
    )
    const kept: [string, number[]][] = []
    for (const [key, at] of repeated) {
      if (kept.some(([k, a]) => ` ${k} `.includes(` ${key} `) && a.length >= at.length)) continue
      kept.push([key, at])
    }
    kept.sort((a, b) => b[1].length - a[1].length)
    const phrases: ProseCount[] = kept
      .slice(0, 10)
      .map(([word, at]) => ({ word, count: at.length }))
    for (const [key, at] of kept.slice(0, 10)) {
      const n = key.split(' ').length
      for (const i of at) add('phrase', tokens[i]!, tokens[i + n - 1]!, { key })
    }

    // ---- sentence starters: the same first word for three sentences or more in a row
    const starterCounts = new Map<string, number>()
    let run: Token[] = []
    const flush = () => {
      if (run.length >= 3) for (const t of run) add('starter', t, t, { key: t.lower })
      run = []
    }
    for (const s of ranges) {
      if (!wordChecks || s.first < 0 || s.dialogue) continue
      const t = tokens[s.first]!
      starterCounts.set(t.lower, (starterCounts.get(t.lower) ?? 0) + 1)
      if (run.length && run[0]!.lower !== t.lower) flush()
      run.push(t)
    }
    flush()

    // ---- Japanese and Hindi: the signs of a manuscript, and words written two ways
    if (proofed(lang) && !(cx.off.has('notation') && cx.off.has('variant'))) {
      let at = 0
      const proof = lang === 'ja' ? proofJapanese : proofHindi
      for (const h of proof(text, opts.baseline?.variants)) {
        const t = text.slice(h.from, h.to)
        if (cx.off.has(h.rule) || (ignore.size && ignore.has(foldProse(t)))) continue
        // The sentence it is in, or the line for a sign outside every sentence.
        while (at < ranges.length && ranges[at]!.to <= h.from) at++
        const s = ranges[at] && ranges[at]!.from <= h.from ? ranges[at]! : null
        const line = s ?? {
          from: text.lastIndexOf('\n', h.from) + 1,
          to: (text.indexOf('\n', h.to) + 1 || text.length + 1) - 1,
        }
        findings.push({
          rule: h.rule,
          from: h.from,
          to: h.to,
          text: t,
          id: findingId(h.rule, t, foldProse(text.slice(line.from, line.to))),
          ...(h.fix === undefined ? {} : { hint: h.fix }),
          ...(h.kind ? { key: h.kind } : {}),
        })
      }
    }

    // ---- totals
    const totalSylls = sylls.reduce((a, b) => a + b, 0)
    const n = sentences.length
    const wps = n ? words / n : 0
    const spw = words ? totalSylls / words : 0
    const grade = words ? Math.max(0, gradeOf(wps, spw, lang)) : 0
    const long = tokens.filter((t) => t.norm.replace(/['-]/g, '').length > 6).length
    const mean = n ? words / n : 0
    const spread = n ? Math.sqrt(sentences.reduce((a, s) => a + (s.words - mean) ** 2, 0) / n) : 0
    const top = (m: Map<string, number>, k: number, label = (w: string) => w) =>
      [...m]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, k)
        .map(([w, count]) => ({ word: label(w), count }))

    const dismissed = opts.dismissed
    const shownFindings = dismissed?.size ? findings.filter((f) => !dismissed.has(f.id)) : findings
    shownFindings.sort((a, b) => a.from - b.from || b.to - a.to)
    const parts: ProseReport['parts'] = cx.tagger ? { noun: [], verb: [], adjective: [] } : null
    if (parts)
      for (const t of tokens) {
        const pos = t.pos?.pos
        if (pos === 'noun' || pos === 'verb' || pos === 'adjective')
          parts[pos].push({ from: t.from, to: t.to })
      }
    return {
      lang,
      stats: {
        letters: text.match(/\p{L}/gu)?.length ?? 0,
        characters: text.replace(/\n/g, '').length,
        words,
        sentences: n,
        paragraphs,
        syllables: totalSylls,
        readingSeconds: Math.round((words / READING_WPM[lang]) * 60),
        dialogueWords: tokens.filter((t) => t.dialogue).length,
      },
      readability: {
        grade: round1(grade),
        ease: round1(words ? easeOf(wps, spw, lang) : 0),
        lix: round1(words && n && GRADED.has(lang) ? wps + (long * 100) / words : 0),
        // Without a grade there is nothing to hold against the readers' band: never "young".
        level: GRADED.has(lang) ? gradeLevel(grade, words, settings) : 'good',
      },
      sentences,
      lengths: { mean: round1(mean), spread: round1(spread) },
      findings: shownFindings,
      dismissed: findings.length - shownFindings.length,
      dialogue,
      tags: { plain, other, verbs: top(tagCounts, 12) },
      starters: top(starterCounts, 6),
      frequent: top(freq, 15, formOf),
      echoes: top(echoCounts, 12, (s) => shown.get(s) ?? s),
      overused,
      phrases,
      parts,
    }
  }
}

/** The prose report for a text: plain text, one paragraph per line. */
export function analyzeProse(text: string, opts: ProseOptions): ProseReport {
  return new ProseAnalyzer().analyze(text, opts)
}

/** Word counts for a whole book, to compare a scene against. */
export function proseBaseline(texts: Iterable<string>, lang: ProseLang): ProseBaseline {
  const counts = new Map<string, number>()
  let words = 0
  for (const text of texts)
    for (const m of text.matchAll(WORD)) {
      words++
      const stem = stemProse(normalize(foldProse(m[0]), lang).norm, lang)
      counts.set(stem, (counts.get(stem) ?? 0) + 1)
    }
  return { words, counts }
}

/**
 * The whole book's word counts, kept per scene: a scene saved again replaces only its own
 * counts, so the book never needs reading again from the start.
 */
export class ProseBook {
  private scenes = new Map<string, ProseBaseline>()
  /** The acronyms each scene spells out. */
  private explained = new Map<string, string[]>()
  private total: ProseBaseline = { words: 0, counts: new Map() }
  /** Japanese and Hindi: the ways each scene writes the words that have several. */
  private forms = new Map<string, VariantCounts>()

  constructor(readonly lang: ProseLang) {}

  /** A scene's text as the report reads it (see plainProse), or null once it is gone. */
  set(id: string, text: string | null) {
    const old = this.scenes.get(id)
    if (old) this.apply(old, -1)
    if (proofed(this.lang)) this.vary(id, text)
    if (text === null) {
      this.scenes.delete(id)
      this.explained.delete(id)
      return
    }
    const spelled = acronymsSpelledOut(text)
    if (spelled.length) this.explained.set(id, spelled)
    else this.explained.delete(id)
    const now = proseBaseline([text], this.lang)
    this.scenes.set(id, now)
    this.apply(now, 1)
  }

  private vary(id: string, text: string | null) {
    const all = { ...this.total.variants }
    for (const [k, n] of Object.entries(this.forms.get(id) ?? {})) {
      all[k] = (all[k] ?? 0) - n
      if (all[k]! <= 0) delete all[k]
    }
    this.forms.delete(id)
    if (text !== null) {
      const now =
        this.lang === 'ja' ? variantCounts(text, speechIn(text)) : hindiVariantCounts(text)
      this.forms.set(id, now)
      for (const [k, n] of Object.entries(now)) all[k] = (all[k] ?? 0) + n
    }
    this.total.variants = all
  }

  private apply(b: ProseBaseline, sign: 1 | -1) {
    this.total.words += sign * b.words
    for (const [stem, n] of b.counts) {
      const next = (this.total.counts.get(stem) ?? 0) + sign * n
      if (next > 0) this.total.counts.set(stem, next)
      else this.total.counts.delete(stem)
    }
  }

  get baseline(): ProseBaseline {
    return this.total
  }

  /** The acronyms these scenes spell out: those before a text, the reader already met. */
  explainedIn(ids: readonly string[]): string[] {
    const out = new Set<string>()
    for (const id of ids) for (const a of this.explained.get(id) ?? []) out.add(a)
    return [...out]
  }
}

/**
 * A scene's Markdown as the plain text the report reads, one paragraph per line: no private
 * notes, deletions, comments, footnotes or citations; links, wikilinks and changes as they read.
 */
export function plainProse(markdown: string): string {
  return stripRuby(markdown)
    .replace(/%%[\s\S]*?%%/g, '')
    .replace(/\{--[\s\S]*?--\}|\{>>[\s\S]*?<<\}/g, '')
    .replace(/\{\+\+([\s\S]*?)\+\+\}|\{==([\s\S]*?)==\}/g, '$1$2')
    .replace(/\{~~[\s\S]*?~>([\s\S]*?)~~\}/g, '$1')
    .replace(/^\[\^[^\]]+\]:.*$/gm, '')
    .replace(/\[\^[^\]\s]+\]|\[[^[\]]*-?@[^[\]]*\]/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .split(/\n[ \t]*\n/)
    .map((p) =>
      p
        .replace(/^\s*(?:\*\s*){3,}$|^\s*(?:-\s*){3,}$|^\s*(?:_\s*){3,}$/gm, '')
        .replace(/^\s{0,3}(?:#{1,6}\s+|>\s?|[-+*]\s+|\d+[.)]\s+)/gm, '')
        .replace(/(\*\*|__|\*|_|~~)(?=\S)([\s\S]*?\S)\1/g, '$2')
        // Japanese takes no space where a line of it is broken.
        .replace(CJK_BREAK, '')
        .replace(/\s*\n\s*/g, ' ')
        .trim(),
    )
    .filter(Boolean)
    .join('\n')
}

/**
 * Markdown a writer typed in a RichField (a comment, a thought in the Inbox) as plain text, for a
 * row that shows a line or two of it (plainLines, in signals, joins it into one line for a label): no marks, list signs, quote bars or escapes, a link as its
 * words, one paragraph a line. Where the whole text shows, MarkdownText draws it formatted.
 */
export function plainMarkdown(markdown: string): string {
  return plainProse(
    markdown
      // A line break inside a paragraph, and an address in angle brackets, which plainProse would
      // take for a tag.
      .replace(/\\\n/g, '\n')
      .replace(/<(https?:\/\/[^\s>]+)>/g, '$1'),
  )
    .replace(/(==|`)(?=\S)(.*?\S)\1/g, '$2')
    .replace(/\\([\\`*_{}[\]()#+\-.!|~<>])/g, '$1')
}
