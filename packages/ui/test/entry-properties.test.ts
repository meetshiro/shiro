import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey } from '../src/backend/types'
import EntryProperties from '../src/components/world/EntryProperties.vue'
import { createShiroI18n } from '../src/i18n'
import { useWorkspaceStore } from '../src/stores/workspace'

async function open() {
  const backend = new MemoryBackend({
    P: {
      '.shiro/project.json': JSON.stringify({
        id: 'P',
        title: 'Salt',
        type: 'novel',
        language: 'en',
        schema: 1,
        fields: [{ key: 'age', name: 'Age', type: 'number', on: ['character'] }],
      }),
      'Manuscript/01 One/01 Harbour.md': '---\nid: S1\ntype: scene\n---\n\nParis slept.\n',
      'World/Characters/Mara.md': '---\nid: E1\ntype: character\n---\n\nThe keeper.\n',
    },
  })
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:all(.*)*', component: { render: () => null } }],
  })
  await router.push('/')
  const pinia = createPinia()
  const global = {
    plugins: [pinia, router, createShiroI18n('en')],
    provide: { [BackendKey as symbol]: backend },
  }
  mount({ setup: () => (useWorkspaceStore(), () => null) }, { global })
  const workspace = useWorkspaceStore(pinia)
  await workspace.open('P')
  await flushPromises()
  const entry = () => workspace.world!.find('Mara')!
  const wrapper = mount(EntryProperties, { props: { entry: entry() }, global })
  await flushPromises()
  return { wrapper, entry, age: () => wrapper.get<HTMLInputElement>('[data-field="age"] input') }
}

describe('the properties of an entry', () => {
  it('keeps what is typed in one while the one before it is saved', async () => {
    const { wrapper, entry, age } = await open()
    age().element.value = '41'
    await age().trigger('input')
    // The save of another property lands: the entry read again, with that property in it.
    const read = entry()
    await wrapper.setProps({ entry: { ...read, data: { ...read.data, status: 'Draft' } } })
    await nextTick()
    expect(age().element.value).toBe('41')
    await age().trigger('change')
    await age().trigger('blur')
    await flushPromises()
    expect(entry().data.age).toBe(41)
  })

  it('puts back the number it had when letters are typed', async () => {
    const { wrapper, entry, age } = await open()
    const read = entry()
    await wrapper.setProps({ entry: { ...read, data: { ...read.data, age: 41 } } })
    age().element.value = 'forty'
    await age().trigger('input')
    await age().trigger('change')
    await age().trigger('blur')
    await flushPromises()
    expect(age().element.value).toBe('41')
  })
})
