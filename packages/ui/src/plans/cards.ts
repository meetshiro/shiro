import { FREE_ALLOWANCE, PLANS, type PaidPlan } from '@shiro/core/sync/api'

// The Shiro Cloud plan cards, shared by the app (Settings › Plan and billing, AccountPlan.vue) and
// the website's pricing page (Pricing.astro), so they read and measure the same in both. Their
// look is styles/plan-cards.css, their drawings plans/scene.ts, their words settings.plan in i18n.

/** The four plans, smallest first. */
export const CARD_PLANS: PaidPlan[] = ['cloud-core', 'cloud', 'cloud-pro', 'cloud-max']

/** What every plan has, said once under the cards (settings.plan.perks) rather than on each. */
export const PLAN_PERKS = ['live', 'history', 'sync', 'byok'] as const
export type PlanPerk = (typeof PLAN_PERKS)[number]

/**
 * Rewriting with the default model costs about 50 credits per 1,000 words: the passage read and
 * written again, with the book's context around it.
 */
export const WORDS_PER_CREDIT = 20

/** Words rewritten for a number of credits, rounded to the thousand, as an estimate. */
export const wordsFor = (credits: number) => Math.round((credits * WORDS_PER_CREDIT) / 1000) * 1000

/**
 * The hosted AI credits a card shows a month: the plan's own, else the free allowance when it
 * may be promised (`free`), else none.
 */
export const cardCredits = (p: PaidPlan, free = true) =>
  PLANS[p].hostedAi ? PLANS[p].allowance : free ? FREE_ALLOWANCE : 0

/**
 * How far a card's brush stroke runs under its AI line, out of 100: Max's credits fill it, on a
 * square-root scale so the free credits still show.
 */
export function aiReach(p: PaidPlan, free = true) {
  const credits = cardCredits(p, free)
  return credits
    ? Math.max(6, Math.round(Math.sqrt(credits / PLANS['cloud-max'].allowance) * 98))
    : 0
}

/** The brush stroke itself, in a 100 by 4 box. */
export const strokePath = (reach: number) => `M1 2.2 C 20 1.2 ${reach * 0.6} 1.4 ${reach} 2`
