import { createPinia, setActivePinia } from 'pinia'
import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, markRaw } from 'vue'
import { createAppI18n } from '../src/i18n/messages'
import { BackendKey, type Backend } from '../src/backend/types'
import { useSprintStore } from '../src/stores/sprint'
import { useWorkspaceStore } from '../src/stores/workspace'
import type { Vault } from '@shiro/core'

// A sprint started from an iPhone widget, taken over by the page as the app opens.

function open() {
  let sprint!: ReturnType<typeof useSprintStore>
  const pinia = createPinia()
  setActivePinia(pinia)
  mount(
    defineComponent({
      setup() {
        const workspace = useWorkspaceStore()
        workspace.vault = markRaw({
          project: { id: 'b1', title: 'Book', language: 'en' },
          words: 0,
          readSprints: async () => [],
          dayStats: async () => ({}),
          changes: { on: () => () => {} },
        }) as unknown as Vault
        workspace.currentId = 'b1'
        sprint = useSprintStore()
        return () => h('div')
      },
    }),
    {
      global: {
        plugins: [pinia, createAppI18n('en')],
        provide: { [BackendKey as symbol]: {} as Backend },
      },
    },
  )
  return sprint
}

describe('a sprint started from a widget', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.useRealTimers()
  })

  it('goes on with the time it has left, from when it started', async () => {
    const sprint = open()
    const at = Date.now() - 5 * 60_000
    await sprint.pickUp(at, at + 25 * 60_000)
    expect(sprint.run).toMatchObject({
      project: 'b1',
      at: new Date(at).toISOString(),
      length: 25 * 60_000,
      endsAt: at + 25 * 60_000,
    })
    expect(Math.round(sprint.left / 60_000)).toBe(20)
    await sprint.pickUp(Date.now(), Date.now() + 60_000)
    expect(sprint.run!.length).toBe(25 * 60_000)
  })

  it('is left alone once its time is up', async () => {
    const sprint = open()
    await sprint.pickUp(Date.now() - 60_000, Date.now() - 1)
    expect(sprint.run).toBeNull()
  })
})
