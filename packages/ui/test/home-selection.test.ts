import { Vault } from '@shiro/core'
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

// Home's selection: what the stores do for several projects at once.

async function setup(withAccount = false) {
  const local = new MemoryBackend({ projects: {} })
  const s = server()
  const real = withAccount
    ? new Cloud({
        device: 'Test',
        fetch: s.fetch,
        persist: false,
        secrets: memorySecrets(),
        provider: s.provider,
      })
    : null
  if (real) await real.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)
  const backend = real ? withCloud(local, real) : local
  const app = createApp({})
  app.provide(BackendKey, backend)
  app.use(createPinia())
  const workspace = app.runWithContext(() => useWorkspaceStore())
  const account = app.runWithContext(() => useAccountStore())
  const make = async (title: string) => {
    const id = await backend.create({ title, type: 'novel', language: 'en', storage: 'local' })
    const v = await Vault.open(await backend.fs(id!))
    const ch = await v.createFolder(v.manuscript.id, 'Chapter 1')
    const sc = await v.createScene(ch.id, 'Arrival')
    await v.saveScene(sc.id, `The first line of ${title}.`)
    return id!
  }
  return { backend, workspace, account, make }
}

describe('Home selection', () => {
  it('copies several projects whole, each beside its original', async () => {
    const { workspace, backend, make } = await setup()
    const ids = [await make('Low Water'), await make('The Long Shift')]
    await workspace.refresh()
    const steps: number[] = []
    const failed = await workspace.duplicateMany(
      [...ids, 'gone'],
      (p) => `${p.title} (copy)`,
      (d) => steps.push(d),
    )
    expect(failed).toEqual(['gone'])
    expect(steps).toEqual([1, 2, 3])
    const copy = workspace.projects.find((p) => p.title === 'Low Water (copy)')!
    expect(copy).toBeTruthy()
    const v = await Vault.open(await backend.fs(copy.id))
    expect(v.bodyOf(v.scenes()[0]!.id)).toContain('The first line of Low Water.')
    expect(workspace.projects.map((p) => p.title).sort()).toEqual([
      'Low Water',
      'Low Water (copy)',
      'The Long Shift',
      'The Long Shift (copy)',
    ])
  })

  it('moves several local projects to the cloud and forgets their folders', async () => {
    const { workspace, account, backend, make } = await setup(true)
    const ids = [await make('Low Water'), await make('The Long Shift')]
    await workspace.refresh()
    const steps: number[] = []
    const failed = await account.moveManyToCloud(ids, (d) => steps.push(d))
    expect(failed).toEqual([])
    expect(steps).toEqual([1, 2])
    expect(workspace.projects.map((p) => [p.title, p.storage]).sort()).toEqual([
      ['Low Water', 'cloud'],
      ['The Long Shift', 'cloud'],
    ])
    const moved = workspace.projects.find((p) => p.title === 'Low Water')!
    const v = await Vault.open(await backend.fs(moved.id))
    expect(v.bodyOf(v.scenes()[0]!.id)).toContain('The first line of Low Water.')
  })

  it('keeps a project it could not move, and moves the others', async () => {
    const { workspace, account, make } = await setup(true)
    const id = await make('Low Water')
    await workspace.refresh()
    expect(await account.moveManyToCloud(['gone', id])).toEqual(['gone'])
    expect(workspace.projects.map((p) => [p.title, p.storage])).toEqual([['Low Water', 'cloud']])
  })
})
