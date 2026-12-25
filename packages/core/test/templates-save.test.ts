import { describe, expect, it } from 'vitest'
import {
  addFromTemplate,
  applyBookTemplate,
  bookOf,
  builtinTemplates,
  templateAdditions,
  setupOf,
  MemoryFs,
  nextBookTemplate,
  parseBookTemplate,
  bookTemplateFiles,
  ownTemplates,
  templateBook,
  templateStructures,
  Vault,
  type BookSettings,
  type BookTemplate,
  type TemplateKeep,
} from '../src'

// Save project as template, Add from a template and the next book in a series, as
// docs/templates/README.md, “Save project as template”, puts them: a book saved as a template
// comes back as the same book.

const starter = { chapter: 'Chapter 1', scene: 'Scene 1' }
const nothing: TemplateKeep = {
  binder: false,
  extensions: false,
  labels: false,
  compile: false,
  structures: false,
}
const words = {
  role: {
    lead: 'Lead {n}',
    supporting: 'Supporting {n}',
    mentioned: 'Mentioned {n}',
    new: 'New {n}',
  },
  pov: { question: 'Points of view', one: 'One', turns: 'The leads in turn' },
}
const romance = () => builtinTemplates('en').find((t) => t.id === 'romance') as BookTemplate
const available = () => builtinTemplates('en').filter((t) => t.kind !== 'book')

/** A book made from a template, as New project makes it: what the book is, then its set-up. */
async function bookFrom(t: BookTemplate, answers: Record<string, string> = {}) {
  const v = await Vault.create(new MemoryFs(), {
    title: 'High Water',
    book: templateBook(t),
    language: 'en',
  })
  await applyBookTemplate(v, {
    template: t,
    book: templateStructures(t, 'en').book,
    scene: null,
    target: t.target,
    start: t.start,
    starter,
    available: available(),
    answers,
  })
  return v
}
const what = (b: BookSettings) => ({ ...b, notebook: null })

describe('a book saved as a template keeps what it is (fix 4)', () => {
  it('brings back a poetry collection for young adults, with no genre', async () => {
    const book: BookSettings = {
      format: 'poetry',
      fiction: true,
      genre: null,
      shape: 'collection',
      audience: 'young-adult',
      notebook: null,
    }
    const v = await Vault.create(new MemoryFs(), { title: 'Salt', book, language: 'en' })
    const { files } = await bookTemplateFiles(v, { id: 'salt', name: 'Salt' }, nothing)
    expect(files['template.md']).not.toMatch(/^type:/m)
    const t = parseBookTemplate(files, 'salt').template!
    expect(t).toMatchObject({ format: 'poetry', audience: 'young-adult', shape: 'collection' })
    const next = await bookFrom(t)
    expect(what(bookOf(next.project))).toEqual(book)
  })

  it('brings back a genre and non-fiction readers', async () => {
    const book: BookSettings = {
      format: 'prose',
      fiction: false,
      genre: 'memoir',
      shape: 'book',
      audience: 'informed',
      notebook: null,
    }
    const v = await Vault.create(new MemoryFs(), { title: 'Tides', book, language: 'en' })
    const { files } = await bookTemplateFiles(v, { id: 'tides', name: 'Tides' }, nothing)
    const next = await bookFrom(parseBookTemplate(files, 'tides').template!)
    expect(what(bookOf(next.project))).toEqual(book)
  })

  it('no longer reads `type`, and checks the format and readers', () => {
    const r = parseBookTemplate(
      { 'template.md': '---\ntemplate: book\nname: Old\ntype: memoir\n---\n' },
      'old',
    )
    expect(r.problems).toEqual([])
    expect(r.template).toMatchObject({ genre: null, fiction: true, format: null, audience: null })
    const bad = parseBookTemplate(
      { 'template.md': '---\ntemplate: book\nname: Bad\nformat: comic\naudience: cats\n---\n' },
      'bad',
    )
    expect(bad.problems).toEqual([
      '"format: comic" must be one of prose, screenplay, stage-play, poetry',
      '"audience: cats" must be one of early-reader, chapter-book, middle-grade, young-adult, adult, informed, specialist, easy-read',
    ])
  })
})

describe('a book saved as a template keeps its setup (fix 5)', () => {
  const answers = {
    premise: 'A lighthouse keeper hides a shipwreck from the coastguard.',
    'lead-1': 'Marguerite',
    'lead-2': 'Bastien',
    tropes: 'fake-dating,slow-burn',
  }

  it('copies the setup of the template it was made from, never the answers', async () => {
    const source = romance()
    const v = await bookFrom(source, answers)
    expect(setupOf(v.project)).not.toBeNull()
    const keep = { ...nothing, structures: true, cast: true, setup: true }
    const { files } = await bookTemplateFiles(
      v,
      { id: 'sugar', name: 'Sugar' },
      keep,
      words,
      source,
    )
    expect(files['outline.yaml']).toBe(source.files['outline.yaml'])
    expect(files['outline.fr.yaml']).toBe(source.files['outline.fr.yaml'])
    const all = Object.values(files).join('\n')
    expect(all).not.toContain('Marguerite')
    expect(all).not.toContain('lighthouse keeper')

    const back = parseBookTemplate(files, 'sugar').template!
    expect(back.genre).toBe('romance')
    expect(back.start).toBe('beats')
    expect(back.steps).toEqual(source.steps)
    expect(back.ask).toEqual(source.ask)
    expect(back.beats).toEqual(source.beats)
    expect(back.lanes).toEqual(source.lanes)
    expect(back.fields).toEqual(source.fields)

    // The round trip: a book from it, with the same answers, is set up as the first one.
    const next = await bookFrom(back, answers)
    expect(next.project.plotlines).toEqual(v.project.plotlines)
    expect(next.project.fields).toEqual(v.project.fields)
    expect(setupOf(next.project)).toEqual(setupOf(v.project))
    expect(next.scenes().map((s) => s.title)).toEqual(v.scenes().map((s) => s.title))
  })

  it('keeps nothing of a template the book was not made from', async () => {
    const v = await bookFrom(romance(), answers)
    await v.saveProject({ template: 'other' })
    const { files } = await bookTemplateFiles(
      v,
      { id: 'sugar', name: 'Sugar' },
      { ...nothing, setup: true },
      words,
      romance(),
    )
    expect(files['outline.yaml']).toBeUndefined()
    expect(parseBookTemplate(files, 'sugar').template!.ask).toEqual([])
  })
})

describe('Add from a template gives what the template gives at birth (fix 6)', () => {
  const tides = () =>
    parseBookTemplate(
      {
        'template.md': '---\ntemplate: book\nname: Tides\ntarget: 70000\n---\n',
        'outline.yaml': [
          'lanes:',
          "  - { id: sea, name: 'The sea' }",
          "  - { id: main, name: 'Main plot' }",
          'fields:',
          "  - { key: tension, name: 'Tension', type: rating }",
          "  - { key: depth, name: 'Depth', type: rating }",
          '',
        ].join('\n'),
        'labels.yaml': "statuses:\n  - 'To do'\n  - 'At sea'\n",
        'compile.yaml': 'presets:\n  ebook: { dropCaps: true }\n  manuscript: { leading: 2 }\n',
      },
      'tides',
    ).template!

  it('adds the fields, lanes, statuses, compile settings and target the book lacks', async () => {
    const t = tides()
    const v = await Vault.create(new MemoryFs(), {
      title: 'Low Water',
      type: 'novel',
      language: 'en',
    })
    await v.saveProject({
      fields: [{ key: 'tension', name: 'Strain', type: 'rating' }],
      goals: { target: 50000 },
    })
    await v.fs.mkdir('.shiro/compile')
    await v.fs.write('.shiro/compile/ebook.json', '{"dropCaps":false}')
    const add = await templateAdditions(v, t)
    expect(add.fields.map((f) => f.key)).toEqual(['depth'])
    expect(add.lanes).toEqual(['The sea'])
    expect(add.statuses).toEqual(['At sea'])
    expect(add.compile).toEqual(['manuscript'])
    expect(add.target).toBeNull()

    await addFromTemplate(v, { template: t })
    // Added, never replaced: the book's own field, plotline, statuses and ebook settings stay.
    expect(v.project.fields?.map((f) => `${f.key}:${f.name}`)).toEqual([
      'tension:Strain',
      'depth:Depth',
    ])
    expect(v.project.plotlines?.map((l) => l.name)).toEqual(['Main plot', 'The sea'])
    expect(v.project.statuses).toEqual(['To do', 'First draft', 'Revised', 'Final', 'At sea'])
    expect(await v.fs.read('.shiro/compile/ebook.json')).toBe('{"dropCaps":false}')
    expect(JSON.parse(await v.fs.read('.shiro/compile/manuscript.json'))).toEqual({
      leading: 2,
    })
    expect(v.project.goals?.target).toBe(50000)
    // A second time adds nothing.
    const again = await templateAdditions(v, t)
    expect([again.fields, again.lanes, again.statuses, again.compile]).toEqual([[], [], [], []])
  })

  it('sets the target only when the book has none', async () => {
    const v = await Vault.create(new MemoryFs(), {
      title: 'Low Water',
      type: 'novel',
      language: 'en',
    })
    expect((await templateAdditions(v, tides())).target).toBe(70000)
    await addFromTemplate(v, { template: tides() })
    expect(v.project.goals?.target).toBe(70000)
  })
})

describe('the next book in a series keeps the scene and note templates (fix 9)', () => {
  it('carries them though it leaves the binder behind', async () => {
    const v = await Vault.create(new MemoryFs(), {
      title: 'Low Water',
      type: 'novel',
      language: 'en',
    })
    await v.fs.mkdir('Templates/Scenes')
    await v.fs.write(
      'Templates/Scenes/letter.md',
      '---\ntemplate: scene\nname: Letter\n---\n\n> Who writes?\n',
    )
    await v.fs.mkdir('Templates/Notes')
    await v.fs.write(
      'Templates/Notes/tide-table.md',
      '---\ntemplate: note\nname: Tide table\n---\n',
    )
    const t = await nextBookTemplate(v, {
      name: 'Next book',
      description: '',
      question: 'Who comes back?',
      leads: 'The leads',
      everyone: 'Everyone',
      nobody: 'No one',
      note: 'Where we left them',
      prompts: [],
      person: 'Where is {name} now?',
    })
    expect(t.templates.map((x) => `${x.kind}:${x.id}`).sort()).toEqual([
      'note:tide-table',
      'note:where-we-left-them',
      'scene:letter',
    ])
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
      starter,
    })
    const own = (await ownTemplates(next.fs, 'en')).map((x) => `${x.kind}:${x.id}`)
    expect(own).toContain('scene:letter')
    expect(own).toContain('note:tide-table')
  })
})
