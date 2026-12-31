import { createPinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { createApp } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey } from '../src/backend/types'
import { FOLDS_FILE, useFoldsStore } from '../src/stores/folds'
import { useWorkspaceStore } from '../src/stores/workspace'

const project = JSON.stringify({ id: 'P', title: 'Salt', type: 'novel', language: 'en', schema: 1 })

async function open(
  files: Record<string, string> = {},
  before?: (backend: MemoryBackend) => Promise<void>,
) {
  const backend = new MemoryBackend({ P: { '.shiro/project.json': project, ...files } })
  await before?.(backend)
  const app = createApp({})
  app.provide(BackendKey, backend)
  app.use(createPinia())
  const workspace = app.runWithContext(() => useWorkspaceStore())
  const folds = app.runWithContext(() => useFoldsStore())
  expect(await workspace.open('P')).toBe(true)
  return { folds, fs: await backend.fs('P') }
}

const until = async (ok: () => boolean | Promise<boolean>, ms = 3000) => {
  const end = Date.now() + ms
  while (!(await ok()) && Date.now() < end) await new Promise((r) => setTimeout(r, 10))
  return ok()
}

describe('outline folds kept with the book', () => {
  beforeEach(() => localStorage.clear())

  it('reads what the book folded, on any device', async () => {
    const { folds } = await open({
      [FOLDS_FILE]: JSON.stringify({ write: ['CH1', 'PART'], world: ['characters'] }),
    })
    expect(await until(() => folds.of('write').has('CH1'))).toBe(true)
    expect([...folds.of('write')].sort()).toEqual(['CH1', 'PART'])
    expect([...folds.of('world')]).toEqual(['characters'])
  })

  it('writes a fold into the book', async () => {
    const { folds, fs } = await open()
    await until(() => true)
    folds.set('write', new Set(['CH2']))
    await folds.flush()
    expect(JSON.parse(await fs.read(FOLDS_FILE))).toMatchObject({ write: ['CH2'], world: [] })
  })

  it("starts the book's file from what this device had folded", async () => {
    localStorage.setItem('shiro.world.folded.P', JSON.stringify(['places']))
    const { folds, fs } = await open()
    expect(await until(async () => await fs.exists(FOLDS_FILE))).toBe(true)
    expect(JSON.parse(await fs.read(FOLDS_FILE))).toMatchObject({ write: [], world: ['places'] })
    expect([...folds.of('world')]).toEqual(['places'])
  })

  it('keeps a fold made just before a reload, when the file had not taken it yet', async () => {
    localStorage.setItem('shiro.folds.P', JSON.stringify({ at: 2000, write: ['CH1'], world: [] }))
    const { folds, fs } = await open({
      [FOLDS_FILE]: JSON.stringify({ at: 1000, write: ['CH1', 'PART'], world: [] }),
    })
    await folds.flush()
    expect(await until(async () => !(await fs.read(FOLDS_FILE)).includes('PART'))).toBe(true)
    expect([...folds.of('write')]).toEqual(['CH1'])
    expect(JSON.parse(await fs.read(FOLDS_FILE))).toMatchObject({ at: 2000, write: ['CH1'] })
  })

  it("takes the file when it is newer than this device's copy", async () => {
    localStorage.setItem('shiro.folds.P', JSON.stringify({ at: 1000, write: [], world: [] }))
    const { folds } = await open({
      [FOLDS_FILE]: JSON.stringify({ at: 2000, write: ['PART'], world: [] }),
    })
    expect(await until(() => folds.of('write').has('PART'))).toBe(true)
    expect(JSON.parse(localStorage.getItem('shiro.folds.P')!)).toMatchObject({ write: ['PART'] })
  })

  it('lays a fold made while the file is read over what the file holds', async () => {
    localStorage.setItem(
      'shiro.folds.P',
      JSON.stringify({ at: 500, write: ['CH1', 'CH2'], world: [] }),
    )
    const { folds, fs } = await open(
      { [FOLDS_FILE]: JSON.stringify({ at: 1000, write: ['CH1', 'CH2', 'PART'], world: [] }) },
      async (backend) => {
        // The book's file is slow to read, as Shiro Cloud's can be.
        const slow = await backend.fs('P')
        const exists = slow.exists.bind(slow)
        slow.exists = async (p: string) => {
          if (p === FOLDS_FILE) await new Promise((r) => setTimeout(r, 100))
          return exists(p)
        }
      },
    )
    expect([...folds.of('write')].sort()).toEqual(['CH1', 'CH2'])
    // The current scene's chapter opens before the file is read: the file's other folds stay.
    folds.set('write', new Set(['CH2']))
    expect(await until(() => folds.of('write').has('PART'))).toBe(true)
    expect([...folds.of('write')].sort()).toEqual(['CH2', 'PART'])
    await folds.flush()
    expect(JSON.parse(await fs.read(FOLDS_FILE)).write.sort()).toEqual(['CH2', 'PART'])
  })
})
