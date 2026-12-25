import {
  AiError,
  COVER_COMPOSITION,
  COVER_MODEL,
  HOSTED_MODELS,
  MEDIA_PICKS,
  ScriptedAdapter,
  type ModelHandle,
} from '@shiro/ai'
import type { Account, Plan } from '@shiro/core'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { createApp, nextTick, reactive, ref } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey, type Backend } from '../src/backend/types'
import AiSetupDialog from '../src/components/start/AiSetupDialog.vue'
import WithAiRail from '../src/components/start/WithAiRail.vue'
import { createShiroI18n } from '../src/i18n'
import type { Cloud } from '../src/cloud/cloud'
import { useAiStore } from '../src/stores/ai'
import { useMediaStore } from '../src/stores/media'
import StartCovers from '../src/components/start/StartCovers.vue'
import { keptCovers } from '../src/coverPictures'
import { usePublishStore } from '../src/stores/publish'
import { useSettingUpStore } from '../src/stores/settingUp'
import { COVER_REVEAL_MS, NO_COVER, OWN_COVER, useStartCoverStore } from '../src/stores/startCover'
import { useStartStore } from '../src/stores/start'
import { useWorkspaceStore } from '../src/stores/workspace'

// The kept file is drawn on a canvas, which jsdom has not: the cover is drawn as a blank.
vi.mock('../src/components/publish/coverType', async (real) => ({
  ...(await real<typeof import('../src/components/publish/coverType')>()),
  setCoverType: async () => document.createElement('canvas'),
  canvasBlob: async () => new Blob([new Uint8Array([9])], { type: 'image/png' }),
}))

// With AI's cover (docs/start-with-ai, "The cover"): FLUX.2 klein unless the writer chose another
// model, on whoever pays for images (their key, else a plan on Shiro Cloud), three covers made
// in the background, one refined from its own picture.

const pick = (id: string) => MEDIA_PICKS.find((m) => m.id === id)!

/** A writer on `plan`, signed in to Shiro Cloud. */
function writer(plan: Plan | null) {
  const account = {
    id: 'u1',
    email: 'ines@example.com',
    name: 'Ines',
    newsletter: 'off',
    locale: 'en',
    plan,
    storage: { used: 0, limit: 1e9 },
    createdAt: '2026-11-01T00:00:00Z',
  } as Account
  const cloud = {
    state: reactive({ account: plan ? account : null, offlineMode: false, locked: false }),
    token: 'tok',
    reconnect: async () => false,
    api: { base: 'https://api.test' },
  } as unknown as Cloud
  const backend = Object.assign(new MemoryBackend({}), { cloud })
  const app = createApp({})
  app.provide(BackendKey, backend as unknown as Backend)
  const pinia = createPinia()
  app.use(pinia)
  return app.runWithContext(() => ({ ai: useAiStore(pinia), media: useMediaStore(pinia) }))
}

describe('the cover model', () => {
  it('is FLUX.2 klein on Shiro Cloud for a plan with hosted AI', () => {
    const { media } = writer('cloud')
    expect(media.coverChoice()).toMatchObject({ model: { id: COVER_MODEL }, route: 'shiro' })
  })

  it('runs on the writer’s own Replicate key before Shiro Cloud', () => {
    const { ai, media } = writer('cloud')
    ai.keyed = { replicate: true }
    expect(media.coverChoice()).toMatchObject({ model: { id: COVER_MODEL }, route: 'replicate' })
  })

  it('is another image model where klein does not run: a fal key alone', () => {
    const { ai, media } = writer(null)
    ai.keyed = { fal: true }
    expect(media.coverChoice()).toMatchObject({
      model: { pick: 'bytedance/seedream-5-pro' },
      route: 'fal',
    })
  })

  it('is nothing without a key or a plan that pays for images', () => {
    expect(writer('free').media.coverChoice()).toBeNull()
  })

  it('stays the model the writer chose for covers, until they choose klein again', () => {
    const { media } = writer('cloud')
    media.setCoverModel('openai/gpt-image-2.6-flare')
    expect(media.coverChoice()?.model.id).toBe('openai/gpt-image-2.6-flare')
    // The model drafts start with is not changed by it.
    expect(media.defaultChoice('image')?.model.id).toBe('prunaai/p-image')
    media.setCoverModel(COVER_MODEL)
    expect(media.coverChoice()?.model.id).toBe(COVER_MODEL)
  })
})

const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
const LAKE =
  'A single seated figure seen from behind on a stone at the edge of a still mountain lake at dawn.'
const COVERS = {
  covers: [
    { look: 'Watercolour', prompt: `${LAKE} In watercolour.`, type: 'cormorant' },
    { look: 'Photograph', prompt: `${LAKE} On film.`, type: 'montserrat' },
    { look: 'Engraving', prompt: `${LAKE} As a wood engraving.`, type: 'fell' },
  ],
}

/** A book on With AI's last look: read, its steps written, and an image model that runs. */
async function lastLook(o: { model?: boolean; replies?: number } = {}) {
  const id = `C${Math.random().toString(36).slice(2, 8)}`
  const backend = new MemoryBackend({
    [id]: {
      '.shiro/project.json': JSON.stringify({
        id,
        title: 'The Still Lake',
        type: 'non-fiction',
        language: 'en',
        schema: 1,
        setting_up: { by: 'ai', step: 'setup', workflow: 'idea-to-draft' },
      }),
      '.shiro/setting-up.json': JSON.stringify({
        braindump: 'Meditation for beginners, ten minutes a day.',
        files: [],
        reading: {
          fiction: false,
          genre: null,
          template: null,
          structure: '',
          words: 40000,
          found: [],
          missing: [],
          answers: {},
          plan: [],
        },
        written: { steps: [], ask: [] },
      }),
    },
  })
  const app = createApp({})
  app.provide(BackendKey, backend as unknown as Backend)
  const pinia = createPinia()
  app.use(pinia)
  return app.runWithContext(async () => {
    expect(await useWorkspaceStore(pinia).open(id)).toBe(true)
    const adapter = new ScriptedAdapter(
      // Asked again, Shiro describes others.
      Array.from({ length: o.replies ?? 1 }, (_, i) => ({
        text: JSON.stringify(
          i
            ? { covers: COVERS.covers.map((c) => ({ ...c, prompt: `${c.prompt} At dusk.` })) }
            : COVERS,
        ),
      })),
    )
    const handle: ModelHandle = { adapter, id: 'm', name: 'Test model', profile }
    vi.spyOn(useAiStore(pinia), 'handle').mockResolvedValue(handle)
    const media = useMediaStore(pinia)
    vi.spyOn(media, 'coverChoice').mockReturnValue(
      o.model === false ? null : { model: pick(COVER_MODEL), route: 'shiro' },
    )
    let n = 0
    const run = vi
      .spyOn(media, 'run')
      .mockImplementation(async () => ({ urls: [`https://x/${++n}.jpg`], seed: n }))
    // The picture is fetched as soon as it is made: its link does not last.
    const fetched = vi.spyOn(media, 'fetchTry').mockImplementation(
      async (t) =>
        ({
          data: new Uint8Array([1, 2, 3]),
          ext: 'jpg',
          generated: { provider: t.route, model: t.model.id, prompt: t.ask.prompt, seed: t.seed },
        }) as Awaited<ReturnType<typeof media.fetchTry>>,
    )
    const start = useStartStore(pinia)
    await vi.waitFor(() => expect(start.state?.written).toBeTruthy(), { timeout: 5000 })
    return {
      id,
      start,
      cover: useStartCoverStore(pinia),
      ai: useAiStore(pinia),
      media,
      adapter,
      run,
      fetched,
      pinia,
      backend,
    }
  })
}

describe("With AI's covers", () => {
  it('describes three and makes them, art without letters at 2:3, each with its typeface', async () => {
    const { start, cover, adapter, run, fetched } = await lastLook()
    await cover.prepare()
    await vi.waitFor(() => expect(cover.list.every((c) => c.tries.length === 1)).toBe(true))
    expect(cover.list.map((c) => c.look)).toEqual(['Watercolour', 'Photograph', 'Engraving'])
    expect(JSON.stringify(adapter.requests[0]!.messages)).toContain('The Still Lake')
    expect(run).toHaveBeenCalledTimes(3)
    const asked = run.mock.calls.map((c) => c[1])
    expect(asked.every((a) => a.shape === '2:3' && a.prompt.endsWith(COVER_COMPOSITION))).toBe(true)
    expect(asked.some((a) => a.references)).toBe(false)
    expect(fetched).toHaveBeenCalledTimes(3)
    expect(cover.list[0]!.tries[0]!.art.type).toBe('image/jpeg')
    expect(cover.list[0]!.tries[0]!.shown).toMatch(/^blob:/)
    expect(cover.list.map((c) => c.type)).toEqual(['cormorant', 'montserrat', 'fell'])
    // The title and the pen name are set by the app, in the card's typeface.
    expect(cover.textFor(cover.list[0])).toMatchObject({
      title: 'The Still Lake',
      face: 'cormorant',
    })
    // Kept for the book, but not the pictures: their links do not last.
    expect(start.state?.cover?.ideas).toEqual(COVERS.covers)
    // The first is picked until the writer picks another.
    expect(cover.picked).toBe('0')
    cover.pick('2')
    expect(start.answers.cover).toBe('2')
    expect(cover.pickedTry?.url).toBe(cover.list[2]!.tries[0]!.url)
    // No cover: the book is made without one.
    cover.pick(NO_COVER)
    expect(cover.picked).toBe(NO_COVER)
    expect(await cover.keep()).toBe(false)
    // Prepared again (the sheet opened again), nothing is made twice.
    await cover.prepare()
    expect(run).toHaveBeenCalledTimes(3)
    expect(adapter.requests).toHaveLength(1)
  })

  it('makes the writer’s own, picked', async () => {
    const { cover, run } = await lastLook()
    await cover.prepare()
    await cover.own('A lighthouse in fog, linocut')
    expect(cover.picked).toBe(OWN_COVER)
    expect(cover.list.at(-1)).toMatchObject({
      key: OWN_COVER,
      idea: 'A lighthouse in fog, linocut',
    })
    expect(run.mock.calls.at(-1)![1].prompt).toMatch(/^A lighthouse in fog, linocut /)
  })

  it('says a credit stop on the ideas on the step, with no card in the corner', async () => {
    const { cover, ai } = await lastLook()
    const stopped: ModelHandle = {
      adapter: {
        // eslint-disable-next-line require-yield
        async *stream() {
          throw new AiError('No', 'plan', 'used')
        },
      },
      id: 'm',
      name: 'Test model',
      profile,
    }
    vi.mocked(ai.handle).mockResolvedValue(stopped)
    await cover.prepare()
    expect(cover.ideasFailed).toEqual({ kind: 'plan' })
    expect(ai.stop).toBeNull()
  })

  it('runs nothing, not even the ideas, without an image model', async () => {
    const { cover, adapter, run } = await lastLook({ model: false })
    expect(cover.available).toBe(false)
    await cover.prepare()
    expect(adapter.requests).toHaveLength(0)
    expect(run).not.toHaveBeenCalled()
    expect(cover.list).toEqual([])
  })

  it('shows the picked one on the rail from the cover step, the branch before it', async () => {
    const { start, cover, pinia, backend } = await lastLook()
    await cover.prepare()
    await vi.waitFor(() => expect(cover.list.every((c) => c.tries.length === 1)).toBe(true))
    const rail = mount(WithAiRail, {
      global: {
        plugins: [pinia, createShiroI18n('en')],
        provide: { [BackendKey as symbol]: backend },
      },
    })
    // Still answering the questions: the covers are being made, unseen.
    expect(rail.find('[data-testid="with-ai-cover"]').exists()).toBe(true)
    expect(rail.find('[data-testid="with-ai-cover-picked"]').exists()).toBe(false)
    // On the cover step, after its few seconds of making, the one picked, then the one the
    // writer picks instead.
    vi.useFakeTimers()
    start.patch({ at: 'cover' })
    // The step's cards show: they play their making.
    cover.reveal()
    await nextTick()
    expect(cover.revealing).toBe(true)
    expect(rail.find('[data-testid="with-ai-cover-picked"]').exists()).toBe(false)
    vi.advanceTimersByTime(COVER_REVEAL_MS)
    vi.useRealTimers()
    await vi.waitFor(() =>
      expect(rail.find('[data-testid="with-ai-cover-picked"] img').attributes('src')).toBe(
        cover.list[0]!.tries[0]!.shown,
      ),
    )
    cover.pick('2')
    await vi.waitFor(() =>
      expect(rail.find('[data-testid="with-ai-cover-picked"] img').attributes('src')).toBe(
        cover.list[2]!.tries[0]!.shown,
      ),
    )
    // Back to an earlier question, the pick stays; No cover gives the branch back.
    start.patch({ at: 'book' })
    await rail.vm.$nextTick()
    expect(rail.find('[data-testid="with-ai-cover-picked"]').exists()).toBe(true)
    cover.pick(NO_COVER)
    await rail.vm.$nextTick()
    expect(rail.find('[data-testid="with-ai-cover-picked"]').exists()).toBe(false)
    expect(rail.find('[data-testid="with-ai-cover"]').exists()).toBe(true)
    rail.unmount()
  })

  it('plays making them for three seconds the first time the step opens, never again', async () => {
    const { start, cover, pinia, backend } = await lastLook()
    await cover.prepare()
    await vi.waitFor(() => expect(cover.list.every((c) => c.tries.length === 1)).toBe(true))
    const mountStep = () =>
      mount(StartCovers, {
        global: {
          plugins: [pinia, createShiroI18n('en')],
          provide: { [BackendKey as symbol]: backend },
        },
      })
    // Ready, though the writer has not reached the step: nothing is played before it, nor on
    // the last look, which carries the cover step's id.
    start.patch({ at: 'cover' })
    await nextTick()
    expect(cover.revealing).toBe(false)
    expect(start.state?.cover?.seen).toBeFalsy()
    vi.useFakeTimers()
    let step = mountStep()
    try {
      await nextTick()
      // The covers are made already, yet the step shows them being made.
      expect(cover.revealing).toBe(true)
      expect(start.state?.cover?.seen).toBe(true)
      expect(step.findAll('[data-testid="cover-art"]')).toHaveLength(0)
      expect(step.findAll('.frame.loading')).toHaveLength(3)
      expect(step.find('[data-testid="start-cover-0"]').attributes('disabled')).toBeDefined()
      expect(step.attributes('aria-busy')).toBe('true')
      vi.advanceTimersByTime(COVER_REVEAL_MS - 1)
      await nextTick()
      expect(cover.revealing).toBe(true)
      vi.advanceTimersByTime(1)
      await nextTick()
      // Three seconds only: then the covers, the first picked.
      expect(cover.revealing).toBe(false)
      expect(step.findAll('[data-testid="cover-art"]')).toHaveLength(3)
      expect(step.find('[data-testid="start-cover-0"]').attributes('aria-checked')).toBe('true')
      // Back to an earlier question and on again: the covers show at once.
      step.unmount()
      start.patch({ at: 'book' })
      await nextTick()
      start.patch({ at: 'cover' })
      step = mountStep()
      await nextTick()
      expect(cover.revealing).toBe(false)
      expect(step.findAll('[data-testid="cover-art"]')).toHaveLength(3)
    } finally {
      vi.useRealTimers()
      step.unmount()
    }
  })
})

describe('the cover step on the sheet', () => {
  /** The sheet on the cover question, its three made. */
  async function onSheet() {
    const book = await lastLook()
    await book.cover.prepare()
    await vi.waitFor(() => expect(book.cover.list.every((c) => c.tries.length === 1)).toBe(true))
    book.start.patch({ at: 'cover', cover: { ...book.start.state!.cover, seen: true } })
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/', component: { template: '<div />' } }],
    })
    const w = mount(AiSetupDialog, {
      attachTo: document.body,
      global: {
        plugins: [book.pinia, createShiroI18n('en'), router],
        provide: { [BackendKey as symbol]: book.backend },
      },
    })
    await flushPromises()
    const $ = (id: string) => document.body.querySelector<HTMLElement>(`[data-testid="${id}"]`)
    return { ...book, w, $ }
  }

  it('has Skip on the cover question and none on the last look', async () => {
    const { w, $, start, cover } = await onSheet()
    try {
      await vi.waitFor(() => expect($('start-covers')).not.toBeNull())
      expect($('setting-up-cover-skip')).not.toBeNull()
      $('setting-up-next')!.click()
      await flushPromises()
      // Next keeps the cover showing picked: it is the writer's now.
      expect(start.answers.cover).toBe('0')
      // The last look carries the cover step's id: still no Skip there, and no making played.
      await vi.waitFor(() => expect($('start-covers')).toBeNull())
      expect(start.state?.at).toBe('cover')
      expect($('setting-up-next')!.textContent).toMatch(/Make/)
      expect($('setting-up-cover-skip')).toBeNull()
      expect(cover.revealing).toBe(false)
    } finally {
      w.unmount()
    }
  })
})

/** A promise and its resolve, for a picture that lands when the test says. */
function later<T>() {
  let done!: (v: T) => void
  const p = new Promise<T>((r) => (done = r))
  return { p, done }
}

describe('the cover picked', () => {
  it('is Shiro’s first idea, not the first picture to arrive, and a click on it is kept', async () => {
    const { start, cover, run, pinia, backend } = await lastLook()
    const first = later<{ urls: string[]; seed: number }>()
    run.mockImplementation(async (_c, a) =>
      a.prompt.includes('In watercolour') ? first.p : { urls: ['https://x/n.jpg'], seed: 2 },
    )
    await cover.prepare()
    await vi.waitFor(() => expect(cover.list[1]!.tries).toHaveLength(1))
    // Cards 2 and 3 landed; the first idea is still the pick, on its way.
    expect(cover.picked).toBe('0')
    first.done({ urls: ['https://x/1.jpg'], seed: 1 })
    await vi.waitFor(() => expect(cover.list[0]!.tries).toHaveLength(1))
    expect(cover.picked).toBe('0')
    const step = mount(StartCovers, {
      global: {
        plugins: [pinia, createShiroI18n('en')],
        provide: { [BackendKey as symbol]: backend },
      },
    })
    try {
      await vi.waitFor(() => expect(cover.revealing).toBe(false), { timeout: 5000 })
      await step.vm.$nextTick()
      // The cover showing picked, clicked: recorded, and the step goes on.
      await step.get('[data-testid="start-cover-0"]').trigger('click')
      expect(start.answers.cover).toBe('0')
      expect(step.emitted('again')).toHaveLength(1)
    } finally {
      step.unmount()
    }
  }, 15000)

  it('is waited for at Make while its picture is on its way, then kept', async () => {
    const { cover, run, pinia } = await lastLook()
    const slow = later<{ urls: string[]; seed: number }>()
    run.mockImplementation(async () => slow.p)
    await cover.prepare()
    cover.pick('1')
    const setCover = vi.spyOn(usePublishStore(pinia), 'setCover')
    const kept = cover.keep()
    await new Promise((r) => setTimeout(r, 20))
    expect(setCover).not.toHaveBeenCalled()
    slow.done({ urls: ['https://x/1.jpg'], seed: 1 })
    expect(await kept).toBe(true)
    expect(setCover).toHaveBeenCalledTimes(1)
  })

  it('is given up on at Make after the wait, the book made without it', async () => {
    const { cover, run } = await lastLook()
    run.mockImplementation(() => new Promise(() => {}))
    await cover.prepare()
    cover.pick('1')
    expect(cover.keeps).toBe(true)
    expect(await cover.keep(30)).toBe(false)
  })
})

describe('covers made without a press', () => {
  it('ask without agreeing to extra credits, and say a stop on the step, no card', async () => {
    const { cover, run, ai, media } = await lastLook()
    run.mockRejectedValue(new AiError('Images use credits', 'credits'))
    const before = media.defaultChoice('image')?.model.id
    await cover.prepare()
    await vi.waitFor(() => expect(cover.list.every((c) => c.state === 'failed')).toBe(true))
    expect(run.mock.calls.every((c) => c[2]?.pressed === false)).toBe(true)
    expect(cover.list[0]!.failure).toEqual({ kind: 'credits' })
    expect(ai.stop).toBeNull()
    expect(media.defaultChoice('image')?.model.id).toBe(before)
  })

  it('send no extra-credits header to Shiro Cloud, and leave the model last used alone', async () => {
    const { ai, media } = writer('cloud')
    const runner = vi.spyOn(ai, 'mediaRunner').mockResolvedValue(null)
    const c = media.coverChoice()!
    await media.run(c, { prompt: 'A lake', shape: '2:3' }, { pressed: false })
    expect(runner).toHaveBeenLastCalledWith('shiro', false)
    await media.run(c, { prompt: 'A lake', shape: '2:3' })
    expect(runner).toHaveBeenLastCalledWith('shiro', true)
  })

  it('never run in a book set to Local', async () => {
    const { cover, ai, run, adapter } = await lastLook()
    await ai.setProject({ kind: 'local' })
    expect(cover.available).toBe(false)
    await cover.prepare()
    expect(run).not.toHaveBeenCalled()
    expect(adapter.requests).toHaveLength(0)
  })

  it('never run with AI in the chat only', async () => {
    const { cover, ai, run, adapter } = await lastLook()
    ai.reach = 'chat'
    try {
      expect(cover.available).toBe(false)
      await cover.prepare()
      expect(run).not.toHaveBeenCalled()
      expect(adapter.requests).toHaveLength(0)
    } finally {
      // Kept on the device: the tests after this one have AI everywhere again.
      ai.reach = 'all'
    }
  })
})

describe('covers kept for the book', () => {
  it('makes nothing in the background after No cover, and what the step shows when it opens', async () => {
    const { cover, run } = await lastLook()
    cover.pick(NO_COVER)
    await cover.prepare()
    expect(run).not.toHaveBeenCalled()
    await cover.prepare(false, true)
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(3))
  })

  it('shows the pictures fetched before when the book is opened again, without making them', async () => {
    const { id, cover, run, start } = await lastLook()
    await cover.prepare()
    await vi.waitFor(() => expect(cover.list.every((c) => c.tries.length === 1)).toBe(true))
    await vi.waitFor(async () => expect(Object.keys(await keptCovers(id))).toHaveLength(3))
    // The book closed and opened: the cards are emptied, the pictures kept on the device.
    cover.reset()
    expect(cover.list.every((c) => !c.tries.length)).toBe(true)
    await cover.prepare()
    expect(cover.list.every((c) => c.tries.length === 1)).toBe(true)
    expect(cover.list[0]!.tries[0]!.shown).toMatch(/^blob:/)
    expect(run).toHaveBeenCalledTimes(3)
    // Picked, only the one picked is made again where the device kept nothing.
    cover.reset()
    start.patch({ cover: { ...start.state!.cover, own: 'A lighthouse in fog' } })
    cover.pick(OWN_COVER)
    await cover.prepare()
    expect(run).toHaveBeenCalledTimes(4)
  })

  it('lets go of them when the setting up ends', async () => {
    const { id, cover, pinia } = await lastLook()
    await cover.prepare()
    await vi.waitFor(async () => expect(Object.keys(await keptCovers(id))).toHaveLength(3))
    await useSettingUpStore(pinia).save(null)
    expect(await keptCovers(id)).toEqual({})
  })

  it('cancels the pictures on their way when the book closes', async () => {
    const { cover, run } = await lastLook()
    run.mockImplementation(() => new Promise(() => {}))
    await cover.prepare()
    const signals = run.mock.calls.map((c) => c[2]!.signal!)
    expect(signals).toHaveLength(3)
    cover.reset()
    expect(signals.every((x) => x.aborted)).toBe(true)
  })
})

describe('Made with', () => {
  it('makes the three again with the new model, dropping what the old one sends late', async () => {
    const { cover, run, media } = await lastLook()
    const old = later<{ urls: string[]; seed: number }>()
    run.mockImplementation(async (c) =>
      c.model.id === COVER_MODEL ? old.p : { urls: ['https://x/new.jpg'], seed: 7 },
    )
    // The model chosen for covers is the one they are made with.
    const chosen = ref(COVER_MODEL)
    vi.spyOn(media, 'coverChoice').mockImplementation(() => ({
      model: pick(chosen.value),
      route: 'shiro',
    }))
    vi.spyOn(media, 'setCoverModel').mockImplementation((id) => (chosen.value = id))
    await cover.prepare()
    expect(cover.list.every((c) => c.state === 'busy')).toBe(true)
    cover.useModel('openai/gpt-image-2.6-flare')
    expect(run).toHaveBeenCalledTimes(6)
    await vi.waitFor(() => expect(cover.list.every((c) => c.tries.length === 1)).toBe(true))
    old.done({ urls: ['https://x/old.jpg'], seed: 1 })
    await new Promise((r) => setTimeout(r, 10))
    expect(cover.list.map((c) => c.tries.map((t) => t.url))).toEqual([
      ['https://x/new.jpg'],
      ['https://x/new.jpg'],
      ['https://x/new.jpg'],
    ])
    expect(cover.list.every((c) => c.tries[0]!.model.id !== COVER_MODEL)).toBe(true)
  })

  it('says what three cost on a dearer model before making them', async () => {
    const { cover, media } = await lastLook()
    vi.spyOn(media, 'choices').mockReturnValue([
      { model: pick(COVER_MODEL), route: 'shiro' },
      { model: pick('openai/gpt-image-2.6-flare'), route: 'shiro' },
    ])
    const c = cover.costOf('openai/gpt-image-2.6-flare')
    expect(c?.dearer).toBe(true)
    expect(c?.credits).toBeGreaterThan(60)
    expect(cover.costOf(COVER_MODEL)).toMatchObject({ dearer: false, credits: 60 })
  })
})

describe('the writer’s own cover and the three again', () => {
  it('can be reworded or removed, the pick going back to Shiro’s', async () => {
    const { cover, start } = await lastLook()
    await cover.prepare()
    await cover.own('A lighthouse in fog, linocut')
    expect(cover.picked).toBe(OWN_COVER)
    cover.dropOwn()
    expect(start.state?.cover?.own).toBeUndefined()
    expect(cover.list.some((c) => c.key === OWN_COVER)).toBe(false)
    expect(cover.picked).toBe('0')
  })

  it('offers to describe the three again when the kind of book changes', async () => {
    const { cover, start, adapter, run } = await lastLook({ replies: 2 })
    await cover.prepare()
    await vi.waitFor(() => expect(cover.list.every((c) => c.tries.length === 1)).toBe(true))
    expect(start.state?.cover?.kind).toBe('non-fiction')
    expect(cover.stale).toBe(false)
    start.setAnswers({ kind: 'fiction' })
    expect(cover.stale).toBe(true)
    // Offered, never on its own.
    expect(adapter.requests).toHaveLength(1)
    cover.again()
    await vi.waitFor(() => expect(cover.list.filter((c) => c.tries.length === 1)).toHaveLength(3))
    expect(adapter.requests).toHaveLength(2)
    expect(cover.list[0]!.idea).toMatch(/At dusk\.$/)
    expect(run).toHaveBeenCalledTimes(6)
    expect(cover.stale).toBe(false)
  })

  it('moves along the covers with the arrow keys', async () => {
    const { cover, pinia, backend, start } = await lastLook()
    await cover.prepare()
    await vi.waitFor(() => expect(cover.list.every((c) => c.tries.length === 1)).toBe(true))
    start.patch({ cover: { ...start.state!.cover, seen: true } })
    const step = mount(StartCovers, {
      attachTo: document.body,
      global: {
        plugins: [pinia, createShiroI18n('en')],
        provide: { [BackendKey as symbol]: backend },
      },
    })
    try {
      await step.vm.$nextTick()
      const card = (k: string) => step.get(`[data-testid="start-cover-${k}"]`)
      ;(card('0').element as HTMLElement).focus()
      await card('0').trigger('keydown', { key: 'ArrowRight' })
      expect(document.activeElement).toBe(card('1').element)
      await card('1').trigger('keydown', { key: 'ArrowLeft' })
      expect(document.activeElement).toBe(card('0').element)
      await card('0').trigger('keydown', { key: 'ArrowLeft' })
      expect(document.activeElement).toBe(card('2').element)
    } finally {
      step.unmount()
    }
  })

  it('says only what the step can do', () => {
    const i18n = createShiroI18n('en')
    expect(i18n.global.t('start.cover.line')).not.toMatch(/change something/)
  })
})
