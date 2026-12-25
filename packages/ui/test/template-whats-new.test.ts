import { additionItems, type TemplateAdditions, type WhatsNewItem } from '@shiro/core'
import { describe, expect, it } from 'vitest'
import { additionLines, itemLines } from '../src/components/templates/additionLines'
import { scene, t } from './template-fixtures'

// What's new (docs/templates/README.md, “What's new”) lists what a newer version of the book's
// template brings in the lines Add from a template and Set up again use, each item with its switch.

const additions = {
  cast: [{ name: 'Harbourmaster', slot: 'cast.harbourmaster' }],
  notes: [{ title: 'Charts' }],
  labels: [],
  extensions: ['timeline'],
  kinds: [],
  templates: [scene('landfall', 'Landfall')],
  fields: [],
  lanes: [],
  statuses: [],
  keywords: [],
  compile: ['print.paperback'],
  editions: [
    {
      id: 'episode-script',
      kind: 'book',
      from: 'script-pdf',
      name: 'Episode script',
      settings: {},
    },
    { id: 'proof', kind: 'book', from: 'print-6x9', settings: {} },
  ],
  styles: [{ id: 'play-text', name: 'Play text', fonts: {}, opening: 'title' }],
  target: 90000,
  cards: [],
  defaults: {},
  structure: null,
  sceneStructure: null,
  renames: [],
} as unknown as TemplateAdditions

describe('What’s new, line by line', () => {
  it('groups its items as Add from a template does, each with its id', () => {
    const items: WhatsNewItem[] = [
      ...additionItems(additions),
      { id: 'update:scene:storm', group: 'updates', name: 'Storm' },
      { id: 'copy:note:tide-table', group: 'copies', name: 'Tide table' },
    ]
    expect(itemLines(items, t, String)).toEqual([
      {
        id: 'cast',
        label: 'templates.addFromTemplate.cast',
        items: [{ id: 'cast:cast.harbourmaster', name: 'Harbourmaster' }],
      },
      {
        id: 'notes',
        label: 'templates.addFromTemplate.notes',
        items: [{ id: 'note:Charts', name: 'Charts' }],
      },
      {
        id: 'extensions',
        label: 'templates.addFromTemplate.extensions',
        items: [{ id: 'extension:timeline', name: 'extensions.timeline' }],
      },
      {
        id: 'templates',
        label: 'templates.addFromTemplate.templates',
        items: [{ id: 'template:scene:landfall', name: 'Landfall' }],
      },
      {
        id: 'compile',
        label: 'templates.addFromTemplate.compile',
        items: [{ id: 'compile:print.paperback', name: 'publish.presets.print_paperback' }],
      },
      // An edition by its name, or its preset's when it has none; a style by its name (4.8).
      {
        id: 'editions',
        label: 'templates.addFromTemplate.editions',
        items: [
          { id: 'edition:episode-script', name: 'Episode script' },
          { id: 'edition:proof', name: 'publish.presets.print-6x9' },
        ],
      },
      {
        id: 'styles',
        label: 'templates.addFromTemplate.styles',
        items: [{ id: 'style:play-text', name: 'Play text' }],
      },
      {
        id: 'target',
        label: 'templates.addFromTemplate.target',
        items: [{ id: 'target', name: 'templates.addFromTemplate.targetWords {"n":"90000"}' }],
      },
      {
        id: 'updates',
        label: 'templates.whatsNew.updates',
        items: [{ id: 'update:scene:storm', name: 'Storm' }],
      },
      {
        id: 'copies',
        label: 'templates.whatsNew.copies',
        items: [{ id: 'copy:note:tide-table', name: 'Tide table' }],
      },
    ])
  })

  it('reads as Add from a template and Set up again do', () => {
    const shared = itemLines(additionItems(additions), t, String).filter((l) =>
      ['templates', 'compile', 'editions', 'styles', 'target'].includes(l.id),
    )
    expect(additionLines(additions, t, String)).toEqual(
      shared.map((l) => ({ ...l, items: l.items.map((i) => i.name) })),
    )
  })
})
