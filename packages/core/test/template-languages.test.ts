import { describe, expect, it } from 'vitest'
import { alignItems, mergeTemplateLanguages, parseBookTemplate, parseFile } from '../src'
import { parse as parseYaml } from 'yaml'

// A template in two languages saved again from a book in one (docs/templates/README.md, "Two
// languages"): the other language keeps its words, and takes what changed that has none.

const head = (lines: string[]) => `---\n${lines.join('\n')}\n---\n`

/** A template as it stands, in English and French. */
const before: Record<string, string> = {
  'template.md': head([
    'template: book',
    "name: 'Tides'",
    "description: 'A coast in three acts.'",
    "category: 'Sea'",
    'icon: moon',
    'fiction: true',
    'target: 80000',
    'subtemplates:',
    '  scenes: [storm]',
    'defaults:',
    '  scene: storm',
    'steps:',
    "  - { id: sea, title: 'The sea' }",
    'ask:',
    "  - { id: coast, step: sea, type: text, question: 'Which coast?', into: var.coast }",
  ]),
  'template.fr.md': head([
    'template: book',
    "name: 'Marées'",
    "description: 'Une côte en trois actes.'",
    "category: 'Mer'",
    'icon: moon',
    'fiction: true',
    'target: 80000',
    'subtemplates:',
    '  scenes: [storm]',
    'defaults:',
    '  scene: storm',
    'steps:',
    "  - { id: sea, title: 'La mer' }",
    'ask:',
    "  - { id: coast, step: sea, type: text, question: 'Quelle côte ?', into: var.coast }",
  ]),
  'binder.yaml': [
    'chapters:',
    "  - title: 'Low water'",
    '    scenes:',
    "      - { title: 'The flats', synopsis: 'Who walks out first?', label: 'Quiet', template: storm }",
    "      - 'The wall'",
    "  - title: 'High water'",
    '    scenes:',
    "      - 'The surge'",
    'notes:',
    "  - { title: 'Premise', slot: note.premise }",
    "  - { title: 'Tide table', slot: note.tides }",
    'cast:',
    "  - { name: 'Keeper', role: lead, slot: cast.keeper }",
    '',
  ].join('\n'),
  'binder.fr.yaml': [
    'chapters:',
    "  - title: 'Marée basse'",
    '    scenes:',
    "      - { title: 'Les vasières', synopsis: 'Qui s’avance le premier ?', label: 'Calme', template: storm }",
    "      - 'La digue'",
    "  - title: 'Marée haute'",
    '    scenes:',
    "      - 'La déferlante'",
    'notes:',
    "  - { title: 'Prémisse', slot: note.premise }",
    "  - { title: 'Table des marées', slot: note.tides }",
    'cast:',
    "  - { name: 'Gardien', role: lead, slot: cast.keeper }",
    '',
  ].join('\n'),
  'labels.yaml':
    "labels:\n  - { name: 'Quiet', color: moss }\n  - { name: 'Storm', color: vermilion }\nstatuses: ['To do', 'Done']\n",
  'labels.fr.yaml':
    "labels:\n  - { name: 'Calme', color: moss }\n  - { name: 'Tempête', color: vermilion }\nstatuses: ['À faire', 'Fait']\n",
  'kinds/tide.md': head([
    "name: 'Tide'",
    'icon: moon',
    'properties:',
    "  height: { type: number, name: 'Height' }",
  ]),
  'kinds/tide.fr.md': head([
    "name: 'Marée'",
    'icon: moon',
    'properties:',
    "  height: { type: number, name: 'Hauteur' }",
  ]),
  'scenes/storm.md': head(['template: scene', "name: 'Storm'"]) + '\n> What breaks?\n',
  'scenes/storm.fr.md':
    head(['template: scene', "name: 'Tempête'"]) + '\n> Qu’est-ce qui casse ?\n',
}

/** What a book made from it in English saves: its files in English, its subtemplates in both. */
const english = () =>
  Object.fromEntries(
    Object.entries(before).filter(([p]) => !p.includes('.fr.') || p.startsWith('scenes/')),
  )

const yaml = (s: string | undefined) => parseYaml(s ?? '') as Record<string, unknown>
const front = (s: string | undefined) => parseFile(s ?? '').data

describe('alignItems', () => {
  it('matches by id, then by words in order, a renamed item with the one it replaced', () => {
    expect(alignItems(['a', 'B', 'c', 'new', 'd'], ['a', 'b', 'c', 'd'])).toEqual([
      0,
      1,
      2,
      null,
      3,
    ])
    expect(
      alignItems([{ id: 'x', name: 'Renamed' }, { id: 'y' }], [{ id: 'y' }, { id: 'x' }]),
    ).toEqual([1, 0])
    expect(alignItems(['b', 'a'], ['a', 'b'])).toEqual([null, 0])
  })
})

describe('mergeTemplateLanguages', () => {
  it('a template in one language is the book’s files', () => {
    const one = { 'template.md': before['template.md']!, 'binder.yaml': before['binder.yaml']! }
    const now = { 'template.md': head(['template: book', "name: 'Changed'"]) }
    expect(mergeTemplateLanguages(one, now, 'en')).toEqual(now)
  })

  it('nothing changed: each language is as it was', () => {
    const out = mergeTemplateLanguages(before, english(), 'en')
    for (const p of Object.keys(before)) expect(out[p], p).toBe(before[p])
  })

  it('from an English book: worded keys keep their French, structure reaches both', () => {
    const now = {
      ...english(),
      'template.md': head([
        'template: book',
        "name: 'Tides, revised'",
        "description: 'A coast in four acts.'",
        "category: 'Sea'",
        'icon: compass',
        'fiction: true',
        'target: 90000',
        'subtemplates:',
        '  scenes: [storm, letter]',
        'defaults:',
        '  scene: letter',
        'steps:',
        "  - { id: sea, title: 'The sea' }",
        'ask:',
        "  - { id: coast, step: sea, type: text, question: 'Which coast?', into: var.coast }",
      ]),
      'binder.yaml': [
        'chapters:',
        "  - title: 'Slack water'",
        '    scenes:',
        "      - { title: 'The flats', synopsis: 'Who walks out first, and why?', label: 'Storm' }",
        "      - 'A new scene'",
        "      - 'The wall'",
        "  - title: 'High water'",
        '    scenes:',
        "      - 'The surge'",
        'notes:',
        "  - { title: 'Premise', slot: note.premise }",
        'cast:',
        "  - { name: 'Keeper', role: lead, slot: cast.keeper }",
        "  - { name: 'Rival', role: lead, slot: cast.rival }",
        '',
      ].join('\n'),
      'labels.yaml':
        "labels:\n  - { name: 'Quiet', color: ochre }\n  - { name: 'Storm', color: vermilion }\n  - { name: 'Calm', color: slate }\nstatuses: ['To do', 'Done']\n",
      'kinds/tide.md': head([
        "name: 'Tide'",
        'icon: moon',
        'properties:',
        "  height: { type: number, name: 'Height in metres' }",
        "  hour: { type: text, name: 'Hour' }",
      ]),
      'scenes/letter.md': head(['template: scene', "name: 'Letter'"]),
    }
    const out = mergeTemplateLanguages(before, now, 'en')
    // The book's language is the book's.
    expect(out['template.md']).toBe(now['template.md'])
    expect(out['binder.yaml']).toBe(now['binder.yaml'])
    // template.md: name, description and the setup's words stay French; icon, target, lists and
    // defaults follow.
    const fr = front(out['template.fr.md'])
    expect(fr).toMatchObject({
      name: 'Marées',
      description: 'Une côte en trois actes.',
      category: 'Mer',
      icon: 'compass',
      target: 90000,
      subtemplates: { scenes: ['storm', 'letter'] },
      defaults: { scene: 'letter' },
      steps: [{ id: 'sea', title: 'La mer' }],
      ask: [{ id: 'coast', question: 'Quelle côte ?' }],
    })
    // binder: a renamed chapter keeps its French title, a changed synopsis its French, a label
    // changed is named in French; a new scene and a new cast member are in English; a removed note
    // is gone.
    const binder = yaml(out['binder.fr.yaml'])
    expect(binder).toEqual({
      chapters: [
        {
          title: 'Marée basse',
          scenes: [
            {
              title: 'Les vasières',
              synopsis: 'Qui s’avance le premier ?',
              label: 'Tempête',
            },
            'A new scene',
            'La digue',
          ],
        },
        { title: 'Marée haute', scenes: ['La déferlante'] },
      ],
      notes: [{ title: 'Prémisse', slot: 'note.premise' }],
      cast: [
        { name: 'Gardien', role: 'lead', slot: 'cast.keeper' },
        { name: 'Rival', role: 'lead', slot: 'cast.rival' },
      ],
    })
    // labels: a colour changed reaches French, a new label is in English.
    expect(yaml(out['labels.fr.yaml'])).toEqual({
      labels: [
        { name: 'Calme', color: 'ochre' },
        { name: 'Tempête', color: 'vermilion' },
        { name: 'Calm', color: 'slate' },
      ],
      statuses: ['À faire', 'Fait'],
    })
    // kinds: a property's name stays French, a new one is in English.
    expect(front(out['kinds/tide.fr.md'])).toEqual({
      name: 'Marée',
      icon: 'moon',
      properties: {
        height: { type: 'number', name: 'Hauteur' },
        hour: { type: 'text', name: 'Hour' },
      },
    })
    // Subtemplates come from the book: an added one only in its language.
    expect(out['scenes/letter.fr.md']).toBeUndefined()
    // Both read, with no problem.
    for (const lang of ['en', 'fr'] as const)
      expect(
        parseBookTemplate(out, 'tides', lang).problems.filter((p) => !p.includes('letter')),
      ).toEqual([])
  })

  it('from a French book: the French files are the book’s, the English takes the structure', () => {
    const now = {
      'template.md': before['template.fr.md']!.replace('target: 80000', 'target: 70000'),
      'binder.yaml': before['binder.fr.yaml']!.replace("'Marée haute'", "'Vives eaux'"),
      'labels.yaml': before['labels.fr.yaml']!,
    }
    const out = mergeTemplateLanguages(before, now, 'fr')
    expect(out['template.fr.md']).toBe(now['template.md'])
    expect(out['binder.fr.yaml']).toBe(now['binder.yaml'])
    expect(front(out['template.md'])).toMatchObject({ name: 'Tides', target: 70000 })
    expect(out['binder.yaml']).toBe(before['binder.yaml'])
    expect(out['labels.yaml']).toBe(before['labels.yaml'])
    // The kinds the book no longer has go in both languages.
    expect(out['kinds/tide.md']).toBeUndefined()
    expect(out['kinds/tide.fr.md']).toBeUndefined()
  })

  it('a file new in a French book is read in both languages until someone writes the English', () => {
    const now = { 'template.md': before['template.fr.md']!, 'compile.yaml': 'presets: {}\n' }
    const out = mergeTemplateLanguages(before, now, 'fr')
    expect(out['compile.yaml']).toBe('presets: {}\n')
    expect(out['compile.fr.yaml']).toBeUndefined()
  })

  it('made from the template, what a book cannot hold of a scene it kept stays', () => {
    const now = {
      'template.md': before['template.md']!,
      'binder.yaml':
        "chapters:\n  - title: 'Low water'\n    scenes:\n      - 'The flats'\n      - 'The wall'\n",
    }
    const out = mergeTemplateLanguages(before, now, 'en', { madeFrom: true })
    expect(yaml(out['binder.yaml'])).toEqual({
      chapters: [
        { title: 'Low water', scenes: [{ title: 'The flats', template: 'storm' }, 'The wall'] },
      ],
    })
    expect(yaml(out['binder.fr.yaml']).chapters).toEqual([
      {
        title: 'Marée basse',
        scenes: [{ title: 'Les vasières', template: 'storm' }, 'La digue'],
      },
    ])
  })
})
