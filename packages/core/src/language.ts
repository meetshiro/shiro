// The languages Shiro speaks: its interface, and the books it sets up (templates, chapter names,
// book pages, AI instructions). A book in any other language is worded in English.

export type Language = 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
export const LANGUAGES: readonly Language[] = ['en', 'fr', 'de', 'es', 'hi', 'ja']

export const isLanguage = (l: unknown): l is Language =>
  typeof l === 'string' && (LANGUAGES as readonly string[]).includes(l)

/** The Shiro language for a book or interface language tag ("fr", "de-AT", "es-419"), else English. */
export function langOf(tag: string | null | undefined): Language {
  const base = (tag ?? '').toLowerCase().split(/[-_]/)[0]
  return isLanguage(base) ? base : 'en'
}

/** The full tag a language formats numbers and dates with: `fr-FR`, `de-DE`. */
export const LOCALE_TAGS: Record<Language, string> = {
  en: 'en-US',
  fr: 'fr-FR',
  de: 'de-DE',
  es: 'es-ES',
  hi: 'hi-IN',
  ja: 'ja-JP',
}
export const localeTag = (tag: string | null | undefined) => LOCALE_TAGS[langOf(tag)]
