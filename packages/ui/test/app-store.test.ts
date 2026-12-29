import {
  APP_STORE_PRICES,
  APP_STORE_PRODUCTS,
  APP_STORE_SUBSCRIPTIONS_URL,
  CloudError,
  appStorePlan,
  type Account,
  type AppStoreClaimed,
  type AppStoreOffer,
  type AppStoreVerdict,
  type Billing,
  type CourseListing,
  type PaidPlan,
  type Plan,
} from '@shiro/core'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive, type Component } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { AppStoreOutcome, AppStorePurchases } from '../src/appStore'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey } from '../src/backend/types'
import CourseCard from '../src/components/courses/CourseCard.vue'
import AccountPlan from '../src/components/settings/AccountPlan.vue'
import AccountProfile from '../src/components/settings/AccountProfile.vue'
import AccountUsage from '../src/components/settings/AccountUsage.vue'
import NotificationsPage from '../src/components/settings/NotificationsPage.vue'
import CreditCard from '../src/components/shell/CreditCard.vue'
import PaymentMoments from '../src/components/shell/PaymentMoments.vue'
import PlansSheet from '../src/components/shell/PlansSheet.vue'
import { createShiroI18n } from '../src/i18n'
import { useAiStore } from '../src/stores/ai'
import { useAppStoreStore } from '../src/stores/appStore'
import { useCheckoutStore } from '../src/stores/checkout'
import { useNoticesStore } from '../src/stores/notices'
import { useUiStore } from '../src/stores/ui'
import CoursesView from '../src/views/CoursesView.vue'

// Shiro Cloud's plans in the iPhone and iPad app, through Apple (stores/appStore), with a fake
// StoreKit and a fake Shiro Cloud: Apple's prices only, nothing finished before Shiro Cloud has it,
// and each way a purchase can end. Then what the other apps say of a plan Apple bills, and what a
// store's app that sells nothing keeps to itself.

const TOKEN = '0b0e6a52-6b1c-4c0e-9f59-0f6c7a3f1f11'
const END = '2027-01-28T00:00:00Z'

const bill = (plan: Plan, over: Partial<Billing> = {}): Billing => ({
  plan,
  interval: plan === 'free' ? null : 'month',
  status: plan === 'free' ? 'none' : 'active',
  source: plan === 'free' ? null : 'stripe',
  allowance: 1000,
  used: 100,
  credits: 0,
  fairUse: { limit: 0, used: 0 },
  renewsAt: END,
  periodEnd: END,
  currency: null,
  gift: null,
  ...over,
})
const appleBill = (plan: PaidPlan, over: Partial<Billing> = {}): Billing =>
  bill(plan, {
    source: 'apple',
    apple: {
      plan,
      interval: 'month',
      role: 'plan',
      periodEnd: END,
      renews: true,
      next: null,
      sandbox: false,
    },
    ...over,
  })

let mounted: VueWrapper[] = []
beforeEach(() => localStorage.clear())
afterEach(() => {
  vi.useRealTimers()
  mounted.forEach((w) => w.unmount())
  mounted = []
  document.body.innerHTML = ''
})

interface World {
  store?: boolean
  /** The iOS app's bridge; false for the web, the desktop app and Android. */
  bridge?: boolean
  plan?: Plan
  freeAi?: boolean
  billing?: Billing
  offer?: AppStoreOffer | (() => Promise<AppStoreOffer>)
  locale?: 'en' | 'fr'
}

function world(o: World = {}) {
  const state = reactive({
    account: {
      id: 'u1',
      email: 'ines@example.com',
      name: 'Ines',
      newsletter: 'off',
      locale: 'en',
      plan: o.plan ?? 'free',
      freeAi: o.freeAi ?? true,
      storage: { used: 0, limit: 1e9 },
      createdAt: '2026-11-01T00:00:00Z',
    } as Account | null,
    offlineMode: false,
    locked: false,
    online: true,
  })
  /** What Shiro Cloud holds: `claim` moves it, as a verified transaction does. */
  const server = {
    billing: o.billing ?? bill(o.plan ?? 'free'),
    verdict: 'active' as AppStoreVerdict,
    down: false,
  }
  const log: string[] = []
  const claimAppStore = vi.fn(async (signed: string[]): Promise<AppStoreClaimed> => {
    log.push(`claim ${signed.join(' ')}`)
    if (server.down) throw new Error('offline')
    // A signed transaction here is its product id, then anything.
    const bought = appStorePlan(signed[0]!.split('|')[0])
    if (server.verdict === 'active' && bought)
      server.billing = appleBill(bought.plan, { interval: bought.interval })
    return {
      results: signed.map((s) => ({
        transactionId: `t:${s}`,
        verdict: server.verdict,
        finish: server.verdict !== 'refused',
      })),
      billing: server.billing,
    }
  })
  const offer = o.offer ?? { open: true, accountToken: TOKEN, blocked: null }
  const api = {
    aiLineup: async () => null,
    appStore: vi.fn(async () => {
      if (server.down) throw new Error('offline')
      return typeof offer === 'function' ? offer() : offer
    }),
    claimAppStore,
    billing: vi.fn(async () => server.billing),
    freeReady: async () => ({ ready: false }),
    purchases: async () => ({ purchases: [] }),
    switchPlan: vi.fn(async () => {
      throw new CloudError(409, 'apple_plan', 'Apple bills this plan')
    }),
    checkout: vi.fn(),
    portal: vi.fn(),
    welcome: async () => ({ offer: null }),
    courses: async () => [],
  }
  const cloud = {
    state,
    get signedIn() {
      return !!state.account
    },
    get reachable() {
      return !!state.account && state.online
    },
    api,
    restore: async () => {},
    refresh: vi.fn(async () => {
      if (state.account) state.account = { ...state.account, plan: server.billing.plan }
    }),
    refreshAccount: async () => state.account,
    updateAccount: async () => {},
    devices: async () => [],
    isCloud: () => false,
  }
  let heard: (signed: string) => void = () => {}
  const kit = {
    outcome: null as AppStoreOutcome | null,
    held: [] as string[],
    restored: [] as string[] | null,
    products: Object.values(APP_STORE_PRODUCTS).flatMap((p): string[] => Object.values(p)),
    allowed: true,
  }
  const bridge = {
    allowed: vi.fn(async () => kit.allowed),
    products: vi.fn(async (ids: string[]) =>
      ids
        .filter((id) => kit.products.includes(id))
        .map((id) => ({ id, displayPrice: `¤${kit.products.indexOf(id) + 1}00` })),
    ),
    buy: vi.fn(async (id: string, token: string): Promise<AppStoreOutcome> => {
      log.push(`buy ${id} ${token}`)
      return kit.outcome ?? { state: 'paid', signed: `${id}|1` }
    }),
    owned: vi.fn(async () => kit.held),
    restore: vi.fn(async () => kit.restored),
    listen: vi.fn((fn: (signed: string) => void) => {
      heard = fn
      return () => {}
    }),
    finish: vi.fn(async (id: string) => void log.push(`finish ${id}`)),
    manage: vi.fn(async () => {}),
  } satisfies AppStorePurchases
  const opened: string[] = []
  const store = o.store ?? true
  const backend = Object.assign(new MemoryBackend({}), {
    store,
    cloud,
    openExternal: (url: string) => void opened.push(url),
    ...((o.bridge ?? store) ? { appStore: bridge } : {}),
  })
  const pinia = createPinia()
  const page = { template: '<div />' }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: page },
      { path: '/settings/:section?', name: 'settings', component: page },
      { path: '/courses/:courseId', name: 'course', component: page },
    ],
  })
  const show = async (c: Component, props = {}) => {
    const w = mount(c, {
      props,
      attachTo: document.body,
      global: {
        plugins: [pinia, createShiroI18n(o.locale ?? 'en'), router],
        provide: { [BackendKey as symbol]: backend },
        // Parts of the Profile page that ask Shiro Cloud for other things.
        stubs: { TwoStepSettings: true, InboxAddress: true, SnowPond: true, CoursePoster: true },
      },
    })
    mounted.push(w)
    await flushPromises()
    return w
  }
  // This world's own stores: work an earlier world left behind can make its Pinia the active one.
  const stores = {
    ai: () => useAiStore(pinia),
    shop: () => useAppStoreStore(pinia),
    checkout: () => useCheckoutStore(pinia),
    notices: () => useNoticesStore(pinia),
    ui: () => useUiStore(pinia),
  }
  return {
    ...stores,
    show,
    state,
    server,
    api,
    cloud,
    bridge,
    kit,
    log,
    opened,
    hear: (s: string) => heard(s),
  }
}

const text = () => document.body.textContent ?? ''
const el = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)
async function press(id: string) {
  el(id)!.click()
  await flushPromises()
}
const PRO = APP_STORE_PRODUCTS['cloud-pro'].year
/** Shiro's own price list, in any currency, and any address or word for the website. */
const elsewhere =
  /[$€£]\s?\d|\d\s?[$€£]|website|site web|on the web|https?:|meetshiro\.com\/|Stripe/i

describe('the plans screen in the iOS app', () => {
  it('shows Apple’s prices only, highest plan first, with what Apple asks beside them', async () => {
    const w = world()
    await w.show(AccountPlan)
    const cards = [...document.querySelectorAll('[data-testid^="app-store-card-"]')]
    expect(cards.map((c) => c.getAttribute('data-testid'))).toEqual([
      'app-store-card-cloud-max',
      'app-store-card-cloud-pro',
      'app-store-card-cloud',
      'app-store-card-cloud-core',
    ])
    expect(el('app-store-price-cloud-pro')!.textContent).toBe('¤600')
    await press('app-store-month')
    expect(el('app-store-price-cloud-pro')!.textContent).toBe('¤500')
    expect(text()).toContain('at least 24 hours before the period ends')
    expect(text()).toContain('Terms of use')
    expect(text()).toContain('Privacy policy')
    expect(el('app-store-restore')).not.toBeNull()
    expect(el('app-store-manage')).toBeNull()
    expect(el('plan-store')).toBeNull()
    expect(el('plan-cards')).toBeNull()
    expect(text()).not.toMatch(elsewhere)
    // The reference prices are for App Store Connect, never for the screen.
    for (const p of Object.values(APP_STORE_PRICES))
      expect(text()).not.toContain(String(p.month.usd / 100))
  })

  it('leaves out what the App Store does not sell, and says so when it sells nothing', async () => {
    const w = world()
    w.kit.products = w.kit.products.filter((id) => id !== APP_STORE_PRODUCTS['cloud-max'].month)
    await w.show(AccountPlan)
    expect(el('app-store-card-cloud-max')).toBeNull()
    expect(el('app-store-card-cloud-pro')).not.toBeNull()
    await press('app-store-month')
    expect(el('app-store-card-cloud-max')).toBeNull()

    const none = world()
    none.kit.products = []
    mounted.pop()!.unmount()
    await none.show(AccountPlan)
    expect(text()).toContain('The App Store cannot be reached.')
    none.kit.products = [PRO]
    await press('app-store-again')
    expect(el('app-store-card-cloud-pro')).not.toBeNull()
  })

  it('sells Max by the month, also beside the others’ year', async () => {
    const w = world()
    await w.show(AccountPlan)
    const card = () => el('app-store-card-cloud-max')!.textContent!
    expect(el('app-store-year')!.getAttribute('aria-checked')).toBe('true')
    expect(el('app-store-card-cloud-pro')!.textContent).toContain('Billed once a year')
    expect(card()).toContain('a month')
    expect(card()).toContain('Billed monthly')
    expect(card()).not.toContain('Billed once a year')
    const price = el('app-store-price-cloud-max')!.textContent
    await press('app-store-buy-cloud-max')
    expect(w.bridge.buy).toHaveBeenCalledWith(
      APP_STORE_PRODUCTS['cloud-max'].month,
      expect.any(String),
    )
    await press('app-store-month')
    expect(el('app-store-price-cloud-max')!.textContent).toBe(price)
  })

  it('buys nothing where purchases are turned off', async () => {
    const w = world()
    w.kit.allowed = false
    await w.show(AccountPlan)
    expect(el('app-store-note')!.textContent).toContain('Purchases are turned off')
    expect((el('app-store-buy-cloud-pro') as HTMLButtonElement).disabled).toBe(true)
  })

  it('is not there without the server’s yes, on an older server, nor on Android', async () => {
    const closed = { open: false, accountToken: null, blocked: null }
    for (const o of [
      { offer: closed },
      { offer: () => Promise.reject(new CloudError(404, 'missing', '')) },
      { bridge: false },
    ]) {
      const w = world(o)
      const page = await w.show(AccountPlan)
      expect(el('app-store-plans')).toBeNull()
      expect(el('plan-store')!.textContent).toContain('This app does not sell plans or credits')
      page.unmount()
      mounted.pop()
    }
  })

  it('says Shiro Cloud is out of reach, not that nothing is sold, and asks again', async () => {
    vi.useFakeTimers()
    const w = world()
    w.server.down = true
    await w.show(AccountPlan)
    expect(el('app-store-cloud')!.textContent).toContain('Shiro Cloud cannot be reached')
    expect(el('app-store-restore')).not.toBeNull()
    expect(el('plan-store')).toBeNull()
    expect(text()).not.toMatch(/does not sell/)
    // The same in the sheet a stop opens.
    w.ui().plans = {}
    await w.show(PlansSheet)
    expect(text()).not.toMatch(/does not sell/)
    w.ui().plans = null
    await flushPromises()
    // By itself, still online.
    w.server.down = false
    await vi.advanceTimersByTimeAsync(5_000)
    expect(el('app-store-cloud')).toBeNull()
    expect(el('app-store-card-cloud-pro')).not.toBeNull()
  })

  it('reads as loading until Shiro Cloud answers, and asks again on a tap', async () => {
    let answer: (o: AppStoreOffer) => void = () => {}
    const w = world({ offer: () => new Promise((yes) => (answer = yes)) })
    await w.show(AccountPlan)
    expect(el('app-store-plans')!.textContent).toContain('Loading the plans')
    expect(el('plan-store')).toBeNull()
    answer({ open: true, accountToken: TOKEN, blocked: null })
    await flushPromises()
    expect(el('app-store-card-cloud-pro')).not.toBeNull()
    mounted.pop()!.unmount()

    const down = world()
    down.server.down = true
    await down.show(AccountPlan)
    down.server.down = false
    await press('app-store-again')
    expect(el('app-store-card-cloud-pro')).not.toBeNull()
  })

  it('says a plan from elsewhere is managed where it was started, and offers nothing', async () => {
    const w = world({
      plan: 'cloud',
      offer: { open: true, accountToken: TOKEN, blocked: 'plan' },
    })
    await w.show(AccountPlan)
    expect(el('app-store-blocked')!.textContent).toContain('managed where it was started')
    expect(el('app-store-plans')).toBeNull()
    expect(text()).not.toMatch(elsewhere)
  })
})

describe('buying a plan', () => {
  it('carries the account’s token, and finishes only once Shiro Cloud has it', async () => {
    const w = world()
    await w.show(AccountPlan)
    await press('app-store-buy-cloud-pro')
    expect(w.log).toEqual([`buy ${PRO} ${TOKEN}`, `claim ${PRO}|1`, `finish t:${PRO}|1`])
    expect(w.state.account!.plan).toBe('cloud-pro')
    expect(w.checkout().paid).toEqual({ kind: 'plan', plan: 'cloud-pro' })
    expect(w.shop().byApple).toBe(true)
  })

  it('goes back to the plans without a word when the writer closes the sheet', async () => {
    const w = world()
    w.kit.outcome = { state: 'cancelled' }
    await w.show(AccountPlan)
    await press('app-store-buy-cloud-pro')
    expect(el('app-store-note')).toBeNull()
    expect(w.api.claimAppStore).not.toHaveBeenCalled()
  })

  it('waits for an approval, and starts the plan when it is heard', async () => {
    const w = world()
    w.kit.outcome = { state: 'pending' }
    await w.show(AccountPlan)
    await press('app-store-buy-cloud-pro')
    expect(el('app-store-note')!.textContent).toContain('Someone has to approve this purchase')
    w.hear(`${PRO}|approved`)
    await flushPromises()
    expect(w.checkout().paid).toEqual({ kind: 'plan', plan: 'cloud-pro' })
    expect(el('app-store-note')).toBeNull()
  })

  it.each([
    ['offline', 'The App Store could not be reached'],
    ['not_allowed', 'Purchases are turned off'],
    ['unavailable', 'does not offer this plan yet'],
    ['failed', 'did not go through'],
  ] as const)('says why it failed: %s', async (why, says) => {
    const w = world()
    w.kit.outcome = { state: 'failed', why }
    await w.show(AccountPlan)
    await press('app-store-buy-cloud-pro')
    expect(el('app-store-note')!.textContent).toContain(says)
    expect(el('app-store-note')!.getAttribute('role')).toBe('alert')
  })

  it('keeps a paid purchase Shiro Cloud did not hear, unfinished, and tells it when back', async () => {
    const w = world()
    await w.show(AccountPlan)
    w.bridge.buy.mockImplementation(async (id) => {
      w.server.down = true
      return { state: 'paid', signed: `${id}|1` }
    })
    await press('app-store-buy-cloud-pro')
    expect(el('app-store-note')!.textContent).toContain('Apple has your payment')
    expect(w.bridge.finish).not.toHaveBeenCalled()
    w.state.online = false
    await flushPromises()
    w.server.down = false
    w.state.online = true
    await flushPromises()
    expect(w.bridge.finish).toHaveBeenCalledWith(`t:${PRO}|1`)
    expect(w.state.account!.plan).toBe('cloud-pro')
    expect(el('app-store-note')).toBeNull()
  })

  it('opens no sheet while Shiro Cloud cannot be reached', async () => {
    const w = world()
    await w.show(AccountPlan)
    w.server.down = true
    await press('app-store-buy-cloud-pro')
    expect(w.bridge.buy).not.toHaveBeenCalled()
    expect(el('app-store-note')!.textContent).toContain('Shiro Cloud could not be reached')
  })

  it('stops before the sheet when this Apple account pays for another Shiro account', async () => {
    const w = world()
    w.kit.held = [`${PRO}|theirs`]
    w.server.verdict = 'other_account'
    await w.show(AccountPlan)
    await press('app-store-buy-cloud')
    expect(w.bridge.buy).not.toHaveBeenCalled()
    expect(el('app-store-note')!.textContent).toContain('another Shiro account')
    expect(el('app-store-note')!.textContent).toContain('hello@meetshiro.com')
  })

  it('does not buy when a plan was started elsewhere since the screen opened', async () => {
    let blocked: AppStoreOffer['blocked'] = null
    const w = world({ offer: async () => ({ open: true, accountToken: TOKEN, blocked }) })
    await w.show(AccountPlan)
    blocked = 'plan'
    await press('app-store-buy-cloud-pro')
    expect(w.bridge.buy).not.toHaveBeenCalled()
    expect(el('app-store-blocked')).not.toBeNull()
  })

  it('tells Shiro Cloud by itself what it did not hear, while the app stays open', async () => {
    vi.useFakeTimers()
    const w = world()
    await w.show(AccountPlan)
    w.bridge.buy.mockImplementation(async (id) => {
      w.server.down = true
      return { state: 'paid', signed: `${id}|1` }
    })
    await press('app-store-buy-cloud-pro')
    expect(el('app-store-note')!.textContent).toContain('Apple has your payment')
    // Online all along: nothing but the clock says to try again, and less and less often.
    await vi.advanceTimersByTimeAsync(5_000)
    expect(w.api.claimAppStore).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(5_000)
    expect(w.api.claimAppStore).toHaveBeenCalledTimes(2)
    w.server.down = false
    await vi.advanceTimersByTimeAsync(10_000)
    expect(w.api.claimAppStore).toHaveBeenCalledTimes(3)
    expect(w.bridge.finish).toHaveBeenCalledWith(`t:${PRO}|1`)
    expect(w.state.account!.plan).toBe('cloud-pro')
    expect(el('app-store-note')).toBeNull()
    await vi.advanceTimersByTimeAsync(600_000)
    expect(w.api.claimAppStore).toHaveBeenCalledTimes(3)
  })

  it('opens no sheet when another Apple account pays for the plan', async () => {
    const w = world({ plan: 'cloud', billing: appleBill('cloud', { periodEnd: '2099-01-01' }) })
    await w.show(AccountPlan)
    await press('app-store-buy-cloud-pro')
    expect(w.bridge.buy).not.toHaveBeenCalled()
    expect(el('app-store-note')!.textContent).toContain('Another Apple account pays for your plan')
    expect(text()).not.toMatch(elsewhere)
    // This device's own subscription is another one, already over for Shiro Cloud: no better.
    w.kit.held = [`${PRO}|old`]
    w.server.verdict = 'ended'
    await press('app-store-buy-cloud-pro')
    expect(w.bridge.buy).not.toHaveBeenCalled()
  })

  it('opens no sheet while it cannot read who bills the plan', async () => {
    const w = world({ plan: 'cloud', billing: appleBill('cloud', { periodEnd: '2099-01-01' }) })
    await w.show(AccountPlan)
    w.api.billing.mockRejectedValue(new Error('offline'))
    void w.shop().buy('cloud-pro', 'year')
    await flushPromises()
    expect(w.bridge.buy).not.toHaveBeenCalled()
    expect(w.shop().note).toBe('cloudOffline')
  })

  it('sells to an account with no plan and no free AI', async () => {
    const w = world({ freeAi: false })
    await w.show(AccountPlan)
    await press('app-store-buy-cloud-pro')
    expect(w.bridge.buy).toHaveBeenCalledTimes(1)
    expect(w.state.account!.plan).toBe('cloud-pro')
  })

  it.each([true, false])('finds a plan started on another device (free AI: %s)', async (freeAi) => {
    const w = world({ freeAi })
    await w.show(AccountPlan)
    w.server.billing = appleBill('cloud', { periodEnd: '2099-01-01' })
    await press('app-store-buy-cloud-pro')
    expect(w.bridge.buy).not.toHaveBeenCalled()
    expect(el('app-store-note')!.textContent).toContain('Another Apple account')
  })

  it('sells again once the period is over, and to a reviewer on a sandbox plan', async () => {
    const sandbox = { ...appleBill('cloud').apple!, sandbox: true }
    for (const over of [
      { periodEnd: '2020-01-01' },
      { periodEnd: '2099-01-01', apple: sandbox },
    ] satisfies Partial<Billing>[]) {
      const w = world({ plan: 'cloud', billing: appleBill('cloud', over) })
      const page = await w.show(AccountPlan)
      await press('app-store-buy-cloud-pro')
      expect(w.bridge.buy).toHaveBeenCalledTimes(1)
      page.unmount()
      mounted.pop()
    }
  })

  it('says so when Apple took a payment for a plan under the one there is', async () => {
    const w = world({ plan: 'cloud-pro', billing: appleBill('cloud-pro') })
    w.kit.held = [`${PRO}|held`]
    await w.show(AccountPlan)
    w.api.claimAppStore.mockImplementation(async (signed) => ({
      results: signed.map((s) => ({
        transactionId: s,
        verdict: s.endsWith('|held') ? 'active' : 'waiting',
        finish: true,
      })),
      billing: w.server.billing,
    }))
    await press('app-store-buy-cloud-core')
    expect(el('app-store-note')!.textContent).toContain('Apple now bills you for two plans')
    expect(w.bridge.finish).toHaveBeenCalledTimes(2)
  })

  it('leaves a purchase Shiro Cloud refuses unfinished', async () => {
    const w = world()
    w.server.verdict = 'refused'
    await w.show(AccountPlan)
    await press('app-store-buy-cloud-pro')
    expect(w.bridge.finish).not.toHaveBeenCalled()
    expect(el('app-store-note')!.textContent).toContain('could not confirm this purchase')
  })

  it('says a lower plan starts at the renewal, with no thank you', async () => {
    const w = world({ plan: 'cloud-pro', billing: appleBill('cloud-pro') })
    w.kit.held = [`${PRO}|held`]
    await w.show(AccountPlan)
    w.api.claimAppStore.mockImplementation(async (signed) => ({
      results: signed.map((s) => ({ transactionId: s, verdict: 'active', finish: true })),
      billing: (w.server.billing = appleBill('cloud-pro', {
        apple: { ...appleBill('cloud-pro').apple!, next: { plan: 'cloud', interval: 'month' } },
      })),
    }))
    expect((el('app-store-buy-cloud-pro') as HTMLButtonElement).disabled).toBe(true)
    await press('app-store-buy-cloud')
    expect(el('app-store-note')!.textContent).toContain('starts when your plan renews')
    expect(el('plan-apple-next')!.textContent).toContain('Shiro Cloud Plus, billed monthly, starts')
    expect(w.checkout().paid).toBeNull()
  })
})

describe('what the App Store sends by itself', () => {
  it('goes to Shiro Cloud from the start, once signed in, and a renewal says nothing', async () => {
    const w = world({ plan: 'cloud-pro', billing: appleBill('cloud-pro', { interval: 'year' }) })
    const account = w.state.account
    w.state.account = null
    await w.show(PaymentMoments)
    w.hear(`${PRO}|renewal`)
    await flushPromises()
    expect(w.api.claimAppStore).not.toHaveBeenCalled()
    w.state.account = account
    await flushPromises()
    expect(w.log).toEqual([`claim ${PRO}|renewal`, `finish t:${PRO}|renewal`])
    expect(w.checkout().paid).toBeNull()
  })

  it('finishes another account’s transaction without giving this one its plan', async () => {
    const w = world()
    w.server.verdict = 'other_account'
    await w.show(PaymentMoments)
    w.hear(`${PRO}|theirs`)
    await flushPromises()
    expect(w.bridge.finish).toHaveBeenCalledWith(`t:${PRO}|theirs`)
    expect(w.state.account!.plan).toBe('free')
    expect(w.checkout().paid).toBeNull()
  })
})

describe('Restore purchases', () => {
  it.each([
    ['active', 'Your plan is back.'],
    ['ended', 'There is no plan to restore'],
    ['other_account', 'another Shiro account'],
  ] as const)('answers in one line: %s', async (verdict, says) => {
    const w = world()
    w.kit.restored = [`${PRO}|old`]
    w.server.verdict = verdict
    await w.show(AccountPlan)
    await press('app-store-restore')
    expect(el('app-store-note')!.textContent).toContain(says)
    expect(text()).not.toMatch(elsewhere)
  })

  it('says nothing when the password was not given, and so when there is nothing', async () => {
    const w = world()
    w.kit.restored = null
    await w.show(AccountPlan)
    expect(w.bridge.restore).not.toHaveBeenCalled()
    await press('app-store-restore')
    expect(el('app-store-note')).toBeNull()
    w.kit.restored = []
    await press('app-store-restore')
    expect(el('app-store-note')!.textContent).toContain('There is no plan to restore')
  })
})

describe('a plan Apple bills', () => {
  it('in the iOS app, opens Apple’s sheet and reads the billing again after it', async () => {
    const w = world({ plan: 'cloud-pro', billing: appleBill('cloud-pro') })
    await w.show(AccountPlan)
    expect(text()).toContain('Billed by Apple')
    w.server.billing = appleBill('cloud-pro', { cancelAt: END })
    await press('plan-apple-manage')
    expect(w.bridge.manage).toHaveBeenCalledTimes(1)
    expect(el('plan-ends')!.textContent).toContain('Ends January')
  })

  it('on the web and desktop, says who bills it and has none of Stripe’s actions', async () => {
    const w = world({ store: false, plan: 'cloud-pro', billing: appleBill('cloud-pro') })
    await w.show(AccountPlan)
    expect(text()).toContain('Billed by Apple')
    expect(text()).not.toContain('Change plan')
    expect(text()).not.toContain('Manage billing')
    expect(el('plan-end')).toBeNull()
    expect(el('plan-compare')).toBeNull()
    await press('plan-apple-manage')
    expect(w.opened).toEqual([APP_STORE_SUBSCRIPTIONS_URL])
  })

  it('on the web, a subscription waiting behind another plan is said beside that plan', async () => {
    const w = world({
      store: false,
      plan: 'cloud',
      billing: bill('cloud', {
        apple: { ...appleBill('cloud-pro').apple!, role: 'waiting' },
      }),
    })
    await w.show(AccountPlan)
    expect(el('plan-apple-waiting')!.textContent).toContain('Apple also bills you for')
    expect(text()).toContain('Manage billing')
  })

  it('on Android, names who bills it and leads nowhere', async () => {
    const w = world({ bridge: false, plan: 'cloud-pro', billing: appleBill('cloud-pro') })
    await w.show(AccountPlan)
    expect(text()).toContain('Billed by Apple')
    expect(el('plan-apple-manage')).toBeNull()
  })

  it('on the web, the plans sheet leads to Apple, not to checkout', async () => {
    const w = world({ store: false, plan: 'cloud', billing: appleBill('cloud') })
    await w.show(PaymentMoments)
    await w.ai().loadBilling()
    w.ui().plans = {}
    await w.show(PlansSheet)
    expect(text()).toContain('Billed by Apple')
    expect(el('plans-continue')).toBeNull()
    await press('plans-apple')
    expect(w.opened).toEqual([APP_STORE_SUBSCRIPTIONS_URL])
  })

  it('a declined payment is put right with Apple', async () => {
    const w = world({
      plan: 'cloud-pro',
      billing: appleBill('cloud-pro', { status: 'past_due', graceUntil: END }),
    })
    await w.show(PaymentMoments)
    await w.ai().loadBilling()
    await flushPromises()
    const said = w.notices().list.find((x) => x.key === 'pay-declined')!
    expect(said.text).toBe('Your payment did not go through')
    expect(JSON.stringify(said)).not.toMatch(/Stripe|card/)
    said.action!.run()
    await flushPromises()
    expect(w.bridge.manage).toHaveBeenCalled()
  })
})

describe('deleting the account', () => {
  it.each([
    [true, true],
    [false, false],
  ])('says Apple goes on billing while the plan renews: %s', async (renews, says) => {
    const billing = appleBill('cloud', { apple: { ...appleBill('cloud').apple!, renews } })
    const w = world({ plan: 'cloud', billing })
    await w.show(AccountProfile)
    await press('delete-account')
    expect(!!el('delete-apple')).toBe(says)
    if (!says) return
    await press('delete-apple-manage')
    expect(w.bridge.manage).toHaveBeenCalled()
  })
})

describe('out of credits in a store’s app', () => {
  async function stopped(o: World, stop: 'plan' | 'credits') {
    const w = world(o)
    await w.show(CreditCard)
    const ai = w.ai()
    await ai.loadBilling()
    ai.stop = stop
    await flushPromises()
    return w
  }
  const used = { allowance: 1000, used: 1000 }

  it('leads to the plans in the iOS app, and what waited runs once one is bought', async () => {
    const w = await stopped({ billing: bill('free', used) }, 'plan')
    let ran = 0
    w.ai().waitFor({ what: 'question', resume: () => ran++ })
    expect(el('credit-card')!.textContent).not.toMatch(elsewhere)
    await press('credit-go')
    expect(w.ui().plans).not.toBeNull()
    await w.show(PlansSheet)
    // Only plans with more of Shiro's AI than now.
    expect(el('app-store-card-cloud')).not.toBeNull()
    expect(el('app-store-card-cloud-core')).toBeNull()
    expect(text()).not.toMatch(elsewhere)
    // Max leaves no plan above to list: the sheet closes all the same.
    await press('app-store-buy-cloud-max')
    expect(ran).toBe(1)
    expect(w.ui().plans).toBeNull()
  })

  it('offers the plan above, and never a pack of credits', async () => {
    const w = await stopped({ plan: 'cloud', billing: appleBill('cloud', used) }, 'credits')
    expect(text()).toContain('Move to a bigger plan')
    expect(el('credit-tile-pack')).toBeNull()
    expect(text()).not.toMatch(/[Aa]dd (some|credits)/)
    await press('credit-go')
    expect(w.ui().plans).toEqual({ pick: 'cloud-pro' })
  })

  it('offers nothing on Max, on a plan from elsewhere, nor where the app sells none', async () => {
    const max = appleBill('cloud-max', used)
    const blocked: AppStoreOffer = { open: true, accountToken: TOKEN, blocked: 'plan' }
    for (const o of [
      { plan: 'cloud-max', billing: max },
      { plan: 'cloud', billing: bill('cloud', used), offer: blocked },
      { plan: 'cloud', billing: bill('cloud', used), bridge: false },
    ] satisfies World[]) {
      await stopped(o, 'credits')
      expect(el('credit-card')!.textContent).toContain('They come back on')
      expect(el('credit-go')).toBeNull()
      expect(el('credit-card')!.textContent).not.toMatch(/plan|[Aa]dd/)
      mounted.pop()!.unmount()
    }
  })

  it('keeps extra credits bought elsewhere out of the iOS app, and offers them on the web', async () => {
    const billing = appleBill('cloud', { ...used, credits: 12_345 })
    const w = await stopped({ plan: 'cloud', billing }, 'credits')
    // No question about credits this app does not spend: the renewal and the plan above instead.
    expect(el('credit-card')!.textContent).toContain('Move to a bigger plan')
    expect(text()).not.toMatch(/extra credits|12,345/)
    expect(w.ai().extraCredits).toBe(0)
    mounted.pop()!.unmount()
    for (const page of [AccountUsage, AccountPlan]) {
      const p = world({ plan: 'cloud', billing })
      await p.show(page)
      expect(el('credits-tile')).toBeNull()
      expect(text()).not.toMatch(/[Ee]xtra credits|12,345/)
      mounted.pop()!.unmount()
    }
    for (const o of [{ store: false }, { bridge: false }] satisfies World[]) {
      const other = await stopped({ ...o, plan: 'cloud', billing }, 'credits')
      expect(other.ai().extraCredits).toBe(12_345)
      expect(el('credit-card')!.textContent).toContain('12,345 extra credits')
      mounted.pop()!.unmount()
    }
  })

  it('on the web, a plan Apple bills is offered credits, not a switch', async () => {
    await stopped({ store: false, plan: 'cloud', billing: appleBill('cloud', used) }, 'credits')
    expect(el('credit-tile-pack')).not.toBeNull()
    expect(el('credit-tile-plan')).toBeNull()
  })
})

describe('texts a store’s app that sells nothing keeps to itself', () => {
  const near = { allowance: 1000, used: 1000 }
  it('Usage names no plan, card or receipt to have', async () => {
    const w = world({ bridge: false, billing: bill('free') })
    await w.show(AccountUsage)
    expect(el('free-ai-covers')!.textContent).not.toContain('Shiro Cloud')
    expect(text()).not.toMatch(/receipts/)
    mounted.pop()!.unmount()
    const paid = world({ bridge: false, plan: 'cloud', billing: bill('cloud', near) })
    await paid.show(AccountUsage)
    expect(text()).toContain('waits until they renew')
    expect(text()).not.toMatch(/bigger plan|add credits/)
    mounted.pop()!.unmount()
    const core = world({ bridge: false, plan: 'cloud-core', freeAi: false })
    await core.show(AccountUsage)
    expect(el('no-hosted-ai')).not.toBeNull()
    expect(el('usage-see-plans')).toBeNull()
  })

  it('Usage names the bigger plan where the iOS app sells it', async () => {
    const w = world({ plan: 'cloud', billing: appleBill('cloud', near) })
    await w.show(AccountUsage)
    expect(text()).toContain('move to a bigger plan')
    expect(text()).not.toMatch(/add credits|Buy more/)
  })

  it('Courses say what they are, not how to buy them, in every store’s app', async () => {
    const edition = { title: 'The story course', lessons: [{ id: 'l1', seconds: 60 }] }
    const listing = {
      course: { id: 'c1', unlockedBy: ['deck-story'], editions: { en: edition } },
      held: null,
      prices: null,
    } as unknown as CourseListing
    for (const [store, says] of [
      [true, false],
      [false, true],
    ] as const) {
      const w = world({ store })
      const page = await w.show(CoursesView)
      expect(page.text().includes('buy it on its own')).toBe(says)
      page.unmount()
      mounted.pop()
      const card = await w.show(CourseCard, { listing })
      expect(card.text()).toContain('The story course')
      expect(card.find('.chip').exists()).toBe(says)
      card.unmount()
      mounted.pop()
    }
  })

  it('a plan is offered on the web and where the iOS app sells, and nowhere else', async () => {
    // What version history, review links, pictures, co-authors and webhooks ask before they name one.
    const none: AppStoreOffer = { open: false, accountToken: null, blocked: null }
    const gift: AppStoreOffer = { open: true, accountToken: TOKEN, blocked: 'gift' }
    for (const [o, yes] of [
      [{ store: false }, true],
      [{}, true],
      [{ offer: none }, false],
      [{ offer: gift }, false],
      [{ bridge: false }, false],
    ] as [World, boolean][]) {
      const w = world(o)
      const page = await w.show(PaymentMoments)
      expect(w.shop().offersPlans).toBe(yes)
      page.unmount()
      mounted.pop()
    }
  })

  it('Notifications name no other company’s receipts', async () => {
    const w = world({ bridge: false })
    await w.show(NotificationsPage)
    expect(text()).not.toContain('Stripe')
  })
})

it('reads the same in French, with nowhere else to buy', async () => {
  const w = world({ locale: 'fr' })
  await w.show(AccountPlan)
  expect(text()).toContain('Restaurer les achats')
  expect(text()).not.toMatch(elsewhere)
})
