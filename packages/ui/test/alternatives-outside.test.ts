import { alternativesDir, createAlternative, storyChange } from '@shiro/core'
import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey, type Backend } from '../src/backend/types'
import { createShiroI18n } from '../src/i18n'
import { useAlternativesStore } from '../src/stores/alternatives'
import { useWorkspaceStore } from '../src/stores/workspace'

// A take made from elsewhere (an agent on Shiro Cloud, a co-author, another device) shows in the
// drawer as it lands. It is files under `.shiro/alternatives/` alone, which reloaded nothing: the
// writer had to reopen the book to see it (thread "Alternatives aren't in real time").

const scene = (id: string, body: string) => `---\nid: ${id}\ntype: scene\n---\n\n${body}\n`

async function open() {
  const backend = new MemoryBackend({
    P: {
      '.shiro/project.json': JSON.stringify({
        id: 'P',
        title: 'Salt',
        type: 'novel',
        language: 'en',
        schema: 1,
      }),
      'Manuscript/01 One/01 Harbour.md': scene('S1', 'Mara reached the harbour.'),
      'Manuscript/01 One/02 Letter.md': scene('S2', 'She read it twice.'),
    },
  })
  let stores!: {
    workspace: ReturnType<typeof useWorkspaceStore>
    alts: ReturnType<typeof useAlternativesStore>
  }
  mount(
    defineComponent({
      setup() {
        stores = { workspace: useWorkspaceStore(), alts: useAlternativesStore() }
        return () => null
      },
    }),
    {
      global: {
        plugins: [createPinia(), createShiroI18n('en')],
        provide: { [BackendKey as symbol]: backend as unknown as Backend },
      },
    },
  )
  expect(await stores.workspace.open('P')).toBe(true)
  await stores.alts.load()
  return stores
}

/** The files of a scene's takes changed, as sync or the folder's watcher reports them. */
function landed(
  workspace: ReturnType<typeof useWorkspaceStore>,
  sceneId: string,
  origin: 'sync' | 'external' | 'co-author',
) {
  workspace.vault!.changes.emit(
    storyChange({ files: [`${alternativesDir(sceneId)}/01TAKE.md`], origin }),
  )
}

afterEach(() => {
  vi.useRealTimers()
})

describe('alternatives made from elsewhere', () => {
  it('show without reopening the book, when only their own files changed', async () => {
    const { workspace, alts } = await open()
    expect(alts.listFor('S1')).toEqual([])
    const before = alts.textChanged

    // The take is written beside the book's text, by something that is not this window.
    await createAlternative(workspace.vault!, 'S1', {
      name: 'More dialogue',
      text: '“Was it very sad?”',
      origin: 'agent',
      by: 'Claude',
    })
    // Nothing told the store yet.
    expect(alts.listFor('S1')).toEqual([])

    landed(workspace, 'S1', 'sync')
    await vi.waitFor(() => expect(alts.listFor('S1')).toHaveLength(2))
    expect(alts.listFor('S1').map((a) => a.name)).toContain('More dialogue')
    expect(alts.inBook('S1')?.name).not.toBe('More dialogue')
    // A take open in Write reads its text again.
    expect(alts.textChanged).toBeGreaterThan(before)
    // The other scene was not touched.
    expect(alts.listFor('S2')).toEqual([])
  })

  it('show for a folder changed on disk and for a co-author’s typing too', async () => {
    const { workspace, alts } = await open()
    await createAlternative(workspace.vault!, 'S1', { name: 'Darker', text: 'Rain.' })
    landed(workspace, 'S1', 'external')
    await vi.waitFor(() => expect(alts.listFor('S1')).toHaveLength(2))

    await createAlternative(workspace.vault!, 'S2', { name: 'Shorter', text: 'Twice.' })
    landed(workspace, 'S2', 'co-author')
    await vi.waitFor(() => expect(alts.listFor('S2')).toHaveLength(2))
  })

  it('read nothing again for changes elsewhere in the book', async () => {
    const { workspace, alts } = await open()
    await createAlternative(workspace.vault!, 'S1', { name: 'Darker', text: 'Rain.' })
    workspace.vault!.changes.emit(
      storyChange({ files: ['.shiro/history/log.json'], scenes: ['S1'], origin: 'sync' }),
    )
    await new Promise((r) => setTimeout(r, 300))
    expect(alts.listFor('S1')).toEqual([])
  })
})
