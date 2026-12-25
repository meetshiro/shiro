import { builtinTemplates, isBookTemplate, type BookTemplate } from '@shiro/core'
import { describe, expect, it } from 'vitest'
import {
  checklistOf,
  HOSTED_MODELS,
  readMaterial,
  readReading,
  ScriptedAdapter,
  startCatalogue,
  templateAnswers,
  type ModelHandle,
} from '../src'

// Start with AI's calls (docs/start-with-ai): Reading, and the template's answers worked out from
// what the writer kept. The steps Shiro writes are in start-steps.test.ts.

const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
const handle = (adapter: ScriptedAdapter): ModelHandle => ({ adapter, id: 'm', name: 'M', profile })
const reply = (o: unknown) => new ScriptedAdapter([{ text: JSON.stringify(o) }])
const sent = (a: ScriptedAdapter) => JSON.stringify(a.requests[0]!.messages[0]!.content)
const template = (id: string) =>
  (builtinTemplates('en').filter(isBookTemplate) as BookTemplate[]).find((t) => t.id === id)!

const catalogue = startCatalogue('en')
const braindump =
  'Maëlle, a retired mapmaker in Brittany, finds her late husband Yann’s maps of an island that doesn’t exist. Quiet, a bit eerie.'

describe('reading', () => {
  it('lists Shiro’s book templates of a whole book, with their choice questions', () => {
    const horror = catalogue.templates.find((t) => t.id === 'horror')!
    expect(horror.genre).toBe('horror')
    expect(horror.choices.some((q) => q.choices.length > 1)).toBe(true)
    expect(catalogue.structures.some((s) => s.id === 'three-act')).toBe(true)
  })

  it('keeps known ids, real choices and the writer’s plan; nothing found is nothing read', () => {
    const horror = catalogue.templates.find((t) => t.id === 'horror')!
    const q = horror.choices[0]!
    const r = readReading(
      {
        fiction: true,
        genre: 'horror',
        template: 'horror',
        structure: 'nope',
        words: 80000,
        found: ['Maëlle', ''],
        missing: ['The middle'],
        answers: [
          { question: q.id, choice: q.choices[1]!.id },
          { question: q.id, choice: 'invented' },
          { question: 'other', choice: 'x' },
        ],
        plan: [],
      },
      catalogue,
    )
    expect(r).toMatchObject({
      genre: 'horror',
      template: 'horror',
      structure: null,
      words: 80000,
      found: ['Maëlle'],
      answers: { [q.id]: q.choices[1]!.id },
      plan: null,
    })
    expect(readReading({ found: [] }, catalogue)).toBeNull()
    // A length within the first step's: 1,000 to 400,000 words, none when it gives none.
    const words = (w: unknown) => readReading({ found: ['Bees'], words: w }, catalogue)!.words
    expect(words(5_000_000_000)).toBe(400_000)
    expect(words(600)).toBe(1_000)
    expect(words(0)).toBeNull()
    expect(words(72_500)).toBe(72_500)
  })

  it('drops a genre or a template of the other kind than the one read', () => {
    const r = readReading(
      { fiction: false, genre: 'horror', template: 'horror', found: ['Bees on a roof'] },
      catalogue,
    )
    expect(r).toMatchObject({ fiction: false, genre: null, template: null })
    const nf = catalogue.templates.find((t) => !t.fiction)!
    const g = catalogue.genres.find((x) => !x.fiction)!
    expect(
      readReading(
        { fiction: true, genre: g.id, template: nf.id, found: ['A mapmaker'] },
        catalogue,
      ),
    ).toMatchObject({ fiction: true, genre: null, template: null })
    expect(
      readReading({ fiction: false, genre: g.id, template: nf.id, found: ['Bees'] }, catalogue),
    ).toMatchObject({ genre: g.id, template: nf.id })
  })

  it('sends the notes and the files before the task, and asks nothing of nothing', async () => {
    const a = reply({
      fiction: true,
      genre: 'horror',
      template: 'horror',
      structure: '',
      words: 0,
      found: ['Maëlle and Yann'],
      missing: ['What the island does'],
      answers: [],
      plan: [],
    })
    const r = await readMaterial(
      handle(a),
      { text: braindump, parts: [{ type: 'text', text: '<file name="notes.docx">Gwen</file>' }] },
      catalogue,
      'British English',
    )
    expect(r?.template).toBe('horror')
    const content = a.requests[0]!.messages[0]!.content
    expect(content[0]).toMatchObject({ type: 'text', text: expect.stringContaining('mapmaker') })
    expect(content[1]).toMatchObject({
      text: expect.stringContaining('notes.docx'),
      breakpoint: true,
    })
    expect(content[2]).toMatchObject({ type: 'text', text: expect.stringContaining('Genres:') })
    expect(sent(a)).toContain('retired mapmaker')
    const none = new ScriptedAdapter([])
    expect(
      await readMaterial(handle(none), { text: ' ', parts: [] }, catalogue, 'English'),
    ).toBeNull()
    expect(
      await readMaterial(
        handle(none),
        { text: ' ', parts: [], title: 'Untitled' },
        catalogue,
        'English',
      ),
    ).toBeNull()
  })
})

describe('the template’s checklist', () => {
  const list = checklistOf(template('horror'))

  it('reads the template’s roles and what it asks of them', () => {
    expect(list.roles.map((r) => r.slot)).toEqual(expect.arrayContaining(['lead', 'threat']))
    expect(list.story.some((s) => s.into === 'note.premise')).toBe(true)
  })
})

describe('the template’s answers', () => {
  it('names the roles, answers the facts and the premise, and takes only real choices', () => {
    const t = template('horror')
    const list = checklistOf(t)
    const lead = list.roles.find((r) => r.slot === 'lead')!
    const fact = list.facts[0]
    const premise = list.story.find((s) => s.into === 'note.premise')!
    const choice = t.ask.find((q) => q.type === 'choice' && q.choices.length > 1)!
    const a = templateAnswers(t, {
      characters: [
        {
          name: 'Maëlle',
          slot: 'lead',
          facts: fact ? [{ question: fact.question, value: 'Low tide only' }] : [],
        },
      ],
      premise: 'A mapmaker and an island.',
      choices: { [choice.id]: choice.choices[1]!.id, nope: 'x' },
    })
    expect(a[lead.question]).toBe('Maëlle')
    expect(a[premise.question]).toBe('A mapmaker and an island.')
    expect(a[choice.id]).toBe(choice.choices[1]!.id)
    if (fact) expect(a[fact.question]).toBe('Low tide only')
    expect(a.nope).toBeUndefined()
  })
})

describe('the start evals', () => {
  it('check what Reading found, and fail what it got wrong', async () => {
    const { runEval, START_EVALS } = await import('../src')
    const c = START_EVALS.find((x) => x.id === 'start-sentence')!
    const good = await runEval(
      handle(
        reply({
          fiction: true,
          genre: 'romance',
          template: 'romance',
          structure: '',
          words: 0,
          found: ['A wedding baker and her rival'],
          missing: [],
          answers: [],
          plan: [],
        }),
      ),
      c,
    )
    expect(good).toMatchObject({ pass: true })
    const bad = await runEval(
      handle(
        reply({
          fiction: true,
          genre: 'horror',
          template: 'horror',
          structure: '',
          words: 0,
          found: ['A baker'],
          missing: [],
          answers: [],
          plan: [],
        }),
      ),
      c,
    )
    expect(bad.pass).toBe(false)
    expect(bad.failures).toEqual(['genre horror', 'template horror'])
  })
})
