import { emptyLedger } from '@shiro/ai'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { createApp } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey, type Backend } from '../src/backend/types'
import AiSetupDialog from '../src/components/start/AiSetupDialog.vue'
import DraftStop from '../src/components/start/DraftStop.vue'
import { createShiroI18n } from '../src/i18n'
import { useNextScenesStore } from '../src/stores/nextScenes'
import { useSettingUpStore } from '../src/stores/settingUp'
import { useWorkspaceStore } from '../src/stores/workspace'

// The first draft on With AI's sheet (docs/start-with-ai, "The first draft"): the book drafted
// on the sheet, its stops, and Open it in Write.

/** A book on the draft step, its draft paused, with one scene still to write. */
async function pausedDraft() {
  const id = `D${Math.random().toString(36).slice(2, 8)}`
  const backend = new MemoryBackend({
    [id]: {
      '.shiro/project.json': JSON.stringify({
        id,
        title: 'The Still Lake',
        type: 'novel',
        language: 'en',
        schema: 1,
        setting_up: { by: 'ai', step: 'draft', workflow: 'idea-to-draft' },
      }),
    },
  })
  const app = createApp({})
  app.provide(BackendKey, backend as unknown as Backend)
  const pinia = createPinia()
  app.use(pinia)
  return app.runWithContext(async () => {
    const workspace = useWorkspaceStore(pinia)
    expect(await workspace.open(id)).toBe(true)
    const v = workspace.vault!
    const ch = await v.createFolder(v.manuscript.id, 'One')
    const scene = await v.createScene(ch.id, 'Dawn', undefined, '', { synopsis: 'She sits.' })
    const next = useNextScenesStore(pinia)
    next.book.hold([scene.id])
    return { id, pinia, backend, next, scene, settingUp: useSettingUpStore(pinia) }
  })
}

describe('the first draft on the sheet', () => {
  it('stays on With AI when a comment in the book is sent with its button while paused', async () => {
    const { pinia, backend, next, settingUp } = await pausedDraft()
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/', component: { template: '<div />' } }],
    })
    const push = vi.spyOn(router, 'push')
    const sent = vi.fn()
    // The book, with a comment's form in it, as the comment boxes are (CommentDraft, CommentCard).
    const DraftBook = {
      setup: () => ({ sent }),
      template:
        '<div data-testid="draft-book"><form data-testid="comment-form" @submit.prevent="sent"><textarea /><button type="submit" data-testid="comment-send">Send</button></form></div>',
    }
    const w = mount(AiSetupDialog, {
      attachTo: document.body,
      global: {
        plugins: [pinia, createShiroI18n('en'), router],
        provide: { [BackendKey as symbol]: backend },
        stubs: { DraftBook },
      },
    })
    try {
      await flushPromises()
      const $ = (id: string) => document.body.querySelector<HTMLElement>(`[data-testid="${id}"]`)
      await vi.waitFor(() => expect($('comment-send')).not.toBeNull())
      expect(next.book.job?.state).toBe('paused')
      $('comment-send')!.click()
      await flushPromises()
      expect(sent).toHaveBeenCalledTimes(1)
      // The sheet's own form did not take it for Open it in Write.
      expect(settingUp.drafting).toBe(true)
      expect(next.book.job?.state).toBe('paused')
      expect(push).not.toHaveBeenCalled()
    } finally {
      w.unmount()
    }
  })
})

/** The sheet on the paused draft, its book left out. */
function sheet(pinia: ReturnType<typeof createPinia>, backend: MemoryBackend) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: { template: '<div />' } }],
  })
  return mount(AiSetupDialog, {
    attachTo: document.body,
    global: {
      plugins: [pinia, createShiroI18n('en'), router],
      provide: { [BackendKey as symbol]: backend },
      stubs: { DraftBook: { template: '<div data-testid="draft-book" />' } },
    },
  })
}

describe('the taste check', () => {
  it('sends what the writer said in its card from the foot’s Continue writing too', async () => {
    const { pinia, backend, next } = await pausedDraft()
    next.ledger = { ...emptyLedger(), taste: 'asked' }
    const sent = vi.spyOn(next, 'tasteDone').mockResolvedValue([])
    const w = sheet(pinia, backend)
    try {
      await flushPromises()
      const $ = (id: string) => document.body.querySelector<HTMLElement>(`[data-testid="${id}"]`)
      // Said in the card (DraftStop): a chip and a few words.
      next.tastePicked = ['More dialogue']
      next.tasteSaid = 'Shorter scenes'
      await vi.waitFor(() => expect($('draft-stop-go')).not.toBeNull())
      $('draft-stop-go')!.click()
      expect(sent).toHaveBeenCalledWith('More dialogue. Shorter scenes', expect.any(String))
    } finally {
      w.unmount()
    }
  })
})

describe('the stop’s card', () => {
  it('takes the focus Pause had, and says only its title as it comes', async () => {
    const { pinia, backend, next, scene } = await pausedDraft()
    await flushPromises()
    next.book.reset()
    const w = mount(DraftStop, {
      attachTo: document.body,
      global: {
        plugins: [pinia, createShiroI18n('en')],
        provide: { [BackendKey as symbol]: backend },
      },
    })
    try {
      await flushPromises()
      expect(w.find('[data-testid="draft-stop"]').exists()).toBe(false)
      // Paused: the button pressed is gone, the focus with it.
      next.book.hold([scene.id])
      await flushPromises()
      const resume = w.find('[data-testid="draft-stop-resume"]')
      expect(document.activeElement).toBe(resume.element)
      expect(w.find('[data-testid="draft-stop"]').attributes('role')).toBeUndefined()
      expect(w.find('.title').attributes('role')).toBe('status')
    } finally {
      w.unmount()
    }
  })
})
