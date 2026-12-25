import { describe, expect, it } from 'vitest'
import {
  briefScene,
  builtinAction,
  DEFAULT_GUARDS,
  draftContext,
  draftSystem,
  emptyLedger,
  foldLedger,
  forgetScene,
  isFiction,
  HOSTED_MODELS,
  lastWords,
  ledgerBlock,
  ledgerBudget,
  personNamer,
  notedFrom,
  noteScene,
  planOf,
  readLedger,
  runAction,
  ScriptedAdapter,
  writersVoice,
  cleanProse,
  inPiece,
  neighbours,
  readPlan,
  type ModelHandle,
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
const prose = (words: number) =>
  Array.from({ length: words }, (_, i) => (i % 9 === 8 ? 'waves.' : 'grey')).join(' ')

const update = {
  happened: 'Mara misses the ferry; Joss finds her.',
  people: [
    { name: 'Mara', where: 'the quay', state: 'soaked, furious', knows: 'the ferry left early' },
  ],
  opened: ['Why did the ferry leave early?'],
  closed: [],
  facts: ['It is raining.'],
  phrases: ['the grey water'],
}

describe('the story ledger', () => {
  it('folds a scene in: people by name, threads opened and closed, the newest kept', () => {
    let l = foldLedger(emptyLedger(), 'a', { ...update, opening: 'Mara ran.', closing: 'Gone.' })
    expect(l.scenes.a).toBe('Mara misses the ferry; Joss finds her.')
    expect(l.threads).toEqual(['Why did the ferry leave early?'])
    l = foldLedger(l, 'b', {
      happened: 'Rousse explains.',
      people: [{ name: 'mara', where: 'the wheelhouse', state: '', knows: '' }],
      opened: [],
      closed: ['why did the ferry leave early?'],
      facts: ['It is raining.', 'The radio is dead.'],
      phrases: [],
      opening: 'Rousse kept watch.',
      closing: 'Night.',
    })
    // One Mara, moved, her state kept where the update left it empty.
    expect(l.people).toHaveLength(1)
    expect(l.people[0]).toMatchObject({ where: 'the wheelhouse', state: 'soaked, furious' })
    expect(l.threads).toEqual([])
    expect(l.facts).toEqual(['It is raining.', 'The radio is dead.'])
    expect(l.used.openings).toEqual(['Mara ran.', 'Rousse kept watch.'])
  })

  it('reads a broken or partial file as an empty ledger', () => {
    expect(readLedger('{oops')).toEqual(emptyLedger())
    expect(readLedger(JSON.stringify({ threads: ['x', 3], people: [{ name: '' }] }))).toMatchObject(
      {
        threads: ['x'],
        people: [],
      },
    )
  })

  it('shows the story so far in book order, and every list', async () => {
    const b = await makeBook()
    const a = sceneId(b, 'The Harbour')
    const w = sceneId(b, 'The Wheelhouse')
    let l = foldLedger(emptyLedger(), w, {
      ...update,
      happened: 'Second.',
      opening: '',
      closing: '',
    })
    l = foldLedger(l, a, { ...update, happened: 'First.', opening: '', closing: '' })
    const text = ledgerBlock(b, l)
    expect(text.indexOf('The Harbour: First.')).toBeLessThan(
      text.indexOf('The Wheelhouse: Second.'),
    )
    // Under the Notebook's name for her.
    expect(text).toContain('Mara Vey, the quay. soaked, furious. Knows: the ferry left early')
    expect(text).toContain('Still open:\n- Why did the ferry leave early?')
    expect(text).toContain('Never contradict:\n- It is raining.')
    // Shiro's working file, not the writer's to correct.
    expect(text).not.toContain('corrected')
  })
})

describe('the ledger and the book’s order', () => {
  const later = {
    happened: 'Mara takes the wheel.',
    people: [{ name: 'Mara', where: 'the wheelhouse', state: 'calm', knows: 'Rousse lied' }],
    opened: [],
    closed: ['Why did the ferry leave early?'],
    facts: ['The radio is dead.'],
    phrases: [],
    opening: 'Rousse kept watch.',
    closing: 'Night.',
  }

  it('reads an earlier scene again without sending anyone back or reopening what closed', async () => {
    const b = await makeBook()
    const first = sceneId(b, 'The Harbour')
    const second = sceneId(b, 'The Wheelhouse')
    let l = foldLedger(emptyLedger(), first, { ...update, opening: 'Mara ran.', closing: 'Gone.' })
    l = foldLedger(l, second, later)
    expect(l.threads).toEqual([])
    // The writer changed the first scene: Shiro reads it again, after the second.
    const ad = new ScriptedAdapter([
      {
        text: JSON.stringify({
          ...update,
          happened: 'Mara misses the ferry and loses her bag.',
          people: [
            { name: 'Mara', where: 'the quay', state: 'soaked', knows: '' },
            { name: 'Joss', where: 'the quay', state: 'worried', knows: '' },
          ],
          facts: ['Her bag went into the water.'],
        }),
      },
    ])
    const n = await noteScene(handle(ad), b, l, first, 'Mara ran. Her bag fell in. Gone.')
    const out = n!.ledger
    expect(out.scenes[first]).toBe('Mara misses the ferry and loses her bag.')
    // Where she is now is where the furthest scene left her.
    expect(out.people.find((p) => p.name === 'Mara')).toMatchObject({
      where: 'the wheelhouse',
      state: 'calm',
      knows: 'Rousse lied',
    })
    // Someone the ledger did not know is added; what closed stays closed.
    expect(out.people.map((p) => p.name)).toContain('Joss')
    expect(out.threads).toEqual([])
    expect(out.facts).toEqual(
      expect.arrayContaining(['The radio is dead.', 'Her bag went into the water.']),
    )
    expect(out.used.openings).toEqual(['Mara ran.', 'Rousse kept watch.'])
  })

  it('keeps what the catch-up left unread and what was asked for in vain', () => {
    const l = readLedger(
      JSON.stringify({ skipped: ['a', '', 3], tried: { payoffs: 2, cast: 'x' }, scenes: {} }),
    )
    expect(l.skipped).toEqual(['a'])
    expect(l.tried).toEqual({ payoffs: 2, cast: 0 })
    expect(readLedger('{}').tried).toBeUndefined()
  })
})

describe('a scene the ledger forgets', () => {
  const at = (happened: string, o: Partial<Parameters<typeof foldLedger>[2]> = {}) => ({
    ...update,
    happened,
    opening: '',
    closing: '',
    ...o,
  })

  it('takes back what its note took when its draft is dropped', () => {
    let l = foldLedger(emptyLedger(), 'a', at('Mara misses the ferry.'))
    l = foldLedger(
      l,
      'b',
      at('Mara steals a boat.', {
        people: [
          { name: 'Mara', where: 'at sea', state: 'reckless', knows: '' },
          { name: 'Rousse', where: 'the boat', state: 'asleep', knows: '' },
        ],
        opened: ['Will Rousse wake?'],
        closed: ['Why did the ferry leave early?'],
        facts: ['The boat is red.', 'It is raining.'],
      }),
    )
    const out = forgetScene(l, 'b')
    expect(out.scenes).toEqual({ a: 'Mara misses the ferry.' })
    // Mara is back where the first scene left her; Rousse came with the dropped scene.
    expect(out.people).toEqual([
      {
        name: 'Mara',
        where: 'the quay',
        state: 'soaked, furious',
        knows: 'the ferry left early',
        from: 'a',
      },
    ])
    expect(out.threads).toEqual(['Why did the ferry leave early?'])
    // A fact the first scene states too stays.
    expect(out.facts).toEqual(['It is raining.'])
  })

  it('keeps a person a later scene moved since', () => {
    let l = foldLedger(emptyLedger(), 'a', at('One.'))
    l = foldLedger(
      l,
      'b',
      at('Two.', { people: [{ name: 'Mara', where: 'b', state: '', knows: '' }] }),
    )
    l = foldLedger(
      l,
      'c',
      at('Three.', { people: [{ name: 'Mara', where: 'c', state: '', knows: '' }] }),
    )
    expect(forgetScene(l, 'b').people[0]).toMatchObject({ where: 'c', from: 'c' })
  })

  it('written again, holds only the new draft’s facts', () => {
    let l = foldLedger(emptyLedger(), 'a', at('One.', { facts: ['Her eyes are brown.'] }))
    // Write again for the check: the old draft's facts go before the new one is noted.
    l = foldLedger(forgetScene(l, 'a'), 'a', at('One again.', { facts: ['Her eyes are green.'] }))
    expect(l.facts).toEqual(['Her eyes are green.'])
    // Read again without forgetting first, a scene replaces what its last note took.
    l = foldLedger(l, 'a', at('Once more.', { facts: ['Her eyes are grey.'] }))
    expect(l.facts).toEqual(['Her eyes are grey.'])
  })

  it('knows the words each note was read from', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    const ad = new ScriptedAdapter([{ text: JSON.stringify(update) }])
    const n = await noteScene(handle(ad), b, emptyLedger(), id, 'Mara ran.  It was over.\n')
    expect(notedFrom(n!.ledger, id, 'Mara ran. It was over.')).toBe(true)
    expect(notedFrom(n!.ledger, id, 'Mara walked. It was over.')).toBe(false)
    expect(notedFrom(n!.ledger, 'other', 'Mara ran. It was over.')).toBe(false)
    // Kept in the file and read back.
    const back = readLedger(JSON.stringify(n!.ledger))
    expect(back.read).toEqual(n!.ledger.read)
    expect(back.people).toEqual(n!.ledger.people)
  })

  it('folds a note into the ledger as it stands when the note comes back', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    const ad = new ScriptedAdapter([{ text: JSON.stringify(update) }])
    const asked = emptyLedger()
    const n = await noteScene(handle(ad), b, asked, id, 'Mara ran. It was over.')
    // Kept while the note was on its way: a comment held, a check found, the taste answer.
    const now: StoryLedger = {
      ...asked,
      held: ['c1'],
      checks: { other: [{ id: 'k', message: 'Rain.', quote: 'rain' }] },
      taste: 'done',
    }
    const l = n!.apply(now)
    expect(l.scenes[id]).toBe(update.happened)
    expect(notedFrom(l, id, 'Mara ran. It was over.')).toBe(true)
    expect(l.held).toEqual(['c1'])
    expect(l.checks?.other).toHaveLength(1)
    expect(l.taste).toBe('done')
    // The ledger it was asked with is not where it lands.
    expect(n!.ledger.held).toBeUndefined()
  })

  it('reads a file from before notes kept their sources, and forgets only a summary there', () => {
    const old = readLedger(
      JSON.stringify({
        version: 1,
        scenes: { a: 'One.', b: 'Two.' },
        people: [{ name: 'Mara', where: 'the quay', state: '', knows: '' }],
        threads: ['Why?'],
        facts: ['It is raining.'],
        used: { openings: [], closings: [], phrases: [] },
      }),
    )
    expect(old.read).toBeUndefined()
    expect(old.people).toEqual([{ name: 'Mara', where: 'the quay', state: '', knows: '' }])
    // A note from before counts as current; forgetting it keeps what has no known source.
    expect(notedFrom(old, 'a', 'anything')).toBe(true)
    const out = forgetScene(old, 'b')
    expect(out.scenes).toEqual({ a: 'One.' })
    expect(out).toMatchObject({ people: old.people, threads: ['Why?'], facts: ['It is raining.'] })
    // A newer scene restating an old fact does not take it with it when it goes.
    const l = foldLedger(old, 'c', at('Three.', { facts: ['It is raining.'], people: [] }))
    expect(forgetScene(l, 'c').facts).toEqual(['It is raining.'])
  })
})

describe('the ledger in a long book', () => {
  /** The test book with ten chapters of ten scenes after it, every scene noted. */
  async function long(): Promise<{
    b: Awaited<ReturnType<typeof makeBook>>
    l: StoryLedger
    ids: string[]
  }> {
    const b = await makeBook()
    await b.world!.create('character', 'Anna Keller', { aliases: [] })
    const ids: string[] = []
    let l = emptyLedger()
    for (let c = 1; c <= 10; c++) {
      const ch = await b.vault.createFolder(b.vault.manuscript.id, `Part ${c}`)
      for (let i = 1; i <= 10; i++) {
        const s = await b.vault.createScene(ch.id, `Scene ${c}.${i}`)
        ids.push(s.id)
        l = foldLedger(
          l,
          s.id,
          {
            happened: `In scene ${c}.${i} Mara crosses the bay again and finds a new mark on the hull, which she hides from Joss. Then the tide turns.`,
            people: [
              {
                name: i % 2 ? 'Anna' : 'Anna Keller',
                where: `the dock ${c}.${i}`,
                state: 'tired',
                knows: 'the hull is marked',
              },
              {
                name: `Sailor ${c}.${i}`,
                where: 'the bar',
                state: 'drunk',
                knows: 'nothing at all of use',
              },
            ],
            opened: [`Who marked hull number ${c}.${i}, and why does Mara hide it?`],
            closed: [],
            facts: [
              `Fact ${c}.${i}: the mark on the hull is a blue cross painted at night.`,
              `Weather ${c}.${i}: fog over the bay.`,
            ],
            phrases: [],
            opening: '',
            closing: '',
          },
          // As a scene's note folds it in: people by who they are.
          {
            name: personNamer(
              b,
              l.people.map((p) => p.name),
            ),
          },
        )
      }
    }
    return { b, l, ids }
  }

  it('fits a small model’s window, the same way every time, and keeps everything stored', async () => {
    const { b, l, ids } = await long()
    const scene = ids[99]!
    const budget = ledgerBudget(16_000)
    const whole = ledgerBlock(b, l, { scene })
    expect(Math.ceil(whole.length / 4)).toBeGreaterThan(budget * 4)
    const text = ledgerBlock(b, l, { budget, scene })
    expect(Math.ceil(text.length / 4)).toBeLessThanOrEqual(budget)
    expect(ledgerBlock(b, l, { budget, scene })).toBe(text)
    // The founding facts and the main question stay whole.
    expect(text).toContain('- Fact 1.1: the mark on the hull is a blue cross painted at night.')
    expect(text).toContain('- Who marked hull number 1.1, and why does Mara hide it?')
    // The newest stay whole too.
    expect(text).toContain('- Weather 10.10: fog over the bay.')
    // The scene's own chapter, its latest scenes at least, scene by scene.
    expect(text).toContain('- Scene 10.9: In scene 10.9 Mara crosses')
    expect(text).not.toContain('- Scene 1.1:')
    // Anna and Anna Keller are one person, under the Notebook's name.
    expect(text.match(/^- Anna\b.*$/gm)).toEqual([
      expect.stringMatching(/^- Anna Keller, the dock 10\.10/),
    ])
    // Nothing went from the ledger itself.
    expect(l.facts).toHaveLength(200)
    expect(l.threads).toHaveLength(100)
    expect(Object.keys(l.scenes)).toHaveLength(100)
    expect(l.people.filter((p) => p.name.startsWith('Anna'))).toHaveLength(1)
    // The brief and the note read it cut to the model they run on.
    const ad = new ScriptedAdapter([{ text: JSON.stringify(update) }])
    const small = { ...handle(ad), profile: { ...profile, context: 16_000 } }
    await noteScene(small, b, l, scene, 'Mara ran. It was over.')
    const sent = JSON.stringify(ad.requests[0])
    expect(sent).toContain('Scene 10.9: In scene 10.9')
    expect(sent).not.toContain('Scene 1.1: In scene 1.1')
  })

  it('folds chapters well behind into a line each before cutting anything else', async () => {
    const { b, l, ids } = await long()
    const scene = ids[95]!
    const whole = ledgerBlock(b, l, { scene })
    const text = ledgerBlock(b, l, { scene, budget: Math.ceil(whole.length / 4) - 1 })
    expect(text).toContain('the earlier chapters in brief')
    expect(text).toMatch(/^- Part 1 \(10 scenes\): In scene 1\.1 Mara/m)
    // The chapter before the scene's own stays scene by scene, and every fact whole.
    expect(text).toContain('- Scene 9.1: In scene 9.1 Mara crosses')
    expect(text).toContain('- Fact 5.5: the mark on the hull is a blue cross painted at night.')
  })

  it('knows a first name by the full name it opens, or the Notebook’s alias', async () => {
    const b = await makeBook()
    const name = personNamer(b, ['Rousse Delmas', 'Rousse'])
    expect(name('Mara')).toBe('Mara Vey')
    expect(name('joss')).toBe('Joss Tamberlane')
    expect(name('Rousse')).toBe('Rousse Delmas')
    // Two full names open "Ann": neither is chosen.
    expect(personNamer(b, ['Ann Lee', 'Ann Roy'])('Ann')).toBe('Ann')
  })
})

describe('a drafting run', () => {
  it('gives the scene its place, the scene before at length, the next one and its brief', async () => {
    const b = await makeBook()
    const w = sceneId(b, 'The Wheelhouse')
    const l = foldLedger(emptyLedger(), 'x', { ...update, opening: 'Mara ran.', closing: '' })
    const c = draftContext(b, l, w, { brief: 'Going in: soaked.', drafts: {} })
    expect(c).toContain('This is scene 2 of 3, in Chapter 1.')
    expect(c).toContain('The scene before, "The Harbour", ends like this')
    expect(c).toContain('“You’re late,” Joss said.')
    expect(c).toContain('The scene after this one, "Empty"')
    expect(c).toContain('Going in: soaked.')
    expect(c).toContain('Openings already used:\n- Mara ran.')
    // The last scene says so.
    expect(draftContext(b, l, sceneId(b, 'Empty'), { brief: '', drafts: {} })).toContain(
      'last scene',
    )
    expect(c).not.toContain('Its chapter runs')
    // How long its chapter runs, when the writer's chapters say.
    expect(draftContext(b, l, w, { brief: '', drafts: {}, chapterWords: 3480 })).toContain(
      'Its chapter runs about 3,500 words in all',
    )
  })

  it('reads a scene before that holds only a template’s headings as its draft', async () => {
    const b = await makeBook()
    const w = sceneId(b, 'The Wheelhouse')
    await b.vault.saveScene(w, '## Steps\n\n## When it goes wrong\n')
    const empty = sceneId(b, 'Empty')
    expect(draftContext(b, emptyLedger(), empty, { brief: '', drafts: {} })).not.toContain(
      'The scene before',
    )
    const c = draftContext(b, emptyLedger(), empty, {
      brief: '',
      drafts: { [w]: 'Rousse drafted.' },
    })
    expect(c).toContain('Rousse drafted.')
    expect(c).not.toContain('## Steps')
  })

  it('shares the outline, the voice and the ledger as stable layers', async () => {
    const b = await makeBook()
    const l = {
      ...foldLedger(emptyLedger(), 'x', { ...update, opening: '', closing: '' }),
      voice: 'A voice.',
    }
    const sys = draftSystem(b, l)
    expect(sys.every((s) => s.stable)).toBe(true)
    expect(sys[0]!.text).toContain('1. The Harbour')
    expect(sys[1]!.text).toContain('A voice.')
    expect(sys[2]!.text).toContain('The story ledger')
  })

  it('briefs a scene and notes it after', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    const ad = new ScriptedAdapter([
      {
        text: JSON.stringify({
          going_in: 'Late.',
          goal: 'Catch the ferry.',
          turn: 'It is gone.',
          last_image: 'Empty water.',
          threads: ['a', 'b', 'c', 'd'],
          avoid: '',
        }),
      },
      { text: JSON.stringify(update) },
    ])
    const r = await briefScene(handle(ad), b, emptyLedger(), id, {})
    expect(r.brief).toContain('The turn: It is gone.')
    expect(r.brief).toContain('Threads to touch: a; b; c')
    const n = await noteScene(handle(ad), b, emptyLedger(), id, 'Mara ran. It was over.')
    expect(n?.ledger.scenes[id]).toBe(update.happened)
    expect(n?.ledger.used).toMatchObject({ openings: ['Mara ran.'], closings: ['It was over.'] })
  })

  it('writes each beat with the run’s context, the scene’s start once it outgrows the prompt', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'Empty')
    b.vault.node(id)!.meta.beats = ['One', 'Two']
    const ad = new ScriptedAdapter([{ text: prose(2100) }, { text: prose(300) }])
    await runAction({
      action: builtinAction('continue'),
      model: () => handle(ad),
      book: b,
      place: { scene: id, before: '', after: '' },
      locale: 'en',
      skills: [],
      guards: DEFAULT_GUARDS,
      length: 'scene',
      // Beats long enough that the first one runs past 2,000 words within its length.
      words: 5000,
      draft: { system: [{ text: 'OUTLINE', stable: true }], context: 'CONTEXT HERE' },
    })
    const first = JSON.stringify(ad.requests[0])
    expect(first).toContain('OUTLINE')
    expect(first).toContain('CONTEXT HERE')
    expect(first).not.toContain('How this scene began')
    // The first beat ran past 2,000 words: the second is shown how the scene began.
    expect(JSON.stringify(ad.requests[1])).toContain('How this scene began')
  })

  it('takes the voice from the writer’s own text, never from a draft', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Wheelhouse')
    await b.vault.saveScene(id, prose(200))
    expect(writersVoice(b, new Set())).toContain('grey')
    expect(writersVoice(b, new Set([id]))).toBe('')
    expect(lastWords('a b c d', 2)).toBe('c d')
  })
})

describe("the scene's plan as drafting reads it", () => {
  it('carries its label, plotlines, properties and the tips of its plan', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'Empty')
    await b.vault.saveProject({ fields: [{ key: 'tension', name: 'Tension', type: 'rating' }] })
    await b.vault.updateMeta(id, {
      synopsis: 'Mara finds the radio dead.',
      label: 'Turning point',
      plotlines: ['The ferry'],
      tension: 8,
      tips: [{ text: 'What does she lose here?', answer: 'Her way home.' }],
    })
    const plan = planOf(b, id)
    expect(plan).toContain('What happens: Mara finds the radio dead.')
    expect(plan).toContain('Label: Turning point')
    expect(plan).toContain('Plotlines: The ferry')
    expect(plan).toContain('Tension: 8/10')
    expect(plan).toContain('What does she lose here?')
    expect(plan).toContain('Her way home.')
  })

  it('briefs a section of a book outside fiction as an editor, not a novelist', async () => {
    const b = await makeBook()
    await b.vault.saveProject({ fiction: false, genre: null })
    expect(isFiction(b)).toBe(false)
    const ad = new ScriptedAdapter([
      {
        text: JSON.stringify({
          going_in: 'They know the myth.',
          goal: 'Start with ten minutes.',
          turn: 'Short sits build the habit.',
          last_image: 'A timer set to ten.',
          threads: [],
          avoid: '',
        }),
      },
    ])
    const r = await briefScene(handle(ad), b, emptyLedger(), sceneId(b, 'Empty'), {})
    expect(r.brief).toContain('What the reader comes away with: Start with ten minutes.')
    expect(r.brief).not.toContain('point of view character')
    const sent = JSON.stringify(ad.requests[0])
    expect(sent).toContain('drafting this section')
    expect(sent).not.toContain('novelist')
  })
})

describe('a beat as it lands', () => {
  const run = (
    b: Awaited<ReturnType<typeof makeBook>>,
    id: string,
    ad: ScriptedAdapter,
    seen: string[] = [],
  ) =>
    runAction({
      action: builtinAction('continue'),
      model: () => handle(ad),
      book: b,
      place: { scene: id, before: '', after: '' },
      locale: 'en',
      skills: [],
      guards: DEFAULT_GUARDS,
      length: 'scene',
      fromBeat: 0,
      onText: (i, t) => i === 0 && seen.push(t),
    })

  it('cut at its token limit, lands up to its last full sentence', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'Empty')
    b.vault.node(id)!.meta.beats = ['One']
    const ad = new ScriptedAdapter([{ text: `${prose(180)} Then she turned and`, stop: 'length' }])
    const seen: string[] = []
    const r = await run(b, id, ad, seen)
    if (r.kind !== 'write') throw new Error('write')
    expect(r.variants[0]!.endsWith('waves.')).toBe(true)
    expect(seen.at(-1)).toBe(r.variants[0])
    // Only its broken end goes: it lands as it was shown.
    expect(seen.at(-2)!.startsWith(r.variants[0]!)).toBe(true)
    expect(ad.requests).toHaveLength(1)
  })

  it('far past its length, lands cut after a sentence within it', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'Empty')
    b.vault.node(id)!.meta.beats = ['One']
    const ad = new ScriptedAdapter([{ text: prose(1000) }])
    const seen: string[] = []
    const r = await run(b, id, ad, seen)
    if (r.kind !== 'write') throw new Error('write')
    const n = r.variants[0]!.split(/\s+/).length
    expect(n).toBeLessThanOrEqual(650)
    expect(n).toBeGreaterThan(600)
    expect(seen.at(-2)!.startsWith(r.variants[0]!)).toBe(true)
    expect(r.findings[0]!.some((f) => f.guard === 'length')).toBe(false)
  })

  it('short, is asked once to go on after what was shown, never again from its start', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'Empty')
    b.vault.node(id)!.meta.beats = ['One', 'Two']
    const ad = new ScriptedAdapter([
      { text: '"You\'re late," Joss said.' },
      { text: prose(150) },
      { text: prose(200) },
    ])
    const seen: string[] = []
    const r = await run(b, id, ad, seen)
    if (r.kind !== 'write') throw new Error('write')
    expect(ad.requests).toHaveLength(3)
    const again = JSON.stringify(ad.requests[1]!.messages)
    expect(again).toContain('Go on with this beat only, from where the text stops: One.')
    expect(again).toContain('about')
    // Once the short beat was shown, everything after it starts with it.
    const start = '“You’re late,” Joss said.'
    const from = seen.findIndex((t) => t === start)
    expect(from).toBeGreaterThanOrEqual(0)
    expect(seen.slice(from).every((t) => t.startsWith(start))).toBe(true)
    expect(r.variants[0]!.startsWith(`${start}\n\n`)).toBe(true)
    // The second beat starts after the whole first one.
    expect(r.beats!.breaks[0]![1]).toBeGreaterThan(start.length + 100)
    expect(r.findings[0]!.some((f) => f.guard === 'length')).toBe(false)
  })

  it('keeps a lead-in only when it is prose, and the quotes of one line of dialogue', () => {
    expect(cleanProse('Here is the beat:\n\nShe ran.')).toBe('She ran.')
    expect(cleanProse('Voici le temps fort :\n\nElle courut.')).toBe('Elle courut.')
    expect(cleanProse('Voici le moment : il pleuvait.')).toBe('Voici le moment : il pleuvait.')
    expect(cleanProse('Here is what she saw: the sea.')).toBe('Here is what she saw: the sea.')
    expect(cleanProse('"Come here."')).toBe('"Come here."')
    expect(cleanProse('"She ran.\n\nThe sea was grey."')).toBe('She ran.\n\nThe sea was grey.')
  })
})

describe('a draft by the kind of book', () => {
  it('asks a beat of a book outside fiction for its idea, and to end the section', async () => {
    const b = await makeBook()
    await b.vault.saveProject({ fiction: false, genre: null })
    const id = sceneId(b, 'Empty')
    b.vault.node(id)!.meta.beats = ['One']
    const ad = new ScriptedAdapter([{ text: prose(1000) }])
    await runAction({
      action: builtinAction('continue'),
      model: () => handle(ad),
      book: b,
      place: { scene: id, before: '', after: '' },
      locale: 'en',
      skills: [],
      guards: DEFAULT_GUARDS,
      length: 'scene',
      words: 1000,
      fromBeat: 0,
    })
    const sent = JSON.stringify(ad.requests[0]!.messages)
    expect(sent).toContain('the idea, the example or story that carries it')
    expect(sent).not.toContain('point of view character')
    expect(sent).toContain('It is the last one: end the section.')
  })

  it('notes a section for the ledger as an editor would', async () => {
    const b = await makeBook()
    await b.vault.saveProject({ fiction: false, genre: null })
    const ad = new ScriptedAdapter([{ text: JSON.stringify(update) }])
    await noteScene(handle(ad), b, emptyLedger(), sceneId(b, 'Empty'), 'Ten minutes a day.')
    const sent = JSON.stringify(ad.requests[0]!.messages)
    expect(sent).toContain("Update the book's ledger from this section")
    expect(sent).not.toContain('where they are at its end')
  })

  it('keeps a piece of a collection to itself: its neighbours, its ledger, its payoffs', async () => {
    const b = await makeBook()
    await b.vault.saveProject({ shape: 'collection' })
    const v = b.vault
    const two = await v.createFolder(v.manuscript.id, 'Second story')
    const first = await v.createScene(two.id, 'Arrival')
    const second = await v.createScene(two.id, 'Departure')
    // The first scene of a piece: nothing of the piece before.
    const n = neighbours(b, first.id, {})
    expect(n.previous).toBeNull()
    expect(n.next?.title).toBe('Departure')
    expect(n.at).toBe(1)
    expect(n.total).toBe(2)
    const end = neighbours(b, sceneId(b, 'Empty'), {})
    expect(end.next).toBeNull()
    const ctx = draftContext(b, emptyLedger(), first.id, { brief: '', drafts: {} })
    expect(ctx).toContain('one piece of a collection')
    expect(ctx).not.toContain('You’re late')
    expect(draftContext(b, emptyLedger(), second.id, { brief: '', drafts: {} })).toContain(
      'This is the piece’s last scene',
    )
    const harbour = sceneId(b, 'The Harbour')
    const l = {
      ...emptyLedger(),
      scenes: { [harbour]: 'Mara misses the ferry.' },
      people: update.people,
      threads: ['Why did the ferry leave early?'],
      facts: ['It is raining.'],
      used: { openings: ['Mara ran.'], closings: [], phrases: [] },
    }
    const own = inPiece(b, l, first.id)
    expect(own.scenes).toEqual({})
    expect(own.people).toEqual([])
    expect(own.threads).toEqual([])
    expect(own.facts).toEqual([])
    // What the drafts used stays: no piece opens like another.
    expect(own.used.openings).toEqual(['Mara ran.'])
    expect(ledgerBlock(b, own)).not.toContain('ferry')
    expect(JSON.stringify(draftSystem(b, l, { scene: first.id }))).not.toContain(
      'Mara misses the ferry',
    )
    // From the piece's second scene on: only who and what its own scenes brought.
    const both = foldLedger(
      foldLedger(emptyLedger(), harbour, { ...update, opening: '', closing: '' }),
      first.id,
      {
        happened: 'Ines lands at night.',
        people: [{ name: 'Ines', where: 'the airport', state: 'tired', knows: '' }],
        opened: ['Who sent the car?'],
        closed: [],
        facts: ['It is winter.'],
        phrases: [],
        opening: '',
        closing: '',
      },
    )
    const later = inPiece(b, both, second.id)
    expect(later.scenes).toEqual({ [first.id]: 'Ines lands at night.' })
    expect(later.people.map((p) => p.name)).toEqual(['Ines'])
    expect(later.threads).toEqual(['Who sent the car?'])
    expect(later.facts).toEqual(['It is winter.'])
    // A note from before notes kept what they took: the piece reads everyone.
    const old = { ...both, read: undefined }
    expect(inPiece(b, old, second.id).people.map((p) => p.name)).toEqual(['Mara', 'Ines'])
    // A novel reads the whole ledger.
    await b.vault.saveProject({ shape: 'book' })
    expect(inPiece(b, l, first.id)).toBe(l)
    await b.vault.saveProject({ shape: 'collection' })
    // Nothing planted in one piece pays off in another.
    const all = b.vault.scenes().map((s) => s.id)
    const at = (id: string) => all.indexOf(id) + 1
    const plan = readPlan(b, [
      {
        what: 'A key',
        pays: 'It opens',
        setup_scene: at(sceneId(b, 'Empty')),
        payoff_scene: at(second.id),
      },
      {
        what: 'A coat',
        pays: 'It is worn',
        setup_scene: at(first.id),
        payoff_scene: at(second.id),
      },
    ])
    expect(plan.map((p) => p.what)).toEqual(['A coat'])
  })
})
