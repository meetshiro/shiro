import { MemoryFs, Vault, type BinderNode } from '@shiro/core'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { computed, createApp, h, nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { describe, expect, it } from 'vitest'
import { BackendKey } from '../src/backend/types'
import { MemoryBackend } from '../src/backend/memory'
import type { OutlineChapter } from '../src/components/write/OutlineTicks.vue'
import { kept } from '../src/composables/kept'
import { createShiroI18n } from '../src/i18n'
import { useWorkspaceStore } from '../src/stores/workspace'

// Typing audit, O-5: a save that changed the open scene's word count gives Write's outline a new
// list. Only the row of that scene is drawn again, not every row of the book.

const CHAPTERS = 5
const SCENES = 25

/**
 * The rows drawn again since the last save, by the element each component that updated draws: a
 * scene's row (its id), or a chapter's. A row's markup is drawn by the menu around it and by what
 * that menu is made of, so every component counts, whichever one read what changed.
 */
const drawn = { scenes: new Set<string>(), heads: new Set<Element>(), components: 0 }
const counting = {
  updated(this: { $el: unknown }) {
    drawn.components++
    const el = this.$el
    if (!(el instanceof HTMLElement)) return
    if (el.dataset.scene) drawn.scenes.add(el.dataset.scene)
    else if (el.classList.contains('head')) drawn.heads.add(el)
  },
}
function forget() {
  drawn.scenes.clear()
  drawn.heads.clear()
  drawn.components = 0
}

async function outline() {
  const v = await Vault.create(new MemoryFs(), {
    title: 'Salt Road',
    language: 'en',
    start: true,
    starter: { chapter: 'Chapter 1', scene: 'Scene 1' },
  })
  for (let c = 0; c < CHAPTERS; c++) {
    const ch =
      c === 0
        ? v.outline().chapters[0]!
        : await v.createFolder(v.manuscript.id, `Chapter ${c + 1}`, undefined, { auto: true })
    for (let s = c === 0 ? 1 : 0; s < SCENES; s++)
      await v.createScene(ch.id, `Scene ${c + 1}.${s + 1}`)
  }
  const pinia = createPinia()
  const backend = new MemoryBackend({})
  const app = createApp({})
  app.provide(BackendKey, backend)
  app.use(pinia)
  // OutlineTicks.vue, which the tree takes its types from, asks for its stores as it loads.
  setActivePinia(pinia)
  const { default: OutlineTree } = await import('../src/components/write/OutlineTree.vue')
  const workspace = app.runWithContext(() => useWorkspaceStore())
  workspace.vault = v
  workspace.currentId = 'P'
  const open = v.scenes(v.outline().chapters[2]!)[3]!
  // The list as Write makes it (WriteLens.vue, `chapters`): worked out again after every save, new
  // objects each time, and kept when nothing in it changed.
  const keptChapters = kept<OutlineChapter[]>()
  const tick = (s: BinderNode) => ({ id: s.id, title: s.title, words: s.words })
  const Host = {
    setup() {
      const chapters = computed<OutlineChapter[]>(() => {
        void workspace.version
        return keptChapters(
          v.outline().chapters.map((c) => ({
            key: c.id,
            id: c.id,
            title: c.title,
            scenes: v.scenes(c).map(tick),
          })),
        )
      })
      return () => h(OutlineTree, { book: 'Salt Road', chapters: chapters.value, current: open.id })
    },
  }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/p/:projectId/:lens', name: 'lens', component: { template: '<div />' } }],
  })
  const started = performance.now()
  const w = mount(Host, {
    attachTo: document.body,
    global: {
      plugins: [pinia, createShiroI18n('en'), router],
      provide: { [BackendKey]: backend },
      mixins: [counting],
    },
  })
  await flushPromises()
  const mounted = performance.now() - started
  /** What an autosave does: the scene's text is written, then the project's version ticks. */
  const save = async (words: number) => {
    await v.saveScene(open.id, `${Array.from({ length: words }, () => 'salt').join(' ')}\n`)
    forget()
    const from = performance.now()
    workspace.touch()
    await nextTick()
    return performance.now() - from
  }
  return { w, open, save, mounted }
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!

describe('the outline tree after a save', { timeout: 120_000 }, () => {
  it('draws again only the row of the scene whose word count changed', async () => {
    const { w, open, save, mounted } = await outline()
    const row = () => w.get(`[data-scene="${open.id}"]`)
    expect(w.findAll('[data-scene]')).toHaveLength(CHAPTERS * SCENES)
    expect(row().attributes('aria-label')).toContain('0 words')

    await save(7)
    expect(row().attributes('aria-label')).toContain('7 words')
    expect([...drawn.scenes]).toEqual([open.id])
    // A chapter's row shows no word count: none is drawn again.
    expect(drawn.heads.size).toBe(0)

    // The menus of every row are many components each: all of them once were drawn again.
    expect(drawn.components).toBeLessThan(CHAPTERS * SCENES)

    // How long the outline takes to follow a save, in happy-dom (not the app's figure), when asked:
    // OUTLINE_TIMES=1 pnpm --filter @shiro/ui exec vitest run test/outline-tree-redraw.test.ts
    if (process.env.OUTLINE_TIMES) {
      const times: number[] = []
      for (let i = 0; i < 15; i++) times.push(await save(8 + i))
      expect(row().attributes('aria-label')).toContain('22 words')
      console.info(
        `outline of ${CHAPTERS * SCENES} scenes: first draw ${mounted.toFixed(1)} ms, ` +
          `after a save ${median(times).toFixed(2)} ms (median of ${times.length})`,
      )
    }
    w.unmount()
  })

  it('draws no row again after a save that changed nothing the outline shows', async () => {
    const { w, save } = await outline()
    await save(3)
    // The same text again: the same words, so the same list.
    await save(3)
    expect(drawn.scenes.size).toBe(0)
    expect(drawn.heads.size).toBe(0)
    w.unmount()
  })
})
