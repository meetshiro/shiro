import { langOf, type Language } from '@shiro/core'

/**
 * A field's words in a language, from the `titleFr` / `titleDe` / `titleEs` beside an English
 * `title` (or `title_fr`… with `snake`), or undefined for English and for a language the object
 * does not have. Callers fall back to the English: `inLang(x, 'title', lang) || x.title`.
 */
export function inLang(
  o: object | null | undefined,
  key: string,
  lang: Language | string,
  snake = false,
): string | undefined {
  const l = langOf(lang)
  if (!o || l === 'en') return undefined
  const v = (o as Record<string, unknown>)[
    snake ? `${key}_${l}` : `${key}${l[0]!.toUpperCase()}${l[1]}`
  ]
  return typeof v === 'string' && v ? v : undefined
}
