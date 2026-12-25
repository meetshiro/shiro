// The interface's languages and their formats, without the strings themselves: those are heavy
// (about 420 KB each) and load with `messages.ts`, the active language first.

export type Locale = 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
export const LOCALES: readonly Locale[] = ['en', 'fr', 'de', 'es', 'hi', 'ja']

/** Picks the interface language from the system, falling back to English. */
export function detectLocale(
  languages: readonly string[] = globalThis.navigator?.languages ?? [],
): Locale {
  for (const l of languages) {
    const base = l.toLowerCase().split('-')[0] ?? ''
    if ((LOCALES as readonly string[]).includes(base)) return base as Locale
  }
  return 'en'
}

/** What every Shiro i18n instance shares: plurals, number and date formats. */
export function i18nOptions() {
  return {
    legacy: false as const,
    fallbackLocale: 'en' as const,
    // French uses the singular for 0 and 1 ("0 chapitre"), English only for 1.
    pluralRules: {
      // French: 0 and 1 are singular. A three-form message ("none | one | {n}") keeps its zero.
      fr: (n: number, forms: number) => {
        const a = Math.abs(n)
        if (forms === 3) return a === 0 ? 0 : a === 1 ? 1 : 2
        return a < 2 ? 0 : 1
      },
      // German, Spanish and Hindi count like English ("1 Szene", "0 escenas", "1 दृश्य");
      // vue-i18n's default rule. Japanese has no plural, so its messages repeat the same words in
      // each form and the default rule picks among them as it does for English.
    },
    numberFormats: {
      en: { count: { style: 'decimal', useGrouping: true } },
      fr: { count: { style: 'decimal', useGrouping: true } },
      de: { count: { style: 'decimal', useGrouping: true } },
      es: { count: { style: 'decimal', useGrouping: true } },
      hi: { count: { style: 'decimal', useGrouping: true } },
      ja: { count: { style: 'decimal', useGrouping: true } },
    },
    datetimeFormats: {
      en: {
        long: { dateStyle: 'medium', timeStyle: 'short' },
        day: { dateStyle: 'long' },
        month: { month: 'long', year: 'numeric' },
        short: { day: 'numeric', month: 'short' },
        dayMonth: { day: 'numeric', month: 'long' },
        weekday: { weekday: 'short' },
        time: { timeStyle: 'short' },
      },
      fr: {
        long: { dateStyle: 'medium', timeStyle: 'short' },
        day: { dateStyle: 'long' },
        month: { month: 'long', year: 'numeric' },
        short: { day: 'numeric', month: 'short' },
        dayMonth: { day: 'numeric', month: 'long' },
        weekday: { weekday: 'short' },
        time: { timeStyle: 'short' },
      },
      de: {
        long: { dateStyle: 'medium', timeStyle: 'short' },
        day: { dateStyle: 'long' },
        month: { month: 'long', year: 'numeric' },
        short: { day: 'numeric', month: 'short' },
        dayMonth: { day: 'numeric', month: 'long' },
        weekday: { weekday: 'short' },
        time: { timeStyle: 'short' },
      },
      es: {
        long: { dateStyle: 'medium', timeStyle: 'short' },
        day: { dateStyle: 'long' },
        month: { month: 'long', year: 'numeric' },
        short: { day: 'numeric', month: 'short' },
        dayMonth: { day: 'numeric', month: 'long' },
        weekday: { weekday: 'short' },
        time: { timeStyle: 'short' },
      },
      hi: {
        long: { dateStyle: 'medium', timeStyle: 'short' },
        day: { dateStyle: 'long' },
        month: { month: 'long', year: 'numeric' },
        short: { day: 'numeric', month: 'short' },
        dayMonth: { day: 'numeric', month: 'long' },
        weekday: { weekday: 'short' },
        time: { timeStyle: 'short' },
      },
      ja: {
        long: { dateStyle: 'medium', timeStyle: 'short' },
        day: { dateStyle: 'long' },
        month: { month: 'long', year: 'numeric' },
        short: { day: 'numeric', month: 'short' },
        dayMonth: { day: 'numeric', month: 'long' },
        weekday: { weekday: 'short' },
        time: { timeStyle: 'short' },
      },
    },
  } as const
}
