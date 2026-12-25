import { describe, expect, it } from 'vitest'
import {
  KEEP_ALL,
  KEEP_GROUPS,
  keepGroups,
  keptOf,
  type KeepBook,
} from '../src/components/templates/keepGroups'

// Save project as template's checklist (docs/templates/README.md, “Save project as template”): what
// is kept, in five groups, each line only where the book has what it keeps.

const blank: KeepBook = {
  setup: false,
  cast: 0,
  leads: 0,
  templates: 0,
  defaults: 0,
  fields: 0,
  kinds: 0,
  keywords: 0,
  plotlines: 0,
  names: false,
  details: false,
  goals: false,
  styles: 0,
}
const full: KeepBook = {
  setup: true,
  cast: 4,
  leads: 2,
  templates: 3,
  defaults: 1,
  fields: 2,
  kinds: 2,
  keywords: 5,
  plotlines: 2,
  names: true,
  details: true,
  goals: true,
  styles: 1,
}

describe('the checklist of Save project as template', () => {
  it('groups every key once, as Setup, Outline, Cast, Templates and Publish', () => {
    expect(KEEP_GROUPS.map((g) => g.id)).toEqual([
      'setup',
      'outline',
      'cast',
      'templates',
      'publish',
    ])
    const keys = KEEP_GROUPS.flatMap((g) => [...g.keys])
    expect([...keys].sort()).toEqual(Object.keys(KEEP_ALL).sort())
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('shows a line only when the book has what it keeps, and every group always', () => {
    const lines = (b: KeepBook) =>
      Object.fromEntries(keepGroups(KEEP_ALL, b).map((g) => [g.id, g.keys]))
    expect(lines(full)).toEqual({
      setup: ['setup', 'structures', 'extensions', 'names', 'goals'],
      outline: ['binder', 'synopses', 'plotlines', 'fields', 'details', 'labels', 'keywords'],
      cast: ['cast', 'pov', 'kinds'],
      templates: ['templates'],
      publish: ['compile', 'styles'],
    })
    expect(lines(blank)).toEqual({
      setup: ['structures', 'extensions'],
      outline: ['binder', 'synopses', 'labels'],
      cast: [],
      templates: [],
      publish: ['compile'],
    })
    // Synopses go with the binder, the points of view question with the cast and two leads.
    const off = keepGroups({ ...KEEP_ALL, binder: false, cast: false }, full)
    expect(off.find((g) => g.id === 'outline')!.keys).not.toContain('synopses')
    expect(off.find((g) => g.id === 'cast')!.keys).toEqual(['cast', 'kinds'])
    expect(keepGroups(KEEP_ALL, { ...full, leads: 1 })[2]!.keys).toEqual(['cast', 'kinds'])
    // The book's own kinds show when it has some (docs/templates/README.md, “Kinds”).
    expect(keepGroups(KEEP_ALL, { ...full, kinds: 0 })[2]!.keys).toEqual(['cast', 'pov'])
    // The book's own styles go with the editions that use them (4.8).
    expect(keepGroups({ ...KEEP_ALL, compile: false }, full)[4]!.keys).toEqual(['compile'])
  })

  it('counts what each group keeps, and keeps nothing a line does not show', () => {
    const g = keepGroups({ ...KEEP_ALL, plotlines: false, keywords: false }, full)
    expect(g.map((x) => [x.id, x.on])).toEqual([
      ['setup', 5],
      ['outline', 5],
      ['cast', 3],
      ['templates', 1],
      ['publish', 2],
    ])
    const kept = keptOf({ ...KEEP_ALL, binder: false }, blank)
    expect(kept).toMatchObject({
      synopses: false,
      setup: false,
      cast: false,
      pov: false,
      templates: false,
      fields: false,
      kinds: false,
      goals: false,
      structures: true,
      compile: true,
    })
  })
})
