import { createPinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import { createApp } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey } from '../src/backend/types'
import { useAiStore } from '../src/stores/ai'

// What the writer asked waits while Shiro Cloud stops it (AI upgrade, pick 1A), and runs by itself
// once they go on: credits allowed, a payment. Not now folds it away.
function store() {
  const app = createApp({})
  app.provide(BackendKey, new MemoryBackend({}))
  app.use(createPinia())
  return app.runWithContext(() => useAiStore())
}

describe('a request that waits for credits', () => {
  it('runs once the writer uses their extra credits, and only once', () => {
    const ai = store()
    let ran = 0
    ai.waitFor({ what: 'question', turn: 't1', resume: () => ran++ })
    ai.stop = 'credits'
    ai.useCredits()
    expect(ran).toBe(1)
    expect(ai.creditsOk).toBe(true)
    expect(ai.stop).toBeNull()
    expect(ai.waiting).toBeNull()
    ai.resume()
    expect(ran).toBe(1)
  })

  it('folds with Not now while something waits, and opens again on the same stop', () => {
    const ai = store()
    ai.waitFor({ what: 'question', resume: () => undefined })
    ai.stop = 'plan'
    ai.notNow()
    expect(ai.stop).toBeNull()
    expect(ai.folded).toBe('plan')
    ai.unfold()
    expect(ai.stop).toBe('plan')
    expect(ai.folded).toBeNull()
  })

  it('closes the card without folding when nothing waits', () => {
    const ai = store()
    ai.stop = 'paused'
    ai.notNow()
    expect(ai.stop).toBeNull()
    expect(ai.folded).toBeNull()
  })
})
