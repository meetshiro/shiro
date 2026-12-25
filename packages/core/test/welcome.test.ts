import { describe, expect, it } from 'vitest'
import { CURRENCIES, PLAN_PRICES } from '../src/sync/pricing'
import {
  WELCOME_HOURS,
  WELCOME_OFF,
  welcomeSaving,
  welcomeYear,
  onboardingAiOn,
  welcomeCloseLabel,
  welcomeEndsAt,
  welcomePlans,
} from '../src/sync/welcome'

describe('the welcome offer’s rules', () => {
  it('closes 96 hours after the account was made, to the minute', () => {
    expect(WELCOME_HOURS).toBe(96)
    expect(welcomeEndsAt('2026-11-29T21:40:00.000Z').toISOString()).toBe('2026-12-03T21:40:00.000Z')
  })

  it('offers Core alone with AI off, and Plus, Pro and Max with AI on', () => {
    expect(welcomePlans(false)).toEqual(['cloud-core'])
    expect(welcomePlans(true)).toEqual(['cloud', 'cloud-pro', 'cloud-max'])
    expect(onboardingAiOn({ ai: false })).toBe(false)
    expect(onboardingAiOn({})).toBe(true)
    expect(onboardingAiOn(null)).toBe(true)
  })

  it('reads the close as a day and an hour, and as tonight on the last day', () => {
    const end = '2026-12-03T21:40:00.000Z'
    const before = welcomeCloseLabel(end, 'en-US', new Date('2026-12-01T10:00:00Z'), 'UTC')
    expect(before).toEqual({ day: 'Thursday', time: '9:40 PM', tonight: false })
    const last = welcomeCloseLabel(end, 'en-US', new Date('2026-12-03T08:00:00Z'), 'UTC')
    expect(last.tonight).toBe(true)
  })
})

describe('the welcome year’s price', () => {
  const plans = ['cloud-core', 'cloud', 'cloud-pro', 'cloud-max'] as const

  it('is 30% off twelve months, a whole unit a month, under the yearly price', () => {
    expect(WELCOME_OFF).toBe(30)
    for (const p of plans)
      for (const c of CURRENCIES) {
        const year = welcomeYear(p, c)
        const twelve = PLAN_PRICES[p].month[c] * 12
        expect(year % 1200, `${p} ${c}`).toBe(0)
        expect(1 - year / twelve, `${p} ${c}`).toBeGreaterThanOrEqual(WELCOME_OFF / 100)
        // No more than a unit a month under the exact 30%.
        expect(twelve * 0.7 - year, `${p} ${c}`).toBeLessThan(1200)
        expect(welcomeSaving(p, c), `${p} ${c}`).toBe(PLAN_PRICES[p].year[c] - year)
        expect(welcomeSaving(p, c), `${p} ${c}`).toBeGreaterThan(0)
      }
  })

  it('reads in dollars as the page shows it', () => {
    expect(plans.map((p) => welcomeYear(p, 'usd') / 100)).toEqual([72, 156, 324, 828])
  })
})
