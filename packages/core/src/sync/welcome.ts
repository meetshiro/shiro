import type { PaidPlan } from './api'
import { PLAN_PRICES, type Currency } from './pricing'

/**
 * The welcome offer (marketing playbook, "The welcome offer"): a year of Shiro Cloud, sold only in
 * the first 96 hours after an account is made. The server keeps the clock and checks
 * it at checkout; the sale page, the letters and the app read the same rules from here, so they
 * agree with the till.
 *
 * - Yearly only, 30% off twelve months at the monthly price for the first year
 *   (`welcomeYear`), then renewed at the plan's own yearly price.
 * - AI off sees Core alone; AI on sees Plus, Pro and Max. The setting at checkout decides, and
 *   changing it does not restart the clock.
 * - No deck comes with the year for now (2026-12-06): it will come back, built again. Years paid
 *   before keep the decks they were given (`WelcomeOffer.claim.chosen`).
 * - It closes for good: no extension, no reopening.
 */
export const WELCOME_HOURS = 96
export const WELCOME_MS = WELCOME_HOURS * 3600_000

/**
 * The welcome year's saving on twelve months at the monthly price, in percent (2026-12-07, the
 * user: 30, where the plain yearly price saves about 20). The first year only: Stripe takes it off
 * as a one-time coupon, and the plan renews at its own yearly price.
 */
export const WELCOME_OFF = 30

/**
 * The welcome year's price in minor units of `currency`: `WELCOME_OFF` off twelve months, rounded
 * down to a whole unit a month, as the plans list shows a year per month. It saves at least
 * `WELCOME_OFF`. For its first year a full storage quota costs a little over 5% of what the plan
 * brings in (5.3 to 5.6%), above the rule in `PLANS`; the user took that on 2026-12-07, since the
 * renewal is back at the yearly price.
 */
export function welcomeYear(plan: PaidPlan, currency: Currency): number {
  const month = PLAN_PRICES[plan].month[currency] / 100
  return Math.floor((month * (100 - WELCOME_OFF)) / 100) * 12 * 100
}

/** What the welcome year's coupon takes off the plan's yearly price, in minor units. */
export const welcomeSaving = (plan: PaidPlan, currency: Currency) =>
  PLAN_PRICES[plan].year[currency] - welcomeYear(plan, currency)

/** The five decks of craft an earlier welcome year could give, as its claim names them. */
export const WELCOME_DECKS = ['story', 'character', 'knowledge', 'revision', 'style'] as const
export type WelcomeDeck = (typeof WELCOME_DECKS)[number]

export const isWelcomeDeck = (d: unknown): d is WelcomeDeck =>
  typeof d === 'string' && (WELCOME_DECKS as readonly string[]).includes(d)

/** The plans the offer holds for a writer: Core with AI off, Plus, Pro and Max with AI on. */
export function welcomePlans(aiOn: boolean): PaidPlan[] {
  return aiOn ? ['cloud', 'cloud-pro', 'cloud-max'] : ['cloud-core']
}

/** When an account's welcome offer closes: 96 hours after it was made, to the minute. */
export function welcomeEndsAt(createdAt: Date | string): Date {
  return new Date(new Date(createdAt).getTime() + WELCOME_MS)
}

/** Whether the AI setting of the account's first run (`users.onboarding.ai`) is on. */
export const onboardingAiOn = (onboarding: Record<string, unknown> | null | undefined) =>
  onboarding?.ai !== false

/**
 * The close as writers read it: "Thursday, 9:40 pm" in their own time, "tonight, 9:40 pm" on the
 * last day. Never seconds. `timeZone` is the reader's, when known.
 */
export function welcomeCloseLabel(
  endsAt: Date | string,
  locale: string,
  now = new Date(),
  timeZone?: string,
): { day: string; time: string; tonight: boolean } {
  const end = new Date(endsAt)
  const opts = timeZone ? { timeZone } : {}
  const dayOf = (d: Date) =>
    new Intl.DateTimeFormat('en-CA', {
      ...opts,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d)
  const tonight = dayOf(end) === dayOf(now)
  return {
    day: new Intl.DateTimeFormat(locale, { ...opts, weekday: 'long' }).format(end),
    time: new Intl.DateTimeFormat(locale, { ...opts, hour: 'numeric', minute: '2-digit' }).format(
      end,
    ),
    tonight,
  }
}
