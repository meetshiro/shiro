import { createI18n } from 'vue-i18n'
import en from './en'
import fr from './fr'
import de from './de'
import es from './es'
import hi from './hi'
import ja from './ja'
import { detectLocale, i18nOptions, type Locale } from './locale'
import { addMessages } from './messages'
import sectionsEn from './sections/en'
import sectionsFr from './sections/fr'
import sectionsDe from './sections/de'
import sectionsEs from './sections/es'
import sectionsHi from './sections/hi'
import sectionsJa from './sections/ja'

// Every language at once, for the tests and tools that read the strings. The app itself starts
// from `messages.ts`, which loads one language at a time: nothing under `src` imports this file
// (test/i18n-loading.test.ts holds that).

export { detectLocale, LOCALES, type Locale } from './locale'
export const messages: Record<Locale, typeof en> = { en, fr, de, es, hi, ja }
export const sections = {
  en: sectionsEn,
  fr: sectionsFr,
  de: sectionsDe,
  es: sectionsEs,
  hi: sectionsHi,
  ja: sectionsJa,
}
addMessages('en', en, sectionsEn)
addMessages('fr', fr, sectionsFr)
addMessages('de', de, sectionsDe)
addMessages('es', es, sectionsEs)
addMessages('hi', hi, sectionsHi)
addMessages('ja', ja, sectionsJa)

export function createShiroI18n(locale: Locale = detectLocale()) {
  return createI18n({ ...i18nOptions(), locale, messages })
}
