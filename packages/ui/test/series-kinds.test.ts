import { createCustomKind, readCustomKinds, Vault } from '@shiro/core'
import { createPinia } from 'pinia'
import { createApp } from 'vue'
import { describe, expect, it } from 'vitest'
import { BackendKey } from '../src/backend/types'
import { MemoryBackend } from '../src/backend/memory'
import { useWorkspaceStore } from '../src/stores/workspace'

// A book's custom kinds (`.shiro/kinds`) belong to its World: when the book becomes book 1 of a
// series, they go up with the World, and the series' books see them.

async function setup() {
  const backend = new MemoryBackend({ projects: {} })
  const app = createApp({})
  app.provide(BackendKey, backend)
  app.use(createPinia())
  const workspace = app.runWithContext(() => useWorkspaceStore())
  const id = (await backend.create({ title: 'Low Water', type: 'novel', language: 'en' }))!
  return { backend, workspace, id }
}

describe('custom kinds in a series', () => {
  it('go up to the series with the World when a book starts one', async () => {
    const { backend, workspace, id } = await setup()
    await createCustomKind(await backend.fs(id), 'Faction', { icon: 'flag' })
    await workspace.refresh()
    await workspace.open(id)
    expect(workspace.customKinds.map((k) => k.name)).toEqual(['Faction'])

    await workspace.startSeries('The Tide Keepers')
    const series = (await backend.groups(workspace.currentId!))[0]!
    expect((await readCustomKinds(series.fs)).map((k) => [k.name, k.icon])).toEqual([
      ['Faction', 'flag'],
    ])
    expect(await readCustomKinds(await backend.fs(workspace.currentId!))).toEqual([])
    expect(workspace.customKinds.map((k) => k.name)).toEqual(['Faction'])
  })

  it('come back for a series made before they moved with it', async () => {
    const { backend, workspace, id } = await setup()
    // The series is made the old way: the kinds stay behind in the book.
    const kept = await readCustomKinds(await backend.fs(id))
    expect(kept).toEqual([])
    await backend.startSeries(id, 'The Tide Keepers')
    const book = await backend.fs(id)
    await createCustomKind(book, 'Faction')
    const series = (await backend.groups(id))[0]!
    await createCustomKind(series.fs, 'Ship')
    await workspace.refresh()
    await workspace.open(id)
    expect(workspace.customKinds.map((k) => k.name).sort()).toEqual(['Faction', 'Ship'])
    expect((await readCustomKinds(series.fs)).map((k) => k.name).sort()).toEqual([
      'Faction',
      'Ship',
    ])
    expect(await readCustomKinds(book)).toEqual([])
    expect((await Vault.open(book)).project.title).toBe('Low Water')
  })
})
