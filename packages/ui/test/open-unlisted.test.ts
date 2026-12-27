import { createPinia, setActivePinia } from 'pinia'
import { expect, it } from 'vitest'
import { createApp } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey } from '../src/backend/types'
import { createShiroI18n } from '../src/i18n'
import { useWorkspaceStore } from '../src/stores/workspace'

// A book opened before the list knows it (just signed in, or made on another device since the
// list was read): the list is read once more, instead of sending the writer Home.

function setup() {
  localStorage.clear()
  const backend = new MemoryBackend({
    p1: {
      '.shiro/project.json': JSON.stringify({ id: 'p1', title: 'Salt', language: 'en', schema: 1 }),
    },
  })
  const all = backend.list.bind(backend)
  let reads = 0
  // The first reading comes before the book is there.
  backend.list = async () => (++reads === 1 ? [] : all())
  const app = createApp({})
  app.provide(BackendKey, backend)
  const pinia = createPinia()
  app.use(pinia)
  app.use(createShiroI18n('en'))
  setActivePinia(pinia)
  return { workspace: app.runWithContext(() => useWorkspaceStore()), reads: () => reads }
}

it('opens a book its list does not have yet', async () => {
  const { workspace } = setup()
  await workspace.refresh()
  expect(workspace.projects).toEqual([])
  expect(await workspace.open('p1')).toBe(true)
  expect(workspace.current?.title).toBe('Salt')
})

it('asks once more, no longer, for a book that does not exist', async () => {
  const { workspace, reads } = setup()
  await workspace.refresh()
  expect(await workspace.open('gone')).toBe(false)
  expect(reads()).toBe(2)
})
