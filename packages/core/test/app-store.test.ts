import { describe, expect, it } from 'vitest'
import {
  APP_STORE_BUNDLE,
  APP_STORE_LEVELS,
  APP_STORE_PRODUCT_IDS,
  APP_STORE_PRODUCTS,
  PLAN_PRICES,
  PLANS,
  appStorePlan,
  appStoreProduct,
  type BillingInterval,
  type PaidPlan,
} from '../src/sync/api'

const PLAN_IDS = Object.keys(PLANS) as PaidPlan[]
const LENGTHS: BillingInterval[] = ['month', 'year']
/** Every plan and length the App Store sells: all but Max by the year. */
const every = PLAN_IDS.flatMap((p) => LENGTHS.map((i) => [p, i] as const)).filter(
  ([p, i]) => !(p === 'cloud-max' && i === 'year'),
)

describe('App Store products', () => {
  it('has one permanent id per plan and length, and reads it back', () => {
    expect(APP_STORE_PRODUCT_IDS).toHaveLength(7)
    expect(new Set(APP_STORE_PRODUCT_IDS).size).toBe(7)
    for (const [plan, interval] of every) {
      const id = appStoreProduct(plan, interval)!
      expect(id.startsWith(`${APP_STORE_BUNDLE}.`)).toBe(true)
      expect(appStorePlan(id)).toEqual({ plan, interval })
    }
    for (const no of ['com.meetshiro.app.gold.month', 'constructor', '', null, 3])
      expect(appStorePlan(no)).toBeNull()
  })

  it('sells Max by the month only, and takes no product for its year', () => {
    expect(APP_STORE_PRODUCTS['cloud-max']).toEqual({ month: 'com.meetshiro.app.max.month' })
    expect(appStoreProduct('cloud-max', 'year')).toBeNull()
    expect(appStorePlan('com.meetshiro.app.max.year')).toBeNull()
  })

  it('ranks Max over Pro, Plus and Core, as their prices do', () => {
    const ranked = [...PLAN_IDS].sort((a, b) => APP_STORE_LEVELS[a] - APP_STORE_LEVELS[b])
    expect(ranked).toEqual(['cloud-max', 'cloud-pro', 'cloud', 'cloud-core'])
    for (const i of LENGTHS) {
      const prices = ranked.map((p) => PLAN_PRICES[p][i].usd)
      expect(prices).toEqual([...prices].sort((a, b) => b - a))
    }
  })
})
