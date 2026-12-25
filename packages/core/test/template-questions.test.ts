import { describe, expect, it } from 'vitest'
import {
  answeredTemplate,
  answersWithDefaults,
  applyBookTemplate,
  createChapterFromTemplate,
  entryFromTemplate,
  MemoryFs,
  noteFromTemplate,
  parseBookTemplate,
  parseItemTemplate,
  readOwnTemplates,
  sceneFromTemplate,
  takeTemplate,
  templatesFromFiles,
  templateText,
  Vault,
  type ChapterTemplate,
  type EntryTemplate,
  type ItemTemplate,
  type TextTemplate,
} from '../src'
import { tipText } from './fixtures/save-template'

// Questions when an item is made (docs/templates/README.md, “Questions when an item is made”): a
// scene, chapter, entry or note template asks before its item is made, and its answers fill its
// variables, set a scene's point of view and label, name what is made, or pick a variant. Without
// answers, the defaults.

const today = new Date(2026, 10, 13)

/** A letter that asks who writes and to whom; "He writes" makes the letter from him instead. */
const MISSIVE = `---
template: scene
name: Missive
synopsis: 'A letter from {{who}} to {{to}}.'
ask:
  - id: who
    question: Who writes?
    into: var.who
    why: The letter is in their hand.
    choices:
      - { id: her, label: She writes, value: '{{cast.lead-1}}' }
      - { id: him, label: He writes, value: Jon, variant: missive-from-him }
  - id: to
    question: To whom?
    type: name
    into: var.to
    default: her sister
    placeholder: her mother
  - id: voice
    question: In whose point of view?
    type: name
    into: pov
  - id: kind
    question: What kind of letter?
    into: label
    choices:
      - { id: love, label: Love letter }
      - { id: farewell, label: Farewell }
---

> What does {{who}} want {{to}} to know?
`

const MISSIVE_FROM_HIM = `---
template: scene
name: Missive from him
ask:
  - { id: to, question: To whom?, type: name, into: var.to }
---

> Why does he write to {{to}} now?
`

const item = <T extends ItemTemplate>(text: string, id: string) => {
  const r = parseItemTemplate(text, id)
  return { template: r.template as T, problems: r.problems }
}
const missive = () => item<TextTemplate>(MISSIVE, 'missive').template
const fromHim = () => item<TextTemplate>(MISSIVE_FROM_HIM, 'missive-from-him').template

async function book() {
  const v = await Vault.create(new MemoryFs(), {
    title: 'Low Water',
    type: 'novel',
    language: 'en',
  })
  const chapter = await v.createFolder(v.manuscript.id, 'Chapter 1')
  return { v, chapter }
}
const cast = new Map([['cast.lead-1', 'Mara']])

describe('ask on an item template', () => {
  it('parses on each kind, with the same question parser as a book template’s', () => {
    const scene = item<TextTemplate>(MISSIVE, 'missive')
    expect(scene.problems).toEqual([])
    expect(scene.template.ask).toEqual([
      {
        id: 'who',
        question: 'Who writes?',
        type: 'choice',
        into: 'var.who',
        why: 'The letter is in their hand.',
        default: 'her',
        choices: [
          { id: 'her', label: 'She writes', value: '{{cast.lead-1}}' },
          { id: 'him', label: 'He writes', value: 'Jon', variantId: 'missive-from-him' },
        ],
      },
      {
        id: 'to',
        question: 'To whom?',
        type: 'name',
        into: 'var.to',
        default: 'her sister',
        placeholder: 'her mother',
        choices: [],
      },
      {
        id: 'voice',
        question: 'In whose point of view?',
        type: 'name',
        into: 'pov',
        default: '',
        choices: [],
      },
      {
        id: 'kind',
        question: 'What kind of letter?',
        type: 'choice',
        into: 'label',
        default: 'love',
        choices: [
          { id: 'love', label: 'Love letter' },
          { id: 'farewell', label: 'Farewell' },
        ],
      },
    ])
    const chapter = item<ChapterTemplate>(
      `---
template: chapter
name: Reveal
ask:
  - { id: culprit, question: Who did it?, type: name, into: var.culprit }
scenes:
  - { title: 'Unmasking {{culprit}}' }
---

> Why did {{culprit}} do it?
`,
      'reveal',
    )
    expect(chapter.problems).toEqual([])
    expect(chapter.template.ask?.map((q) => q.into)).toEqual(['var.culprit'])
    const entry = item<EntryTemplate>(
      `---
template: entry
name: Witness
kind: character
ask:
  - { id: saw, question: What did they see?, type: text, into: var.saw }
  - { id: name, question: Their name?, type: name, into: title }
fields:
  story: Why do they say they saw {{saw}}?
---
`,
      'witness',
    )
    expect(entry.problems).toEqual([])
    expect(entry.template.ask?.map((q) => q.into)).toEqual(['var.saw', 'title'])
    const note = item<TextTemplate>(
      `---
template: note
name: Clue
ask:
  - { id: points, question: What does it point to?, type: text, into: var.points }
---

> Who else knows about {{points}}?
`,
      'clue',
    )
    expect(note.problems).toEqual([])
    expect(note.template.ask).toHaveLength(1)
    // One that asks nothing has no `ask`.
    expect(fromHim().ask).toHaveLength(1)
    expect(
      item<TextTemplate>('---\ntemplate: note\nname: Plain\n---\n\n> Why?\n', 'plain').template,
    ).not.toHaveProperty('ask')
  })

  it('refuses a tropes question, an undeclared variable and a name Shiro’s variables have', () => {
    const scene = (ask: string, body = '> Why?') =>
      parseItemTemplate(`---\ntemplate: scene\nname: S\nask:\n${ask}\n---\n\n${body}\n`, 's')
        .problems
    expect(scene('  - { id: t, question: Which tropes?, type: tropes }')).toEqual([
      "ask t: `tropes` is a book template's question; an item template asks `choice`, `text` or `name`",
    ])
    // Declared in another template is not declared here.
    expect(
      scene('  - { id: to, question: To whom?, type: name, into: var.to }', '> Why {{who}}?'),
    ).toEqual([
      "{{who}} is not one of Shiro's variables, and no question in `ask` declares it (`into: var.who`)",
    ])
    for (const name of ['pov', 'title', 'date', 'cast', 'book', 'chapter'])
      expect(scene(`  - { id: x, question: X?, type: name, into: var.${name} }`)).toEqual([
        `ask x: "var.${name}" is one of Shiro's own variables ({{${name}}}): give it another name`,
      ])
    // An answer that goes nowhere, a target the kind does not take, a book template's keys.
    expect(scene('  - { id: x, question: X?, type: text }')).toEqual([
      'ask x: say where the answer goes with `into` (`var.<name>`, …)',
    ])
    expect(
      parseItemTemplate(
        '---\ntemplate: note\nname: N\nask:\n  - { id: x, question: X?, type: name, into: pov }\n---\n',
        'n',
      ).problems,
    ).toEqual(['ask x: "pov" in `into` is not one a note template takes: `var.<name>` or `title`'])
    expect(
      scene(
        '  - { id: x, question: X?, into: var.x, step: one, choices: [{ id: a, label: A, cast: [Mara] }] }',
      ),
    ).toEqual([
      "ask x: `step` is a book template's setup; an item template asks on one sheet",
      "ask x.a: `cast` is not for an item template's choice, which takes `label`, `description`, `value` and `variant`",
    ])
  })

  it('refuses a variant that resolves nowhere, and takes one beside it or in the library', () => {
    const alone = templatesFromFiles({ 'scenes/missive.md': MISSIVE }, 'en')
    expect(alone.templates).toEqual([])
    expect(alone.refused[0]!.problems).toEqual([
      'ask who.him: the variant "missive-from-him" is no scene template here or in the library',
    ])
    const both = templatesFromFiles(
      { 'scenes/missive.md': MISSIVE, 'scenes/missive-from-him.md': MISSIVE_FROM_HIM },
      'en',
    )
    expect(both.refused).toEqual([])
    expect(both.templates.map((t) => t.id).sort()).toEqual(['missive', 'missive-from-him'])
    // Of another kind is no variant; Shiro's own scene templates are the library.
    const library = templatesFromFiles(
      {
        'notes/x.md':
          '---\ntemplate: note\nname: X\nask:\n  - { id: k, question: K?, choices: [{ id: a, label: A, variant: letter }] }\n---\n',
        'scenes/y.md':
          '---\ntemplate: scene\nname: Y\nask:\n  - { id: k, question: K?, choices: [{ id: a, label: A, variant: letter }] }\n---\n',
      },
      'en',
    )
    expect(library.refused.map((r) => [r.path, r.problems])).toEqual([
      ['notes/x.md', ['ask k.a: the variant "letter" is no note template here or in the library']],
    ])
    expect(library.templates.map((t) => t.id)).toEqual(['y'])
  })
})

describe('the answers', () => {
  it('fill {{<name>}} in the body and the synopsis, and set the scene’s point of view and label', async () => {
    const { v, chapter } = await book()
    const made = await sceneFromTemplate(
      v,
      missive(),
      { parentId: chapter.id },
      {
        cast,
        today,
        answers: { who: 'her', to: 'the harbour master', voice: 'Ines', kind: 'farewell' },
      },
    )
    expect(made.title).toBe('Missive')
    expect(tipText(made.meta)).toBe('What does Mara want the harbour master to know?')
    expect(made.meta).toMatchObject({
      pov: 'Ines',
      label: 'Farewell',
      synopsis: 'A letter from Mara to the harbour master.',
    })
    expect(made.added.labels).toEqual(['Farewell'])
    // A point of view given as a cast slot is the lead as named now.
    const slot = await sceneFromTemplate(
      v,
      missive(),
      { parentId: chapter.id },
      { cast, answers: { voice: 'cast.lead-1' } },
    )
    expect(slot.meta.pov).toBe('Mara')
  })

  it('fill a field’s prompt and name an entry, and fill and name a note', () => {
    const witness = item<EntryTemplate>(
      `---
template: entry
name: Witness
kind: character
ask:
  - { id: saw, question: What did they see?, type: text, into: var.saw, default: the boat }
  - { id: name, question: Their name?, type: name, into: title }
fields:
  story: Why do they say they saw {{saw}}?
---

> Who is {{title}} protecting?
`,
      'witness',
    ).template
    const made = entryFromTemplate(
      witness,
      { values: { title: 'New character' } },
      {
        answers: { saw: 'a light', name: 'Old Pell' },
      },
    )
    expect(made.title).toBe('Old Pell')
    expect(made.data.prompts).toEqual({
      story: 'Why do they say they saw a light?',
      notes: 'Who is Old Pell protecting?',
    })
    // Without answers, the defaults: its default, and no name.
    const plain = entryFromTemplate(witness, { values: { title: 'New character' } })
    expect(plain.title).toBeUndefined()
    expect(plain.data.prompts).toMatchObject({ story: 'Why do they say they saw the boat?' })

    const clue = item<TextTemplate>(
      `---
template: note
name: Clue
ask:
  - { id: points, question: What does it point to?, type: text, into: var.points }
  - { id: name, question: Call it?, type: name, into: title }
---

> Who else knows about {{points}}?
`,
      'clue',
    ).template
    expect(noteFromTemplate(clue, {}, { answers: { points: 'the key', name: 'The key' } })).toEqual(
      {
        template: clue,
        title: 'The key',
        body: '%%? Who else knows about the key?%%\n',
      },
    )
  })

  it('make the item from a choice’s variant, its own questions answered by id', async () => {
    const { v, chapter } = await book()
    const library = [missive(), fromHim()]
    const made = await sceneFromTemplate(
      v,
      missive(),
      { parentId: chapter.id },
      { cast, answers: { who: 'him', to: 'Mara' }, library },
    )
    expect(made.title).toBe('Missive from him')
    expect(tipText(made.meta)).toBe('Why does he write to Mara now?')
    // The variant is the book's own, else Shiro's own: read from Templates/ when none is given.
    await v.fs.mkdir('Templates/Scenes')
    await v.fs.write('Templates/Scenes/missive-from-him.md', MISSIVE_FROM_HIM)
    const own = await sceneFromTemplate(
      v,
      missive(),
      { parentId: chapter.id },
      {
        answers: { who: 'him' },
      },
    )
    // The variant's own question takes the template's answer by id, its default included.
    expect(tipText(own.meta)).toBe('Why does he write to her sister now?')
    // Its choice still says what it puts: the template's own question wins.
    expect(answeredTemplate(missive(), { who: 'him' }, library).values).toEqual({
      who: 'Jon',
      to: 'her sister',
    })
  })

  it('take the defaults when none are given: its default, else a choice’s first, else empty', async () => {
    expect(answersWithDefaults(missive())).toEqual({
      who: 'her',
      to: 'her sister',
      voice: '',
      kind: 'love',
    })
    // An answer that is no choice of the question is its default.
    expect(answersWithDefaults(missive(), { who: 'nobody' }).who).toBe('her')
    const { v, chapter } = await book()
    const made = await sceneFromTemplate(v, missive(), { parentId: chapter.id }, { cast })
    expect(tipText(made.meta)).toBe('What does Mara want her sister to know?')
    expect(made.meta).toMatchObject({
      label: 'Love letter',
      synopsis: 'A letter from Mara to her sister.',
    })
    // An empty point of view leaves the scene's to the writer.
    expect(made.meta).not.toHaveProperty('pov')
  })

  it('of a chapter template reach its scenes and the scene templates they name', async () => {
    const { v } = await book()
    await v.fs.mkdir('Templates/Scenes')
    await v.fs.write(
      'Templates/Scenes/missive.md',
      MISSIVE.replace(', variant: missive-from-him', ''),
    )
    const reveal = item<ChapterTemplate>(
      `---
template: chapter
name: Reveal
ask:
  - { id: culprit, question: Who did it?, type: name, into: var.culprit, default: the cook }
  - { id: lens, question: Whose eyes?, type: name, into: pov }
  - { id: name, question: The chapter’s name?, type: name, into: title }
  - { id: to, question: To whom does the letter go?, type: name, into: var.to }
scenes:
  - { title: 'Unmasking {{culprit}}', synopsis: 'Why {{culprit}}?' }
  - { title: 'Her own', pov: Ines, label: Then }
  - { title: 'The letter', template: missive }
---

> Why did {{culprit}} do it?
`,
      'reveal',
    ).template
    const own = (await readOwnTemplates(v.fs, 'en')).templates
    const made = await createChapterFromTemplate(
      v,
      reveal,
      { parentId: v.manuscript.id },
      { own, cast, answers: { culprit: 'Theo', lens: 'Mara', name: 'The truth', to: 'the court' } },
    )
    expect(made.chapter.title).toBe('The truth')
    expect(made.chapter.meta.brief).toBe('Why did Theo do it?')
    expect(made.scenes.map((s) => [s.title, s.meta.pov, s.meta.synopsis])).toEqual([
      ['Unmasking Theo', 'Mara', 'Why Theo?'],
      // A scene that sets its own point of view keeps it.
      ['Her own', 'Ines', ''],
      ['The letter', 'Mara', 'A letter from Mara to the court.'],
    ])
    // The scene template's own question of that id takes the chapter's answer.
    expect(await v.fs.read(`${made.scenes[2]!.path}`)).toContain(
      'What does Mara want the court to know?',
    )
  })
})

describe('where no sheet can show, the defaults', () => {
  it('the slash command inserts the text with them', () => {
    expect(templateText(missive(), { values: { 'cast.lead-1': 'Mara' } })).toBe(
      '%%? What does Mara want her sister to know?%%\n',
    )
    expect(templateText(missive(), {}, { answers: { who: 'him' }, library: [fromHim()] })).toBe(
      '%%? Why does he write to her sister now?%%\n',
    )
  })

  it('a book template’s outline makes its scenes with them, or with the answers it gives', async () => {
    const r = parseBookTemplate(
      {
        'template.md': '---\ntemplate: book\nname: Post\nstart: chapters\n---\n',
        'binder.yaml': `chapters:
  - title: Chapter 1
    scenes:
      - { title: The first letter, template: missive }
      - { title: The second letter, template: missive, answers: { who: him, to: the mayor } }
`,
        'scenes/missive.md': MISSIVE,
        'scenes/missive-from-him.md': MISSIVE_FROM_HIM,
      },
      'post',
      'en',
    )
    expect(r.problems).toEqual([])
    const v = await Vault.create(new MemoryFs(), { title: 'Post', type: 'novel', language: 'en' })
    await applyBookTemplate(v, {
      template: r.template!,
      book: null,
      scene: null,
      target: null,
      start: 'chapters',
      starter: { chapter: 'Chapter 1', scene: 'Scene 1' },
    })
    const [first, second] = v.outline().chapters[0]!.children
    expect(first!.meta.synopsis).toBe('A letter from to her sister.')
    expect(first!.meta.label).toBe('Love letter')
    expect(await v.fs.read(first!.path)).toContain('What does want her sister to know?')
    expect(await v.fs.read(second!.path)).toContain('Why does he write to the mayor now?')
  })

  it('takes a template’s variants into the book with it', async () => {
    const { v } = await book()
    await takeTemplate(v, missive(), [fromHim()])
    expect((await readOwnTemplates(v.fs, 'en')).templates.map((t) => t.id).sort()).toEqual([
      'missive',
      'missive-from-him',
    ])
  })
})
