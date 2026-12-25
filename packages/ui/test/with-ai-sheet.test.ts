import { AiError, HOSTED_MODELS, type Adapter, type ModelHandle } from '@shiro/ai'
import { flushPromises, mount } from '@vue/test-utils'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createPinia } from 'pinia'
import { describe, expect, it, vi } from 'vitest'
import { createApp } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey, type Backend } from '../src/backend/types'
import CommandPalette from '../src/components/shell/CommandPalette.vue'
import CreditCard from '../src/components/shell/CreditCard.vue'
import AiSetupDialog from '../src/components/start/AiSetupDialog.vue'
import WithAiRail from '../src/components/start/WithAiRail.vue'
import { createShiroI18n } from '../src/i18n'
import { useAiStore } from '../src/stores/ai'
import { useOutlineDraftStore } from '../src/stores/outlineDraft'
import { useSetupCommentsStore } from '../src/stores/setupComments'
import { useSettingUpStore } from '../src/stores/settingUp'
import { useShiroStore } from '../src/stores/shiro'
import { useStartStore } from '../src/stores/start'
import { useUiStore } from '../src/stores/ui'
import { useWorkspaceStore } from '../src/stores/workspace'

// With AI's sheet as a whole (docs/start-with-ai): a credit stop on Reading, and what stays in
// reach while the sheet holds the window.

const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile

/** A book on Reading, not read yet, whose model Shiro Cloud stops for want of a plan. */
async function reading() {
  const id = `S${Math.random().toString(36).slice(2, 8)}`
  const backend = new MemoryBackend({
    [id]: {
      '.shiro/project.json': JSON.stringify({
        id,
        title: 'The Still Lake',
        type: 'non-fiction',
        language: 'en',
        schema: 1,
        setting_up: { by: 'ai', step: 'reading', workflow: 'idea-to-draft' },
      }),
      '.shiro/setting-up.json': JSON.stringify({
        braindump: 'Meditation for beginners, ten minutes a day.',
        files: [],
      }),
    },
  })
  const app = createApp({})
  app.provide(BackendKey, backend as unknown as Backend)
  const pinia = createPinia()
  app.use(pinia)
  return app.runWithContext(async () => {
    expect(await useWorkspaceStore(pinia).open(id)).toBe(true)
    const ai = useAiStore(pinia)
    let calls = 0
    const adapter: Adapter = {
      // eslint-disable-next-line require-yield
      async *stream() {
        calls++
        // As Shiro Cloud's 402 is said: the card is up, and the call throws its stop.
        ai.stop = 'plan'
        throw new AiError('No', 'plan')
      },
    }
    const handle: ModelHandle = { adapter, id: 'm', name: 'Test model', profile }
    vi.spyOn(ai, 'handle').mockResolvedValue(handle)
    const start = useStartStore(pinia)
    await vi.waitFor(() => expect(start.state).toBeTruthy())
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/', component: { template: '<div />' } }],
    })
    const global = {
      plugins: [pinia, createShiroI18n('en'), router],
      provide: { [BackendKey as symbol]: backend },
    }
    const card = mount(CreditCard, { attachTo: document.body, global })
    const sheet = mount(AiSetupDialog, { attachTo: document.body, global })
    await flushPromises()
    const $ = (id: string) => document.body.querySelector<HTMLElement>(`[data-testid="${id}"]`)
    const done = () => {
      sheet.unmount()
      card.unmount()
    }
    return { id, ai, start, $, done, calls: () => calls, pinia, backend }
  })
}

describe('a credit stop on the With AI sheet', () => {
  it('offers the plans and Try again on Reading itself', async () => {
    const { start, $, done, calls, pinia } = await reading()
    try {
      await vi.waitFor(() => expect(start.failed).toBe('credits'))
      await flushPromises()
      expect($('start-credits')?.textContent).toMatch(/Waiting for credits/)
      // The credit card's own way on, on the stage, in the card's words.
      const go = $('start-credit-go')
      expect(go?.textContent?.trim()).toBe('Upgrade now')
      expect(go?.textContent?.trim()).toBe($('credit-go')?.textContent?.trim())
      go!.click()
      await flushPromises()
      expect(useUiStore(pinia).plans).toEqual({})
      // And Try again, which reads again.
      expect(calls()).toBe(1)
      $('start-failure-again')!.click()
      await vi.waitFor(() => expect(calls()).toBe(2))
      // The ways out stay: another idea, or a blank book.
      expect($('start-change-idea')).not.toBeNull()
      expect($('start-blank')).not.toBeNull()
    } finally {
      done()
    }
  })

  it('leaves the credit card in reach while the sheet holds the window', async () => {
    const { start, $, done, pinia } = await reading()
    try {
      await vi.waitFor(() => expect(start.failed).toBe('credits'))
      await flushPromises()
      // The shell behind is inert until the book is made (AppShell reads this).
      expect(useSettingUpStore(pinia).holding).toBe(true)
      const card = $('credit-card')
      expect(card).not.toBeNull()
      // Neither hidden from screen readers nor out of the pointer's reach, as reka's modal left it.
      expect(card!.closest('[aria-hidden="true"]')).toBeNull()
      expect(document.body.style.pointerEvents).not.toBe('none')
      // The sheet above it all the same: its own veil, and drawn over by the card (base.css).
      expect(card!.classList.contains('over-sheet')).toBe(true)
      expect(document.body.querySelector('.shiro-overlay')).not.toBeNull()
    } finally {
      done()
    }
  })
})

describe('the sheet for a screen reader', () => {
  it('says how far a stage is in one place, not on the rail as well', async () => {
    const { pinia, done } = await reading()
    try {
      const rail = mount(WithAiRail, {
        props: { detail: '3 of 12 scenes', progress: 0.25 },
        global: { plugins: [pinia, createShiroI18n('en')] },
      })
      expect(rail.text()).toContain('3 of 12 scenes')
      expect(rail.find('[role="status"]').exists()).toBe(false)
      rail.unmount()
    } finally {
      done()
    }
  })
})

describe('the sheet in a narrow window', () => {
  // jsdom applies no media query: the phone rule is read from the sheet's own styles.
  const sfc = readFileSync(resolve(__dirname, '../src/components/start/AiSetupDialog.vue'), 'utf8')
  const phone = sfc.slice(sfc.lastIndexOf('@media (max-width: 699px)'))

  it('hides the Enter hints only, never the run’s state or the draft’s cost', () => {
    expect(phone).toMatch(/\.enter-hint \{\s*display: none;/)
    expect(phone).not.toMatch(/\.or \{\s*display: none;/)
    // The lines that share the hints' look carry no hint's class.
    for (const id of ['setting-up-job-state', 'draft-estimate', 'start-estimate'])
      for (const tag of sfc.split('<').filter((x) => x.includes(`data-testid="${id}"`)))
        expect(tag).not.toContain('enter-hint')
    expect(sfc.match(/class="or enter-hint"/g)).toHaveLength(2)
  })
})

describe('the last look', () => {
  it('says an outline of one chapter in the singular, in the four languages', () => {
    const one = {
      en: /one chapter,/,
      fr: /d’un chapitre,/,
      de: /einem Kapitel,/,
      es: /un capítulo,/,
    }
    for (const [l, re] of Object.entries(one)) {
      const { t } = createShiroI18n(l as 'en').global
      expect(t('start.makes.outline', { n: 1 }, 1)).toMatch(re)
      expect(t('start.makes.outline', { n: 12 }, 12)).toMatch(/12/)
      expect(t('start.makes.outline', { n: 12 }, 12)).not.toMatch(re)
    }
  })
})

describe('tips after the sheet’s ✕', () => {
  it('are held back in the book the sheet is on, not on Home', async () => {
    const { id, pinia, done } = await reading()
    try {
      const settingUp = useSettingUpStore(pinia)
      expect(settingUp.showing).toBe(true)
      // In the book: the sheet is in the window.
      expect(settingUp.sheetIn(id)).toBe(true)
      // Home after ✕ (no book in the route), the book still open behind it: nothing holds them.
      expect(settingUp.sheetIn(undefined)).toBe(false)
      expect(settingUp.sheetIn('another')).toBe(false)
    } finally {
      done()
    }
  })
})

describe('the command palette over the sheet', () => {
  it('offers nothing that acts on the book behind, and does not leave a book being made', async () => {
    const { id, pinia, start, done, backend } = await reading()
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', name: 'home', component: { template: '<div />' } },
        { path: '/b/:projectId/:lens', name: 'lens', component: { template: '<div />' } },
        { path: '/settings/:section?', name: 'settings', component: { template: '<div />' } },
      ],
    })
    await router.push({ name: 'lens', params: { projectId: id, lens: 'board' } })
    const palette = mount(CommandPalette, {
      attachTo: document.body,
      global: {
        plugins: [pinia, createShiroI18n('en'), router],
        provide: { [BackendKey as symbol]: backend },
      },
    })
    try {
      useUiStore(pinia).paletteOpen = true
      await flushPromises()
      // Every command, by its sign.
      const input = document.body.querySelector<HTMLInputElement>('[role="combobox"]')!
      input.value = '>'
      input.dispatchEvent(new Event('input'))
      await flushPromises()
      const labels = () =>
        [...document.body.querySelectorAll('[role="option"]')].map((o) => o.textContent ?? '')
      await vi.waitFor(() => expect(labels().length).toBeGreaterThan(0))
      expect(labels().some((l) => l.includes('Go to Home'))).toBe(true)
      expect(labels().some((l) => l.includes('Open Settings'))).toBe(true)
      expect(labels().some((l) => l.includes('New scene'))).toBe(false)
      // The book being made: nothing leaves it.
      start.making = true
      await flushPromises()
      expect(labels().some((l) => l.includes('Go to Home'))).toBe(false)
      expect(labels().some((l) => l.includes('Open Settings'))).toBe(true)
      start.making = false
      // Its outline being kept, the same.
      useOutlineDraftStore(pinia).keeping = true
      await flushPromises()
      expect(labels().some((l) => l.includes('Go to Home'))).toBe(false)
    } finally {
      palette.unmount()
      done()
    }
  })
})

describe('a comment on the outline while Write the rest runs', () => {
  it('waits for the rest, then is answered', async () => {
    const { pinia, done } = await reading()
    try {
      const shiro = useShiroStore(pinia)
      const comments = useSetupCommentsStore(pinia)
      const asked = vi
        .spyOn(shiro, 'runSetupComment')
        .mockResolvedValue({ text: 'Done.', model: 'Test model' })
      shiro.outlineWriting = true
      comments.start({ kind: 'outline' })
      const sent = comments.send('Make it one part.', 'Me')
      await flushPromises()
      // Held: no answer, and no whole new outline, under the chapters still coming.
      expect(asked).not.toHaveBeenCalled()
      expect(comments.busy).toBe(true)
      shiro.outlineWriting = false
      await sent
      expect(asked).toHaveBeenCalledOnce()
      expect(comments.threads[0]!.turns.at(-1)!.text).toBe('Done.')
    } finally {
      done()
    }
  })
})
