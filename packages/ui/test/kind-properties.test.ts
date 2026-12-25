import { MemoryFs, Vault, fieldsOf } from '@shiro/core'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createApp } from 'vue'
import { describe, expect, it } from 'vitest'
import { BackendKey } from '../src/backend/types'
import { MemoryBackend } from '../src/backend/memory'
import PropertiesEditor from '../src/components/board/PropertiesEditor.vue'
import { createShiroI18n } from '../src/i18n'
import { useWorkspaceStore } from '../src/stores/workspace'

// Settings › Fields: a tab for scenes, then one per kind the book's extensions turn on, each
// saying where its rows come from, and the writer's own properties added to one kind.

async function editor(extensions: string[], fiction = true) {
  const fs = new MemoryFs({
    '.shiro/project.json': JSON.stringify({
      id: 'P',
      title: 'Salt',
      language: 'en',
      schema: 1,
      fiction,
      extensions,
    }),
  })
  const pinia = createPinia()
  const backend = new MemoryBackend({})
  const app = createApp({})
  app.provide(BackendKey, backend)
  app.use(pinia)
  const workspace = app.runWithContext(() => useWorkspaceStore())
  workspace.vault = await Vault.open(fs)
  workspace.currentId = 'P'
  const w = mount(PropertiesEditor, {
    attachTo: document.body,
    global: { plugins: [pinia, createShiroI18n('en')], provide: { [BackendKey]: backend } },
  })
  await flushPromises()
  return { w, workspace }
}

describe('Fields', () => {
  it('has a tab per kind that is on, and none for one that is off', async () => {
    const { w } = await editor(['people', 'languages'])
    const tabs = w.findAll('[role="tab"]').map((x) => x.text())
    expect(tabs).toEqual(['Scenes', 'Character', 'Group', 'App', 'Language'])
    w.unmount()
  })

  it('lists built-ins, the extension’s fields and the writer’s own on a kind', async () => {
    const { w, workspace } = await editor(['people'], false)
    await w.find('[data-testid="properties-tab-character"]').trigger('click')
    await flushPromises()
    const text = w.find('[data-testid="kind-properties"]').text()
    expect(text).toContain('Status')
    expect(text).toContain('Built in')
    expect(text).toContain('People')
    // A real person: consent, no arc.
    expect(text).toContain('Consent')
    expect(text).not.toContain('Arc')
    await w.find('[data-testid="new-property-name"]').setValue('First met')
    await w.find('form.add').trigger('submit')
    await flushPromises()
    expect(fieldsOf(workspace.vault!, 'character')).toMatchObject([
      { key: 'first_met', name: 'First met', type: 'text', on: ['character'] },
    ])
    expect(fieldsOf(workspace.vault!)).toEqual([])
    w.unmount()
  })
})
