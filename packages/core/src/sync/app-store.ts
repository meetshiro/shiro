import type { Billing, BillingInterval, PaidPlan } from './api'

/**
 * Shiro Cloud's plans sold in the iPhone and iPad app through Apple's In-App Purchase: the product
 * ids, and what the app and Shiro Cloud say to each other. No price is here: the app shows
 * StoreKit's own, the one the writer's App Store charges. The Stripe side stays in `pricing.ts`
 * and `api.ts`.
 */
export const APP_STORE_BUNDLE = 'com.meetshiro.app'

/**
 * The seven subscriptions in App Store Connect, all in one group. An id is permanent there: it can
 * never be renamed, nor used again once deleted. Max is sold by the month only:
 * a year of it would cost more than Apple's standard prices go. The web still sells that year, and
 * it works in the app like any plan bought there.
 */
export const APP_STORE_PRODUCTS = {
  'cloud-core': { month: 'com.meetshiro.app.core.month', year: 'com.meetshiro.app.core.year' },
  cloud: { month: 'com.meetshiro.app.plus.month', year: 'com.meetshiro.app.plus.year' },
  'cloud-pro': { month: 'com.meetshiro.app.pro.month', year: 'com.meetshiro.app.pro.year' },
  'cloud-max': { month: 'com.meetshiro.app.max.month' },
} as const satisfies Record<PaidPlan, { month: string; year?: string }>

/** The product for a plan and length; null when the App Store does not sell that length. */
export function appStoreProduct(plan: PaidPlan, interval: BillingInterval): string | null {
  const lengths: { month: string; year?: string } = APP_STORE_PRODUCTS[plan]
  return lengths[interval] ?? null
}

/**
 * Each plan's level in the group, 1 the highest, its month and its year alike. Apple reads the
 * levels: up is an upgrade, at once; down waits for the renewal.
 */
export const APP_STORE_LEVELS: Record<PaidPlan, number> = {
  'cloud-max': 1,
  'cloud-pro': 2,
  cloud: 3,
  'cloud-core': 4,
}

const BY_PRODUCT = new Map(
  (Object.keys(APP_STORE_PRODUCTS) as PaidPlan[]).flatMap((plan) =>
    (Object.entries(APP_STORE_PRODUCTS[plan]) as [BillingInterval, string][]).map(
      ([interval, id]) => [id, { plan, interval }] as const,
    ),
  ),
)

/** Every product id, to ask StoreKit for. */
export const APP_STORE_PRODUCT_IDS: string[] = [...BY_PRODUCT.keys()]

/** The plan and length a product id stands for; null for a product Shiro does not know. */
export function appStorePlan(
  product: unknown,
): { plan: PaidPlan; interval: BillingInterval } | null {
  const found = typeof product === 'string' ? BY_PRODUCT.get(product) : undefined
  return found ? { ...found } : null
}

/**
 * Who bills the plan an account is on: Stripe (bought on the web or in the desktop app), nobody (a
 * gift), or Apple (bought in the iPhone or iPad app). One plan per account, so one source.
 */
export type BillingSource = 'stripe' | 'gift' | 'apple'

/** An App Store subscription on the account, as Shiro Cloud last heard of it from Apple. */
export interface AppStoreSubscription {
  plan: PaidPlan
  interval: BillingInterval
  /**
   * `plan`: it is the account's plan. `waiting`: Apple bills it while another plan is still
   * running (a purchase approved late, say), so the writer pays twice and is told to cancel one. It
   * becomes the plan the day the other one ends.
   */
  role: 'plan' | 'waiting'
  /** When the period paid for ends, ISO. */
  periodEnd: string | null
  /** Whether it renews then. The writer turns that off with Apple; Shiro cannot. */
  renews: boolean
  /** What it renews as, when the writer picked a lower plan or another length for then. */
  next: { plan: PaidPlan; interval: BillingInterval } | null
  /** Bought in Apple's sandbox (TestFlight, App Review): no money, and a smaller AI allowance. */
  sandbox: boolean
}

/** `GET /v1/billing/app-store`: whether this account can buy a plan in the iOS app now. */
export interface AppStoreOffer {
  /** Shiro Cloud takes App Store purchases. False: the app behaves as one that sells nothing. */
  open: boolean
  /**
   * The account's own UUID, given to StoreKit as `appAccountToken` with every purchase, so Apple's
   * signed transaction names the account that pays. Null when not `open`.
   */
  accountToken: string | null
  /**
   * Why there is nothing to buy: a plan bought outside the App Store, or a gift, is still running.
   * Null when the account is free to buy, or already has its plan from the App Store (it can then
   * change plan).
   */
  blocked: 'plan' | 'gift' | null
}

/** `POST /v1/billing/app-store/transactions`: Apple's signed transactions (JWS), as StoreKit gave them. */
export interface AppStoreClaim {
  /** At most `APP_STORE_CLAIM_MAX`. */
  transactions: string[]
}
export const APP_STORE_CLAIM_MAX = 20

/**
 * What became of one transaction.
 * - `active`: the account's plan comes from it.
 * - `waiting`: kept, but another plan is still running on this account (`AppStoreSubscription`).
 * - `ended`: genuine, and over: expired, refunded, or replaced by a newer one.
 * - `other_account`: it pays for the plan of another Shiro account, which keeps it.
 * - `refused`: not a purchase of a Shiro plan that Apple signed for this app.
 */
export type AppStoreVerdict = 'active' | 'waiting' | 'ended' | 'other_account' | 'refused'

export interface AppStoreClaimed {
  /** One per transaction sent, in the same order. */
  results: {
    /** Apple's transaction id; null when the signature did not hold. */
    transactionId: string | null
    verdict: AppStoreVerdict
    /** Shiro Cloud has it on record: the app may now finish it with StoreKit, and must not before. */
    finish: boolean
  }[]
  /** The account's billing after them. */
  billing: Billing
}

/**
 * The code of the 409 a Stripe route answers (checkout, the welcome offer, switch, portal, card,
 * cancel) when Apple bills the account's plan: only the writer can change it, with Apple.
 */
export const APP_STORE_PLAN_ERROR = 'apple_plan'

/** Where a writer manages an App Store subscription from any device: Apple's own page. */
export const APP_STORE_SUBSCRIPTIONS_URL = 'https://apps.apple.com/account/subscriptions'
