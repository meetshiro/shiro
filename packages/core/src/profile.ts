/**
 * The writer's onboarding profile, from the first run's answers as the account keeps them
 * (`Account.onboarding`, a flat object: packages/ui stores/onboarding `answersToAccount`).
 *
 * Two answers decide it: how much the writer has written (`level`: a first book, a book behind
 * them, or a living from their books) and whether AI is on (`ai`,
 * which follows the Privacy setting after the first run, so the profile moves with it). Shiro
 * Cloud's console counts accounts by it (with the same rules in SQL, held to this function by a
 * test there), and the welcome emails and Home's checklist will read it. Pure, no I/O.
 */

/**
 * The six profiles of a writer who answered, in the order the console lists them. A writer who
 * makes a living from their books (`pro`) is a profile of their own, apart from one with a book or
 * a few behind them (`book`), since 2026-12-06.
 */
export const PROFILES = [
  'first_ai_on',
  'first_ai_off',
  'book_ai_on',
  'book_ai_off',
  'pro_ai_on',
  'pro_ai_off',
] as const
export type ProfileId = (typeof PROFILES)[number]
/** A profile, or `none` for an account with no first-run answers yet. */
export type WriterProfileId = ProfileId | 'none'
/** Every profile an account can be in, `none` last: the console's rows and the welcome letters. */
export const WRITER_PROFILES = [...PROFILES, 'none'] as const satisfies readonly WriterProfileId[]

/** The profiles' names in the console (English only: the console is not translated). */
export const PROFILE_NAMES: Record<WriterProfileId, string> = {
  first_ai_on: 'First book, AI on',
  first_ai_off: 'First book, AI off',
  book_ai_on: 'A book behind them, AI on',
  book_ai_off: 'A book behind them, AI off',
  pro_ai_on: 'Writes for a living, AI on',
  pro_ai_off: 'Writes for a living, AI off',
  none: 'No answers yet',
}

/** `first`: no book finished yet. `book`: a book behind them (`some`). `pro`: they live from their books. */
export type Experience = 'first' | 'book' | 'pro'
/** The skin of what they write: not a profile, a split beside it. */
export type Track = 'fiction' | 'nonfiction'
/** How much the writer has written, as the first run asks it. */
export type ProfileLevel = 'first' | 'some' | 'pro'

export interface WriterProfile {
  profile: WriterProfileId
  /** Null with no answers. */
  experience: Experience | null
  /** AI on (anything but `false`), off, or null with no answers. */
  ai: boolean | null
  /** Null with no answers, or when what they write was never asked. */
  track: Track | null
  /** The raw answer, a missing or unknown one read as `some`; null with no answers. */
  level: ProfileLevel | null
}

type Flat = Record<string, unknown> | null | undefined

/** The account has answered the first run: its answers carry when (`at`). */
export function hasAnswers(onboarding: Flat): boolean {
  return !!onboarding && typeof onboarding.at === 'string'
}

/** What the account's answers say about the writer. */
export function writerProfile(onboarding: Flat): WriterProfile {
  if (!onboarding || !hasAnswers(onboarding))
    return { profile: 'none', experience: null, ai: null, track: null, level: null }
  // As `answersFromAccount` reads it: an unknown or missing level is `some`.
  const level: ProfileLevel =
    onboarding.level === 'first' || onboarding.level === 'pro' ? onboarding.level : 'some'
  const experience: Experience = level === 'some' ? 'book' : level
  const ai = onboarding.ai !== false
  return {
    profile: `${experience}_ai_${ai ? 'on' : 'off'}`,
    experience,
    ai,
    track: trackOf(onboarding.writes),
    level,
  }
}

/** Kinds that make a writer's work fiction, whatever else they write. */
const FICTION = ['fiction', 'script']

/**
 * Non-fiction when they write non-fiction and neither fiction nor scripts; fiction
 * for anything else (`other` alone too); null when the account keeps no answer (`"fiction,script"`).
 */
export function trackOf(writes: unknown): Track | null {
  if (typeof writes !== 'string' || !writes) return null
  const kinds = writes.split(',')
  return kinds.includes('nonfiction') && !kinds.some((k) => FICTION.includes(k))
    ? 'nonfiction'
    : 'fiction'
}

/**
 * How AI came to be on or off on the first run: the writer answered the question (`yes`, `chat`
 * for AI in the chat only, `no`, as AI is now) or took the defaults, which leave AI on without
 * asking (`default`). Null with no answers. A split for the console only: the profile does not
 * depend on it, and counts the chat only as AI on.
 */
export type AiChoice = 'yes' | 'chat' | 'no' | 'default'
export function aiChoice(onboarding: Flat): AiChoice | null {
  if (!onboarding || !hasAnswers(onboarding)) return null
  if (onboarding.aiChosen !== true) return 'default'
  if (onboarding.ai === false) return 'no'
  return onboarding.aiChat === true ? 'chat' : 'yes'
}
