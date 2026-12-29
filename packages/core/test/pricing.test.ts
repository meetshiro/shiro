import { describe, expect, it } from 'vitest'
import {
  CLOUD_AGENT_CALLS,
  CREDIT_PACKS,
  CURRENCIES,
  GIFT_PRICES,
  ITEM_PRICES,
  PLAN_NAMES,
  PLAN_PRICES,
  PLANS,
  FREE_AGENT_CALLS,
  FREE_STORAGE,
  creditBounds,
  creditsFor,
  currencyFor,
  formatMoney,
  planStorage,
} from '../src/sync/api'

describe('prices set by hand per currency', () => {
  it('has every plan, pack and gift in every currency, in whole units', () => {
    for (const c of CURRENCIES) {
      for (const p of Object.values(PLAN_PRICES)) {
        expect(p.month[c] % 100).toBe(0)
        expect(p.year[c]).toBeLessThan(p.month[c] * 12)
        // The plans list shows a year per month: always a whole number of units.
        expect(p.year[c] % 1200).toBe(0)
      }
      for (const p of Object.values(CREDIT_PACKS)) expect(p.price[c] % 100).toBe(0)
      for (const g of Object.values(GIFT_PRICES)) {
        expect(g[6][c]).toBeLessThan(g[12][c])
        expect(g[6][c] * 2).toBeGreaterThan(g[12][c])
      }
    }
  })

  it('keeps US dollars as the plans’ reference', () => {
    expect(PLANS.cloud).toEqual({
      month: 1900,
      year: 18000,
      allowance: 6000,
      hostedAi: true,
      storage: 45e9,
    })
    expect(PLAN_PRICES.cloud.month.eur).toBe(1900)
  })

  it('names the plans Core, Plus, Pro and Max, in price order', () => {
    expect(PLAN_NAMES).toEqual({
      'cloud-core': 'Shiro Cloud Core',
      cloud: 'Shiro Cloud Plus',
      'cloud-pro': 'Shiro Cloud Pro',
      'cloud-max': 'Shiro Cloud Max',
    })
    const months = Object.values(PLAN_PRICES).map((p) => p.month.usd)
    expect(months).toEqual([...months].sort((a, b) => a - b))
    expect(PLANS['cloud-pro'].allowance).toBe(PLANS.cloud.allowance * 2)
  })

  it('gives more credits per dollar for bigger packs', () => {
    const rate = (p: keyof typeof CREDIT_PACKS) =>
      CREDIT_PACKS[p].credits / CREDIT_PACKS[p].price.usd
    expect(rate('small')).toBe(4)
    expect(rate('medium')).toBeGreaterThan(rate('small'))
    expect(rate('large')).toBeGreaterThan(rate('medium'))
    expect(rate('studio')).toBeGreaterThan(rate('large'))
  })

  it('sells any whole amount from the smallest pack to the largest', () => {
    expect(creditBounds('usd')).toEqual({ min: 3000, max: 50000 })
    expect(creditsFor(3000, 'usd')).toBe(12_000)
    expect(creditsFor(10000, 'usd')).toBe(42_000) // the $75 pack's rate
    expect(creditsFor(50000, 'usd')).toBe(230_000)
    expect(creditsFor(2900, 'usd')).toBeNull()
    expect(creditsFor(50100, 'usd')).toBeNull()
    expect(creditsFor(3050, 'usd')).toBeNull()
    expect(creditsFor(2500, 'gbp')).toBe(12_000)
  })

  it('reads the currency from the region', () => {
    expect(currencyFor('en-US')).toBe('usd')
    expect(currencyFor('fr-FR')).toBe('eur')
    expect(currencyFor('fr-CA')).toBe('cad')
    expect(currencyFor('en-GB')).toBe('gbp')
    expect(currencyFor('de-CH')).toBe('chf')
    expect(currencyFor('en-AU')).toBe('aud')
    expect(currencyFor('fr')).toBe('eur')
    expect(currencyFor('ja-JP')).toBe('usd')
    expect(currencyFor('nonsense!')).toBe('usd')
  })

  it('writes prices the way the locale does', () => {
    expect(formatMoney(1900, 'usd', 'en-US')).toBe('$19')
    expect(formatMoney(1900, 'eur', 'fr-FR')).toBe('19\u00a0€')
    expect(formatMoney(1550, 'gbp', 'en-GB')).toBe('£15.50')
  })

  it('sells items once, in whole units, never under the $9 equivalent', () => {
    for (const price of Object.values(ITEM_PRICES)) {
      for (const c of CURRENCIES) {
        expect(price[c] % 100).toBe(0)
        expect(price[c]).toBeGreaterThanOrEqual(PLAN_PRICES['cloud-core'].month[c])
      }
    }
    expect(ITEM_PRICES.item.usd).toBe(900)
    expect(formatMoney(ITEM_PRICES.item.eur, 'eur', 'fr-FR')).toBe('9\u00a0€')
  })
})

describe('storage per plan', () => {
  // R2 at $0.015 per GB a month. A full quota must cost under 5% of the plan's cheapest month:
  // the yearly price in US dollars (the other currencies bring in at least as much), less
  // Stripe's fees for an international card with Stripe Tax.
  const R2_PER_GB = 0.015
  const net = (cents: number) => (cents / 100) * (1 - 0.059) - 0.3

  it('keeps a full quota under 5% of what the plan brings in', () => {
    for (const [plan, terms] of Object.entries(PLANS)) {
      const month = net(terms.year) / 12
      const cost = (terms.storage / 1e9) * R2_PER_GB
      expect(cost / month, plan).toBeLessThan(0.05)
    }
  })

  it('grows with each plan, and falls back to the free account', () => {
    const order = ['cloud-core', 'cloud', 'cloud-pro', 'cloud-max'] as const
    const sizes = order.map(planStorage)
    expect(sizes).toEqual([20e9, 45e9, 95e9, 240e9])
    expect(planStorage('free')).toBe(FREE_STORAGE)
    expect(planStorage('nope')).toBe(FREE_STORAGE)
    expect(planStorage(null)).toBe(FREE_STORAGE)
  })
})

describe('calls from the writer’s own AI apps', () => {
  it('gives the free account 200 a month and every plan 20,000 a day', () => {
    expect(FREE_AGENT_CALLS).toBe(200)
    expect(CLOUD_AGENT_CALLS).toBe(20_000)
  })
})
