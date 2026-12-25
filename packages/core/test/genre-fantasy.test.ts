import { describe, expect, it } from 'vitest'
import {
  addFromTemplate,
  applyBookTemplate,
  beatCards,
  builtinTemplates,
  cardOutline,
  cardPartStarts,
  createChapterFromTemplate,
  mergeTemplates,
  MemoryFs,
  outlineSize,
  ownTemplates,
  readerPromises,
  sceneFromTemplate,
  setupOf,
  templateDefaultsOf,
  templateGroups,
  templateStructures,
  Vault,
  World,
  type BookTemplate,
  type ChapterTemplate,
  type ItemTemplate,
  type TextTemplate,
} from '../src'
import { tipText } from './fixtures/save-template'
import { BUILTIN_TEMPLATE_FILES } from '../src/templates/builtin-templates'

// The Fantasy and Science fiction genre templates (docs/templates/README.md, “Genre templates”): a
// part opener and a battle they share, scenes of each one's own, and a setup and beat cards of each
// one's own, the books made in parts as their genres' books are.

const starter = { chapter: 'Chapter 1', scene: 'Scene 1' }
const GENRES = ['fantasy', 'science-fiction'] as const
type Genre = (typeof GENRES)[number]
const template = (id: Genre, lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en') =>
  builtinTemplates(lang).find((t) => t.id === id) as BookTemplate

/** The library's subtemplates, by the genres each is for. */
const LIBRARY: { path: string; for: Genre[] }[] = [
  { path: 'chapters/part-opener', for: ['fantasy', 'science-fiction'] },
  { path: 'scenes/the-call', for: ['fantasy'] },
  { path: 'scenes/the-threshold', for: ['fantasy'] },
  { path: 'scenes/the-price-of-magic', for: ['fantasy'] },
  { path: 'scenes/the-battle', for: ['fantasy', 'science-fiction'] },
  { path: 'scenes/the-return', for: ['fantasy'] },
  { path: 'scenes/the-everyday-future', for: ['science-fiction'] },
  { path: 'scenes/first-contact', for: ['science-fiction'] },
  { path: 'scenes/the-cost-of-technology', for: ['science-fiction'] },
  { path: 'scenes/the-discovery', for: ['science-fiction'] },
]
const SUBTEMPLATES: Record<Genre, Record<'chapters' | 'scenes' | 'entries' | 'notes', string[]>> = {
  fantasy: {
    chapters: ['part-opener'],
    scenes: ['the-call', 'the-threshold', 'the-price-of-magic', 'the-battle', 'the-return'],
    entries: ['magic', 'faction'],
    notes: ['quest'],
  },
  'science-fiction': {
    chapters: ['part-opener'],
    scenes: [
      'the-everyday-future',
      'first-contact',
      'the-cost-of-technology',
      'the-discovery',
      'the-battle',
    ],
    entries: ['technology', 'faction'],
    notes: ['what-if'],
  },
}

/** New entry of each kind the genre brings uses its own template. */
const DEFAULTS: Record<Genre, Record<string, string>> = {
  fantasy: { faction: 'faction', magic: 'magic' },
  'science-fiction': { faction: 'faction', technology: 'technology' },
}

async function make(
  genre: Genre,
  answers: Record<string, string> = {},
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en',
) {
  return Vault.create(new MemoryFs(), {
    title: 'The Last Ember',
    book: { genre, fiction: true, shape: 'book', format: 'prose' },
    language,
    start: true,
    starter,
    setup: { answers },
  })
}

const fantasyAnswers = {
  rule: 'Singers call fire out of anything that has ever burned.',
  price: 'Each song takes a memory.',
  hero: 'Wren',
  goal: 'Carry the last ember to the mountain.',
  enemy: 'The Pale King',
  mentor: 'Maud',
}
const scifiAnswers = {
  'what-if': 'Memories can be copied and sold.',
  technology: 'The tap',
  does: 'A needle copies a memory, and wipes the original.',
  costs: 'The sellers.',
  society: 'The Exchange',
  lead: 'Ines',
  antagonist: 'Osei',
}

/** Every answer of every choice question, one at a time over the defaults. */
function everyAnswer(t: BookTemplate): Record<string, string>[] {
  return [
    {},
    ...t.ask.flatMap((q) => (q.type === 'choice' ? q.choices.map((c) => ({ [q.id]: c.id })) : [])),
  ]
}

describe('the fantasy family’s subtemplates', () => {
  it('each exists in English and French, parses, and is for its genres', () => {
    for (const { path, for: genres } of LIBRARY) {
      expect(BUILTIN_TEMPLATE_FILES[`${path}.md`], path).toBeDefined()
      expect(BUILTIN_TEMPLATE_FILES[`${path}.fr.md`], path).toBeDefined()
      const id = path.split('/')[1]!
      for (const lang of ['en', 'fr', 'de', 'es', 'hi', 'ja'] as const) {
        // Shiro's own library holds only what parses with no problem.
        const t = builtinTemplates(lang).find((x) => x.kind !== 'book' && x.id === id)
        expect(t, `${id} (${lang})`).toBeDefined()
        expect((t as ItemTemplate).for, id).toEqual(genres)
      }
    }
    for (const [id, genres] of [
      ['quest', ['fantasy', 'romantasy']],
      ['what-if', ['science-fiction']],
    ] as const)
      for (const lang of ['en', 'fr', 'de', 'es', 'hi', 'ja'] as const) {
        const t = builtinTemplates(lang).find((x) => x.kind === 'note' && x.id === id)
        expect((t as ItemTemplate).for, id).toEqual(genres)
      }
  })

  it('are each genre template’s, its own entry templates among them, with defaults that name them', () => {
    for (const genre of GENRES)
      for (const lang of ['en', 'fr', 'de', 'es', 'hi', 'ja'] as const) {
        const t = template(genre, lang)
        for (const [list, ids] of Object.entries(SUBTEMPLATES[genre]))
          for (const id of ids) expect(t.subtemplates[list as 'scenes'], id).toContain(id)
        expect(t.defaults).toEqual({ scene: null, entry: DEFAULTS[genre] })
        const listed = Object.values(t.subtemplates).flat()
        // Its entry templates stay its own, in its own folder, and are for it alone.
        for (const id of SUBTEMPLATES[genre].entries) {
          const own = t.templates.find((x) => x.id === id)!
          expect(own.kind, id).toBe('entry')
          expect((own as ItemTemplate).for, id).toEqual([genre])
          expect(builtinTemplates(lang).some((x) => x.kind === 'entry' && x.id === id)).toBe(false)
        }
        // The book template carries them all, both languages, ready to copy.
        for (const id of listed) {
          const it = t.templates.find((x) => x.id === id)!
          expect(it.sources.en, `${genre}: ${id}`).toBeTruthy()
          expect(it.sources.fr, `${genre}: ${id}`).toBeTruthy()
        }
      }
  })

  it('are in a new book’s Templates/, its defaults in project.json, and first in New scene', async () => {
    for (const genre of GENRES) {
      const v = await make(genre)
      const own = SUBTEMPLATES[genre]
      for (const path of [
        'Templates/Chapters/part-opener.md',
        'Templates/Chapters/part-opener.fr.md',
        ...own.scenes.flatMap((id) => [
          `Templates/Scenes/${id}.md`,
          `Templates/Scenes/${id}.fr.md`,
        ]),
        ...own.entries.map((id) => `Templates/World/${id}.md`),
        ...own.notes.map((id) => `Templates/Notes/${id}.fr.md`),
      ])
        expect(await v.fs.exists(path), `${genre}: ${path}`).toBe(true)
      expect(v.project.template).toBe(genre)
      expect(templateDefaultsOf(v.project)).toMatchObject({ entry: DEFAULTS[genre] })
      // New scene from a template: the book's five in This book, the library's Letter folded,
      // the other genre's scenes not offered.
      const available = mergeTemplates(
        await ownTemplates(v.fs, 'en'),
        builtinTemplates('en').filter((t) => t.kind !== 'book'),
      )
      const g = templateGroups<TextTemplate>(available, { kind: 'scene', genre, defaultId: null })
      expect(g.book.map((t) => t.id).sort()).toEqual([...own.scenes].sort())
      expect(g.more.map((t) => t.id)).toContain('letter')
      const other = genre === 'fantasy' ? 'first-contact' : 'the-call'
      expect([...g.book, ...g.more].map((t) => t.id)).not.toContain(other)
      const chapters = templateGroups(available, { kind: 'chapter', genre, defaultId: null })
      expect(chapters.book.map((t) => t.id)).toEqual(['part-opener'])
      const groups = templateGroups(available, {
        kind: 'entry',
        genre,
        defaultId: 'faction',
        entryKind: 'faction',
      })
      expect(groups.book.map((t) => t.id)).toEqual(['faction'])
    }
  })
})

describe('a scene or chapter from them', () => {
  async function book(genre: Genre, answers: Record<string, string>) {
    const v = await make(genre, answers)
    const own = await ownTemplates(v.fs, 'en')
    const scene = (id: string) => own.find((t) => t.kind === 'scene' && t.id === id) as TextTemplate
    const parentId = v.outline().chapters[0]!.id
    return { v, own, scene, parentId }
  }

  it('has each fantasy scene template’s metadata, its answer in its prompts', async () => {
    const { v, scene, parentId } = await book('fantasy', fantasyAnswers)
    const call = await sceneFromTemplate(v, scene('the-call'), { parentId })
    expect(call.meta).toMatchObject({
      pov: 'Wren',
      label: 'Quest',
      plotlines: ['The quest'],
      synopsis: 'What asks Wren to leave, and why now?',
    })
    const threshold = await sceneFromTemplate(v, scene('the-threshold'), { parentId })
    expect(threshold.meta).toMatchObject({ pov: 'Wren', label: 'Quest', plotlines: ['The quest'] })
    const back = await sceneFromTemplate(v, scene('the-return'), { parentId })
    expect(back.meta).toMatchObject({ pov: 'Wren', plotlines: ['The inner arc'] })
    // Without an answer the hero pays; with one, someone close.
    const price = await sceneFromTemplate(v, scene('the-price-of-magic'), { parentId })
    expect(price.meta).toMatchObject({
      label: 'Magic',
      synopsis: 'What does the magic cost Wren this time?',
    })
    const close = await sceneFromTemplate(
      v,
      scene('the-price-of-magic'),
      { parentId },
      { answers: { payer: 'close' } },
    )
    expect(tipText(close.meta)).toContain('What price does someone close to Wren pay')
    const battle = await sceneFromTemplate(v, scene('the-battle'), { parentId })
    expect(battle.meta).toMatchObject({ pov: 'Wren' })
    expect(tipText(battle.meta)).toContain('Who is lost, and when does Wren find out?')
    for (const made of [call, threshold, back, price, close, battle])
      expect(made.skipped).toEqual({ fields: [], plotlines: [] })
  })

  it('has each science fiction scene template’s metadata, its answer in its prompts', async () => {
    const { v, scene, parentId } = await book('science-fiction', scifiAnswers)
    const day = await sceneFromTemplate(v, scene('the-everyday-future'), { parentId })
    expect(day.meta).toMatchObject({
      pov: 'Ines',
      label: 'Worldbuilding',
      plotlines: ['The world'],
    })
    const contact = await sceneFromTemplate(
      v,
      scene('first-contact'),
      { parentId },
      { answers: { other: 'machine' } },
    )
    expect(contact.meta).toMatchObject({
      pov: 'Ines',
      label: 'Main plot',
      plotlines: ['The plot'],
      synopsis: 'What does each side want from this first meeting with the machine?',
    })
    const cost = await sceneFromTemplate(
      v,
      scene('the-cost-of-technology'),
      { parentId },
      { answers: { payer: 'makers' } },
    )
    expect(cost.meta).toMatchObject({ label: 'Worldbuilding', plotlines: ['The world'] })
    expect(tipText(cost.meta)).toContain('What does it cost those who make it run, and how often?')
    const found = await sceneFromTemplate(v, scene('the-discovery'), { parentId })
    expect(found.meta).toMatchObject({ pov: 'Ines', plotlines: ['The plot'] })
    for (const made of [day, contact, cost, found])
      expect(made.skipped).toEqual({ fields: [], plotlines: [] })
  })

  it('makes the Part opener with its two scenes in the lead’s point of view', async () => {
    for (const [genre, answers, lead] of [
      ['fantasy', fantasyAnswers, 'Wren'],
      ['science-fiction', scifiAnswers, 'Ines'],
    ] as const) {
      const { v, own } = await book(genre, answers)
      const t = own.find((x) => x.kind === 'chapter' && x.id === 'part-opener') as ChapterTemplate
      const made = await createChapterFromTemplate(v, t, { parentId: v.manuscript.id })
      expect(made.scenes.map((s) => s.title)).toEqual(['New ground', 'What this part asks'])
      for (const s of made.scenes) expect(s.meta.pov).toBe(lead)
      expect(made.chapter.meta.brief).toContain(`in the world and in ${lead}?`)
      expect(made.skipped).toEqual({ fields: [], plotlines: [], templates: [] })
    }
  })
})

describe('a book on beat cards, in parts', () => {
  it('lays out no chapter across two parts, and each part opens on its act’s first card', () => {
    const t = template('fantasy')
    const { book } = templateStructures(t, 'en')
    const starts = cardPartStarts(book, true)
    expect(starts).toEqual([25, 75])
    // A genre without parts, or a structure of one part, has none.
    expect(cardPartStarts(book, false)).toEqual([])
    for (const answers of everyAnswer(t)) {
      const cards = beatCards(t, book, answers)
      const shape = cardOutline(cards, { parts: starts })
      const partOf = (at: number) => starts.filter((s) => at >= s).length
      for (const ch of shape)
        for (const s of ch.scenes) expect(partOf(s.card.at), s.card.id).toBe(ch.part)
      expect([...new Set(shape.map((c) => c.part))]).toEqual([0, 1, 2])
      const first = (p: number) => shape.find((c) => c.part === p)!.scenes[0]!.card.id
      expect(first(1)).toBe('the-threshold')
      expect(first(2)).toBe('the-road-back')
      // Without parts the same cards share chapters across the acts.
      expect(cardOutline(cards).every((c) => c.part === null)).toBe(true)
    }
    // The New project page counts the chapters the parts make.
    const size = outlineSize(t, { book, target: t.target, start: 'beats', answers: {} })
    expect(size.chapters).toBe(cardOutline(beatCards(t, book, {}), { parts: starts }).length)
  })

  it('makes Part 1 to Part 3, each act’s cards in its part', async () => {
    for (const [genre, answers, parts] of [
      ['fantasy', fantasyAnswers, 3],
      ['science-fiction', scifiAnswers, 2],
    ] as const) {
      const v = await make(genre, answers)
      const outline = v.outline()
      expect(outline.parts.map((p) => p.node.title)).toEqual(
        ['Part 1', 'Part 2', 'Part 3'].slice(0, parts),
      )
      expect(outline.loose).toEqual([])
      expect(outline.items.every((i) => i.kind === 'part')).toBe(true)
      // The chapters number on across the parts.
      expect(outline.chapters[0]!.title).toBe('Chapter 1')
    }
    const v = await make('fantasy', fantasyAnswers)
    const inPart = (slot: string) => {
      const scene = v.scenes().find((s) => s.meta.slot === slot)!
      return v
        .outline()
        .parts.findIndex((p) => p.chapters.some((c) => c.children.some((x) => x.id === scene.id)))
    }
    expect(inPart('beat.home')).toBe(0)
    expect(inPart('beat.the-threshold')).toBe(1)
    expect(inPart('beat.the-ordeal')).toBe(1)
    expect(inPart('beat.the-road-back')).toBe(2)
    expect(inPart('beat.the-return')).toBe(2)
    // In French, the parts are named as Shiro names them in French.
    const fr = await make('fantasy', fantasyAnswers, 'fr')
    expect(fr.outline().parts.map((p) => p.node.title)).toEqual([
      'Partie 1',
      'Partie 2',
      'Partie 3',
    ])
  })

  it('puts the cards Set up again adds in their own parts', async () => {
    const t = template('fantasy')
    const { book } = templateStructures(t, 'en')
    const v = await make('fantasy', fantasyAnswers)
    const world = await World.open(v.fs, 'World')
    await addFromTemplate(v, {
      template: t,
      answers: { ...fantasyAnswers, pov: 'two', fate: 'betrays', cost: 'everything' },
      book,
      world,
    })
    const partOf = (slot: string) => {
      const scene = v.scenes().find((s) => s.meta.slot === slot)
      expect(scene, slot).toBeDefined()
      return v
        .outline()
        .parts.findIndex((p) => p.chapters.some((c) => c.children.some((x) => x.id === scene!.id)))
    }
    expect(partOf('beat.the-enemy-stirs')).toBe(0)
    expect(partOf('beat.mentor-betrays')).toBe(1)
    expect(partOf('beat.the-enemy-wins')).toBe(1)
    expect(partOf('beat.the-full-price')).toBe(2)
    expect(v.outline().parts).toHaveLength(3)
    expect(v.outline().loose).toEqual([])
    expect(setupOf(v.project)!.answers.fate).toBe('betrays')
  })

  it('opens a part on a card Set up again adds at its start, not at the end of the part before', async () => {
    // A book made without the threshold, which then comes in: its neighbour before it is in
    // Part 1, its neighbour after in Part 2, where it belongs, first.
    const t = template('fantasy')
    const { book, scene } = templateStructures(t, 'en')
    const v = await Vault.create(new MemoryFs(), {
      title: 'The Last Ember',
      book: { genre: 'fantasy', fiction: true, shape: 'book', format: 'prose' },
      language: 'en',
    })
    await applyBookTemplate(v, {
      template: { ...t, beats: t.beats.filter((b) => b.id !== 'the-threshold') },
      book,
      scene,
      target: null,
      start: 'beats',
      starter,
      answers: fantasyAnswers,
    })
    const world = await World.open(v.fs, 'World')
    await addFromTemplate(v, { template: t, answers: fantasyAnswers, book, world })
    const part = v.outline().parts[1]!
    const first = part.chapters[0]!.children[0]!
    expect(first.meta.slot).toBe('beat.the-threshold')
    expect(
      v.outline().parts[0]!.chapters.flatMap((c) => c.children.map((s) => s.meta.slot)),
    ).not.toContain('beat.the-threshold')
  })
})

describe('the fantasy’s setup and beat cards', () => {
  it('asks in five steps, the world’s rule and its price first, into the Magic entry', async () => {
    for (const lang of ['en', 'fr', 'de', 'es', 'hi', 'ja'] as const) {
      const t = template('fantasy', lang)
      expect(t.start).toBe('beats')
      expect(t.steps.map((s) => s.id)).toEqual(['world', 'hero', 'quest', 'mentor', 'shape'])
      expect(t.ask.every((q) => t.steps.some((s) => s.id === q.step))).toBe(true)
      expect(t.ask.slice(0, 2)).toMatchObject([
        { id: 'rule', step: 'world', into: 'cast.magic.rule' },
        { id: 'price', step: 'world', into: 'cast.magic.costs' },
      ])
      // What its questions did before the setup, they still do.
      const pov = t.ask.find((q) => q.id === 'pov')!
      expect(pov.choices.find((c) => c.id === 'two')!.pov).toEqual(['cast.lead', 'cast.antagonist'])
      const languages = t.ask.find((q) => q.id === 'languages')!
      expect(languages.choices.find((c) => c.id === 'some')!.extensions).toEqual(['languages'])
      expect(t.lanes.map((l) => l.id)).toEqual(['quest', 'inner'])
      // The price line, on the world step, beside the question that sets it.
      expect(t.extras.line).toMatchObject({ question: 'cost' })
      expect(t.ask.find((q) => q.id === 'cost')!.step).toBe('world')
    }
    const v = await make('fantasy', { ...fantasyAnswers, languages: 'some' })
    const world = await World.open(v.fs, 'World')
    const magic = world.list().find((e) => e.data.slot === 'cast.magic')!
    expect(magic.data.rule).toBe(fantasyAnswers.rule)
    expect(magic.data.costs).toBe(fantasyAnswers.price)
    const mentor = world.list().find((e) => e.data.slot === 'cast.mentor')!
    expect(mentor.name).toBe('Maud')
    const quest = v.notes.children.find((n) => n.title === 'The quest')!
    expect(v.bodyOf(quest.id)).toContain(fantasyAnswers.goal)
    expect(v.project.plotlines?.map((p) => p.name)).toEqual(['The quest', 'The inner arc'])
    expect(v.project.extensions).toContain('languages')
  })

  it('has its cards for every answer, on its lanes and its structure’s beats, in both languages', () => {
    for (const genre of GENRES)
      for (const lang of ['en', 'fr', 'de', 'es', 'hi', 'ja'] as const) {
        const t = template(genre, lang)
        const { book } = templateStructures(t, lang)
        const beats = new Set(book!.beats.map((b) => b.name))
        const lanes = t.lanes.map((l) => l.id)
        const guides = [
          ...t.beats,
          ...t.ask.flatMap((q) => q.choices.flatMap((c) => c.beats ?? [])),
        ]
        for (const g of guides) {
          if (g.beat) expect(beats, `${genre} ${lang}: ${g.id}`).toContain(g.beat)
          if (g.lane) expect(lanes, `${genre} ${lang}: ${g.id}`).toContain(g.lane)
        }
        // Every beat of the structure is guided, once.
        expect(t.beats.filter((b) => b.beat).map((b) => b.beat)).toEqual(
          book!.beats.map((b) => b.name),
        )
        // The drag handles keep their order whatever the answers.
        for (const answers of everyAnswer(t)) {
          const cards = beatCards(t, book, answers)
          expect(cards.length, JSON.stringify(answers)).toBeGreaterThan(10)
          for (const c of cards) expect(lanes, c.id).toContain(c.lane)
          const handles = t.extras.drag.flatMap((id) => cards.filter((c) => c.id === id))
          const at = handles.map((c) => c.at)
          expect(at, JSON.stringify(answers)).toEqual([...at].sort((a, b) => a - b))
        }
      }
  })

  it('makes the call, the threshold, the price, the ordeal, the last battle and the return promises', async () => {
    const t = template('fantasy')
    const { book } = templateStructures(t, 'en')
    expect(readerPromises(t, book, {}).map((p) => p.slot)).toEqual([
      'beat.the-call',
      'beat.the-threshold',
      'beat.the-price-of-magic',
      'beat.the-ordeal',
      'beat.the-last-battle',
      'beat.the-return',
    ])
    const dear = readerPromises(t, book, { cost: 'everything', fate: 'betrays' }).map((p) => p.slot)
    expect(dear).toContain('beat.the-full-price')
    expect(dear).toContain('beat.mentor-betrays')
    const v = await make('fantasy', fantasyAnswers)
    expect(setupOf(v.project)!.promises.map((p) => p.slot)).toContain('beat.the-price-of-magic')
    const scene = (slot: string) => v.scenes().find((s) => s.meta.slot === slot)!
    expect(scene('beat.the-call').meta).toMatchObject({
      pov: 'Wren',
      label: 'Quest',
      plotlines: ['The quest'],
      structure_beat: 'Call to adventure',
    })
    expect(scene('beat.the-price-of-magic').meta).toMatchObject({
      label: 'Magic',
      plotlines: ['The inner arc'],
    })
    expect(scene('beat.mentor-lost').title).toBe('The loss of Maud')
  })

  it('draws the price line higher the dearer the magic', () => {
    const t = template('fantasy')
    const { book } = templateStructures(t, 'en')
    const rises = (cost: string) =>
      beatCards(t, book, { cost })
        .filter((c) => t.extras.line!.rises.includes(c.id))
        .map((c) => c.id)
    expect(rises('small')).toEqual(['the-price-of-magic'])
    expect(rises('dear')).toEqual(['someone-who-paid', 'the-price-of-magic'])
    expect(rises('everything')).toEqual([
      'someone-who-paid',
      'the-price-of-magic',
      'the-full-price',
    ])
  })
})

describe('the science fiction’s own setup', () => {
  it('asks about the what-if, the technology, the world and the lead, on the seven points', async () => {
    for (const lang of ['en', 'fr', 'de', 'es', 'hi', 'ja'] as const) {
      const t = template('science-fiction', lang)
      expect(t.start).toBe('beats')
      expect(t.steps.map((s) => s.id)).toEqual(['what-if', 'technology', 'world', 'lead', 'shape'])
      expect(t.ask[0]).toMatchObject({ id: 'what-if', into: 'note.what-if' })
      expect(t.lanes.map((l) => l.id)).toEqual(['plot', 'world'])
      expect(t.extras.line).toBeNull()
      const languages = t.ask.find((q) => q.id === 'languages')!
      expect(languages.choices.find((c) => c.id === 'some')!.extensions).toEqual(['languages'])
    }
    const v = await make('science-fiction', scifiAnswers)
    const note = v.notes.children.find((n) => n.title === 'What if')!
    expect(v.bodyOf(note.id)).toContain(scifiAnswers['what-if'])
    const world = await World.open(v.fs, 'World')
    const tech = world.list().find((e) => e.data.slot === 'cast.technology')!
    expect(tech.name).toBe('The tap')
    expect(tech.data.rule).toBe(scifiAnswers.does)
    expect(v.scenes()[0]!.title).toBe('The world as it is')
    expect(v.project.plotlines?.map((p) => p.name)).toEqual(['The plot', 'The world'])
    const t = template('science-fiction')
    const { book } = templateStructures(t, 'en')
    expect(readerPromises(t, book, {}).map((p) => p.slot)).toEqual([
      'beat.the-world-as-it-is',
      'beat.the-cost-of-technology',
      'beat.the-discovery',
      'beat.the-confrontation',
    ])
  })

  it('adds the first contact an answer brings, with Set up again too', async () => {
    const t = template('science-fiction')
    const { book } = templateStructures(t, 'en')
    expect(readerPromises(t, book, { contact: 'machine' }).map((p) => p.slot)).toContain(
      'beat.first-contact',
    )
    const v = await make('science-fiction', scifiAnswers)
    expect(v.scenes().some((s) => s.meta.slot === 'beat.first-contact')).toBe(false)
    const world = await World.open(v.fs, 'World')
    await addFromTemplate(v, {
      template: t,
      answers: { ...scifiAnswers, contact: 'alien' },
      book,
      world,
    })
    const contact = v.scenes().find((s) => s.meta.slot === 'beat.first-contact')!
    expect(contact.meta).toMatchObject({ pov: 'Ines', label: 'Main plot', plotlines: ['The plot'] })
    expect(tipText(v.node(contact.id)!.meta)).toContain('know that the alien is someone')
  })
})
