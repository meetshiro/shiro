import { PLANS, type Account, type Plan } from '@shiro/core'
import { createPinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { createApp, reactive } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey } from '../src/backend/types'
import type { Cloud } from '../src/cloud/cloud'
import { useAiStore } from '../src/stores/ai'
import { useMediaStore } from '../src/stores/media'

const account = (plan: Plan): Account => ({
  id: 'u1',
  email: 'ines@example.com',
  name: 'Ines',
  newsletter: 'off',
  locale: 'en',
  plan,
  storage: { used: 0, limit: 20e9 },
  createdAt: '2026-11-01T00:00:00Z',
})

/** A signed-in writer on `plan`; the Cloud API is never reached. */
function signedIn(plan: Plan) {
  const state = reactive({ account: account(plan), offlineMode: false })
  const cloud = {
    state,
    token: 'tok',
    api: { base: 'https://api.test', billing: async () => null },
  } as unknown as Cloud
  const backend = Object.assign(new MemoryBackend({}), { cloud })
  const app = createApp({})
  app.provide(BackendKey, backend)
  app.use(createPinia())
  return {
    ai: app.runWithContext(() => useAiStore()),
    media: app.runWithContext(() => useMediaStore()),
    state,
  }
}

const SONNET = { route: 'cloud', provider: 'shiro', modelId: 'claude-sonnet-5-5' } as const

describe('Shiro Cloud Core', () => {
  beforeEach(() => localStorage.clear())

  it('costs $9 a month or $84 a year and has no hosted AI', () => {
    expect(PLANS['cloud-core']).toEqual({
      month: 900,
      year: 8400,
      allowance: 0,
      hostedAi: false,
      storage: 20e9,
    })
    expect(Object.values(PLANS).filter((p) => p.hostedAi)).toHaveLength(3)
  })

  it('keeps the paid features but offers no hosted model', async () => {
    const { ai, media } = signedIn('cloud-core')
    expect(ai.hasCloud).toBe(true)
    expect(ai.hostedAi).toBe(false)
    expect(ai.connected('shiro')).toBe(false)
    expect(ai.choices.some((c) => c.ref.provider === 'shiro')).toBe(false)
    // Images and shorts run on Cloud only with hosted AI: none are offered here.
    expect(media.choices('image')).toEqual([])
    expect(media.choices('video')).toEqual([])
    // Nothing chosen does not fall back on Shiro Cloud's default model.
    expect(ai.refFor('chat')).toBeNull()
  })

  it('shows the stop card when a Shiro Cloud model is still chosen', async () => {
    const { ai } = signedIn('cloud-core')
    expect(await ai.handle('chat', SONNET)).toBeNull()
    expect(ai.stop).toBe('plan')
    ai.stop = null
    expect(await ai.mediaRunner('shiro')).toBeNull()
    expect(ai.stop).toBe('plan')
  })

  it('gets hosted AI back on a switch to Shiro Cloud', async () => {
    const { ai, state } = signedIn('cloud-core')
    state.account = account('cloud')
    expect(ai.hostedAi).toBe(true)
    expect(ai.choices.some((c) => c.ref.provider === 'shiro')).toBe(true)
    expect(ai.refFor('chat')).toMatchObject({ provider: 'shiro' })
    expect(await ai.handle('chat', SONNET)).not.toBeNull()
    expect(ai.stop).toBeNull()
  })

  it('runs Shiro’s six image and short models on Cloud with hosted AI', () => {
    const { media, state } = signedIn('cloud-core')
    state.account = account('cloud')
    expect(media.choices('image').map((c) => c.model.id)).toEqual([
      'prunaai/p-image',
      'black-forest-labs/flux-2-klein-9b',
      'bytedance/seedream-5-pro',
      'openai/gpt-image-2.6-flare',
    ])
    expect(media.choices('video').map((c) => c.route)).toEqual(['shiro', 'shiro'])
  })
})
