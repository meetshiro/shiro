import {
  AiError,
  applyCloudLineup,
  cloudLineup,
  COVER_MODEL,
  FREE_CLOUD_MODELS,
  type Fallback,
} from '@shiro/ai'
import { FREE_ALLOWANCE, PLANS, type Account, type Billing, type Plan } from '@shiro/core'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createApp, reactive } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey } from '../src/backend/types'
import type { Cloud } from '../src/cloud/cloud'
import CreditCard from '../src/components/shell/CreditCard.vue'
import { useFallbackLine } from '../src/composables/useFallbackLine'
import { createShiroI18n } from '../src/i18n'
import { useAiStore } from '../src/stores/ai'
import { useAttentionStore } from '../src/stores/attention'
import { useMediaStore } from '../src/stores/media'
import { useShiroStore } from '../src/stores/shiro'
import { useUiStore } from '../src/stores/ui'

// The free allowance (docs/ai/payers.md): hosted text on every one of Shiro's models, Max
// included, for an account whose plan has no hosted AI, when Shiro Cloud says so
// (`Account.freeAi`). Pictures and shorts come with a plan.

/** What an older Shiro Cloud runs on the free allowance: the everyday and fast models only. */
const shipped = cloudLineup()
const OLD_FREE = ['claude-sonnet-5-5', 'claude-haiku-5-5', 'gpt-6-luna']
const olderServer = () => applyCloudLineup({ ...shipped, free: OLD_FREE })
afterEach(() => {
  applyCloudLineup(shipped)
})

const account = (plan: Plan, freeAi?: boolean): Account => ({
  id: 'u1',
  email: 'ines@example.com',
  name: 'Ines',
  newsletter: 'off',
  locale: 'en',
  plan,
  storage: { used: 0, limit: 1e9 },
  createdAt: '2026-11-01T00:00:00Z',
  ...(freeAi === undefined ? {} : { freeAi }),
})

// The month renews ahead of the clock: a read from before `renewsAt` says nothing about the
// allowance (`allowanceIsUsed`), so a fixed date makes these tests fail once it has passed.
const today = new Date()
const RENEWS = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 1)).toISOString()
const bill = (plan: Plan, used: number, over: Partial<Billing> = {}): Billing => ({
  plan,
  interval: null,
  status: 'none',
  allowance: FREE_ALLOWANCE,
  used,
  // Left from an older plan: not spent without a plan with hosted AI.
  credits: 300,
  fairUse: { limit: 0, used: 0 },
  renewsAt: RENEWS,
  currency: null,
  gift: null,
  ...over,
})

/**
 * A signed-in writer. `used` is what Shiro Cloud's billing answers; `reply` is what its AI proxy
 * answers a call with (a 402 `plan` stop unless given).
 */
function writer(
  plan: Plan,
  freeAi?: boolean,
  o: {
    used?: number
    locked?: boolean
    reply?: () => Response
    ready?: boolean
    /** Another device showed the ready card while this one asked. */
    elsewhere?: boolean
    /** More of what Shiro Cloud's billing answers (the period, last month's use). */
    billing?: Partial<Billing>
  } = {},
) {
  const state = reactive({ account: account(plan, freeAi), offlineMode: false, locked: !!o.locked })
  const asked = {
    billing: 0,
    ready: 0,
    said: 0,
    refill: [] as string[],
    ai: [] as { task: string | null; model: string }[],
  }
  const cloud = {
    state,
    token: 'tok',
    reconnect: async () => false,
    updateAccount: async (patch: Partial<Account>) => {
      if (patch.freeAiSaid) asked.said++
      if (patch.refillSaid) asked.refill.push(patch.refillSaid)
      state.account = { ...state.account, ...patch }
      return state.account
    },
    api: {
      base: 'https://api.test',
      billing: async () => {
        asked.billing++
        return bill(plan, o.used ?? 0, o.billing)
      },
      freeReady: async () => {
        asked.ready++
        if (o.elsewhere) state.account = { ...state.account, freeAiSaid: true }
        return { ready: !!o.ready }
      },
    },
  } as unknown as Cloud
  const fetch = (async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { model?: string }
    asked.ai.push({
      task: new Headers(init?.headers).get('x-shiro-task'),
      model: body.model ?? '',
    })
    return (
      o.reply?.() ??
      new Response(JSON.stringify({ error: { message: 'No', code: 'plan' } }), {
        status: 402,
        headers: { 'content-type': 'application/json' },
      })
    )
  }) as typeof globalThis.fetch
  const backend = Object.assign(new MemoryBackend({}), { cloud, fetch })
  const pinia = createPinia()
  const app = createApp({})
  app.provide(BackendKey, backend)
  app.use(pinia)
  return {
    ai: app.runWithContext(() => useAiStore()),
    media: app.runWithContext(() => useMediaStore()),
    state,
    asked,
    backend,
    pinia,
    app,
  }
}

/** The same writer with an Anthropic key, so a chain has somewhere to go after Shiro. */
async function withKey(...args: Parameters<typeof writer>) {
  const w = writer(...args)
  await w.ai.setKey('anthropic', 'sk-ant-test')
  w.ai.found = {
    ...w.ai.found,
    anthropic: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'].map((id) => ({
      id,
      name: id,
    })),
  }
  return w
}

const shiro = (modelId: string) => ({ route: 'cloud', provider: 'shiro', modelId }) as const
const key = (modelId: string) => ({ route: 'key', provider: 'anthropic', modelId }) as const
const SONNET = shiro('claude-sonnet-5-5')
const OPUS = shiro('claude-opus-5-5')
const shiroModels = (ai: ReturnType<typeof useAiStore>) =>
  ai.choices.filter((c) => c.ref.provider === 'shiro').map((c) => c.ref.modelId)

async function drain(stream: AsyncIterable<unknown>) {
  try {
    for await (const _ of stream) void _
  } catch (e) {
    return e
  }
  return null
}
const ask = { model: 'claude-sonnet-5-5', system: [], messages: [] }

describe('the free allowance', () => {
  beforeEach(() => localStorage.clear())

  it('gives a free account every one of Shiro’s models', () => {
    const { ai } = writer('free', true)
    expect(ai.freeAi).toBe(true)
    expect(ai.hostedAi).toBe(true)
    // Not a plan: review links, Send to Kindle, credit packs, images and shorts stay as they were.
    expect(ai.hasCloud).toBe(false)
    expect(ai.paidAi).toBe(false)
    expect(shiroModels(ai).sort()).toEqual([...FREE_CLOUD_MODELS].sort())
    expect(shiroModels(ai)).toContain('claude-opus-5-5')
    expect(shiroModels(ai)).toContain('claude-fable-5-2')
    expect(ai.ready(OPUS)).toBe(true)
    expect(ai.connected('shiro')).toBe(true)
    expect(ai.refFor('chat')).toEqual(SONNET)
    expect(ai.refFor('titles')).toEqual(shiro('gpt-6-luna'))
  })

  it('gives Core the same, next to what its plan has', () => {
    const { ai } = writer('cloud-core', true)
    expect(ai.hasCloud).toBe(true)
    expect(ai.paidAi).toBe(false)
    expect(ai.freeAi).toBe(true)
    expect(shiroModels(ai).sort()).toEqual([...FREE_CLOUD_MODELS].sort())
  })

  it('gives nothing when Shiro Cloud does not say so: an older server, an account ruled out', async () => {
    for (const freeAi of [undefined, false]) {
      const { ai, asked } = writer('free', freeAi)
      expect(ai.freeAi).toBe(false)
      expect(ai.hostedAi).toBe(false)
      expect(shiroModels(ai)).toEqual([])
      expect(ai.refFor('chat')).toBeNull()
      expect(await ai.loadBilling()).toBeNull()
      expect(asked.billing).toBe(0)
    }
  })

  it('is not a second allowance on a plan with hosted AI', () => {
    const { ai } = writer('cloud', true)
    expect(ai.freeAi).toBe(false)
    expect(ai.paidAi).toBe(true)
    expect(shiroModels(ai)).toContain('claude-opus-5-5')
  })

  it('stops with the session: offline mode, or signed out', () => {
    const { ai, state } = writer('free', true)
    state.offlineMode = true
    expect(ai.freeAi).toBe(false)
    expect(shiroModels(ai)).toEqual([])
    state.offlineMode = false
    state.account = null as unknown as Account
    expect(ai.freeAi).toBe(false)
  })

  it('keeps its models listed while the keychain is locked', () => {
    const { ai } = writer('free', true, { locked: true })
    expect(ai.freeAi).toBe(false)
    expect(ai.lockedHosted).toBe(true)
    expect(shiroModels(ai).sort()).toEqual([...FREE_CLOUD_MODELS].sort())
    // Without the allowance there is nothing to keep listed.
    expect(writer('free', undefined, { locked: true }).ai.lockedHosted).toBe(false)
  })

  it('loads billing for an account on the free allowance', async () => {
    for (const plan of ['free', 'cloud-core'] as const) {
      const { ai, asked } = writer(plan, true, { used: 120 })
      const b = await ai.loadBilling()
      expect(asked.billing).toBe(1)
      expect(b).toMatchObject({ allowance: FREE_ALLOWANCE, used: 120 })
      expect(ai.billing).toEqual(b)
    }
  })

  it('goes to the writer’s key once the free credits are used', async () => {
    const { ai } = await withKey('free', true, { used: FREE_ALLOWANCE })
    expect((await ai.handle('chat', SONNET))?.route).toBe('cloud')
    await ai.loadBilling()
    const h = await ai.handle('chat', SONNET, undefined, 'run-1')
    expect(h).toMatchObject({ route: 'key', id: 'claude-sonnet-5-5' })
    expect(ai.fellBack['run-1']).toMatchObject({ why: 'credits', from: SONNET })
    expect(ai.stop).toBeNull()
  })

  it('shows the chat’s error instead of a fallback Shiro built', async () => {
    // Billing not read yet: the chat asks Shiro, which stops. The key is not tried.
    const { ai, asked } = await withKey('free', true, { used: FREE_ALLOWANCE })
    const h = await ai.handle('chat', SONNET, undefined, 'run-1')
    expect(h).toMatchObject({ route: 'cloud', id: 'claude-sonnet-5-5' })
    expect(await drain(h!.adapter.stream(ask))).toMatchObject({ kind: 'plan' })
    expect(asked.ai).toEqual([{ task: 'chat', model: 'claude-sonnet-5-5' }])
    expect(ai.fellBack['run-1']).toBeUndefined()
    await flushPromises()
    expect(ai.stop).toBe('plan')
    // The edits the chat writes do the same; other actions still move on.
    for (const [use, calls] of [
      ['chat-edits', 1],
      ['translate', 2],
    ] as const) {
      const w = await withKey('free', true, { used: FREE_ALLOWANCE })
      const h = await w.ai.handle(use, SONNET, undefined, 'run-2')
      await drain(h!.adapter.stream(ask))
      expect(w.asked.ai).toHaveLength(calls)
      if (calls > 1)
        expect(w.ai.fellBack['run-2']).toMatchObject({ from: SONNET, to: key('claude-sonnet-5-5') })
    }
  })

  it('hands the chat’s call to a fallback the writer chose', async () => {
    const { ai, asked } = await withKey('free', true, { used: FREE_ALLOWANCE })
    ai.setChain('ask', [SONNET, key('claude-sonnet-5-5')])
    const h = await ai.handle('chat', null, undefined, 'run-1')
    expect(h).toMatchObject({ route: 'cloud', id: 'claude-sonnet-5-5' })
    await drain(h!.adapter.stream(ask))
    expect(asked.ai).toHaveLength(2)
    expect(ai.fellBack['run-1']).toMatchObject({ from: SONNET, to: key('claude-sonnet-5-5') })
  })

  it('runs Max on Shiro', async () => {
    const { ai } = writer('free', true)
    expect(await ai.handle('chat', SONNET, 'max')).toMatchObject({ route: 'cloud' })
    expect(ai.stop).toBeNull()
  })

  it('never sends a model outside the free list an older server runs', async () => {
    olderServer()
    const alone = writer('free', true)
    expect(alone.ai.ready(OPUS)).toBe(false)
    // The chain Shiro builds behind it holds the nearest free model, which answers.
    expect(await alone.ai.handle('chat', OPUS, undefined, 'run-1')).toMatchObject({
      route: 'cloud',
      id: 'claude-sonnet-5-5',
    })
    expect(alone.ai.fellBack['run-1']).toEqual({ from: OPUS, to: SONNET, why: 'plan' })
    expect(alone.ai.stop).toBeNull()
    // A chain the writer made of it alone has nowhere to go: the card says a plan has it.
    alone.ai.setChain('ask', [OPUS])
    expect(await alone.ai.handle('chat')).toBeNull()
    expect(alone.ai.stop).toBe('plan')
    expect(alone.ai.stopNeedsPlan).toBe(true)
    expect(alone.asked.ai).toEqual([])

    const { ai } = await withKey('free', true)
    ai.setChain('ask', [OPUS, key('claude-opus-5-5')])
    // What the writer sees as the chat's model is the one that will answer.
    expect(ai.refFor('chat')).toEqual(key('claude-opus-5-5'))
    expect(await ai.handle('chat', null, undefined, 'run-1')).toMatchObject({ route: 'key' })
    expect(ai.fellBack['run-1']).toMatchObject({ from: OPUS, why: 'plan' })
    expect(ai.stop).toBeNull()
  })

  it('builds chains from the free models only', async () => {
    olderServer()
    const { ai } = await withKey('free', true)
    ai.setLead('write', key('claude-opus-5-5'))
    // On a plan the fallback is the same model on Shiro; here it is the nearest free one.
    expect(ai.categoryChain('write')).toEqual([key('claude-opus-5-5'), SONNET])
  })

  it('keeps every picture model but FLUX.2 klein, and shorts, with the plans that have hosted AI', async () => {
    for (const plan of ['free', 'cloud-core'] as const) {
      const { ai, media } = writer(plan, true)
      expect(media.choices('image').map((c) => c.model.id)).toEqual([COVER_MODEL])
      expect(media.choices('video')).toEqual([])
      expect(await ai.mediaRunner('shiro')).not.toBeNull()
      expect(ai.stop).toBeNull()
    }
    // With no free allowance either, nothing runs on Shiro Cloud.
    const { ai, media } = writer('free', false)
    expect(media.choices('image')).toEqual([])
    expect(await ai.mediaRunner('shiro')).toBeNull()
  })

  it('raises no card for the cover ideas, which nobody pressed for', async () => {
    const { ai } = writer('free', true, { used: FREE_ALLOWANCE })
    const h = await ai.handle('cover-ideas', SONNET)
    expect(await drain(h!.adapter.stream(ask))).toMatchObject({ kind: 'plan' })
    await flushPromises()
    expect(ai.stop).toBeNull()
  })

  it('shows Shiro Cloud’s stop once the count is read again', async () => {
    const { ai, asked } = writer('free', true, { used: FREE_ALLOWANCE })
    const h = await ai.handle('chat', SONNET)
    expect(await drain(h!.adapter.stream(ask))).toMatchObject({ kind: 'plan' })
    expect(asked.ai).toEqual([{ task: 'chat', model: 'claude-sonnet-5-5' }])
    await flushPromises()
    expect(ai.stop).toBe('plan')
    expect(ai.stopNeedsPlan).toBe(false)
    expect(ai.billing).toMatchObject({ used: FREE_ALLOWANCE })
  })
})

describe('the credit card on the free allowance', () => {
  beforeEach(() => localStorage.clear())

  async function card(
    w: ReturnType<typeof writer>,
    locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en',
  ) {
    const c = mount(CreditCard, {
      global: {
        plugins: [w.pinia, createShiroI18n(locale)],
        provide: { [BackendKey]: w.backend },
      },
    })
    await flushPromises()
    return c
  }
  const date = (locale: string) =>
    new Intl.DateTimeFormat(locale, { month: 'long', day: 'numeric' }).format(new Date(RENEWS))
  const buttons = (c: Awaited<ReturnType<typeof card>>) => c.findAll('button').map((b) => b.text())

  it('tells today’s pause for everyone from a month that is used', async () => {
    // 40 of 500 used: by the count alone this would read "not enough left for this".
    const w = writer('free', true, { used: 40 })
    await w.ai.loadBilling()
    w.ai.stop = 'plan'
    w.ai.stopReason = 'day'
    const c = await card(w)
    expect(c.find('#credit-title').text()).toBe('Free credits are paused until tomorrow')
    expect(c.find('[data-testid="credit-text-day"]').text()).toBe(
      `Today’s free credits are used up for everyone, and yours are untouched: ${FREE_ALLOWANCE - 40} left this month. They work again tomorrow, or Shiro Cloud Plus gives you ${PLANS.cloud.allowance.toLocaleString('en')} credits a month of your own.`,
    )
    // Shiro Cloud's word wins over the count: a month it calls used is used.
    w.ai.stopReason = 'used'
    await flushPromises()
    expect(c.find('#credit-title').text()).toBe('This month’s free credits are used')
  })

  it('says the month’s free credits are used, when they come back and what a plan gives', async () => {
    const w = writer('free', true, { used: FREE_ALLOWANCE })
    await w.ai.loadBilling()
    w.ai.stop = 'plan'
    const c = await card(w)
    expect(c.find('#credit-title').text()).toBe('This month’s free credits are used')
    expect(c.find('[data-testid="credit-text-used"]').text()).toBe(
      `They come back on ${date('en')}. Shiro Cloud Plus gives you ${PLANS.cloud.allowance.toLocaleString('en')} credits a month, with pictures and shorts.`,
    )
    // Not now, borderless, then the way on. No own key on this card.
    expect(buttons(c)).toEqual(['Not now', 'Upgrade now'])
  })

  it('says so when too few are left for this request', async () => {
    const w = writer('cloud-core', true, { used: FREE_ALLOWANCE - 40 })
    await w.ai.loadBilling()
    w.ai.stop = 'plan'
    const c = await card(w)
    expect(c.find('#credit-title').text()).toBe('Not enough credits for this one')
    // Away from the chat, a tooltip: what is missing in a line, what is left on the gauge, in
    // credits, never in words.
    expect(c.find('[data-testid="credit-text-short"]').text()).toBe(
      'What’s left this month isn’t enough to run it.',
    )
    expect(c.find('[data-testid="credit-gauge"]').text()).toContain('40 of 500 credits left')
    expect(c.text()).not.toMatch(/words left/)
  })

  it('offers the request on the lighter model, which runs it instead of the one stopped', async () => {
    const w = writer('cloud-core', true, { used: FREE_ALLOWANCE - 40 })
    await w.ai.loadBilling()
    let resumed = 0
    let lighter = 0
    w.ai.waitFor({
      what: 'action',
      label: 'Continue',
      resume: () => resumed++,
      lighter: { model: 'Claude Haiku 5.5', run: () => lighter++ },
    })
    w.ai.stop = 'plan'
    const c = await card(w)
    expect(c.find('[data-testid="credit-asked"]').text()).toContain('Continue')
    const tryIt = c.find('[data-testid="credit-try-lighter"]')
    expect(tryIt.text()).toBe('Try with Claude Haiku 5.5')
    await tryIt.trigger('click')
    await flushPromises()
    expect([lighter, resumed]).toEqual([1, 0])
    expect(c.find('[data-testid="credit-card"]').exists()).toBe(false)
  })

  it('stands under the question in the chat, with one way on: the upgrade', async () => {
    const w = writer('cloud-core', true, { used: FREE_ALLOWANCE - 40 })
    await w.ai.loadBilling()
    const shiro = w.app.runWithContext(() => useShiroStore())
    shiro.focus = { view: 'write', scene: 's1' }
    let resumed = 0
    w.ai.waitFor({ what: 'question', turn: 't1', resume: () => resumed++ })
    // The reply that waits is on screen in the chat.
    const slot = document.createElement('div')
    document.body.append(slot)
    w.ai.creditSlot = slot
    w.ai.stop = 'plan'
    const c = await card(w)
    expect(c.find('[data-testid="credit-card"]').exists()).toBe(false)
    const inChat = slot.querySelector('[data-testid="credit-card"]')
    expect(inChat?.classList.contains('inline')).toBe(true)
    expect(inChat?.querySelector('#credit-title')?.textContent).toBe(
      'Not enough credits for this one',
    )
    expect(inChat?.querySelector('[data-testid="credit-text-short"]')?.textContent?.trim()).toBe(
      `This request needs more than the 40 credits left this month. Upgrade to Shiro Cloud Plus and it runs right away, with ${PLANS.cloud.allowance.toLocaleString('en')} credits every month.`,
    )
    expect(inChat?.querySelector('[data-testid="credit-meter"]')).not.toBeNull()
    // The text says it runs once they upgrade: no second line about waiting, no other way on.
    expect(inChat?.querySelector('.waits')).toBeNull()
    expect([...inChat!.querySelectorAll('button')].map((b) => b.textContent?.trim())).toEqual([
      'Not now',
      'Upgrade to Plus',
    ])
    inChat?.querySelector<HTMLButtonElement>('[data-testid="credit-go"]')?.click()
    await flushPromises()
    expect(w.app.runWithContext(() => useUiStore()).plans).toEqual({ pick: 'cloud' })
    expect(shiro.conv.viewOff).toBeFalsy()
    expect(resumed).toBe(0)
    c.unmount()
    slot.remove()
  })

  it('folds into the waiting line in the chat, not a pill in the corner', async () => {
    const w = writer('cloud-core', true, { used: FREE_ALLOWANCE - 40 })
    await w.ai.loadBilling()
    w.ai.waitFor({ what: 'question', turn: 't1', resume: () => {} })
    w.ai.creditSlot = document.createElement('div')
    w.ai.stop = 'plan'
    const c = await card(w)
    w.ai.notNow()
    await flushPromises()
    expect(w.ai.folded).toBe('plan')
    expect(c.find('[data-testid="credit-folded"]').exists()).toBe(false)
    // The chat closed: the pill in the corner opens it again.
    w.ai.creditSlot = null
    await flushPromises()
    expect(c.find('[data-testid="credit-folded"]').exists()).toBe(true)
  })

  it('is a tooltip in the bottom right for a question whose chat is closed', async () => {
    const w = writer('cloud-core', true, { used: FREE_ALLOWANCE - 40 })
    await w.ai.loadBilling()
    w.ai.waitFor({ what: 'question', turn: 't1', resume: () => {} })
    w.ai.stop = 'plan'
    const c = await card(w)
    const tip = c.find('[data-testid="credit-card"]')
    expect(tip.exists()).toBe(true)
    expect(tip.classes()).toContain('tip')
    expect(tip.classes()).not.toContain('inline')
    expect(c.find('[data-testid="credit-asked"]').text()).toContain('Your question')
    // A question has no lighter model to offer here.
    expect(c.find('[data-testid="credit-try-lighter"]').exists()).toBe(false)
    expect(c.find('[data-testid="credit-meter"]').exists()).toBe(true)
  })

  it('offers FLUX.2 klein pictures, and says the other models and shorts come with a plan', async () => {
    const w = writer('free', true, { used: 10 })
    await w.ai.loadBilling()
    // Klein alone runs on Shiro Cloud, for pictures and covers; no shorts at all.
    expect(w.media.choices('image').map((c) => [c.model.id, c.route])).toEqual([
      [COVER_MODEL, 'shiro'],
    ])
    expect(w.media.coverChoice()?.model.id).toBe(COVER_MODEL)
    expect(w.media.choices('video')).toEqual([])
    expect(await w.ai.mediaRunner('shiro')).not.toBeNull()
    // Shiro Cloud refuses any other model with `plan`, reason `model`.
    w.ai.noteStop(new AiError('no', 'plan', 'model'))
    const c = await card(w, 'fr')
    expect(c.find('#credit-title').text()).toBe('Inclus avec Shiro Cloud')
    expect(c.find('[data-testid="credit-text-more"]').text()).toContain(
      'et les images avec FLUX.2 klein. Les autres modèles d’images et les vidéos courtes commencent avec Shiro Cloud Plus.',
    )
  })

  it('offers no credits for background work paused on the free allowance', async () => {
    const w = writer('free', true, { used: FREE_ALLOWANCE })
    await w.ai.loadBilling()
    w.ai.stop = 'paused'
    const c = await card(w)
    expect(c.find('#credit-title').text()).toBe(`Background work waits until ${date('en')}`)
    expect(c.find('[data-testid="use-credits"]').exists()).toBe(false)
    expect(buttons(c)).toEqual(['Not now', 'Upgrade now'])
  })

  it('offers Plus to Core when the account has no free allowance', async () => {
    const w = writer('cloud-core')
    expect(await w.ai.handle('chat', SONNET)).toBeNull()
    const c = await card(w)
    expect(c.find('#credit-title').text()).toBe('Shiro’s AI comes with Shiro Cloud Plus')
    expect(c.find('[data-testid="credit-go"]').text()).toBe('Switch to Shiro Cloud Plus')
  })

  it('says once that the free AI is ready, when Shiro Cloud says it is', async () => {
    const w = writer('free', true, { ready: true })
    const c = await card(w)
    expect(w.asked.ready).toBe(1)
    expect(c.find('#credit-title').text()).toBe('Your free AI is ready')
    expect(c.find('[data-testid="credit-text-ready"]').text()).toBe(
      `${FREE_ALLOWANCE} credits this month. More come every month, the next on ${date('en')}.`,
    )
    expect(buttons(c)).toEqual(['Not now', 'Open Ask Shiro'])
    await c.find('[data-testid="credit-open-chat"]').trigger('click')
    expect(c.find('[data-testid="credit-card"]').exists()).toBe(false)
    // Never again for this account.
    const again = await card(writer('free', true, { ready: true }))
    expect(again.find('[data-testid="credit-card"]').exists()).toBe(false)
  })

  it('says it once even when the card is left alone, as after a reload', async () => {
    const first = await card(writer('free', true, { ready: true }))
    expect(first.find('[data-testid="credit-card"]').exists()).toBe(true)
    // No button pressed: the app is reloaded with the card still up.
    const again = await card(writer('free', true, { ready: true }))
    expect(again.find('[data-testid="credit-card"]').exists()).toBe(false)
  })

  it('notes it on the account the moment it shows, and stays up meanwhile', async () => {
    const w = writer('free', true, { ready: true })
    const c = await card(w)
    expect(c.find('[data-testid="credit-card"]').exists()).toBe(true)
    expect(w.asked.said).toBe(1)
    expect(w.state.account.freeAiSaid).toBe(true)
  })

  it('says nothing on another device once the account noted it', async () => {
    const w = writer('free', true, { ready: true })
    w.state.account = { ...w.state.account, freeAiSaid: true }
    const c = await card(w)
    expect(c.find('[data-testid="credit-card"]').exists()).toBe(false)
    expect(w.asked.ready).toBe(0)
  })

  it('says nothing when the fresh account says another device showed it', async () => {
    // The account read from this device's cache knew nothing; the fresh one comes back noted
    // while Shiro Cloud is asked whether the allowance is ready.
    const w = writer('free', true, { ready: true, elsewhere: true })
    const c = await card(w)
    expect(w.asked.ready).toBe(1)
    expect(c.find('[data-testid="credit-card"]').exists()).toBe(false)
    expect(w.asked.said).toBe(0)
  })

  it('says nothing when the checks held it back, AI is off or some was used', async () => {
    const held = writer('free', true, { ready: false })
    expect((await card(held)).find('[data-testid="credit-card"]').exists()).toBe(false)
    const used = writer('free', true, { ready: true, used: 30 })
    expect((await card(used)).find('[data-testid="credit-card"]').exists()).toBe(false)
    const off = writer('free', true, { ready: true })
    off.ai.off = true
    expect((await card(off)).find('[data-testid="credit-card"]').exists()).toBe(false)
    expect(off.asked.ready).toBe(0)
  })

  const PERIOD = '2026-11-01T00:00:00.000Z'
  const back = (over: Partial<Billing> = {}) => ({ periodStart: PERIOD, lastUsed: 120, ...over })

  it('says the credits are back, once a month, to a writer who used some last month', async () => {
    const w = writer('free', true, { billing: back() })
    const c = await card(w)
    expect(c.find('#credit-title').text()).toBe('Your credits are back')
    expect(c.find('[data-testid="credit-text-refilled"]').text()).toBe(
      `${FREE_ALLOWANCE} credits for this month. The next ones come on ${date('en')}.`,
    )
    expect(buttons(c)).toEqual(['Not now', 'Open Ask Shiro'])
    // Noted on the account the moment it shows, and it stays up meanwhile.
    expect(w.asked.refill).toEqual([PERIOD])
    expect(w.state.account.refillSaid).toBe(PERIOD)
    await c.find('[data-testid="credit-open-chat"]').trigger('click')
    expect(c.find('[data-testid="credit-card"]').exists()).toBe(false)
    // Not again this month, on this device or any other.
    const again = await card(writer('free', true, { billing: back() }))
    expect(again.find('[data-testid="credit-card"]').exists()).toBe(false)
    localStorage.clear()
    const other = writer('free', true, { billing: back() })
    other.state.account = { ...other.state.account, refillSaid: PERIOD }
    expect((await card(other)).find('[data-testid="credit-card"]').exists()).toBe(false)
    // The next month it does.
    const next = await card(
      writer('free', true, { billing: back({ periodStart: '2026-12-01T00:00:00.000Z' }) }),
    )
    expect(next.find('#credit-title').text()).toBe('Your credits are back')
  })

  it('says nothing on a first month, to a writer who used none, or once some is used', async () => {
    for (const billing of [
      back({ lastUsed: null }),
      back({ lastUsed: 0 }),
      back({ lastUsed: undefined }),
      back({ periodStart: null }),
    ]) {
      const c = await card(writer('free', true, { billing }))
      expect(c.find('[data-testid="credit-card"]').exists(), JSON.stringify(billing)).toBe(false)
    }
    const used = await card(writer('free', true, { used: 10, billing: back() }))
    expect(used.find('[data-testid="credit-card"]').exists()).toBe(false)
    const off = writer('free', true, { billing: back() })
    off.ai.off = true
    expect((await card(off)).find('[data-testid="credit-card"]').exists()).toBe(false)
  })

  it('waits while another moment is up, then comes', async () => {
    const w = writer('free', true, { billing: back() })
    const attention = w.app.runWithContext(() => useAttentionStore())
    attention.claim('notice-1', 'moment')
    const c = await card(w)
    expect(c.find('[data-testid="credit-card"]').exists()).toBe(false)
    expect(w.asked.refill).toEqual([])
    attention.release('notice-1')
    await flushPromises()
    expect(c.find('#credit-title').text()).toBe('Your credits are back')
    // Once up, a later moment does not take it away.
    attention.claim('notice-2', 'moment')
    await flushPromises()
    expect(c.find('[data-testid="credit-card"]').exists()).toBe(true)
  })

  it('folds into a pill with Not now while a question waits, and opens again', async () => {
    const w = writer('free', true, { used: FREE_ALLOWANCE })
    await w.ai.loadBilling()
    let ran = 0
    w.ai.waitFor({ what: 'question', resume: () => ran++ })
    w.ai.stop = 'plan'
    const c = await card(w)
    // The tooltip says it waits at its top, and how in the state's tooltip.
    const asked = c.find('[data-testid="credit-asked"]')
    expect(asked.text()).toContain('Waiting')
    expect(asked.find('.state').attributes('title')).toBe(
      'Your question waits and runs as soon as you go on.',
    )
    await c.find('[data-testid="credit-not-now"]').trigger('click')
    expect(c.find('[data-testid="credit-card"]').exists()).toBe(false)
    expect(c.find('[data-testid="credit-folded"]').text()).toBe('Waiting for credits')
    await c.find('[data-testid="credit-folded"]').trigger('click')
    expect(c.find('[data-testid="credit-card"]').exists()).toBe(true)
    expect(ran).toBe(0)
  })
})

describe('the line under a reply that moved on from the free allowance', () => {
  function line(f: Fallback, locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en') {
    const w = writer('free', true)
    let say!: ReturnType<typeof useFallbackLine>
    mount(
      { setup: () => ((say = useFallbackLine()), () => null) },
      {
        global: {
          plugins: [w.pinia, createShiroI18n(locale)],
          provide: { [BackendKey]: w.backend },
        },
      },
    )
    return say(f)
  }

  it('names Max, or the model, as what a plan has', () => {
    olderServer()
    expect(line({ from: SONNET, to: key('claude-sonnet-5-5'), why: 'plan' })).toBe(
      'Ran on Claude Sonnet 5.5 · your Anthropic (Claude) key. Max on Shiro comes with a Shiro Cloud plan.',
    )
    expect(line({ from: OPUS, to: key('claude-opus-5-5'), why: 'plan' })).toBe(
      'Ran on Claude Opus 5.5 · your Anthropic (Claude) key. Claude Opus 5.5 on Shiro comes with a Shiro Cloud plan.',
    )
    expect(line({ from: OPUS, to: key('claude-opus-5-5'), why: 'plan' }, 'fr')).toBe(
      'Fait avec Claude Opus 5.5 · votre clé Anthropic (Claude). Claude Opus 5.5 sur Shiro : avec un forfait Shiro Cloud.',
    )
  })
})

// Past a plan's month there is no lighter model to fall back on (retired 2026-12-05): the card
// pushes a pack and the next plan, and names the writer's own key as the quiet third way.
describe('the credit card past a plan’s month', () => {
  beforeEach(() => localStorage.clear())

  const paid = (plan: 'cloud' | 'cloud-max', billing: Partial<Billing> = {}) =>
    writer(plan, undefined, {
      used: PLANS[plan].allowance,
      billing: {
        plan,
        interval: 'month',
        status: 'active',
        allowance: PLANS[plan].allowance,
        credits: 0,
        ...billing,
      },
    })
  async function card(w: ReturnType<typeof writer>) {
    await w.ai.loadBilling()
    w.ai.stop = 'credits'
    const c = mount(CreditCard, {
      global: {
        plugins: [w.pinia, createShiroI18n('en')],
        provide: { [BackendKey]: w.backend },
      },
    })
    await flushPromises()
    return c
  }

  it('offers credits and the next plan, then the writer’s own key, and never a lighter model', async () => {
    const c = await card(paid('cloud'))
    expect(c.find('#credit-title').text()).toBe('This month’s credits are used')
    expect(c.find('[data-testid="credit-text-out"]').text()).toMatch(
      /^Add credits or move to a bigger plan to keep going now\. Yours come back on /,
    )
    // The pack first, the next plan beside it, even the first month the writer runs out.
    expect(c.find('[data-testid="credit-tile-pack"]').attributes('aria-checked')).toBe('true')
    expect(c.find('[data-testid="credit-tile-plan"]').text()).toContain('Move to Shiro Cloud Pro')
    expect(c.find('[data-testid="credit-own-key"]').text()).toBe('Or use your own API key')
    expect(c.text()).not.toMatch(/lighter/i)
  })

  it('picks the next plan first when the writer ran out last month too', async () => {
    const c = await card(paid('cloud', { wall: 'last' }))
    expect(c.find('[data-testid="credit-tile-plan"]').attributes('aria-checked')).toBe('true')
    expect(c.find('[data-testid="credit-go"]').text()).toBe('Move to Shiro Cloud Pro')
  })

  it('offers credits alone on Max, which has no plan above it', async () => {
    const c = await card(paid('cloud-max'))
    expect(c.find('[data-testid="credit-text-out"]').text()).toMatch(
      /^Add credits to keep going now\. Yours come back on /,
    )
    expect(c.find('[data-testid="credit-tile-plan"]').exists()).toBe(false)
    expect(c.find('[data-testid="credit-own-key"]').exists()).toBe(true)
  })
})
