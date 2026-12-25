import { describe, expect, it } from 'vitest'
import {
  addFromTemplate,
  beatCards,
  builtinTemplates,
  createChapterFromTemplate,
  mergeTemplates,
  MemoryFs,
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

// The Mystery and Cozy mystery genre templates (docs/templates/README.md, “Genre templates”): the
// same subtemplates for both, and a setup and beat cards of each one's own.

const starter = { chapter: 'Chapter 1', scene: 'Scene 1' }
const GENRES = ['mystery', 'cozy-mystery'] as const
type Genre = (typeof GENRES)[number]
const template = (id: Genre, lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en') =>
  builtinTemplates(lang).find((t) => t.id === id) as BookTemplate

const SUBTEMPLATES = {
  chapters: ['reveal-chapter'],
  scenes: [
    'the-body',
    'questioning',
    'the-clue',
    'the-red-herring',
    'the-accusation',
    'the-reveal',
  ],
  entries: ['detective', 'suspect', 'victim', 'witness', 'clue'],
  notes: ['the-crime', 'crime-timeline', 'loose-ends'],
}
const FOLDERS = { chapters: 'chapters', scenes: 'scenes', entries: 'entries', notes: 'notes' }

async function make(
  genre: Genre,
  answers: Record<string, string> = {},
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en',
) {
  return Vault.create(new MemoryFs(), {
    title: 'Low Water',
    book: { genre, fiction: true, shape: 'book', format: 'prose' },
    language,
    start: true,
    starter,
    setup: { answers },
  })
}

const mysteryAnswers = {
  crime: 'The chemist poisoned her brother’s tea.',
  victim: 'Arthur',
  culprit: 'Ruth',
  motive: 'The farm.',
  detective: 'Hale',
  'suspect-1': 'Lewis',
  'suspect-2': 'Jem',
  clue: 'Two cups, one rinsed.',
}

/** Every answer of every choice question, one at a time over the defaults. */
function everyAnswer(t: BookTemplate): Record<string, string>[] {
  return [
    {},
    ...t.ask.flatMap((q) => (q.type === 'choice' ? q.choices.map((c) => ({ [q.id]: c.id })) : [])),
  ]
}

describe('the mystery family’s subtemplates', () => {
  it('each exists in English and French, parses, and is for both genres', () => {
    for (const [list, ids] of Object.entries(SUBTEMPLATES))
      for (const id of ids) {
        const path = `${FOLDERS[list as keyof typeof FOLDERS]}/${id}`
        expect(BUILTIN_TEMPLATE_FILES[`${path}.md`], path).toBeDefined()
        expect(BUILTIN_TEMPLATE_FILES[`${path}.fr.md`], path).toBeDefined()
        for (const lang of ['en', 'fr'] as const) {
          // Shiro's own library holds only what parses with no problem.
          const t = builtinTemplates(lang).find((x) => x.kind !== 'book' && x.id === id)
          expect(t, `${id} (${lang})`).toBeDefined()
          expect((t as ItemTemplate).for).toEqual(['mystery', 'cozy-mystery'])
        }
      }
    // The town is the cozy's alone.
    const town = builtinTemplates('en').find((x) => x.id === 'the-town') as ItemTemplate
    expect(town.for).toEqual(['cozy-mystery'])
  })

  it('are each genre template’s, with defaults that name them', () => {
    for (const genre of GENRES)
      for (const lang of ['en', 'fr'] as const) {
        const t = template(genre, lang)
        for (const [list, ids] of Object.entries(SUBTEMPLATES))
          for (const id of ids) expect(t.subtemplates[list as 'scenes'], id).toContain(id)
        expect(t.defaults).toEqual({
          scene: null,
          entry: { secret: 'clue' },
          role: { lead: 'detective' },
        })
        const listed = Object.values(t.subtemplates).flat()
        expect(listed).toContain('clue')
        expect(listed).toContain('detective')
        // The book template carries them, both languages, ready to copy.
        for (const id of listed) {
          const it = t.templates.find((x) => x.id === id)!
          expect(it.sources.en, id).toBeTruthy()
          expect(it.sources.fr, id).toBeTruthy()
        }
      }
  })

  it('are in a new book’s Templates/, its defaults in project.json, and first in New scene', async () => {
    for (const genre of GENRES) {
      const v = await make(genre)
      for (const path of [
        'Templates/Chapters/reveal-chapter.md',
        'Templates/Chapters/reveal-chapter.fr.md',
        'Templates/Scenes/the-body.md',
        'Templates/Scenes/questioning.fr.md',
        'Templates/Scenes/the-reveal.md',
        'Templates/World/witness.md',
        'Templates/World/witness.fr.md',
        'Templates/Notes/crime-timeline.md',
        'Templates/Notes/loose-ends.fr.md',
      ])
        expect(await v.fs.exists(path), `${genre}: ${path}`).toBe(true)
      expect(v.project.template).toBe(genre)
      expect(templateDefaultsOf(v.project)).toMatchObject({
        entry: { secret: 'clue' },
        role: { lead: 'detective' },
      })
      // New scene from a template: the book's six in This book, the library's Interview folded.
      const available = mergeTemplates(
        await ownTemplates(v.fs, 'en'),
        builtinTemplates('en').filter((t) => t.kind !== 'book'),
      )
      const g = templateGroups<TextTemplate>(available, { kind: 'scene', genre, defaultId: null })
      expect(g.book.map((t) => t.id).sort()).toEqual([...SUBTEMPLATES.scenes].sort())
      expect(g.more.map((t) => t.id)).toContain('interview')
      expect(g.more.map((t) => t.id)).not.toContain('questioning')
      const chapters = templateGroups(available, { kind: 'chapter', genre, defaultId: null })
      expect(chapters.book.map((t) => t.id)).toEqual(['reveal-chapter'])
    }
  })
})

describe('a scene or chapter from them', () => {
  async function book() {
    const v = await make('mystery', mysteryAnswers)
    const own = await ownTemplates(v.fs, 'en')
    const scene = (id: string) => own.find((t) => t.kind === 'scene' && t.id === id) as TextTemplate
    const parentId = v.outline().chapters[0]!.id
    return { v, own, scene, parentId }
  }

  it('has each scene template’s metadata, its answers in its prompts', async () => {
    const { v, scene, parentId } = await book()
    const reveal = await sceneFromTemplate(v, scene('the-reveal'), { parentId })
    expect(reveal.meta).toMatchObject({
      pov: 'Hale',
      label: 'Clue paid off',
      plotlines: ['The investigation'],
      reveal: true,
      synopsis: 'How does Hale prove that Ruth did it?',
    })
    expect(v.project.fields?.find((f) => f.key === 'reveal')?.type).toBe('checkbox')
    const clue = await sceneFromTemplate(
      v,
      scene('the-clue'),
      { parentId },
      { answers: { 'points-to': 'when' } },
    )
    expect(clue.meta).toMatchObject({ label: 'Clue planted', plotlines: ['The investigation'] })
    expect(tipText(clue.meta)).toContain(
      'What will it prove about the hour of the crime at the reveal?',
    )
    const herring = await sceneFromTemplate(
      v,
      scene('the-red-herring'),
      { parentId },
      { answers: { framed: 'suspect-2' } },
    )
    expect(herring.meta.label).toBe('Red herring')
    expect(tipText(herring.meta)).toContain('Why would a careful reader believe Jem did it?')
    const questioning = await sceneFromTemplate(
      v,
      scene('questioning'),
      { parentId },
      { answers: { who: 'culprit' } },
    )
    expect(questioning.meta).toMatchObject({
      pov: 'Hale',
      synopsis: 'What does Hale need from Ruth?',
    })
    expect(tipText(questioning.meta)).toContain('What does Ruth want the detective to believe?')
    // Without answers, the defaults: the first suspect is questioned, and accused.
    const accusation = await sceneFromTemplate(v, scene('the-accusation'), { parentId })
    expect(tipText(accusation.meta)).toContain('Who accuses Lewis, and on what evidence?')
    const body = await sceneFromTemplate(v, scene('the-body'), { parentId })
    expect(body.meta).toMatchObject({
      synopsis: 'Who finds Arthur, and where?',
      plotlines: ['The investigation'],
    })
    for (const made of [reveal, clue, herring, questioning, accusation, body])
      expect(made.skipped).toEqual({ fields: [], plotlines: [] })
  })

  it('makes the Reveal chapter with its two scenes, and Loose ends once', async () => {
    const { v, own } = await book()
    const t = own.find((x) => x.kind === 'chapter' && x.id === 'reveal-chapter') as ChapterTemplate
    const first = await createChapterFromTemplate(v, t, { parentId: v.manuscript.id })
    expect(first.scenes.map((s) => s.title)).toEqual(['The reveal', 'After the truth'])
    expect(first.scenes[0]!.meta).toMatchObject({
      pov: 'Hale',
      label: 'Clue paid off',
      reveal: true,
    })
    expect(first.scenes[1]!.meta).toMatchObject({ pov: 'Hale', plotlines: ['The investigation'] })
    expect(first.notes.map((n) => [n.title, n.meta.slot])).toEqual([
      ['Loose ends', 'note.loose-ends'],
    ])
    expect(first.chapter.meta.brief).toContain('What does the truth change for Hale?')
    const second = await createChapterFromTemplate(v, t, { parentId: v.manuscript.id })
    expect(second.notes).toEqual([])
    expect(first.skipped).toEqual({ fields: [], plotlines: [], templates: [] })
  })
})

describe('the mystery’s setup and beat cards', () => {
  it('asks in five steps, the crime first, into the note that holds it', async () => {
    for (const lang of ['en', 'fr'] as const) {
      const t = template('mystery', lang)
      expect(t.start).toBe('beats')
      expect(t.steps.map((s) => s.id)).toEqual(['crime', 'detective', 'suspects', 'clues', 'shape'])
      expect(t.ask.every((q) => t.steps.some((s) => s.id === q.step))).toBe(true)
      expect(t.ask[0]).toMatchObject({ id: 'crime', step: 'crime', into: 'note.the-crime' })
      expect(t.lanes.map((l) => l.id)).toEqual(['investigation', 'culprit'])
      expect(t.extras.curve.length).toBeGreaterThan(5)
      expect(t.extras.line).toBeNull()
    }
    const v = await make('mystery', mysteryAnswers)
    const crime = v.notes.children.find((n) => n.title === 'The crime as it happened')!
    expect(v.bodyOf(crime.id)).toContain('The chemist poisoned her brother’s tea.')
    const world = await World.open(v.fs, 'World')
    const culprit = world.list().find((e) => e.data.slot === 'cast.culprit')!
    expect(culprit.name).toBe('Ruth')
    expect(v.project.plotlines?.map((p) => p.name)).toEqual([
      'The investigation',
      'The culprit’s plan',
    ])
  })

  it('has its cards for every answer, on its lanes and its structure’s beats, in both languages', () => {
    for (const genre of GENRES)
      for (const lang of ['en', 'fr'] as const) {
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
        // Every beat of the structure is guided: none is left as a bare act name.
        expect(t.beats.filter((b) => b.beat).length).toBe(book!.beats.length)
        for (const answers of everyAnswer(t)) {
          const cards = beatCards(t, book, answers)
          expect(cards.length, JSON.stringify(answers)).toBeGreaterThan(10)
          for (const c of cards) if (c.lane) expect(lanes).toContain(c.lane)
        }
      }
  })

  it('makes its clues, red herring, body and reveal promises the reader is owed', async () => {
    const t = template('mystery')
    const { book } = templateStructures(t, 'en')
    expect(readerPromises(t, book, {}).map((p) => p.slot)).toEqual([
      'beat.the-body',
      'beat.clue-1',
      'beat.the-suspects',
      'beat.red-herring',
      'beat.clue-2',
      'beat.the-last-clue',
      'beat.the-reveal',
    ])
    // Fair play: every clue and false trail before the reveal.
    const promises = readerPromises(t, book, { 'second-crime': 'second' })
    const reveal = promises.find((p) => p.slot === 'beat.the-reveal')!.at
    expect(promises.map((p) => p.slot)).toContain('beat.second-body')
    for (const p of promises) if (p.slot !== 'beat.the-reveal') expect(p.at).toBeLessThan(reveal)
    const v = await make('mystery', mysteryAnswers)
    expect(setupOf(v.project)!.promises.map((p) => p.slot)).toContain('beat.clue-1')
    const scenes = v.scenes()
    const scene = (slot: string) => scenes.find((s) => s.meta.slot === slot)!
    expect(scene('beat.clue-1').meta).toMatchObject({
      label: 'Clue planted',
      plotlines: ['The investigation'],
    })
    expect(scene('beat.the-reveal').meta).toMatchObject({ pov: 'Hale', reveal: true })
    expect(scene('beat.questioning-culprit').title).toBe('Questioning Ruth')
    expect(tipText(v.node(scene('beat.questioning-culprit').id)!.meta)).toContain(
      'What does Ruth want the detective to believe?',
    )
  })

  it('gives each suspect a questioning, and Set up again adds the two more five suspects bring', async () => {
    const t = template('mystery')
    const { book } = templateStructures(t, 'en')
    const v = await make('mystery', mysteryAnswers)
    const slots = () => v.scenes().map((s) => s.meta.slot)
    expect(slots()).toContain('beat.questioning-suspect-2')
    expect(slots()).not.toContain('beat.questioning-suspect-3')
    const world = await World.open(v.fs, 'World')
    await addFromTemplate(v, {
      template: t,
      answers: { ...mysteryAnswers, suspects: 'five', 'second-crime': 'second' },
      book,
      world,
    })
    expect(slots()).toContain('beat.questioning-suspect-3')
    expect(slots()).toContain('beat.questioning-suspect-4')
    expect(slots()).toContain('beat.second-body')
    expect(world.list().filter((e) => e.data.slot === 'cast.suspect-4')).toHaveLength(1)
    expect(setupOf(v.project)!.answers.suspects).toBe('five')
  })

  it('gives the culprit chapters of their own when the culprit has a point of view', async () => {
    const v = await make('mystery', { ...mysteryAnswers, pov: 'two' })
    const after = v.scenes().find((s) => s.meta.slot === 'beat.culprit-after')!
    expect(after.title).toBe('Ruth, after')
    expect(after.meta.pov).toBe('Ruth')
  })
})

describe('the cozy mystery’s own setup', () => {
  it('asks about the town, the sleuth, the crime and the life around it', async () => {
    for (const lang of ['en', 'fr'] as const) {
      const t = template('cozy-mystery', lang)
      expect(t.start).toBe('beats')
      expect(t.steps.map((s) => s.id)).toEqual(['town', 'sleuth', 'crime', 'life'])
      expect(t.lanes.map((l) => l.id)).toEqual(['investigation', 'town'])
    }
    const v = await make('cozy-mystery', {
      town: 'A seaside village.',
      detective: 'Maggie',
      'best-friend': 'Dot',
      culprit: 'Lorna',
      romance: 'slow',
    })
    const town = v.notes.children.find((n) => n.title === 'The town')!
    expect(v.bodyOf(town.id)).toContain('A seaside village.')
    const titles = v.scenes().map((s) => s.title)
    expect(titles[0]).toBe('An ordinary day')
    expect(titles).toContain('The body')
    expect(titles).toContain('Back to normal')
    expect(titles).toContain('A spark')
    expect(v.project.plotlines?.map((p) => p.name)).toEqual(['The investigation', 'Life in town'])
    // The same scene templates as a mystery, and its red herring label.
    const herring = v.scenes().find((s) => s.meta.slot === 'beat.red-herring')!
    expect(herring.meta.label).toBe('Red herring')
    const world = await World.open(v.fs, 'World')
    expect(world.list().some((e) => e.data.slot === 'cast.love-interest')).toBe(true)
  })
})
