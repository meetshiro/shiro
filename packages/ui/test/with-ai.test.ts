import {
  AiError,
  HOSTED_MODELS,
  ScriptedAdapter,
  type ChatRequest,
  type ModelHandle,
} from '@shiro/ai'
import { type MemoryFs, readPublish, settingUpOf, thirdLens, typeOf } from '@shiro/core'
import { createPinia } from 'pinia'
import { describe, expect, it, vi } from 'vitest'
import { createApp, effectScope, watch } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { bookDraftKey, useSparkDraft } from '../src/composables/useSparkDraft'
import { BackendKey, type Backend } from '../src/backend/types'
import { useAiStore } from '../src/stores/ai'
import { useNextScenesStore } from '../src/stores/nextScenes'
import { useOutlineDraftStore } from '../src/stores/outlineDraft'
import { useSettingUpStore } from '../src/stores/settingUp'
import { SETUP_LEFT, SETUP_OFF, useShiroStore } from '../src/stores/shiro'
import { useStartStore } from '../src/stores/start'
import { useStructuresStore } from '../src/stores/structures'
import { useWorkspaceStore } from '../src/stores/workspace'

// With AI in the open book (docs/start-with-ai): Reading and the steps Shiro writes, with a
// scripted model, Make the book,
// and the outline that waits on the Board.

const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
const braindump =
  'Maëlle, seventies, a retired mapmaker in Brittany, finds her late husband Yann’s maps of an island that doesn’t exist. Quiet, a bit eerie.'

const UPLOAD = {
  name: 'notes.txt',
  path: 'World/Media/assets/notes.txt',
  kind: 'text' as const,
  mime: 'text/plain',
  size: 24,
}

/**
 * A book as New project's With AI makes it before Reading: fiction's defaults, one extension the
 * writer turned on, a file on its Uploads board, and its kind Shiro's to set. `own` is a book the
 * writer set up, where From an idea starts.
 */
function book(
  id: string,
  opts: { own?: boolean; files?: Record<string, string>; project?: Record<string, unknown> } = {},
) {
  return {
    '.shiro/project.json': JSON.stringify({
      id,
      title: 'The Island Not There',
      type: 'novel',
      language: 'en',
      schema: 1,
      extensions: ['people', 'places', 'timeline', 'diagrams'],
      ...opts.project,
      setting_up: {
        by: 'ai',
        step: 'reading',
        workflow: 'idea-to-draft',
        ...(opts.own ? { existing: true } : { kind: 'unread' }),
      },
    }),
    '.shiro/setting-up.json': JSON.stringify({ braindump, files: [UPLOAD] }),
    'World/Media/assets/notes.txt': 'Yann kept a tide table.\n',
    ...(opts.files ?? { 'Manuscript/01 Chapter 1/01 Scene 1.md': '---\nid: s1\n---\n' }),
  }
}

let made = 0
async function setup(
  replies: unknown[],
  opts: {
    own?: boolean
    files?: Record<string, string>
    others?: number
    project?: Record<string, unknown>
  } = {},
) {
  // A book of its own each time: an open book is kept by its id across tests.
  const id = `P${++made}`
  const others = Array.from({ length: opts.others ?? 0 }, (_, i) => `${id}-${i + 1}`)
  const backend = new MemoryBackend({
    [id]: book(id, opts),
    ...Object.fromEntries(others.map((x) => [x, book(x)])),
  })
  const app = createApp({})
  app.provide(BackendKey, backend as unknown as Backend)
  // Each test's stores by its own Pinia: work a test left running would otherwise make another
  // test's the active one between awaits.
  const pinia = createPinia()
  app.use(pinia)
  return app.runWithContext(async () => {
    const workspace = useWorkspaceStore(pinia)
    expect(await workspace.open(id)).toBe(true)
    // A step may be the model's answer worked out from the request, or what it throws.
    const adapter = new ScriptedAdapter(
      replies.map((r) =>
        typeof r === 'function' ? (r as ScriptStep) : { text: JSON.stringify(r) },
      ),
    )
    const handle: ModelHandle = { adapter, id: 'm', name: 'Test model', profile }
    vi.spyOn(useAiStore(pinia), 'handle').mockResolvedValue(handle)
    const start = useStartStore(pinia)
    await vi.waitFor(() => expect(start.state?.braindump).toBe(braindump), { timeout: 5000 })
    return {
      app,
      pinia,
      id,
      others,
      backend,
      workspace,
      start,
      adapter,
      settingUp: useSettingUpStore(pinia),
      draft: useOutlineDraftStore(pinia),
    }
  })
}

const READING = {
  fiction: true,
  genre: 'horror',
  template: 'horror',
  structure: '',
  words: 0,
  found: ['Maëlle and Yann', 'Quiet and eerie'],
  missing: ['What the island does'],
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
const person = (name: string, o: Record<string, unknown> = {}) => ({
  name,
  role: 'supporting',
  line: '',
  added: false,
  why: '',
  slot: '',
  ...o,
})
const STEPS = {
  steps: [
    {
      title: 'The cast',
      description: 'Everyone your notes name.',
      tip: '',
      questions: [
        ask({
          type: 'people',
          question: 'Who is in it?',
          into: 'cast',
          people: [
            person('Maëlle', { role: 'lead', slot: 'lead', line: 'A retired mapmaker' }),
            person('Yann', { role: 'mentioned' }),
            person('The island', {
              added: true,
              why: 'Something has to haunt her.',
              slot: 'threat',
            }),
          ],
        }),
      ],
    },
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
    {
      title: 'The story',
      description: '',
      tip: '',
      questions: [
        ask({
          type: 'text',
          question: 'The book in one sentence',
          into: 'logline',
          answer: 'A mapmaker tests her husband’s impossible map.',
        }),
        ask({
          type: 'list',
          question: 'How it goes',
          into: 'synopsis',
          rows: ['Maëlle finds the island in Yann’s maps.', 'She stays.'],
        }),
      ],
    },
  ],
}
const OUTLINE = {
  chapters: [
    {
      title: 'The inventory',
      part: '',
      scenes: [
        { title: 'Yann’s desk', synopsis: 'She finds it.', beat: '', card: '', template: '' },
      ],
    },
    {
      title: 'Low water',
      part: '',
      scenes: [{ title: 'Fog', synopsis: 'She sees it.', beat: '', card: '', template: '' }],
    },
  ],
}
/** Make's Notebook entries: none in most tests. */
const ENTRIES = { entries: [] }
const NF_STEPS = {
  steps: [
    {
      title: 'The reader',
      description: '',
      tip: '',
      questions: [
        ask({ type: 'text', question: 'Who are they?', answer: 'Beginners in a city' }),
        ask({
          type: 'many',
          question: 'What does the book answer?',
          into: 'questions',
          choices: ['Is it legal on my roof?', 'Can I keep bees indoors?'],
          picked: ['Is it legal on my roof?', 'Can I keep bees indoors?'],
        }),
        ask({ type: 'line', question: 'Why you?', suggestion: 'Eight years of workshops' }),
      ],
    },
    {
      title: 'What the book argues',
      description: '',
      tip: '',
      questions: [
        ask({
          type: 'text',
          question: 'The book in one sentence',
          into: 'logline',
          answer: 'City beginners get a first jar of honey.',
        }),
        ask({
          type: 'list',
          question: 'Its parts',
          into: 'synopsis',
          rows: ['Your roof: what it allows', 'Your first hive'],
        }),
      ],
    },
  ],
}

const labels = {
  braindump: 'Braindump',
  logline: 'Logline',
  outline: 'Outline the book.',
  step: 'The outline',
  steps: {} as Record<string, string>,
  reply: (n: number, _rated: string[]) => `Outlined ${n}`,
}
const sentOf = (a: { requests: { messages: unknown }[] }, i: number) =>
  JSON.stringify(a.requests[i]!.messages)
type ScriptStep = ConstructorParameters<typeof ScriptedAdapter>[0][number]

/** A part of a long outline, answered as asked: the chapters its request names, or all. */
const outlinePart = (req: ChatRequest) => {
  const text = JSON.stringify(req.messages)
  const part = /chapters (\d+) to (\d+) of/.exec(text)
  const opening = /up to chapter (\d+) of/.exec(text)
  const from = part ? Number(part[1]) : 1
  const to = part ? Number(part[2]) : opening ? Number(opening[1]) : from
  const chapters = Array.from({ length: to - from + 1 }, (_, i) => ({
    title: `Tide ${from + i}`,
    part: '',
    scenes: [{ title: `Tide ${from + i} scene`, synopsis: 'She waits for the water.' }],
  }))
  return { text: JSON.stringify({ chapters }) }
}

describe('With AI in a book', () => {
  it('reads, writes the steps with every answer given, and keeps them in the book until it is made', async () => {
    const { app, start, settingUp, workspace, adapter } = await setup([READING, STEPS])
    await app.runWithContext(async () => {
      expect(settingUp.current?.step).toBe('reading')
      expect(await start.read()).toMatchObject({ template: 'horror' })
      expect(start.template?.id).toBe('horror')
      // The steps are written right after Reading, from the writer's notes and files.
      expect(sentOf(adapter, 1)).toContain('Yann kept a tide table.')
      expect(sentOf(adapter, 1)).toContain('lead: Who it happens to')
      expect(start.state?.written?.steps.map((s) => s.title)).toEqual([
        'The cast',
        'The island',
        'The story',
      ])
      expect(start.people.map((p) => [p.name, p.role, !!p.added])).toEqual([
        ['Maëlle', 'lead', false],
        ['Yann', 'mentioned', false],
        ['The island', 'supporting', true],
      ])
      expect(start.logline).toBe('A mapmaker tests her husband’s impossible map.')
      start.setAnswers({ 'what-does-it-take': 'Her memory' })
      await start.at('the-island', 'The island')
      expect(settingUp.current).toMatchObject({ step: 'setup', label: 'The island' })
      // Kept in the book as they change, so a closed app comes back to them.
      await new Promise((r) => setTimeout(r, 450))
      const kept = JSON.parse(await workspace.vault!.fs.read('.shiro/setting-up.json'))
      expect(kept.answers['what-does-it-take']).toBe('Her memory')
      expect(kept.touched).toEqual(['what-does-it-take'])
      expect(kept.at).toBe('the-island')
      // Nothing is in the book before Make the book.
      expect(workspace.vault!.project.template).toBeUndefined()
    })
  })

  it('writes the steps again with a note, the writer’s answers kept word for word', async () => {
    const again = {
      steps: [
        STEPS.steps[1]!,
        {
          ...STEPS.steps[2]!,
          questions: [
            ask({
              type: 'text',
              question: 'The book in one sentence',
              into: 'logline',
              answer: 'New',
            }),
          ],
        },
      ],
    }
    const { app, start, adapter } = await setup([READING, STEPS, again])
    await app.runWithContext(async () => {
      await start.read()
      start.setAnswers({ 'what-does-it-take': 'Her memory', 'how-does-it-end': 'c1' })
      await start.writeSteps('Darker')
      const asked = sentOf(adapter, 2)
      expect(asked).toContain('Darker')
      expect(asked).toContain('Her memory')
      expect(asked).toContain('She leaves')
      expect(start.answers['what-does-it-take']).toBe('Her memory')
      expect(start.answers['how-does-it-end']).toBe('c1')
      // Shiro's own answers are Shiro's again.
      expect(start.logline).toBe('New')
      expect(start.state?.written?.steps).toHaveLength(2)
    })
  })

  it('keeps each of the writer’s answers under its own question when Shiro rewrites the steps', async () => {
    const meditation = 'What does the reader already know about meditation?'
    const breathing = 'What does the reader already know about breathing?'
    const reader = (questions: unknown[]) => ({
      steps: [{ title: 'The reader', description: '', tip: '', questions }, STEPS.steps[2]!],
    })
    const first = reader([
      ask({ type: 'line', question: meditation, answer: 'Shiro: a little' }),
      ask({ type: 'line', question: breathing, answer: 'Shiro: nothing' }),
      ask({ type: 'line', question: 'What do they fear?', answer: 'Shiro: failing' }),
    ])
    const { app, start, adapter } = await setup([READING, first])
    await app.runWithContext(async () => {
      await start.read()
      const [med, , fear] = start.written.map((q) => q.id)
      start.setAnswers({ [med!]: 'They sit every morning', [fear!]: 'Losing control' })
      // Asked again: the other order, the fear reworded, and the meditation one now a text.
      ;(adapter as unknown as { steps: unknown[] }).steps.push({
        text: JSON.stringify(
          reader([
            ask({ keep: '', type: 'line', question: breathing, answer: 'Shiro: none' }),
            ask({
              keep: med,
              type: 'line',
              question: meditation,
              answer: 'They sit every morning',
            }),
            ask({ keep: fear, type: 'line', question: 'What do they fear most?', answer: 'x' }),
          ]),
        ),
      })
      await start.writeSteps('Shorter')
      const answerTo = (words: string) =>
        start.answers[start.written.find((q) => q.question === words)!.id]
      expect(answerTo(meditation)).toBe('They sit every morning')
      expect(answerTo(breathing)).toBe('Shiro: none')
      expect(answerTo('What do they fear most?')).toBe('Losing control')
      expect(start.state?.touched).toEqual(expect.arrayContaining([med, fear]))
      const breathingId = start.written.find((q) => q.question === breathing)!.id
      expect(start.state?.touched).not.toContain(breathingId)
      // A question that comes back as another kind gets Shiro's answer, no longer the writer's.
      ;(adapter as unknown as { steps: unknown[] }).steps.push({
        text: JSON.stringify(
          reader([ask({ keep: med, type: 'text', question: meditation, answer: 'Shiro’s text' })]),
        ),
      })
      await start.writeSteps()
      expect(start.answers[med!]).toBe('Shiro’s text')
      expect(start.state?.touched).not.toContain(med)
    })
  })

  it('answers one question again, from the others as they stand', async () => {
    const { app, start, adapter } = await setup([
      READING,
      STEPS,
      { answer: 'A widow sails to the island.', rows: [] },
    ])
    await app.runWithContext(async () => {
      await start.read()
      const q = start.written.find((x) => x.into === 'logline')!
      start.setAnswers({ [q.id]: 'Mine' })
      expect(await start.again(q)).toBe('A widow sails to the island.')
      expect(sentOf(adapter, 2)).toContain('Whoever maps it')
      expect(start.logline).toBe('A widow sails to the island.')
      expect(start.state?.touched).not.toContain(q.id)
    })
  })

  it('keeps a length the writer gave within the length question’s bounds', async () => {
    const { app, start } = await setup([READING, STEPS])
    await app.runWithContext(async () => {
      await start.read()
      start.setAnswers({ words: '7' })
      expect(start.words).toBe(1000)
      start.setAnswers({ words: '9000000' })
      expect(start.words).toBe(400000)
      start.setAnswers({ words: '90000' })
      expect(start.words).toBe(90000)
    })
  })

  it('shows what Reading finds as its reply comes in', async () => {
    const { app, start } = await setup([READING, STEPS])
    await app.runWithContext(async () => {
      const seen: string[][] = []
      const off = watch(
        () => start.foundSoFar,
        (f) => seen.push([...f]),
      )
      await start.read()
      off()
      expect(seen.some((f) => f.length > 0)).toBe(true)
      expect(seen.findLast((f) => f.length)).toEqual(READING.found)
    })
  })

  it('keeps the notes, the Reading and the answers of a book whose saved state cannot be read once', async () => {
    const { app, id, backend, start } = await setup([READING, STEPS])
    let asked = ''
    await app.runWithContext(async () => {
      await start.read()
      asked = start.written.find((q) => q.type === 'line')!.id
      start.setAnswers({ [asked]: 'The one who maps it' })
      await start.flush()
    })
    const fs = (await backend.fs(id)) as MemoryFs
    const saved = await fs.read('.shiro/setting-up.json')
    // The book opened again: the first read of its saved state fails (a cloud read, offline).
    const read = fs.read.bind(fs)
    let fail = true
    vi.spyOn(fs, 'read').mockImplementation(async (path) => {
      if (path === '.shiro/setting-up.json' && fail) {
        fail = false
        throw new Error('offline')
      }
      return read(path)
    })
    const again = createApp({})
    again.provide(BackendKey, backend as unknown as Backend)
    const pinia = createPinia()
    again.use(pinia)
    await again.runWithContext(async () => {
      const workspace = useWorkspaceStore(pinia)
      expect(await workspace.open(id)).toBe(true)
      const adapter = new ScriptedAdapter(
        [READING, STEPS].map((r) => ({ text: JSON.stringify(r) })),
      )
      vi.spyOn(useAiStore(pinia), 'handle').mockResolvedValue({
        adapter,
        id: 'm',
        name: 'Test model',
        profile,
      })
      const start = useStartStore(pinia)
      await vi.waitFor(() => expect(start.failed).toBe('unloaded'))
      expect(start.failure).toBe('offline')
      // Nothing is read from the title alone, and nothing is written over the file.
      expect(start.state).toBeNull()
      expect(await start.read()).toBeNull()
      start.setAnswers({ [asked]: 'Shiro’s' })
      await start.flush()
      expect(adapter.requests).toHaveLength(0)
      expect(start.failed).toBe('unloaded')
      expect(await read('.shiro/setting-up.json')).toBe(saved)
      // Try again reads it.
      await start.load()
      expect(start.failed).toBeNull()
      expect(start.state?.braindump).toBe(braindump)
      expect(start.state?.reading?.found).toEqual(READING.found)
      expect(start.answers[asked]).toBe('The one who maps it')
      expect(start.state?.touched).toContain(asked)
    })
  })

  it('keeps each book’s last change in its own book when another With AI book opens straight after', async () => {
    const a = `P${++made}`
    const b = `P${++made}`
    const c = `P${++made}`
    const other = (text: string) => JSON.stringify({ braindump: text, files: [] })
    const backend = new MemoryBackend({
      [a]: book(a),
      [b]: { ...book(b), '.shiro/setting-up.json': other('Book B') },
      [c]: { ...book(c), '.shiro/setting-up.json': other('Book C') },
    })
    const app = createApp({})
    app.provide(BackendKey, backend as unknown as Backend)
    const pinia = createPinia()
    app.use(pinia)
    await app.runWithContext(async () => {
      const workspace = useWorkspaceStore(pinia)
      const start = useStartStore(pinia)
      expect(await workspace.open(a)).toBe(true)
      await vi.waitFor(() => expect(start.state?.braindump).toBe(braindump))
      // A change, its save still waiting, then another book straight away (not through ✕).
      start.setAnswers({ kind: 'non-fiction' })
      expect(await workspace.open(b)).toBe(true)
      await vi.waitFor(() => expect(start.state?.braindump).toBe('Book B'))
      await new Promise((r) => setTimeout(r, 500))
      const saved = async (id: string) =>
        JSON.parse(await (await backend.fs(id)).read('.shiro/setting-up.json'))
      expect((await saved(a)).answers).toEqual({ kind: 'non-fiction' })
      expect((await saved(b)).answers).toBeUndefined()
      // B's file is read slowly; C opens meanwhile and its read ends first.
      const fsB = await backend.fs(b)
      const readB = fsB.read.bind(fsB)
      let late: () => void = () => {}
      vi.spyOn(fsB, 'read').mockImplementation(async (path) => {
        if (path === '.shiro/setting-up.json') await new Promise<void>((r) => (late = r))
        return readB(path)
      })
      expect(await workspace.open(a)).toBe(true)
      expect(await workspace.open(b)).toBe(true)
      expect(await workspace.open(c)).toBe(true)
      await vi.waitFor(() => expect(start.state?.braindump).toBe('Book C'))
      late()
      await new Promise((r) => setTimeout(r, 50))
      expect(start.state?.braindump).toBe('Book C')
    })
  })

  it('drops Reading when its book closes, and reads again when it opens', async () => {
    const { app, id, start, workspace, adapter } = await setup([READING, STEPS])
    await app.runWithContext(async () => {
      const reading = start.read()
      expect(start.busy).toBe(true)
      // ✕: Home, the book closed. The call was the book's: its reply is not kept anywhere.
      workspace.close()
      expect(await reading).toBeNull()
      expect(start.busy).toBe(false)
      expect(adapter.requests.length).toBeLessThanOrEqual(1)
      expect(await workspace.open(id)).toBe(true)
      await vi.waitFor(() => expect(start.state?.braindump).toBe(braindump))
      // Nothing of it was kept: the sheet reads again.
      expect(start.state?.reading).toBeUndefined()
      expect(start.failed).toBeNull()
    })
  })

  it('writes one row of a list again into the rows as they are when it lands, and keeps them the writer’s', async () => {
    const { app, start } = await setup([
      READING,
      STEPS,
      { rows: ['She burns the maps.'], more: [] },
    ])
    await app.runWithContext(async () => {
      await start.read()
      const q = start.written.find((x) => x.type === 'list')!
      start.setAnswers({ [q.id]: 'One\nTwo\nThree' })
      expect(start.state?.touched).toContain(q.id)
      const asked = start.again(q, { row: 1, note: 'Darker' })
      // While Shiro writes, the writer moves "Two" down and changes another row.
      start.setAnswers({ [q.id]: 'One, changed\nThree\nTwo' })
      expect(await asked).toBe('One, changed\nThree\nShe burns the maps.')
      expect(start.answers[q.id]).toBe('One, changed\nThree\nShe burns the maps.')
      expect(start.state?.touched).toContain(q.id)
      expect(start.state?.aside?.[q.id]).toEqual(['Two'])
    })
  })

  it('writes again the row a comment is on, found by its words once the rows have moved', async () => {
    const { app, start } = await setup([
      READING,
      STEPS,
      { rows: ['She burns the maps.'], more: [] },
    ])
    await app.runWithContext(async () => {
      await start.read()
      const q = start.written.find((x) => x.type === 'list')!
      // The comment was on the third row, "Two"; the writer has moved it up since.
      start.setAnswers({ [q.id]: 'One\nTwo\nThree' })
      let wrote = ''
      const asked = start.again(q, { row: 2, text: 'Two', rewrote: (r) => (wrote = r) })
      expect(start.askingRow).toBe('Two')
      expect(await asked).toBe('One\nShe burns the maps.\nThree')
      expect(wrote).toBe('She burns the maps.')
      expect(start.askingRow).toBeNull()
    })
  })

  it('drops Shiro’s answer when the writer stops the comment', async () => {
    const { app, start } = await setup([
      READING,
      STEPS,
      { answer: 'A widow sails to the island.', rows: [] },
    ])
    await app.runWithContext(async () => {
      await start.read()
      const q = start.written.find((x) => x.into === 'logline')!
      const was = start.answers[q.id]
      const stop = new AbortController()
      const asked = start.again(q, { note: 'Shorter', signal: stop.signal })
      stop.abort()
      expect(await asked).toBeNull()
      expect(start.answers[q.id]).toBe(was)
      expect(start.failed).toBeNull()
    })
  })

  it('keeps the words the writer typed while Shiro wrote their answer again', async () => {
    const { app, start } = await setup([
      READING,
      STEPS,
      { answer: 'A widow sails to the island.', rows: [] },
    ])
    await app.runWithContext(async () => {
      await start.read()
      const q = start.written.find((x) => x.into === 'logline')!
      const asked = start.again(q, { note: 'Shorter' })
      start.setAnswers({ [q.id]: 'A mapmaker, typed meanwhile.' })
      expect(await asked).toBeNull()
      expect(start.answers[q.id]).toBe('A mapmaker, typed meanwhile.')
    })
  })

  it('leaves a list as it is when the row written again is gone by the time it lands', async () => {
    const { app, start } = await setup([
      READING,
      STEPS,
      { rows: ['She burns the maps.'], more: [] },
    ])
    await app.runWithContext(async () => {
      await start.read()
      const q = start.written.find((x) => x.type === 'list')!
      start.setAnswers({ [q.id]: 'One\nTwo\nThree' })
      const asked = start.again(q, { row: 1 })
      start.setAnswers({ [q.id]: 'One\nThree' })
      expect(await asked).toBeNull()
      expect(start.answers[q.id]).toBe('One\nThree')
    })
  })

  it('makes the book from the template, the cast in World, the answers in notes, and asks for the outline', async () => {
    const { app, start, settingUp, workspace, draft, adapter } = await setup([
      READING,
      STEPS,
      ENTRIES,
      OUTLINE,
    ])
    await app.runWithContext(async () => {
      await start.read()
      expect(await start.make({ ...labels, steps: { 'the-island': 'What the island does' } })).toBe(
        true,
      )
      const v = workspace.vault!
      expect(v.project.template).toBe('horror')
      expect(v.project.genre).toBe('horror')
      expect(v.project.extensions).toEqual(['people', 'places', 'timeline', 'secrets', 'diagrams'])
      expect(v.project.goals?.target).toBe(80000)
      const w = workspace.world!
      expect(w.find('Maëlle')?.body).toContain('A retired mapmaker')
      expect(w.find('Maëlle')?.data.ai_filled).toEqual(['body'])
      expect(w.find('Yann')?.body).toBe('')
      expect(workspace.cast.map((c) => [c.entry, c.role])).toEqual(
        expect.arrayContaining([
          ['Maëlle', 'lead'],
          ['Yann', 'mentioned'],
        ]),
      )
      expect(readPublish(v.project).description).toBe(
        'Maëlle finds the island in Yann’s maps.\n\nShe stays.',
      )
      expect(v.notes.children.some((n) => n.title === 'Braindump')).toBe(true)
      // The other answers, a note a step, named as the step was.
      const island = v.notes.children.find((n) => n.title === 'What the island does')
      expect(island && v.bodyOf(island.id)).toContain('**What does it take?**\n\nWhoever maps it')
      expect(island && v.bodyOf(island.id)).toContain('She stays')
      expect(island?.meta.ai_filled).toEqual(['body'])
      // The logline fills the template's premise note, and needs no note of its own.
      const premise = v.notes.children.find((n) => n.title === 'Premise')
      expect(premise && v.bodyOf(premise.id)).toContain(
        'A mapmaker tests her husband’s impossible map.',
      )
      expect(v.notes.children.some((n) => n.title === 'Logline')).toBe(false)
      expect(await v.fs.exists('.shiro/setting-up.json')).toBe(false)
      expect(settingUpOf(v.project)?.step).toBe('outline')
      // The sheet stays up from the questions to the outline (one sheet, pick 7A).
      expect(settingUp.showing).toBe(true)
      await vi.waitFor(() =>
        expect(draft.chapters.map((c) => c.title)).toEqual(['The inventory', 'Low water']),
      )
      // The outline is built on the template's beat cards, about 27 chapters for 80,000 words.
      const asked = sentOf(adapter, 3)
      expect(asked).toContain('about 27 chapters')
      expect(asked).toContain('beat cards')
      expect(asked).toContain('Maëlle (lead)')
    })
  })

  it('the outline is asked with everything the writer settled, the cast first, and the movements once', async () => {
    const { app, start, adapter } = await setup([READING, STEPS, ENTRIES, OUTLINE])
    await app.runWithContext(async () => {
      await start.read()
      expect(await start.make(labels)).toBe(true)
      await vi.waitFor(() => expect(adapter.requests).toHaveLength(4))
      const asked = sentOf(adapter, 3)
      expect(asked).toContain('What the writer settled:')
      expect(asked).toContain('How does it end?: She stays')
      expect(asked).toContain('What does it take?: Whoever maps it')
      expect(asked.indexOf('Cast: Maëlle')).toBeGreaterThan(-1)
      expect(asked.split('Maëlle finds the island in Yann’s maps.')).toHaveLength(2)
    })
  })

  it('marks as Shiro’s only what Shiro wrote: a line typed on the card and a note of typed answers are the writer’s', async () => {
    const one = await setup([READING, STEPS, ENTRIES, OUTLINE])
    await one.app.runWithContext(async () => {
      const { start, workspace } = one
      await start.read()
      const castQ = start.written.find((q) => q.into === 'cast')!
      const people = JSON.parse(start.answers[castQ.id]!) as Record<string, unknown>[]
      start.setAnswers({
        [castQ.id]: JSON.stringify(
          people.map((p) =>
            p.name === 'Yann' ? { ...p, line: 'He drew islands. I wrote this.' } : p,
          ),
        ),
        'what-does-it-take': 'Her memory',
        // Both of the step's answers typed, the ending picked again.
        'how-does-it-end': start.answers['how-does-it-end'] === 'c1' ? 'c2' : 'c1',
      })
      expect(await start.make({ ...labels, steps: { 'the-island': 'What the island does' } })).toBe(
        true,
      )
      const w = workspace.world!
      expect(w.find('Yann')?.body).toContain('I wrote this.')
      expect(w.find('Yann')?.data.ai_filled).toBeUndefined()
      expect(w.find('Maëlle')?.data.ai_filled).toEqual(['body'])
      const v = workspace.vault!
      const island = v.notes.children.find((n) => n.title === 'What the island does')!
      expect(island.meta.ai_filled).toBeUndefined()
    })
    // A note the writer rewrote is never written over by a later Make.
    const two = await setup([READING, STEPS, ENTRIES, ENTRIES, OUTLINE])
    await two.app.runWithContext(async () => {
      const { start, workspace, pinia } = two
      await start.read()
      vi.spyOn(useStructuresStore(pinia), 'reload').mockRejectedValueOnce(new Error('down'))
      const all = { ...labels, steps: { 'the-island': 'What the island does' } }
      expect(await start.make(all)).toBe(false)
      const v = workspace.vault!
      const island = v.notes.children.find((n) => n.title === 'What the island does')!
      expect(island.meta.ai_filled).toEqual(['body'])
      await v.saveScene(island.id, 'My own words.\n', {}, { typing: true })
      start.setAnswers({ 'what-does-it-take': 'Her memory' })
      expect(await start.make(all)).toBe(true)
      expect(v.bodyOf(island.id)).toBe('My own words.\n')
    })
  })

  it('History shows Make the book as one change of Shiro’s, a press after a late failure included', async () => {
    const { app, pinia, start, workspace } = await setup([READING, STEPS, ENTRIES, OUTLINE])
    await app.runWithContext(async () => {
      await start.read()
      const v = workspace.vault!
      vi.spyOn(useStructuresStore(pinia), 'reload').mockRejectedValueOnce(new Error('down'))
      const all = { ...labels, history: 'Make the book' }
      expect(await start.make(all)).toBe(false)
      expect(await start.make(all)).toBe(true)
      const entries = await v.history.list({ fresh: true })
      const made = entries.filter((e) => e.label === 'Make the book')
      expect(made).toHaveLength(1)
      expect(made[0]!.source).toBe('shiro')
      // Nothing of it recorded as the writer's, nor as the template's own entry.
      expect(entries.filter((e) => e.label === 'Horror')).toHaveLength(0)
      expect(entries.filter((e) => e.source === 'writer')).toHaveLength(0)
    })
  })

  it('with a template of no genre, keeps the genre Reading found and the structure the writer named', async () => {
    const { app, start, workspace } = await setup([
      { ...READING, template: 'novel', structure: 'heros-journey' },
      STEPS,
      ENTRIES,
      OUTLINE,
    ])
    await app.runWithContext(async () => {
      await start.read()
      expect(await start.make(labels)).toBe(true)
      const v = workspace.vault!
      expect(v.project.template).toBe('novel')
      expect(v.project.genre).toBe('horror')
      expect(v.project.structure).toBe('heros-journey')
    })
  })

  it('in a book with chapters of its own, keeps them, and marks no page the writer had as Shiro’s', async () => {
    const { app, start, workspace } = await setup([READING, STEPS, ENTRIES, OUTLINE], {
      own: true,
      files: {
        'Manuscript/01 The storm/01 Scene 1.md': '---\nid: s1\n---\n',
        'Manuscript/02 The harbour/01 Scene 1.md': '---\nid: s2\n---\n',
        'World/Characters/Maëlle.md': '---\nid: e1\ntype: character\n---\nHer hands shake.\n',
      },
    })
    await app.runWithContext(async () => {
      await start.read()
      expect(await start.make(labels)).toBe(true)
      const v = workspace.vault!
      expect(v.manuscript.children.map((c) => c.title)).toEqual(['The storm', 'The harbour'])
      const m = workspace.world!.list().find((e) => e.path === 'World/Characters/Maëlle.md')!
      expect(m.body).toContain('Her hands shake.')
      expect(m.body).toContain('A retired mapmaker')
      expect(m.data.ai_filled).toBeUndefined()
    })
  })

  it('a person the Notebook has under another spelling is that entry: one page, a cast row naming it, the card’s role', async () => {
    const { app, start, workspace } = await setup([READING, STEPS, ENTRIES, OUTLINE], {
      own: true,
      files: {
        'Manuscript/01 The storm/01 Scene 1.md': '---\nid: s1\n---\n',
        'Manuscript/02 The harbour/01 Scene 1.md': '---\nid: s2\n---\n',
        'World/Characters/Maelle.md': '---\nid: e1\ntype: character\n---\nHer hands shake.\n',
        'World/Characters/yann.md': '---\nid: e2\ntype: character\n---\n',
      },
    })
    await app.runWithContext(async () => {
      await start.read()
      expect(await start.make(labels)).toBe(true)
      const w = workspace.world!
      const names = w.list().map((e) => e.name)
      expect(names.filter((x) => /^ma[eë]lle/i.test(x))).toEqual(['Maelle'])
      expect(names.filter((x) => /^yann/i.test(x))).toEqual(['yann'])
      // Every row of the cast names an entry, with the role the card gave.
      for (const c of workspace.cast) expect(names).toContain(c.entry)
      expect(workspace.cast.map((c) => [c.entry, c.role])).toEqual(
        expect.arrayContaining([
          ['Maelle', 'lead'],
          ['yann', 'mentioned'],
        ]),
      )
    })
  })

  it('From an idea in a book already set up keeps its genre, length and passes, and offers its length', async () => {
    const mine = {
      id: 'mine',
      name: 'My pass',
      color: 'moss',
      checklist: ['Every scene smells of salt'],
    }
    const { app, start, workspace } = await setup(
      [{ ...READING, genre: '', template: '' }, STEPS, ENTRIES, OUTLINE],
      {
        own: true,
        project: { genre: 'romance', fiction: true, goals: { target: 50000 }, passes: [mine] },
      },
    )
    await app.runWithContext(async () => {
      await start.read()
      // The first step offers the book's length, not the genre's.
      expect(start.words).toBe(50000)
      expect(start.genre?.id).toBe('romance')
      expect(await start.make(labels)).toBe(true)
      const v = workspace.vault!
      expect(v.project.genre).toBe('romance')
      expect(v.project.goals?.target).toBe(50000)
      expect(v.project.passes?.map((p) => p.id)).toEqual(['mine'])
    })
  })

  it('in a book with a premise note and a description of its own, the logline and the movements are notes', async () => {
    const { app, start, workspace } = await setup([READING, STEPS, ENTRIES, OUTLINE], {
      own: true,
      project: { publish: { description: 'My own blurb.' } },
      files: {
        'Manuscript/01 The storm/01 Scene 1.md': '---\nid: s1\n---\n',
        'Manuscript/02 The harbour/01 Scene 1.md': '---\nid: s2\n---\n',
        'Notes/Premise.md': '---\nid: n1\nslot: note.premise\n---\nA lighthouse story.\n',
      },
    })
    await app.runWithContext(async () => {
      await start.read()
      expect(await start.make({ ...labels, synopsis: 'Synopsis' })).toBe(true)
      const v = workspace.vault!
      expect(readPublish(v.project).description).toBe('My own blurb.')
      const body = (title: string) => {
        const n = v.notes.children.find((x) => x.title === title)
        return n ? v.bodyOf(n.id) : null
      }
      expect(body('Premise')).toBe('A lighthouse story.\n')
      expect(body('Logline')).toContain('A mapmaker tests her husband’s impossible map.')
      expect(body('Synopsis')).toContain('Maëlle finds the island in Yann’s maps.')
    })
  })

  it('in a book of the starter chapter alone, makes the book from the template, as a new book', async () => {
    const { app, start, workspace } = await setup([READING, STEPS, ENTRIES, OUTLINE], {
      own: true,
    })
    await app.runWithContext(async () => {
      await start.read()
      expect(await start.make(labels)).toBe(true)
      const v = workspace.vault!
      expect(v.project.template).toBe('horror')
      // The starter chapter went, and the template's own starter is the one chapter.
      expect(v.manuscript.children).toHaveLength(1)
      expect(await v.fs.exists('.trash')).toBe(true)
    })
  })

  it('made a second time after a late failure, adds no note and no cast line twice', async () => {
    const { app, pinia, start, workspace, draft } = await setup([READING, STEPS, ENTRIES, OUTLINE])
    await app.runWithContext(async () => {
      await start.read()
      // The notes are written, then a later step fails.
      vi.spyOn(useStructuresStore(pinia), 'reload').mockRejectedValueOnce(new Error('down'))
      const all = { ...labels, steps: { 'the-island': 'What the island does' } }
      expect(await start.make(all)).toBe(false)
      const phases = Object.keys(start.state?.makeDone ?? {})
      expect(phases).toEqual(expect.arrayContaining(['book', 'cast', 'entries', 'notes']))
      expect(phases).not.toContain('style')
      expect(await start.make(all)).toBe(true)
      const v = workspace.vault!
      const named = (title: string) => v.notes.children.filter((n) => n.title === title)
      expect(named('What the island does')).toHaveLength(1)
      expect(named('Braindump')).toHaveLength(1)
      expect(named('Premise')).toHaveLength(1)
      const body = workspace.world!.find('Maëlle')!.body
      expect(body.split('A retired mapmaker')).toHaveLength(2)
      expect(settingUpOf(v.project)?.step).toBe('outline')
      await vi.waitFor(() => expect(draft.chapters).toHaveLength(2))
    })
  })

  it('made again after a late failure, makes what the writer changed meanwhile: a person, the length, a note', async () => {
    const { app, pinia, start, workspace, adapter } = await setup([
      READING,
      STEPS,
      ENTRIES,
      ENTRIES,
      OUTLINE,
    ])
    await app.runWithContext(async () => {
      await start.read()
      vi.spyOn(useStructuresStore(pinia), 'reload').mockRejectedValueOnce(new Error('down'))
      const all = { ...labels, steps: { 'the-island': 'What the island does' } }
      expect(await start.make(all)).toBe(false)
      // Back on the last look, the writer changes three answers.
      const castQ = start.written.find((q) => q.into === 'cast')!
      const people = JSON.parse(start.answers[castQ.id]!) as Record<string, unknown>[]
      start.setAnswers({
        [castQ.id]: JSON.stringify([
          ...people,
          { ...people[1], name: 'Gwenn', role: 'supporting', line: 'The neighbour', slot: '' },
        ]),
        words: '50000',
        'what-does-it-take': 'Her memory',
      })
      expect(await start.make(all)).toBe(true)
      const v = workspace.vault!
      expect(workspace.world!.find('Gwenn')?.body).toContain('The neighbour')
      expect(workspace.cast.map((c) => c.entry)).toContain('Gwenn')
      expect(v.project.goals?.target).toBe(50000)
      const island = v.notes.children.filter((n) => n.title === 'What the island does')
      expect(island).toHaveLength(1)
      expect(v.bodyOf(island[0]!.id)).toContain('Her memory')
      // Still made once: the Maëlle the template made, her line, the premise.
      expect(workspace.world!.list().filter((e) => e.name.startsWith('Maëlle'))).toHaveLength(1)
      expect(v.notes.children.filter((n) => n.title === 'Premise')).toHaveLength(1)
      await vi.waitFor(() => expect(adapter.requests.length).toBeGreaterThan(4))
    })
  })

  it('a Make stopped inside the template makes no person, note or cast row twice on the next try', async () => {
    const { app, start, workspace } = await setup([READING, STEPS, ENTRIES, OUTLINE])
    await app.runWithContext(async () => {
      await start.read()
      const v = workspace.vault!
      const real = v.createScene.bind(v)
      let once = true
      vi.spyOn(v, 'createScene').mockImplementation(async (...a) => {
        if (once && v.project.template && a[0] === v.notes.id) {
          once = false
          throw new Error('disk full')
        }
        return real(...a)
      })
      expect(await start.make(labels)).toBe(false)
      expect(start.failed).toBe('error')
      expect(await start.make(labels)).toBe(true)
      const names = workspace.world!.list().map((e) => e.name)
      expect(names.filter((x) => x.startsWith('Maëlle'))).toEqual(['Maëlle'])
      expect(new Set(names).size).toBe(names.length)
      expect(names.some((x) => / 2$/.test(x))).toBe(false)
      const titles = v.notes.children.map((n) => n.title)
      expect(titles.filter((x) => x === 'Premise')).toHaveLength(1)
      expect(titles.some((x) => / 2$/.test(x))).toBe(false)
      const rows = workspace.cast.map((c) => c.entry)
      expect(new Set(rows).size).toBe(rows.length)
      // The template's own outline is never added: Shiro's comes from its page.
      expect(v.scenes().length).toBeLessThanOrEqual(1)
    })
  })

  it('opening another book while the book is made writes nothing into it and marks nothing made there', async () => {
    const { app, pinia, start, workspace, others, adapter } = await setup(
      [READING, STEPS, ENTRIES, OUTLINE],
      { others: 1 },
    )
    await app.runWithContext(async () => {
      await start.read()
      const ai = useAiStore(pinia)
      let release: () => void = () => {}
      let asked = false
      const held = {
        async *stream(req: ChatRequest) {
          asked = true
          await new Promise<void>((r) => (release = r))
          yield* adapter.stream(req)
        },
      }
      vi.spyOn(ai, 'handle').mockResolvedValue({ adapter: held, id: 'm', name: 'Test', profile })
      const making = start.make(labels)
      await vi.waitFor(() => expect(asked).toBe(true))
      const a = workspace.vault!
      expect(await workspace.open(others[0]!)).toBe(true)
      await vi.waitFor(() => expect(start.state?.braindump).toBe(braindump))
      release()
      expect(await making).toBe(false)
      expect(start.failed).toBeNull()
      await new Promise((r) => setTimeout(r, 500))
      const b = workspace.vault!
      expect(b).not.toBe(a)
      expect(b.notes.children.map((n) => n.title)).not.toContain('Braindump')
      expect(b.notes.children.map((n) => n.title)).not.toContain('Logline')
      expect(b.project.template).toBeUndefined()
      expect(JSON.parse(await b.fs.read('.shiro/setting-up.json')).makeDone).toBeUndefined()
      // A was left as far as it got: its own state says so.
      expect(Object.keys(JSON.parse(await a.fs.read('.shiro/setting-up.json')).makeDone)).toEqual(
        expect.arrayContaining(['book', 'cast']),
      )
    })
  })

  it('the Notebook’s places are asked again when their call failed, and Make can be stopped', async () => {
    const places = {
      entries: [{ kind: 'place', name: 'The lighthouse', line: 'Where Yann kept his maps.' }],
    }
    const { app, start, workspace, adapter } = await setup([
      { ...READING, template: '' },
      STEPS,
      () => {
        throw new AiError('The server is down', 'other')
      },
      places,
      OUTLINE,
    ])
    await app.runWithContext(async () => {
      await start.read()
      expect(await start.make(labels)).toBe(false)
      expect(start.failed).toBe('error')
      expect(start.state?.makeDone).not.toHaveProperty('entries')
      expect(await start.make(labels)).toBe(true)
      expect(workspace.world!.find('The lighthouse')?.kind).toBe('place')
      expect(adapter.requests).toHaveLength(5)
    })
    // Stop, while a call hangs: what is made stays, nothing is said.
    const two = await setup([{ ...READING, template: '' }, STEPS])
    await two.app.runWithContext(async () => {
      await two.start.read()
      const hanging = {
        async *stream() {
          await new Promise(() => {})
          yield { type: 'stop' as const, reason: 'end' as const }
        },
      }
      vi.spyOn(useAiStore(two.pinia), 'handle').mockResolvedValue({
        adapter: hanging,
        id: 'm',
        name: 'Test',
        profile,
      })
      const making = two.start.make(labels)
      await vi.waitFor(() => expect(two.start.made).toBe('cast'))
      two.start.stopMake()
      expect(await making).toBe(false)
      expect(two.start.making).toBe(false)
      expect(two.start.failed).toBeNull()
      expect(two.start.state?.makeDone).toHaveProperty('cast')
    })
  })

  it('keeps the outline in the book: the app closed, it is there again, with what it was asked with', async () => {
    const { app, id, backend, start, workspace, draft } = await setup([
      READING,
      STEPS,
      ENTRIES,
      OUTLINE,
    ])
    await app.runWithContext(async () => {
      await start.read()
      await start.make({ ...labels, steps: {} })
      await vi.waitFor(() => expect(draft.chapters).toHaveLength(2))
      // The writer shapes it.
      draft.renameChapter(draft.chapters[0]!.key, 'The drawer')
      await draft.saveNow()
      const saved = JSON.parse(await workspace.vault!.fs.read('.shiro/outline-draft.json'))
      expect(saved.chapters.map((c: { title: string }) => c.title)).toEqual([
        'The drawer',
        'Low water',
      ])
      expect(saved.request.outline.premise).toContain('Maëlle (lead)')
    })
    // The app again, the book opened on its outline.
    const again = createApp({})
    again.provide(BackendKey, backend as unknown as Backend)
    const pinia = createPinia()
    again.use(pinia)
    await again.runWithContext(async () => {
      const workspace = useWorkspaceStore(pinia)
      expect(await workspace.open(id)).toBe(true)
      const draft = useOutlineDraftStore(pinia)
      await vi.waitFor(() =>
        expect(draft.chapters.map((c) => c.title)).toEqual(['The drawer', 'Low water']),
      )
      expect(draft.request?.outline.options).toMatchObject({ words: 80000 })
      expect(draft.loading).toBe(false)
    })
  })

  it('keeps an outline the writer emptied as emptied: the app closed, nothing waits and nothing is missing', async () => {
    const { app, id, backend, start, workspace, draft } = await setup([
      READING,
      STEPS,
      ENTRIES,
      OUTLINE,
    ])
    await app.runWithContext(async () => {
      await start.read()
      await start.make({ ...labels, steps: {} })
      await vi.waitFor(() => expect(draft.chapters).toHaveLength(2))
      for (const c of [...draft.chapters]) draft.remove(c.key)
      expect(draft.emptied).toBe(true)
      await draft.saveNow()
      const saved = JSON.parse(await workspace.vault!.fs.read('.shiro/outline-draft.json'))
      expect(saved).toMatchObject({ chapters: [], emptied: true })
    })
    const again = createApp({})
    again.provide(BackendKey, backend as unknown as Backend)
    const pinia = createPinia()
    again.use(pinia)
    await again.runWithContext(async () => {
      const workspace = useWorkspaceStore(pinia)
      expect(await workspace.open(id)).toBe(true)
      const draft = useOutlineDraftStore(pinia)
      await vi.waitFor(() => expect(draft.loading).toBe(false))
      expect(draft.emptied).toBe(true)
      expect(draft.chapters).toEqual([])
      // A chapter by hand ends it, and the file says so.
      draft.addChapter('By hand')
      expect(draft.emptied).toBe(false)
      await draft.saveNow()
      const saved = JSON.parse(await workspace.vault!.fs.read('.shiro/outline-draft.json'))
      expect(saved.emptied).toBeUndefined()
    })
  })

  it('takes each chapter out of the outline as it is kept: a write that fails leaves the rest to keep', async () => {
    const { app, start, workspace, draft } = await setup([READING, STEPS, ENTRIES, OUTLINE])
    await app.runWithContext(async () => {
      await start.read()
      await start.make({ ...labels, steps: {} })
      await vi.waitFor(() => expect(draft.chapters).toHaveLength(2))
      const v = workspace.vault!
      const chaptersOf = () =>
        v.manuscript.children.flatMap((c) => (v.isPart(c) ? c.children : [c])).map((c) => c.title)
      // The second chapter cannot be written.
      const failing = vi.spyOn(v, 'createFolder').mockRejectedValueOnce(new Error('disk'))
      await expect(draft.keep()).rejects.toThrow('disk')
      expect(draft.chapters.map((c) => c.title)).toEqual(['Low water'])
      expect(draft.keeping).toBe(false)
      expect(chaptersOf().filter((x) => x === 'The inventory')).toHaveLength(1)
      failing.mockRestore()
      // Kept again: only what was left, once.
      await draft.keep()
      expect(draft.chapters).toHaveLength(0)
      expect(draft.kept).toBe(true)
      expect(chaptersOf().filter((x) => x === 'The inventory')).toHaveLength(1)
      expect(chaptersOf().filter((x) => x === 'Low water')).toHaveLength(1)
    })
  })

  it('keeps the first chapter when Keep is pressed again after a failed write, even with no synopsis in its scene', async () => {
    const bare = {
      chapters: [
        { ...OUTLINE.chapters[0]!, scenes: [{ ...OUTLINE.chapters[0]!.scenes[0]!, synopsis: '' }] },
        OUTLINE.chapters[1]!,
      ],
    }
    const { app, start, workspace, draft } = await setup([READING, STEPS, ENTRIES, bare])
    await app.runWithContext(async () => {
      await start.read()
      await start.make({ ...labels, steps: {} })
      await vi.waitFor(() => expect(draft.chapters).toHaveLength(2))
      const v = workspace.vault!
      const chaptersOf = () =>
        v.manuscript.children.flatMap((c) => (v.isPart(c) ? c.children : [c])).map((c) => c.title)
      const failing = vi.spyOn(v, 'createFolder').mockRejectedValueOnce(new Error('disk'))
      await expect(draft.keep()).rejects.toThrow('disk')
      failing.mockRestore()
      await draft.keep()
      expect(chaptersOf().filter((x) => x === 'The inventory')).toHaveLength(1)
      expect(chaptersOf().filter((x) => x === 'Low water')).toHaveLength(1)
      expect(v.scenes().map((x) => x.title)).toEqual(expect.arrayContaining(['Yann’s desk', 'Fog']))
    })
  })

  it('an outline that is only an emptied No chapter column is not kept, and nothing moves on', async () => {
    const { app, start, draft } = await setup([READING, STEPS, ENTRIES, OUTLINE])
    await app.runWithContext(async () => {
      await start.read()
      await start.make({ ...labels, steps: {} })
      await vi.waitFor(() => expect(draft.chapters).toHaveLength(2))
      draft.show({ chapters: [{ title: '', scenes: [{ title: 'Prologue', synopsis: 'x' }] }] })
      const loose = draft.chapters[0]!
      draft.removeScene(loose.key, loose.scenes[0]!.key)
      const made = await draft.keep()
      expect(made.scenes).toEqual([])
      expect(draft.kept).toBe(false)
    })
  })

  it('a long outline that runs out of credits keeps its chapters, says how many came, and writes the rest once paid', async () => {
    const { app, start, draft, pinia, workspace } = await setup([READING, STEPS, ENTRIES, OUTLINE])
    await app.runWithContext(async () => {
      await start.read()
      await start.make({ ...labels, steps: {} })
      await vi.waitFor(() => expect(draft.chapters).toHaveLength(2))
      const ai = useAiStore(pinia)
      const shiro = useShiroStore(pinia)
      const credits = new AiError('402 out of credits', 'credits')
      // Four parts of ten: the second runs out of credits.
      const adapter = new ScriptedAdapter([
        outlinePart,
        () => {
          throw credits
        },
        outlinePart,
        outlinePart,
        outlinePart,
      ])
      vi.spyOn(ai, 'handle').mockResolvedValue({ adapter, id: 'm', name: 'Test model', profile })
      await shiro.proposeOutline('Outline the book.', {
        premise: 'A keeper.',
        options: { chapters: 40 },
        title: 'Outline the book.',
        reply: (o) => `Outlined ${o?.chapters.length ?? 0}`,
      })
      expect(draft.chapters).toHaveLength(10)
      expect(draft.short).toEqual({ asked: 40, why: '402 out of credits' })
      expect(draft.failed).toBeNull()
      await draft.saveNow()
      const saved = JSON.parse(await workspace.vault!.fs.read('.shiro/outline-draft.json'))
      expect(saved.short).toEqual({ asked: 40, why: '402 out of credits' })
      // Paid: the rest is asked by itself, from chapter 11, the writer's change kept.
      draft.renameChapter(draft.chapters[0]!.key, 'High water')
      expect(ai.waiting).not.toBeNull()
      ai.resume()
      await vi.waitFor(() => expect(draft.chapters).toHaveLength(40))
      expect(sentOf(adapter, 2)).toContain('Give only chapters 11 to 20 of the about 40')
      expect(draft.chapters[0]!.title).toBe('High water')
      expect(draft.chapters.at(-1)!.title).toBe('Tide 40')
      expect(draft.short).toBeNull()
    })
  })

  it('keeps an outline that failed as failed: the app closed, it is said again, not asked by itself', async () => {
    const none = { chapters: [] }
    const { app, id, backend, start, draft } = await setup([READING, STEPS, ENTRIES, none, none])
    await app.runWithContext(async () => {
      await start.read()
      await start.make({ ...labels, steps: {} })
      await vi.waitFor(() =>
        expect(draft.failed).toBe('The answer held no outline Shiro could read.'),
      )
      await draft.saveNow()
    })
    const again = createApp({})
    again.provide(BackendKey, backend as unknown as Backend)
    const pinia = createPinia()
    again.use(pinia)
    await again.runWithContext(async () => {
      const workspace = useWorkspaceStore(pinia)
      expect(await workspace.open(id)).toBe(true)
      const draft = useOutlineDraftStore(pinia)
      await vi.waitFor(() => expect(draft.loading).toBe(false))
      expect(draft.failed).toBe('The answer held no outline Shiro could read.')
      expect(draft.chapters).toEqual([])
    })
  })

  it('another book opened while the outline is written cancels the call, and its own book says it stopped there, not that the writer stopped it', async () => {
    const { app, start, draft, pinia, workspace, others, adapter } = await setup(
      [READING, STEPS, ENTRIES],
      { others: 1 },
    )
    await app.runWithContext(async () => {
      let signal: AbortSignal | undefined
      const hanging = {
        async *stream(_req: unknown, s?: AbortSignal) {
          signal = s
          await new Promise((r) => s?.addEventListener('abort', r))
          if (s?.aborted) throw new DOMException('Aborted', 'AbortError')
          yield { type: 'stop' as const, reason: 'end' as const }
        },
      }
      const ai = useAiStore(pinia)
      vi.spyOn(ai, 'handle').mockImplementation(async (role?: unknown) =>
        role === 'outline'
          ? { adapter: hanging, id: 'm', name: 'Test model', profile }
          : { adapter, id: 'm', name: 'Test model', profile },
      )
      await start.read()
      await start.make({ ...labels, steps: {} })
      await vi.waitFor(() => expect(signal).toBeDefined())
      const fs = workspace.vault!.fs
      expect(await workspace.open(others[0]!)).toBe(true)
      expect(signal!.aborted).toBe(true)
      await vi.waitFor(async () =>
        expect(JSON.parse(await fs.read('.shiro/outline-draft.json')).failed).toBe(SETUP_LEFT),
      )
      expect(draft.failed).toBeNull()
    })
  })

  it('another book opened while Keep writes chapter 2 leaves Keep in its own book, each chapter kept once', async () => {
    const { app, start, draft, workspace, others } = await setup(
      [READING, STEPS, ENTRIES, OUTLINE],
      { others: 1 },
    )
    await app.runWithContext(async () => {
      await start.read()
      await start.make({ ...labels, steps: {} })
      await vi.waitFor(() => expect(draft.chapters).toHaveLength(2))
      const v = workspace.vault!
      const chaptersOf = (x: typeof v) =>
        x.manuscript.children.flatMap((c) => (x.isPart(c) ? c.children : [c])).map((c) => c.title)
      // As chapter 2 is written, the palette opens another book.
      const real = v.createFolder.bind(v)
      vi.spyOn(v, 'createFolder').mockImplementationOnce(async (...a) => {
        expect(await workspace.open(others[0]!)).toBe(true)
        return real(...a)
      })
      const made = await draft.keep()
      expect(made.left).toBe(true)
      // Chapter 2 went into its own book, whole, once; nothing into the other one.
      expect(chaptersOf(v).filter((x) => x === 'Low water')).toHaveLength(1)
      const low = v.manuscript.children.find((c) => c.title === 'Low water')!
      expect(low.children.map((c) => c.title)).toEqual(['Fog'])
      expect(chaptersOf(workspace.vault!)).not.toContain('Low water')
      // Its own book's file says it was kept; the other book's outline is untouched.
      expect(JSON.parse(await v.fs.read('.shiro/outline-draft.json'))).toMatchObject({
        chapters: [],
        kept: true,
      })
      expect(draft.chapters).toEqual([])
      expect(draft.kept).toBe(false)
    })
  })

  it('a romance with both points of view gives every scene its lead, as the template does', async () => {
    const steps = {
      steps: [
        {
          title: 'The leads',
          description: '',
          tip: '',
          questions: [
            ask({
              type: 'people',
              question: 'Who falls in love?',
              into: 'cast',
              people: [
                person('Inès', { role: 'lead', slot: 'lead-1' }),
                person('Théo', { role: 'lead', slot: 'lead-2' }),
              ],
            }),
          ],
        },
      ],
    }
    const outline = {
      chapters: [
        {
          title: 'The bakery',
          part: '',
          scenes: [
            {
              title: 'Flour',
              synopsis: 'They meet.',
              beat: '',
              card: '',
              template: '',
              pov: 'Inès',
            },
          ],
        },
        {
          title: 'The market',
          part: '',
          scenes: [
            { title: 'Stall', synopsis: 'Again.', beat: '', card: '', template: '', pov: 'Théo' },
          ],
        },
      ],
    }
    const { app, start, workspace, draft, adapter } = await setup([
      { ...READING, genre: 'romance', template: 'romance' },
      steps,
      ENTRIES,
      outline,
    ])
    await app.runWithContext(async () => {
      await start.read()
      expect(await start.make({ ...labels, steps: {} })).toBe(true)
      expect(workspace.vault!.project.template).toBe('romance')
      await vi.waitFor(() => expect(draft.chapters).toHaveLength(2))
      expect(sentOf(adapter, 3)).toContain('takes turns between Inès and Théo')
      expect(draft.chapters.map((c) => c.scenes[0]!.pov)).toEqual(['Inès', 'Théo'])
      // Kept, each scene has its point of view.
      expect(draft.seedOf(draft.chapters[1]!.scenes[0]!).meta.pov).toBe('Théo')
    })
  })

  it('a romance outline fills each scene as the Board shows it: label, cast, place, tension and heat, To do', async () => {
    const steps = {
      steps: [
        {
          title: 'The leads',
          description: '',
          tip: '',
          questions: [
            ask({
              type: 'people',
              question: 'Who falls in love?',
              into: 'cast',
              people: [
                person('Inès', { role: 'lead', slot: 'lead-1' }),
                person('Théo', { role: 'lead', slot: 'lead-2' }),
              ],
            }),
          ],
        },
      ],
    }
    const scene = (o: Record<string, unknown>) => ({
      beat: '',
      card: '',
      template: '',
      label: '',
      cast: [],
      place: '',
      plotline: '',
      props: { tension: 0, heat: 0 },
      ...o,
    })
    const outline = {
      chapters: [
        {
          title: 'The bakery',
          part: '',
          scenes: [
            scene({
              title: 'Flour',
              synopsis: 'They meet.',
              pov: 'Inès',
              label: 'Together',
              cast: ['Théo', 'Inès', 'Nobody'],
              place: 'The bakery',
              props: { tension: 7, heat: 14 },
            }),
            scene({ title: 'Alone', synopsis: 'She bakes.', pov: 'Inès', label: 'Sideways' }),
          ],
        },
        {
          title: 'The market',
          part: '',
          scenes: [scene({ title: 'Stall', synopsis: 'Again.', pov: 'Théo' })],
        },
      ],
    }
    const { app, start, workspace, draft, adapter } = await setup([
      { ...READING, genre: 'romance', template: 'romance' },
      steps,
      ENTRIES,
      outline,
    ])
    await app.runWithContext(async () => {
      await start.read()
      expect(await start.make({ ...labels, steps: {} })).toBe(true)
      await vi.waitFor(() => expect(draft.chapters).toHaveLength(2))
      const asked = sentOf(adapter, 3)
      expect(asked).toContain('In label, the label that fits the scene best')
      expect(asked).toContain('tension (Tension): 1 to 10')
      const [flour, alone] = draft.chapters[0]!.scenes
      // What the model gave that the book does not have is left out: a label, a stranger, the pov twice.
      expect(flour).toMatchObject({
        label: 'Together',
        cast: ['Théo'],
        place: 'The bakery',
        props: { tension: 7, heat: 10 },
      })
      expect(alone!.label).toBeUndefined()
      expect(alone!.props).toBeUndefined()
      const meta = draft.seedOf(flour!).meta
      expect(meta).toMatchObject({
        status: 'To do',
        label: 'Together',
        pov: 'Inès',
        cast: ['[[Théo]]'],
        location: '[[The bakery]]',
        tension: 7,
        heat: 10,
      })
      // Kept, the scene is in the book with all of it.
      await draft.keep()
      const kept = workspace.vault!.scenes().find((n) => n.title === 'Flour')!
      expect(kept.meta).toMatchObject({ status: 'To do', label: 'Together', tension: 7 })
      // Shiro's draft taken into it, it is a first draft; a status the writer moved on stays.
      const next = useNextScenesStore()
      await next.markDrafted(kept.id)
      expect(workspace.vault!.node(kept.id)!.meta.status).toBe('First draft')
      await workspace.vault!.updateMeta(kept.id, { status: 'Revised' })
      await next.markDrafted(kept.id)
      expect(workspace.vault!.node(kept.id)!.meta.status).toBe('Revised')
    })
  })

  it('puts the places the steps settled in the Notebook, and proposes ratings the chat names and the outline keeps', async () => {
    const entries = {
      entries: [
        { kind: 'place', name: 'The lighthouse', line: 'Where Yann kept his maps.' },
        { kind: 'item', name: 'Yann’s map', line: 'An island that is not there.' },
      ],
    }
    const outline = {
      fields: [
        { name: 'Pull', help: 'How hard the island pulls at her.' },
        { name: 'Doubt', help: 'How sure she is of what she saw.' },
      ],
      chapters: OUTLINE.chapters.map((c, i) => ({
        ...c,
        scenes: c.scenes.map((x) => ({
          ...x,
          label: '',
          pov: '',
          cast: [],
          place: 'The lighthouse',
          plotline: '',
          own: [i + 3, 5],
        })),
      })),
    }
    const { app, start, workspace, draft, adapter } = await setup([
      { ...READING, template: '' },
      STEPS,
      entries,
      outline,
    ])
    await app.runWithContext(async () => {
      await start.read()
      const reply = vi.fn(labels.reply)
      expect(await start.make({ ...labels, reply })).toBe(true)
      const w = workspace.world!
      const place = w.find('The lighthouse')!
      expect(place.kind).toBe('place')
      expect(place.body).toContain('Where Yann kept his maps.')
      // Objects are not a kind this book shows: none is made.
      expect(w.find('Yann’s map')).toBeUndefined()
      await vi.waitFor(() => expect(draft.chapters).toHaveLength(2))
      // The outline knew the place: the scene links to the entry.
      expect(sentOf(adapter, 3)).toContain("the book's places first: The lighthouse")
      expect(draft.fields.map((f) => f.name)).toEqual(['Pull', 'Doubt'])
      // The chat names them once; keeping the outline makes them the book's.
      expect(reply).toHaveBeenCalledWith(2, ['Pull', 'Doubt'])
      await draft.keep()
      expect(workspace.vault!.project.fields?.map((f) => f.key)).toEqual(
        expect.arrayContaining(['pull', 'doubt']),
      )
      expect(draft.fields).toEqual([])
      const kept = workspace.vault!.scenes().find((n) => n.title === 'Fog')!
      expect(kept.meta).toMatchObject({ pull: 4, doubt: 5, location: '[[The lighthouse]]' })
    })
  })

  it('turns on the style picked on the last step before the outline is asked', async () => {
    const styled = {
      ...STEPS,
      styles: [
        {
          name: 'Salt and hush',
          line: 'Close, quiet, short',
          rules: 'Close third on Maëlle. Short sentences. The sea in every scene.',
          sample: 'The map was wrong, and Maëlle had never once been wrong.',
        },
        { name: 'Gothic tide', line: 'Long, lush', rules: 'Long sentences.', sample: 'Fog.' },
      ],
      samples: [{ id: 'own', sample: 'Maëlle found the map.' }],
      style: 'written-1',
      prose: false,
    }
    const { app, start, workspace, adapter } = await setup([
      { ...READING, template: '' },
      styled,
      ENTRIES,
      OUTLINE,
    ])
    await app.runWithContext(async () => {
      await start.read()
      expect(start.state?.written?.style?.pick).toBe('style-salt-and-hush')
      expect(await start.make(labels)).toBe(true)
      const skill = await workspace.vault!.fs.read('.shiro/skills/book-style/SKILL.md')
      expect(skill).toContain('Close third on Maëlle.')
      expect(skill).toContain('kind: style')
      expect(start.makeLog.style).toBe('Salt and hush')
      const outline = JSON.stringify(adapter.requests.at(-1)!)
      expect(outline).toContain('Close third on Maëlle.')
    })
  })

  it('a style that cannot be made is said, and the book takes Shiro’s pick', async () => {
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
    const { app, pinia, start, workspace } = await setup([
      { ...READING, template: '' },
      styled,
      ENTRIES,
      OUTLINE,
    ])
    await app.runWithContext(async () => {
      const ai = useAiStore(pinia)
      const m = await ai.handle('start')
      // No model to learn a voice with.
      vi.spyOn(ai, 'handle').mockImplementation(async (task) => (task === 'learn-voice' ? null : m))
      await start.read()
      start.setAnswers({ style: 'pages' })
      expect(await start.make(labels)).toBe(true)
      expect(start.makeLog.styleMissed).toBe(true)
      expect(start.makeLog.style).toBe('Salt and hush')
      const skill = await workspace.vault!.fs.read('.shiro/skills/book-style/SKILL.md')
      expect(skill).toContain('Short sentences.')
    })
  })

  it('keeps a style the writer described, and nothing for Shiro’s own', async () => {
    const styled = { ...STEPS, styles: [], samples: [], style: 'own', prose: false }
    const one = await setup([{ ...READING, template: '' }, styled, ENTRIES, OUTLINE])
    await one.app.runWithContext(async () => {
      await one.start.read()
      one.start.setAnswers({ style: 'describe', 'style-own': 'Wry, present tense.' })
      expect(await one.start.make(labels)).toBe(true)
      const skill = await one.workspace.vault!.fs.read('.shiro/skills/book-style/SKILL.md')
      expect(skill).toContain('Wry, present tense.')
    })
    const two = await setup([{ ...READING, template: '' }, styled, ENTRIES, OUTLINE])
    await two.app.runWithContext(async () => {
      await two.start.read()
      expect(await two.start.make(labels)).toBe(true)
      expect(await two.workspace.vault!.fs.exists('.shiro/skills/book-style')).toBe(false)
    })
  })

  it('without a template, the book takes its genre’s usual labels', async () => {
    const { app, start, workspace } = await setup([
      { ...READING, template: '' },
      STEPS,
      ENTRIES,
      OUTLINE,
    ])
    await app.runWithContext(async () => {
      await start.read()
      expect(await start.make(labels)).toBe(true)
      // A horror novel's: dread and the scares.
      expect(workspace.vault!.project.labels?.map((l) => l.name)).toEqual(['Dread', 'Scare'])
    })
  })

  it('without a template, makes the book of its genre with the length and logline the writer gave', async () => {
    const { app, start, workspace } = await setup([
      { ...READING, template: '' },
      STEPS,
      ENTRIES,
      OUTLINE,
    ])
    await app.runWithContext(async () => {
      await start.read()
      expect(start.template).toBeNull()
      const logline = start.written.find((q) => q.into === 'logline')!
      start.setAnswers({
        words: '50000',
        [logline.id]: 'A widow follows her husband’s map to an island that should not exist.',
      })
      expect(start.chapters).toBeGreaterThan(0)
      expect(await start.make(labels)).toBe(true)
      const v = workspace.vault!
      expect(v.project.template).toBeUndefined()
      // No premise note to fill: the logline, as the writer typed it, is a note of its own.
      const note = v.notes.children.find((n) => n.title === 'Logline')
      expect(note && v.bodyOf(note.id)).toBe(
        'A widow follows her husband’s map to an island that should not exist.\n',
      )
      expect(note?.meta.ai_filled).toBeUndefined()
      expect(v.project.genre).toBe('horror')
      expect(v.project.goals?.target).toBe(50000)
      expect(typeof v.project.structure).toBe('string')
    })
  })

  it('lays the structure’s chapters on the count the outline asks for, never on more', async () => {
    const { app, start, adapter } = await setup([
      { ...READING, template: '' },
      STEPS,
      ENTRIES,
      OUTLINE,
    ])
    await app.runWithContext(async () => {
      await start.read()
      start.setAnswers({ words: '200000' })
      expect(await start.make(labels)).toBe(true)
      await vi.waitFor(() => expect(adapter.requests.length).toBeGreaterThan(3))
      const asked = adapter.requests
        .map((r) => JSON.stringify(r.messages))
        .find((x) => x.includes('Lay the outline on these'))!
      const laid = Number(/Lay the outline on these (\d+) chapters/.exec(asked)![1])
      const told = Number(/(?:about|exactly) (\d+) chapters/.exec(asked)![1])
      expect(laid).toBe(told)
      expect(laid).toBeLessThanOrEqual(60)
    })
  })

  it('outside fiction, places the questions kept, and builds sections on the template’s', async () => {
    const { app, start, workspace, adapter } = await setup([
      {
        ...READING,
        fiction: false,
        genre: 'how-to',
        template: 'how-to-book',
        found: ['Beginners in cities'],
      },
      NF_STEPS,
      ENTRIES,
      OUTLINE,
    ])
    await app.runWithContext(async () => {
      await start.read()
      expect(sentOf(adapter, 1)).toContain('who the book is for')
      const q = start.written.find((x) => x.into === 'questions')!
      // The writer drops one of the two.
      start.setAnswers({ [q.id]: 'c1' })
      expect(start.questions).toEqual(['Is it legal on my roof?'])
      // Why you is the writer's to say: Shiro's line waits faint, unanswered.
      expect(start.written.find((x) => x.id === 'why-you')).toMatchObject({
        default: '',
        placeholder: 'Eight years of workshops',
      })
      expect(await start.make(labels)).toBe(true)
      const v = workspace.vault!
      expect(v.project.template).toBe('how-to-book')
      expect(v.project.fiction).toBe(false)
      expect(v.project.extensions).toEqual(['sources', 'ideas', 'diagrams'])
      const note = v.notes.children.find((n) => n.title === 'The reader')
      expect(note && v.bodyOf(note.id)).toContain('Is it legal on my roof?')
      expect(note && v.bodyOf(note.id)).not.toContain('Why you?')
      await vi.waitFor(() => expect(adapter.requests).toHaveLength(4))
      const asked = sentOf(adapter, 3)
      expect(asked).toContain('how-to-section')
      expect(asked).toContain('Is it legal on my roof?')
      expect(asked).not.toContain('Can I keep bees indoors?')
    })
  })

  it('outside fiction without a template or genre, turns on sources and ideas in place of fiction’s', async () => {
    const { app, start, workspace } = await setup([
      { ...READING, fiction: false, genre: '', template: '', found: ['Bees on roofs'] },
      NF_STEPS,
      ENTRIES,
      OUTLINE,
    ])
    await app.runWithContext(async () => {
      await start.read()
      expect(start.template).toBeNull()
      expect(await start.make(labels)).toBe(true)
      const v = workspace.vault!
      expect(v.project.fiction).toBe(false)
      expect(v.project.genre ?? null).toBeNull()
      expect(v.project.extensions).toEqual(['sources', 'ideas', 'diagrams'])
      expect(thirdLens(typeOf(v.project))).toBe('research')
    })
  })

  it('keeps the kind as soon as Reading finds it: the Notebook, its files and its lens follow', async () => {
    const { app, start, workspace, settingUp, adapter } = await setup([
      { ...READING, fiction: false, genre: '', template: '', found: ['Bees on roofs'] },
      NF_STEPS,
    ])
    await app.runWithContext(async () => {
      expect(settingUp.notebookWaits).toBe(true)
      await start.read()
      const v = workspace.vault!
      expect(v.project.fiction).toBe(false)
      expect(v.project.extensions).toEqual(['sources', 'ideas', 'diagrams'])
      expect(settingUp.current?.kind).toBe('read')
      expect(settingUp.notebookWaits).toBe(false)
      // The Notebook moved to Research, and the upload with it: the steps still read it.
      expect(await v.fs.exists('World')).toBe(false)
      expect(workspace.world?.root).toBe('Research')
      expect(start.state?.files.map((f) => f.path)).toEqual(['Research/Media/assets/notes.txt'])
      expect(await v.fs.read('.shiro/setting-up.json')).toContain('Research/Media/assets/notes.txt')
      expect(sentOf(adapter, 1)).toContain('Yann kept a tide table.')
    })
  })

  it('a kind changed on the first step is kept, and the steps after it are written again', async () => {
    const { app, start, workspace, adapter } = await setup([
      { ...READING, fiction: false, genre: 'how-to', template: '', found: ['Bees on roofs'] },
      NF_STEPS,
      STEPS,
    ])
    await app.runWithContext(async () => {
      await start.read()
      expect(workspace.world?.root).toBe('Research')
      start.setAnswers({ kind: 'fiction' })
      expect(await start.confirmBook()).toBe(true)
      const v = workspace.vault!
      expect(v.project.fiction).toBe(true)
      // A how-to genre is no fiction's: it goes with the kind.
      expect(v.project.genre ?? null).toBeNull()
      expect(workspace.world?.root).toBe('World')
      expect(sentOf(adapter, 2)).toContain('One step is the cast')
      expect(start.state?.writtenFor).toBe('fiction')
      expect(start.people.map((p) => p.name)).toContain('Maëlle')
      // The same kind again asks nothing more.
      expect(await start.confirmBook()).toBe(true)
      expect(adapter.requests).toHaveLength(3)
    })
  })

  it('offers the templates that fit on the first step, Shiro’s pick first, and builds on the one picked', async () => {
    const { app, start, adapter } = await setup([READING, STEPS, STEPS])
    await app.runWithContext(async () => {
      await start.read()
      const ids = start.templateChoices.map((c) => c.id)
      expect(ids[0]).toBe('horror')
      expect(ids).toContain('novel')
      // No non-fiction template for a novel.
      expect(ids).not.toContain('how-to-book')
      start.setAnswers({ template: 'novel' })
      expect(await start.confirmBook()).toBe(true)
      expect(start.template?.id).toBe('novel')
      expect(adapter.requests).toHaveLength(3)
      // None: the book is built on no template.
      start.setAnswers({ template: 'none' })
      await start.confirmBook()
      expect(start.template).toBeNull()
    })
  })

  it('a template changed on the last look writes its questions again and says how many, made only at the next press', async () => {
    const { app, start, adapter } = await setup([READING, STEPS, STEPS])
    await app.runWithContext(async () => {
      await start.read()
      start.setAnswers({ 'what-does-it-take': 'Her memory', template: 'novel' })
      expect(await start.confirmBook()).toBe(true)
      // Every question but the one the writer answered is Shiro's again: the sheet stays.
      expect(start.rewrote).toBe(start.written.length - 1)
      expect(start.rewrote).toBeGreaterThan(0)
      // The second press asks nothing more, and the book is made.
      expect(await start.confirmBook()).toBe(true)
      expect(start.rewrote).toBe(0)
      expect(adapter.requests).toHaveLength(3)
    })
  })

  it('keeps a template picked on the same visit as a change of kind', async () => {
    const { app, start, adapter } = await setup([READING, STEPS, NF_STEPS, NF_STEPS])
    await app.runWithContext(async () => {
      await start.read()
      // Non-fiction: the first step offers its templates, and the writer picks the proposal.
      start.setAnswers({ kind: 'non-fiction' })
      expect(start.templateChoices.map((c) => c.id)).toContain('non-fiction-proposal')
      start.setAnswers({ template: 'non-fiction-proposal' })
      expect(await start.confirmBook()).toBe(true)
      expect(start.state?.writtenFor).toBe('non-fiction')
      expect(start.state?.writtenWith).toBe('non-fiction-proposal')
      expect(start.template?.id).toBe('non-fiction-proposal')
      expect(start.answers.template).toBe('non-fiction-proposal')
      // Next again asks nothing more.
      expect(await start.confirmBook()).toBe(true)
      expect(adapter.requests).toHaveLength(3)
    })
  })

  it('drops a template left over from the kind before', async () => {
    const { app, start } = await setup([READING, STEPS, NF_STEPS])
    await app.runWithContext(async () => {
      await start.read()
      start.setAnswers({ template: 'novel', kind: 'non-fiction' })
      expect(await start.confirmBook()).toBe(true)
      expect(start.answers.template).toBeUndefined()
      expect(start.state?.writtenWith).toBeNull()
    })
  })

  it('asks again for a template’s steps when the first try failed', async () => {
    const { app, start, adapter } = await setup([READING, STEPS])
    await app.runWithContext(async () => {
      await start.read()
      expect(start.state?.writtenWith).toBe('horror')
      // The next call fails (the network, the credits), the one after answers.
      ;(adapter as unknown as { steps: unknown[] }).steps.push(
        () => {
          throw new Error('down')
        },
        { text: JSON.stringify(STEPS) },
      )
      start.setAnswers({ template: 'novel' })
      // The call fails: the steps on the sheet are still Horror's.
      expect(await start.confirmBook()).toBe(false)
      expect(start.state?.writtenWith).toBe('horror')
      // Pressed again, it is not taken for done.
      expect(await start.confirmBook()).toBe(true)
      expect(start.state?.writtenWith).toBe('novel')
      expect(adapter.requests).toHaveLength(4)
      // Now the same template asks nothing more.
      expect(await start.confirmBook()).toBe(true)
      expect(adapter.requests).toHaveLength(4)
    })
  })

  it('a second Reading may change the kind again: back to World, the files with it', async () => {
    const { app, start, workspace } = await setup([
      { ...READING, fiction: false, genre: '', template: '', found: ['Bees on roofs'] },
      NF_STEPS,
      READING,
      STEPS,
    ])
    await app.runWithContext(async () => {
      await start.read()
      expect(workspace.world?.root).toBe('Research')
      await start.read()
      const v = workspace.vault!
      expect(v.project.fiction).toBe(true)
      expect(v.project.genre).toBe('horror')
      expect(v.project.extensions).toEqual(['people', 'places', 'timeline', 'secrets', 'diagrams'])
      expect(workspace.world?.root).toBe('World')
      expect(start.state?.files.map((f) => f.path)).toEqual(['World/Media/assets/notes.txt'])
      expect(await v.fs.exists('World/Media/assets/notes.txt')).toBe(true)
      expect(start.state?.written?.steps[0]?.title).toBe('The cast')
    })
  })

  it('in a book that was there before (From an idea), keeps the kind at Make', async () => {
    const { app, start, workspace, settingUp } = await setup(
      [
        { ...READING, fiction: false, genre: '', template: '', found: ['Bees on roofs'] },
        NF_STEPS,
        OUTLINE,
      ],
      { own: true },
    )
    await app.runWithContext(async () => {
      expect(settingUp.notebookWaits).toBe(false)
      await start.read()
      const v = workspace.vault!
      // Read, but the book is as it was until it is made.
      expect(v.project.fiction).not.toBe(false)
      expect(v.project.extensions).toEqual(['people', 'places', 'timeline', 'diagrams'])
      expect(await start.make(labels)).toBe(true)
      expect(v.project.fiction).toBe(false)
      expect(v.project.extensions).toEqual(['sources', 'ideas', 'diagrams'])
      expect(await v.fs.exists('World')).toBe(false)
      expect(await v.fs.exists('Research/Media/assets/notes.txt')).toBe(true)
      expect(workspace.world?.root).toBe('Research')
    })
  })

  it('From an idea with files dropped: the files are there as the idea box opens, and stay', async () => {
    const { app, start, settingUp } = await setup([], { own: true })
    await app.runWithContext(async () => {
      await settingUp.drop()
      await vi.waitFor(() => expect(start.state).toBeNull())
      // What the idea box reads as the step opens on Spark, in the same flush.
      const seen: (number | null)[] = []
      const stop = watch(
        () => settingUp.current?.step,
        (step) => {
          if (step === 'spark') seen.push(start.state?.files.length ?? null)
        },
      )
      await start.begin([UPLOAD])
      await new Promise((r) => setTimeout(r, 50))
      stop()
      expect(seen).toEqual([1])
      expect(start.state?.files).toEqual([UPLOAD])
    })
  })

  it('From an idea forgets the idea’s draft once started: begun again with a file, the box holds the file and no old notes', async () => {
    const { app, start, settingUp, id } = await setup([], { own: true })
    await app.runWithContext(async () => {
      await settingUp.drop()
      await vi.waitFor(() => expect(start.state).toBeNull())
      await start.begin()
      // The idea box's draft, kept as AiSetupDialog keeps it: under the book's key on Spark only.
      const scope = effectScope()
      const box = scope.run(() =>
        useSparkDraft({
          key: () => (settingUp.current?.step === 'spark' ? bookDraftKey(id) : null),
          initial: () => ({
            text: start.state?.braindump ?? '',
            files: (start.state?.files ?? []).map((att, i) => ({
              id: i,
              name: att.name,
              kind: att.kind,
              att,
            })),
          }),
        }),
      )!
      await vi.waitFor(() => expect(box.loaded.value).toBe(true))
      box.draft.text = 'An old idea'
      await new Promise((r) => setTimeout(r, 450))
      await start.spark('An old idea', [], 'Reading')
      await start.leave()
      await start.begin([UPLOAD])
      await vi.waitFor(() => expect(box.loaded.value).toBe(true))
      await new Promise((r) => setTimeout(r, 20))
      expect(box.draft.text).toBe('')
      expect(box.draft.files.map((f) => f.name)).toEqual(['notes.txt'])
      scope.stop()
    })
  })

  it('asks for the steps once, however many callers want them as Reading ends', async () => {
    const { app, start, adapter } = await setup([READING, STEPS, STEPS, STEPS])
    await app.runWithContext(async () => {
      // The sheet's watcher, as it was: the steps wanted whenever nothing runs and none are there.
      const stop = watch(
        () => [start.busy, start.state] as const,
        () => {
          if (start.busy || start.failed || !start.state?.reading || start.state.written) return
          void start.writeSteps()
        },
      )
      // Two callers in the same tick: one Reading.
      const [a, b] = await Promise.all([start.read(), start.read()])
      expect([a, b].filter(Boolean)).toHaveLength(1)
      await new Promise((r) => setTimeout(r, 20))
      stop()
      // One Reading and one steps request: the watcher never saw Reading over without its steps.
      expect(adapter.requests).toHaveLength(2)
      expect(start.state?.written?.steps).toHaveLength(3)
      expect(start.busy).toBe(false)
      expect(start.doing).toBeNull()
    })
  })
  it('drops a call that another book cancelled, and says nothing of it', async () => {
    const { app, start, adapter, pinia, workspace } = await setup([READING, STEPS])
    await app.runWithContext(async () => {
      // The model is still being found when the book changes (start.load cancels what runs).
      let give!: (m: ModelHandle) => void
      vi.spyOn(useAiStore(pinia), 'handle').mockReturnValue(
        new Promise<ModelHandle>((r) => (give = r)),
      )
      const reading = start.read()
      start.cancel()
      give({ adapter, id: 'm', name: 'Test model', profile })
      expect(await reading).toBeNull()
      expect(adapter.requests).toHaveLength(0)
      expect(start.failed).toBeNull()
      expect(start.busy).toBe(false)
      expect(start.state?.reading).toBeUndefined()
      expect(workspace.vault!.project.genre).toBeUndefined()
    })
  })
  it('waits for the Notebook before it reads the files, and reads them again when it opens', async () => {
    const id = `P${++made}`
    const backend = new MemoryBackend({ [id]: book(id) })
    // The Notebook opens after the book: its groups are looked up first, and slowly.
    let open!: () => void
    const gate = new Promise<void>((r) => (open = r))
    const groups = backend.groups.bind(backend)
    const app = createApp({})
    app.provide(BackendKey, backend as unknown as Backend)
    const pinia = createPinia()
    app.use(pinia)
    await app.runWithContext(async () => {
      const workspace = useWorkspaceStore(pinia)
      vi.spyOn(backend, 'groups').mockImplementation(async (x: string) => {
        // The backend's own lookups, before the book is open, go through.
        if (workspace.vault) await gate
        return groups(x)
      })
      const opening = workspace.open(id)
      const adapter = new ScriptedAdapter(
        [READING, STEPS].map((r) => ({ text: JSON.stringify(r) })),
      )
      vi.spyOn(useAiStore(pinia), 'handle').mockResolvedValue({
        adapter,
        id: 'm',
        name: 'Test model',
        profile,
      })
      const start = useStartStore(pinia)
      await vi.waitFor(() => expect(start.state?.braindump).toBe(braindump), { timeout: 5000 })
      expect(workspace.world).toBeNull()
      // Reading asked before the Notebook is open waits for it, and is asked once.
      const reading = start.read()
      await new Promise((r) => setTimeout(r, 20))
      expect(adapter.requests).toHaveLength(0)
      open()
      expect(await opening).toBe(true)
      expect(await reading).toMatchObject({ template: 'horror' })
      expect(adapter.requests).toHaveLength(2)
      expect(sentOf(adapter, 0)).toContain('Yann kept a tide table.')
      // The marks read the files' text too, once the Notebook is there.
      await vi.waitFor(() => expect(start.material).toContain('Yann kept a tide table.'))
    })
  })
  it('refuses to start when nothing given reaches the model, and sends nothing', async () => {
    const IMAGE = {
      ...UPLOAD,
      name: 'map.png',
      path: 'World/Media/assets/map.png',
      kind: 'image' as const,
      mime: 'image/png',
    }
    const { app, start, adapter, pinia, workspace } = await setup([READING, STEPS])
    await app.runWithContext(async () => {
      await workspace.world!.fs.writeBytes(IMAGE.path, new Uint8Array([137, 80, 78, 71]))
      start.patch({ braindump: '', files: [IMAGE] })
      // A model that cannot see: the image is no material for it.
      vi.spyOn(useAiStore(pinia), 'handle').mockResolvedValue({
        adapter,
        id: 'm',
        name: 'Test model',
        profile: { ...profile, vision: false, files: [] },
      })
      expect(await start.read()).toBeNull()
      expect(start.failed).toBe('unread')
      expect(start.unreadable).toBe('image')
      expect(adapter.requests).toHaveLength(0)
      // With a few words of the writer's, it reads, and tells the model the image is there.
      start.failed = null
      start.patch({ braindump, files: [IMAGE] })
      expect(await start.read()).toMatchObject({ template: 'horror' })
      expect(sentOf(adapter, 0)).toContain('cannot see images')
    })
  })

  it('cuts long notes to the model’s window, tells the model where, and says so on the sheet', async () => {
    const { app, start, adapter, pinia } = await setup([READING, STEPS])
    await app.runWithContext(async () => {
      vi.spyOn(useAiStore(pinia), 'handle').mockResolvedValue({
        adapter,
        id: 'm',
        name: 'Test model',
        profile: { ...profile, context: 32_000 },
      })
      start.patch({ braindump: `${braindump} `.repeat(2_000) })
      await start.read()
      expect(start.cut).toEqual([''])
      expect(sentOf(adapter, 0)).toMatch(/Cut here: the notes go on for \d+ more characters/)
      // Every call sends the same material.
      const material = (i: number) =>
        JSON.stringify(adapter.requests[i]!.messages[0]!.content.slice(0, 2))
      expect(material(1)).toBe(material(0))
    })
  })

  it('reads each file once, however many calls send it', async () => {
    const { app, start, workspace, adapter } = await setup([
      READING,
      STEPS,
      { answer: 'Again.', rows: [] },
    ])
    await app.runWithContext(async () => {
      const fs = workspace.world!.fs
      await fs.write('World/Media/assets/more.txt', 'Gwen keeps the key.')
      const reads = vi.spyOn(fs, 'readBytes')
      // A file added is read then, and never again for the calls after; the one there before, not again.
      start.patch({
        files: [UPLOAD, { ...UPLOAD, name: 'more.txt', path: 'World/Media/assets/more.txt' }],
      })
      await start.read()
      await start.again(start.written.find((x) => x.into === 'logline')!)
      expect(adapter.requests).toHaveLength(3)
      expect(sentOf(adapter, 2)).toContain('Gwen keeps the key.')
      expect(reads.mock.calls.map(([p]) => p)).toEqual(['World/Media/assets/more.txt'])
    })
  })

  it('keeps an answer typed apart: the reading and the steps stay as they are, kept on pagehide', async () => {
    const { app, start, workspace } = await setup([READING, STEPS])
    await app.runWithContext(async () => {
      await start.read()
      const s = start.state
      const steps = start.written
      const tpl = start.template
      start.setAnswers({ 'what-does-it-take': 'Her memory' })
      expect(start.state).toBe(s)
      expect(start.written).toBe(steps)
      expect(start.template).toBe(tpl)
      // The tab closes before the wait is over: what was typed is written at once.
      window.dispatchEvent(new Event('pagehide'))
      await new Promise((r) => setTimeout(r, 20))
      const kept = JSON.parse(await workspace.vault!.fs.read('.shiro/setting-up.json'))
      expect(kept.answers).toMatchObject({ 'what-does-it-take': 'Her memory' })
    })
  })

  it('says there is no model, and waits', async () => {
    const { app, start, pinia } = await setup([])
    await app.runWithContext(async () => {
      vi.spyOn(useAiStore(pinia), 'handle').mockResolvedValue(null)
      vi.spyOn(useAiStore(pinia), 'discover').mockResolvedValue(undefined as never)
      expect(await start.read()).toBeNull()
      expect(start.failed).toBe('model')
      expect(start.state?.written).toBeUndefined()
      // Nothing read yet: the Notebook lens still waits, and comes back when the writer leaves.
      const settingUp = useSettingUpStore(pinia)
      expect(settingUp.notebookWaits).toBe(true)
      await settingUp.drop()
      expect(settingUp.notebookWaits).toBe(false)
    })
  })
  it('says AI is off, not to choose a model, when AI is in the chat only, and sends nothing', async () => {
    const { app, start, pinia, adapter } = await setup([READING, STEPS])
    await app.runWithContext(async () => {
      const ai = useAiStore(pinia)
      ai.reach = 'chat'
      expect(await start.read()).toBeNull()
      expect(start.failed).toBe('off')
      expect(adapter.requests).toHaveLength(0)
      // Turned on, it reads.
      ai.reach = 'all'
      start.failed = null
      expect(await start.read()).not.toBeNull()
      expect(adapter.requests.length).toBeGreaterThan(0)
    })
  })

  it('asks no outline with AI in the chat only, and says AI is off', async () => {
    const { app, start, pinia, adapter, draft } = await setup([READING, STEPS])
    await app.runWithContext(async () => {
      await start.read()
      const sent = adapter.requests.length
      const ai = useAiStore(pinia)
      ai.reach = 'chat'
      const shiro = useShiroStore(pinia)
      const got = await shiro.proposeOutline(
        'Outline the book.',
        { premise: 'A lighthouse.', options: {}, title: 'Outline', reply: () => '' },
        'Setting up',
        'Outline',
      )
      expect(got).toBeNull()
      expect(shiro.setupFailed).toBe(SETUP_OFF)
      expect(adapter.requests).toHaveLength(sent)
      expect(draft.chapters).toEqual([])
      // Kept in the settings: put back for the tests after.
      ai.reach = 'all'
    })
  })

  it('From an idea marks the book as there before, and leaving it leaves the book as it was', async () => {
    const { app, start, settingUp, workspace } = await setup([], { own: true })
    await app.runWithContext(async () => {
      await settingUp.drop()
      await vi.waitFor(() => expect(start.state).toBeNull())
      const file = new File(['tides'], 'tides.txt')
      await start.begin([], [file])
      expect(settingUp.current).toMatchObject({ by: 'ai', step: 'spark', existing: true })
      expect(settingUpOf(workspace.vault!.project)?.existing).toBe(true)
      // Files dropped on the chat's box wait for the idea box, which saves them as its own.
      expect(start.handed).toEqual([file])
      // Not now.
      await start.leave()
      expect(settingUp.current).toBeNull()
      expect(workspace.vault!.project.setting_up).toBeUndefined()
      expect(await workspace.vault!.fs.exists('.shiro/setting-up.json')).toBe(false)
    })
  })

  it('keeps the error’s words, for ShiroError to say what went wrong', async () => {
    const { app, start, pinia } = await setup([])
    await app.runWithContext(async () => {
      const raw = '529 {"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}'
      const adapter = {
        // eslint-disable-next-line require-yield
        async *stream() {
          throw new Error(raw)
        },
      }
      vi.spyOn(useAiStore(pinia), 'handle').mockResolvedValue({
        adapter,
        id: 'm',
        name: 'Test model',
        profile,
      } as unknown as ModelHandle)
      vi.spyOn(console, 'error').mockImplementation(() => {})
      expect(await start.read()).toBeNull()
      expect(start.failed).toBe('error')
      expect(start.failure).toBe(raw)
    })
  })
})

describe('With AI’s first draft goes into the book at once', () => {
  it('puts every draft in its scene as one change of Shiro’s, which History can take back', async () => {
    const { app, pinia, start, workspace, settingUp } = await setup([])
    await app.runWithContext(async () => {
      const v = workspace.vault!
      await settingUp.save({ ...settingUp.current!, step: 'draft' })
      const next = useNextScenesStore(pinia)
      next.drafts = {
        s1: { scene: 's1', text: 'The drawer stuck, then gave.', model: 'Test model', at: '' },
      }
      expect(await start.finish('The first draft')).toBe('s1')
      // In the book, as Shiro's words, with no ghost left to keep.
      expect(v.bodyOf('s1')).toContain('The drawer stuck, then gave.')
      expect(next.drafts.s1).toBeUndefined()
      expect(await v.fs.read('.shiro/provenance.jsonl')).toContain('"origin":"generated"')
      // One entry in History, named for the draft.
      const entries = await v.history.list({ fresh: true })
      expect(entries.filter((e) => e.label === 'The first draft')).toHaveLength(1)
      expect(settingUpOf(v.project)).toBeNull()
    })
  })
})
