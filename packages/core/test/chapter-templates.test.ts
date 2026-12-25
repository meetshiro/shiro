import { describe, expect, it } from 'vitest'
import {
  applyBookTemplate,
  builtinTemplates,
  castBySlot,
  chapterKeeps,
  chapterTemplateSource,
  clearTemplateDefault,
  createChapterFromTemplate,
  createDefaultChapter,
  defaultChapterTemplate,
  fieldsOf,
  MemoryFs,
  ownTemplates,
  parseBookTemplate,
  parseItemTemplate,
  removeOwnTemplate,
  setFolderTemplate,
  setTemplateDefault,
  startPart,
  takeTemplate,
  templateDefaultsOf,
  templateGroups,
  Vault,
  type ChapterTemplate,
  type ItemTemplate,
} from '../src'
import { tipText } from './fixtures/save-template'
import { harbour, HARBOUR } from './fixtures/subtemplates'

// Chapter templates (docs/templates/README.md, “Chapter templates”), on the tests' own small book
// template, Harbour: its Harbour chapter has a scene in Lead 1's point of view with a label and a
// synopsis, a scene in Mara's from its Storm scene template with a field value, a Loose ends note,
// and two prompts.

const starter = { chapter: 'Chapter 1', scene: 'Scene 1' }

async function harbourBook(language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en') {
  const v = await Vault.create(new MemoryFs(), {
    title: 'Low Water',
    book: { genre: 'romance', fiction: true, shape: 'book', format: 'prose' },
    language,
  })
  await applyBookTemplate(v, {
    template: harbour(language),
    book: null,
    scene: null,
    target: null,
    start: 'chapters',
    starter,
  })
  return v
}

const blank = () =>
  Vault.create(new MemoryFs(), { title: 'Dry Land', type: 'novel', language: 'en' })

const chapterOf = (own: readonly ItemTemplate[], id = 'harbour-chapter') =>
  own.find((t): t is ChapterTemplate & (typeof own)[number] => t.kind === 'chapter' && t.id === id)!

const item = (text: string, id = 'reveal') => parseItemTemplate(text, id)

describe('a chapter template', () => {
  it('reads its scenes as scene plans, its notes, `for` and its prompts', () => {
    const r = item(HARBOUR['chapters/harbour-chapter.md']!, 'harbour-chapter')
    expect(r.problems).toEqual([])
    const t = r.template as ChapterTemplate
    expect(t).toMatchObject({
      kind: 'chapter',
      name: 'Harbour chapter',
      description: 'Two scenes, one for each of them.',
      for: ['romance'],
    })
    expect(t.scenes).toEqual([
      {
        title: 'Scene 1',
        synopsis: 'Why is {{cast.lead-1}} back?',
        pov: 'cast.lead-1',
        label: 'Harbour',
      },
      {
        title: 'Scene 2',
        template: 'storm',
        pov: 'Mara',
        values: { tension: 3 },
        fieldDefs: [expect.objectContaining({ key: 'tension', type: 'number' })],
      },
    ])
    expect(t.notes).toEqual([
      { title: 'Loose ends', template: 'tide-table', slot: 'note.loose-ends' },
    ])
    expect(t.body).toContain('> What does {{pov}} want from {{chapter}}?')
  })

  it('refuses a variable a chapter does not fill, and badly written scenes', () => {
    const synopsis = item('---\ntemplate: chapter\nname: Reveal\n---\n\n> {{synopsis}}?\n')
    expect(synopsis.problems).toEqual([
      '{{synopsis}} is filled in a new scene only, not in a chapter',
    ])
    const unknown = item(
      '---\ntemplate: chapter\nname: Reveal\nscenes:\n  - { title: "{{weather}}" }\n---\n',
    )
    expect(unknown.problems[0]).toMatch(/^scenes: Only \{\{pov\}\}/)
    const shape = item(
      [
        '---',
        'template: chapter',
        'name: Reveal',
        'scenes: { title: One }',
        'notes:',
        '  - { title: Clue, slot: Not A Slot }',
        '---',
      ].join('\n'),
    )
    expect(shape.problems).toEqual([
      '`scenes` is a list of scenes, each a title or `{ title, template, pov, … }`',
      '"Not A Slot" is not a slot id: lowercase words, - and .',
    ])
    const pov = item(
      '---\ntemplate: chapter\nname: Reveal\nscenes:\n  - { title: One, pov: cast.Lead }\n---\n',
    )
    expect(pov.problems).toEqual([
      'scenes: "One": "pov: cast.Lead" is not a cast slot: lowercase words, - and .',
    ])
  })

  it('is offered in its own two groups, This book and More templates', () => {
    const reveal = {
      ...(item('---\ntemplate: chapter\nname: Reveal\nfor: [mystery]\n---\n')
        .template as ChapterTemplate),
      where: 'builtin' as const,
    }
    const g = templateGroups<ChapterTemplate>([reveal], { kind: 'chapter', genre: 'mystery' })
    expect(g.more.map((t) => t.id)).toEqual(['reveal'])
    expect(templateGroups([reveal], { kind: 'scene', genre: 'mystery' }).more).toEqual([])
  })
})

describe('a book template’s chapters/', () => {
  it('is carried in both languages and resolved, with the templates it names', () => {
    const t = harbour()
    expect(t.subtemplates.chapters).toEqual(['harbour-chapter'])
    const c = t.templates.find((x) => x.kind === 'chapter')!
    expect(c.id).toBe('harbour-chapter')
    expect(c.sources.en).toContain('Harbour chapter')
    expect(c.sources.fr).toContain('Chapitre du port')
    expect(harbour('fr').templates.find((x) => x.kind === 'chapter')!.name).toBe('Chapitre du port')
  })

  it('brings the library’s scene and note templates its chapter names', () => {
    const r = parseBookTemplate(
      {
        'template.md': '---\ntemplate: book\nname: Quay\nsubtemplates: { chapters: [quay] }\n---\n',
        'chapters/quay.md':
          '---\ntemplate: chapter\nname: Quay\nscenes:\n  - { title: A letter, template: letter }\nnotes:\n  - { title: Premise, template: premise }\n---\n',
      },
      'quay',
    )
    expect(r.problems).toEqual([])
    expect(r.template!.subtemplates).toMatchObject({
      chapters: ['quay'],
      scenes: ['letter'],
      notes: ['premise'],
    })
    expect(r.template!.templates.map((x) => `${x.kind}:${x.id}`)).toEqual([
      'chapter:quay',
      'scene:letter',
      'note:premise',
    ])
  })

  it('refuses a chapter id, or a chapter default, found nowhere', () => {
    const r = parseBookTemplate(
      {
        'template.md':
          '---\ntemplate: book\nname: Quay\nsubtemplates: { chapters: [gone] }\ndefaults: { chapter: gone }\n---\n',
      },
      'quay',
    )
    expect(r.problems).toEqual([
      'template.md: there is no chapter template "gone" in chapters/ or the library',
    ])
    const wrong = parseBookTemplate(
      {
        'template.md': '---\ntemplate: book\nname: Quay\n---\n',
        'chapters/quay.md': '---\ntemplate: scene\nname: Quay\n---\n',
      },
      'quay',
    )
    expect(wrong.problems).toEqual([
      'chapters/quay.md: a template in chapters/ must be `template: chapter`',
    ])
  })

  it('is copied into the book’s Templates/Chapters, the French beside the English', async () => {
    const v = await harbourBook()
    expect(await v.fs.read('Templates/Chapters/harbour-chapter.md')).toContain('Harbour chapter')
    expect(await v.fs.read('Templates/Chapters/harbour-chapter.fr.md')).toContain(
      'Chapitre du port',
    )
    const own = await ownTemplates(v.fs, 'en')
    expect(chapterOf(own)).toMatchObject({ where: 'own', name: 'Harbour chapter' })
    expect(templateDefaultsOf(v.project).chapter).toBe('harbour-chapter')
  })
})

describe('a chapter made from a chapter template', () => {
  it('has its scenes, with their points of view, labels, templates and values', async () => {
    const v = await harbourBook()
    const own = await ownTemplates(v.fs, 'en')
    const made = await createChapterFromTemplate(v, chapterOf(own), { parentId: v.manuscript.id })
    expect(made.chapter.title).toBe('Chapter 2')
    expect(made.chapter.meta.auto).toBe(true)
    expect(made.scenes.map((s) => s.title)).toEqual(['Scene 1', 'Scene 2'])
    const [one, two] = made.scenes
    // A cast slot is the entry's name in this book; the template's line is the scene's aim.
    expect(one!.meta).toMatchObject({
      pov: 'Lead 1',
      label: 'Harbour',
      synopsis: 'Why is Lead 1 back?',
    })
    expect(one!.meta.brief).toBe('Why is Lead 1 back?')
    // Storm's label and status, and the chapter template's value, with the field it defines.
    expect(two!.meta).toMatchObject({ pov: 'Mara', label: 'Storm', status: 'To write', tension: 3 })
    expect(tipText(v.node(two!.id)!.meta)).toContain('What does the storm keep them from?')
    expect(v.project.fields?.some((f) => f.key === 'tension')).toBe(true)
    expect(made.skipped).toEqual({ fields: [], plotlines: [], templates: [] })
  })

  it('is numbered as Shiro numbers chapters, wherever it goes', async () => {
    const v = await harbourBook()
    const own = await ownTemplates(v.fs, 'en')
    const t = chapterOf(own)
    const second = await createChapterFromTemplate(v, t, { parentId: v.manuscript.id })
    const first = await createChapterFromTemplate(v, t, { parentId: v.manuscript.id, index: 0 })
    expect(v.outline().chapters.map((c) => c.title)).toEqual([
      'Chapter 1',
      'Chapter 2',
      'Chapter 3',
    ])
    expect(v.outline().chapters[0]).toBe(first.chapter)
    expect(second.chapter.title).toBe('Chapter 3')
    // A title of the writer's own is theirs, never renumbered.
    const named = await createChapterFromTemplate(v, t, {
      parentId: v.manuscript.id,
      title: 'Landfall',
    })
    expect(named.chapter.meta.auto).toBeUndefined()
    expect(named.chapter.title).toBe('Landfall')
  })

  it('adds its note once: a second chapter from it does not make it twice', async () => {
    const v = await harbourBook()
    const own = await ownTemplates(v.fs, 'en')
    const first = await createChapterFromTemplate(v, chapterOf(own), { parentId: v.manuscript.id })
    expect(first.notes.map((n) => [n.title, n.meta.slot])).toEqual([
      ['Loose ends', 'note.loose-ends'],
    ])
    expect(v.bodyOf(first.notes[0]!.id)).toContain('When is high water')
    const second = await createChapterFromTemplate(v, chapterOf(own), { parentId: v.manuscript.id })
    expect(second.notes).toEqual([])
    expect(v.notes.children.filter((n) => n.title === 'Loose ends')).toHaveLength(1)
  })

  it('puts its prompts in the chapter’s brief, never its summary', async () => {
    const v = await harbourBook()
    const own = await ownTemplates(v.fs, 'en')
    const made = await createChapterFromTemplate(v, chapterOf(own), { parentId: v.manuscript.id })
    // {{pov}} is the first scene's point of view, {{chapter}} the new chapter's title.
    const brief = 'What does Lead 1 want from Chapter 2?\nWhat has changed by its end?'
    expect(made.chapter.meta.brief).toBe(brief)
    expect(made.chapter.meta.summary).toBeUndefined()
    const again = await Vault.open(v.fs)
    expect(again.node(made.chapter.id)?.meta).toMatchObject({ brief, auto: true })
    // The writer's summary goes beside it; an empty brief removes it.
    await again.updateFolder(made.chapter.id, { summary: 'They meet on the quay.' })
    expect(again.node(made.chapter.id)?.meta).toMatchObject({
      brief,
      summary: 'They meet on the quay.',
    })
    await again.updateFolder(made.chapter.id, { brief: '' })
    expect(again.node(made.chapter.id)?.meta.brief).toBeUndefined()
  })

  it('makes a scene with a template the book lacks plain, and says so', async () => {
    const v = await blank()
    const t = item(
      '---\ntemplate: chapter\nname: Reveal\nscenes:\n  - { title: The reveal, template: the-reveal, label: Reveal }\n---\n',
    ).template as ChapterTemplate
    const made = await createChapterFromTemplate(v, t, { parentId: v.manuscript.id }, { own: [] })
    expect(made.skipped.templates).toEqual(['the-reveal'])
    expect(made.scenes[0]!.meta.label).toBe('Reveal')
    expect(v.bodyOf(made.scenes[0]!.id)).toBe('')
  })
})

describe('New chapter with no template picked', () => {
  it('uses the part’s chapter template, then the book’s, then a plain chapter', async () => {
    const v = await harbourBook()
    await v.saveProject({ template_defaults: { scene: null } })
    await v.fs.write(
      'Templates/Chapters/quay.md',
      '---\ntemplate: chapter\nname: Quay\nscenes: [On the quay]\n---\n',
    )
    const part = await v.createFolder(v.manuscript.id, 'Part 1', undefined, {
      auto: true,
      part: true,
    })
    await setFolderTemplate(v, part.id, 'chapter', 'quay')
    await setTemplateDefault(v, { kind: 'chapter' }, 'harbour-chapter')

    const fromPart = await createDefaultChapter(v, part.id)
    expect(fromPart.default).toEqual({ id: 'quay', from: 'folder', folderId: part.id })
    expect(fromPart.scenes.map((s) => s.title)).toEqual(['On the quay'])

    const fromBook = await createDefaultChapter(v, v.manuscript.id)
    expect(fromBook.default).toEqual({ id: 'harbour-chapter', from: 'book' })
    expect(fromBook.scenes.map((s) => s.title)).toEqual(['Scene 1', 'Scene 2'])

    await clearTemplateDefault(v, { kind: 'chapter' })
    const plain = await createDefaultChapter(v, v.manuscript.id)
    expect(plain.default).toEqual({ id: null, from: 'plain' })
    expect(plain.template).toBeNull()
    expect(plain.chapter.meta.brief).toBeUndefined()
    expect(plain.scenes).toHaveLength(1)
    // Named as the book names new scenes: a novel numbers them (docs/specs/2026-11-22-scene-names.md).
    expect(plain.scenes[0]!.title).toBe('1')
    expect(plain.scenes[0]!.meta.auto_title).toBe('number')
    // The Board's column starts empty.
    const empty = await createDefaultChapter(v, v.manuscript.id, { firstScene: false })
    expect(empty.scenes).toEqual([])
  })

  it('passes over a default the book no longer holds', async () => {
    const v = await harbourBook()
    const own = await ownTemplates(v.fs, 'en')
    await setTemplateDefault(v, { kind: 'chapter' }, 'gone')
    expect(defaultChapterTemplate(v, v.manuscript.id, own)).toEqual({ id: null, from: 'plain' })
    expect(defaultChapterTemplate(v, v.manuscript.id)).toEqual({ id: 'gone', from: 'book' })
  })

  it('makes New part’s first chapter from the defaults, and leaves Vault.createPart plain', async () => {
    const v = await harbourBook()
    // The book's first part takes its chapters in; the next one, with nothing after the writer's
    // place to take, gets a first chapter.
    const first = await startPart(v)
    expect(first.made).toBeNull()
    expect(first.taken.length).toBeGreaterThan(0)
    const last = v.scenes(first.part).at(-1)!
    const next = await startPart(v, last.id)
    const made = next.made!
    expect(v.isPart(next.part)).toBe(true)
    expect(next.part.title).toBe('Part 2')
    expect(made.template?.id).toBe('harbour-chapter')
    expect(made.scenes.map((s) => s.meta.label)).toEqual(['Harbour', 'Storm'])
    expect(v.parentOf(made.chapter.id)).toBe(next.part)
    // What an import, a process or the AI makes: one chapter, one plain scene.
    const plain = await v.createPart()
    expect(plain.chapter.meta.brief).toBeUndefined()
    expect(plain.scene.meta.label).toBeUndefined()
    expect(v.scenes(plain.chapter)).toHaveLength(1)
  })
})

describe('taking and removing a chapter template', () => {
  it('takes the scene templates it names along with it', async () => {
    const v = await blank()
    const library = builtinTemplates('en')
    const t = {
      ...(item(
        '---\ntemplate: chapter\nname: Letters\nscenes:\n  - { title: A letter, template: letter }\n---\n',
        'letters',
      ).template as ChapterTemplate),
      where: 'builtin' as const,
    }
    const copy = await takeTemplate(v, t, library)
    expect(copy).toMatchObject({ kind: 'chapter', id: 'letters', where: 'own' })
    expect(await v.fs.exists('Templates/Chapters/letters.md')).toBe(true)
    expect(await v.fs.exists('Templates/Scenes/letter.md')).toBe(true)
    expect(await v.fs.exists('Templates/Scenes/letter.fr.md')).toBe(true)
  })

  it('clears a part’s chapter_template and the book’s chapter default when removed', async () => {
    const v = await harbourBook()
    const part = await v.createFolder(v.manuscript.id, 'Part 1', undefined, {
      auto: true,
      part: true,
    })
    await setFolderTemplate(v, part.id, 'chapter', 'harbour-chapter')
    const removed = await removeOwnTemplate(v, 'chapter', 'harbour-chapter')
    expect(removed).toEqual({ defaults: [{ kind: 'chapter' }], folders: [part.id] })
    expect(templateDefaultsOf(v.project).chapter).toBeUndefined()
    expect(v.node(part.id)?.meta.chapter_template).toBeUndefined()
    expect(await v.fs.exists('Templates/Chapters/harbour-chapter.md')).toBe(false)
    expect(await v.fs.exists('Templates/Chapters/harbour-chapter.fr.md')).toBe(false)
  })
})

describe('Save as template on a chapter', () => {
  async function written() {
    const v = await harbourBook()
    const own = await ownTemplates(v.fs, 'en')
    const made = await createChapterFromTemplate(v, chapterOf(own), { parentId: v.manuscript.id })
    for (const s of made.scenes) await v.saveScene(s.id, 'The tide came in over the quay.\n')
    await v.updateFolder(made.chapter.id, { summary: 'They meet again on the quay.' })
    const source = {
      meta: v.node(made.chapter.id)!.meta,
      scenes: v.scenes(made.chapter).map((s) => ({ title: s.title, meta: s.meta })),
      fields: fieldsOf(v),
      cast: await castBySlot(v),
    }
    return { v, made, source }
  }

  it('offers what the chapter has, its summary unticked', async () => {
    const { source } = await written()
    const keeps = chapterKeeps(source)
    expect(keeps.map((k) => [k.key, k.on])).toEqual([
      ['pov', true],
      ['label', true],
      ['status', true],
      ['values', true],
      ['brief', true],
      ['summary', false],
    ])
    expect(keeps.find((k) => k.key === 'pov')!.value).toBe('Lead 1, Mara')
    expect(keeps.find((k) => k.key === 'label')!.value).toBe('Harbour, Storm')
  })

  it('round-trips titles, points of view and metadata, and leaves out text', async () => {
    const { source } = await written()
    const text = chapterTemplateSource({
      name: 'Quay chapter',
      chapter: {
        ...source,
        keep: chapterKeeps(source)
          .filter((k) => k.on)
          .map((k) => k.key),
      },
    })
    expect(text).not.toContain('The tide came in')
    expect(text).not.toContain('They meet again')
    const r = parseItemTemplate(text, 'quay-chapter')
    expect(r.problems).toEqual([])
    const t = r.template as ChapterTemplate
    expect(t.scenes.map((s) => [s.title, s.pov, s.label])).toEqual([
      // Lead 1 is kept as their slot, so another book of this template gives its own lead.
      ['Scene 1', 'cast.lead-1', 'Harbour'],
      ['Scene 2', 'Mara', 'Storm'],
    ])
    expect(t.scenes[1]).toMatchObject({ status: 'To write', values: { tension: 3 } })
    expect(t.body).toBe('> What does Lead 1 want from Chapter 2?\n\n> What has changed by its end?')

    // The template makes the same chapter in another book of the same book template.
    const other = await harbourBook()
    const again = await createChapterFromTemplate(other, t, { parentId: other.manuscript.id })
    expect(again.scenes.map((s) => [s.title, s.meta.pov, s.meta.label, s.meta.tension])).toEqual([
      ['Scene 1', 'Lead 1', 'Harbour', undefined],
      ['Scene 2', 'Mara', 'Storm', 3],
    ])
    expect(again.chapter.meta.brief).toBe(
      'What does Lead 1 want from Chapter 2?\nWhat has changed by its end?',
    )
    for (const s of again.scenes) expect(other.bodyOf(s.id)).not.toContain('The tide came in')
  })

  it('keeps the summary as prompts only when ticked', async () => {
    const { source } = await written()
    const text = chapterTemplateSource({ name: 'Quay', chapter: { ...source, keep: ['summary'] } })
    const t = parseItemTemplate(text, 'quay').template as ChapterTemplate
    expect(t.body).toBe('> They meet again on the quay.')
    expect(t.scenes.map((s) => Object.keys(s))).toEqual([['title'], ['title']])
  })
})
