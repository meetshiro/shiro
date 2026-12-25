import { describe, expect, it } from 'vitest'
import {
  addFromTemplate,
  BUILTIN_TEMPLATE_FILES,
  beatCards,
  builtinTemplates,
  createChapterFromTemplate,
  ownTemplates,
  parseItemTemplate,
  readerPromises,
  sceneFromTemplate,
  setupOf,
  templateDefaultsOf,
  templateGroups,
  templateStructures,
  World,
  type BookTemplate,
  type ChapterTemplate,
  type TextTemplate,
} from '../src'
import { bookFrom, tipText } from './fixtures/save-template'

// The thriller's and horror's subtemplates, setups and beat cards (docs/templates/README.md,
// “Genre templates”): what each genre template brings, a book made from it, New scene's This book,
// and the cards every answer gives.

const book = (id: string, lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en') =>
  builtinTemplates(lang).find((t) => t.id === id) as BookTemplate

/** Each genre's own subtemplates, as 3.9 has them, and the setup it asks. */
const GENRES = {
  thriller: {
    chapters: ['countdown-chapter'],
    scenes: ['the-attack', 'the-clock', 'the-chase', 'the-twist', 'the-showdown'],
    notes: ['ticking-clock', 'the-stakes'],
    steps: ['threat', 'clock', 'hero', 'twist', 'shape'],
    lanes: ['hero', 'villain', 'clock'],
    line: 'stakes',
  },
  horror: {
    chapters: [],
    scenes: ['the-first-wrong-thing', 'the-warning', 'the-dread', 'the-monster-seen'],
    notes: ['the-threat', 'threat-rules'],
    steps: ['rules', 'wrong', 'dread', 'reveal', 'ending'],
    lanes: ['lead', 'threat', 'past'],
    line: 'dread',
  },
} as const

type Genre = keyof typeof GENRES
const genres = Object.keys(GENRES) as Genre[]
const own = (g: Genre) => {
  const s = GENRES[g]
  return [
    ...s.chapters.map((id) => `chapters/${id}`),
    ...s.scenes.map((id) => `scenes/${id}`),
    ...s.notes.map((id) => `notes/${id}`),
  ]
}

/** Every combination of a template's choice answers, one question varied at a time. */
function everyAnswer(t: BookTemplate): Record<string, string>[] {
  const out: Record<string, string>[] = [{}]
  for (const q of t.ask)
    if (q.type === 'choice') for (const c of q.choices) out.push({ [q.id]: c.id })
  return out
}

describe('the thriller’s and horror’s subtemplates', () => {
  for (const g of genres)
    it(`${g}: each exists in both languages, parses, and is for the genre`, () => {
      for (const path of own(g))
        for (const lang of ['en', 'fr', 'de', 'es', 'hi', 'ja'] as const) {
          const file = `${path}${lang === 'en' ? '' : `.${lang}`}.md`
          const text = BUILTIN_TEMPLATE_FILES[file]
          expect(text, file).toBeDefined()
          const r = parseItemTemplate(text!, path.split('/')[1]!, lang)
          expect(r.problems, file).toEqual([])
          expect(r.template!.for, file).toEqual([g])
        }
    })

  for (const g of genres)
    it(`${g}: names them all, and every default is one of them`, () => {
      for (const lang of ['en', 'fr', 'de', 'es', 'hi', 'ja'] as const) {
        const t = book(g, lang)
        const s = GENRES[g]
        expect(t.subtemplates.chapters).toEqual(expect.arrayContaining([...s.chapters]))
        expect(t.subtemplates.scenes).toEqual(expect.arrayContaining([...s.scenes]))
        expect(t.subtemplates.notes).toEqual(expect.arrayContaining([...s.notes]))
        const d = t.defaults
        for (const id of [d.chapter, d.scene, d.note])
          if (id)
            expect(
              t.subtemplates.chapters.concat(t.subtemplates.scenes, t.subtemplates.notes),
            ).toContain(id)
        for (const id of Object.values(d.entry ?? {}))
          if (id) expect(t.subtemplates.entries).toContain(id)
        expect(d.scene).toBeNull()
      }
      expect(book('horror').defaults.entry).toEqual({ place: 'place' })
    })

  for (const g of genres)
    it(`${g}: a book made from it has them in Templates/, its defaults in project.json, and offers them in This book`, async () => {
      for (const lang of ['en', 'fr', 'de', 'es', 'hi', 'ja'] as const) {
        const t = book(g, lang)
        const v = await bookFrom(t, {}, lang)
        const dirs = { chapters: 'Chapters', scenes: 'Scenes', notes: 'Notes' } as const
        for (const path of own(g)) {
          const [list, id] = path.split('/') as [keyof typeof dirs, string]
          expect(await v.fs.exists(`Templates/${dirs[list]}/${id}.md`), path).toBe(true)
          expect(await v.fs.exists(`Templates/${dirs[list]}/${id}.fr.md`), path).toBe(true)
        }
        expect(templateDefaultsOf(v.project)).toEqual(t.defaults)
        // New scene, from a template: This book holds the genre's scenes, More templates the rest.
        const available = [...(await ownTemplates(v.fs, lang)), ...builtinTemplates(lang)]
        const groups = templateGroups<TextTemplate>(available, { kind: 'scene', genre: g })
        expect(groups.book.map((x) => x.id)).toEqual(expect.arrayContaining([...GENRES[g].scenes]))
        expect(groups.more.map((x) => x.id)).not.toContain(GENRES[g].scenes[0])
        expect(groups.open).toBe(false)
        if (GENRES[g].chapters.length)
          expect(
            templateGroups<ChapterTemplate>(available, { kind: 'chapter', genre: g }).book.map(
              (x) => x.id,
            ),
          ).toEqual([...GENRES[g].chapters])
      }
    })
})

describe('a scene or a chapter from them', () => {
  it('a thriller’s scenes have their label, point of view and plotline', async () => {
    const v = await bookFrom(book('thriller'), { hero: 'Ruth' })
    const mine = await ownTemplates(v.fs, 'en')
    const scene = (id: string) =>
      mine.find((x) => x.kind === 'scene' && x.id === id) as TextTemplate
    const at = { parentId: v.manuscript.children[0]!.id }
    const clock = await sceneFromTemplate(v, scene('the-clock'), at)
    expect(clock.meta).toMatchObject({ label: 'Stakes rise', plotlines: ['The clock'] })
    expect(clock.skipped.plotlines).toEqual([])
    expect(tipText(clock.meta)).toContain('How much time is left')
    expect((await sceneFromTemplate(v, scene('the-attack'), at)).meta.label).toBe('Hook')
    expect((await sceneFromTemplate(v, scene('the-showdown'), at)).meta.pov).toBe('Ruth')
  })

  it('a horror’s scenes are in the lead’s point of view, the dread labelled', async () => {
    for (const lang of ['en', 'fr'] as const) {
      const v = await bookFrom(book('horror', lang), { lead: 'Ada' }, lang)
      const mine = await ownTemplates(v.fs, lang)
      const at = { parentId: v.manuscript.children[0]!.id }
      for (const id of GENRES.horror.scenes) {
        const t = mine.find((x) => x.kind === 'scene' && x.id === id) as TextTemplate
        expect((await sceneFromTemplate(v, t, at)).meta.pov, id).toBe('Ada')
      }
      const dread = mine.find((x) => x.id === 'the-dread') as TextTemplate
      expect((await sceneFromTemplate(v, dread, at)).meta.label).toBe(
        lang === 'fr' ? 'Angoisse' : 'Dread',
      )
      const seen = mine.find((x) => x.id === 'the-monster-seen') as TextTemplate
      expect((await sceneFromTemplate(v, seen, at)).meta.label).toBe(
        lang === 'fr' ? 'Frayeur' : 'Scare',
      )
    }
  })

  it('a countdown chapter has a move in the hero’s point of view, then the clock', async () => {
    for (const lang of ['en', 'fr'] as const) {
      const v = await bookFrom(book('thriller', lang), { hero: 'Ruth' }, lang)
      const mine = await ownTemplates(v.fs, lang)
      const t = mine.find((x) => x.kind === 'chapter' && x.id === 'countdown-chapter')
      const made = await createChapterFromTemplate(v, t as ChapterTemplate, {
        parentId: v.manuscript.id,
      })
      expect(made.scenes).toHaveLength(2)
      expect(made.scenes[0]!.meta).toMatchObject({ pov: 'Ruth' })
      expect(made.scenes[0]!.meta.synopsis).toContain('Ruth')
      expect(made.scenes[1]!.meta).toMatchObject({
        label: lang === 'fr' ? 'Les enjeux montent' : 'Stakes rise',
        plotlines: [lang === 'fr' ? 'Le compte à rebours' : 'The clock'],
      })
      expect(made.skipped).toEqual({ fields: [], plotlines: [], templates: [] })
      expect(made.chapter.meta.brief).toContain(
        lang === 'fr' ? 'Combien de temps' : 'How much time',
      )
    }
  })
})

describe('the thriller’s and horror’s setups', () => {
  for (const g of genres)
    it(`${g}: steps, cards for every answer on its lanes and its structure, and its promises`, () => {
      for (const lang of ['en', 'fr', 'de', 'es', 'hi', 'ja'] as const) {
        const t = book(g, lang)
        expect(t.start).toBe('beats')
        expect(t.steps.map((s) => s.id)).toEqual([...GENRES[g].steps])
        expect(t.lanes.map((l) => l.id)).toEqual([...GENRES[g].lanes])
        expect(t.extras.line?.question).toBe(GENRES[g].line)
        const { book: structure } = templateStructures(t, lang)
        const beats = structure!.beats.map((b) => b.name)
        // Every card an answer can bring, as cards of the outline.
        const all = [...t.beats, ...t.ask.flatMap((q) => q.choices.flatMap((c) => c.beats ?? []))]
        for (const c of all) {
          if (c.beat) expect(beats, `${g} ${lang}: ${c.id}`).toContain(c.beat)
          expect(
            t.lanes.map((l) => l.id),
            `${g} ${lang}: ${c.id}`,
          ).toContain(c.lane)
        }
        for (const answers of everyAnswer(t)) {
          const cards = beatCards(t, structure, answers)
          // Every beat of the structure has its card, and each is guided on a lane.
          for (const b of beats) expect(cards.some((c) => c.beat === b)).toBe(true)
          for (const c of cards) expect(t.lanes.map((l) => l.id)).toContain(c.lane)
          // The curve's second line rises at cards the book has, and its handles are cards too.
          expect(t.extras.line!.rises.some((id) => cards.some((c) => c.id === id))).toBe(true)
          for (const id of t.extras.drag)
            expect(
              cards.map((c) => c.id),
              id,
            ).toContain(id)
        }
      }
    })

  it('the thriller’s clock: four cards on its lane that say how much time is left', () => {
    const t = book('thriller')
    const { book: s } = templateStructures(t, 'en')
    const clock = (span: string) =>
      beatCards(t, s, { clock: span }).filter((c) => c.lane === 'clock')
    expect(clock('days').map((c) => [c.name, c.at])).toEqual([
      ['The clock starts', 14],
      ['Two days left', 40],
      ['The last day', 64],
      ['The last hour', 88],
    ])
    expect(clock('hours').map((c) => c.name)).toContain('One hour left')
    expect(clock('weeks').every((c) => c.template === 'the-clock')).toBe(true)
    // Dragged on the setup screen, a card of the clock moves.
    expect(beatCards(t, s, { at: 'clock-half:45' }).find((c) => c.id === 'clock-half')!.at).toBe(45)
    expect(t.extras.drag).toEqual(['clock-start', 'clock-half', 'clock-late', 'clock-last'])
    // The villain's point of view brings their own scenes, in their point of view.
    const two = beatCards(t, s, { pov: 'two' }).filter((c) => c.pov === 'cast.antagonist')
    expect(two.map((c) => c.lane)).toEqual(['villain', 'villain', 'villain'])
    expect(beatCards(t, s, {}).some((c) => c.pov === 'cast.antagonist')).toBe(false)
  })

  it('horror keeps the monster out of sight as long as the dread allows', () => {
    const t = book('horror')
    const { book: s } = templateStructures(t, 'en')
    const seen = (dread: string) => beatCards(t, s, { dread }).find((c) => c.id === 'monster-seen')!
    expect(seen('creeping').at).toBe(72)
    expect(seen('quiet').at).toBeGreaterThan(seen('creeping').at)
    expect(seen('relentless').at).toBeLessThan(seen('creeping').at)
    expect(seen('creeping').trap).toMatch(/too early/)
    expect(beatCards(t, s, { dread: 'relentless' }).some((c) => c.id === 'first-death')).toBe(true)
    expect(t.extras.line).toEqual({
      question: 'dread',
      label: 'Dread',
      title: 'How the dread builds',
      rises: [
        'first-wrong-thing',
        'the-warning',
        'rising-dread',
        'first-death',
        'rules-break',
        'monster-seen',
      ],
    })
    expect(t.extras.drag).toEqual(['first-wrong-thing', 'monster-seen'])
  })

  it('keeps the promises readers of each genre count on', () => {
    const promises = (g: Genre, answers: Record<string, string> = {}) => {
      const t = book(g)
      return readerPromises(t, templateStructures(t, 'en').book, answers).map((p) => p.slot)
    }
    expect(promises('thriller')).toEqual([
      'beat.the-attack',
      'beat.twist',
      'beat.the-showdown',
      'beat.clock-last',
    ])
    expect(promises('horror')).toEqual([
      'beat.first-wrong-thing',
      'beat.monster-seen',
      'beat.the-reveal',
      'beat.face-to-face',
      'beat.last-wrong-thing',
    ])
    // Nothing explains it: the reveal is no promise; they get out: no sting.
    expect(promises('horror', { reveal: 'none', ending: 'survive' })).toEqual([
      'beat.first-wrong-thing',
      'beat.monster-seen',
      'beat.face-to-face',
    ])
  })

  it('writes the rules, the deadline and the stakes from the setup into their notes', async () => {
    const h = await bookFrom(book('horror'), { rules: 'It only comes in when invited.' })
    const rules = h.notes.children.find((n) => n.meta.slot === 'note.threat-rules')!
    expect(rules.title).toBe('The rules')
    expect(h.bodyOf(rules.id)).toContain('It only comes in when invited.')
    expect(h.bodyOf(rules.id)).toContain('How it chooses')
    const t = await bookFrom(book('thriller'), {
      deadline: 'Dawn on Sunday.',
      'stakes-line': 'Everyone on the metro.',
      'villain-wants': 'To make the city pay.',
    })
    const note = (slot: string) => t.notes.children.find((n) => n.meta.slot === slot)!
    expect(t.bodyOf(note('note.ticking-clock').id)).toContain('Dawn on Sunday.')
    expect(t.bodyOf(note('note.the-stakes').id)).toContain('Everyone on the metro.')
    const world = await World.open(t.fs, 'World')
    const villain = world.list().find((e) => e.data.slot === 'cast.antagonist')!
    expect(villain.data.wants).toBe('To make the city pay.')
  })

  it('sets up again: a twist or an ending brings its cards where they fall', async () => {
    for (const [g, first, again, slot] of [
      ['thriller', { twist: 'open' }, { twist: 'open', pov: 'two' }, 'beat.villain-inside'],
      ['horror', { ending: 'survive' }, { ending: 'sting' }, 'beat.last-wrong-thing'],
    ] as const) {
      const t = book(g)
      const { book: s } = templateStructures(t, 'en')
      const v = await bookFrom(t, first)
      const slots = () => v.scenes().map((x) => x.meta.slot)
      expect(slots()).not.toContain(slot)
      await addFromTemplate(v, { template: t, answers: again, book: s })
      expect(slots(), g).toContain(slot)
      expect(setupOf(v.project)!.answers).toMatchObject(again)
    }
  })
})
