import { type TemplateAdditions } from '@shiro/core'
import { describe, expect, it } from 'vitest'
import {
  additionLines,
  applyOffers,
  defaultOffers,
  namesIn,
} from '../src/components/templates/additionLines'
import { book, entry, note, scene, t } from './template-fixtures'

// What Add from a template and Set up again list besides the cast and notes: the subtemplates
// the book lacks, and the template's defaults where the book has none, offered with a checkbox
// each (docs/templates/README.md, “Add from a template”).

/** Additions with nothing in them, for a test to fill. */
const nothing = { cast: [], notes: [], labels: [], extensions: [], cards: [] }

describe('the defaults Add from a template offers', () => {
  const none: TemplateAdditions['defaults'] = {}
  const names = namesIn(
    [scene('meet-cute', 'Meet cute'), entry('romance-lead', 'Romance lead', 'character')],
    [note('premise', 'Premise')],
    [{ kind: 'chapter', id: 'romance-chapter', name: 'Romance chapter' }],
  )

  it('is one line per default the book has none of, plain ones included', () => {
    const offers = defaultOffers(
      {
        defaults: {
          chapter: 'romance-chapter',
          scene: null,
          entry: { character: 'romance-lead' },
          role: { lead: 'romance-lead' },
          note: 'premise',
        },
      },
      names,
      t,
    )
    expect(offers.map((o) => [o.key, o.id])).toEqual([
      ['chapter', 'romance-chapter'],
      ['scene', null],
      ['entry-character', 'romance-lead'],
      ['role-lead', 'romance-lead'],
      ['note', 'premise'],
    ])
    expect(offers[0]!.label).toContain('Romance chapter')
    expect(offers[1]!.label).toContain('templates.addFromTemplate.plain')
    expect(offers[2]!.label).toContain('Romance lead')
    expect(defaultOffers({ defaults: none }, names, t)).toEqual([])
  })

  it('leaves out a default naming a template neither the template nor the book has', () => {
    expect(defaultOffers({ defaults: { scene: 'nowhere' } }, names, t)).toEqual([])
  })

  it('applies those left ticked, and only those', async () => {
    const v = await book()
    const offers = defaultOffers({ defaults: { scene: 'meet-cute', note: 'premise' } }, names, t)
    await applyOffers(v, offers, ['note'])
    expect(v.project.template_defaults).toEqual({ scene: 'meet-cute' })
  })

  it('lists the subtemplates a template brings, in Set up again too', () => {
    const a = {
      ...nothing,
      kinds: [],
      templates: [scene('meet-cute', 'Meet cute')],
      fields: [],
      lanes: [],
      statuses: [],
      keywords: [],
      compile: [],
      editions: [],
      styles: [],
      target: null,
    } as unknown as TemplateAdditions
    expect(additionLines(a, t, String)).toEqual([
      { id: 'templates', label: 'templates.addFromTemplate.templates', items: ['Meet cute'] },
    ])
  })

  it('lists the keywords a template brings that the book lacks (docs/templates/README.md, “Add from a template”)', () => {
    const a = {
      ...nothing,
      kinds: [],
      templates: [],
      fields: [],
      lanes: [],
      statuses: [],
      keywords: [{ name: 'Storm', color: 'indigo' }],
      compile: [],
      editions: [],
      styles: [],
      target: null,
    } as unknown as TemplateAdditions
    expect(additionLines(a, t, String)).toEqual([
      { id: 'keywords', label: 'templates.addFromTemplate.keywords', items: ['Storm'] },
    ])
  })

  it('lists the kinds a template brings first, and names a default for one after it (docs/templates/README.md, “Kinds”)', () => {
    const a = {
      ...nothing,
      kinds: [{ id: 'faction', name: 'Faction', icon: 'users', properties: [] }],
      templates: [entry('faction', 'Faction', 'faction')],
      fields: [{ key: 'leader', name: 'Led by', type: 'entry', on: ['faction'] }],
      lanes: [],
      statuses: [],
      keywords: [],
      compile: [],
      editions: [],
      styles: [],
      target: null,
      defaults: { entry: { faction: 'faction', magic: null } },
    } as unknown as TemplateAdditions
    expect(additionLines(a, t, String).map((x) => [x.id, x.items])).toEqual([
      ['kinds', ['Faction']],
      ['templates', ['Faction']],
      ['fields', ['Led by']],
    ])
    // The kind's name comes from the template's kinds, else the book's own.
    const kindOf = (key: string, v?: Record<string, unknown>) =>
      key === 'templates.addFromTemplate.defaultTargets.entry' ? String(v?.kind) : String(v?.target)
    const offers = defaultOffers(a, namesIn(a.templates), kindOf, [{ id: 'magic', name: 'Magic' }])
    expect(offers.map((o) => [o.key, o.label])).toEqual([
      ['entry-faction', 'Faction'],
      ['entry-magic', 'Magic'],
    ])
  })
})
