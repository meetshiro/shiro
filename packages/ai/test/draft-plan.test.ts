import { describe, expect, it } from 'vitest'
import {
  beatIndex,
  builtinAction,
  castVoices,
  characterVoiceSkill,
  DEFAULT_GUARDS,
  emptyLedger,
  estimateDraft,
  HOSTED_MODELS,
  mainCast,
  noteScene,
  parseSkill,
  payoffCount,
  payoffNotes,
  planPayoffs,
  readLedger,
  readPlan,
  runAction,
  ScriptedAdapter,
  serializeSkill,
  speechOf,
  withTasteRules,
  type Book,
  type ModelHandle,
  type Skill,
  type StoryLedger,
} from '../src'
import { makeBook, sceneId } from './helpers'

const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
const handle = (adapter: ScriptedAdapter): ModelHandle => ({
  adapter,
  id: 'test-model',
  name: 'Test model',
  profile,
})

/** The test book, with four empty scenes after its three, each with beats. */
async function planned(): Promise<Book> {
  const b = await makeBook()
  const ch = b.vault.chapterOf(sceneId(b, 'Empty'))!
  for (const [title, beats] of [
    ['Low Tide', ['Mara finds the key', 'Joss lies about the boat']],
    ['The Lighthouse', ['The climb', 'The lamp is out']],
    ['Night Crossing', ['They row out', 'The engine dies', 'Mara opens the locker']],
    ['Landfall', ['Ashore at dawn']],
  ] as const) {
    const s = await b.vault.createScene(ch.id, title)
    await b.vault.saveScene(s.id, '', { beats: [...beats], cast: ['[[Mara Vey]]', '[[Joss]]'] })
  }
  return b
}

const voice = (over: Partial<Skill> = {}): Skill => ({
  name: 'book-voice',
  description: 'The book.',
  kind: 'voice',
  languages: ['en'],
  short: '',
  body: 'Close third, past tense.',
  where: 'project',
  ...over,
})

describe('the setups and payoffs plan', () => {
  it('ties each end to a scene still to draft and a beat of it', async () => {
    const b = await planned()
    // Scenes 1 and 2 are written: nothing is planted there.
    const plan = readPlan(b, [
      {
        what: 'A brass key',
        pays: 'It opens the locker',
        setup_scene: 4,
        setup_beat: 1,
        payoff_scene: 6,
        payoff_beat: 3,
      },
      {
        what: 'Too late',
        pays: 'x',
        setup_scene: 1,
        setup_beat: 0,
        payoff_scene: 6,
        payoff_beat: 1,
      },
      {
        what: 'Backwards',
        pays: 'x',
        setup_scene: 6,
        setup_beat: 1,
        payoff_scene: 4,
        payoff_beat: 1,
      },
      {
        what: 'Beat past the end',
        pays: 'It lands',
        setup_scene: 5,
        setup_beat: 9,
        payoff_scene: 7,
        payoff_beat: 0,
      },
    ])
    expect(plan).toHaveLength(2)
    expect(plan[0]).toMatchObject({
      id: 'p1',
      setup: { scene: sceneId(b, 'Low Tide'), beat: 0, text: 'Mara finds the key' },
      payoff: { scene: sceneId(b, 'Night Crossing'), beat: 2, text: 'Mara opens the locker' },
    })
    expect(plan[1]!.setup).toMatchObject({ beat: 1, text: 'The lamp is out' })
    expect(payoffCount(2)).toBe(0)
    expect(payoffCount(8)).toBe(2)
  })

  it('plans in a scene that holds only a template’s headings, as in one still empty', async () => {
    const b = await planned()
    const low = sceneId(b, 'Low Tide')
    await b.vault.saveScene(low, '## What she finds\n\n%%? What is in the sand?%%\n\n## After\n')
    const plan = readPlan(b, [
      { what: 'A key', pays: 'It opens', setup_scene: 4, setup_beat: 1, payoff_scene: 6 },
    ])
    expect(plan[0]?.setup.scene).toBe(low)
    const ad = new ScriptedAdapter([{ text: JSON.stringify({ payoffs: [] }) }])
    await planPayoffs(handle(ad), b, emptyLedger())
    const sent = JSON.stringify(ad.requests[0])
    expect(sent).toContain('4. Low Tide')
    expect(sent).not.toContain('Low Tide (written already')
  })

  it('numbers the scenes as the outline does, a hidden one counted', async () => {
    const b = await planned()
    await b.vault.updateMeta(sceneId(b, 'The Wheelhouse'), { ai: 'never' })
    // The outline in the same call shows Low Tide as scene 4, after the hidden scene 2.
    const plan = readPlan(b, [
      { what: 'A key', pays: 'It opens', setup_scene: 4, setup_beat: 1, payoff_scene: 6 },
    ])
    expect(plan[0]?.setup.scene).toBe(sceneId(b, 'Low Tide'))
    expect(plan[0]?.payoff.scene).toBe(sceneId(b, 'Night Crossing'))
    const ad = new ScriptedAdapter([{ text: JSON.stringify({ payoffs: [] }) }])
    await planPayoffs(handle(ad), b, emptyLedger())
    const sent = JSON.stringify(ad.requests[0])
    expect(sent).toContain('4. Low Tide')
    expect(sent).toContain('3. Empty')
  })

  it('finds a beat again by its words when the beats move', () => {
    const at = { scene: 'x', beat: 0, text: 'Mara finds the key' }
    expect(beatIndex(at, ['Joss lies', 'Mara finds the key'])).toBe(1)
    expect(beatIndex(at, ['Rewritten', 'Also new'])).toBe(0)
    expect(beatIndex({ ...at, beat: 5, text: '' }, ['One', 'Two'])).toBe(1)
  })

  it('tells each scene its plan, and each beat its line', async () => {
    const b = await planned()
    const low = sceneId(b, 'Low Tide')
    const night = sceneId(b, 'Night Crossing')
    const l: StoryLedger = {
      ...emptyLedger(),
      payoffs: [
        {
          id: 'p1',
          what: 'A brass key',
          pays: 'It opens the locker',
          setup: { scene: low, beat: 0, text: 'Mara finds the key' },
          payoff: { scene: night, beat: 2, text: 'Mara opens the locker' },
          planted: false,
        },
      ],
    }
    const plant = payoffNotes(b, l, low)
    expect(plant.text).toContain('Beat 1: Plant this')
    expect(plant.beats[0]).toContain('A brass key')
    expect(plant.beats[1]).toBeUndefined()
    const pay = payoffNotes(b, l, night)
    expect(pay.beats[2]).toContain('Pay this off')
    // The draft that should have planted it missed: the payoff makes it clear.
    expect(pay.beats[2]).toContain('may have missed it')
    expect(payoffNotes(b, l, sceneId(b, 'Landfall')).text).toBe('')
  })

  it('gives a beat its line while it is written, and no other', async () => {
    const b = await planned()
    const id = sceneId(b, 'Low Tide')
    const ad = new ScriptedAdapter([{ text: 'She found it.' }, { text: 'He lied.' }])
    await runAction({
      action: builtinAction('continue'),
      model: () => handle(ad),
      book: b,
      place: { scene: id, before: '', after: '' },
      locale: 'en',
      skills: [],
      // Short beats would be asked to go on: one call a beat here.
      guards: { ...DEFAULT_GUARDS, enabled: { ...DEFAULT_GUARDS.enabled, length: false } },
      length: 'scene',
      draft: { system: [], context: '', beats: { 1: 'In this beat: PLANT THE KEY' } },
    })
    expect(JSON.stringify(ad.requests[0])).not.toContain('PLANT THE KEY')
    expect(JSON.stringify(ad.requests[1])).toContain('PLANT THE KEY')
  })

  it('notes whether a drafted scene planted what it should', async () => {
    const b = await planned()
    const low = sceneId(b, 'Low Tide')
    const l: StoryLedger = {
      ...emptyLedger(),
      payoffs: [
        {
          id: 'p1',
          what: 'A brass key',
          pays: 'It opens the locker',
          setup: { scene: low, beat: 0, text: '' },
          payoff: { scene: sceneId(b, 'Night Crossing'), beat: 2, text: '' },
        },
      ],
    }
    const reply = (delivered: string[]) => ({
      text: JSON.stringify({
        happened: 'Mara finds a key.',
        people: [],
        opened: [],
        closed: [],
        facts: [],
        phrases: [],
        delivered,
      }),
    })
    const ad = new ScriptedAdapter([reply(['p1']), reply([]), reply([' [P1] '])])
    const yes = await noteScene(handle(ad), b, l, low, 'Mara found the key in the sand.')
    expect(JSON.stringify(ad.requests[0])).toContain('[p1] plant: A brass key')
    expect(yes?.ledger.payoffs?.[0]?.planted).toBe(true)
    const no = await noteScene(handle(ad), b, l, low, 'Mara walked.')
    expect(no?.ledger.payoffs?.[0]?.planted).toBe(false)
    // The id as the model may write it back, with its brackets and spaces.
    const bracketed = await noteScene(handle(ad), b, l, low, 'Mara found the key.')
    expect(bracketed?.ledger.payoffs?.[0]?.planted).toBe(true)
    // The ledger file keeps the plan, the taste check and the voices drafted.
    const back = readLedger(JSON.stringify({ ...no!.ledger, taste: 'asked', cast: ['Mara Vey'] }))
    expect(back.payoffs?.[0]).toMatchObject({ id: 'p1', planted: false })
    expect(back).toMatchObject({ taste: 'asked', cast: ['Mara Vey'] })
  })
})

describe('character voices', () => {
  it('are POV voice skills whose dialogue section the drafts read', async () => {
    const s = characterVoiceSkill(
      'Joss Tamberlane',
      'Short sentences.\n- Never says sorry.',
      ['“Late again.”'],
      'en',
    )
    const back = parseSkill(serializeSkill(s), 'project')!
    expect(back).toMatchObject({
      name: 'voice-joss-tamberlane',
      kind: 'voice',
      pov: ['Joss Tamberlane'],
    })
    expect(speechOf(back)).toContain('- Never says sorry.')
    expect(speechOf(back)).toContain('Late again')
  })

  it('give every one in a scene their way of talking, and keep the book’s voice under a POV one', async () => {
    const b = await planned()
    const joss = {
      ...characterVoiceSkill('Joss Tamberlane', 'Clipped.', [], 'en'),
      where: 'project' as const,
    }
    const mara = {
      ...characterVoiceSkill('Mara Vey', 'Asks questions.', [], 'en'),
      where: 'project' as const,
    }
    const book = voice()
    const text = castVoices([book, joss, mara], b, sceneId(b, 'Low Tide'))
    expect(text).toContain('Mara Vey:\n- Asks questions.')
    expect(text).toContain('Joss Tamberlane:\n- Clipped.')
    // The Harbour is told by Mara: her voice is the scene's, the book's stays under it.
    const harbour = castVoices([book, mara], b, sceneId(b, 'The Harbour'))
    expect(harbour).toContain("The book's own voice still holds")
    expect(harbour).toContain('Close third, past tense.')
    expect(
      mainCast(
        b,
        b.vault.scenes().map((s) => s.id),
      ),
    ).toEqual(['Mara Vey', 'Joss Tamberlane'])
  })
})

describe('the taste check', () => {
  it('writes its rules into the book’s voice skill, replacing the last ones', () => {
    const mine = voice({
      name: 'your-voice',
      where: 'account',
      short: 'Keep it plain.',
      fingerprint: undefined,
    })
    const once = withTasteRules(mine, ['More dialogue.'], { lang: 'en', title: 'The book’s voice' })
    expect(once).toMatchObject({ name: 'your-voice', kind: 'voice' })
    expect('where' in once).toBe(false)
    expect(once.body).toBe(
      'Close third, past tense.\n\n## After the first chapter\n\n- More dialogue.',
    )
    expect(once.short).toContain('- More dialogue.')
    const twice = withTasteRules({ ...once, where: 'project' }, ['Shorter sentences.'], {
      lang: 'en',
      title: '',
    })
    expect(twice.body).not.toContain('More dialogue')
    expect(twice.body).toContain('- Shorter sentences.')
    // A book without a voice gets one.
    expect(
      withTasteRules(null, ['Less weather.'], { lang: 'fr', title: 'La voix du livre' }),
    ).toMatchObject({
      name: 'book-voice',
      title: 'La voix du livre',
      body: '## Après le premier chapitre\n\n- Less weather.',
    })
  })
})

describe('time and cost up front', () => {
  it('counts each scene at its aim, else its beats, and a call per beat', async () => {
    const b = await planned()
    const low = sceneId(b, 'Low Tide')
    const land = sceneId(b, 'Landfall')
    const e = estimateDraft(b, [low, land], { [low]: 2000 })
    // Low Tide: 2,000 words over 2 beats; Landfall: one beat, written as one beat is. About a
    // quarter of the beats are asked to go on.
    expect(e.words).toBe(2350)
    expect(e.write.calls).toBe(4)
    expect(e.write.usage.outputTokens).toBeGreaterThan(3000)
    expect(e.notes.calls).toBe(2 * 2 + 2)
    // The chapter's check reads its budget, the chapter and the scenes around it, on its own model.
    expect(e.check.calls).toBe(1)
    expect(e.check.usage.inputTokens).toBeGreaterThanOrEqual(15_000)
    // What is read back from the cache is part of the input, as a call reports it.
    expect(e.write.usage.cachedTokens).toBeLessThan(e.write.usage.inputTokens)
    expect(e.notes.usage.cachedTokens).toBeLessThan(e.notes.usage.inputTokens)
  })

  it('counts the beats of a short scene as the calls the draft makes, at its aim', async () => {
    const b = await planned()
    const low = sceneId(b, 'Low Tide')
    b.vault.node(low)!.meta.beats = ['A', 'B', 'C', 'D']
    const e = estimateDraft(b, [low], { [low]: 250 })
    expect(e.words).toBe(250)
    // One call, and a share of one asked to go on.
    expect(e.write.calls).toBe(1)
  })
})
