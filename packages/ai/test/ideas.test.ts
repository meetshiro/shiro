import { describe, expect, it } from 'vitest'
import {
  AiError,
  bookBrief,
  coverIdeas,
  draftSubmission,
  findRelationships,
  HOSTED_MODELS,
  outlineChapters,
  outlineRules,
  outlineSchema,
  outlineText,
  readNames,
  readCategories,
  readOutline,
  readRelations,
  readTitles,
  ScriptedAdapter,
  suggestCategories,
  suggestChapterNames,
  suggestOutline,
  suggestTitles,
  type ChatRequest,
  type ModelHandle,
  type OutlineIdea,
} from '../src'
import { makeBook, sceneId } from './helpers'

const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
const handle = (adapter: ScriptedAdapter): ModelHandle => ({ adapter, id: 'm', name: 'M', profile })
const reply = (o: unknown) => new ScriptedAdapter([{ text: JSON.stringify(o) }])
const sent = (a: ScriptedAdapter) =>
  JSON.stringify(a.requests[0]!.messages[0]!.content[0]).replace(/\\n/g, '\n')

describe('Book brief', () => {
  it('stops at the midpoint for covers and titles, and reads it all for a synopsis', async () => {
    const b = await makeBook()
    await b.vault.updateMeta(sceneId(b, 'The Harbour'), { synopsis: 'Mara misses the ferry.' })
    await b.vault.updateMeta(sceneId(b, 'The Wheelhouse'), { synopsis: 'Rousse betrays her.' })
    expect(bookBrief(b, 'midpoint')).toContain('Mara misses the ferry.')
    expect(bookBrief(b, 'midpoint')).not.toContain('Rousse betrays her.')
    expect(bookBrief(b, 'end')).toContain('Rousse betrays her.')
    expect(bookBrief(b)).toContain('Chapter: Chapter 1')
    expect(bookBrief(b)).toContain('Lead characters:\n- Mara Vey')
  })
})

describe('Titles', () => {
  it('keeps distinct titles, never the current one, and clips what is too long', () => {
    const got = readTitles(
      {
        titles: [
          { title: '“The Last Ferry.”', subtitle: 'A Port Laurent mystery' },
          { title: 'the last ferry', subtitle: '' },
          { title: 'Salt and Silence', subtitle: '' },
          { title: 'x'.repeat(120), subtitle: '' },
          { title: 'Grey Water', subtitle: 'y'.repeat(200) },
        ],
      },
      'Salt and Silence',
    )
    expect(got).toEqual([
      { title: 'The Last Ferry', subtitle: 'A Port Laurent mystery' },
      { title: 'Grey Water', subtitle: '' },
    ])
    expect(readTitles({ titles: [] })).toBeNull()
  })

  it('asks for titles from the book', async () => {
    const b = await makeBook()
    const a = reply({ titles: [{ title: 'Grey Water', subtitle: '' }] })
    expect(await suggestTitles(handle(a), b)).toEqual([{ title: 'Grey Water', subtitle: '' }])
    expect(sent(a)).toContain('Title: Salt and Silence')
  })
})

describe('Chapter names', () => {
  it('reads the chapter’s scenes and gives five names at most', async () => {
    const b = await makeBook()
    const ch = b.vault.chapterOf(sceneId(b, 'The Harbour'))!
    const a = reply({
      names: ['Chapter 1', 'Grey Water', 'Grey Water', 'The Storm', 'A', 'B', 'C'],
    })
    expect(await suggestChapterNames(handle(a), b, ch.id)).toEqual([
      'Grey Water',
      'The Storm',
      'A',
      'B',
      'C',
    ])
    expect(sent(a)).toContain('Mara reached the harbour')
    expect(readNames({ names: ['Chapter 1'] }, 'Chapter 1')).toBeNull()
  })
})

describe('Synopsis and query letter', () => {
  it('needs a synopsis of some length', async () => {
    const b = await makeBook()
    const long = Array.from({ length: 90 }, (_, i) => `word${i}`).join(' ')
    expect(
      await draftSubmission(handle(reply({ synopsis: long, letter: 'Dear [Agent name],' })), b),
    ).toEqual({ synopsis: long, letter: 'Dear [Agent name],' })
    // Too short twice: nothing.
    const short = new ScriptedAdapter([
      { text: JSON.stringify({ synopsis: 'Too short.', letter: '' }) },
      { text: JSON.stringify({ synopsis: 'Still short.', letter: '' }) },
    ])
    expect(await draftSubmission(handle(short), b)).toBeNull()
  })
})

describe('Outline', () => {
  it('keeps chapters that have scenes, and needs two', async () => {
    expect(
      readOutline({
        chapters: [
          { title: 'Arrival', scenes: [{ title: 'The ferry', synopsis: 'Mara lands.' }] },
          { title: 'Empty', scenes: [] },
          { title: 'Storm', scenes: [{ title: 'Night', synopsis: '' }] },
        ],
      }),
    ).toEqual({
      chapters: [
        { title: 'Arrival', scenes: [{ title: 'The ferry', synopsis: 'Mara lands.' }] },
        { title: 'Storm', scenes: [{ title: 'Night', synopsis: '' }] },
      ],
    })
    expect(readOutline({ chapters: [{ title: 'One', scenes: [{ title: 'a' }] }] })).toBeNull()
  })

  it('takes numbers off chapter names only where they count the chapters', () => {
    const s = [{ title: 'a', synopsis: '' }]
    const titles = (t: string[]) =>
      readOutline({ chapters: t.map((title) => ({ title, scenes: s })) }, 1)?.chapters.map(
        (c) => c.title,
      )
    expect(titles(['1. The call', '2. The road', 'Chapter 3: The sea'])).toEqual([
      'The call',
      'The road',
      'The sea',
    ])
    expect(titles(['Spring', '5. Mai', '10. Downing Street'])).toEqual([
      'Spring',
      '5. Mai',
      '10. Downing Street',
    ])
  })

  it('asks nothing without a premise', async () => {
    const b = await makeBook()
    const a = new ScriptedAdapter([])
    expect(await suggestOutline(handle(a), b, '  ')).toBeNull()
    expect(a.requests).toHaveLength(0)
  })

  it('counts chapters from words and the chapter length', () => {
    expect(outlineChapters({ words: 80000, chapterWords: 3000 })).toBe(27)
    expect(outlineChapters({ words: 90000 })).toBe(26)
    expect(outlineChapters({ length: 'short' })).toBe(8)
    expect(outlineChapters({ words: 45000, chapterWords: 3000, length: 'long' })).toBe(15)
    expect(outlineChapters({})).toBeNull()
    expect(outlineRules('English', { words: 80000, chapterWords: 3000 })).toContain(
      'about 27 chapters of about 3,000 words each',
    )
  })

  it('keeps the chapters the writer set, each as long as the words make it', () => {
    expect(outlineChapters({ words: 80000, chapterWords: 4000, chapters: 20 })).toBe(20)
    expect(outlineChapters({ chapters: 90 })).toBe(60)
    const rules = outlineRules('English', { words: 80000, chapterWords: 4000, chapters: 20 })
    expect(rules).toContain('exactly 20 chapters of about 4,000 words each')
    expect(rules).toContain('about 80,000 words in all')
  })

  it('keeps a beat, a card and a template only when the book has them, and a beat once', () => {
    const o = readOutline(
      {
        chapters: [
          {
            title: 'One',
            scenes: [
              { title: 'a', synopsis: '', beat: 'Hook', card: 'ordinary', template: 'nope' },
              { title: 'b', synopsis: '', beat: 'Hook', card: 'elsewhere' },
            ],
          },
          { title: 'Two', scenes: [{ title: 'c', synopsis: '', beat: 'Midpoint' }] },
        ],
      },
      2,
      { beats: ['Hook', 'Midpoint'], cards: ['ordinary'] },
    )
    expect(o?.chapters[0]!.scenes).toEqual([
      { title: 'a', synopsis: '', beat: 'Hook', card: 'ordinary' },
      { title: 'b', synopsis: '' },
    ])
    expect(o?.chapters[1]!.scenes[0]).toEqual({ title: 'c', synopsis: '', beat: 'Midpoint' })
    // Without a list, nothing of the kind is kept.
    expect(
      readOutline(
        { chapters: [{ title: 'x', scenes: [{ title: 'y', synopsis: '', beat: 'Hook' }] }] },
        1,
      )?.chapters[0]!.scenes[0],
    ).toEqual({ title: 'y', synopsis: '' })
  })

  it('asks for a beat only when the book has a structure', () => {
    const plain = JSON.stringify(outlineSchema())
    expect(plain).not.toContain('beat')
    const s = outlineSchema({ beats: ['Hook'] }) as {
      properties: {
        chapters: { items: { properties: { scenes: { items: { required: string[] } } } } }
      }
    }
    expect(s.properties.chapters.items.properties.scenes.items.required).toEqual([
      'title',
      'synopsis',
      'beat',
    ])
    expect(
      outlineText({
        chapters: [{ title: 'One', scenes: [{ title: 'a', synopsis: 'Go.', beat: 'Hook' }] }],
      }),
    ).toContain('- a [beat Hook]: Go.')
  })

  it('builds on a scaffold of cards, with the cards in the prompt', async () => {
    const b = await makeBook()
    const a = reply({
      chapters: [
        {
          title: 'One',
          part: '',
          scenes: [{ title: 'Desk', synopsis: 'She finds it.', card: 'ordinary' }],
        },
        {
          title: 'Two',
          part: '',
          scenes: [{ title: 'Fog', synopsis: 'Gwen sees fog.', card: 'it-happens' }],
        },
      ],
    })
    const o = await suggestOutline(handle(a), b, 'A mapmaker and an island.', undefined, {
      words: 80000,
      chapterWords: 3000,
      scaffold: {
        kind: 'cards',
        cards: [
          { id: 'ordinary', name: 'The ordinary, cracked', at: 1, beat: 'Hook' },
          { id: 'it-happens', name: 'It happens to them', at: 12 },
        ],
      },
    })
    expect(sent(a)).toContain('- ordinary (1%, beat Hook): The ordinary, cracked')
    expect(sent(a)).toContain('about 27 chapters')
    expect(o?.chapters.map((c) => c.scenes[0]!.card)).toEqual(['ordinary', 'it-happens'])
  })

  it('gives each scene its point of view when the leads take turns', async () => {
    const b = await makeBook()
    const a = reply({
      chapters: [
        { title: 'One', part: '', scenes: [{ title: 'Quay', synopsis: 'Mara.', pov: 'Mara' }] },
        { title: 'Two', part: '', scenes: [{ title: 'Deck', synopsis: 'Joss.', pov: 'Someone' }] },
      ],
    })
    const o = await suggestOutline(handle(a), b, 'Two leads.', undefined, {
      povs: ['Mara', 'Joss'],
    })
    expect(sent(a)).toContain('takes turns between Mara and Joss')
    const schema = JSON.stringify(a.requests[0])
    expect(schema).toContain('"pov"')
    // A name outside the turns is dropped, not kept.
    expect(o?.chapters.map((c) => c.scenes[0]!.pov)).toEqual(['Mara', undefined])
  })

  it('gives each scene what the book uses: a label, its point of view, cast, place and properties', async () => {
    const b = await makeBook()
    b.cast.push({ entry: 'Joss Tamberlane', role: 'supporting' })
    await b.vault.saveProject({
      labels: [
        { name: 'Storm', color: 'slate' },
        { name: 'Calm', color: 'moss' },
      ],
      plotlines: [
        { name: 'Main plot', color: 'vermilion' },
        { name: 'The light', color: 'indigo' },
      ],
      fields: [
        { key: 'tension', name: 'Tension', type: 'rating', help: 'How tight the scene is.' },
        { key: 'weather', name: 'Weather', type: 'list', options: ['Fair', 'Foul'] },
        { key: 'mood', name: 'Mood', type: 'text' },
      ],
    })
    const s = (o: Record<string, unknown>) => ({
      label: '',
      cast: [],
      place: '',
      plotline: '',
      props: { tension: 0, weather: '' },
      ...o,
    })
    const a = reply({
      chapters: [
        {
          title: 'One',
          part: '',
          scenes: [
            s({
              title: 'Quay',
              synopsis: 'Mara.',
              pov: 'Mara Vey',
              label: 'Storm',
              cast: ['Joss Tamberlane'],
              place: 'Port Laurent',
              plotline: 'The light',
              props: { tension: 8, weather: 'Foul' },
            }),
          ],
        },
        {
          title: 'Two',
          part: '',
          scenes: [
            s({ title: 'Deck', synopsis: 'Joss.', pov: 'Joss', label: 'Gale', plotline: 'Other' }),
          ],
        },
      ],
    })
    const o = await suggestOutline(handle(a), b, 'A keeper.')
    const prompt = sent(a)
    expect(prompt).toContain("from the book's own: Storm, Calm")
    expect(prompt).toContain('from the cast: Mara Vey, Joss Tamberlane')
    expect(prompt).toContain("the book's places first: Port Laurent")
    expect(prompt).toContain('- tension (Tension): 1 to 10, 0 when it does not apply. How tight')
    expect(prompt).toContain('- weather (Weather): one of Fair, Foul, or empty')
    // A text property is the writer's to fill: it is not asked for.
    expect(prompt).not.toContain('mood (Mood)')
    const schema = JSON.stringify(a.requests[0])
    expect(schema).toContain('"props"')
    expect(o?.chapters[0]!.scenes[0]).toMatchObject({
      pov: 'Mara Vey',
      label: 'Storm',
      cast: ['Joss Tamberlane'],
      place: 'Port Laurent',
      plotline: 'The light',
      props: { tension: 8, weather: 'Foul' },
    })
    // What the book has not got is dropped: a label, a plotline, a name outside the cast.
    const deck = o?.chapters[1]!.scenes[0]
    expect(deck?.label).toBeUndefined()
    expect(deck?.plotline).toBeUndefined()
    expect(deck?.pov).toBeUndefined()
    expect(outlineText(o!)).toContain('[pov Mara Vey, label Storm, cast Joss Tamberlane')
  })

  it('proposes up to two properties of its own for a book with none, each scene with its value', async () => {
    const b = await makeBook()
    const a = reply({
      fields: [
        { name: 'Hope', help: 'How much hope Mara has left.' },
        { name: 'Unused', help: 'No scene has it.' },
        { name: 'Third', help: 'One too many.' },
      ],
      chapters: [
        { title: 'One', part: '', scenes: [{ title: 'Quay', synopsis: 'Mara.', own: [7, 0, 4] }] },
        { title: 'Two', part: '', scenes: [{ title: 'Deck', synopsis: 'Joss.', own: [14] }] },
      ],
    })
    const o = await suggestOutline(handle(a), b, 'A keeper.', undefined, { invent: true })
    expect(sent(a)).toContain('The book has no properties of its own yet')
    expect(JSON.stringify(a.requests[0])).toContain('"own"')
    // At most two; one no scene has a value for is not proposed.
    expect(o?.fields).toEqual([
      { key: 'hope', name: 'Hope', type: 'rating', help: 'How much hope Mara has left.' },
    ])
    expect(o?.chapters.map((c) => c.scenes[0]!.props)).toEqual([{ hope: 7 }, { hope: 10 }])
  })

  it('follows the writer’s skills for the book, never a voice', async () => {
    const b = await makeBook()
    const a = reply({
      chapters: [
        { title: 'One', part: '', scenes: [{ title: 'Quay', synopsis: 'Mara.' }] },
        { title: 'Two', part: '', scenes: [{ title: 'Deck', synopsis: 'Joss.' }] },
      ],
    })
    const skill = (name: string, kind: 'craft' | 'voice', body: string) => ({
      name,
      description: `Use for ${name}.`,
      kind,
      languages: ['en' as const],
      short: body,
      body,
      where: 'project' as const,
    })
    await suggestOutline(handle(a), b, 'A keeper.', undefined, {
      skills: [
        skill('my-plotting', 'craft', 'Every chapter ends on a question.'),
        skill('mara-voice', 'voice', 'Short sentences.'),
      ],
    })
    expect(sent(a)).toContain("The writer's skills for this book")
    expect(sent(a)).toContain('Every chapter ends on a question.')
    expect(sent(a)).not.toContain('Short sentences.')
  })

  it('proposes none of its own for a book with properties', async () => {
    const b = await makeBook()
    await b.vault.saveProject({ fields: [{ key: 'tension', name: 'Tension', type: 'rating' }] })
    const a = reply({
      chapters: [
        { title: 'One', part: '', scenes: [{ title: 'Quay', synopsis: 'Mara.' }] },
        { title: 'Two', part: '', scenes: [{ title: 'Deck', synopsis: 'Joss.' }] },
      ],
    })
    await suggestOutline(handle(a), b, 'A keeper.', undefined, { invent: true })
    expect(sent(a)).not.toContain('no properties of its own')
  })

  it("outlines from the writer's own plan with no premise", async () => {
    const b = await makeBook()
    const a = reply({
      chapters: [
        { title: 'Arrival', part: '', scenes: [{ title: 'Ferry', synopsis: 'Mara lands.' }] },
        { title: 'Storm', part: '', scenes: [{ title: 'Night', synopsis: 'The lights go.' }] },
      ],
    })
    const plan = {
      chapters: [
        { title: 'Arrival', scenes: [{ title: 'Ferry', synopsis: '' }] },
        { title: 'Storm', scenes: [{ title: 'Night', synopsis: '' }] },
      ],
    }
    const o = await suggestOutline(handle(a), b, '', undefined, {
      scaffold: { kind: 'writer', outline: plan },
    })
    expect(sent(a)).toContain('The writer already planned these chapters')
    expect(o?.chapters).toHaveLength(2)
  })
})

/**
 * A model that answers the outline asked of it as a model would: every chapter the prompt asks
 * for (all the writer planned, or the part it names), each scene's synopsis a sentence or two,
 * and cut off at the call's token budget (about three characters a token of JSON), as a provider
 * cuts it.
 */
function outlineModel(
  plan: number,
  opts: {
    cutAt?: number
    /** What the answer at this call (from 0) does instead: throws, or gives these chapters. */
    at?: Record<number, Error | ((chapters: unknown[]) => unknown[])>
  } = {},
) {
  const asked: { from: number; to: number; maxTokens: number; cut: boolean }[] = []
  const answer = (req: ChatRequest) => {
    const text = JSON.stringify(req.messages)
    const part = /chapters (\d+) to (\d+) of/.exec(text)
    const opening = /up to chapter (\d+) of/.exec(text)
    const from = part ? Number(part[1]) : 1
    const to = part ? Number(part[2]) : opening ? Number(opening[1]) : plan
    const chapters = Array.from({ length: to - from + 1 }, (_, i) => ({
      title: `Plan ${from + i}`,
      part: '',
      scenes: ['a', 'b'].map((x) => ({
        title: `Scene ${from + i}${x}`,
        synopsis:
          'Mara crosses the causeway at low water to find the keeper, who will not say what the light was for. She leaves with his logbook hidden under her coat, and the tide turns behind her before she reaches the shore.',
        place: 'The causeway',
        pov: 'Mara Vey',
        cast: ['Mara Vey'],
      })),
    }))
    const instead = opts.at?.[asked.length]
    if (instead instanceof Error) {
      asked.push({ from, to, maxTokens: req.maxTokens ?? 0, cut: false })
      throw instead
    }
    const whole = JSON.stringify({ chapters: instead ? instead(chapters) : chapters })
    const budget = (opts.cutAt && !asked.length ? opts.cutAt : (req.maxTokens ?? 0)) * 3
    const cut = whole.length > budget
    asked.push({ from, to, maxTokens: req.maxTokens ?? 0, cut })
    return cut ? { text: whole.slice(0, budget), stop: 'length' as const } : { text: whole }
  }
  const a = new ScriptedAdapter(Array.from({ length: 20 }, () => answer))
  return { a, asked }
}
const writerPlan = (n: number): OutlineIdea => ({
  chapters: Array.from({ length: n }, (_, i) => ({
    title: `Plan ${i + 1}`,
    scenes: [
      { title: `Scene ${i + 1}a`, synopsis: '' },
      { title: `Scene ${i + 1}b`, synopsis: '' },
    ],
  })),
})

describe('A long outline', () => {
  it('asks a writer’s plan of 40 chapters for a 60,000-word book whole, every chapter kept', async () => {
    const b = await makeBook()
    const { a, asked } = outlineModel(40)
    const o = await suggestOutline(handle(a), b, 'A keeper.', undefined, {
      words: 60000,
      scaffold: { kind: 'writer', outline: writerPlan(40) },
    })
    expect(o?.chapters.map((c) => c.title)).toEqual(
      Array.from({ length: 40 }, (_, i) => `Plan ${i + 1}`),
    )
    // Never cut off: each answer had the room its chapters need.
    expect(asked.every((x) => !x.cut)).toBe(true)
    // The prompt counts the plan's chapters, not the length's.
    expect(JSON.stringify(a.requests[0]!.messages)).toContain('exactly 40 chapters')
    expect(JSON.stringify(a.requests[0]!.messages)).not.toContain('about 17 chapters')
  })

  it('asks a plan of 40 chapters in four parts of ten, and one of 60 in five of twelve', async () => {
    const b = await makeBook()
    for (const [n, parts] of [
      [
        40,
        [
          [1, 10],
          [11, 20],
          [21, 30],
          [31, 40],
        ],
      ],
      [
        60,
        [
          [1, 12],
          [13, 24],
          [25, 36],
          [37, 48],
          [49, 60],
        ],
      ],
    ] as const) {
      const { a, asked } = outlineModel(n)
      const seen: string[] = []
      const o = await suggestOutline(
        handle(a),
        b,
        'A keeper.',
        undefined,
        { words: 60000, scaffold: { kind: 'writer', outline: writerPlan(n) } },
        (done, total) => seen.push(`${done}/${total}`),
      )
      expect(o?.chapters).toHaveLength(n)
      expect(asked.map((x) => [x.from, x.to])).toEqual(parts)
      expect(seen).toEqual(parts.map(([, to]) => `${to}/${n}`))
      // Each part has the plan, and the chapters so far by their titles, never their synopses.
      const second = JSON.stringify(a.requests[1]!.messages)
      expect(second).toContain('The writer already planned these chapters')
      expect(second).toContain(`Give only chapters ${parts[1]![0]} to ${parts[1]![1]} of the ${n}`)
      expect(second).toContain('The chapters so far, already written, by their titles')
      expect(second).toContain('   - Scene 1a [pov Mara Vey]')
      expect(second).not.toContain('the tide turns behind her')
      expect(JSON.stringify(a.requests[0]!.messages)).toContain(
        `Give only the opening of the outline, up to chapter ${parts[0]![1]} of the ${n}`,
      )
    }
  })

  it('keeps the whole chapters of an answer cut off, and asks the rest after them', async () => {
    const b = await makeBook()
    // Twenty chapters fit one call; this answer is cut off in its thirteenth.
    const { a, asked } = outlineModel(20, { cutAt: 2800 })
    const seen: string[] = []
    const o = await suggestOutline(
      handle(a),
      b,
      'A keeper.',
      undefined,
      { chapters: 20 },
      (done, total) => seen.push(`${done}/${total}`),
    )
    expect(asked[0]).toMatchObject({ from: 1, to: 20, cut: true })
    const kept = Number(seen[0]!.split('/')[0])
    expect(kept).toBeGreaterThan(5)
    expect(asked[1]).toMatchObject({ from: kept + 1, to: 20, cut: false })
    expect(asked).toHaveLength(2)
    expect(o?.chapters.map((c) => c.title)).toEqual(
      Array.from({ length: 20 }, (_, i) => `Plan ${i + 1}`),
    )
  })

  it('stops between parts when it is stopped, and keeps the chapters already written', async () => {
    const b = await makeBook()
    const { a, asked } = outlineModel(40)
    const stop = new AbortController()
    const o = await suggestOutline(
      handle(a),
      b,
      'A keeper.',
      stop.signal,
      { scaffold: { kind: 'writer', outline: writerPlan(40) } },
      () => stop.abort(),
    )
    expect(asked).toHaveLength(1)
    expect(o?.chapters).toHaveLength(10)
    expect(o).toMatchObject({ asked: 40, stopped: true })
  })

  it('keeps the 36 chapters of a 60-chapter outline whose fourth part runs out of credits, and writes the rest from chapter 37', async () => {
    const b = await makeBook()
    const credits = new AiError('402 out of credits', 'credits')
    const { a, asked } = outlineModel(60, { at: { 3: credits } })
    const o = await suggestOutline(handle(a), b, 'A keeper.', undefined, { chapters: 60 })
    expect(asked).toHaveLength(4)
    expect(o?.chapters.map((c) => c.title)).toEqual(
      Array.from({ length: 36 }, (_, i) => `Plan ${i + 1}`),
    )
    expect(o?.asked).toBe(60)
    expect(o?.error).toBe(credits)
    // Write the rest: from the next chapter, never the 36 paid for again.
    const more = outlineModel(60)
    const all = await suggestOutline(
      handle(more.a),
      b,
      'A keeper.',
      undefined,
      { chapters: 60 },
      undefined,
      o!,
    )
    expect(more.asked.map((x) => [x.from, x.to])).toEqual([
      [37, 48],
      [49, 60],
    ])
    expect(JSON.stringify(more.a.requests[0]!.messages)).toContain('   - Scene 36b')
    expect(all?.chapters.map((c) => c.title)).toEqual(
      Array.from({ length: 60 }, (_, i) => `Plan ${i + 1}`),
    )
    expect(all?.asked).toBeUndefined()
  })

  it('fails as before when the first part fails: nothing came', async () => {
    const b = await makeBook()
    const { a } = outlineModel(60, { at: { 0: new AiError('network down', 'network') } })
    await expect(
      suggestOutline(handle(a), b, 'A keeper.', undefined, { chapters: 60 }),
    ).rejects.toThrow('network down')
  })

  it('drops a chapter given again by its title, and says when fewer came than asked', async () => {
    const b = await makeBook()
    // The second part gives the last two chapters of the first again; the third nothing readable.
    const { a } = outlineModel(60, {
      at: {
        1: (chapters) => [
          { title: 'Plan 11', part: '', scenes: [{ title: 'Again', synopsis: 'Again.' }] },
          { title: 'plan 12', part: '', scenes: [{ title: 'Again', synopsis: 'Again.' }] },
          ...chapters.slice(0, 10),
        ],
        2: () => [],
        3: () => [],
        4: () => [],
      },
    })
    const o = await suggestOutline(handle(a), b, 'A keeper.', undefined, { chapters: 60 })
    const titles = o!.chapters.map((c) => c.title.toLowerCase())
    expect(new Set(titles).size).toBe(titles.length)
    expect(o!.chapters).toHaveLength(22)
    expect(o!.asked).toBe(60)
    expect(o!.stopped).toBeUndefined()
  })

  it('with the writer’s plan, a chapter dropped for having no scene does not shift the next part', async () => {
    const b = await makeBook()
    const { a, asked } = outlineModel(40, {
      at: {
        0: (chapters) => chapters.map((c, i) => (i === 4 ? { ...(c as object), scenes: [] } : c)),
      },
    })
    const o = await suggestOutline(handle(a), b, 'A keeper.', undefined, {
      scaffold: { kind: 'writer', outline: writerPlan(40) },
    })
    expect(asked.map((x) => [x.from, x.to])).toEqual([
      [1, 10],
      [11, 20],
      [21, 30],
      [31, 40],
    ])
    expect(o!.chapters).toHaveLength(39)
    expect(o!.asked).toBe(40)
  })

  it('rises to the structure’s chapters when it has more beats than the length makes chapters', async () => {
    const b = await makeBook()
    const { a } = outlineModel(15)
    const laid = Array.from({ length: 15 }, (_, i) => ({ beats: [`Beat ${i + 1}`] }))
    await suggestOutline(handle(a), b, 'A keeper.', undefined, {
      words: 20000,
      chapterWords: 2500,
      scaffold: { kind: 'structure', chapters: laid },
    })
    const prompt = JSON.stringify(a.requests[0]!.messages)
    expect(prompt).toContain('Lay the outline on these 15 chapters')
    expect(prompt).toContain('exactly 15 chapters')
    expect(prompt).not.toContain('about 8 chapters')
  })

  it('marks what every part sends the same for the cache, the part’s own ask after it', async () => {
    const b = await makeBook()
    const { a } = outlineModel(60)
    await suggestOutline(handle(a), b, 'A keeper.', undefined, { chapters: 60 })
    const [first, second] = a.requests.map((r) => r.messages[0]!.content)
    expect(first![0]).toMatchObject({ type: 'text', breakpoint: true })
    expect(second![0]).toEqual(first![0])
    expect(JSON.stringify(second![1])).toContain('Give only chapters 13 to 24')
  })
})

describe('Relationships', () => {
  it('keeps pairs of known entries, once, by name or alias', async () => {
    const b = await makeBook()
    const people = b.world!.list('character')
    expect(
      readRelations(
        {
          relationships: [
            {
              from: 'Mara',
              to: 'Joss Tamberlane',
              label: 'Sister Of',
              type: 'sibling',
              quote: 'q',
            },
            { from: 'Joss', to: 'Mara Vey', label: 'brother of', type: 'sibling', quote: '' },
            { from: 'Mara', to: 'Rousse', label: 'enemy of', type: 'enemy', quote: '' },
            { from: 'Mara', to: 'Mara', label: 'self', type: 'other', quote: '' },
            { from: 'Joss', to: 'Mara', label: 'owes', type: 'weird', quote: '' },
          ],
        },
        people,
      ),
    ).toEqual([
      { from: 'Mara Vey', to: 'Joss Tamberlane', label: 'sister of', type: 'sibling', quote: 'q' },
    ])
  })

  it('needs two characters to ask', async () => {
    const b = await makeBook()
    await b.world!.trash(b.world!.find('Joss Tamberlane')!.id)
    const a = new ScriptedAdapter([])
    expect(await findRelationships(handle(a), b)).toBeNull()
    expect(a.requests).toHaveLength(0)
  })
})

describe('Cover ideas', () => {
  it('asks for art without lettering', async () => {
    const b = await makeBook()
    const prompt = 'A lighthouse in a grey storm, a small boat below, cold teal light, wide sky.'
    const a = reply({ covers: [prompt, 'short'] })
    expect(await coverIdeas(handle(a), b)).toEqual([prompt])
    expect(sent(a)).toContain('No letters')
    // Room for a model that thinks before it writes (Haiku 5.5 spent 2400 tokens on it).
    expect(a.requests[0]!.maxTokens).toBeGreaterThanOrEqual(8000)
  })
})

describe('Categories', () => {
  it('keeps real paths once, without the store’s own top shelves', () => {
    expect(
      readCategories({
        categories: [
          {
            path: 'Kindle Store > Kindle eBooks > Literature & Fiction > Literary Fiction',
            why: 'a',
          },
          { path: 'Literature & Fiction › Literary Fiction', why: 'dup' },
          { path: 'Mystery', why: 'too broad' },
          { path: 'Mystery, Thriller & Suspense / Mystery / Women Sleuths', why: 'b' },
        ],
      }),
    ).toEqual([
      { path: 'Literature & Fiction › Literary Fiction', why: 'a' },
      { path: 'Mystery, Thriller & Suspense › Mystery › Women Sleuths', why: 'b' },
    ])
  })

  it('asks for the store of the book’s language', async () => {
    const b = await makeBook('fr')
    const a = reply({ categories: [{ path: 'Littérature › Romans', why: 'x' }] })
    expect(await suggestCategories(handle(a), b)).toEqual([
      { path: 'Littérature › Romans', why: 'x' },
    ])
    expect(sent(a)).toContain('amazon.fr')
  })
})
