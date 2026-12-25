import { readdir, readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import {
  applyBookTemplate,
  castBySlot,
  newSceneVariables,
  povTurnsOf,
  sceneVariables,
  nextBookTemplate,
  BUILTIN_TEMPLATE_FILES,
  bodyToTemplate,
  builtinStructures,
  GENRES,
  builtinTemplates,
  genreTemplate,
  cleanSource,
  countWords,
  entryFromTemplate,
  mergeTemplates,
  MemoryFs,
  parseItemTemplate,
  parseBookTemplate,
  pluginTemplates,
  bookTemplateFiles,
  ownTemplates,
  previewBookTemplate,
  resolvedPlan,
  parseQuestions,
  templateAdditions,
  addFromTemplate,
  World,
  promptOf,
  promptsIn,
  sceneStructureId,
  tipsOf,
  renderTemplateBody,
  stripPrompts,
  templateHeadings,
  templateFrame,
  layUnder,
  unwritten,
  structureBeatsOf,
  beatOutline,
  beatTextOf,
  outlineSize,
  templateExtensions,
  templateStructures,
  beatCards,
  kindsOn,
  templateText,
  Vault,
  type BookStructure,
  type EntryTemplate,
  type BookTemplate,
  type SceneStructure,
  type TextTemplate,
} from '../src'

const cat = builtinStructures('en').find((s) => s.id === 'save-the-cat') as BookStructure
const gco = builtinStructures('en').find((s) => s.id === 'goal-conflict-outcome') as SceneStructure
const starter = { chapter: 'Chapter 1', scene: 'Scene 1' }
const newBook = () =>
  Vault.create(new MemoryFs(), { title: 'Low Water', type: 'novel', language: 'en' })
const builtin = (kind: string, id: string, lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en') =>
  builtinTemplates(lang).find((t) => t.kind === kind && t.id === id)!

describe('prompts', () => {
  it('turns blockquotes into prompts and fills the variables', () => {
    const body = renderTemplateBody('Dear {{pov}},\n\n> Who is writing?\n>\n> And to whom?\n', {
      values: { pov: 'Anne' },
    })
    expect(body).toBe('Dear Anne,\n\n%%? Who is writing?%%\n\n%%? And to whom?%%\n')
    expect(promptsIn(body)).toEqual(['Who is writing?', 'And to whom?'])
    expect(promptOf('%%? Who?%%')).toBe('Who?')
    expect(promptOf('%% a private note %%')).toBeNull()
  })

  it('never counts, compiles or reaches the AI', () => {
    const body = renderTemplateBody('Ma petite Nolwenn,\n\n> What can she not say outright?\n')
    expect(countWords(body)).toBe(3)
    expect(cleanSource(body)).not.toContain('outright')
    expect(stripPrompts(body).trim()).toBe('Ma petite Nolwenn,')
  })

  it("tells a body holding only a template's empty headings from one with text", () => {
    expect(
      templateHeadings('## What you will need\n\n## Steps\n\n## When it goes wrong\n'),
    ).toEqual(['What you will need', 'Steps', 'When it goes wrong'])
    // Prompts under them are not text either.
    expect(templateHeadings('## Steps\n\n%%? What comes first?%%\n\n### Then\n')).toEqual([
      'Steps',
      'Then',
    ])
    expect(templateHeadings('## Steps\n\nShe sat down.\n')).toBeNull()
    expect(templateHeadings('')).toBeNull()
    expect(templateHeadings('She sat down.')).toBeNull()
    // Unwritten: nothing, prompts alone, or headings alone; any sentence is written.
    expect(unwritten('')).toBe(true)
    expect(unwritten('%%? What comes first?%%\n')).toBe(true)
    expect(unwritten('## Steps\n\n%%? What comes first?%%\n\n### Then\n')).toBe(true)
    expect(unwritten('## Steps\n\nShe sat down.\n')).toBe(false)
  })

  it('makes a template from a scene: headings stay, paragraphs become prompts', () => {
    const t = bodyToTemplate(
      '## The ledger\n\nShe opened it.[^1]\n\n%%? Why now?%%\n\n%%private%%\n\n[^1]: A note.\n',
    )
    expect(t).toBe('## The ledger\n\n> She opened it.\n\n> Why now?\n')
  })
})

describe('template files', () => {
  it('reads scene, entry and note templates and lists every problem', () => {
    const ok = parseItemTemplate(
      '---\ntemplate: entry\nname: Rival\nkind: character\nfields:\n  believes: Why are they sure?\n  wants: ""\n---\n',
      'rival',
    )
    expect(ok.problems).toEqual([])
    const e = ok.template as EntryTemplate
    expect(e.entryKind).toBe('character')
    expect(e.fields).toEqual([
      { key: 'believes', prompt: 'Why are they sure?' },
      { key: 'wants', prompt: '' },
    ])
    const bad = parseItemTemplate('---\ntemplate: poem\n---\n\n{{scene.body}}\n', 'Bad Id')
    expect(bad.template).toBeNull()
    expect(bad.problems).toEqual([
      '"template: poem" must be scene, chapter, entry or note',
      'Front matter needs a `name`',
      '"Bad Id" is not a template id: lowercase words and -',
      'Only {{pov}}, {{synopsis}}, {{title}}, {{chapter}}, {{book.title}}, {{author}}, {{date}} and {{cast.<slot>}} can be used in a template',
    ])
  })

  it('reads a book template folder in the book’s language', () => {
    const r = parseBookTemplate(BUILTIN_TEMPLATE_FILES_IN('projects/thesis'), 'thesis', 'fr')
    expect(r.problems).toEqual([])
    const t = r.template!
    expect(t.name).toBe('Thèse')
    expect(t.type).toBe('non-fiction')
    expect(t.extensions).toEqual(['sources', 'ideas', 'people'])
    expect(t.statuses?.[2]).toBe('Chez le directeur')
    expect(t.binder?.folders[0]!.scenes[0]).toEqual({
      title: 'Question de recherche',
      synopsis: 'Que demande la thèse, et pourquoi est-ce important ?',
      slot: 'binder.1.1',
    })
  })

  it('ships every built-in in English and French, without a problem', async () => {
    const dir = new URL('../templates/', import.meta.url)
    const names = (await readdir(dir, { recursive: true }))
      .filter((f) => /\.(md|yaml|json)$/.test(f))
      .sort()
    expect(Object.keys(BUILTIN_TEMPLATE_FILES).sort()).toEqual(names)
    for (const n of names)
      expect(BUILTIN_TEMPLATE_FILES[n]).toBe(await readFile(new URL(n, dir), 'utf8'))
    for (const lang of ['en', 'fr'] as const) {
      const all = builtinTemplates(lang)
      const of = (k: string) => all.filter((t) => t.kind === k).map((t) => t.id)
      expect(of('book')).toEqual([
        'cozy-mystery',
        'essays',
        'fantasy',
        'feature-film',
        'full-length-play',
        'half-hour',
        'historical-fiction',
        'horror',
        'how-to-book',
        'literary-novel',
        'memoir',
        'mystery',
        'narrative-non-fiction',
        'non-fiction-proposal',
        'novel',
        'one-act-play',
        'romance',
        'romantasy',
        'science-fiction',
        'short-stories',
        'snowflake-planning',
        'thesis',
        'thriller',
        'tv-hour',
        'young-adult',
      ])
      expect(of('chapter')).toEqual([
        'chapter-with-exercise',
        'countdown-chapter',
        'discussion',
        'essay',
        'literature-review',
        'methods',
        'part-opener',
        'play-act',
        'results',
        'reveal-chapter',
        'romance-chapter',
        'teaser',
        'tv-act',
      ])
      expect(of('scene')).toEqual([
        'act-out',
        'case-study',
        'cold-open',
        'confession',
        'entrance-and-exit',
        'epilogue',
        'exercise',
        'first-contact',
        'first-kiss',
        'first-night',
        'grand-gesture',
        'how-to-section',
        'interview',
        'key-points',
        'letter',
        'meet-cute',
        'questioning',
        'reaction',
        'reflection',
        'scene-from-memory',
        'scene-from-the-record',
        'section-with-sources',
        'side-by-side',
        'tag',
        'the-accusation',
        'the-argument',
        'the-attack',
        'the-bargain',
        'the-battle',
        'the-betrayal',
        'the-body',
        'the-call',
        'the-chase',
        'the-clock',
        'the-clue',
        'the-context',
        'the-cost-of-technology',
        'the-discovery',
        'the-document',
        'the-dread',
        'the-everyday-future',
        'the-fight',
        'the-first-wrong-thing',
        'the-monster-seen',
        'the-price-of-magic',
        'the-price-paid',
        'the-real-event',
        'the-red-herring',
        'the-return',
        'the-reunion',
        'the-reveal',
        'the-showdown',
        'the-threshold',
        'the-twist',
        'the-warning',
      ])
      expect(of('entry')).toEqual([
        'antagonist',
        'best-friend',
        'character-interview',
        'clue',
        'couple',
        'detective',
        'goal-motivation-conflict',
        'lead',
        'lead-golden-retriever',
        'lead-grumpy',
        'lead-ice-cold',
        'lead-overachiever',
        'lead-protector',
        'lead-rogue',
        'lead-sunshine',
        'lead-wallflower',
        'love-interest',
        'meddling-family',
        'mentor',
        'place',
        'rival',
        'rival-suitor',
        'romance-lead',
        'source',
        'subject',
        'suspect',
        'the-audience',
        'the-child',
        'the-ex',
        'victim',
        'voice-sheet',
        'witness',
      ])
      expect(of('note')).toEqual([
        'before-after',
        'crime-timeline',
        'essay-thesis',
        'interview-notes',
        'loose-ends',
        'outside-plot',
        'period',
        'premise',
        'quest',
        'research-log',
        'the-arrangement',
        'the-crime',
        'the-past',
        'the-rules',
        'the-secret',
        'the-stakes',
        'the-threat',
        'the-town',
        'threat-rules',
        'ticking-clock',
        'tropes',
        'what-if',
      ])
      for (const t of all) expect(t.language).toBe(lang)
      // Every structure a built-in names exists, and so does every template it names.
      const ids = builtinStructures(lang).map((s) => s.id)
      for (const t of all.filter((x): x is typeof x & BookTemplate => x.kind === 'book')) {
        if (t.structure) expect(ids).toContain(t.structure)
        if (t.sceneStructure) expect(ids).toContain(t.sceneStructure)
        const has = (kind: string, id?: string) =>
          !id || [...t.templates, ...all].some((x) => x.kind === kind && x.id === id)
        const cast = [
          ...(t.binder?.cast ?? []),
          ...t.ask.flatMap((q) => q.choices.flatMap((c) => c.cast ?? [])),
        ]
        for (const c of cast) expect(has('entry', c.template), `${t.id}: ${c.template}`).toBe(true)
        const notes = [
          ...(t.binder?.notes ?? []),
          ...t.ask.flatMap((q) => q.choices.flatMap((c) => c.notes ?? [])),
        ]
        for (const n of notes) expect(has('note', n.template), `${t.id}: ${n.template}`).toBe(true)
        // Its cards' scene templates, and the archetypes its answers swap in, exist; so do the
        // bases those vary.
        const beats = [...t.beats, ...t.ask.flatMap((q) => q.choices.flatMap((c) => c.beats ?? []))]
        for (const b of beats) expect(has('scene', b.template), `${t.id}: ${b.template}`).toBe(true)
        for (const q of t.ask)
          for (const c of q.choices)
            for (const id of Object.values(c.variant ?? {})) {
              expect(has('entry', id), `${t.id}: ${id}`).toBe(true)
              const base = all.find((x) => x.kind === 'entry' && x.id === id) as EntryTemplate
              expect(has('entry', base.base), `${id}: ${base.base}`).toBe(true)
            }
        // A choice's points of view, a card's and its lanes are the template's: cast slots it makes.
        const slots = cast.map((c) => c.slot)
        for (const q of t.ask)
          for (const c of q.choices) for (const s of c.pov ?? []) expect(slots).toContain(s)
        for (const b of beats) {
          if (b.pov) expect(slots, `${t.id}: ${b.id}`).toContain(b.pov)
          if (b.lane)
            expect(
              t.lanes.map((l) => l.id),
              `${t.id}: ${b.id}`,
            ).toContain(b.lane)
        }
        // Every structure beat a card guides is one of the structure's, in the template's language.
        const book = templateStructures(t, lang).book
        for (const b of beats)
          if (b.beat)
            expect(
              book?.beats.map((x) => x.name),
              `${t.id} (${lang})`,
            ).toContain(b.beat)
        // Text and name answers go to a slot the template makes.
        for (const q of t.ask)
          if (q.into?.startsWith('cast.'))
            expect(slots, `${t.id}: ${q.id}`).toContain(q.into.split('.').slice(0, 2).join('.'))
          else if (q.into)
            expect(
              notes.map((n) => n.slot),
              `${t.id}: ${q.id}`,
            ).toContain(q.into)
      }
    }
  })

  it('takes a plugin’s listed templates, and merges with the project’s first', async () => {
    const files = {
      'templates/letter.md': '---\ntemplate: scene\nname: Noir letter\n---\n\n> Who lies?\n',
      'templates/casebook/template.md': '---\ntemplate: book\nname: Noir casebook\n---\n',
      'other/skip.md': '---\ntemplate: scene\nname: Not listed\n---\n',
    }
    const p = pluginTemplates(
      files,
      ['templates/letter.md', 'templates/casebook/'],
      { id: 'com.example.noir', name: 'Noir kit' },
      'en',
    )
    expect(p.map((t) => `${t.kind}:${t.id}:${t.name}`)).toEqual([
      'book:casebook:Noir casebook',
      'scene:letter:Noir letter',
    ])
    const v = await newBook()
    await v.fs.mkdir('Templates/Scenes')
    await v.fs.write(
      'Templates/Scenes/letter.md',
      '---\ntemplate: scene\nname: My letter\n---\n\n> Dear who?\n',
    )
    const mine = await ownTemplates(v.fs, 'en')
    const merged = mergeTemplates(mine, p, builtinTemplates('en'))
    expect(merged.find((t) => t.kind === 'scene' && t.id === 'letter')?.name).toBe('My letter')
    expect(merged.filter((t) => t.kind === 'book').map((t) => t.id)).toContain('casebook')
  })
})

/** The built-in files under a folder, by path inside it. */
function BUILTIN_TEMPLATE_FILES_IN(dir: string): Record<string, string> {
  return Object.fromEntries(
    Object.entries(BUILTIN_TEMPLATE_FILES)
      .filter(([p]) => p.startsWith(`${dir}/`))
      .map(([p, t]) => [p.slice(dir.length + 1), t]),
  )
}

describe('starting a book from a template', () => {
  it('sets the structures and target, and starts with the structure only', async () => {
    const v = await newBook()
    const t = builtin('book', 'novel') as BookTemplate
    await applyBookTemplate(v, {
      template: t,
      book: cat,
      scene: gco,
      target: 90000,
      start: 'structure',
      starter,
    })
    expect(v.project.structure).toBe('save-the-cat')
    expect(v.project.scene_structure).toBe('goal-conflict-outcome')
    expect(v.project.goals?.target).toBe(90000)
    expect(await v.fs.exists('.shiro/structures/save-the-cat.md')).toBe(true)
    expect(v.scenes().map((s) => s.title)).toEqual(['Scene 1'])
  })

  it('starts with chapters for the length, each beat opening the chapter where it falls', async () => {
    const v = await newBook()
    await applyBookTemplate(v, {
      template: builtin('book', 'novel') as BookTemplate,
      book: cat,
      scene: null,
      target: 90000,
      start: 'chapters',
      starter,
    })
    // A novel of no genre has no parts: its acts stay on the Structure board.
    expect(v.outline().parts).toHaveLength(0)
    // 90,000 words over chapters of about 3,500: 26 of them, Shiro's to number.
    const chapters = v.outline().chapters
    expect(chapters).toHaveLength(26)
    expect(chapters.map((c) => c.title)).toEqual(chapters.map((_, i) => `Chapter ${i + 1}`))
    expect(chapters.every((c) => v.autoNamed(c) && c.meta.auto === true)).toBe(true)
    // Two scenes in each, numbered in their chapter as a novel names new scenes.
    expect(chapters.every((c) => c.children.map((s) => s.title).join() === '1,2')).toBe(true)
    expect(v.scenes().every((s) => s.meta.auto_title === 'number')).toBe(true)
    const scenes = v.scenes()
    expect(scenes).toHaveLength(52)
    // Every beat once, on the first scene of a chapter, in order.
    const carried = scenes.flatMap((s) => structureBeatsOf(s))
    expect(carried).toEqual(cat.beats.map((b) => b.name))
    const catalyst = scenes.find((s) => structureBeatsOf(s)[0] === 'Catalyst')!
    expect(catalyst.title).toBe('1')
    expect(catalyst.meta.slot).toBe('beat.catalyst')
    // Catalyst at 10% falls in the third chapter of 26, but the three beats before it (0%, 1%
    // and 5%) each open a chapter of their own first: it opens the fourth.
    expect(v.chapterOf(catalyst.id)!.title).toBe('Chapter 4')
    // The beat's text is a prompt, never the writer's description.
    expect(scenes.every((s) => !s.meta.synopsis)).toBe(true)
    expect(beatTextOf(catalyst, cat)).toBe(cat.beats.find((b) => b.name === 'Catalyst')!.text)
    expect(v.project.scene_structure).toBeUndefined()
    // No text: every scene is empty.
    expect(scenes.every((s) => s.words === 0)).toBe(true)
  })

  it('makes the acts parts of the book in a genre whose books have them, named as Shiro names parts', async () => {
    const v = await Vault.create(new MemoryFs(), {
      title: 'Ember Road',
      book: { genre: 'fantasy', fiction: true, shape: 'book', format: 'prose' },
      language: 'en',
    })
    const hj = builtinStructures('en').find((s) => s.id === 'heros-journey') as BookStructure
    await applyBookTemplate(v, {
      template: builtin('book', 'fantasy') as BookTemplate,
      book: hj,
      scene: null,
      target: 110000,
      start: 'chapters',
      starter,
      available: builtinTemplates('en').filter((x) => x.kind !== 'book') as TextTemplate[],
    })
    const parts = v.outline().parts
    expect(parts.map((p) => p.node.title)).toEqual(['Part 1', 'Part 2', 'Part 3'])
    expect(parts.every((p) => p.node.meta.part === true && v.autoNamed(p.node))).toBe(true)
    // Fantasy chapters run about 4,000 words: 110,000 words is 28 of them, numbered through.
    expect(v.outline().chapters).toHaveLength(28)
    expect(parts[1]!.chapters[0]!.title).toBe(`Chapter ${parts[0]!.chapters.length + 1}`)
  })

  it('reads a template that still turns on the retired Romance extension, quietly', () => {
    const r = parseBookTemplate(
      {
        'template.md':
          '---\ntemplate: book\nname: Mine\ngenre: romance\nextensions: [people, romance]\n---\n',
      },
      'mine',
    )
    expect(r.problems).toEqual([])
    expect(r.template!.extensions).toEqual(['people'])
  })

  // Every book template, every answer, in both languages: slow on a busy machine.
  it('has every entry a book template makes, with any answer, in a kind the book shows', async () => {
    for (const lang of ['en', 'fr'] as const) {
      const all = builtinTemplates(lang)
      for (const t of all.filter((x) => x.kind === 'book') as BookTemplate[]) {
        // A choice by its place, a line of text, or three tropes from the pick on.
        const answers = (pick: number) =>
          Object.fromEntries(
            t.ask.map((q) => [
              q.id,
              q.type === 'text' || q.type === 'name'
                ? `Probe ${q.id}`
                : q.type === 'tropes'
                  ? q.choices
                      .slice(pick * 3, pick * 3 + 3)
                      .map((c) => c.id)
                      .join(',')
                  : q.choices[pick % q.choices.length]!.id,
            ]),
          )
        for (const pick of [0, 1, 2]) {
          const v = await Vault.create(new MemoryFs(), {
            title: 'Probe',
            book: { genre: t.genre, fiction: t.fiction, shape: t.shape, format: 'prose' },
            language: lang,
          })
          await applyBookTemplate(v, {
            template: t,
            book: templateStructures(t, lang).book,
            scene: null,
            target: null,
            start: t.start,
            starter,
            available: all.filter((x) => x.kind !== 'book') as TextTemplate[],
            answers: answers(pick),
          })
          const world = await World.open(v.fs, t.fiction ? 'World' : 'Research')
          const shown = kindsOn(v.project)
          for (const e of world.list())
            expect(shown, `${t.id} (${lang}): ${e.name} is a ${e.kind}`).toContain(e.kind)
        }
      }
    }
  }, 90_000) // ~1 s alone, over 20 s while every package's tests run at once (pnpm check, pnpm ship)

  it('turns on invented languages when a fantasy’s writer wants some', async () => {
    const fantasy = builtin('book', 'fantasy') as BookTemplate
    expect(templateExtensions(fantasy)).not.toContain('languages')
    expect(templateExtensions(fantasy, { languages: 'some' })).toContain('languages')
    const v = await Vault.create(new MemoryFs(), {
      title: 'Ember Road',
      book: { genre: 'fantasy', fiction: true, shape: 'book', format: 'prose' },
      language: 'en',
      start: true,
      starter,
      setup: { answers: { languages: 'some' } },
    })
    expect(v.project.extensions).toEqual(['people', 'places', 'timeline', 'lore', 'languages'])
  })

  it('makes a mystery’s first clue a secret: who sees it, and when', async () => {
    const clue = builtin('entry', 'clue') as EntryTemplate
    expect(clue.entryKind).toBe('secret')
  })

  it('says for every genre whether its books come in parts', () => {
    const withParts = GENRES.filter((g) => g.parts).map((g) => g.id)
    expect(withParts).toEqual([
      'fantasy',
      'science-fiction',
      'historical',
      'literary',
      'memoir',
      'narrative',
      'feature-film',
    ])
  })

  it('starts a script genre as a script, its target the usual pages', () => {
    for (const id of ['feature-film', 'tv-hour', 'half-hour', 'one-act-play', 'full-length-play']) {
      const g = GENRES.find((x) => x.id === id)!
      expect(g.format).toMatch(/screenplay|stage-play/)
      expect(g.target).toBeCloseTo(g.pages! * 200, -3)
      expect(genreTemplate({ fiction: true, genre: id, shape: 'book' }, 'fr')?.id).toBe(id)
    }
  })

  it('lays the beats out over the book’s chapters', () => {
    const rtb = builtinStructures('en').find((s) => s.id === 'romancing-the-beat') as BookStructure
    const o = beatOutline(rtb, { target: 80000, chapterWords: 3000 })
    expect(o.chapters).toHaveLength(27)
    const at = o.chapters.flatMap((c, i) => (c.beats[0] ? [[i + 1, c.beats[0].name]] : []))
    expect(at).toEqual([
      [1, 'Introduce lead one'],
      [2, 'Introduce lead two'],
      [3, 'Meet cute'],
      [5, 'No way'],
      [7, 'Adhesion'],
      [8, 'No way, again'],
      [9, 'Inkling of desire'],
      [10, 'Deepening desire'],
      [12, 'Maybe this could work'],
      [14, 'Midpoint of love'],
      [17, 'Inkling of doubt'],
      [18, 'Deepening doubt'],
      [19, 'Retreat'],
      [20, 'Shields up'],
      [21, 'Break-up'],
      [22, 'Dark night'],
      [23, 'Wake up'],
      [25, 'Grand gesture'],
      [27, 'Whole-hearted'],
    ])
    // Adhesion opens Falling in love; the parts never go back.
    expect(o.parts[o.chapters[6]!.part!]!.name).toBe('Falling in love')
    expect(o.parts[o.chapters[5]!.part!]!.name).toBe('Setup')
    const parts = o.chapters.map((c) => c.part!)
    expect(parts).toEqual([...parts].sort((a, b) => a - b))
    // Too short for its beats: one chapter per beat, still in order.
    const short = beatOutline(rtb, { target: 10000, chapterWords: 3000 })
    expect(short.chapters.map((c) => c.beats[0]?.name)).toEqual(rtb.beats.map((b) => b.name))
    // No target: one chapter per beat.
    expect(beatOutline(rtb, { target: null, chapterWords: 3000 }).chapters).toHaveLength(19)
    // A genre with no parts: the same chapters, in none.
    const flat = beatOutline(rtb, { target: 80000, chapterWords: 3000, parts: false })
    expect(flat.parts).toEqual([])
    expect(flat.chapters.every((c) => c.part === null)).toBe(true)
    expect(flat.chapters.map((c) => c.beats[0]?.name)).toEqual(
      o.chapters.map((c) => c.beats[0]?.name),
    )
  })

  it('says how big the outline will be without making the book', () => {
    const romance = builtin('book', 'romance') as BookTemplate
    const rtb = builtinStructures('en').find((s) => s.id === 'romancing-the-beat') as BookStructure
    expect(outlineSize(romance, { book: rtb, target: null, start: 'chapters' })).toEqual({
      chapters: 27,
      scenes: 54,
      beats: true,
    })
    expect(outlineSize(romance, { book: rtb, target: 80000, start: 'structure' })).toEqual({
      chapters: 1,
      scenes: 1,
      beats: false,
    })
    const thesis = builtin('book', 'thesis') as BookTemplate
    expect(outlineSize(thesis, { book: null, target: null, start: thesis.start })).toEqual({
      chapters: 6,
      scenes: 11,
      beats: false,
    })
  })

  it('numbers a collection’s stories as Shiro names them', async () => {
    const v = await Vault.create(new MemoryFs(), {
      title: 'Small Hours',
      type: 'short-stories',
      language: 'en',
    })
    const t = builtin('book', 'short-stories') as BookTemplate
    await applyBookTemplate(v, {
      template: t,
      book: null,
      scene: null,
      target: t.target,
      start: 'chapters',
      starter,
    })
    const stories = v.outline().chapters
    expect(stories.map((c) => c.title)).toEqual(['Story 1', 'Story 2', 'Story 3'])
    expect(stories.every((c) => c.meta.auto === true)).toBe(true)
  })

  it('takes the structures chosen on the sheet, none included, over the genre’s', async () => {
    const v = await Vault.create(new MemoryFs(), {
      title: 'Ember Road',
      book: { genre: 'romance', fiction: true, shape: 'book', format: 'prose' },
      language: 'en',
      start: true,
    })
    expect(v.project.structure).toBe('romancing-the-beat')
    await applyBookTemplate(v, {
      template: builtin('book', 'romance') as BookTemplate,
      book: null,
      scene: null,
      target: null,
      start: 'chapters',
      starter,
    })
    expect(v.project.structure).toBeUndefined()
    expect(v.project.scene_structure).toBeUndefined()
    expect(v.scenes().map((s) => s.title)).toEqual(['Scene 1'])
  })

  it('creates a binder, notes from note templates, statuses and kinds', async () => {
    const v = await Vault.create(new MemoryFs(), {
      title: 'Tidal commons',
      type: 'non-fiction',
      language: 'en',
    })
    const t = builtin('book', 'thesis') as BookTemplate
    await applyBookTemplate(v, {
      template: t,
      book: null,
      scene: null,
      target: t.target,
      start: t.start,
      starter,
      available: builtinTemplates('en').filter((x) => x.kind !== 'book') as TextTemplate[],
    })
    expect(v.manuscript.children.map((c) => c.title)).toEqual([
      'Introduction',
      'Literature review',
      'Method',
      'Findings',
      'Discussion',
      'Conclusion',
    ])
    expect(v.scenes()[0]!.meta.synopsis).toBe('What does the thesis ask, and why does it matter?')
    expect(v.project.statuses?.[2]).toBe('With supervisor')
    expect(v.project.extensions).toEqual(['people', 'sources', 'ideas'])
    const log = v.notes.children[0]!
    expect(log.title).toBe('Supervision log')
    expect(promptsIn(v.bodyOf(log.id))).toContain('What are you trying to find out?')
    // Its four headings count; its prompts do not.
    expect(log.words).toBe(8)
  })

  it('fills a how-to section from the scene template a binder names', async () => {
    const v = await Vault.create(new MemoryFs(), {
      title: 'Fix',
      type: 'non-fiction',
      language: 'en',
    })
    const t = builtin('book', 'how-to-book') as BookTemplate
    await applyBookTemplate(v, {
      template: t,
      book: null,
      scene: null,
      target: null,
      start: 'structure',
      starter,
      available: builtinTemplates('en').filter((x) => x.kind === 'scene') as TextTemplate[],
    })
    const first = v.scenes().find((s) => s.title === 'First task')!
    expect(v.bodyOf(first.id)).toContain('## What you will need')
    expect(tipsOf(first.meta)[0]?.text).toBe('What does the reader need before they start?')
    expect(promptsIn(v.bodyOf(first.id))).toEqual([])
  })

  it('makes the starter cast, its notes with their slots, and takes turns for two points of view', async () => {
    const v = await newBook()
    const t = builtin('book', 'romance') as BookTemplate
    const rtb = builtinStructures('en').find((s) => s.id === 'romancing-the-beat') as BookStructure
    await applyBookTemplate(v, {
      template: t,
      book: rtb,
      scene: null,
      target: t.target,
      start: 'chapters',
      starter,
      available: builtinTemplates('en').filter((x) => x.kind !== 'book') as TextTemplate[],
      answers: { pov: 'two' },
    })
    const w = await World.open(v.fs, 'World')
    const lead = w.list().find((e) => e.name === 'Lead 1')!
    expect(lead.data.slot).toBe('cast.lead-1')
    expect((lead.data.prompts as Record<string, string>).wants).toBe(
      'What do they want, at the start?',
    )
    expect(w.list().find((e) => e.name === 'Lead 2')!.data.wound).toBe('')
    expect(v.project.cast).toEqual([
      { entry: 'Lead 1', role: 'lead' },
      { entry: 'Lead 2', role: 'lead' },
      { entry: 'Lead 1’s best friend', role: 'supporting' },
    ])
    // Chapters take turns: Lead 1, Lead 2, Lead 1…, both scenes of a chapter with the same lead.
    const povs = v.outline().chapters.map((c) => c.children.map((s) => s.meta.pov))
    expect(povs.slice(0, 3)).toEqual([
      ['Lead 1', 'Lead 1'],
      ['Lead 2', 'Lead 2'],
      ['Lead 1', 'Lead 1'],
    ])
    // Romance chapters run about 3,000 words: 80,000 words is 27 of them, straight in the book:
    // a romance has no parts, its acts stay on the Structure board.
    expect(v.outline().chapters).toHaveLength(27)
    expect(v.outline().parts).toHaveLength(0)
    expect(v.manuscript.children.map((c) => c.title)).toEqual(
      v.outline().chapters.map((_, i) => `Chapter ${i + 1}`),
    )
    expect(v.notes.children.map((n) => [n.title, n.meta.slot])).toEqual([
      ['Premise', 'note.premise'],
      ['The outside plot', 'note.outside-plot'],
      ['Tropes', 'note.tropes'],
    ])
    expect(v.project.template).toBe('romance')
    // No text anywhere: only prompts.
    expect(v.scenes().every((s) => s.words === 0)).toBe(true)
  })

  it('gives every book template its own labels, in both languages', () => {
    for (const lang of ['en', 'fr'] as const) {
      const books = builtinTemplates(lang).filter((t) => t.kind === 'book') as BookTemplate[]
      expect(books.length).toBeGreaterThan(10)
      for (const k of books) expect(k.labels?.length, `${k.id} (${lang})`).toBeGreaterThan(1)
    }
    const fr = builtinTemplates('fr').find((t) => t.id === 'novel') as BookTemplate
    expect(fr.labels?.map((l) => l.name)).toEqual([
      'Intrigue principale',
      'Intrigue secondaire',
      'Tournant',
    ])
  })

  it('asks its questions: more suspects, a dual timeline', async () => {
    const mystery = builtin('book', 'mystery') as BookTemplate
    const choices = mystery.ask.filter((q) => q.type === 'choice')
    expect(choices.map((q) => [q.id, q.default])).toEqual([
      ['suspects', 'three'],
      ['second-crime', 'none'],
      ['pov', 'one'],
    ])
    const plan = resolvedPlan(mystery, { suspects: 'five' })
    expect(plan.cast.filter((c) => c.template === 'suspect')).toHaveLength(5)
    const literary = builtin('book', 'literary-novel') as BookTemplate
    const dual = resolvedPlan(literary, { timeline: 'dual' })
    expect(dual.alternate).toEqual(['Then', 'Now'])
    // The template's own labels first, then the ones the answers add.
    expect(dual.labels.map((l) => l.name)).toEqual([
      'Turning point',
      'Reflection',
      'Motif',
      'Then',
      'Now',
    ])
    expect(parseQuestions([{ id: 'x', question: 'Q', choices: [{ id: 'a' }] }], [])).toEqual([])
  })

  it('names the scene structure in every scene, its slots no text, when the writer starts with every scene', async () => {
    const v = await newBook()
    await applyBookTemplate(v, {
      template: builtin('book', 'novel') as BookTemplate,
      book: cat,
      scene: gco,
      target: null,
      start: 'scenes',
      starter,
    })
    const first = v.scenes()[0]!
    // The structure's slots are the plan's beats (docs/templates/README.md, “The scene's plan”).
    expect(sceneStructureId(v, first)).toBe(gco.id)
    expect(promptsIn(v.bodyOf(first.id))).toEqual([])
    expect(first.words).toBe(0)
  })

  it('previews the book without writing it anywhere', async () => {
    const t = builtin('book', 'mystery') as BookTemplate
    const p = await previewBookTemplate({
      template: t,
      book: builtinStructures('en').find((s) => s.id === t.structure) as BookStructure,
      scene: gco,
      target: t.target,
      start: 'chapters',
      starter,
      available: builtinTemplates('en').filter((x) => x.kind !== 'book') as TextTemplate[],
      title: 'Low Water',
      language: 'en',
    })
    expect(p.cast.map((c) => c.name)).toContain('Detective')
    expect(p.cast.find((c) => c.name === 'Suspect 1')!.prompts[0]).toBe(
      'Why might they have done it?',
    )
    expect(p.notes).toEqual(['Premise', 'The crime as it happened', 'Timeline of the crime'])
    expect(p.labels.map((l) => l.name)).toContain('Red herring')
    expect(p.scenes).toBeGreaterThan(5)
  })

  it('adds from a template to a book that exists, once, and never touches its text', async () => {
    const v = await newBook()
    await applyBookTemplate(v, {
      template: builtin('book', 'novel') as BookTemplate,
      book: cat,
      scene: null,
      target: null,
      start: 'structure',
      starter,
    })
    const s = v.scenes()[0]!
    await v.saveScene(s.id, 'It was raining on the ferry.')
    const mystery = builtin('book', 'mystery') as BookTemplate
    const available = builtinTemplates('en').filter((x) => x.kind !== 'book') as TextTemplate[]
    const before = await templateAdditions(v, mystery)
    // Its own structure stays: the book has one.
    expect(before.structure).toBeNull()
    expect(before.notes.map((n) => n.title)).toEqual([
      'The crime as it happened',
      'Timeline of the crime',
    ])
    await addFromTemplate(v, { template: mystery, available })
    expect(v.bodyOf(s.id)).toContain('raining on the ferry')
    expect(v.project.structure).toBe('save-the-cat')
    const w = await World.open(v.fs, 'World')
    expect(w.list().some((e) => e.name === 'Detective')).toBe(true)
    // A second time adds nothing.
    const again = await templateAdditions(v, mystery)
    expect(again.cast).toEqual([])
    expect(again.notes).toEqual([])
    expect(again.labels).toEqual([])
  })

  it('copies the templates a book template carries into the project', async () => {
    const r = parseBookTemplate(
      {
        'template.md': '---\ntemplate: book\nname: Noir\n---\n',
        'entries/suspect.md':
          '---\ntemplate: entry\nname: Suspect\nkind: character\nfields:\n  alibi: Where were they?\n---\n',
        'scenes/interrogation.md':
          '---\ntemplate: scene\nname: Interrogation\n---\n\n> Who lies first?\n',
      },
      'noir',
    )
    expect(r.problems).toEqual([])
    const v = await newBook()
    await applyBookTemplate(v, {
      template: r.template!,
      book: null,
      scene: null,
      target: null,
      start: 'structure',
      starter,
    })
    const own = await ownTemplates(v.fs, 'en')
    expect(own.map((t) => `${t.kind}:${t.id}`).sort()).toEqual([
      'entry:suspect',
      'scene:interrogation',
    ])
  })
})

describe('scene, entry and note templates', () => {
  it('gives a scene its prompts and an entry its fields', () => {
    const letter = builtin('scene', 'letter') as TextTemplate
    expect(promptsIn(templateText(letter))[0]).toBe('Who is writing, and to whom?')
    const rival = entryFromTemplate(builtin('entry', 'rival') as EntryTemplate)
    expect(rival.kind).toBe('character')
    expect(rival.data).toMatchObject({
      role: '',
      wants: '',
      believes: '',
      secrets: '',
      prompts: { believes: 'Why are they sure they deserve to win?' },
    })
  })
})

describe('a project as a template', () => {
  it('keeps the set-up and never the text', async () => {
    const v = await newBook()
    await applyBookTemplate(v, {
      template: builtin('book', 'novel') as BookTemplate,
      book: cat,
      scene: gco,
      target: 90000,
      start: 'chapters',
      starter,
    })
    const s = v.scenes()[0]!
    await v.saveScene(s.id, 'A secret only the book knows.')
    await v.saveProject({ statuses: ['Idea', 'Done'] })
    await v.fs.mkdir('.shiro/compile')
    await v.fs.write('.shiro/compile/ebook.json', '{"dropCaps":true}')
    const { files, structures } = await bookTemplateFiles(
      v,
      { id: 'my-novel', name: 'My novel' },
      {
        binder: true,
        extensions: true,
        labels: true,
        compile: true,
        structures: true,
        goals: true,
      },
    )
    const all = Object.values(files).join('\n')
    expect(all).not.toContain('A secret')
    expect(all).not.toContain(cat.beats[0]!.text)
    // Shiro's own structures are not copied: the template names them.
    expect(structures).toEqual({})
    const back = parseBookTemplate(files, 'my-novel').template!
    expect(back).toMatchObject({
      name: 'My novel',
      structure: 'save-the-cat',
      sceneStructure: 'goal-conflict-outcome',
      target: 90000,
      statuses: ['Idea', 'Done'],
      compile: { ebook: { dropCaps: true } },
    })
    // The book's chapters, which a novel of no genre has straight in the book.
    expect(back.binder!.folders.map((f) => f.title)).toEqual(
      v.outline().chapters.map((c) => c.title),
    )
    expect(back.binder!.folders[0]!.title).toBe('Chapter 1')
    expect(back.start).toBe('chapters')
    // A second book from it has the same shape.
    const v2 = await newBook()
    await applyBookTemplate(v2, {
      template: back,
      book: cat,
      scene: gco,
      target: back.target,
      start: back.start,
      starter,
    })
    expect(v2.scenes().map((x) => x.title)).toEqual(v.scenes().map((x) => x.title))
    expect(v2.scenes().every((x) => x.words === 0)).toBe(true)
  })
})

describe('Save as template', () => {
  it('writes a scene, note or entry as a template file that reads back', async () => {
    const { templateId, templateSource } = await import('../src')
    expect(templateId('Anne’s Letter (draft)')).toBe('anne-s-letter-draft')
    const scene = templateSource({
      kind: 'scene',
      name: 'Letter',
      body: '## Dear\n\nShe wrote it.\n\n%%? How does she sign it?%%\n',
    })
    const s = parseItemTemplate(scene, 'letter').template as TextTemplate
    expect(s.body).toBe('## Dear\n\n> She wrote it.\n\n> How does she sign it?')
    const entry = templateSource({
      kind: 'entry',
      name: 'Rival',
      entryKind: 'character',
      data: {
        id: 'x',
        type: 'character',
        role: 'Neighbour',
        wants: '',
        prompts: { wants: 'What?' },
      },
      body: 'Grew up on the farm.',
    })
    const e = parseItemTemplate(entry, 'rival').template as EntryTemplate
    expect(e.fields).toEqual([
      { key: 'role', prompt: '' },
      { key: 'wants', prompt: 'What?' },
    ])
    expect(entry).not.toContain('Neighbour')
  })
})

describe('a series’ next book', () => {
  const words = {
    name: 'Next book in The Tides',
    description: 'Set up like this book.',
    question: 'Who comes back?',
    leads: 'The leads',
    everyone: 'Everyone',
    nobody: 'No one',
    note: 'Where we left them',
    prompts: ['What must a reader remember from the last book?'],
    person: 'Where is {name} now?',
  }

  it('carries the set-up, asks who comes back and never makes new entries for them', async () => {
    const v = await Vault.create(new MemoryFs(), {
      title: 'Low Water',
      type: 'novel',
      language: 'en',
    })
    await v.saveProject({
      structure: 'save-the-cat',
      labels: [{ name: 'Clue', color: 'moss' }],
      cast: [
        { entry: 'Anne', role: 'lead' },
        { entry: 'Yann', role: 'supporting' },
      ],
    })
    const t = await nextBookTemplate(v, words)
    expect(t.structure).toBe('save-the-cat')
    expect(t.start).toBe('chapters')
    expect(t.ask[0]!.choices.map((c) => c.id)).toEqual(['leads', 'everyone', 'nobody'])
    expect(t.ask[0]!.default).toBe('leads')

    const next = await Vault.create(new MemoryFs(), {
      title: 'High Water',
      type: 'novel',
      language: 'en',
    })
    await applyBookTemplate(next, {
      template: t,
      book: null,
      scene: null,
      target: null,
      start: 'structure',
      starter: { chapter: 'Chapter 1', scene: 'Scene 1' },
      answers: { cast: 'everyone' },
    })
    expect(next.project.cast).toEqual([
      { entry: 'Anne', role: 'lead' },
      { entry: 'Yann', role: 'supporting' },
    ])
    expect(next.project.labels).toEqual([{ name: 'Clue', color: 'moss' }])
    const world = await World.open(next.fs, 'World')
    expect(world.list()).toEqual([])
    const note = next.notes.children.find((n) => n.title === 'Where we left them')!
    expect(promptsIn(next.bodyOf(note.id))).toContain('Where is Yann now?')
  })
})

describe('a project saved as a template, with prompts and cast slots', () => {
  it('keeps synopses as prompts, the cast as empty slots by role, and asks the points of view', async () => {
    const v = await Vault.create(new MemoryFs(), {
      title: 'Low Water',
      type: 'novel',
      language: 'en',
    })
    const ch = await v.createFolder(v.manuscript.id, 'The flats')
    const sc = await v.createScene(ch.id, 'Salt', undefined, 'The flats ran white.')
    await v.updateMeta(sc.id, { synopsis: 'Anne finds the boat.' })
    const world = await World.open(v.fs, 'World')
    await world.create('character', 'Anne', {})
    await world.create('character', 'Yann', {})
    await world.create('place', 'The marsh', {})
    await v.saveProject({
      cast: [
        { entry: 'Anne', role: 'lead' },
        { entry: 'Yann', role: 'lead' },
      ],
    })
    const words = {
      role: {
        lead: 'Lead {n}',
        supporting: 'Supporting {n}',
        mentioned: 'Mentioned {n}',
        new: 'New {n}',
      },
      pov: { question: 'Points of view', one: 'One', turns: 'The leads in turn' },
    }
    const { files } = await bookTemplateFiles(
      v,
      { id: 'tide', name: 'Tide' },
      {
        binder: true,
        extensions: false,
        labels: false,
        compile: false,
        structures: false,
        synopses: true,
        cast: true,
        pov: true,
      },
      words,
    )
    // The synopsis names the lead by slot, so the next book's lead takes it
    // (docs/templates/README.md, “Save project as template”).
    expect(files['binder.yaml']).toContain('synopsis: "{{cast.lead-1}} finds the boat."')
    expect(files['binder.yaml']).not.toContain('Anne,')
    const t = parseBookTemplate(files, 'tide').template!
    expect(t.binder!.cast.map((c) => c.name)).toEqual(['Lead 1', 'Lead 2'])
    expect(t.ask[0]!.choices[1]!.pov).toEqual(['cast.lead-1', 'cast.lead-2'])

    const next = await Vault.create(new MemoryFs(), {
      title: 'High Water',
      type: 'novel',
      language: 'en',
    })
    await applyBookTemplate(next, {
      template: t,
      book: null,
      scene: null,
      target: null,
      start: 'chapters',
      starter: { chapter: 'Chapter 1', scene: 'Scene 1' },
      answers: { pov: 'turns' },
    })
    const salt = next.scenes()[0]!
    expect(salt.meta.synopsis).toBe('Lead 1 finds the boat.')
    expect(salt.meta.pov).toBe('Lead 1')
    expect(next.bodyOf(salt.id)).not.toContain('flats ran white')
  })
})

describe('variables in a scene made later', () => {
  const romanceBook = async (answers: Record<string, string>) => {
    const v = await newBook()
    const t = builtin('book', 'romance') as BookTemplate
    await applyBookTemplate(v, {
      template: t,
      book: builtinStructures('en').find((s) => s.id === 'romancing-the-beat') as BookStructure,
      scene: null,
      target: t.target,
      start: 'chapters',
      starter,
      available: builtinTemplates('en').filter((x) => x.kind !== 'book') as TextTemplate[],
      answers,
    })
    return v
  }
  const letter = builtin('scene', 'letter') as TextTemplate
  const whose = { ...letter, body: 'Whose: {{pov}}. What: {{synopsis}}.' }

  it('keeps the turns the answers chose, by slot', async () => {
    const v = await romanceBook({ pov: 'two' })
    expect(povTurnsOf(v.project)).toEqual(['cast.lead-1', 'cast.lead-2'])
    expect(povTurnsOf((await newBook()).project)).toEqual([])
  })

  it('reads the cast by slot as it is named now, and nothing in a blank book', async () => {
    const v = await romanceBook({ pov: 'two' })
    const w = await World.open(v.fs, 'World')
    await w.rename(w.list().find((e) => e.data.slot === 'cast.lead-1')!.id, 'Nell')
    const cast = await castBySlot(v, w)
    expect(cast.get('cast.lead-1')).toBe('Nell')
    expect(cast.get('cast.lead-2')).toBe('Lead 2')
    expect((await castBySlot(await newBook())).size).toBe(0)
  })

  it('gives a new scene its chapter’s point of view, and an empty chapter the next turn', async () => {
    const v = await romanceBook({ pov: 'two' })
    const [one, two] = v.outline().chapters
    expect(templateText(whose, await newSceneVariables(v, one!.id))).toBe(
      'Whose: Lead 1. What: .\n',
    )
    expect((await newSceneVariables(v, two!.id)).values.pov).toBe('Lead 2')
    // An empty chapter after the first: the next lead, under the name they have now.
    const w = await World.open(v.fs, 'World')
    await w.rename(w.list().find((e) => e.data.slot === 'cast.lead-2')!.id, 'Theo')
    const empty = await v.createFolder(v.manuscript.id, 'Interlude', 1)
    expect((await newSceneVariables(v, empty.id, { world: w })).values.pov).toBe('Theo')
    // A lead renamed whose scenes keep the old name: the turn the chapter's place gives.
    await w.rename(w.list().find((e) => e.data.slot === 'cast.lead-1')!.id, 'Nell')
    expect((await newSceneVariables(v, empty.id, { world: w })).values.pov).toBe('Theo')
    // A book with no turns: none.
    const blank = await newBook()
    const chapter = await blank.createFolder(blank.manuscript.id, 'Chapter 1')
    const none = (await newSceneVariables(blank, chapter.id)).values
    expect([none.pov, none.synopsis]).toEqual(['', ''])
  })

  it('fills a template inserted in a scene with the scene’s own', async () => {
    const v = await romanceBook({ pov: 'two' })
    const s = v.outline().chapters[1]!.children[0]!
    await v.updateMeta(s.id, { synopsis: 'They meet at the bakery' })
    expect(templateText(whose, await sceneVariables(v, v.node(s.id)))).toBe(
      'Whose: Lead 2. What: They meet at the bakery.\n',
    )
    expect(templateText(whose, await sceneVariables(v, undefined))).toBe('Whose: . What: .\n')
    // A point of view kept as a link reads as the name.
    await v.updateMeta(s.id, { pov: '[[Mara|she]]' })
    expect((await sceneVariables(v, v.node(s.id))).values.pov).toBe('Mara')
  })
})

describe('setting a book up again', () => {
  it('gives a new card the library scene template it names, as at creation', async () => {
    const t = builtin('book', 'romance') as BookTemplate
    const { book } = templateStructures(t, 'en')
    const available = builtinTemplates('en').filter((x) => x.kind !== 'book') as TextTemplate[]
    const v = await Vault.create(new MemoryFs(), {
      title: 'Sugar Rush',
      book: { genre: 'romance', fiction: true, shape: 'book', format: 'prose' },
      language: 'en',
      start: true,
      starter,
      setup: { answers: { heat: 'closed' } },
    })
    const card = beatCards(t, book, { heat: 'open' }).find((c) => c.id === 'first-night')!
    // The romance has no scenes/ of its own: the card's is the library's, which it carries as a
    // subtemplate since it names it (docs/templates/README.md, “Subtemplates”).
    expect(card.template).toBe('first-night')
    expect(t.templates.find((x) => x.id === 'first-night')?.sources.fr).toBeTruthy()
    await addFromTemplate(v, { template: t, answers: { heat: 'open' }, available, book })
    const made = v.scenes().find((s) => s.meta.slot === 'beat.first-night')!
    expect(tipsOf(made.meta).map((x) => x.text)).toContain('Why tonight, and who asks?')
  })
})

describe('layUnder', () => {
  const F = [
    { level: 2, text: 'What to do' },
    { level: 2, text: 'How to tell it worked' },
    { level: 2, text: 'If it’s too hard' },
  ]
  const GOOD =
    '## What to do\n\nSit.\n\n## How to tell it worked\n\nCalm.\n\n## If it’s too hard\n\nTwo minutes.'
  const writings: Record<string, string> = {
    exact: GOOD,
    colon: GOOD.replace('do\n', 'do:\n'),
    bold: "**What to do**\n\nSit.\n\n**How to tell it worked:**\n\nCalm.\n\n__If it's too hard__\n\nTwo minutes.",
    cased:
      "### What To Do\n\nSit.\n\n# How to Tell It Worked\n\nCalm.\n\n## If It's Too Hard\n\nTwo minutes.",
    runIn:
      '**What to do:** Sit.\n\n**How to tell it worked.** Calm.\n\n**If it’s too hard** Two minutes.',
    repeated:
      '## What to do\n\nSit.\n\n## What to do\n\n## How to tell it worked\n\nCalm.\n\n## How to tell it worked\n\n## If it’s too hard\n\nTwo minutes.',
    tight:
      '## What to do\nSit.\n## How to tell it worked\nCalm.\n## If it’s too hard\nTwo minutes.',
    typography:
      "## What to do\u00a0:\n\nSit.\n\n## How to tell it worked\n\nCalm.\n\n## If it's too hard\n\nTwo minutes.",
  }

  it('reads the frame of a template, with its levels', () => {
    expect(templateFrame('# Title\n\n%%? Why?%%\n\n## Steps\n')).toEqual([
      { level: 1, text: 'Title' },
      { level: 2, text: 'Steps' },
    ])
    expect(templateFrame('## Steps\n\nShe sat.')).toBeNull()
  })

  it('writes each heading as the template does', () => {
    for (const [k, t] of Object.entries(writings)) expect(layUnder(F, t), k).toBe(GOOD)
  })

  it('drops a heading written twice', () => {
    expect(layUnder(F, writings.repeated!)).toBe(GOOD)
  })

  it('puts the first heading over a draft that starts without one', () => {
    expect(
      layUnder(
        F,
        'Sit.\n\n## How to tell it worked\n\nCalm.\n\n## If it’s too hard\n\nTwo minutes.',
      ),
    ).toBe(GOOD)
  })

  it('adds the headings a finished draft left out, none while it is open', () => {
    const t = '## What to do\n\nSit.\n\n## If it’s too hard\n\nTwo minutes.'
    expect(layUnder(F, t)).toBe(
      '## What to do\n\nSit.\n\n## How to tell it worked\n\n## If it’s too hard\n\nTwo minutes.',
    )
    expect(layUnder(F, t, { open: true })).toBe(t)
    expect(layUnder(F, 'Sit.')).toBe(
      '## What to do\n\nSit.\n\n## How to tell it worked\n\n## If it’s too hard',
    )
  })

  it('keeps other headings, and the model’s order', () => {
    expect(layUnder(F, '## What to do\n\nSit.\n\n## Why\n\nBecause.', { open: true })).toBe(
      '## What to do\n\nSit.\n\n## Why\n\nBecause.',
    )
    expect(
      layUnder(F, '## If it’s too hard\n\nTwo.\n\n## What to do\n\nSit.', { open: true }),
    ).toBe('## If it’s too hard\n\nTwo.\n\n## What to do\n\nSit.')
  })

  it('counts the headings the scene already holds', () => {
    expect(
      layUnder(F, 'Go on.\n\n## What to do\n\n## If it’s too hard\n\nTwo.', {
        after: '## What to do\n\nSit.',
        open: true,
      }),
    ).toBe('Go on.\n\n## If it’s too hard\n\nTwo.')
  })

  it('holds a heading back until its line ends, and only grows', () => {
    for (const [k, t] of Object.entries(writings)) {
      let was = ''
      for (let n = 1; n <= t.length; n++) {
        const now = layUnder(F, t.slice(0, n), { open: true })
        expect(now.startsWith(was.trimEnd()), `${k} @${n}`).toBe(true)
        expect(now, `${k} @${n}`).not.toMatch(/\*\*|__|^#{1,6}$/m)
        was = now
      }
      expect(layUnder(F, t).startsWith(was), k).toBe(true)
    }
  })

  it('is the same laid twice', () => {
    for (const t of Object.values(writings)) expect(layUnder(F, layUnder(F, t))).toBe(GOOD)
  })
})
