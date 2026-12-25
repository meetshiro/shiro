import { createPinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import { createApp } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey, type Backend } from '../src/backend/types'
import { settingUpWords } from '../src/components/home/settingUpWords'
import { createShiroI18n } from '../src/i18n'
import { rememberSettingUp, rememberedSettingUp } from '../src/settingUpCache'
import { useSettingUpStore } from '../src/stores/settingUp'
import { useWorkspaceStore } from '../src/stores/workspace'

// Home's line for a book being set up (docs/start-with-ai, "Coming back"). A cloud book's comes
// from this device's memory alone, which only this device's own steps wrote: a book finished on
// another device said "Setting up · Beats" here for good, and removed books stayed in it.

const project = (id: string, settingUp?: unknown) => ({
  '.shiro/project.json': JSON.stringify({
    id,
    title: 'The Island',
    type: 'novel',
    language: 'en',
    schema: 1,
    ...(settingUp ? { setting_up: settingUp } : {}),
  }),
  'Manuscript/01 Chapter 1/01 Scene 1.md': '---\nid: s1\n---\n',
})

async function withBooks(books: Record<string, Record<string, string>>) {
  const app = createApp({})
  app.provide(BackendKey, new MemoryBackend(books) as unknown as Backend)
  const pinia = createPinia()
  app.use(pinia)
  return app.runWithContext(() => {
    const workspace = useWorkspaceStore(pinia)
    useSettingUpStore(pinia)
    return { app, workspace }
  })
}

describe('Home’s setting up line', () => {
  it('follows the book’s own project file once the book opens here', async () => {
    rememberSettingUp('done', { by: 'ai', step: 'beats', label: 'Beats' })
    rememberSettingUp('moved', { by: 'ai', step: 'reading', label: 'Reading' })
    const { app, workspace } = await withBooks({
      done: project('done'),
      moved: project('moved', { by: 'ai', step: 'outline', label: 'Outline' }),
    })
    await app.runWithContext(async () => {
      // Finished on another device: the line goes.
      expect(await workspace.open('done')).toBe(true)
      expect(rememberedSettingUp('done')).toBeUndefined()
      // Moved on elsewhere: the line says where it stands now.
      expect(await workspace.open('moved')).toBe(true)
      expect(rememberedSettingUp('moved')).toEqual({ by: 'ai', step: 'outline', label: 'Outline' })
    })
  })

  it('forgets a book removed here, never one that is only not listed now', async () => {
    rememberSettingUp('away', { by: 'ai', step: 'beats', label: 'Beats' })
    rememberSettingUp('kept', { by: 'ai', step: 'beats', label: 'Beats' })
    const { app, workspace } = await withBooks({
      kept: project('kept', { by: 'ai', step: 'beats', label: 'Beats' }),
    })
    await app.runWithContext(async () => {
      // Signed out, the list holds no cloud book: its line is still there on signing in again.
      await workspace.refresh()
      expect(rememberedSettingUp('away')).toBeDefined()
      expect(rememberedSettingUp('kept')).toBeDefined()
      await workspace.remove('kept')
      expect(rememberedSettingUp('kept')).toBeUndefined()
    })
  })

  it('names With AI’s stage when no title was kept: an encrypted book, a book just begun', () => {
    const t = createShiroI18n('en').global.t
    expect(settingUpWords({ by: 'ai', step: 'beats', label: 'The beats' }, t)).toBe(
      'Setting up · The beats',
    )
    expect(settingUpWords({ by: 'ai', step: 'spark' }, t)).toBe('Setting up · Your idea')
    expect(settingUpWords({ by: 'ai', step: 'cast' }, t)).toBe('Setting up · Questions')
    expect(settingUpWords({ by: 'ai', step: 'outline' }, t)).toBe('Setting up · Outline')
    expect(settingUpWords({ by: 'template', step: 'leads' }, t)).toBe('Setting up')
  })
})
