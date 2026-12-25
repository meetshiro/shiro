import { describe, expect, it } from 'vitest'
import {
  BUILTIN_TEMPLATE_FILES,
  builtinTemplates,
  MemoryFs,
  parseOutline,
  parseItemTemplate,
  parseBookTemplate,
  pluginTemplates,
  ownTemplates,
  readPluginTemplates,
  readOwnTemplates,
  templatesFromFiles,
  Vault,
  type BookTemplate,
} from '../src'

// The template fixes (docs/templates/README.md, “Book templates”), each with the test that failed
// before it.

describe('fix 7: the beats start', () => {
  it('names the four starts when a template’s start is none of them', () => {
    const r = parseBookTemplate(
      { 'template.md': '---\ntemplate: book\nname: Mine\nstart: cards\n---\n' },
      'mine',
    )
    expect(r.problems).toEqual(['`start` is `structure`, `beats`, `chapters` or `scenes`'])
    const beats = parseBookTemplate(
      { 'template.md': '---\ntemplate: book\nname: Mine\nstart: beats\n---\n' },
      'mine',
    )
    expect(beats.problems).toEqual([])
    expect(beats.template!.start).toBe('beats')
  })
})

describe('fix 10: one rule for variables', () => {
  const scene = (body: string) => `---\ntemplate: scene\nname: Letter\n---\n\n${body}\n`
  const note = (body: string) => `---\ntemplate: note\nname: Diary\n---\n\n${body}\n`

  it('knows a scene’s point of view and synopsis, and refuses what it does not know', () => {
    expect(
      parseItemTemplate(scene('Dear {{pov}},\n\n> {{ synopsis }}'), 'letter').problems,
    ).toEqual([])
    expect(parseItemTemplate(scene('> Who is {{lead}}?'), 'letter').problems).toEqual([
      'Only {{pov}}, {{synopsis}}, {{title}}, {{chapter}}, {{book.title}}, {{author}}, {{date}} and {{cast.<slot>}} can be used in a template',
    ])
  })

  it('refuses a scene’s variables in a note or an entry, where they would come out empty', () => {
    expect(parseItemTemplate(note('> What does {{pov}} want?'), 'diary').problems).toEqual([
      '{{pov}} is filled in a new scene or chapter only, not in a note',
    ])
    const entry = '---\ntemplate: entry\nname: Rival\nkind: character\n---\n\n> {{synopsis}}\n'
    expect(parseItemTemplate(entry, 'rival').problems).toEqual([
      '{{synopsis}} is filled in a new scene only, not in an entry',
    ])
  })

  it('never offers a template with an unknown variable, and keeps it with its problem', async () => {
    const files = {
      't/letter.md': scene('> Who? {{scene.body}}'),
      't/diary.md': note('> What does {{pov}} want?'),
      't/clean.md': scene('> Who is writing?'),
    }
    const plugin = { id: 'com.example.letters', name: 'Letters' }
    const paths = ['t/letter.md', 't/diary.md', 't/clean.md']
    expect(pluginTemplates(files, paths, plugin, 'en').map((t) => t.id)).toEqual(['clean'])
    const r = readPluginTemplates(files, paths, plugin, 'en')
    expect(r.templates.map((t) => t.id)).toEqual(['clean'])
    expect(
      r.refused.map((x) => [x.template.id, x.template.where, x.template.plugin?.id, x.path]),
    ).toEqual([
      ['diary', 'plugin', plugin.id, 't/diary.md'],
      ['letter', 'plugin', plugin.id, 't/letter.md'],
    ])
    expect(r.refused.map((x) => x.problems)).toEqual([
      ['{{pov}} is filled in a new scene or chapter only, not in a note'],
      [
        'Only {{pov}}, {{synopsis}}, {{title}}, {{chapter}}, {{book.title}}, {{author}}, {{date}} and {{cast.<slot>}} can be used in a template',
      ],
    ])

    // The same in a book's own Templates/: New scene, the slash menu and New note never see it.
    const v = await Vault.create(new MemoryFs(), {
      title: 'Low Water',
      type: 'novel',
      language: 'en',
    })
    await v.fs.mkdir('Templates/Scenes')
    await v.fs.write('Templates/Scenes/letter.md', scene('Dear {{reader}},'))
    await v.fs.write('Templates/Scenes/clean.md', scene('> Who is writing?'))
    expect((await ownTemplates(v.fs, 'en')).map((t) => t.id)).toEqual(['clean'])
    const own = await readOwnTemplates(v.fs, 'en')
    expect(own.refused.map((x) => [x.template.id, x.template.where, x.path])).toEqual([
      ['letter', 'own', 'Templates/Scenes/letter.md'],
    ])
  })

  it('refuses none of Shiro’s own', () => {
    for (const lang of ['en', 'fr'] as const)
      expect(templatesFromFiles(BUILTIN_TEMPLATE_FILES, lang).refused).toEqual([])
  })
})

describe('fix 11: the curve’s second line', () => {
  const outline = (yaml: string) =>
    parseBookTemplate(
      {
        'template.md':
          '---\ntemplate: book\nname: Dread\nstart: beats\nask:\n  - id: dread\n    question: How dark\n    choices:\n      - { id: low, label: Low }\n      - { id: high, label: High }\n---\n',
        'outline.yaml': yaml,
      },
      'dread',
    )

  it('reads the line beside the curve: its question, its label and the cards it rises at', () => {
    const r = outline(
      'beats:\n  - { id: first-wrong, name: The first wrong thing, at: 10 }\ncurve: [[0, 10], [100, 90]]\nline: { question: dread, label: Dread, rises: [first-wrong, the-monster] }\n',
    )
    expect(r.problems).toEqual([])
    expect(r.template!.extras.curve).toEqual([
      [0, 10],
      [100, 90],
    ])
    expect(r.template!.extras.line).toEqual({
      question: 'dread',
      label: 'Dread',
      rises: ['first-wrong', 'the-monster'],
    })
  })

  it('has no second line without `line`, and says what a bad one lacks', () => {
    expect(outline('curve: [[0, 10], [100, 90]]\n').template!.extras.line).toBeNull()
    const problems: string[] = []
    expect(parseOutline('line: { question: dread }\n', problems).extras.line).toBeNull()
    expect(problems).toEqual([
      'outline.yaml: `line` needs a `question`, a `label` and the cards it `rises` at',
    ])
    expect(
      outline('line: { question: heat, label: Heat, rises: [first-kiss] }\n').problems,
    ).toEqual(['outline.yaml: `line` reads "heat", which is not a choice in `ask`'])
  })

  it('reads the curve’s title from the line, when it has one', () => {
    const r = outline(
      'line: { question: dread, label: Dread, title: Where the dread gathers, rises: [first-wrong] }\n',
    )
    expect(r.problems).toEqual([])
    expect(r.template!.extras.line?.title).toBe('Where the dread gathers')
    // The title is optional: without one, the screen makes its own from the label.
    const plain = outline('line: { question: dread, label: Dread, rises: [first-wrong] }\n')
    expect(plain.problems).toEqual([])
    expect(plain.template!.extras.line).not.toHaveProperty('title')
    const problems: string[] = []
    const bad = parseOutline(
      'line: { question: dread, label: Dread, title: [Dread], rises: [first-wrong] }\n',
      problems,
    )
    expect(problems).toEqual(['outline.yaml: the `title` of `line` needs to be text'])
    expect(bad.extras.line).not.toHaveProperty('title')
  })

  it('names Romance’s heat and its curve’s title, in both languages', () => {
    for (const [lang, label, title] of [
      ['en', 'Heat', 'Where the heat lands'],
      ['fr', 'Sensualité', 'Où monte la sensualité'],
    ] as const) {
      const romance = builtinTemplates(lang).find(
        (t) => t.kind === 'book' && t.id === 'romance',
      ) as BookTemplate
      expect(romance.extras.line).toEqual({
        question: 'heat',
        label,
        title,
        rises: ['first-kiss', 'first-night'],
      })
      expect(romance.ask.find((q) => q.id === 'heat')?.type).toBe('choice')
    }
  })
})
