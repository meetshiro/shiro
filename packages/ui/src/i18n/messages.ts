import { createI18n } from 'vue-i18n'
import { countCharacters } from './characters'
import type en from './en'
import { detectLocale, i18nOptions, LOCALES, type Locale } from './locale'
import { TOUCH, touchWords } from './touch'

// The interface's strings, one file per language, each loaded when it is first needed: the app
// starts with the language it shows, and fetches a book's language when it writes names into that
// book. A new language is a file here, a line in `LOADERS` and one in `LOCALES`. Code that runs in
// the app imports from here and from `locale.ts`, never from `index.ts`, which holds every
// language at once.

export type Messages = typeof en

/** The languages loaded so far. */
export const messages: Partial<Record<Locale, Messages>> = {}

const LOADERS: Record<Locale, () => Promise<{ default: Messages }>> = {
  en: () => import('./en'),
  fr: () => import('./fr'),
  de: () => import('./de'),
  es: () => import('./es'),
  hi: () => import('./hi'),
  ja: () => import('./ja'),
}
/** A language's strings for a book whose scenes are sections, by key (`sections/<locale>.ts`). */
export type SectionStrings = Record<string, string>
const sectionStrings: Partial<Record<Locale, SectionStrings>> = {}
const SECTION_LOADERS: Record<Locale, () => Promise<{ default: SectionStrings }>> = {
  en: () => import('./sections/en'),
  fr: () => import('./sections/fr'),
  de: () => import('./sections/de'),
  es: () => import('./sections/es'),
  hi: () => import('./sections/hi'),
  ja: () => import('./sections/ja'),
}
const pending = new Map<Locale, Promise<Messages>>()
const listeners = new Set<(locale: Locale, m: Messages) => void>()

/**
 * What the open book calls its scenes (Settings › Book › Names): a book that calls them sections
 * hears "section" everywhere the interface would say "scene", in every language.
 */
let sceneWord: 'scene' | 'section' = 'scene'
/** What the open book's length is counted in: a Japanese one's is its characters. */
let countUnit: 'words' | 'characters' = 'words'
/** On a touch screen the strings say tap and device (touch.ts). Read once: a device keeps its kind. */
const touch = typeof matchMedia === 'function' && matchMedia(TOUCH).matches
/** The strings made for a book, by language and by what it asks for. */
const made = new Map<string, Messages>()

/**
 * A language's strings as the interface shows them now: with sections when the book says so, and
 * in Japanese with counts in characters while the book is Japanese (`characters.ts`).
 */
function shown(locale: Locale): Messages | undefined {
  const m = messages[locale]
  const sections = sceneWord === 'section' ? sectionStrings[locale] : undefined
  const characters = locale === 'ja' && countUnit === 'characters'
  if (!m || (!sections && !characters && !touch)) return m
  const id = `${locale} ${sections ? 'section' : 'scene'} ${characters ? 'characters' : 'words'}`
  let merged = made.get(id)
  if (!merged) {
    merged = structuredClone(m)
    for (const [key, text] of Object.entries(sections ?? {})) {
      const path = key.split('.')
      let at = merged as unknown as Record<string, unknown>
      for (const step of path.slice(0, -1)) {
        const next = at[step]
        if (!next || typeof next !== 'object') break
        at = next as Record<string, unknown>
      }
      const last = path[path.length - 1]!
      if (typeof at[last] === 'string') at[last] = text
    }
    if (characters) merged = countCharacters(merged)
    if (touch) merged = touchWords(locale, merged)
    made.set(id, merged)
  }
  return merged
}

/** Takes a language's strings as loaded, and hands them to every i18n instance made here. */
export function addMessages(locale: Locale, m: Messages, sections?: SectionStrings) {
  messages[locale] = m
  if (sections) sectionStrings[locale] = sections
  for (const id of [...made.keys()]) if (id.startsWith(`${locale} `)) made.delete(id)
  for (const tell of listeners) tell(locale, shown(locale)!)
}

/** Says what the open book calls its scenes; every loaded language follows at once. */
export function setSceneWord(word: 'scene' | 'section') {
  if (word === sceneWord) return
  sceneWord = word
  for (const l of LOCALES) {
    const m = shown(l)
    if (m) for (const tell of listeners) tell(l, m)
  }
}

/** Says what the open book's length is counted in; only the Japanese strings tell them apart. */
export function setCountUnit(unit: 'words' | 'characters') {
  if (unit === countUnit) return
  countUnit = unit
  const m = shown('ja')
  if (m) for (const tell of listeners) tell('ja', m)
}

/** What the interface calls scenes right now. */
export const currentSceneWord = () => sceneWord

/** A language's strings, fetched the first time they are asked for. */
export function loadMessages(locale: Locale): Promise<Messages> {
  const have = messages[locale]
  if (have) return Promise.resolve(have)
  let p = pending.get(locale)
  if (!p) {
    p = Promise.all([LOADERS[locale](), SECTION_LOADERS[locale]()]).then(([m, sections]) => {
      pending.delete(locale)
      addMessages(locale, m.default, sections.default)
      return m.default
    })
    pending.set(locale, p)
  }
  return p
}

/** Said once for each language asked for before its strings were here. */
const early = new Set<string>()

/**
 * The app's i18n: it holds the languages loaded so far and receives the others as they arrive.
 * Load a language (`loadMessages`) before switching to it, and word anything in a book's language
 * through `wordsIn`, which loads it first.
 */
export function createAppI18n(locale: Locale = detectLocale()) {
  const i18n = createI18n({
    ...i18nOptions(),
    locale,
    messages: Object.fromEntries(
      LOCALES.flatMap((l) => {
        const m = shown(l)
        return m ? [[l, m] as const] : []
      }),
    ),
    // A language asked for before its strings loaded would silently answer in English. That is a
    // mistake in the code (it should have gone through `wordsIn`): say so, and fetch the language
    // so the next ask is right.
    missing: (asked, key) => {
      const l = asked as Locale
      if (!LOCALES.includes(l) || messages[l] || early.has(l)) return
      early.add(l)
      console.error(`Shiro: "${key}" was asked for in "${l}" before that language had loaded`)
      void loadMessages(l).catch(() => {})
    },
  })
  listeners.add((l, m) => i18n.global.setLocaleMessage(l, m as never))
  return i18n
}

/** The interface language a book's language is worded in: its own when Shiro has it, else English. */
export const bookLocale = (language: string | null | undefined): Locale =>
  LOCALES.find((l) => l === language) ?? 'en'

/** `t` as components have it: a key, its parameters, and the language to answer in. */
type Translate = (
  key: string,
  params: Record<string, unknown>,
  options: { locale: string },
) => string
/** The app's words in one language. */
export type Say = (key: string, params?: Record<string, unknown>) => string

/**
 * The app's words in a book's language, not the interface's: what Shiro writes into a book (the
 * first chapter's name, a copy's name, a split scene's title). The language's strings are fetched
 * first, so the words never come out in English because they had not loaded yet.
 */
export async function wordsIn(t: Translate, language: string | null | undefined): Promise<Say> {
  const locale = bookLocale(language)
  await loadMessages(locale)
  return (key, params = {}) => t(key, params, { locale })
}

/** The same in whichever language is asked each time, for names made in several at once. */
export async function wordsInEvery(
  t: Translate,
): Promise<
  (language: string | null | undefined, key: string, params?: Record<string, unknown>) => string
> {
  await Promise.all(LOCALES.map((l) => loadMessages(l)))
  return (language, key, params = {}) => t(key, params, { locale: bookLocale(language) })
}
