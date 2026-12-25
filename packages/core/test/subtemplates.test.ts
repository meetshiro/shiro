import { describe, expect, it } from 'vitest'
import {
  builtinTemplates,
  parseBookTemplate,
  parseItemTemplate,
  parseTrope,
  templateGroups,
  templatesFromFiles,
  type AvailableTemplate,
  type ChapterTemplate,
  type ItemTemplate,
  type TextTemplate,
} from '../src'
import { harbour, HARBOUR } from './fixtures/subtemplates'

// Subtemplates and `for` (docs/templates/README.md, “Subtemplates” and “Template menus”), on a
// small book template of the tests' own rather than Romance.

describe('subtemplates and defaults in template.md', () => {
  it('lists the ones it names, by kind, and the defaults', () => {
    const t = harbour()
    expect(t.subtemplates).toEqual({
      chapters: ['harbour-chapter'],
      scenes: ['storm', 'meet-cute', 'letter'],
      entries: ['keeper', 'romance-lead'],
      notes: ['tide-table', 'premise'],
    })
    expect(t.defaults).toEqual({
      chapter: 'harbour-chapter',
      scene: 'storm',
      note: null,
      entry: { character: 'keeper' },
      role: { lead: 'keeper' },
    })
  })

  it('counts every template it names anywhere, without listing it', () => {
    // The binder's scene (letter), note (premise) and cast member (romance-lead) are the library's.
    const t = harbour()
    for (const [kind, id] of [
      ['scene', 'letter'],
      ['note', 'premise'],
      ['entry', 'romance-lead'],
    ] as const) {
      const it = t.templates.find((x) => x.kind === kind && x.id === id)
      expect(it, id).toBeTruthy()
      expect(it!.sources.en).toBeTruthy()
      expect(it!.sources.fr).toBeTruthy()
    }
  })

  it('takes its own folder’s template over the library’s of the same id', () => {
    const meet = harbour().templates.find((x) => x.id === 'meet-cute') as TextTemplate
    expect(meet.body).toContain('Who sees the other first, in the rain?')
    expect(meet.sources.fr).toBeUndefined()
  })

  it('keeps an answer’s subtemplates and defaults on the answer, not the template', () => {
    const t = harbour()
    const two = t.ask[0]!.choices.find((c) => c.id === 'two')!
    expect(two.subtemplates?.scenes).toEqual(['then'])
    expect(two.defaults).toEqual({ scene: 'then' })
    // The template carries it, ready to copy, but does not count it as its own.
    expect(t.templates.some((x) => x.id === 'then')).toBe(true)
    expect(t.subtemplates.scenes).not.toContain('then')
  })

  it('reads them on a trope too', () => {
    const t = parseTrope(
      [
        '---',
        'trope: second-chance',
        'name: Second chance',
        'for: [romance]',
        'subtemplates: { scenes: [the-reunion] }',
        'defaults: { scene: the-reunion, role: { lead: romance-lead } }',
        '---',
      ].join('\n'),
      'second-chance',
    )!
    expect(t.subtemplates?.scenes).toEqual(['the-reunion'])
    expect(t.defaults).toEqual({ scene: 'the-reunion', role: { lead: 'romance-lead' } })
  })

  it('refuses an id found nowhere and a default that names no subtemplate', () => {
    const files = {
      ...HARBOUR,
      'template.md': HARBOUR['template.md']!.replace(
        'scenes: [storm, meet-cute]',
        'scenes: [storm, meet-cute, nowhere]',
      ).replace('note: null', 'note: what-if'),
    }
    const r = parseBookTemplate(files, 'harbour')
    expect(r.problems).toEqual([
      'template.md: there is no scene template "nowhere" in scenes/ or the library',
      'template.md: `defaults` note is "what-if", which is no subtemplate',
    ])
    // As every problem does, it refuses the template.
    const all = templatesFromFiles(
      Object.fromEntries(Object.entries(files).map(([p, x]) => [`harbour/${p}`, x])),
      'en',
    )
    expect(all.templates.some((x) => x.id === 'harbour')).toBe(false)
    expect(all.refused.map((x) => x.template.id)).toContain('harbour')
  })

  it('refuses an answer’s default that names no subtemplate of the template or the answer', () => {
    const files = {
      ...HARBOUR,
      'template.md': HARBOUR['template.md']!.replace('scene: then', 'scene: interview'),
    }
    expect(parseBookTemplate(files, 'harbour').problems).toEqual([
      'ask timeline.two: `defaults` scene is "interview", which is no subtemplate',
    ])
  })

  it('finds a plugin’s own template before Shiro’s', () => {
    const files: Record<string, string> = {
      ...Object.fromEntries(Object.entries(HARBOUR).map(([p, x]) => [`harbour/${p}`, x])),
      'letter.md': '---\ntemplate: scene\nname: Letter\n---\n\n> The plugin’s own letter.\n',
    }
    const t = templatesFromFiles(files, 'en').templates.find((x) => x.id === 'harbour')!
    const letter = (t.kind === 'book' ? t.templates : []).find((x) => x.id === 'letter')!
    expect(letter.source).toContain('The plugin’s own letter.')
  })
})

describe('for on an item template', () => {
  it('reads the genres it is for', () => {
    const r = parseItemTemplate(
      '---\ntemplate: scene\nname: Meet cute\nfor: [romance, romantasy]\n---\n\n> Where?\n',
      'meet-cute',
    )
    expect(r.problems).toEqual([])
    expect(r.template!.for).toEqual(['romance', 'romantasy'])
    expect(
      parseItemTemplate('---\ntemplate: note\nname: Plain\n---\n', 'plain').template!.for,
    ).toEqual([])
  })

  it('refuses a genre Shiro does not know', () => {
    const r = parseItemTemplate(
      '---\ntemplate: entry\nname: Pilot\nkind: character\nfor: [space-opera]\n---\n',
      'pilot',
    )
    expect(r.problems).toEqual(['"space-opera" in `for` is not a genre'])
    expect(templatesFromFiles({ 'pilot.md': r.template!.source }, 'en').refused).toHaveLength(1)
  })
})

describe('the two groups of a menu', () => {
  const scene = (id: string, head = '') =>
    parseItemTemplate(`---\ntemplate: scene\nname: ${id}\n${head}---\n\n> ${id}?\n`, id)
      .template as ItemTemplate
  const at = (t: ItemTemplate, where: AvailableTemplate['where']) =>
    ({ ...t, where }) as AvailableTemplate
  const available = () => [
    at(scene('storm'), 'own'),
    at(scene('dock'), 'own'),
    at(scene('chase', 'for: [thriller]\n'), 'plugin'),
    at(scene('kiss', 'for: [romance]\n'), 'plugin'),
    // The book's own copy of a library template stands for it.
    at(scene('letter'), 'own'),
    ...builtinTemplates('en').filter((t) => t.kind !== 'book'),
  ]

  it('gives a romance its own first, the default at the top, then romance, then any book', () => {
    const g = templateGroups<TextTemplate>(available(), {
      kind: 'scene',
      genre: 'romance',
      defaultId: 'dock',
    })
    expect(g.book.map((t) => t.id)).toEqual(['dock', 'storm', 'letter'])
    expect(g.defaultId).toBe('dock')
    expect(g.more[0]!.id).toBe('kiss')
    expect(g.more.map((t) => t.id)).toContain('interview')
    expect(g.more.map((t) => t.id)).not.toContain('letter')
    expect(g.more.every((t) => t.kind === 'scene' && t.where !== 'own')).toBe(true)
    // Those for other genres only: the plugin's thriller scene, and Shiro's own for a mystery and
    // a romantasy.
    expect(g.elsewhere.filter((t) => t.where === 'plugin').map((t) => t.id)).toEqual(['chase'])
    expect(g.elsewhere.map((t) => t.id)).toContain('questioning')
    expect(g.elsewhere.map((t) => t.id)).toContain('the-price-paid')
    expect(g.elsewhere.some((t) => t.for.includes('romance'))).toBe(false)
    expect(g.more.map((t) => t.id)).toContain('meet-cute')
    expect(g.elsewhere.map((t) => t.id)).toContain('the-attack')
    expect(g.open).toBe(false)
  })

  it('gives a blank book an empty This book, More templates open, and every genre’s to search', () => {
    const g = templateGroups<TextTemplate>(
      available().filter((t) => t.where !== 'own'),
      { kind: 'scene', genre: null, defaultId: null },
    )
    expect(g.book).toEqual([])
    expect(g.defaultId).toBeNull()
    expect(g.open).toBe(true)
    expect(g.more.some((t) => t.for.length > 0)).toBe(false)
    expect(g.elsewhere.filter((t) => t.where === 'plugin').map((t) => t.id)).toEqual([
      'chase',
      'kiss',
    ])
    expect(g.elsewhere.map((t) => t.id)).toContain('meet-cute')
    expect(g.elsewhere.every((t) => t.for.length > 0)).toBe(true)
    expect(g.elsewhere.map((t) => t.id)).toContain('the-first-wrong-thing')
  })

  it('offers a blank book every genre’s chapter templates, none being for any book (docs/templates/README.md, “Template menus”)', () => {
    const g = templateGroups<ChapterTemplate>(
      builtinTemplates('en').map((t) => ({ ...t, where: 'builtin' as const })),
      { kind: 'chapter', genre: null, defaultId: null },
    )
    expect(g.more.map((t) => t.id)).toContain('tv-act')
    expect(g.elsewhere).toEqual([])
  })

  it('marks no default that is not in the book', () => {
    const g = templateGroups(available(), { kind: 'scene', genre: 'romance', defaultId: 'kiss' })
    expect(g.defaultId).toBeNull()
    expect(g.book[0]!.id).toBe('storm')
  })

  it('keeps one kind of entry for World › New entry of that kind', () => {
    const g = templateGroups(builtinTemplates('en'), {
      kind: 'entry',
      genre: null,
      entryKind: 'place',
    })
    expect(g.more.length).toBeGreaterThan(0)
    expect(g.more.every((t) => t.kind === 'entry' && t.entryKind === 'place')).toBe(true)
  })
})
