import type { PaidPlan } from './api'

/**
 * Shiro Cloud's prices, set by hand in each currency (19 € is chosen, not $19 converted). Amounts
 * are in the currency's minor unit (cents, pence, centimes) before tax: Stripe Tax adds VAT, GST or
 * sales tax at checkout in every currency. The app, the website and the server all read these
 * tables, so a price shown is the price charged.
 */
export const CURRENCIES = ['usd', 'eur', 'gbp', 'cad', 'chf', 'aud'] as const
export type Currency = (typeof CURRENCIES)[number]

export const isCurrency = (c: unknown): c is Currency =>
  typeof c === 'string' && (CURRENCIES as readonly string[]).includes(c)

type ByCurrency = Record<Currency, number>
const each = (usd: number, eur: number, gbp: number, cad: number, chf: number, aud: number) => ({
  usd: usd * 100,
  eur: eur * 100,
  gbp: gbp * 100,
  cad: cad * 100,
  chf: chf * 100,
  aud: aud * 100,
})

/**
 * Plan prices per currency and interval. US dollars stay the reference for allowances. A year is
 * about 20% off twelve months and always a whole number of units a month, since the plans list
 * shows yearly prices per month.
 */
export const PLAN_PRICES: Record<PaidPlan, { month: ByCurrency; year: ByCurrency }> = {
  'cloud-core': { month: each(9, 9, 8, 12, 9, 14), year: each(84, 84, 72, 120, 84, 132) },
  cloud: { month: each(19, 19, 16, 25, 19, 29), year: each(180, 180, 156, 240, 180, 276) },
  'cloud-pro': { month: each(39, 39, 33, 52, 39, 59), year: each(372, 372, 312, 504, 372, 564) },
  'cloud-max': {
    month: each(99, 99, 85, 129, 99, 149),
    year: each(948, 948, 816, 1236, 948, 1428),
  },
}

/**
 * What writers read: every paid plan is Shiro Cloud, then its tier. The ids are older than the
 * names: `cloud` is Plus. The names are the same in every language.
 */
export const PLAN_NAMES: Record<PaidPlan, string> = {
  'cloud-core': 'Shiro Cloud Core',
  cloud: 'Shiro Cloud Plus',
  'cloud-pro': 'Shiro Cloud Pro',
  'cloud-max': 'Shiro Cloud Max',
}

/** The plan the plans list marks as recommended. */
export const RECOMMENDED_PLAN: PaidPlan = 'cloud-pro'

/**
 * Calls the writer's own AI apps (Claude, ChatGPT, Codex, over MCP or the REST API) may make on
 * books in Shiro Cloud: on the free account in a calendar month, on every plan in a day, both in
 * UTC. Books on the writer's computer have no limit. The server, the app and the website read these.
 */
export const FREE_AGENT_CALLS = 200
export const CLOUD_AGENT_CALLS = 20_000

export type CreditPack = 'small' | 'medium' | 'large' | 'studio'

/**
 * Prepaid credit packs: they never expire and are used only after the allowance. A credit is
 * $0.001 of model cost and packs sell at 400 credits a US dollar, with more for bigger packs. The
 * smallest is $30: a lost card dispute costs Shiro about $30 in fees on top of the sale, so smaller
 * sales cannot carry one.
 */
export const CREDIT_PACKS: Record<CreditPack, { credits: number; price: ByCurrency }> = {
  small: { credits: 12_000, price: each(30, 30, 25, 40, 30, 45) },
  medium: { credits: 31_500, price: each(75, 75, 65, 100, 75, 115) },
  large: { credits: 88_000, price: each(200, 200, 170, 270, 200, 300) },
  studio: { credits: 230_000, price: each(500, 500, 430, 680, 500, 750) },
}
const PACK_ORDER: CreditPack[] = ['small', 'medium', 'large', 'studio']

/** The smallest and largest amount a writer may type, in minor units: the first and last pack. */
export const creditBounds = (currency: Currency) => ({
  min: CREDIT_PACKS.small.price[currency],
  max: CREDIT_PACKS.studio.price[currency],
})

/**
 * Credits for any amount between the bounds, in whole units of the currency (no cents), at the
 * rate of the biggest pack it reaches. Null when the amount is not allowed.
 */
export function creditsFor(amount: number, currency: Currency): number | null {
  const { min, max } = creditBounds(currency)
  if (!Number.isInteger(amount) || amount % 100 || amount < min || amount > max) return null
  const pack = [...PACK_ORDER].reverse().find((p) => CREDIT_PACKS[p].price[currency] <= amount)!
  const p = CREDIT_PACKS[pack]
  return Math.floor((amount * p.credits) / p.price[currency])
}

/** Gift subscriptions: Plus or Max, for six or twelve months, paid once. */
export type GiftPlan = Extract<PaidPlan, 'cloud' | 'cloud-max'>
export type GiftMonths = 6 | 12
export const GIFT_PLANS: GiftPlan[] = ['cloud', 'cloud-max']
export const GIFT_MONTHS: GiftMonths[] = [6, 12]

/** Twelve months cost what a yearly plan does; six a little more than half of it. */
export const GIFT_PRICES: Record<GiftPlan, Record<GiftMonths, ByCurrency>> = {
  cloud: { 6: each(99, 99, 85, 129, 99, 149), 12: PLAN_PRICES.cloud.year },
  'cloud-max': { 6: each(520, 520, 445, 675, 520, 780), 12: PLAN_PRICES['cloud-max'].year },
}

export const isGiftPlan = (p: unknown): p is GiftPlan =>
  typeof p === 'string' && (GIFT_PLANS as string[]).includes(p)
export const isGiftMonths = (m: unknown): m is GiftMonths => m === 6 || m === 12

/**
 * One-time purchases of things Shiro makes (docs/extras.md): nooks and plugins sold on their own
 * (`Product.access` `sale`), courses and decks. Never under the $9 equivalent, which is what Core costs
 * a month in each currency: a card dispute costs about $15, so nothing smaller is sold by card. A
 * nook or plugin with access `plan` is never sold: every paid plan, Core included, holds it.
 */
export type ItemTier = 'item' | 'course' | 'deck'
export const ITEM_TIERS: ItemTier[] = ['item', 'course', 'deck']
export const ITEM_PRICES: Record<ItemTier, ByCurrency> = {
  item: each(9, 9, 8, 12, 9, 14),
  /** A course bought on its own (docs/courses.md): above a nook, well under the deck it comes with. */
  course: each(19, 19, 16, 25, 19, 29),
  /**
   * A core deck bought on its own, digital only (docs/decks.md, "Buying a deck"): $49, the price
   * in Notion's Decks row; its course and workbook come with it. The Practice Deck is never sold.
   */
  deck: each(49, 49, 42, 65, 49, 75),
}
export const isItemTier = (t: unknown): t is ItemTier =>
  typeof t === 'string' && (ITEM_TIERS as string[]).includes(t)

const EURO = new Set(
  'AT BE CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK MC SM VA AD ME XK GP MQ GF RE YT PM BL MF'.split(
    ' ',
  ),
)

/**
 * The currency to show first, from a locale's region: fr-FR and de-DE read euros, fr-CA Canadian
 * dollars, en-GB pounds, de-CH and fr-CH Swiss francs. A language without a region reads euros for
 * French and German, and US dollars otherwise (Spanish included: most Spanish speakers are in the Americas). The writer can always pick another one.
 */
export function currencyFor(locale: string | undefined): Currency {
  const tag = (locale ?? '').replace('_', '-')
  const region = regionOf(tag)
  if (!region) return /^(fr|de)\b/i.test(tag) ? 'eur' : 'usd'
  if (EURO.has(region)) return 'eur'
  if (region === 'GB' || region === 'IM' || region === 'JE' || region === 'GG') return 'gbp'
  if (region === 'CA') return 'cad'
  if (region === 'CH' || region === 'LI') return 'chf'
  if (region === 'AU') return 'aud'
  return 'usd'
}

function regionOf(tag: string): string {
  try {
    return new Intl.Locale(tag).region ?? ''
  } catch {
    return ''
  }
}

/** An amount in minor units as the locale writes it: 19 €, £16, CA$25, 9,50 CHF. */
export function formatMoney(minor: number, currency: Currency, locale: string): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: currency.toUpperCase(),
    minimumFractionDigits: minor % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(minor / 100)
}

/**
 * Words of Shiro a number of credits pays for, the way writers count: rewriting with the default
 * model costs about 50 credits per 1,000 words (the passage read and written again). An estimate,
 * rounded to the thousand past 10,000 words and to the hundred below.
 */
export const WORDS_PER_CREDIT = 20
export function wordsFor(credits: number): number {
  const w = Math.max(0, credits) * WORDS_PER_CREDIT
  return w >= 10_000 ? Math.round(w / 1000) * 1000 : Math.round(w / 100) * 100
}
