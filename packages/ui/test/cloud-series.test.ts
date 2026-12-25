import { SERIES_FILE, Vault, World, parseSeriesFile } from '@shiro/core'
import { createPinia } from 'pinia'
import { createApp } from 'vue'
import { describe, expect, it } from 'vitest'
import { BackendKey } from '../src/backend/types'
import { MemoryBackend } from '../src/backend/memory'
import { Cloud } from '../src/cloud/cloud'
import { withCloud } from '../src/cloud/backend'
import { useAccountStore } from '../src/stores/account'
import { useWorkspaceStore } from '../src/stores/workspace'
import { memorySecrets, server } from './cloud-server'

// Series on Shiro Cloud (docs/series/cloud.md): cloud books share the World of their series.

async function setup() {
  const local = new MemoryBackend({ projects: {} })
  const s = server()
  const cloud = new Cloud({
    device: 'Test',
    fetch: s.fetch,
    persist: false,
    secrets: memorySecrets(),
    provider: s.provider,
  })
  await cloud.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)
  const backend = withCloud(local, cloud)
  const app = createApp({})
  app.provide(BackendKey, backend)
  app.use(createPinia())
  const workspace = app.runWithContext(() => useWorkspaceStore())
  const account = app.runWithContext(() => useAccountStore())
  const make = async (title: string, storage: 'local' | 'cloud', cast: string[] = []) => {
    const id = (await backend.create({ title, type: 'novel', language: 'en', storage }))!
    const fs = await backend.fs(id)
    const v = await Vault.open(fs)
    const sc = await v.createScene(v.manuscript.id, 'Arrival')
    await v.saveScene(sc.id, `The first line of ${title}.`)
    const w = await World.open(fs, 'World')
    for (const name of cast) await w.create('character', name, {})
    return id
  }
  return { s, cloud, backend, workspace, account, make }
}

const names = async (fs: Parameters<typeof World.open>[0]) =>
  (await World.open(fs, 'World'))
    .list()
    .map((e) => e.name)
    .sort()

describe('series on Shiro Cloud', () => {
  it('makes a series of cloud books whose World both share', async () => {
    const { s, backend, workspace, make } = await setup()
    const bell = await make('The Drowned Bell', 'cloud', ['Mara Vey'])
    const low = await make('Low Water', 'cloud', ['Mara Vey', 'Rousse'])
    await workspace.refresh()
    const failed = await workspace.joinSeries({ name: 'The Tide Keepers' }, [
      { id: bell },
      { id: low },
    ])
    expect(failed).toEqual([])
    // Shiro Cloud holds a series of its own and both books at their places.
    const series = s.projects.find((p) => p.kind === 'series')!
    expect(series.title).toBe('The Tide Keepers')
    expect(s.projects.find((p) => p.id === bell)!.series).toEqual({ id: series.id, index: 1 })
    expect(s.projects.find((p) => p.id === low)!.series).toEqual({ id: series.id, index: 2 })
    // Home lists the books in their series, and not the series as a book.
    expect(workspace.projects.map((p) => [p.title, p.series?.index]).sort()).toEqual([
      ['Low Water', 2],
      ['The Drowned Bell', 1],
    ])
    // One World, in the series' document: Mara once, Rousse brought by the second book.
    const [group] = await backend.groups!(low)
    expect(group!.members.map((m) => m.id)).toEqual([bell, low])
    expect(await names(group!.fs)).toEqual(['Mara Vey', 'Rousse'])
    expect(parseSeriesFile(await group!.fs.read(SERIES_FILE))!.items.map((i) => i.project)).toEqual(
      [bell, low],
    )
    expect(await (await backend.fs(bell)).exists('World/Characters/Mara Vey.md')).toBe(false)
    // Opened, a book reads the series' World as its own.
    await workspace.open(low)
    expect(
      workspace.world
        ?.list()
        .map((e) => e.name)
        .sort(),
    ).toEqual(['Mara Vey', 'Rousse'])
  })

  it('keeps a series all on this computer or all on Shiro Cloud', async () => {
    const { backend, workspace, make } = await setup()
    const cloudBook = await make('Cloud book', 'cloud')
    const localBook = await make('Local book', 'local')
    await workspace.refresh()
    await workspace.joinSeries({ name: 'Mixed' }, [{ id: cloudBook }])
    const failed = await workspace.joinSeries({ series: cloudBook }, [{ id: localBook }])
    expect(failed).toEqual([localBook])
    expect(await backend.groups!(localBook)).toEqual([])
  })

  it('moves a series from this computer to Shiro Cloud and back, World and order kept', async () => {
    const { s, backend, workspace, account, make } = await setup()
    const one = await make('The Drowned Bell', 'local', ['Mara Vey'])
    const two = await make('Low Water', 'local', ['Rousse'])
    await workspace.refresh()
    expect(
      await workspace.joinSeries({ name: 'The Tide Keepers' }, [{ id: one }, { id: two }]),
    ).toEqual([])
    const [before] = await backend.groups!(one)
    const kept = JSON.parse(await before!.fs.read(SERIES_FILE)) as Record<string, unknown>

    const up = await account.moveSeriesToCloud(one)
    expect(up).toHaveLength(2)
    expect(workspace.projects.map((p) => [p.title, p.storage, p.series?.index]).sort()).toEqual([
      ['Low Water', 'cloud', 2],
      ['The Drowned Bell', 'cloud', 1],
    ])
    const [onCloud] = await backend.groups!(up[1]!)
    expect(await names(onCloud!.fs)).toEqual(['Mara Vey', 'Rousse'])

    const down = await account.moveSeriesToDevice(up[0]!)
    expect(down).toBeTruthy()
    expect(s.projects).toEqual([])
    expect(workspace.projects.map((p) => [p.title, p.storage, p.series?.index]).sort()).toEqual([
      ['Low Water', 'local', 2],
      ['The Drowned Bell', 'local', 1],
    ])
    const [after] = await backend.groups!(down!)
    expect(await names(after!.fs)).toEqual(['Mara Vey', 'Rousse'])
    const file = JSON.parse(await after!.fs.read(SERIES_FILE)) as Record<string, unknown>
    // The series' file comes back as it went, its items without the cloud ids.
    expect({ ...file, items: undefined }).toEqual({ ...kept, items: undefined })
    expect(
      (file.items as { title: string; project?: string }[]).map((i) => [i.title, i.project]),
    ).toEqual([
      ['The Drowned Bell', undefined],
      ['Low Water', undefined],
    ])
    const v = await Vault.open(await backend.fs(down!))
    expect(v.bodyOf(v.scenes()[0]!.id)).toContain('The first line of The Drowned Bell.')
  })

  it('lets a book leave with a copy of the World, the series keeping its own', async () => {
    const { s, backend, workspace, account, make } = await setup()
    const bell = await make('The Drowned Bell', 'cloud', ['Mara Vey'])
    const low = await make('Low Water', 'cloud')
    await workspace.refresh()
    await workspace.joinSeries({ name: 'The Tide Keepers' }, [{ id: bell }, { id: low }])
    await account.leaveCloudSeries(low)
    expect(s.projects.find((p) => p.id === low)!.series).toBeUndefined()
    expect(await names(await backend.fs(low))).toEqual(['Mara Vey'])
    const [group] = await backend.groups!(bell)
    expect(await names(group!.fs)).toEqual(['Mara Vey'])
    expect(group!.members.map((m) => m.id)).toEqual([bell])
    expect(parseSeriesFile(await group!.fs.read(SERIES_FILE))!.items.map((i) => i.project)).toEqual(
      [bell],
    )
    expect(workspace.projects.find((p) => p.id === low)!.series).toBeUndefined()
  })
})
