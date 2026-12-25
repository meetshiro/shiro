import { applyCloudLineup, cloudLineup } from '@shiro/ai'
import type { Account, Plan } from '@shiro/core'
import { createPinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createApp, reactive } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey } from '../src/backend/types'
import type { Cloud } from '../src/cloud/cloud'
import { useAiStore } from '../src/stores/ai'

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

/** A signed-in writer on `plan` with an Anthropic key; the Cloud API is never reached. */
async function writer(
  plan: Plan,
  lineup?: unknown,
  opts: { signedOut?: boolean; offlineMode?: boolean } = {},
) {
  const state = reactive({
    account: opts.signedOut ? null : account(plan),
    offlineMode: !!opts.offlineMode,
  }) as { account: Account | null; offlineMode: boolean }
  const asked = { lineup: 0 }
  const cloud = {
    state,
    get signedIn() {
      return !!state.account
    },
    get reachable() {
      return !state.offlineMode
    },
    token: 'tok',
    api: {
      base: 'https://api.test',
      billing: async () => null,
      aiLineup: async () => {
        asked.lineup++
        return lineup ?? Promise.reject(new Error('offline'))
      },
    },
  } as unknown as Cloud
  const backend = Object.assign(new MemoryBackend({}), { cloud })
  const app = createApp({})
  app.provide(BackendKey, backend)
  app.use(createPinia())
  const ai = app.runWithContext(() => useAiStore())
  await ai.setKey('anthropic', 'sk-ant-test')
  ai.found = {
    ...ai.found,
    anthropic: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'].map((id) => ({
      id,
      name: id,
    })),
  }
  return Object.assign(ai, {
    signIn: () => (state.account = account(plan)),
    setOffline: (on: boolean) => (state.offlineMode = on),
    asked,
  })
}

const cloud = (modelId: string) => ({ route: 'cloud', provider: 'shiro', modelId }) as const
const key = (modelId: string) => ({ route: 'key', provider: 'anthropic', modelId }) as const

const shipped = cloudLineup()

describe('AI setups (docs/ai/setups.md)', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => void applyCloudLineup(shipped))

  it('starts on Balanced: the everyday model writes and answers', async () => {
    const ai = await writer('cloud')
    expect(ai.activeSetup?.id).toBe('balanced')
    expect(ai.refFor('chat')).toEqual(cloud('claude-sonnet-5-5'))
  })

  it('writes and answers with the strongest model on Best, small jobs stay small', async () => {
    const ai = await writer('cloud')
    ai.lastSetup = 'best'
    expect(ai.activeSetup?.id).toBe('best')
    expect(ai.refFor('chat')).toEqual(cloud('claude-opus-5-5'))
    expect(ai.refFor('chat-edits')).toEqual(cloud('claude-opus-5-5'))
    expect(ai.refFor('titles')).toEqual(cloud('gpt-6-luna'))
  })

  it('makes the chat’s pick the setup’s for writing and answering, with Undo', async () => {
    const ai = await writer('cloud')
    const undo = ai.chatPick(key('claude-opus-5-5'))
    expect(ai.refFor('chat')).toEqual(key('claude-opus-5-5'))
    expect(ai.refFor('chat-edits')).toEqual(key('claude-opus-5-5'))
    expect(ai.categoryChain('write', 'best')[0]).toEqual(cloud('claude-opus-5-5'))
    undo!()
    expect(ai.refFor('chat')).toEqual(cloud('claude-sonnet-5-5'))
  })

  it('runs nothing off this computer for a book on Local, even as a fallback', async () => {
    const ai = await writer('cloud')
    ai.project = { kind: 'local' }
    expect(ai.chainFor('chat')).toEqual([])
    expect(ai.canRun('chat', cloud('claude-sonnet-5-5'))).toBe(false)
    expect(ai.chatPick(cloud('claude-sonnet-5-5'))).toBeNull()
  })

  it('edits one setup without touching the others, and resets it', async () => {
    const ai = await writer('cloud')
    ai.setChain('ask', [key('claude-haiku-5-5')], 'best')
    expect(ai.categoryChain('ask', 'best')).toEqual([key('claude-haiku-5-5')])
    expect(ai.categoryChain('ask', 'balanced')[0]).toEqual(cloud('claude-sonnet-5-5'))
    ai.resetSetup('best')
    expect(ai.isBuilt('ask', 'best')).toBe(true)
  })

  it('names, copies and deletes the writer’s own setups', async () => {
    const ai = await writer('cloud')
    const id = ai.addSetup('best', 'Thriller drafts')
    expect(ai.setupOf(id)).toMatchObject({ kind: 'best', name: 'Thriller drafts' })
    ai.lastSetup = id
    await ai.removeSetup(id, 'balanced')
    expect(ai.setupOf(id)).toBeNull()
    expect(ai.lastSetup).toBe('balanced')
  })

  it('starts a series’ next book on the setup of the book before, without making it the last pick', async () => {
    const ai = await writer('cloud')
    await ai.notedNewBook('b1', 'best')
    expect(ai.lastSetup).toBe('best')
    await ai.notedNewBook('b2', 'local', false)
    expect(ai.lastSetup).toBe('best')
    expect(ai.booksOn('local')).toBe(1)
  })

  it('keeps setups across a restart', async () => {
    const ai = await writer('cloud')
    ai.addSetup('local', 'Ghostwriting')
    await Promise.resolve()
    const again = await writer('cloud')
    expect(again.setups.map((s) => s.name ?? s.id)).toContain('Ghostwriting')
  })

  it('moves untouched setups to the model Shiro Cloud announces, without an app update', async () => {
    const opus = shipped.models.find((m) => m.id === 'claude-opus-5-5')!
    const ai = await writer('cloud', {
      ...shipped,
      defaults: { ...shipped.defaults, max: 'claude-opus-6' },
      models: [...shipped.models, { ...opus, id: 'claude-opus-6', name: 'Claude Opus 6' }],
    })
    await new Promise((r) => setTimeout(r, 0))
    expect(ai.lineupVersion).toBe(1)
    ai.lastSetup = 'best'
    expect(ai.refFor('chat')).toEqual(cloud('claude-opus-6'))
    ai.lastSetup = 'balanced'
    expect(ai.refFor('chat')).toEqual(cloud('claude-sonnet-5-5'))
  })

  it('asks Shiro Cloud for its lineup only once the writer is signed in', async () => {
    const ai = await writer('cloud', shipped, { signedOut: true })
    await new Promise((r) => setTimeout(r, 0))
    // Signed out, the app asks no Shiro host anything (privacy.spec.ts).
    expect(ai.asked.lineup).toBe(0)
    ai.signIn()
    await new Promise((r) => setTimeout(r, 0))
    expect(ai.asked.lineup).toBe(1)
  })

  it('asks for the lineup only while Shiro may be reached, and again once Offline mode ends', async () => {
    const ai = await writer('cloud', shipped, { offlineMode: true })
    await new Promise((r) => setTimeout(r, 0))
    expect(ai.asked.lineup).toBe(0)
    ai.setOffline(false)
    await new Promise((r) => setTimeout(r, 0))
    expect(ai.asked.lineup).toBe(1)
  })
})
