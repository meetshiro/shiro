import { MemoryFs, Vault, type RoleChange } from '@shiro/core'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createApp } from 'vue'
import { describe, expect, it } from 'vitest'
import { BackendKey } from '../src/backend/types'
import { MemoryBackend } from '../src/backend/memory'
import ShiroSelect from '../src/components/base/ShiroSelect.vue'
import RolePicker from '../src/components/publish/RolePicker.vue'
import { canOf } from '../src/composables/useProjectRole'
import { createShiroI18n } from '../src/i18n'
import { useWorkspaceStore } from '../src/stores/workspace'

function selectBy(w: VueWrapper, attr: string, value: string) {
  return w
    .findAllComponents(ShiroSelect)
    .find((s) => (s.vm.$attrs as Record<string, unknown>)[attr] === value)!
}

async function picker(value: RoleChange, seats: boolean) {
  const pinia = createPinia()
  const backend = new MemoryBackend({})
  const app = createApp({})
  app.provide(BackendKey, backend)
  app.use(pinia)
  const workspace = app.runWithContext(() => useWorkspaceStore())
  const fs = new MemoryFs()
  await Vault.create(fs, {
    title: 'The lighthouse',
    type: 'novel',
    language: 'en',
    starter: { chapter: 'One', scene: 'Arrival' },
  })
  workspace.vault = await Vault.open(fs)
  const changes: RoleChange[] = []
  const w = mount(RolePicker, {
    props: {
      modelValue: value,
      seats,
      'onUpdate:modelValue': (v: RoleChange) => void changes.push(v),
    },
    global: { plugins: [pinia, createShiroI18n('en')], provide: { [BackendKey]: backend } },
  })
  await flushPromises()
  return { w, changes, workspace }
}

describe('collaborator roles in the app', () => {
  it('maps each role to what it may do with the text', () => {
    expect(
      ['owner', 'coauthor', 'editor', 'commenter', 'viewer'].map((r) => canOf(r as never)),
    ).toEqual(['edit', 'edit', 'suggest', 'comment', 'view'])
  })

  it('offers editors and co-authors only with Shiro Cloud', async () => {
    const free = await picker({ role: 'commenter' }, false)
    const options = selectBy(free.w, 'data-testid', 'role').vm.options()
    expect(options.map((o) => [o.value, o.disabled])).toEqual([
      ['coauthor', true],
      ['editor', true],
      ['commenter', false],
      ['viewer', false],
    ])
    expect(options[2]!.text).toBe('Commenter · Reads and comments')
  })

  it('sets a role for the book, and another for one chapter', async () => {
    const { w, changes, workspace } = await picker({ role: 'viewer' }, true)
    selectBy(w, 'data-testid', 'role').vm.$emit('change', 'commenter')
    await flushPromises()
    expect(changes.at(-1)).toEqual({ role: 'commenter', chapters: {} })

    await w.get('[data-testid="role-chapters"]').trigger('click')
    const chapter = selectBy(w, 'aria-label', 'Role in One')
    expect(chapter.vm.options()[0]!.text).toBe('As for the book (Viewer)')
    chapter.vm.$emit('change', 'coauthor')
    await flushPromises()
    // The chapter got a stable id, which the role names: it stays when the chapter moves.
    const one = workspace.vault!.manuscript.children[0]!
    expect(one.folderId).toMatch(/^[\w-]+$/)
    expect(changes.at(-1)).toEqual({ role: 'viewer', chapters: { [one.folderId!]: 'coauthor' } })
    expect(await workspace.vault!.fs.exists(`${one.path}/.folder.json`)).toBe(true)
  })
})
