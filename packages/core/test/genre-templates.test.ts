import { describe, expect, it } from 'vitest'
import {
  GENRES,
  MemoryFs,
  Vault,
  World,
  bookStructureOf,
  builtinTemplates,
  genreTemplate,
  isBookTemplate,
  bookTemplateFiles,
  type BookTemplate,
} from '../src'
import {
  bookFrom,
  bookFromSaved,
  everything,
  setUp,
  tipText,
  words,
} from './fixtures/save-template'
import {
  addFromTemplate,
  beatCards,
  createChapterFromTemplate,
  mergeTemplates,
  ownTemplates,
  parseItemTemplate,
  readerPromises,
  sceneFromTemplate,
  templateDefaultsOf,
  templateGroups,
  templateStructures,
  tropesFor,
  type ChapterTemplate,
  type ItemTemplate,
  type Subtemplates,
  type TextTemplate,
} from '../src'

// Templates as genres (docs/book, "Genres"): each of Shiro's book templates is a genre
// template, and a new book of that genre is set up from it.

const starter = { chapter: 'Chapter 1', scene: 'Scene 1' }

// Save project as template, then a book from it, is the same set-up as the first book, for each
// genre template in both languages (docs/templates/README.md, “Genre templates”).
describe('every genre template round-trips through Save project as template', () => {
  for (const lang of ['en', 'fr', 'de', 'es', 'hi', 'ja'] as const)
    for (const t of builtinTemplates(lang).filter(isBookTemplate) as BookTemplate[])
      it(`${t.id} (${lang})`, async () => {
        const v = await bookFrom(t, {}, lang)
        const { files } = await bookTemplateFiles(
          v,
          { id: 'saved', name: 'Saved' },
          // Not the points of view question: it adds a setup to a book that had none.
          { ...everything, pov: false },
          words,
          t,
        )
        const next = await bookFromSaved(files, {}, lang)
        expect(await setUp(next)).toEqual(await setUp(v))
      })
})

describe('genre templates', () => {
  it('every built-in book template is a genre template, or one of the five of no genre', () => {
    for (const lang of ['en', 'fr', 'de', 'es', 'hi', 'ja'] as const) {
      const books = builtinTemplates(lang).filter(isBookTemplate) as BookTemplate[]
      for (const k of books) {
        if (k.genre) expect(GENRES.map((g) => g.id)).toContain(k.genre)
        // A novel, a collection, a book for young readers, a method to follow: any genre's.
        else
          expect([
            'novel',
            'short-stories',
            'young-adult',
            'snowflake-planning',
            'non-fiction-proposal',
          ]).toContain(k.id)
      }
      // A genre template takes the genre's structures, target and extensions.
      const fantasy = books.find((k) => k.genre === 'fantasy')!
      const g = GENRES.find((x) => x.id === 'fantasy')!
      expect(fantasy.structure).toBe(g.structure)
      expect(fantasy.target).toBe(g.target)
      expect(fantasy.extensions).toEqual(g.extensions)
      expect(fantasy.type).toBe('novel')
    }
  })

  it('finds the genre template for a kind of book', () => {
    const b = (genre: string | null, fiction = true, shape: 'book' | 'collection' = 'book') => ({
      genre,
      fiction,
      shape,
    })
    expect(genreTemplate(b('romance'), 'en')?.genre).toBe('romance')
    // No genre: an empty book.
    expect(genreTemplate(b(null), 'en')).toBeNull()
    expect(genreTemplate(b(null, true, 'collection'), 'en')).toBeNull()
    expect(genreTemplate(b('horror', true, 'collection'), 'en')?.id).toBe('short-stories')
    expect(genreTemplate(b('academic', false), 'en')?.id).toBe('thesis')
    expect(genreTemplate(b(null, false), 'en')).toBeNull()
    expect(genreTemplate(b('essays', false), 'en')?.id).toBe('essays')
    expect(genreTemplate(b('narrative', false), 'en')?.id).toBe('narrative-non-fiction')
  })

  it('every genre has its genre template, in both languages', () => {
    for (const lang of ['en', 'fr', 'de', 'es', 'hi', 'ja'] as const)
      for (const g of GENRES)
        expect(
          genreTemplate({ genre: g.id, fiction: g.fiction, shape: 'book' }, lang)?.genre,
          `${g.id} (${lang})`,
        ).toBe(g.id)
  })

  it('narrative non-fiction starts on the true story arc, with its subject, a source and a log', async () => {
    const v = await Vault.create(new MemoryFs(), {
      title: 'The Lighthouse Keeper',
      book: { genre: 'narrative', fiction: false, shape: 'book', format: 'prose' },
      language: 'en',
      start: true,
      setup: {},
    })
    expect(v.project.template).toBe('narrative-non-fiction')
    expect(v.project.structure).toBe('true-story')
    expect(GENRES.find((g) => g.id === 'narrative')!.structure).toBe('true-story')
    expect((await bookStructureOf(v))?.parts.map((p) => [p.name, p.to])).toEqual([
      ['The question', 25],
      ['The events', 80],
      ['The answer', 100],
    ])
    const research = await World.open(v.fs, 'Research')
    expect(research.list().map((e) => [e.name, e.kind])).toEqual([
      ['A source', 'source'],
      ['The subject', 'character'],
    ])
    expect(v.notes.children.map((n) => n.title)).toEqual(['Research log'])
  })

  it('essays start with a chapter for each essay and a thesis note for each', async () => {
    const v = await Vault.create(new MemoryFs(), {
      title: 'Field Notes',
      book: { genre: 'essays', fiction: false, shape: 'collection', format: 'prose' },
      language: 'fr',
      start: true,
      setup: {},
    })
    expect(v.project.template).toBe('essays')
    expect(v.manuscript.children.map((c) => c.title)).toEqual(['Essai 1', 'Essai 2', 'Essai 3'])
    expect(v.notes.children.map((n) => n.title)).toEqual([
      'Thèse, essai 1',
      'Thèse, essai 2',
      'Thèse, essai 3',
    ])
    // A synopsis is a question for the writer, never their text.
    expect(v.scenes().map((s) => s.meta.synopsis)).toEqual(
      Array(3).fill('Quelle question cet essai pose-t-il\u00a0?'),
    )
  })

  it('a new book of a genre starts from its genre template, the answers given', async () => {
    const v = await Vault.create(new MemoryFs(), {
      title: 'Ember Road',
      book: { genre: 'fantasy', fiction: true, shape: 'book', format: 'prose' },
      language: 'en',
      start: true,
      starter,
      setup: { answers: { pov: 'two' } },
    })
    expect(v.project.template).toBe('fantasy')
    expect(v.project.structure).toBe('heros-journey')
    // Chapters from the structure's beats, not the lone starter chapter.
    expect(v.manuscript.children.length).toBeGreaterThan(1)
    expect(v.manuscript.children.some((c) => c.title === 'Chapter 1')).toBe(false)
  })

  it('a book with no genre template gets the starter chapter', async () => {
    // Every genre has a genre template: only a book of no genre starts empty.
    const v = await Vault.create(new MemoryFs(), {
      title: 'Field Notes',
      book: { genre: null, fiction: false, shape: 'book', format: 'prose' },
      language: 'en',
      start: true,
      starter,
      setup: {},
    })
    expect(v.project.template).toBeUndefined()
    expect(v.manuscript.children.map((c) => c.title)).toEqual(['Chapter 1'])
  })

  it('outside fiction, the genre template’s first scene is a section', async () => {
    const v = await Vault.create(new MemoryFs(), {
      title: 'Low Tide',
      book: { genre: null, fiction: false, shape: 'book', format: 'prose' },
      language: 'en',
      start: true,
      starter: { chapter: 'Chapter 1' },
      setup: {},
    })
    expect(v.scenes().map((s) => s.title)).toContain('Section 1')
    expect(v.scenes().map((s) => s.title)).not.toContain('Scene 1')
  })

  it('memoir numbers its scenes, as a novel does (docs/specs/2026-11-22-scene-names.md)', async () => {
    const v = await Vault.create(new MemoryFs(), {
      title: 'Low Tide',
      book: { genre: 'memoir', fiction: false, shape: 'book', format: 'prose' },
      language: 'en',
      start: true,
      setup: {},
    })
    expect(v.project.template).toBe('memoir')
    expect(v.scenes()[0]!.title).toBe('1')
    expect(v.scenes().map((s) => s.title)).not.toContain('Section 1')
  })
})

// Romance and Romantasy (docs/templates/README.md, “Genre templates”): their subtemplates, defaults
// and, for Romantasy, a setup and an outline of its own (fix 8).
describe('romance and romantasy', () => {
  const genre = (id: string, lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en') =>
    builtinTemplates(lang).find((t) => t.id === id) as BookTemplate
  const leads = { 'lead-1': 'Isolde', 'lead-2': 'Cael' }
  const kindOf = { chapters: 'chapter', scenes: 'scene', entries: 'entry', notes: 'note' } as const
  // Every subtemplate the template and any of its answers (its tropes' too) can bring, by list.
  const every = (t: BookTemplate): Subtemplates => {
    const out: Subtemplates = { chapters: [], scenes: [], entries: [], notes: [] }
    for (const s of [t.subtemplates, ...t.ask.flatMap((q) => q.choices.map((c) => c.subtemplates))])
      for (const k of Object.keys(out) as (keyof Subtemplates)[])
        for (const id of s?.[k] ?? []) if (!out[k].includes(id)) out[k].push(id)
    return out
  }
  const ROMANCE_SCENES = [
    'meet-cute',
    'first-kiss',
    'the-fight',
    'confession',
    'grand-gesture',
    'first-night',
    'epilogue',
    'reaction',
  ]
  const own: Record<'romance' | 'romantasy', string[]> = {
    romance: ROMANCE_SCENES,
    romantasy: [...ROMANCE_SCENES, 'the-bargain', 'side-by-side', 'the-price-paid', 'the-betrayal'],
  }

  for (const id of ['romance', 'romantasy'] as const)
    it(`${id}: every subtemplate is there in both languages, for the genre, and every default is one`, () => {
      for (const lang of ['en', 'fr', 'de', 'es', 'hi', 'ja'] as const) {
        const t = genre(id, lang)
        const all = every(t)
        expect(t.subtemplates.chapters).toEqual(['romance-chapter'])
        expect(t.subtemplates.scenes).toEqual(expect.arrayContaining(own[id]))
        // Second chance brings The reunion when it is picked.
        expect(all.scenes).toContain('the-reunion')
        for (const [list, ids] of Object.entries(all) as [keyof Subtemplates, string[]][])
          for (const x of ids) {
            const found = t.templates.find((y) => y.id === x && y.kind === kindOf[list])!
            expect(found, `${id}: ${x}`).toBeTruthy()
            for (const l of ['en', 'fr', 'de', 'es', 'hi', 'ja'] as const) {
              expect(found.sources[l], `${x} (${l})`).toBeTruthy()
              expect(parseItemTemplate(found.sources[l]!, x, l).problems, `${x} (${l})`).toEqual([])
            }
          }
        // The chapter and scene templates written for the genre say so.
        for (const x of ['romance-chapter', ...own[id], 'the-reunion'])
          expect(t.templates.find((y) => y.id === x)!.for, x).toContain(id)
        expect(t.defaults).toEqual({
          scene: null,
          entry:
            id === 'romance'
              ? { place: 'place' }
              : { faction: 'faction', magic: 'magic', place: 'place' },
          role: { lead: 'romance-lead' },
        })
        const two = t.ask.find((q) => q.id === 'pov')!.choices.find((c) => c.id === 'two')!
        expect(two.defaults).toEqual({ chapter: 'romance-chapter' })
        for (const d of [
          t.defaults.role!.lead!,
          ...Object.values(t.defaults.entry!),
          two.defaults!.chapter!,
        ])
          expect(Object.values(all).flat(), `${d}`).toContain(d)
      }
    })

  for (const id of ['romance', 'romantasy'] as const)
    it(`${id}: a book has them in Templates/, its defaults in project.json, and New scene offers them first`, async () => {
      for (const lang of ['en', 'fr', 'de', 'es', 'hi', 'ja'] as const) {
        const t = genre(id, lang)
        const v = await bookFrom(t, leads, lang)
        for (const x of own[id])
          for (const f of [`${x}.md`, `${x}.fr.md`])
            expect(await v.fs.exists(`Templates/Scenes/${f}`), f).toBe(true)
        expect(await v.fs.exists('Templates/Chapters/romance-chapter.fr.md')).toBe(true)
        expect(await v.fs.exists('Templates/World/lead-grumpy.md')).toBe(true)
        // Both leads in turn, the pov question's default: the romance chapter is New chapter's.
        expect(templateDefaultsOf(v.project)).toMatchObject({
          chapter: 'romance-chapter',
          scene: null,
          role: { lead: 'romance-lead' },
        })
        const one = await bookFrom(t, { ...leads, pov: 'one' }, lang)
        expect(templateDefaultsOf(one.project).chapter).toBeUndefined()
        const g = templateGroups<TextTemplate>(
          mergeTemplates(await ownTemplates(v.fs, lang), builtinTemplates(lang)),
          { kind: 'scene', genre: id },
        )
        expect(g.book.map((x) => x.id)).toEqual(expect.arrayContaining(own[id]))
        expect(g.more.some((x) => own[id].includes(x.id))).toBe(false)
      }
    })

  for (const id of ['romance', 'romantasy'] as const)
    it(`${id}: a scene from each scene template has its metadata, a chapter its two scenes`, async () => {
      const v = await bookFrom(genre(id), leads)
      const templates = await ownTemplates(v.fs, 'en')
      const chapter = v.manuscript.children[0]!
      expect(v.project.plotlines![0]!.name).toBe('The romance')
      for (const x of own[id]) {
        const t = templates.find((y) => y.kind === 'scene' && y.id === x) as TextTemplate
        const made = await sceneFromTemplate(v, t, { parentId: chapter.id })
        const node = await v.createScene(chapter.id, made.title, undefined, made.body, made.meta)
        // Its lanes by name, its field values, and its line as the scene's aim, never as text.
        expect(node.meta.plotlines, x).toEqual(t.meta!.plotlines)
        for (const [k, value] of Object.entries(t.meta!.values ?? {}))
          expect(node.meta[k], `${x}: ${k}`).toBe(value)
        expect(node.meta.synopsis, x).toBeTruthy()
        expect(node.meta.brief, x).toBe(node.meta.synopsis)
        expect(v.bodyOf(node.id), x).not.toContain('%%')
        expect(made.skipped, x).toEqual({ fields: [], plotlines: [] })
      }
      // The reaction is in the other lead's point of view, unless the writer says whose.
      const reaction = templates.find((y) => y.id === 'reaction') as TextTemplate
      const at = { parentId: chapter.id }
      expect((await sceneFromTemplate(v, reaction, at)).meta.pov).toBe('Cael')
      const mine = await sceneFromTemplate(v, reaction, at, { answers: { pov: 'lead-1' } })
      expect(mine.meta.pov).toBe('Isolde')
      const ch = templates.find((y) => y.kind === 'chapter') as ChapterTemplate & ItemTemplate
      const made = await createChapterFromTemplate(v, ch, { parentId: v.manuscript.id })
      expect(made.scenes.map((s) => [s.title, s.meta.pov])).toEqual([
        ['Scene 1', 'Isolde'],
        ['Scene 2', 'Cael'],
      ])
      expect(made.scenes[1]!.meta.plotlines).toEqual(['The romance'])
      expect(made.chapter.meta.brief).toContain('What does this chapter change between them?')
    })

  it('second chance brings The reunion, on its meeting again', async () => {
    const v = await bookFrom(genre('romance'), { ...leads, tropes: 'second-chance' })
    expect(await v.fs.exists('Templates/Scenes/the-reunion.fr.md')).toBe(true)
    const again = v.scenes().find((s) => s.meta.slot === 'beat.meeting-again')!
    expect(tipText(again.meta)).toContain('How long has it been, and who sees the other first?')
    expect(again.meta).toMatchObject({ tension: 3, heat: 2 })
    const plain = await bookFrom(genre('romance'), leads)
    expect(await plain.fs.exists('Templates/Scenes/the-reunion.md')).toBe(false)
  })

  describe('the romantasy setup (fix 8)', () => {
    const t = (lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en') => genre('romantasy', lang)

    it('asks in steps, the tropes on their own, and knows its two leads', () => {
      for (const lang of ['en', 'fr', 'de', 'es', 'hi', 'ja'] as const) {
        const r = t(lang)
        expect(r.start).toBe('beats')
        expect(r.steps.map((s) => s.id)).toEqual([
          'leads',
          'apart',
          'world',
          'quest',
          'tropes',
          'heat',
          'shape',
        ])
        expect(r.ask.every((q) => q.step)).toBe(true)
        const tropes = r.ask.filter((q) => q.step === 'tropes')
        expect(tropes.map((q) => q.type)).toEqual(['tropes'])
        expect(tropes[0]!.choices.map((c) => c.id).sort()).toEqual(
          tropesFor('romantasy', lang)
            .map((c) => c.id)
            .sort(),
        )
        // The setup screen's leads: names, archetypes, wounds and lies, with wounds to borrow.
        expect(r.extras.leads).toEqual(['lead-1', 'lead-2'])
        for (const l of r.extras.leads)
          for (const q of [l, `${l}-type`, `${l}-wound`, `${l}-lie`])
            expect(r.ask.find((x) => x.id === q)?.step, q).toBe('leads')
        const types = r.ask.find((q) => q.id === 'lead-1-type')!.choices.map((c) => c.id)
        expect(Object.keys(r.extras.archetypes).sort()).toEqual(
          types.filter((x) => x !== 'open').sort(),
        )
        for (const a of Object.values(r.extras.archetypes)) expect(a.wounds.length).toBe(2)
        // Its existing questions still do what they did.
        const pov = r.ask.find((q) => q.id === 'pov')!
        expect(pov.choices.find((c) => c.id === 'two')!.pov).toEqual(['cast.lead-1', 'cast.lead-2'])
        const languages = r.ask.find((q) => q.id === 'languages')!
        expect(languages.choices.find((c) => c.id === 'some')!.extensions).toEqual(['languages'])
        // The heat line, drawn on the heat step.
        expect(r.extras.line).toMatchObject({
          question: 'heat',
          rises: ['first-kiss', 'first-night'],
        })
        expect(r.ask.find((q) => q.id === 'heat')!.step).toBe('heat')
        expect(r.extras.curve.length).toBeGreaterThan(5)
      }
    })

    it('has a card for every answer, each on a lane of its own and a beat of its structure', () => {
      for (const lang of ['en', 'fr', 'de', 'es', 'hi', 'ja'] as const) {
        const r = t(lang)
        const { book } = templateStructures(r, lang)
        const names = book!.beats.map((b) => b.name)
        const lanes = r.lanes.map((l) => l.id)
        expect(lanes).toEqual(['romance', 'lead-1', 'lead-2', 'outside'])
        // Every beat of Romancing the Beat is guided.
        expect(names.every((n) => r.beats.some((b) => b.beat === n))).toBe(true)
        for (const q of r.ask)
          for (const c of q.choices) {
            const cards = beatCards(r, book, { [q.id]: c.id })
            for (const b of c.beats ?? []) {
              expect(
                cards.map((x) => x.id),
                `${q.id}.${c.id}: ${b.id}`,
              ).toContain(b.id)
              expect(lanes, `${q.id}.${c.id}: ${b.id}`).toContain(b.lane)
              if (b.beat) expect(names, b.id).toContain(b.beat)
            }
          }
        for (const b of r.beats) {
          if (b.lane) expect(lanes, b.id).toContain(b.lane)
          if (b.beat) expect(names, b.id).toContain(b.beat)
        }
        // The scenes readers count on.
        const promises = readerPromises(r, book, { ending: 'hea', apart: 'bond' }).map(
          (p) => p.slot,
        )
        expect(promises).toEqual(
          expect.arrayContaining([
            'beat.meet-cute',
            'beat.first-kiss',
            'beat.midpoint-of-love',
            'beat.break-up',
            'beat.confession',
            'beat.price-paid',
            'beat.grand-gesture',
            'beat.whole-hearted',
            'beat.the-bargain',
            'beat.epilogue',
          ]),
        )
      }
    })

    it('makes the book on beat cards, the quest on its lane, the world and the quest from the answers', async () => {
      const v = await bookFrom(t(), {
        ...leads,
        'lead-2-type': 'ice-cold',
        'magic-price': 'Every spell takes a memory.',
        quest: 'curse',
        'quest-line': 'A curse on the prince.',
        tropes: 'bodyguard',
      })
      expect(v.project.plotlines!.map((p) => p.name)).toEqual([
        'The romance',
        'Isolde',
        'Cael',
        'The quest',
      ])
      const scene = (slot: string) => v.scenes().find((s) => s.meta.slot === slot)!
      expect(scene('beat.quest-start').title).toBe('The curse')
      expect(scene('beat.quest-start').meta.plotlines).toEqual(['The quest'])
      // A trope's outside cards land on the quest.
      const outside = tropesFor('romantasy', 'en')
        .find((x) => x.id === 'bodyguard')!
        .beats!.filter((b) => b.lane === 'outside')
      expect(outside.length).toBeGreaterThan(0)
      for (const b of outside)
        expect(scene(`beat.${b.id}`).meta.plotlines, b.id).toEqual(['The quest'])
      expect(scene('beat.break-up').meta).toMatchObject({ tension: 5, label: 'Romance' })
      expect(scene('beat.price-paid').meta.label).toBe('Quest')
      const world = await World.open(v.fs, 'World')
      const magic = world.list().find((e) => e.data.slot === 'cast.magic')!
      expect(magic.data.costs).toBe('Every spell takes a memory.')
      // The lead from its archetype over the romance lead.
      const lead = world.list().find((e) => e.data.slot === 'cast.lead-2')!
      expect(lead.name).toBe('Cael')
      expect(lead.data.prompts).toMatchObject({ lie: expect.any(String), mask: expect.any(String) })
      const quest = v.notes.children.find((n) => n.meta.slot === 'note.quest')!
      expect(v.bodyOf(quest.id)).toContain('A curse on the prince.')
    })

    it('sets up again: an answer brings its card', async () => {
      const r = t()
      const { book } = templateStructures(r, 'en')
      const first = { ...leads, apart: 'own' }
      const v = await bookFrom(r, first)
      expect(v.scenes().some((s) => s.meta.slot === 'beat.the-bargain')).toBe(false)
      const world = await World.open(v.fs, 'World')
      await addFromTemplate(v, { template: r, answers: { ...first, apart: 'bond' }, book, world })
      const bargain = v.scenes().find((s) => s.meta.slot === 'beat.the-bargain')!
      expect(bargain.title).toBe('The bargain')
      expect(tipText(bargain.meta)).toContain('What seals it: a word, a mark, blood, a spell?')
    })
  })
})
