import { langOf } from './language'
/**
 * The spelling a project is held to, chosen per project beside its language: a BCP 47 tag with
 * its region (`en-GB`, `fr-CA`), the form EPUB, Word and the web use. Every project has one;
 * a project without it (a plain Markdown folder) takes its language's first variant. Each tag
 * maps to a Hunspell dictionary the writer downloads once (see the app's dictionary catalogue);
 * French regions share Grammalecte's dictionary and differ in their tag. Hindi and Japanese have
 * one variant each, and Japanese no dictionary: its spelling is checked by nothing.
 */
export const SPELLINGS = {
  en: ['en-US', 'en-GB', 'en-CA', 'en-AU'],
  fr: ['fr-FR', 'fr-CA', 'fr-BE', 'fr-CH'],
  de: ['de-DE', 'de-AT', 'de-CH'],
  es: ['es-ES', 'es-MX', 'es-AR'],
  hi: ['hi-IN'],
  ja: ['ja-JP'],
} as const satisfies Record<'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja', readonly string[]>

export type Spelling = (typeof SPELLINGS)[keyof typeof SPELLINGS][number]

/** Every variant Shiro offers, in menu order. */
export const ALL_SPELLINGS: readonly Spelling[] = Object.values(SPELLINGS).flat()

/** The variants of one language, its default first. */
export function spellingsFor(
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
): readonly Spelling[] {
  return SPELLINGS[language]
}

/** The variant a project of this language starts with. */
export function defaultSpelling(language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'): Spelling {
  return SPELLINGS[language][0]
}

/** True when `s` is a variant of `language`. */
export function isSpellingOf(
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
  s: unknown,
): s is Spelling {
  return (SPELLINGS[language] as readonly unknown[]).includes(s)
}

/** The language a variant belongs to. */
export function languageOf(s: Spelling): 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' {
  return langOf(s)
}

/**
 * The project's spelling. A project without one, or with a variant of another language (the
 * language was changed by hand in `project.json`), follows its language's default.
 */
export function spellingOf(p: {
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  spelling?: unknown
}): Spelling {
  return isSpellingOf(p.language, p.spelling) ? p.spelling : defaultSpelling(p.language)
}

/**
 * Whether French text in this spelling puts a space before ; ! and ?. France, Belgium and
 * Switzerland put a narrow no-break space there; Quebec puts none (OQLF). All of them put a
 * no-break space before : and inside « ». Absent: France's rule.
 */
export function spaceBeforeMarks(s?: Spelling): boolean {
  return s !== 'fr-CA'
}

/** The region of a variant, as an ISO 3166 code (`GB`). */
export function regionOf(s: Spelling): string {
  return s.split('-')[1]!
}
