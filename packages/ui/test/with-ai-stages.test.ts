import {
  HOSTED_MODELS,
  ScriptedAdapter,
  type Adapter,
  type ChatRequest,
  type ModelHandle,
} from '@shiro/ai'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey, type Backend } from '../src/backend/types'
import SetupScreen from '../src/components/home/SetupScreen.vue'
import AiSetupDialog from '../src/components/start/AiSetupDialog.vue'
import { createShiroI18n } from '../src/i18n'
import { useAiStore } from '../src/stores/ai'
import { useNextScenesStore } from '../src/stores/nextScenes'
import { useOutlineDraftStore } from '../src/stores/outlineDraft'
import { useSetupCommentsStore } from '../src/stores/setupComments'
import { useSettingUpStore } from '../src/stores/settingUp'
import { useShiroStore } from '../src/stores/shiro'
import { useStartStore } from '../src/stores/start'
import { useWorkspaceStore } from '../src/stores/workspace'

// With AI's sheet as the writer goes through it (docs/start-with-ai): what it starts by itself as
// it opens on a stage, what its foot offers stage by stage, and Make the book from the last look.

const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
const braindump = 'Maëlle, a retired mapmaker, finds her late husband’s maps of an island.'

const READING = {
  fiction: true,
  genre: 'horror',
  template: '',
  structure: '',
  words: 0,
  found: ['Maëlle and Yann'],
  missing: [],
  answers: [],
  plan: [],
}
/** A question as Shiro writes it: every field there, the ones that matter given. */
const ask = (o: Record<string, unknown>) => ({
  why: '',
  into: 'note',
  answer: '',
  suggestion: '',
  choices: [],
  picked: [],
  rows: [],
  unit: '',
  people: [],
  ...o,
})
const STEPS = {
  steps: [
    {
      title: 'The island',
      description: '',
      tip: '',
      questions: [
        ask({ type: 'line', question: 'What does it take?', answer: 'Whoever maps it' }),
        ask({
          type: 'choice',
          question: 'How does it end?',
          choices: ['She leaves', 'She stays'],
          picked: ['She stays'],
        }),
      ],
    },
  ],
}
const NF_STEPS = {
  steps: [
    {
      title: 'The reader',
      description: '',
      tip: '',
      questions: [
        ask({ type: 'text', question: 'Who are they?', answer: 'Beginners in a city' }),
        ask({ type: 'line', question: 'Why you?', answer: 'Eight years of workshops' }),
      ],
    },
  ],
}
const OUTLINE = {
  chapters: [
    {
      title: 'The inventory',
      part: '',
      scenes: [{ title: 'Yann’s desk', synopsis: 'She finds it.', beat: '', card: '' }],
    },
  ],
}

/** A model whose calls after the first `free` wait, each, until the test lets them through. */
function gate(inner: ScriptedAdapter, free = 0) {
  const held: (() => void)[] = []
  let calls = 0
  const adapter: Adapter & { requests: ChatRequest[] } = {
    requests: inner.requests,
    async *stream(req) {
      if (++calls > free) await new Promise<void>((go) => held.push(go))
      yield* inner.stream(req)
    },
  }
  return {
    adapter,
    waiting: () => held.length,
    release: () => held.shift()?.(),
  }
}
/** Replies as the scripted model gives them. */
const script = (...replies: unknown[]) =>
  new ScriptedAdapter(replies.map((r) => ({ text: JSON.stringify(r) })))

let made = 0
/**
 * The sheet open on a book at `step`, with what its setting up waits with (`setup`: an object, the
 * file's raw text, or none). The model answers `replies` in turn, unless `adapter` is given.
 */
async function sheet(
  o: {
    step: string
    setup?: Record<string, unknown> | string | null
    replies?: unknown[]
    adapter?: Adapter
    files?: Record<string, string>
    existing?: boolean
    stubs?: Record<string, unknown>
    before?: (s: {
      pinia: ReturnType<typeof createPinia>
      workspace: ReturnType<typeof useWorkspaceStore>
    }) => void | Promise<void>
  } = { step: 'reading' },
) {
  const id = `W${++made}`
  const setup =
    o.setup === undefined ? { braindump, files: [] } : o.setup === null ? undefined : o.setup
  const backend = new MemoryBackend({
    [id]: {
      '.shiro/project.json': JSON.stringify({
        id,
        title: 'The Island Not There',
        type: 'novel',
        language: 'en',
        schema: 1,
        extensions: ['people', 'places', 'timeline', 'diagrams'],
        setting_up: {
          by: 'ai',
          step: o.step,
          workflow: 'idea-to-draft',
          ...(o.existing ? { existing: true } : {}),
        },
      }),
      ...(setup !== undefined
        ? { '.shiro/setting-up.json': typeof setup === 'string' ? setup : JSON.stringify(setup) }
        : {}),
      ...(o.files ?? {}),
    },
  })
  const app = createApp({})
  app.provide(BackendKey, backend as unknown as Backend)
  const pinia = createPinia()
  app.use(pinia)
  return app.runWithContext(async () => {
    const workspace = useWorkspaceStore(pinia)
    expect(await workspace.open(id)).toBe(true)
    const scripted = new ScriptedAdapter(
      (o.replies ?? []).map((r) => ({ text: JSON.stringify(r) })),
    )
    const adapter = o.adapter ?? scripted
    const handle: ModelHandle = { adapter, id: 'm', name: 'Test model', profile }
    const ai = useAiStore(pinia)
    vi.spyOn(ai, 'handle').mockResolvedValue(handle)
    const start = useStartStore(pinia)
    // What the setting up waits with is read before the sheet opens on it.
    if (typeof setup === 'object')
      await vi.waitFor(() => expect(start.state).toBeTruthy(), { timeout: 5000 })
    await o.before?.({ pinia, workspace })
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', name: 'home', component: { template: '<div />' } },
        { path: '/b/:projectId/:lens', name: 'lens', component: { template: '<div />' } },
      ],
    })
    const w = mount(AiSetupDialog, {
      attachTo: document.body,
      global: {
        plugins: [pinia, createShiroI18n('en'), router],
        provide: { [BackendKey as symbol]: backend },
        stubs: {
          DraftBook: { template: '<div data-testid="draft-book" />' },
          DraftReview: { template: '<div data-testid="draft-review" />' },
          BookColumns: { template: '<div data-testid="book-columns" />' },
          ...o.stubs,
        },
      },
    })
    mounted.push(w)
    await flushPromises()
    const $ = (tid: string) => document.body.querySelector<HTMLElement>(`[data-testid="${tid}"]`)
    const screen = () => w.findComponent(SetupScreen)
    return {
      id,
      w,
      $,
      screen,
      router,
      pinia,
      backend,
      adapter: adapter as Adapter & { requests: ChatRequest[] },
      scripted,
      ai,
      start,
      workspace,
      settingUp: useSettingUpStore(pinia),
      draft: useOutlineDraftStore(pinia),
      shiro: useShiroStore(pinia),
      next: useNextScenesStore(pinia),
      comments: useSetupCommentsStore(pinia),
    }
  })
}
const mounted: { unmount: () => void }[] = []
afterEach(() => {
  for (const w of mounted.splice(0)) w.unmount()
  vi.useRealTimers()
  // What the AI store keeps on the device (AI in the chat only) is not the next test's.
  localStorage.clear()
  document.body.innerHTML = ''
})

/** The book read and its steps written, as Reading leaves it. */
async function questions(
  o: Parameters<typeof sheet>[0] = { step: 'reading' },
  more: unknown[] = [],
) {
  const s = await sheet({ ...o, replies: [READING, STEPS, ...more, ...(o.replies ?? [])] })
  await vi.waitFor(() => expect(s.start.state?.written).toBeTruthy(), { timeout: 5000 })
  await vi.waitFor(() => expect(s.$('setting-up-next')).not.toBeNull())
  return s
}
/** Straight to the last look, as Skip the rest goes. */
async function toLook(s: Awaited<ReturnType<typeof sheet>>) {
  ;(s.screen().vm as unknown as { toEnd: () => void }).toEnd()
  await flushPromises()
  await vi.waitFor(() => expect(s.$('setting-up-next')?.textContent).toMatch(/Make the outline/))
}

describe('the sheet opening on a stage', () => {
  it('reads the notes by itself, once, when it opens on the idea already given', async () => {
    const s = await questions()
    // Reading writes the steps in the same call: two requests, and none after.
    expect(s.adapter.requests).toHaveLength(2)
    await flushPromises()
    s.settingUp.showing = false
    await flushPromises()
    s.settingUp.showing = true
    await flushPromises()
    expect(s.adapter.requests).toHaveLength(2)
  })

  it('asks for the steps by itself, once, when the book was read but has none', async () => {
    const s = await sheet({
      step: 'reading',
      setup: { braindump, files: [], reading: { ...READING, answers: {} } },
      replies: [STEPS],
    })
    await vi.waitFor(() => expect(s.start.state?.written).toBeTruthy(), { timeout: 5000 })
    expect(s.adapter.requests).toHaveLength(1)
    // Nothing of Reading's asked: the steps' request alone.
    expect(JSON.stringify(s.adapter.requests[0]!.messages)).not.toContain('"found"')
    await flushPromises()
    expect(s.adapter.requests).toHaveLength(1)
  })
})

describe('Back on the questions', () => {
  it('is not offered on the first question, and from the last look goes to the last question', async () => {
    const s = await questions()
    expect(s.screen().vm.index).toBe(0)
    expect(s.$('setting-up-back')).toBeNull()
    await toLook(s)
    // The last question the screen asks: How it reads, after Shiro's.
    const last = (s.screen().props('ask') as { id: string }[]).at(-1)!
    expect(last.id).toBe('style')
    s.$('setting-up-back')!.click()
    await flushPromises()
    expect(document.body.querySelector('.screen')!.getAttribute('data-screen')).toBe(`q:${last.id}`)
    expect(s.$('setting-up-next')!.textContent).not.toMatch(/Make the outline/)
  })
})

describe('an answer Shiro writes again from a comment', () => {
  it('is said to a screen reader in the foot as it lands', async () => {
    const s = await questions({ step: 'reading' }, [{ answer: 'Anyone who draws it', rows: [] }])
    const q = s.start.written.find((x) => x.question === 'What does it take?')!
    expect(s.$('setting-up-said')!.textContent).toBe('')
    s.comments.start({ kind: 'question', q: q.id })
    await s.comments.send('Wider.', 'Me')
    await flushPromises()
    expect(s.start.answers[q.id]).toBe('Anyone who draws it')
    const said = s.$('setting-up-said')!
    expect(said.getAttribute('role')).toBe('status')
    await vi.waitFor(() =>
      expect(said.textContent).toBe(
        'What does it take? · Done. The answer has changed; Undo puts it back.',
      ),
    )
  })
})

describe('a saved state that cannot be read', () => {
  it('says so with Try again, and reads nothing with the model', async () => {
    const s = await sheet({ step: 'reading', setup: '{ "braindump": ', replies: [READING, STEPS] })
    await vi.waitFor(() => expect(s.start.failed).toBe('unloaded'))
    await flushPromises()
    expect(document.body.textContent).toContain(
      'Shiro couldn’t open your notes and answers for this book. Nothing was changed.',
    )
    // Neither another idea nor a blank book: leaving would end the setting up it still holds.
    expect(s.$('start-change-idea')).toBeNull()
    expect(s.$('start-blank')).toBeNull()
    expect(s.adapter.requests).toHaveLength(0)
    // Try again reads the file again; still broken, still nothing asked.
    const again = s.$('error-retry')!
    expect(again.textContent).toMatch(/Try again/)
    const load = vi.spyOn(s.start, 'load')
    again.click()
    await flushPromises()
    expect(load).toHaveBeenCalledOnce()
    expect(s.start.failed).toBe('unloaded')
    expect(s.adapter.requests).toHaveLength(0)
  })
})

/** An outline waiting on the sheet, as the book's file keeps it. */
const waiting = (o: Record<string, unknown> = {}) => ({
  '.shiro/outline-draft.json': JSON.stringify({
    chapters: [
      {
        key: 'c1',
        title: 'The inventory',
        scenes: [{ key: 'k1', title: 'Yann’s desk', synopsis: 'She finds the maps.' }],
      },
    ],
    fields: [],
    seeds: {},
    from: null,
    ...o,
  }),
})

describe('the outline stage with no outline', () => {
  it('asks for the outline by itself after a moment, and only once', async () => {
    let asked!: ReturnType<typeof vi.fn>
    const s = await sheet({
      step: 'outline',
      setup: null,
      before: ({ pinia }) => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
        asked = vi.spyOn(useShiroStore(pinia), 'outlineAgain').mockResolvedValue(null) as never
      },
    })
    await flushPromises()
    expect(s.draft.loading).toBe(false)
    // Said as being written, never an empty stage.
    expect(s.$('setting-up-outline-waiting')!.textContent).toMatch(/outline/i)
    expect(asked).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1500)
    expect(asked).toHaveBeenCalledOnce()
    vi.advanceTimersByTime(30_000)
    await flushPromises()
    expect(asked).toHaveBeenCalledOnce()
  })

  it('asks nothing with AI in the chat only, and says that With AI needs AI', async () => {
    const s = await sheet({
      step: 'outline',
      setup: null,
      replies: [OUTLINE],
      before: ({ pinia }) => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
        useAiStore(pinia).chatOnly = true
      },
    })
    await flushPromises()
    vi.advanceTimersByTime(1500)
    await flushPromises()
    vi.advanceTimersByTime(30_000)
    await flushPromises()
    expect(s.adapter.requests).toHaveLength(0)
    expect(s.draft.chapters).toHaveLength(0)
    expect(s.$('setting-up-outline-waiting')!.textContent).toContain('Set up with Shiro needs AI.')
  })
})

describe('between Keep and the beats', () => {
  it('ends Keep on the Beats stage with the run going', async () => {
    const g = gate(new ScriptedAdapter([]))
    const s = await sheet({ step: 'outline', setup: null, files: waiting(), adapter: g.adapter })
    await vi.waitFor(() => expect(s.draft.chapters).toHaveLength(1))
    await flushPromises()
    const keep = s.$('setting-up-beats')!
    expect(keep.hasAttribute('disabled')).toBe(false)
    keep.click()
    await vi.waitFor(() => expect(s.settingUp.beating).toBe(true))
    await vi.waitFor(() => expect(s.start.beatsJob.job?.state).toBe('running'))
    const scene = s.workspace.vault!.scenes().find((n) => n.title === 'Yann’s desk')!
    expect(s.start.beatsJob.job!.scenes).toEqual([scene.id])
    // On the same sheet, its foot the beats'.
    await flushPromises()
    expect(s.$('setting-up-job-pause')).not.toBeNull()
    expect(s.$('setting-up-beats')).toBeNull()
  })

  it('goes on to the beats once when the book opens with its outline kept and the step still on it', async () => {
    let fill!: ReturnType<typeof vi.fn>
    const s = await sheet({
      step: 'outline',
      setup: null,
      files: {
        ...waiting({ chapters: [], kept: true }),
        'Manuscript/01 The inventory/01 Yann’s desk.md':
          '---\nid: s1\ntitle: Yann’s desk\nsynopsis: She finds the maps.\n---\n',
      },
      before: ({ pinia }) => {
        // A move that cannot be made: never tried again each time it ends.
        fill = vi
          .spyOn(useStartStore(pinia), 'fillBeats')
          .mockRejectedValue(new Error('no')) as never
      },
    })
    await vi.waitFor(() => expect(fill).toHaveBeenCalled())
    await flushPromises()
    await flushPromises()
    expect(fill).toHaveBeenCalledOnce()
    expect(fill.mock.calls[0]![1]).toBe(s.id)
    // Nothing asked again: the outline is in the book.
    expect(s.adapter.requests).toHaveLength(0)
  })
})

/** The foot's buttons as the writer sees them: which, in order, the primary marked. */
function foot() {
  return [...document.body.querySelectorAll<HTMLButtonElement>('footer.foot button')].map(
    (b) =>
      `${b.dataset.testid}${b.classList.contains('primary') ? '*' : ''}${b.disabled ? ' (off)' : ''}`,
  )
}
const line = () =>
  document.body.querySelector('[data-testid="setting-up-job-state"]')?.textContent?.trim()

describe('the foot, stage by stage', () => {
  it('on the questions: Next the way on, Back from the second, Make the outline on the last look', async () => {
    const s = await questions()
    expect(foot()).toEqual(['setting-up-next*'])
    expect(document.body.querySelector('footer.foot .enter-hint')).not.toBeNull()
    s.$('setting-up-next')!.click()
    await flushPromises()
    expect(foot()).toEqual(['setting-up-back', 'setting-up-next*'])
    await toLook(s)
    expect(foot()).toEqual(['setting-up-back', 'setting-up-next*'])
    expect(s.$('setting-up-next')!.textContent?.trim()).toBe('Make the outline')
  })

  it('on the outline: Keep and fill the beats, a comment on the whole beside it', async () => {
    const s = await sheet({ step: 'outline', setup: null, files: waiting() })
    await vi.waitFor(() => expect(s.draft.chapters).toHaveLength(1))
    await flushPromises()
    expect(foot()).toEqual(['setting-up-comment-outline', 'setting-up-beats*'])
  })

  /** A book on the Beats stage, two scenes with a synopsis and no beats. */
  async function beats() {
    const ids: string[] = []
    const s = await sheet({
      step: 'beats',
      setup: null,
      before: async ({ workspace }) => {
        const v = workspace.vault!
        const ch = await v.createFolder(v.manuscript.id, 'One')
        for (const [title, synopsis] of [
          ['Dawn', 'She sits.'],
          ['Fog', 'The fog comes.'],
        ])
          ids.push((await v.createScene(ch.id, title!, undefined, '', { synopsis })).id)
      },
    })
    return { ...s, ids }
  }
  const job = (scenes: string[], o: Record<string, unknown>) => ({
    scenes,
    done: 0,
    current: null,
    state: 'running',
    failed: [],
    reason: null,
    ...o,
  })

  it('on the beats: the run going, paused, failed, and scenes left with nothing running', async () => {
    const s = await beats()
    // Going: Pause by how far it is, the draft waiting for it.
    s.start.beatsJob.job = job(s.ids, { current: s.ids[0] }) as never
    await flushPromises()
    expect(foot()).toEqual([
      'setting-up-job-pause',
      'setting-up-board (off)',
      'setting-up-draft* (off)',
    ])
    expect(line()).toBe('Filling the beats: 0 of 2')
    // Paused: Resume is the way on, the draft a quiet choice.
    s.start.beatsJob.job = job(s.ids, { state: 'paused' }) as never
    await flushPromises()
    expect(foot()).toEqual(['setting-up-job-resume*', 'setting-up-board', 'setting-up-draft'])
    // Failed: Fill the beats again, the reason under the foot.
    s.start.beatsJob.job = job(s.ids, { state: 'failed', reason: 'network' }) as never
    await flushPromises()
    expect(foot()).toEqual(
      expect.arrayContaining(['setting-up-job-again*', 'setting-up-board', 'setting-up-draft']),
    )
    expect(line()).toBe('Shiro stopped on a scene')
    // Nothing running, the scenes still without beats (the app closed on the run).
    s.start.beatsJob.reset()
    await flushPromises()
    expect(foot()).toEqual(['setting-up-job-again*', 'setting-up-board', 'setting-up-draft'])
    expect(line()).toBe('2 scenes without beats')
    expect(s.$('setting-up-job-again')!.textContent?.trim()).toBe('Fill the beats')
  })

  it('on the beats: asks before a draft of scenes without beats, then the draft is the way on', async () => {
    const s = await beats()
    const write = vi.spyOn(s.start, 'writeDraft').mockResolvedValue()
    s.$('setting-up-draft')!.click()
    await flushPromises()
    expect(write).not.toHaveBeenCalled()
    expect(line()).toBe('2 scenes have no beats yet. Write the draft anyway?')
    expect(s.$('setting-up-draft')!.textContent?.trim()).toBe('Write the draft anyway')
    s.$('setting-up-draft')!.click()
    await flushPromises()
    expect(write).toHaveBeenCalledOnce()
    // Every scene planned: no question, the draft the way on.
    write.mockClear()
    const v = s.workspace.vault!
    for (const id of s.ids) await v.updateMeta(id, { beats: ['She waits.'] })
    s.workspace.touch()
    await flushPromises()
    expect(foot()).toEqual(['setting-up-board', 'setting-up-draft*'])
    expect(line()).toBe('Beats filled')
  })

  /** A book on the draft step, its one scene planned and not written. */
  async function drafting() {
    let scene = ''
    const s = await sheet({
      step: 'draft',
      setup: null,
      before: async ({ workspace }) => {
        const v = workspace.vault!
        const ch = await v.createFolder(v.manuscript.id, 'One')
        scene = (
          await v.createScene(ch.id, 'Dawn', undefined, '', {
            synopsis: 'She sits.',
            beats: ['She sits by the lake.'],
          })
        ).id
      },
    })
    return { ...s, scene }
  }

  it('on the draft: running, paused, at the taste check and on the review', async () => {
    const s = await drafting()
    // Running: Pause alone, nothing to open yet.
    s.next.book.job = job([s.scene], { current: s.scene }) as never
    await flushPromises()
    expect(foot()).toEqual(['setting-up-job-pause'])
    // Paused: the stop's line, Continue writing quiet, Open it in Write the way on.
    s.next.book.job = job([s.scene], { state: 'paused' }) as never
    await flushPromises()
    expect(line()).toBe('The first draft is paused')
    expect(foot()).toEqual(['draft-stop-go', 'setting-up-open-write*'])
    // The taste check: Continue writing is the way on, and Write does not open yet.
    s.next.ledger = { ...s.next.ledger, taste: 'asked' }
    await flushPromises()
    expect(foot()).toEqual(['draft-stop-go*'])
    // Every scene written, nothing running: the review, then Write.
    s.next.ledger = { ...s.next.ledger, taste: 'done' }
    await s.workspace.vault!.saveScene(s.scene, 'She sat by the lake until the fog came.')
    s.next.drafts = {
      [s.scene]: { scene: s.scene, text: 'She sat.', model: 'm', at: '', inBook: true },
    }
    s.next.book.reset()
    s.workspace.touch()
    await flushPromises()
    expect(s.$('draft-review')).not.toBeNull()
    expect(foot()).toEqual(['setting-up-open-write*'])
  })
})

const ENTRIES = { entries: [] }

describe('Make the book from the last look', () => {
  it('shows Stop while the book is made, and Stop ends it where it is', async () => {
    const g = gate(script(READING, STEPS, ENTRIES, OUTLINE), 2)
    const s = await questions({ step: 'reading', adapter: g.adapter })
    await toLook(s)
    expect(s.$('setting-up-make-stop')).toBeNull()
    s.$('setting-up-next')!.click()
    await vi.waitFor(() => expect(s.start.making).toBe(true))
    // Shiro's call for the Notebook is on its way, and does not come.
    await vi.waitFor(() => expect(g.waiting()).toBe(1))
    await flushPromises()
    expect(foot()).toEqual(['setting-up-make-stop'])
    expect(s.$('setting-up-make-stop')!.textContent?.trim()).toBe('Stop')
    s.$('setting-up-make-stop')!.click()
    await vi.waitFor(() => expect(s.start.making).toBe(false))
    await flushPromises()
    // What is made stays; the book is still on its questions.
    expect(s.settingUp.current?.step).toBe('setup')
    expect(s.start.state?.written).toBeTruthy()
    expect(s.$('setting-up-next')).not.toBeNull()
    // The reply that comes after the Stop changes nothing, and no outline is asked.
    g.release()
    await flushPromises()
    expect(s.start.making).toBe(false)
    expect(s.adapter.requests).toHaveLength(3)
  })

  it('says a style that could not be made in the making list and first on the outline stage', async () => {
    const styled = {
      ...STEPS,
      styles: [
        { name: 'Salt and hush', line: 'Close', rules: 'Short sentences.', sample: 'Fog.' },
        { name: 'Gothic tide', line: 'Long, lush', rules: 'Long sentences.', sample: 'Fog.' },
      ],
      samples: [],
      style: 'written-1',
      prose: true,
    }
    // The outline's call waits, so its stage is seen being written.
    const g = gate(script(READING, styled, ENTRIES, OUTLINE), 3)
    let kept!: () => void
    const s = await questions({
      step: 'reading',
      adapter: g.adapter,
      before: ({ pinia }) => {
        const ai = useAiStore(pinia)
        const m: ModelHandle = { adapter: g.adapter, id: 'm', name: 'Test model', profile }
        // No model to learn a voice with: Like your pages cannot be made.
        vi.spyOn(ai, 'handle').mockImplementation(async (task) =>
          task === 'learn-voice' ? null : m,
        )
        // The book made up to its outline's request, held there to be seen.
        const draft = useOutlineDraftStore(pinia)
        const real = draft.keepRequest
        vi.spyOn(draft, 'keepRequest').mockImplementation(async (r) => {
          await new Promise<void>((go) => (kept = go))
          return real(r)
        })
      },
    })
    s.start.setAnswers({ style: 'pages' })
    await toLook(s)
    s.$('setting-up-next')!.click()
    await vi.waitFor(() => expect(kept).toBeTypeOf('function'))
    await flushPromises()
    const missed = 'Your style couldn’t be made: the book takes Salt and hush, Shiro’s pick'
    expect(s.$('start-making-style')!.textContent?.trim()).toBe(missed)
    // Shiro's line while it is made says it too, from the style on.
    expect(s.$('setting-up-sheet')!.textContent).toContain(`${missed}. `)
    kept()
    await vi.waitFor(() => expect(s.settingUp.outlining).toBe(true))
    await vi.waitFor(() => expect(g.waiting()).toBe(1))
    await flushPromises()
    // The outline's stage, its first line: the style missed, then the outline being written.
    const voice = s.$('setting-up-outline-waiting')!.textContent!.trim()
    expect(voice.startsWith(`${missed}. `)).toBe(true)
    g.release()
  })

  /** Pressed on the last look, Make the book stopped where it is. */
  async function stopped() {
    const g = gate(script(READING, STEPS, ENTRIES, OUTLINE), 2)
    const s = await questions({ step: 'reading', adapter: g.adapter })
    await toLook(s)
    s.$('setting-up-next')!.click()
    await vi.waitFor(() => expect(g.waiting()).toBe(1))
    await flushPromises()
    s.$('setting-up-make-stop')!.click()
    await vi.waitFor(() => expect(s.start.making).toBe(false))
    await flushPromises()
    return s
  }

  it('comes back to the last look after Stop, Make the outline the way on', async () => {
    const s = await stopped()
    expect(document.body.querySelector('.screen')!.getAttribute('data-screen')).toBe('look')
    expect(s.$('setting-up-next')!.textContent?.trim()).toBe('Make the outline')
  })

  it('stays on the last look after a kind changed there, says what was rewritten, and makes the book at the next press', async () => {
    const s = await questions({ step: 'reading' }, [NF_STEPS, ENTRIES, OUTLINE])
    await toLook(s)
    // Changed in place on the last look.
    s.start.setAnswers({ kind: 'non-fiction' })
    await flushPromises()
    s.$('setting-up-next')!.click()
    await vi.waitFor(() => expect(s.start.rewrote).toBe(2))
    await flushPromises()
    expect(s.$('start-rewrote')).not.toBeNull()
    expect(s.$('start-rewrote')!.textContent?.trim()).toBe(
      'Shiro rewrote 2 questions for what you changed. Look them over, then make the outline.',
    )
    expect(s.start.making).toBe(false)
    expect(s.settingUp.current?.step).toBe('setup')
    expect(s.$('setting-up-next')!.textContent?.trim()).toBe('Make the outline')
    expect(s.adapter.requests).toHaveLength(3)
    // The next press makes it, from the questions the writer has seen.
    s.$('setting-up-next')!.click()
    await vi.waitFor(() => expect(s.settingUp.current?.step).toBe('outline'), { timeout: 5000 })
  })

  it('says nothing of questions written again on the first step when the last look comes', async () => {
    const s = await questions({ step: 'reading' }, [NF_STEPS])
    s.start.setAnswers({ kind: 'non-fiction' })
    await flushPromises()
    // On through the first step: its questions are written again for the kind as it is left.
    while (s.start.state?.at === 'book' || s.start.state?.at === undefined) {
      s.$('setting-up-next')!.click()
      await flushPromises()
      await vi.waitFor(() => expect(s.start.busy).toBe(false))
    }
    expect(s.adapter.requests).toHaveLength(3)
    expect(s.start.written.map((q) => q.question)).toContain('Why you?')
    await toLook(s)
    expect(s.$('start-rewrote')).toBeNull()
  })
})
