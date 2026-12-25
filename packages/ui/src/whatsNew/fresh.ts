// Which What's new entries are new to a writer, from the last one they were shown. The list is
// newest first, so everything above that entry is new. No Vue here: the site and the tests use it.
import { PRODUCT_UPDATES, type ProductUpdate } from './updates'

/** How many entries the pile deals: the newest, and the four before it. */
export const PILE = 5
export const SITE = 'https://meetshiro.com'

/**
 * The entries new to a writer whose last seen entry is `seen`.
 * - Never looked (null): only the newest, so a first look is one update, not the whole history.
 * - An id this build does not know: a newer build (the web, ahead of the Mac app) wrote it, so
 *   nothing here is new, and an older app never announces what it cannot do.
 */
export function freshSince(
  seen: string | null | undefined,
  list: readonly ProductUpdate[] = PRODUCT_UPDATES,
): ProductUpdate[] {
  if (!list.length) return []
  if (!seen) return [list[0]!]
  const at = list.findIndex((u) => u.id === seen)
  return at < 0 ? [] : list.slice(0, at)
}

/**
 * The later of two "seen" ids, as the device and the account each keep one: the one nearer the
 * top. An id this build does not know was written by a newer one, so it is the later.
 */
export function laterSeen(
  a: string | null | undefined,
  b: string | null | undefined,
  list: readonly ProductUpdate[] = PRODUCT_UPDATES,
): string | null {
  if (!a) return b ?? null
  if (!b) return a
  const ia = list.findIndex((u) => u.id === a)
  const ib = list.findIndex((u) => u.id === b)
  if (ia < 0) return a
  if (ib < 0) return b
  return ia <= ib ? a : b
}

/**
 * There is no news for someone who just arrived: a writer whose first run (or account) is from
 * the newest entry's day or later has nothing to catch up on.
 */
export function arrivedSince(
  firstAt: string | null | undefined,
  list: readonly ProductUpdate[] = PRODUCT_UPDATES,
): boolean {
  const newest = list[0]
  return !!newest && !!firstAt && firstAt.slice(0, 10) >= newest.date
}

/** The entry's post on meetshiro.com, in the writer's language. */
export function postUrl(u: ProductUpdate, lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'): string {
  return lang === 'en' ? `${SITE}/whats-new/${u.id}/` : `${indexUrl(lang)}${u.words[lang].slug}/`
}

/** Where each language's list of entries lives on meetshiro.com (the site's lib/paths.ts). */
const INDEX_PATHS = {
  en: '/whats-new/',
  fr: '/fr/nouveautes/',
  de: '/de/neuigkeiten/',
  es: '/es/novedades/',
  hi: '/hi/whats-new/',
  ja: '/ja/whats-new/',
}

/** The page that lists every entry. */
export const indexUrl = (lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja') =>
  `${SITE}${INDEX_PATHS[lang]}`
