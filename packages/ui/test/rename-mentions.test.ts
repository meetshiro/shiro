import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import { defineComponent, h } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey } from '../src/backend/types'
import { useWorld } from '../src/composables/useWorld'
import { createShiroI18n } from '../src/i18n'
import { useShiroStore } from '../src/stores/shiro'
import { useWorkspaceStore } from '../src/stores/workspace'

const scene = (id: string, body: string) => `---\nid: ${id}\ntype: scene\n---\n\n${body}\n`

describe('renaming a name in the text of the book', () => {
  it('changes the scenes that are open to change, and leaves a locked scene as it is', async () => {
    const backend = new MemoryBackend({
      P: {
        '.shiro/project.json': JSON.stringify({
          id: 'P',
          title: 'Salt',
          language: 'en',
          schema: 1,
        }),
        'Manuscript/01 One/01 Harbour.md': scene('S1', 'Paris slept. ![Map](assets/Paris.png)'),
        'Manuscript/01 One/02 Letter.md': scene('S2', 'She left Paris at dawn.'),
      },
    })
    let world!: ReturnType<typeof useWorld>
    const Host = defineComponent({
      setup() {
        world = useWorld()
        return () => h('div')
      },
    })
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/:all(.*)*', component: Host }],
    })
    const pinia = createPinia()
    await router.push('/')
    mount(Host, {
      global: {
        plugins: [pinia, router, createShiroI18n('en')],
        provide: { [BackendKey as symbol]: backend },
      },
    })
    const workspace = useWorkspaceStore(pinia)
    await workspace.open('P')
    await useShiroStore(pinia).lock('S2', true)

    expect(await world.renameMentions('Paris', 'Lutèce')).toBe(1)
    const v = workspace.vault!
    // The words of the story change; the picture's path does not.
    expect((await v.readScene('S1')).body).toBe('Lutèce slept. ![Map](assets/Paris.png)\n')
    expect((await v.readScene('S2')).body).toBe('She left Paris at dawn.\n')
  })
})
