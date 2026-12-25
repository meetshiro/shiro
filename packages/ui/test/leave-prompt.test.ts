import { MemoryFs, Vault } from '@shiro/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSceneSession } from '../src/composables/useSceneSession'
import { useScenesSession } from '../src/composables/useScenesSession'

// Closing the tab right after typing asked "Leave site? Changes you made may not be saved" in a
// cloud book, where the words were already in the shared document and its device copy.

async function vault() {
  return Vault.open(
    new MemoryFs({
      '.shiro/project.json': JSON.stringify({
        id: 'P',
        title: 'T',
        type: 'novel',
        language: 'en',
        schema: 1,
      }),
      'Manuscript/01 One/01 Scene.md': '---\nid: S1\ntype: scene\n---\n\nFirst words.\n',
    }),
  )
}

/** Whether closing the page now makes the browser ask first. */
function asks() {
  const e = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(e)
  return e.defaultPrevented
}

const live = { has: () => true, body: () => null, text: () => null }

describe('closing the page', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('asks nothing right after typing in a live scene', async () => {
    const v = await vault()
    const s = useSceneSession(() => v, { live })
    await s.load('S1')
    s.change('Words typed just before closing.')
    expect(asks()).toBe(false)
    await s.flush()
  })

  it('asks nothing right after typing in a live scene of the continuous view', async () => {
    const v = await vault()
    const s = useScenesSession(() => v, { live })
    await s.load(['S1'])
    s.change('S1', 'Words typed just before closing.')
    expect(asks()).toBe(false)
    await s.flush()
  })

  it('asks while a scene that is not live has text not saved yet', async () => {
    const v = await vault()
    const s = useSceneSession(() => v)
    await s.load('S1')
    s.change('Words only the editor holds.')
    expect(asks()).toBe(true)
    await s.flush()
    expect(asks()).toBe(false)
  })
})
