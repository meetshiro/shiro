import { describe, expect, it } from 'vitest'
import { parse as parseYaml } from 'yaml'
import {
  bookTemplateFiles,
  editedTemplateFiles,
  MemoryFs,
  mergeTemplateLanguages,
  parseBookTemplate,
  parseFile,
  scenesWithText,
  setupOf,
  templateAsBook,
  whatsNew,
  type BookTemplate,
} from '../src'
import { bookFrom, everything, starter, words } from './fixtures/save-template'

// Edit template as a book (docs/templates/README.md, “Edit template”): a template of the writer's
// in two languages opened as a book made from it, edited, and saved back, with no text in it
// (section 6).

const head = (lines: string[]) => `---\n${lines.join('\n')}\n---\n`
const ask = (q: string, calm: string, rough: string, step: string) => [
  'steps:',
  `  - { id: sea, title: '${step}' }`,
  'ask:',
  '  - id: tone',
  '    step: sea',
  `    question: '${q}'`,
  '    default: calm',
  '    choices:',
  `      - { id: calm, label: '${calm}' }`,
  `      - { id: rough, label: '${rough}' }`,
]

/** A template of the writer's, in English and French, as My library keeps it. */
const tides: Record<string, string> = {
  'template.md': head([
    'template: book',
    "name: 'Tides'",
    "description: 'A coast in two acts.'",
    'fiction: true',
    'shape: book',
    'format: prose',
    'start: chapters',
    'subtemplates:',
    '  scenes: [storm]',
    ...ask('How rough is the sea?', 'Calm', 'Rough', 'The sea'),
  ]),
  'template.fr.md': head([
    'template: book',
    "name: 'Marées'",
    "description: 'Une côte en deux actes.'",
    'fiction: true',
    'shape: book',
    'format: prose',
    'start: chapters',
    'subtemplates:',
    '  scenes: [storm]',
    ...ask('La mer est-elle forte ?', 'Calme', 'Forte', 'La mer'),
  ]),
  'binder.yaml': [
    'chapters:',
    "  - title: 'Low water'",
    '    scenes:',
    "      - { title: 'The flats', template: storm, label: 'Quiet' }",
    "      - 'The wall'",
    'notes:',
    "  - { title: 'Premise', slot: note.premise }",
    "  - { title: 'Tide table', slot: note.tides }",
    '',
  ].join('\n'),
  'binder.fr.yaml': [
    'chapters:',
    "  - title: 'Marée basse'",
    '    scenes:',
    "      - { title: 'Les vasières', template: storm, label: 'Calme' }",
    "      - 'La digue'",
    'notes:',
    "  - { title: 'Prémisse', slot: note.premise }",
    "  - { title: 'Table des marées', slot: note.tides }",
    '',
  ].join('\n'),
  'labels.yaml': "labels:\n  - { name: 'Quiet', color: moss }\n",
  'labels.fr.yaml': "labels:\n  - { name: 'Calme', color: moss }\n",
  'scenes/storm.md': `${head(['template: scene', "name: 'Storm'"])}\n> What breaks?\n`,
  'scenes/storm.fr.md': `${head(['template: scene', "name: 'Tempête'"])}\n> Qu’est-ce qui casse ?\n`,
}

const read = (
  files: Record<string, string>,
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
  version = '1.0.1',
) => {
  const r = parseBookTemplate(files, 'tides', lang)
  expect(r.problems).toEqual([])
  return { ...r.template!, version } as BookTemplate
}
const open = (t: BookTemplate, language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en') =>
  templateAsBook(new MemoryFs(), { template: t, language, book: null, scene: null, starter })

describe('Edit template opens a template as a book made from it', () => {
  it('with the setup’s default answers, its binder, notes and subtemplates', async () => {
    const v = await open(read(tides, 'en'))
    expect(v.project.template).toBe('tides')
    expect(setupOf(v.project)?.answers).toEqual({ tone: 'calm' })
    expect(v.scenes().map((s) => s.title)).toEqual(['The flats', 'The wall'])
    expect(v.notes.children.map((n) => n.title)).toEqual(['Premise', 'Tide table'])
    expect(await v.fs.exists('Templates/Scenes/storm.fr.md')).toBe(true)
  })

  it('nothing changed, it saves as it was', async () => {
    const t = read(tides, 'en')
    const v = await open(t)
    const { files } = await editedTemplateFiles(v, t, words)
    const out = mergeTemplateLanguages(tides, files, 'en', { madeFrom: true })
    // The French files are untouched; the English say the same.
    for (const p of Object.keys(tides).filter((p) => p.includes('.fr.')))
      expect(out[p], p).toBe(tides[p])
    expect(read(out, 'en')).toMatchObject({
      name: 'Tides',
      start: 'chapters',
      binder: t.binder,
      ask: t.ask,
      steps: t.steps,
    })
  })

  it('edited and saved, round-trips in both languages, setup intact', async () => {
    const t = read(tides, 'en')
    const earlier = await bookFrom(t)
    const v = await open(t)
    // A scene renamed, a scene template added, a note removed, a label changed.
    await v.rename(v.scenes()[1]!.id, 'The sea wall')
    await v.fs.write(
      'Templates/Scenes/letter.md',
      `${head(['template: scene', "name: 'Letter'"])}\n> Who writes?\n`,
    )
    await v.trash(v.notes.children.find((n) => n.title === 'Tide table')!.id)
    await v.saveProject({ labels: [{ name: 'Quiet', color: 'indigo' }] })
    const { files } = await editedTemplateFiles(v, t, words)
    const out = mergeTemplateLanguages(tides, files, 'en', { madeFrom: true })

    const en = read(out, 'en', '1.0.2')
    const fr = read(out, 'fr', '1.0.2')
    expect(en.binder!.folders[0]!.scenes.map((s) => s.title)).toEqual(['The flats', 'The sea wall'])
    // The scene's template and label, which the book holds or cannot hold, are kept.
    expect(en.binder!.folders[0]!.scenes[0]).toMatchObject({ template: 'storm', label: 'Quiet' })
    expect(en.binder!.notes.map((n) => n.title)).toEqual(['Premise'])
    expect(en.labels).toEqual([{ name: 'Quiet', color: 'indigo' }])
    expect([...en.subtemplates.scenes].sort()).toEqual(['letter', 'storm'])
    // French: its own words, the structure of the English.
    expect(fr.name).toBe('Marées')
    expect(fr.binder!.folders[0]!.title).toBe('Marée basse')
    expect(fr.binder!.folders[0]!.scenes.map((s) => s.title)).toEqual(['Les vasières', 'La digue'])
    expect(fr.binder!.folders[0]!.scenes[0]).toMatchObject({ template: 'storm', label: 'Calme' })
    expect(fr.binder!.notes.map((n) => n.title)).toEqual(['Prémisse'])
    expect(fr.labels).toEqual([{ name: 'Calme', color: 'indigo' }])
    expect(fr.templates.find((x) => x.id === 'letter')?.name).toBe('Letter')
    expect(out['scenes/storm.fr.md']).toBe(tides['scenes/storm.fr.md'])
    expect(out['scenes/letter.fr.md']).toBeUndefined()
    // The setup is the template's, in each language.
    expect(en.ask).toEqual(t.ask)
    expect(fr.ask).toEqual(read(tides, 'fr').ask)
    expect(fr.steps).toEqual(read(tides, 'fr').steps)

    // A book made earlier is offered what is new: the scene template, its copy untouched.
    const news = await whatsNew(earlier, en)
    expect(news?.additions.templates.map((x) => x.id)).toEqual(['letter'])
    expect(news?.updates).toEqual([])
    expect(news?.copies).toEqual([])
  })

  it('from a French book, the English keeps its words', async () => {
    const t = read(tides, 'fr')
    const v = await open(t, 'fr')
    await v.rename(v.manuscript.children[0]!.id, 'Vives eaux')
    const { files } = await editedTemplateFiles(v, t, words)
    const out = mergeTemplateLanguages(tides, files, 'fr', { madeFrom: true })
    expect(read(out, 'fr').binder!.folders[0]!.title).toBe('Vives eaux')
    expect(out['binder.yaml']).toBe(tides['binder.yaml'])
    expect(out['template.md']).toBe(tides['template.md'])
  })
})

describe('A book template holds no text (section 6)', () => {
  it('the parser refuses a binder scene with text, and a subtemplate that holds text', () => {
    const withText = {
      ...tides,
      'binder.yaml':
        "chapters:\n  - title: 'Low water'\n    scenes:\n      - { title: 'The flats', text: 'The tide went out.' }\n",
    }
    expect(parseBookTemplate(withText, 'tides', 'en').problems).toEqual([
      expect.stringContaining('binder.yaml: "The flats" has `text`'),
    ])
    const prose = {
      ...tides,
      'scenes/storm.md': `${head(['template: scene', "name: 'Storm'"])}\n> What breaks?\n\nThe wind rose all night.\n`,
    }
    expect(parseBookTemplate(prose, 'tides', 'en').problems).toEqual([
      expect.stringContaining(
        'scenes/storm.md: holds text, not prompts ("The wind rose all night.")',
      ),
    ])
    // Prompts and headings are not text; a synopsis line is a script's, text in a prose book
    // (docs/templates/README.md, “No text”).
    const fine = {
      ...tides,
      'scenes/storm.md': `${head(['template: scene', "name: 'Storm'"])}\n# Storm\n\n> What breaks?\n`,
    }
    expect(parseBookTemplate(fine, 'tides', 'en').problems).toEqual([])
    const synopsis = {
      ...tides,
      'scenes/storm.md': `${head(['template: scene', "name: 'Storm'"])}\n> What breaks?\n\n= Who is on screen?\n`,
    }
    expect(parseBookTemplate(synopsis, 'tides', 'en').problems).toEqual([
      expect.stringContaining('scenes/storm.md: holds text, not prompts ("= Who is on screen?")'),
    ])
  })

  it('at save, a template of the book’s with text is kept as prompts and named', async () => {
    const t = read(tides, 'en')
    const v = await open(t)
    await v.fs.write(
      'Templates/Scenes/letter.md',
      `${head(['template: scene', "name: 'Letter'"])}\n> Who writes?\n\nDear Anne, the tide is late.\n`,
    )
    const saved = await bookTemplateFiles(v, { id: 'x', name: 'X' }, everything, words, t)
    expect(saved.prompted).toEqual(['Letter'])
    expect(parseFile(saved.files['scenes/letter.md']!).body).toBe(
      '> Who writes?\n\n> Dear Anne, the tide is late.\n',
    )
    expect(parseBookTemplate(saved.files, 'x', 'en').problems).toEqual([])
  })

  it('at save, the scenes with text are named, and their text never saved', async () => {
    const t = read(tides, 'en')
    const v = await open(t)
    const wall = v.scenes()[1]!
    await v.saveScene(wall.id, 'The water came over the wall.')
    expect(await scenesWithText(v)).toEqual(['The wall'])
    const { files } = await editedTemplateFiles(v, t, words)
    expect(Object.values(files).join('\n')).not.toContain('The water came over')
    expect(parseYaml(files['binder.yaml']!)).toBeTruthy()
  })
})
