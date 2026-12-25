import { describe, expect, it } from 'vitest'
import {
  builtinTemplates,
  createChapterFromTemplate,
  genreDef,
  mergeTemplates,
  MemoryFs,
  ownTemplates,
  readScript,
  sceneFromTemplate,
  scriptPages,
  templateDefaultsOf,
  templateGroups,
  Vault,
  type BookTemplate,
  type ChapterTemplate,
  type ItemTemplate,
  type TemplateDefaults,
  type TextTemplate,
} from '../src'
import { tipText } from './fixtures/save-template'
import { BUILTIN_TEMPLATE_FILES } from '../src/templates/builtin-templates'

// The genre templates that get subtemplates and no setup (docs/templates/README.md,
// “Genre templates”): literary and memoir, historical fiction, narrative non-fiction and essays,
// the screen and the stage, the how-to book and the thesis. Each family's templates, its genre
// templates' `subtemplates` and `defaults`, and what a scene or chapter made from them holds.

type Kind = 'chapters' | 'scenes' | 'entries' | 'notes'
const FOLDERS: Record<Kind, string> = {
  chapters: 'chapters',
  scenes: 'scenes',
  entries: 'entries',
  notes: 'notes',
}
const BOOK_DIRS: Record<Kind, string> = {
  chapters: 'Templates/Chapters',
  scenes: 'Templates/Scenes',
  entries: 'Templates/World',
  notes: 'Templates/Notes',
}

interface Family {
  /** Each genre template of the family, by id, with its genre. */
  books: Record<string, string>
  /** What `subtemplates` lists, the same in every genre template of the family unless `per`. */
  subtemplates: Partial<Record<Kind, string[]>>
  defaults: TemplateDefaults
  /** A genre template's own, where it differs from the family's. */
  per?: Record<
    string,
    { subtemplates?: Partial<Record<Kind, string[]>>; defaults?: TemplateDefaults }
  >
  /** The family's templates by id and the genres their `for` names (none: a generic one). */
  for: Record<string, string[]>
}

const FAMILIES: Record<string, Family> = {
  'literary and memoir': {
    books: { 'literary-novel': 'literary', memoir: 'memoir' },
    subtemplates: { scenes: ['scene-from-memory', 'reflection', 'letter'] },
    defaults: { scene: null },
    for: {
      'scene-from-memory': ['literary', 'memoir'],
      reflection: ['literary', 'memoir', 'narrative', 'essays'],
      letter: [],
    },
  },
  'narrative non-fiction and essays': {
    books: { 'narrative-non-fiction': 'narrative', essays: 'essays' },
    subtemplates: {},
    defaults: {},
    per: {
      'narrative-non-fiction': {
        subtemplates: {
          scenes: ['scene-from-the-record', 'the-context', 'reflection'],
          entries: ['subject', 'source'],
          notes: ['research-log'],
        },
        defaults: { scene: null, entry: { source: 'source' }, role: { lead: 'subject' } },
      },
      essays: {
        subtemplates: {
          chapters: ['essay'],
          scenes: ['scene-from-the-record', 'the-argument', 'reflection'],
          entries: ['source'],
          notes: ['essay-thesis', 'research-log'],
        },
        defaults: {
          chapter: 'essay',
          scene: null,
          entry: { source: 'source' },
          note: 'essay-thesis',
        },
      },
    },
    for: {
      'scene-from-the-record': ['narrative', 'essays'],
      'the-context': ['narrative'],
      'the-argument': ['essays'],
      reflection: ['literary', 'memoir', 'narrative', 'essays'],
      essay: ['essays'],
      'essay-thesis': ['essays'],
      subject: [],
      source: [],
      'research-log': [],
    },
  },
  'historical fiction': {
    books: { 'historical-fiction': 'historical' },
    subtemplates: {
      scenes: ['the-real-event', 'the-document', 'letter'],
      entries: ['real-person'],
      notes: ['period', 'research-log'],
    },
    defaults: { scene: null },
    for: {
      'the-real-event': ['historical'],
      'the-document': ['historical'],
      letter: [],
      'real-person': ['historical'],
      period: ['historical'],
      'research-log': [],
    },
  },
  'screenplay and TV': {
    books: { 'feature-film': 'feature-film', 'tv-hour': 'tv-hour', 'half-hour': 'half-hour' },
    subtemplates: {
      chapters: ['teaser', 'tv-act'],
      scenes: ['cold-open', 'act-out', 'tag'],
    },
    defaults: { scene: null },
    per: {
      // A feature's acts are its parts, its chapters sequences: no act or teaser chapter.
      'feature-film': {
        subtemplates: { scenes: ['cold-open', 'act-out', 'tag'] },
        defaults: { scene: null },
      },
      // Most of an hour's chapters are acts; a half-hour's chapters are its beats.
      'tv-hour': {
        subtemplates: {
          chapters: ['teaser', 'tv-act'],
          scenes: ['cold-open', 'act-out', 'tag'],
        },
        defaults: { chapter: 'tv-act', scene: null },
      },
    },
    for: {
      'cold-open': ['feature-film', 'tv-hour', 'half-hour'],
      'act-out': ['feature-film', 'tv-hour', 'half-hour'],
      tag: ['feature-film', 'tv-hour', 'half-hour'],
      teaser: ['tv-hour', 'half-hour'],
      'tv-act': ['tv-hour', 'half-hour'],
    },
  },
  play: {
    books: { 'one-act-play': 'one-act-play', 'full-length-play': 'full-length-play' },
    subtemplates: { scenes: ['entrance-and-exit'] },
    defaults: { scene: null },
    per: {
      // One act has no act to add; two acts with an interval have.
      'full-length-play': {
        subtemplates: { chapters: ['play-act'], scenes: ['entrance-and-exit'] },
        defaults: { scene: null },
      },
    },
    for: {
      'entrance-and-exit': ['one-act-play', 'full-length-play'],
      'play-act': ['full-length-play'],
    },
  },
  'how-to': {
    books: { 'how-to-book': 'how-to' },
    subtemplates: {
      chapters: ['chapter-with-exercise'],
      scenes: ['how-to-section', 'case-study', 'exercise', 'key-points'],
    },
    defaults: { chapter: 'chapter-with-exercise', scene: null },
    for: {
      'chapter-with-exercise': ['how-to'],
      'how-to-section': ['how-to'],
      'case-study': ['how-to'],
      exercise: ['how-to'],
      'key-points': ['how-to'],
    },
  },
  thesis: {
    books: { thesis: 'academic' },
    subtemplates: {
      chapters: ['literature-review', 'methods', 'results', 'discussion'],
      scenes: ['section-with-sources'],
      entries: ['source'],
    },
    defaults: { scene: null, entry: { source: 'source' } },
    for: {
      'literature-review': ['academic'],
      methods: ['academic'],
      results: ['academic'],
      discussion: ['academic'],
      'section-with-sources': ['academic'],
      source: [],
    },
  },
}

const find = (lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja', id: string, kind?: string) =>
  builtinTemplates(lang).find((t) => t.id === id && (kind ? t.kind === kind : true))
const bookTemplate = (id: string, lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en') =>
  find(lang, id, 'book') as BookTemplate
const of = (f: Family, book: string) => ({
  subtemplates: f.per?.[book]?.subtemplates ?? f.subtemplates,
  defaults: f.per?.[book]?.defaults ?? f.defaults,
})
const kindOf: Record<string, Kind> = {
  chapter: 'chapters',
  scene: 'scenes',
  entry: 'entries',
  note: 'notes',
}

async function make(genre: string, language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en') {
  const g = genreDef(genre)!
  return Vault.create(new MemoryFs(), {
    title: 'Salt Marsh',
    book: {
      genre,
      fiction: g.fiction,
      shape: genre === 'essays' ? 'collection' : 'book',
      format: g.format ?? 'prose',
    },
    language,
    start: true,
    starter: { chapter: 'Chapter 1', scene: 'Scene 1' },
    setup: { answers: {} },
  })
}

for (const [name, f] of Object.entries(FAMILIES))
  describe(`${name}`, () => {
    it('each template is in English and French, parses, and is for its genres', () => {
      for (const [id, genres] of Object.entries(f.for))
        for (const lang of ['en', 'fr', 'de', 'es', 'hi', 'ja'] as const) {
          // Shiro's own library, or a genre template's own folder, holds only what parses with
          // no problem.
          const t = (builtinTemplates(lang).find((x) => x.kind !== 'book' && x.id === id) ??
            Object.keys(f.books)
              .flatMap((b) => bookTemplate(b, lang).templates)
              .find((x) => x.id === id)) as ItemTemplate | undefined
          expect(t, `${id} (${lang})`).toBeDefined()
          const folder = FOLDERS[kindOf[t!.kind]!]
          const paths = [
            `${folder}/${id}`,
            ...Object.keys(f.books).map((b) => `projects/${b}/${folder}/${id}`),
          ].filter((p) => BUILTIN_TEMPLATE_FILES[`${p}.md`] !== undefined)
          expect(paths.length, id).toBeGreaterThan(0)
          for (const p of paths) expect(BUILTIN_TEMPLATE_FILES[`${p}.fr.md`], p).toBeDefined()
          expect(t!.for, `${id} (${lang})`).toEqual(genres)
        }
    })

    for (const book of Object.keys(f.books))
      it(`${book}: lists them, with defaults that name them`, () => {
        const want = of(f, book)
        for (const lang of ['en', 'fr', 'de', 'es', 'hi', 'ja'] as const) {
          const t = bookTemplate(book, lang)
          // What it lists, beside what its binder names (a cast member's, a note's).
          for (const [kind, ids] of Object.entries(want.subtemplates) as [Kind, string[]][])
            expect(t.subtemplates[kind], `${book} ${kind} (${lang})`).toEqual(
              expect.arrayContaining(ids),
            )
          expect(t.defaults, lang).toEqual(want.defaults)
          const listed = Object.values(t.subtemplates).flat()
          // Every default is one of them.
          const named = [
            want.defaults.chapter,
            want.defaults.scene,
            want.defaults.note,
            ...Object.values(want.defaults.entry ?? {}),
            ...Object.values(want.defaults.role ?? {}),
          ].filter((x): x is string => !!x)
          for (const d of named) expect(listed, `${book}: ${d}`).toContain(d)
          // The book template carries each, both languages, ready to copy; and each `for`
          // names the genre, or nothing.
          for (const id of listed) {
            const it = t.templates.find((x) => x.id === id)!
            expect(it, `${book}: ${id}`).toBeDefined()
            expect(it.sources.en, id).toBeTruthy()
            expect(it.sources.fr, id).toBeTruthy()
            const genres = (it as ItemTemplate).for
            if (genres.length) expect(genres, id).toContain(f.books[book])
          }
        }
      })

    for (const [book, genre] of Object.entries(f.books))
      it(`${book}: a new book has them in Templates/ and its defaults, and New scene offers them first`, async () => {
        const want = of(f, book)
        for (const lang of ['en', 'fr', 'de', 'es', 'hi', 'ja'] as const) {
          const v = await make(genre, lang)
          expect(v.project.template).toBe(book)
          for (const [kind, ids] of Object.entries(want.subtemplates) as [Kind, string[]][])
            for (const id of ids)
              for (const file of [`${id}.md`, `${id}.fr.md`])
                expect(await v.fs.exists(`${BOOK_DIRS[kind]}/${file}`), `${book}: ${file}`).toBe(
                  true,
                )
          expect(templateDefaultsOf(v.project)).toEqual(want.defaults)
          const available = mergeTemplates(
            await ownTemplates(v.fs, lang),
            builtinTemplates(lang).filter((t) => t.kind !== 'book'),
          )
          for (const kind of ['scene', 'chapter'] as const) {
            const ids = want.subtemplates[kindOf[kind]!] ?? []
            const g = templateGroups<TextTemplate | ChapterTemplate>(available, {
              kind,
              genre,
              defaultId: null,
            })
            expect(
              g.book.map((t) => t.id),
              `${book} ${kind}`,
            ).toEqual(expect.arrayContaining(ids))
            expect(g.more.some((t) => ids.includes(t.id))).toBe(false)
          }
        }
      })
  })

describe('a scene or a chapter from them', () => {
  async function book(genre: string) {
    const v = await make(genre)
    const own = await ownTemplates(v.fs, 'en')
    const scene = (id: string) => own.find((t) => t.kind === 'scene' && t.id === id) as TextTemplate
    const chapter = (id: string) =>
      own.find((t) => t.kind === 'chapter' && t.id === id) as ChapterTemplate
    const parentId = v.outline().chapters[0]!.id
    const made = (id: string, answers?: Record<string, string>) =>
      sceneFromTemplate(v, scene(id), { parentId }, answers ? { answers } : {})
    const madeChapter = (id: string) =>
      createChapterFromTemplate(v, chapter(id), { parentId: v.manuscript.id })
    return { v, made, madeChapter }
  }

  it('literary and memoir: a memory and a reflection, labelled, their synopsis a prompt', async () => {
    for (const genre of ['literary', 'memoir']) {
      const { made } = await book(genre)
      const memory = await made('scene-from-memory')
      expect(memory.meta).toMatchObject({
        label: 'Memory',
        synopsis: 'What is remembered, and what in the present calls it up?',
      })
      expect(tipText(memory.meta)).toContain('What in the present brings this back?')
      expect((await made('reflection')).meta.label).toBe('Reflection')
      expect(memory.skipped).toEqual({ fields: [], plotlines: [] })
    }
  })

  it('historical fiction: the real event in the lead’s eyes, the document of the kind asked', async () => {
    const { made } = await book('historical')
    const event = await made('the-real-event')
    expect(event.meta).toMatchObject({ pov: 'Lead', label: 'Fact' })
    expect(tipText(event.meta)).toContain(
      'Where does Lead stand, and how much of it can be seen from there?',
    )
    // Without an answer, a newspaper; the kind asked goes into its prompts.
    expect(tipText((await made('the-document')).meta)).toContain('Who wrote this article, when')
    const diary = await made('the-document', { document: 'diary' })
    expect(tipText(diary.meta)).toContain('Who wrote this diary, when, and for which reader?')
  })

  it('narrative non-fiction: a scene from the record and the context, each labelled', async () => {
    const { made } = await book('narrative')
    expect((await made('scene-from-the-record')).meta).toMatchObject({
      label: 'Scene',
      synopsis: 'What happened, to whom, and how do we know?',
    })
    expect((await made('the-context')).meta.label).toBe('Context')
  })

  it('essays: an essay is its opening, its argument and its ending, its thesis New note’s', async () => {
    const { v, made, madeChapter } = await book('essays')
    expect((await made('the-argument')).meta.label).toBe('Argument')
    const essay = await madeChapter('essay')
    expect(essay.chapter.title).toBe('Essay 4')
    expect(essay.scenes.map((s) => [s.title, s.meta.label ?? null])).toEqual([
      ['Opening', null],
      ['The argument', 'Argument'],
      ['Ending', 'Reflection'],
    ])
    // The plan's synopsis wins over the reflection's own.
    expect(essay.scenes[2]!.meta.synopsis).toBe(
      'Where does the essay leave the reader, and what has changed since the opening?',
    )
    expect(essay.chapter.meta.brief).toContain('What does this essay argue, in one sentence?')
    expect(essay.skipped).toEqual({ fields: [], plotlines: [], templates: [] })
    expect(templateDefaultsOf(v.project).note).toBe('essay-thesis')
  })
  it('the screen: a script scene’s prompts are Fountain synopses, never printed or counted', async () => {
    for (const genre of ['feature-film', 'tv-hour', 'half-hour']) {
      const { made } = await book(genre)
      for (const id of ['cold-open', 'act-out', 'tag']) {
        const s = await made(id)
        // A blockquote's prompt would be an action line in Fountain, printed and counted; a
        // synopsis line (`= …`) shows faint in the script and goes nowhere else.
        const roles = readScript(s.body).filter((l) => l.role !== 'blank')
        expect(roles.length, `${genre} ${id}`).toBeGreaterThanOrEqual(3)
        expect(new Set(roles.map((l) => l.role)), `${genre} ${id}`).toEqual(new Set(['synopsis']))
        expect(scriptPages(s.body).lines, `${genre} ${id}`).toBe(0)
      }
      expect((await made('act-out')).meta).toMatchObject({
        label: 'Act out',
        synopsis: 'What turns here that the next act cannot ignore?',
      })
      expect((await made('cold-open')).body).toContain(
        '= Where does it open: inside or out, which place, what time of day?',
      )
    }
  })

  it('an hour’s act ends on its act out, its teaser is the cold open', async () => {
    for (const genre of ['tv-hour', 'half-hour']) {
      const { madeChapter } = await book(genre)
      const act = await madeChapter('tv-act')
      expect(act.scenes.map((s) => [s.title, s.meta.label ?? null])).toEqual([
        ['Scene 1', null],
        ['Scene 2', null],
        ['Act out', 'Act out'],
      ])
      expect(act.chapter.meta.brief).toContain('What does the A story need from this act')
      expect(act.skipped).toEqual({ fields: [], plotlines: [], templates: [] })
      const teaser = await madeChapter('teaser')
      expect(teaser.scenes.map((s) => s.title)).toEqual(['Cold open'])
      expect(teaser.scenes[0]!.meta.synopsis).toBe(
        'What does the audience see before the titles that they cannot walk away from?',
      )
    }
  })
  it('a play: the scene of an entrance and an exit in Fountain, an act down to its curtain', async () => {
    for (const genre of ['one-act-play', 'full-length-play']) {
      const { made } = await book(genre)
      const s = await made('entrance-and-exit')
      expect(s.meta).toMatchObject({
        label: 'Entrance',
        synopsis: 'Who comes on, who goes off, and what is different on stage between the two?',
      })
      const lines = readScript(s.body, { stage: true }).filter((l) => l.role !== 'blank')
      expect(lines.length).toBe(4)
      expect(new Set(lines.map((l) => l.role))).toEqual(new Set(['synopsis']))
    }
    const { v, madeChapter } = await book('full-length-play')
    const act = await madeChapter('play-act')
    expect(act.scenes.map((s) => [s.title, s.meta.label ?? null])).toEqual([
      ['Scene 1', 'Entrance'],
      ['Scene 2', 'Entrance'],
      ['Curtain', 'Turn'],
    ])
    expect(v.bodyOf(act.scenes[0]!.id)).toContain('= Who enters, from where')
    expect(act.chapter.meta.brief).toContain('If it ends on the interval')
    expect(act.skipped).toEqual({ fields: [], plotlines: [], templates: [] })
  })
  it('a how-to book: a chapter teaches, shows a case, sets an exercise and ends on its key points', async () => {
    const { v, made, madeChapter } = await book('how-to')
    expect((await made('case-study')).meta.label).toBe('Example')
    expect((await made('exercise')).meta).toMatchObject({
      label: 'Exercise',
      synopsis: 'What will the reader do, and what will they have at the end of it?',
    })
    const chapter = await madeChapter('chapter-with-exercise')
    expect(chapter.scenes.map((s) => [s.title, s.meta.label ?? null])).toEqual([
      ['Why it matters', null],
      ['How to do it', null],
      ['A case', 'Example'],
      ['Exercise', 'Exercise'],
      ['Key points', null],
    ])
    // The first scene is plain: the book's default scene is no template.
    expect(v.bodyOf(chapter.scenes[0]!.id)).toBe('')
    expect(tipText(v.node(chapter.scenes[1]!.id)!.meta)).toContain(
      'What does the reader need before they start?',
    )
    expect(tipText(v.node(chapter.scenes[4]!.id)!.meta)).toContain(
      'Which three to five points carry the chapter?',
    )
    expect(chapter.scenes[1]!.meta.synopsis).toBe(
      'What will the reader be able to do by the end of this section?',
    )
    expect(chapter.chapter.meta.brief).toContain('What must they have done in the chapters before?')
    expect(chapter.skipped).toEqual({ fields: [], plotlines: [], templates: [] })
  })
  it('a thesis: each chapter named for what it is, its sections citing, its labels the book’s', async () => {
    const { v, made, madeChapter } = await book('academic')
    expect(tipText((await made('section-with-sources')).meta)).toContain(
      'Which sources carry it, and which one would an examiner expect to find here?',
    )
    const want: Record<string, [string, string, string[]]> = {
      'literature-review': [
        'Literature review',
        'Literature',
        ['State of the field', 'Debates', 'The gap'],
      ],
      methods: [
        'Methods',
        'Method',
        ['Approach', 'Data and sources', 'Analysis', 'Limits and ethics'],
      ],
      results: ['Results', 'Results', ['Overview', 'First finding', 'Second finding', 'Summary']],
      discussion: [
        'Discussion',
        'Discussion',
        ['What the findings mean', 'Against the literature', 'Limits', 'Implications'],
      ],
    }
    const labels = v.project.labels?.map((l) => l.name) ?? []
    for (const [id, [title, label, scenes]] of Object.entries(want)) {
      const c = await madeChapter(id)
      // Without the sheet, the question's default names it.
      expect(c.chapter.title, id).toBe(title)
      expect(
        c.scenes.map((s) => s.title),
        id,
      ).toEqual(scenes)
      for (const s of c.scenes) expect(s.meta.label, `${id}: ${s.title}`).toBe(label)
      expect(labels, id).toContain(label)
      expect(c.skipped, id).toEqual({ fields: [], plotlines: [], templates: [] })
    }
    const review = await madeChapter('literature-review')
    expect(tipText(v.node(review.scenes[0]!.id)!.meta)).toContain(
      'What does this section claim, in one sentence?',
    )
    expect(review.scenes[1]!.meta.synopsis).toBe('Where do the main authors disagree, and on what?')
    expect(v.bodyOf(review.scenes[2]!.id)).toBe('')
    expect(templateDefaultsOf(v.project).entry).toEqual({ source: 'source' })
  })
})
