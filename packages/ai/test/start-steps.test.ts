import { keptPeople, manyList, listRows } from '@shiro/core'
import { describe, expect, it } from 'vitest'
import {
  bookStep,
  HOSTED_MODELS,
  proposeAnswer,
  proposeEntries,
  proposeRows,
  proposeSteps,
  proposeStyles,
  questionId,
  readMaterial,
  readSteps,
  ScriptedAdapter,
  startCatalogue,
  type ChatRequest,
  type Material,
  type ModelHandle,
  type Reading,
} from '../src'

// The steps Shiro writes for a book (docs/start-with-ai, "The steps Shiro writes"): read into the
// shape of a template's setup, answered in place.

const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
const handle = (adapter: ScriptedAdapter): ModelHandle => ({ adapter, id: 'm', name: 'M', profile })
const reply = (o: unknown) => new ScriptedAdapter([{ text: JSON.stringify(o) }])
const sent = (a: ScriptedAdapter) => JSON.stringify(a.requests[0]!.messages[0]!.content)

const blank = {
  why: '',
  into: 'note',
  answer: '',
  suggestion: '',
  choices: [],
  picked: [],
  rows: [],
  unit: '',
  people: [],
}
const reading: Reading = {
  fiction: false,
  genre: 'self-help',
  template: null,
  structure: null,
  words: null,
  found: ['Beginners', 'The fear of losing control'],
  missing: ['Who it is not for'],
  answers: {},
  plan: null,
}

describe('the steps Shiro writes', () => {
  it('keeps an id for the same words, and never two the same', () => {
    const taken = new Set<string>()
    expect(questionId('What do they fear?', taken)).toBe('what-do-they-fear')
    expect(questionId('What do they fear?', taken)).toBe('what-do-they-fear-2')
    expect(questionId('Où vit Maëlle ?', new Set())).toBe('ou-vit-maelle')
  })

  it('never gives a step or a question an id the app’s own steps use', () => {
    const q = (question: string) => ({ type: 'line', question, answer: 'x' })
    const r = readSteps({
      steps: [
        { title: 'Style', questions: [q('Template'), q('Chapters'), q('Style'), q('Style own')] },
        { title: 'Book', questions: [q('Kind')] },
      ],
    })!
    expect(r.steps.map((s) => s.id)).toEqual(['style-2', 'book-2'])
    expect(r.ask.map((x) => x.id)).toEqual([
      'template-2',
      'chapters-2',
      'style-2',
      'style-own-2',
      'kind-2',
    ])
  })

  it('reads each kind into its answer, and drops what it cannot use', () => {
    const r = readSteps({
      steps: [
        {
          title: 'The reader',
          description: 'Who picks this book up.',
          tip: '',
          questions: [
            { ...blank, type: 'text', question: 'Who are they?', answer: 'A curious beginner' },
            {
              ...blank,
              type: 'choice',
              question: 'What do they know already?',
              choices: ['Nothing', 'Stage hypnosis', 'Meditation'],
              picked: ['Stage hypnosis'],
            },
            {
              ...blank,
              type: 'many',
              question: 'What do they fear?',
              choices: ['It won’t work', 'Losing control', 'Getting stuck'],
              picked: ['Losing control', 'Getting stuck', 'Invented'],
            },
            { ...blank, type: 'choice', question: 'One choice only?', choices: ['Only'] },
            { ...blank, type: 'line', question: 'Who is it not for?', suggestion: 'Stage acts' },
          ],
        },
        { title: 'Empty', description: '', tip: '', questions: [{ ...blank, type: 'nope' }] },
        {
          title: 'What the book argues',
          description: '',
          tip: 'One sentence first.',
          questions: [
            { ...blank, type: 'text', question: 'The book in one sentence', into: 'logline' },
            {
              ...blank,
              type: 'list',
              question: 'Its parts',
              into: 'synopsis',
              rows: ['What it is', '', 'Your first session'],
            },
            { ...blank, type: 'number', question: 'Sessions a week', answer: 'about 3', unit: 'x' },
            { ...blank, type: 'line', question: 'Where?', into: 'elsewhere' },
          ],
        },
      ],
    })!
    expect(r.steps.map((s) => s.id)).toEqual(['the-reader', 'what-the-book-argues'])
    expect(r.ask.filter((q) => q.step === 'the-reader').map((q) => q.type)).toEqual([
      'text',
      'choice',
      'many',
      'line',
    ])
    const by = (id: string) => r.ask.find((q) => q.id === id)!
    expect(by('what-do-they-know-already').default).toBe('c2')
    expect(manyList(by('what-do-they-fear').default)).toEqual(['c2', 'c3'])
    expect(by('who-is-it-not-for')).toMatchObject({ default: '', placeholder: 'Stage acts' })
    expect(listRows(by('its-parts').default)).toEqual(['What it is', 'Your first session'])
    expect(by('sessions-a-week')).toMatchObject({ default: '3', unit: 'x' })
    // A place no answer goes is a note.
    expect(by('where').into).toBe('note')
    // The last step holds four at most.
    expect(r.ask.filter((q) => q.step === 'what-the-book-argues')).toHaveLength(4)
    expect(readSteps({ steps: [] })).toBeNull()
  })

  it('gives the writer’s answered questions back their own ids: by the key Shiro sends, else the same words', async () => {
    const q = (question: string, keep?: string) => ({
      ...blank,
      type: 'line',
      question,
      answer: 'x',
      ...(keep !== undefined ? { keep } : {}),
    })
    const meditation = 'What does the reader already know about meditation?'
    const breathing = 'What does the reader already know about breathing?'
    const taken = new Set<string>()
    const first = questionId(meditation, taken)
    expect(questionId(breathing, taken)).toBe(`${first}-2`)
    const kept = [
      { key: first, question: meditation },
      { key: 'what-do-they-fear', question: 'What do they fear?' },
    ]
    // Asked again in the other order, one reworded: each finds its own by its key.
    const keyed = readSteps(
      {
        steps: [
          {
            title: 'The reader',
            questions: [
              q(breathing, ''),
              q(meditation, first),
              q('What do they fear most?', 'what-do-they-fear'),
            ],
          },
        ],
      },
      undefined,
      undefined,
      kept,
    )!
    const id = (words: string) => keyed.ask.find((x) => x.question === words)!.id
    expect(id(meditation)).toBe(first)
    expect(id('What do they fear most?')).toBe('what-do-they-fear')
    // No other question takes a kept id, whatever its first words.
    expect(id(breathing)).not.toBe(first)
    // No key sent back (a smaller model): the same words find it, and nothing else does.
    const plain = readSteps(
      { steps: [{ title: 'The reader', questions: [q(breathing), q(meditation)] }] },
      undefined,
      undefined,
      kept,
    )!
    expect(plain.ask.map((x) => x.id)).toEqual([`${first}-2`, first])
    // The key is asked for, and each answered question is given with it.
    const a = new ScriptedAdapter([{ text: '{"steps":[]}' }, { text: '{"steps":[]}' }])
    await proposeSteps(handle(a), {
      material: { text: 'Notes', parts: [] },
      reading,
      checklist: { roles: [], facts: [], story: [] },
      language: 'English',
      words: 40000,
      keep: [{ key: first, question: meditation, type: 'line', answer: 'Nothing' }],
    })
    expect(sent(a)).toContain(`[${first}] ${meditation}`)
    expect(JSON.stringify(a.requests[0]!.schema)).toContain('"keep"')
  })

  it('never gives a step or a question the cover’s id', () => {
    const r = readSteps({
      steps: [{ title: 'Cover', questions: [{ ...blank, type: 'line', question: 'Cover' }] }],
    })!
    expect(r.steps[0]!.id).toBe('cover-2')
    expect(r.ask[0]!.id).toBe('cover-2')
  })

  it('files an answer only where its kind is read: the cast card, a logline line, a synopsis list', () => {
    const q = (type: string, into: string, o: Record<string, unknown> = {}) => ({
      ...blank,
      type,
      into,
      question: `${type} into ${into}`,
      answer: 'An answer',
      ...o,
    })
    const choice = { choices: ['A', 'B'], picked: ['B'] }
    const r = readSteps({
      steps: [
        {
          title: 'One',
          questions: [
            q('text', 'cast'),
            q('line', 'logline'),
            q('choice', 'logline', choice),
            q('text', 'synopsis'),
          ],
        },
        {
          title: 'Two',
          questions: [q('many', 'synopsis', choice), q('list', 'synopsis', { rows: ['A: b'] })],
        },
      ],
    })!
    expect(r.ask.map((x) => x.into)).toEqual([
      'note',
      'logline',
      'note',
      'synopsis',
      'note',
      'synopsis',
    ])
  })

  it('reads a number with its sign and decimals, within bounds', () => {
    const n = (answer: string) =>
      readSteps({
        steps: [
          {
            title: 'S',
            questions: [{ ...blank, type: 'number', question: 'Her age', answer, unit: 'years' }],
          },
        ],
      })!.ask[0]!.default
    expect(n('1.5')).toBe('2')
    expect(n('-3')).toBe('0')
    expect(n('12345678901234567890123')).toBe('1000000')
    expect(n('80,000')).toBe('80000')
    expect(n('about 72')).toBe('72')
    expect(n('none')).toBe('')
  })

  it('keeps the cast of a later step when a step’s fifth question is a cast', () => {
    const cast = (name: string) => ({
      ...blank,
      type: 'people',
      question: 'Who?',
      people: [{ name, role: 'lead', line: '', added: false, why: '', slot: '' }],
    })
    const line = (question: string) => ({ ...blank, type: 'line', question, answer: 'x' })
    const r = readSteps({
      steps: [
        { title: 'One', questions: [line('A'), line('B'), line('C'), line('D'), cast('Per')] },
        { title: 'The cast', questions: [cast('Maëlle')] },
      ],
    })!
    const people = r.ask.filter((x) => x.type === 'people')
    expect(people).toHaveLength(1)
    expect(keptPeople(people[0]!.default).map((p) => p.name)).toEqual(['Maëlle'])
  })

  it('leaves out a count of chapters, words or pages: the length is the word count alone', () => {
    const r = readSteps({
      steps: [
        {
          title: 'What they take away',
          description: '',
          tip: '',
          questions: [
            { ...blank, type: 'line', question: 'What do they keep?', answer: 'A practice' },
            {
              ...blank,
              type: 'number',
              question: 'How many chapters should the book have?',
              answer: '7',
              unit: 'chapters',
            },
            { ...blank, type: 'number', question: 'Combien de chapitres ?', answer: '7', unit: '' },
            { ...blank, type: 'number', question: 'Its length', answer: '200', unit: 'pages' },
            {
              ...blank,
              type: 'number',
              question: 'Sessions a week',
              answer: '3',
              unit: 'sessions',
            },
          ],
        },
      ],
    })!
    expect(r.ask.map((q) => q.id)).toEqual(['what-do-they-keep', 'sessions-a-week'])
  })

  it('keeps one cast, the writer’s people first, and only the added with a reason', () => {
    const person = (name: string, added = false, why = '') => ({
      name,
      role: 'supporting',
      line: '',
      added,
      why,
      slot: '',
    })
    const r = readSteps({
      steps: [
        {
          title: 'The cast',
          description: '',
          tip: '',
          questions: [
            {
              ...blank,
              type: 'people',
              question: 'Who is in it?',
              people: [
                person('Anaïg', true, 'She warns her'),
                person('Maëlle'),
                person('maëlle'),
                person('Per', true),
              ],
            },
            { ...blank, type: 'people', question: 'Who else?', people: [person('Gwen')] },
          ],
        },
      ],
    })!
    expect(r.ask).toHaveLength(1)
    expect(r.ask[0]!.into).toBe('cast')
    expect(keptPeople(r.ask[0]!.default).map((p) => p.name)).toEqual(['Maëlle', 'Anaïg'])
  })

  it('sends the material first, asks the writer’s answers back word for word, and takes a template’s questions', async () => {
    const a = reply({
      steps: [
        {
          title: 'The island',
          description: '',
          tip: '',
          questions: [
            { ...blank, type: 'line', question: 'What does it take?', into: 'ask.threat' },
          ],
        },
      ],
    })
    const r = await proposeSteps(handle(a), {
      material: { text: 'A book on self-hypnosis', parts: [{ type: 'text', text: 'FAQ' }] },
      reading,
      checklist: {
        roles: [],
        facts: [],
        story: [{ question: 'threat', asks: 'The threat', into: 'note.threat' }],
      },
      language: 'English',
      words: 45000,
      keep: [{ question: 'Who are they?', type: 'text', answer: 'Nurses on night shifts' }],
    })
    expect(r!.ask[0]!.into).toBe('ask.threat')
    const content = a.requests[0]!.messages[0]!.content
    expect(content[0]).toMatchObject({ text: expect.stringContaining('self-hypnosis') })
    expect(content[1]).toEqual({ type: 'text', text: 'FAQ', breakpoint: true })
    expect(content[2]).toMatchObject({ text: expect.stringContaining('Nurses on night shifts') })
    expect(sent(a)).toContain('Nurses on night shifts')
    expect(sent(a)).toContain('who the book is for')
  })

  it('sends the book’s title with every call, as settled by the writer, and leaves out an untitled one', async () => {
    const steps = reply({ steps: [] })
    await proposeSteps(handle(steps), {
      material: { text: 'For beginners', parts: [], title: 'The Art Of Meditation' },
      reading,
      checklist: { roles: [], facts: [], story: [] },
      language: 'English',
      words: 5000,
    })
    expect(sent(steps)).toContain('\\"The Art Of Meditation\\"')
    expect(sent(steps)).toContain('never ask what the title already answers')
    const q = readSteps({
      steps: [
        {
          title: 'The subject',
          description: '',
          tip: '',
          questions: [{ ...blank, type: 'line', question: 'What is the subject?' }],
        },
      ],
    })!.ask[0]!
    const one = reply({ answer: 'Meditation', rows: [] })
    await proposeAnswer(handle(one), {
      material: {
        text: '',
        parts: [],
        title: 'The Art Of Meditation',
        subtitle: 'Ten minutes a day',
      },
      question: q,
      current: '',
      context: '',
      language: 'English',
    })
    expect(sent(one)).toContain('subtitle \\"Ten minutes a day\\"')
    const rows = reply({ rows: ['A: b'], more: [] })
    await proposeRows(handle(rows), {
      material: { text: 'notes', parts: [], title: 'Untitled' },
      question: q,
      rows: ['One: two'],
      context: '',
      language: 'English',
      ask: { all: true },
    })
    expect(sent(rows)).not.toContain('title, as the writer named it')
  })

  it('fills both halves of every list row: a name and what it covers', () => {
    const outcomes = (language?: string) =>
      readSteps(
        {
          steps: [
            {
              title: 'What they come away with',
              description: '',
              tip: '',
              questions: [
                {
                  ...blank,
                  type: 'list',
                  question: 'What can a beginner do by the end?',
                  rows: [
                    { name: 'Sit for ten minutes:', line: 'Without guidance, most days.' },
                    { name: '', line: 'Notice when the mind wanders and return to the breath' },
                    { name: 'Keep it going', line: '' },
                    'Old: as a string',
                  ],
                },
              ],
            },
          ],
        },
        undefined,
        language,
      )!.ask[0]!.default
    expect(listRows(outcomes('English'))).toEqual([
      'Sit for ten minutes: Without guidance, most days.',
      'Notice when the mind wanders and return to the breath',
      'Keep it going',
      'Old: as a string',
    ])
    expect(listRows(outcomes('French'))[0]).toBe(
      'Sit for ten minutes\u00a0: Without guidance, most days.',
    )
  })

  it('answers one question again, in its own kind', async () => {
    const q = readSteps({
      steps: [
        {
          title: 'Parts',
          description: '',
          tip: '',
          questions: [{ ...blank, type: 'list', question: 'Its parts', rows: ['One'] }],
        },
      ],
    })!.ask[0]!
    const a = reply({ answer: '', rows: ['First', 'Second'] })
    expect(
      await proposeAnswer(handle(a), {
        material: { text: 'notes', parts: [] },
        question: q,
        current: 'One',
        context: '',
        language: 'English',
      }),
    ).toBe('First\nSecond')
  })

  it('writes a list again, one row of it, or more rows, with what the writer wants changed', async () => {
    const q = readSteps({
      steps: [
        {
          title: 'Parts',
          description: '',
          tip: '',
          questions: [{ ...blank, type: 'list', question: 'Its parts', rows: ['One: a'] }],
        },
      ],
    })!.ask[0]!
    const base = {
      material: { text: 'notes', parts: [] },
      question: q,
      rows: ['One: a', 'Two: b'],
      aside: ['Zero: z'],
      context: '',
      language: 'English',
    }
    const all = reply({
      rows: [
        { name: 'Uno', line: 'a' },
        { name: 'Dos', line: 'b' },
      ],
      more: [{ name: 'Tres', line: 'c' }, 'Uno: a'],
    })
    expect(
      await proposeRows(handle(all), { ...base, note: 'start with a story', ask: { all: true } }),
    ).toEqual({ rows: ['Uno: a', 'Dos: b'], more: ['Tres: c'] })
    expect(sent(all)).toContain('start with a story')
    expect(sent(all)).toContain('Zero: z')
    expect(sent(all)).toContain('fill both, always')
    const one = reply({ rows: ['Deux: b', 'Extra'], more: [] })
    expect(await proposeRows(handle(one), { ...base, ask: { row: 1 } })).toEqual({
      rows: ['Deux: b'],
      more: [],
    })
    expect(sent(one)).toContain('Write row 2 again')
    const more = reply({ rows: [], more: ['Two: b', 'Three: c'] })
    expect(await proposeRows(handle(more), { ...base, ask: { more: true } })).toEqual({
      rows: [],
      more: ['Three: c'],
    })
  })

  it('opens on the book: its kind and length, and what Shiro took', () => {
    const s = bookStep(reading, 45000, {
      title: 'The book',
      description: 'What Shiro read',
      kind: 'What kind of book is it?',
      fiction: 'Fiction',
      nonFiction: 'Non-fiction',
      length: 'How long?',
      unit: 'words',
      found: (x) => `From you: ${x.join('; ')}.`,
    })
    expect(s.ask.map((q) => [q.id, q.default])).toEqual([
      ['kind', 'non-fiction'],
      ['words', '45000'],
    ])
    expect(s.steps[0]!.description).toBe(
      'From you: Beginners; The fear of losing control. What Shiro read',
    )
  })
})

describe('the material every call of the setting up sends', () => {
  it('opens every call with the same system line and the same material, its end marked', async () => {
    const material: Material = {
      text: 'A book on self-hypnosis for nurses.',
      parts: [
        { type: 'text', text: '<file name="faq.md">FAQ</file>' },
        { type: 'text', text: '<file name="plan.md">Plan</file>' },
      ],
      title: 'Calm Shifts',
    }
    const q = readSteps(
      { steps: [{ title: 'S', questions: [{ ...blank, type: 'text', question: 'Who?' }] }] },
      ['note'],
    )!.ask[0]!
    const calls: ((a: ScriptedAdapter) => Promise<unknown>)[] = [
      (a) => readMaterial(handle(a), material, startCatalogue('en'), 'English'),
      (a) =>
        proposeSteps(handle(a), {
          material,
          reading,
          checklist: { roles: [], facts: [], story: [] },
          language: 'English',
          words: 40000,
        }),
      (a) =>
        proposeAnswer(handle(a), {
          material,
          question: q,
          current: '',
          context: '',
          language: 'English',
        }),
      (a) =>
        proposeRows(handle(a), {
          material,
          question: q,
          rows: ['A: b'],
          context: '',
          language: 'English',
          ask: { all: true },
        }),
      (a) => proposeStyles(handle(a), { material, reading, language: 'English', avoid: [] }),
      (a) =>
        proposeEntries(handle(a), {
          material,
          context: '',
          kinds: ['idea'],
          known: [],
          fiction: false,
          language: 'English',
        }),
    ]
    const sentTo: ChatRequest[] = []
    for (const call of calls) {
      const a = new ScriptedAdapter([{ text: '{}' }, { text: '{}' }])
      await call(a)
      sentTo.push(a.requests[0]!)
    }
    const prefix = (r: ChatRequest) => {
      const c = r.messages[0]!.content
      const end = c.findIndex((p) => 'breakpoint' in p && p.breakpoint)
      return JSON.stringify({ system: r.system, material: c.slice(0, end + 1) })
    }
    // The notes and the title first, then the files, the last one marked; the task after it.
    const first = sentTo[0]!.messages[0]!.content
    expect(first[0]).toMatchObject({ text: expect.stringContaining('self-hypnosis') })
    expect(first[2]).toMatchObject({ text: expect.stringContaining('plan.md'), breakpoint: true })
    expect(first).toHaveLength(4)
    for (const r of sentTo) expect(prefix(r)).toBe(prefix(sentTo[0]!))
    // One effort and the hour's cache for all: a change of effort makes the cached prefix unusable.
    for (const r of sentTo) expect(r).toMatchObject({ effort: 'medium', cacheTtl: '1h' })
  })

  it('gives a model without native JSON the shape after the material, so each call reads it from where the last one stopped', async () => {
    const local: ModelHandle = {
      adapter: new ScriptedAdapter([]),
      id: 'm',
      name: 'M',
      profile: { ...profile, structuredOutput: 'prompt' },
    }
    const material: Material = { text: 'A book on self-hypnosis for nurses.', parts: [] }
    const a = new ScriptedAdapter([{ text: '{}' }, { text: '{}' }])
    const b = new ScriptedAdapter([{ text: '{}' }, { text: '{}' }])
    await readMaterial({ ...local, adapter: a }, material, startCatalogue('en'), 'English')
    await proposeStyles(
      { ...local, adapter: b },
      { material, reading, language: 'English', avoid: [] },
    )
    const [ra, rb] = [a.requests[0]!, b.requests[0]!]
    expect(JSON.stringify(ra.system)).not.toContain('JSON Schema')
    const last = (r: ChatRequest) => r.messages[0]!.content.at(-1)
    expect(last(ra)).toMatchObject({ text: expect.stringContaining('JSON Schema it must follow') })
    expect(ra.system).toEqual(rb.system)
    expect(ra.messages[0]!.content[0]).toEqual(rb.messages[0]!.content[0])
  })
})

describe('a reply cut at its limit', () => {
  const local: ModelHandle = {
    adapter: new ScriptedAdapter([]),
    id: 'm',
    name: 'M',
    profile: { ...profile, structuredOutput: 'prompt' },
  }
  const step = (title: string) => ({
    title,
    description: '',
    tip: '',
    questions: [{ ...blank, type: 'line', question: `${title}?`, answer: 'An answer' }],
  })

  it('keeps the whole steps it holds, and does not ask again', async () => {
    const whole = JSON.stringify({ steps: [step('One'), step('Two'), step('Three')] })
    const a = new ScriptedAdapter([
      { text: whole.slice(0, whole.indexOf('Three') + 8), stop: 'length' },
    ])
    const r = await proposeSteps(
      { ...local, adapter: a },
      {
        material: { text: 'Notes', parts: [] },
        reading,
        checklist: { roles: [], facts: [], story: [] },
        language: 'English',
        words: 40000,
      },
    )
    expect(r?.steps.map((x) => x.title)).toEqual(['One', 'Two'])
    expect(a.requests).toHaveLength(1)
  })

  it('keeps all of a Reading but a cut plan', async () => {
    const cut =
      '{"fiction": true, "genre": "", "template": "", "structure": "", "words": 80000, "found": ["Maëlle"], "missing": ["The end"], "answers": [], "plan": [{"title": "One", "scenes": [{"title": "A", "synopsis": "She f'
    const a = new ScriptedAdapter([{ text: cut, stop: 'length' }])
    const r = await readMaterial(
      { ...local, adapter: a },
      { text: 'Maëlle maps an island.', parts: [] },
      startCatalogue('en'),
      'English',
    )
    expect(r).toMatchObject({ fiction: true, words: 80000, found: ['Maëlle'], plan: null })
    expect(a.requests).toHaveLength(1)
  })

  it('asks again without sending the cut reply back, which would not fit a small window', async () => {
    const a = new ScriptedAdapter([
      { text: '{"steps": [{"title": "On', stop: 'length' },
      { text: JSON.stringify({ steps: [step('One')] }) },
    ])
    const r = await proposeSteps(
      { ...local, adapter: a },
      {
        material: { text: 'Notes', parts: [] },
        reading,
        checklist: { roles: [], facts: [], story: [] },
        language: 'English',
        words: 40000,
      },
    )
    expect(r?.steps).toHaveLength(1)
    const retry = a.requests[1]!
    expect(retry.messages).toHaveLength(1)
    expect(JSON.stringify(retry.messages)).not.toContain('"title": "On')
    expect(retry.messages[0]!.content.at(-1)).toMatchObject({
      text: expect.stringContaining('Answer more briefly'),
    })
    // What came before is sent as it was: the material's prefix is still the cached one.
    expect(retry.messages[0]!.content.slice(0, -1)).toEqual(a.requests[0]!.messages[0]!.content)
  })
})
