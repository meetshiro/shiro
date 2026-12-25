import { readingId, Vault, World, type MemoryFs } from '@shiro/core'
import { createPinia } from 'pinia'
import { createApp } from 'vue'
import { describe, expect, it } from 'vitest'
import { BackendKey } from '../src/backend/types'
import { MemoryBackend } from '../src/backend/memory'
import { useWorkspaceStore } from '../src/stores/workspace'

// Home's Make a series and Add to a series (docs/series/joining-books.md).

async function setup() {
  const backend = new MemoryBackend({ projects: {} })
  const app = createApp({})
  app.provide(BackendKey, backend)
  app.use(createPinia())
  const workspace = app.runWithContext(() => useWorkspaceStore())
  const make = async (title: string, cast: Record<string, Record<string, unknown>> = {}) => {
    const id = (await backend.create({ title, type: 'novel', language: 'en', storage: 'local' }))!
    const fs = await backend.fs(id)
    const v = await Vault.open(fs)
    const ch = await v.createFolder(v.manuscript.id, 'Chapter 1')
    const sc = await v.createScene(ch.id, 'Arrival')
    await v.saveScene(sc.id, `The first line of ${title}.`)
    const w = await World.open(fs, 'World')
    const ids: Record<string, string> = {}
    for (const [name, data] of Object.entries(cast))
      ids[name] = (await w.create('character', name, data)).id
    return { id, ids, fs }
  }
  return { backend, workspace, make }
}

const titles = (backend: MemoryBackend, id: string) =>
  backend.groups(id).then((g) => g[0]?.members.map((m) => m.title))

describe('joining books into a series', () => {
  it('makes a series in click order, merging the same entries and pointing the ledger at them', async () => {
    const { backend, workspace, make } = await setup()
    const a = await make('The Long Shift', { Mara: { age: 27 } })
    const b = await make('Low Water', { Mara: { age: 29 }, Wren: {} })
    // A reading of the book that joins second, about its own Mara.
    const reading = {
      by: 'shiro/cast',
      subject: `entry:${a.ids.Mara}`,
      key: 'mood',
      value: 'calm',
      quote: 'x',
    }
    await a.fs.write(
      '.shiro/ledger/s1.json',
      JSON.stringify({
        v: 1,
        scope: 's1',
        readings: [{ ...reading, id: readingId(reading), state: 'rejected' }],
      }),
    )
    await workspace.refresh()
    // Clicked Low Water first.
    const books = [{ id: b.id }, { id: a.id }]
    const preview = await workspace.previewJoin({ name: 'Harbour Lights' }, books)
    expect(preview.map((p) => [p.title, p.number])).toEqual([['The Long Shift', 2]])
    expect(preview[0]!.plan.roots[0]!.pairs.map((p) => p.into.name)).toEqual(['Mara'])
    // The preview wrote nothing.
    expect(await backend.groups(b.id)).toEqual([])

    const steps: number[] = []
    const failed = await workspace.joinSeries({ name: 'Harbour Lights' }, books, (d) =>
      steps.push(d),
    )
    expect(failed).toEqual([])
    expect(steps).toEqual([1, 2])
    expect(await titles(backend, b.id)).toEqual(['Low Water', 'The Long Shift'])
    const [series] = await backend.groups(a.id)
    const w = await World.open(series!.fs, 'World')
    expect(w.list().map((e) => e.name)).toEqual(['Mara', 'Wren'])
    expect(w.get(b.ids.Mara!)!.data.age).toEqual({ 1: 29, 2: 27 })
    // The second book's World left it; its ledger now speaks of the series' Mara.
    expect(await (a.fs as MemoryFs).exists('World/Characters/Mara.md')).toBe(false)
    const ledger = JSON.parse(await a.fs.read('.shiro/ledger/s1.json'))
    const moved = { ...reading, subject: `entry:${b.ids.Mara}` }
    expect(ledger.readings[0]).toMatchObject({
      subject: moved.subject,
      id: readingId(moved),
      state: 'rejected',
    })
    const summary = workspace.projects.find((p) => p.id === a.id)!
    expect(summary.series).toMatchObject({ name: 'Harbour Lights', index: 2, total: 2 })
  })

  it('adds books at the end of a series, keeping one apart when asked', async () => {
    const { backend, workspace, make } = await setup()
    const a = await make('Book One', { Mara: {} })
    const b = await make('Book Two', { Mara: { role: 'Keeper' } })
    await workspace.refresh()
    await workspace.joinSeries({ name: 'Tides' }, [{ id: a.id }])
    await workspace.refresh()
    const preview = await workspace.previewJoin({ series: a.id }, [{ id: b.id }])
    expect(preview[0]!.number).toBe(2)
    const failed = await workspace.joinSeries({ series: a.id }, [
      { id: b.id, choices: { keepApart: [b.ids.Mara!] } },
    ])
    expect(failed).toEqual([])
    const [series] = await backend.groups(b.id)
    const w = await World.open(series!.fs, 'World')
    expect(w.list().map((e) => e.name)).toEqual(['Mara', 'Mara (Book Two)'])
  })

  it('follows the answers for each field and for the notes', async () => {
    const { backend, workspace, make } = await setup()
    const a = await make('Book One', { Mara: { age: 27, eyes: 'grey' } })
    const b = await make('Book Two', { Mara: { age: 29, eyes: 'gray' } })
    const own = await World.open(b.fs, 'World')
    await own.update(b.ids.Mara!, {}, 'Left the island.')
    const first = await World.open(a.fs, 'World')
    await first.update(a.ids.Mara!, {}, 'Born on the lighthouse.')
    await workspace.refresh()
    await workspace.joinSeries({ name: 'Tides' }, [{ id: a.id }])
    await workspace.refresh()
    const [preview] = await workspace.previewJoin({ series: a.id }, [{ id: b.id }])
    const pair = preview!.plan.roots[0]!.pairs[0]!
    expect(pair.fields.map((f) => f.key)).toEqual(['age', 'eyes'])
    expect(pair.notes).toEqual({ into: 'Born on the lighthouse.', incoming: 'Left the island.' })
    await workspace.joinSeries({ series: a.id }, [
      {
        id: b.id,
        choices: {
          fields: { [b.ids.Mara!]: { eyes: 'series' } },
          notes: { [b.ids.Mara!]: 'book' },
        },
      },
    ])
    const [series] = await backend.groups(b.id)
    const mara = (await World.open(series!.fs, 'World')).get(a.ids.Mara!)!
    expect(mara.data.age).toEqual({ 1: 27, 2: 29 })
    expect(mara.data.eyes).toBe('grey')
    expect(mara.body.trim()).toBe('Left the island.')
  })

  it('leaves a book standalone and the series as it was when its move fails', async () => {
    const { backend, workspace, make } = await setup()
    const a = await make('Book One', { Mara: { age: 27 } })
    const b = await make('Book Two', { Mara: { age: 31 }, Wren: {} })
    await workspace.refresh()
    await workspace.joinSeries({ name: 'Tides' }, [{ id: a.id }])
    await workspace.refresh()
    const [series] = await backend.groups(a.id)
    const before = [...(series!.fs as MemoryFs).files].map(([p, f]) => [p, f.text])
    backend.joinSeries = async () => {
      throw new Error('The disk is full')
    }
    const failed = await workspace.joinSeries({ series: a.id }, [{ id: b.id }])
    expect(failed).toEqual([b.id])
    expect([...(series!.fs as MemoryFs).files].map(([p, f]) => [p, f.text])).toEqual(before)
    expect(await backend.groups(b.id)).toEqual([])
    const own = await World.open(b.fs, 'World')
    expect(own.list().map((e) => e.name)).toEqual(['Mara', 'Wren'])
    expect(workspace.projects.find((p) => p.id === b.id)!.series).toBeUndefined()
  })
})
