import { Vault, World } from '@shiro/core'
import { createPinia } from 'pinia'
import { createApp } from 'vue'
import { describe, expect, it } from 'vitest'
import { BackendKey } from '../src/backend/types'
import { MemoryBackend } from '../src/backend/memory'
import { useLibraryStore } from '../src/stores/library'
import { useWorkspaceStore } from '../src/stores/workspace'

// Search across projects from Home (docs/search/projects.md 4.3).

async function setup() {
  const backend = new MemoryBackend({ projects: {} })
  const app = createApp({})
  app.provide(BackendKey, backend)
  app.use(createPinia())
  const workspace = app.runWithContext(() => useWorkspaceStore())
  const library = app.runWithContext(() => useLibraryStore())
  let opened = 0
  const fs = backend.fs.bind(backend)
  backend.fs = async (id: string) => {
    opened++
    return fs(id)
  }
  const make = async (title: string, text: string, entry?: string) => {
    const id = (await backend.create({ title, type: 'novel', language: 'en', storage: 'local' }))!
    const f = await fs(id)
    const v = await Vault.open(f)
    const sc = await v.createScene(v.manuscript.id, 'Arrival')
    await v.saveScene(sc.id, text)
    if (entry) await (await World.open(f, 'World')).create('character', entry, {})
    return { id, scene: sc.id }
  }
  return { backend, workspace, library, make, opened: () => opened }
}

describe('the library', () => {
  it('finds the words in every book, in Home’s order, with the entry that names them', async () => {
    const { workspace, library, make } = await setup()
    const a = await make('The Tide Keepers', 'The innkeeper set down two cups.')
    const b = await make('Winter Road', 'No inn on the road.', 'The innkeeper')
    await workspace.refresh()
    const r = await library.search({ query: 'innkeeper' })
    const by = Object.fromEntries(
      r.books.map((x) => [x.id, x.hits.map((h) => `${h.kind}:${h.id}`)]),
    )
    expect(by[a.id]).toEqual([`scene:${a.scene}`])
    expect(by[b.id]).toEqual([expect.stringMatching(/^entry:/)])
    expect(r.skipped).toEqual([])
  })

  it('keeps opened books for the session, and opens a changed one again', async () => {
    const { workspace, library, make, opened } = await setup()
    await make('The Tide Keepers', 'The innkeeper set down two cups.')
    await workspace.refresh()
    await library.search({ query: 'innkeeper' })
    const first = opened()
    await library.search({ query: 'cups' })
    expect(opened()).toBe(first)
    library.forget()
    await library.search({ query: 'cups' })
    expect(opened()).toBeGreaterThan(first)
  })

  it('searches the open book as it is now, not as it was saved', async () => {
    const { workspace, library, make } = await setup()
    const a = await make('The Tide Keepers', 'The innkeeper set down two cups.')
    await workspace.refresh()
    await workspace.open(a.id)
    // Typed, not yet read back from the files.
    await workspace.vault!.saveScene(a.scene, 'The ferryman waited.')
    const r = await library.search({ query: 'ferryman' })
    expect(r.books.find((x) => x.id === a.id)!.hits.map((h) => h.id)).toEqual([a.scene])
  })

  it('narrows to the books asked for, and stops when cancelled', async () => {
    const { workspace, library, make } = await setup()
    const a = await make('The Tide Keepers', 'The innkeeper.')
    const b = await make('Winter Road', 'The innkeeper again.')
    await workspace.refresh()
    const only = await library.search({ query: 'innkeeper', projects: [b.id] })
    expect(only.books.map((x) => x.id)).toEqual([b.id])
    const ctl = new AbortController()
    ctl.abort()
    const none = await library.search({ query: 'innkeeper' }, { signal: ctl.signal })
    expect(none.books).toEqual([])
    expect(none.skipped.map((s) => s.why)).toEqual(['cancelled', 'cancelled'])
    expect(none.skipped.map((s) => s.id).sort()).toEqual([a.id, b.id].sort())
  })

  it('counts what is left in each book', async () => {
    const { backend, workspace, library, make } = await setup()
    const a = await make('The Tide Keepers', 'The room is TK.')
    const b = await make('Winter Road', 'Done.')
    const v = await Vault.open(await backend.fs(b.id))
    await v.updateMeta(b.scene, { status: 'Final' })
    await workspace.refresh()
    const r = await library.unfinished()
    // A new scene is To do: unfinished until it is Final.
    expect(r.books.map((x) => [x.id, x.tk, x.scenes.length])).toEqual([[a.id, 1, 1]])
  })
})
