import { createPinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import { createApp } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey, type Backend } from '../src/backend/types'
import { rememberedSettingUp, rememberSettingUp } from '../src/settingUpCache'
import { useSettingUpStore } from '../src/stores/settingUp'
import { useWorkspaceStore } from '../src/stores/workspace'

// A book made when its setup started (docs/start-with-ai, "Coming back"): Home says where it
// stands, opening it goes back to the step, and Start blank ends it.

const book = (setting_up?: unknown) => ({
  '.shiro/project.json': JSON.stringify({
    id: 'P',
    title: 'Sugar and Spite',
    type: 'novel',
    genre: 'romance',
    language: 'en',
    schema: 1,
    ...(setting_up ? { setting_up } : {}),
  }),
})

async function setup(files: Record<string, string>) {
  const backend = new MemoryBackend({ P: files })
  const app = createApp({})
  app.provide(BackendKey, backend as unknown as Backend)
  app.use(createPinia())
  return { app, backend }
}

describe('a book being set up', () => {
  it('says so on Home, with its step', async () => {
    const { backend } = await setup(
      book({ by: 'template', step: 'leads', label: 'The leads', template: 'romance' }),
    )
    const [s] = await backend.list()
    expect(s!.settingUp).toEqual({ by: 'template', step: 'leads', label: 'The leads' })
  })

  it('opens on its steps, keeps where it stands, and Start blank ends it', async () => {
    const { app } = await setup(book({ by: 'template', step: 'leads', template: 'romance' }))
    await app.runWithContext(async () => {
      const workspace = useWorkspaceStore()
      const settingUp = useSettingUpStore()
      expect(await workspace.open('P')).toBe(true)
      expect(settingUp.current?.step).toBe('leads')
      expect(settingUp.showing).toBe(true)
      await settingUp.step('heat', 'Heat and ending')
      expect(settingUp.current).toMatchObject({
        step: 'heat',
        label: 'Heat and ending',
        template: 'romance',
      })
      expect(rememberedSettingUp('P')?.step).toBe('heat')
      await settingUp.drop()
      expect(settingUp.current).toBeNull()
      expect(workspace.vault!.project.setting_up).toBeUndefined()
      expect(rememberedSettingUp('P')).toBeUndefined()
    })
  })

  it('keeps no step title on this device for an encrypted book: its step alone', async () => {
    const { app } = await setup(book({ by: 'ai', step: 'setup', workflow: 'idea-to-draft' }))
    await app.runWithContext(async () => {
      const workspace = useWorkspaceStore()
      const settingUp = useSettingUpStore()
      expect(await workspace.open('P')).toBe(true)
      // Listed as encrypted, as Shiro Cloud lists such a book.
      workspace.projects = workspace.projects.map((p) => ({ ...p, e2e: true as const }))
      await settingUp.step('setup', 'The cast')
      expect(settingUp.current?.label).toBe('The cast')
      expect(rememberedSettingUp('P')).toEqual({ by: 'ai', step: 'setup' })
    })
    rememberSettingUp('S', { by: 'ai', step: 'setup', label: 'The cast' }, true)
    expect(rememberedSettingUp('S')).toEqual({ by: 'ai', step: 'setup' })
    rememberSettingUp('S', null)
  })

  it('a book set up is not shown its steps', async () => {
    const { app } = await setup(book())
    await app.runWithContext(async () => {
      const workspace = useWorkspaceStore()
      const settingUp = useSettingUpStore()
      expect(await workspace.open('P')).toBe(true)
      expect(settingUp.current).toBeNull()
      expect(settingUp.showing).toBe(false)
    })
  })

  it('remembers on this device where a cloud book stands', () => {
    rememberSettingUp('C', { by: 'ai', step: 'characters', label: 'Characters' })
    expect(rememberedSettingUp('C')).toEqual({ by: 'ai', step: 'characters', label: 'Characters' })
    rememberSettingUp('C', null)
    expect(rememberedSettingUp('C')).toBeUndefined()
  })
})
