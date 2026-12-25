import { createPinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { createApp } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey } from '../src/backend/types'
import { FOLDS_FILE, useFoldsStore } from '../src/stores/folds'
import { useWorkspaceStore } from '../src/stores/workspace'

const project = JSON.stringify({ id: 'P', title: 'Salt', type: 'novel', language: 'en', schema: 1 })

async function open(files: Record<string, string> = {}) {
  const backend = new MemoryBackend({ P: { '.shiro/project.json': project, ...files } })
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
    expect(JSON.parse(await fs.read(FOLDS_FILE))).toEqual({ write: ['CH2'], world: [] })
  })

  it("starts the book's file from what this device had folded", async () => {
    localStorage.setItem('shiro.world.folded.P', JSON.stringify(['places']))
    const { folds, fs } = await open()
    expect(await until(async () => await fs.exists(FOLDS_FILE))).toBe(true)
    expect(JSON.parse(await fs.read(FOLDS_FILE))).toEqual({ write: [], world: ['places'] })
    expect([...folds.of('world')]).toEqual(['places'])
  })
})
