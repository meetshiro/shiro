import { describe, expect, it } from 'vitest'
import { stringify } from 'yaml'
import { parseBookTemplate, parseItemTemplate, parseTemplateKind } from '../src'
import { HARBOUR } from './fixtures/subtemplates'

const WEIRD: unknown[] = [
  5,
  'x',
  null,
  true,
  [],
  {},
  [5],
  [null],
  ['x'],
  { a: 5 },
  { a: null },
  { a: [null] },
  [{ a: 5 }],
  [[1]],
]

function fm(data: Record<string, unknown>, body = '') {
  return `---\n${stringify(data)}---\n${body}`
}

describe('Template parsers on malformed input', () => {
  it('item templates never throw', () => {
    const bases: Record<string, unknown>[] = [
      { template: 'scene', name: 'S' },
      { template: 'entry', name: 'E', kind: 'character' },
      { template: 'note', name: 'N' },
      { template: 'chapter', name: 'C' },
    ]
    const keys = [
      'ask',
      'fields',
      'scenes',
      'notes',
      'for',
      'values',
      'field_defs',
      'keywords',
      'plotlines',
      'pov',
      'label',
      'target',
      'synopsis',
      'base',
      'relation',
      'archetype',
      'status',
      'scene_structure',
    ]
    const throws: string[] = []
    for (const b of bases)
      for (const k of keys)
        for (const w of WEIRD) {
          try {
            parseItemTemplate(fm({ ...b, [k]: w }), 'x')
          } catch (e) {
            throws.push(`${b.template} ${k}=${JSON.stringify(w)}: ${(e as Error).message}`)
          }
        }
    // nested: ask question shapes
    const qs: unknown[] = [
      { id: 'a' },
      { id: 'a', question: 'Q', choices: 5 },
      { id: 'a', question: 'Q', choices: [5, null, 'x'] },
      { id: 'a', question: 'Q', choices: [{ id: 'b', label: 'B', variant: 5 }] },
      { id: 'a', question: 'Q', type: 'text', into: 5 },
      { id: 'a', question: 'Q', choices: [{ id: 'b', label: 'B', value: 5 }], into: 'var.x' },
      { id: 'a', question: 'Q', choices: [{ id: 'b', label: 'B', value: {} }], into: 'pov' },
    ]
    for (const b of bases)
      for (const q of qs) {
        try {
          parseItemTemplate(fm({ ...b, ask: [q] }), 'x')
        } catch (e) {
          throws.push(`${b.template} ask=${JSON.stringify(q)}: ${(e as Error).message}`)
        }
      }
    for (const w of WEIRD) {
      try {
        parseItemTemplate(
          fm({
            template: 'entry',
            name: 'E',
            kind: 'character',
            fields: { a: { type: 'list', options: w } },
          }),
          'x',
        )
        parseItemTemplate(
          fm({
            template: 'entry',
            name: 'E',
            kind: 'character',
            fields: { a: { type: 'entry', kinds: w } },
          }),
          'x',
        )
        parseItemTemplate(
          fm({
            template: 'entry',
            name: 'E',
            kind: 'character',
            fields: { a: { type: 'text', name: w } },
          }),
          'x',
        )
        parseItemTemplate(
          fm({
            template: 'chapter',
            name: 'C',
            scenes: [{ title: 'T', answers: w, values: w, pov: w }],
          }),
          'x',
        )
        parseTemplateKind(fm({ name: 'K', properties: w }), 'faction')
        parseTemplateKind(
          fm({ name: 'K', properties: { a: { type: 'list', options: w } } }),
          'faction',
        )
        parseTemplateKind(fm({ name: w }), 'faction')
      } catch (e) {
        throws.push(`nested ${JSON.stringify(w)}: ${(e as Error).message}`)
      }
    }
    expect(throws).toEqual([])
  })

  it('book templates never throw', () => {
    const keys = [
      'ask',
      'steps',
      'subtemplates',
      'defaults',
      'extensions',
      'names',
      'goals',
      'process',
      'version',
      'target',
      'kinds',
      'category',
      'structure',
      'scene_structure',
      'genre',
      'start',
    ]
    const throws: string[] = []
    for (const k of keys)
      for (const w of WEIRD) {
        const text = fm({
          template: 'book',
          name: 'Harbour',
          genre: 'romance',
          start: 'chapters',
          [k]: w,
        })
        try {
          parseBookTemplate({ ...HARBOUR, 'template.md': text }, 'harbour')
        } catch (e) {
          throws.push(`template.md ${k}=${JSON.stringify(w)}: ${(e as Error).message}`)
        }
      }
    for (const file of ['binder.yaml', 'outline.yaml', 'labels.yaml', 'compile.yaml'])
      for (const k of [
        'chapters',
        'parts',
        'notes',
        'cast',
        'beats',
        'lanes',
        'fields',
        'details',
        'curve',
        'line',
        'labels',
        'statuses',
        'keywords',
        'presets',
        'editions',
        'scenes',
      ])
        for (const w of WEIRD) {
          try {
            parseBookTemplate({ ...HARBOUR, [file]: stringify({ [k]: w }) }, 'harbour')
          } catch (e) {
            throws.push(`${file} ${k}=${JSON.stringify(w)}: ${(e as Error).message}`)
          }
        }
    for (const text of ['- 1\n- 2\n', '5\n', 'a: [\n', '"x"\n', 'null\n'])
      for (const file of [
        'binder.yaml',
        'outline.yaml',
        'labels.yaml',
        'compile.yaml',
        'kinds/faction.md',
        'template.md',
      ])
        try {
          parseBookTemplate(
            { ...HARBOUR, [file]: file === 'template.md' ? `---\n${text}---\n` : text },
            'harbour',
          )
        } catch (e) {
          throws.push(`${file} raw ${JSON.stringify(text)}: ${(e as Error).message}`)
        }
    // nested binder shapes
    const binders = [
      {
        chapters: [
          { title: 'C', scenes: [{ title: 'S', values: 5, answers: [1], keywords: 'x', pov: 5 }] },
        ],
      },
      { chapters: [{ title: 'C', chapters: 5, scenes: 5 }] },
      { cast: [{ name: 'A', links: { f: 5 }, relations: [5], spark: 5 }] },
      { cast: [{ name: 'A', links: 5, relations: 5 }] },
      { notes: [{ title: 5 }, 5, null] },
      { cast: [null, 5, { name: 5 }] },
    ]
    for (const b of binders)
      try {
        parseBookTemplate({ ...HARBOUR, 'binder.yaml': stringify(b) }, 'harbour')
      } catch (e) {
        throws.push(`binder ${JSON.stringify(b)}: ${(e as Error).message}`)
      }
    const outlines = [
      { beats: [5, null, { id: 'a' }, { id: 'b', name: 'B', at: 'x', before: 5, after: [5] }] },
      { beats: [{ id: 'b', name: 'B', at: 10, answers: 5, moves: 5 }] },
      { lanes: [5, null, { id: 5 }] },
      { fields: [5, null, { key: 5 }] },
      { line: { question: 5, rises: 5 } },
      { curve: [5, 'x', null] },
    ]
    for (const b of outlines)
      try {
        parseBookTemplate({ ...HARBOUR, 'outline.yaml': stringify(b) }, 'harbour')
      } catch (e) {
        throws.push(`outline ${JSON.stringify(b)}: ${(e as Error).message}`)
      }
    expect(throws).toEqual([])
  })
})
