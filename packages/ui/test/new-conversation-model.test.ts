import { createPinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import { createApp } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey, type Backend } from '../src/backend/types'
import { useShiroStore } from '../src/stores/shiro'
import { useWorkspaceStore } from '../src/stores/workspace'

async function open() {
  const backend = new MemoryBackend({
    P: {
      '.shiro/project.json': JSON.stringify({
        id: 'P',
        title: 'Salt',
        type: 'novel',
        language: 'en',
        schema: 1,
      }),
    },
  })
  const app = createApp({})
  app.provide(BackendKey, backend as unknown as Backend)
  app.use(createPinia())
  return app.runWithContext(async () => {
    expect(await useWorkspaceStore().open('P')).toBe(true)
    return useShiroStore()
  })
}

const opus = { route: 'key', provider: 'anthropic', modelId: 'claude-opus-5-5' } as const
const haiku = { route: 'key', provider: 'anthropic', modelId: 'claude-haiku-5-5' } as const

describe('a new conversation', () => {
  it('keeps the model the writer picked', async () => {
    const shiro = await open()
    shiro.setModel(opus)
    shiro.startNew()
    expect(shiro.conv.model).toEqual(opus)
    expect(shiro.conv.turns).toEqual([])
  })

  it('starts on the Chat default when nothing was picked', async () => {
    const shiro = await open()
    shiro.startNew()
    expect(shiro.conv.model).toBeNull()
  })

  it('gives back the model Max only lent', async () => {
    const shiro = await open()
    shiro.setModel(haiku)
    shiro.maxWith(opus)
    shiro.startNew()
    expect(shiro.conv.model).toEqual(haiku)
    expect(shiro.conv.beforeMax).toBeUndefined()
  })

  it('keeps the mode the writer last chose, but never starts in Max by itself', async () => {
    const shiro = await open()
    shiro.setMode('auto')
    shiro.startNew()
    expect(shiro.conv.mode).toBe('auto')
    shiro.setModel(opus)
    shiro.setMode('max')
    shiro.startNew()
    expect(shiro.conv.mode).toBe('auto')
  })
})
