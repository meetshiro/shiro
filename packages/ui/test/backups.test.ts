import { Vault } from '@shiro/core'
import { createPinia } from 'pinia'
import { describe, expect, it, vi } from 'vitest'
import { createApp } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey, stampToIso, type Backend } from '../src/backend/types'
import { withCloud } from '../src/cloud/backend'
import { Cloud } from '../src/cloud/cloud'
import { useBackupsStore } from '../src/stores/backups'

describe('Automatic backups', () => {
  it('copies a project only when it changed, and keeps the newest', async () => {
    const backend = new MemoryBackend()
    const b = backend.backups
    await b.set({ keep: 2 })
    await b.now('sample')
    await b.now('sample')
    expect((await b.list()).find((s) => s.projectId === 'sample')?.copies).toHaveLength(1)

    const fs = await backend.fs('sample')
    for (const n of [1, 2, 3]) {
      await fs.write('Manuscript/Note.md', `Draft ${n}`)
      await b.now('sample')
    }
    const set = (await b.list()).find((s) => s.projectId === 'sample')!
    expect(set.copies).toHaveLength(2)
    expect((await b.state()).status.sample?.file).toBe(set.copies[0]!.file)
  })

  it('restores a copy as a new project, leaving the original alone', async () => {
    const backend = new MemoryBackend()
    const b = backend.backups
    const fs = await backend.fs('sample')
    await fs.write('Manuscript/Note.md', 'Before')
    await b.now('sample')
    await fs.write('Manuscript/Note.md', 'After a mistake')

    const set = (await b.list()).find((s) => s.projectId === 'sample')!
    const id = await b.restore(set.copies[0]!.file)
    expect(id).not.toBe('sample')
    expect(await (await backend.fs(id)).read('Manuscript/Note.md')).toBe('Before')
    expect(await fs.read('Manuscript/Note.md')).toBe('After a mistake')
    const restored = await Vault.open(await backend.fs(id))
    expect(restored.project.title).toBe((await Vault.open(fs)).project.title)
  })

  it('gives a restored project its own id, so it keeps its own set of copies', async () => {
    const backend = new MemoryBackend()
    const a = createApp({})
    a.provide(BackendKey, backend as unknown as Backend)
    a.use(createPinia())
    const store = a.runWithContext(() => useBackupsStore())
    await backend.backups.now('sample')
    const [copy] = (await backend.backups.list()).find((s) => s.projectId === 'sample')!.copies
    const original = (await Vault.open(await backend.fs('sample'))).project
    const id = await store.restore(copy!.file, (title) => `${title} (restored)`)
    const restored = (await Vault.open(await backend.fs(id!))).project
    expect(restored.title).toBe(`${original.title} (restored)`)
    expect(restored.id).not.toBe(original.id)
    expect((await Vault.open(await backend.fs('sample'))).project.id).toBe(original.id)
  })

  it('reports a copy that failed instead of throwing, and keeps the last good one', async () => {
    const backend = new MemoryBackend()
    const b = backend.backups
    await b.now('sample')
    const good = (await b.state()).status.sample?.file
    expect(good).toBeTruthy()

    // A file listed and then gone before it is read: trashed or renamed while the copy is made.
    const fs = await backend.fs('sample')
    await fs.write('Manuscript/Note.md', 'Draft')
    const read = fs.readBytes.bind(fs)
    fs.readBytes = async (path) => {
      if (path === 'Manuscript/Note.md') throw new Error(`No such file: ${path}`)
      return read(path)
    }
    const state = await b.now('sample')
    expect(state.status.sample).toMatchObject({ file: good, error: 'write' })
    expect(state.status.sample?.detail).toContain('Manuscript/Note.md')

    fs.readBytes = read
    const after = await b.now('sample')
    expect(after.status.sample?.error).toBeUndefined()
    expect(after.status.sample?.file).not.toBe(good)
  })

  it('makes nothing while backups are off', async () => {
    const backend = new MemoryBackend()
    await backend.backups.set({ enabled: false })
    await backend.backups.now('sample')
    expect(await backend.backups.list()).toEqual([])
  })

  it('backs up projects on this device, not cloud ones', () => {
    const opened = vi.fn()
    const base = {
      kind: 'desktop',
      list: async () => [],
      backups: { opened, closed: opened },
    } as unknown as Backend
    const cloud = new Cloud({ device: 'Test', persist: false })
    vi.spyOn(cloud, 'isCloud').mockImplementation((id) => id === 'c1')
    const backend = withCloud(base, cloud)
    backend.backups!.opened('c1')
    backend.backups!.opened('l1')
    backend.backups!.closed('c1')
    expect(opened.mock.calls).toEqual([['l1']])
  })

  it('reads backup time stamps as local time', () => {
    expect(new Date(stampToIso('2026-10-30 14.05.12')).getHours()).toBe(14)
    expect(stampToIso('nope')).toBe(new Date(0).toISOString())
  })
})
