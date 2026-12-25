import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createApp } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey, type Backend } from '../src/backend/types'
import BookColumns from '../src/components/start/BookColumns.vue'
import { createAppI18n, setSceneWord } from '../src/i18n/messages'
import { useActionsStore } from '../src/stores/actions'
import { useAiStore } from '../src/stores/ai'
import { useStartStore } from '../src/stores/start'
import { useWorkspaceStore } from '../src/stores/workspace'

// With AI's beats sheet (docs/start-with-ai, "Beats"): each scene's plan as Shiro fills it.

type Opts = { place: { scene: string }; again?: () => void; onError?: (m: string) => void }

async function sheet(
  fiction: boolean,
  plan: (o: Opts, n: number) => Promise<string[] | null> | string[] | null,
) {
  const backend = new MemoryBackend({
    P: {
      '.shiro/project.json': JSON.stringify({ id: 'P', title: 'P', schema: 1, fiction }),
    },
  })
  const pinia = createPinia()
  const app = createApp({})
  app.provide(BackendKey, backend as unknown as Backend)
  app.use(pinia)
  return app.runWithContext(async () => {
    const workspace = useWorkspaceStore()
    expect(await workspace.open('P')).toBe(true)
    const v = workspace.vault!
    const ch = await v.createFolder(v.manuscript.id, 'One')
    const a = await v.createScene(ch.id, 'Quay', undefined, '', { synopsis: 'a' })
    const b = await v.createScene(ch.id, 'Ferry', undefined, '', { synopsis: 'b' })
    let n = 0
    Object.assign(useActionsStore(), {
      runAndDeliver: async (_a: unknown, o: Opts) => {
        const beats = await plan(o, ++n)
        if (!beats) return false
        if (beats.length) await v.updateMeta(o.place.scene, { beats })
        return true
      },
    })
    const w = mount(BookColumns, {
      props: { show: 'beats' },
      attachTo: document.body,
      global: {
        plugins: [pinia, createAppI18n('en')],
        provide: { [BackendKey]: backend },
      },
    })
    await flushPromises()
    return { w, start: useStartStore(), ai: useAiStore(), a: a.id, b: b.id }
  })
}

describe('the beats sheet', () => {
  it('shows why Shiro could not plan a scene on its card and in the contents, while the run goes on', async () => {
    let release: () => void = () => {}
    const held = new Promise<void>((r) => (release = r))
    const { w, start } = await sheet(true, async (o, n) => {
      if (n === 1) return (o.onError?.('prompt is too long'), null)
      await held
      return ['Beat.']
    })
    const run = start.beatsJob.start(start.unplanned())
    await vi.waitFor(() => expect(start.beatsJob.job?.failed).toHaveLength(1))
    await flushPromises()
    expect(start.beatsJob.job?.state).toBe('running')
    expect(w.find('[data-testid="beats-scene-failed"]').exists()).toBe(true)
    expect(w.find('[data-testid="beats-toc-failed"]').attributes('aria-label')).toBe(
      'Shiro could not plan this scene.',
    )
    release()
    await run
    w.unmount()
  })

  it('keeps an Undo on the card after Plan again, and says it waits for credits', async () => {
    const { w, start, ai, a } = await sheet(true, (o, n) => {
      if (n === 1) {
        useActionsStore().notice = { text: 'fields:1', undo: async () => {} }
        return ['Planned.']
      }
      ai.waitFor({ what: 'action', label: 'Plan beats', resume: o.again! })
      return null
    })
    await start.planAgain(a, 'Quieter')
    await flushPromises()
    expect(w.find('[data-testid="beats-again-undo"]').attributes('aria-label')).toBe(
      'Undo Plan again on Quay',
    )
    await start.planAgain(a)
    await flushPromises()
    expect(w.find('[data-testid="beats-again-short"]').text()).toContain('Waiting for credits')
    w.unmount()
  })

  it('says key points and sections in a book of sections', async () => {
    setSceneWord('section')
    const { w } = await sheet(false, () => ['Point.'])
    expect(w.find('nav.contents').attributes('aria-label')).toBe('Sections')
    expect(w.find('[data-testid="beats-card"]').attributes('aria-label')).toBe('Key points')
    w.unmount()
    setSceneWord('scene')
  })
})
