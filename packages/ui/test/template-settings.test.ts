import {
  builtinTemplates,
  listTrash,
  readOwnTemplates,
  setFolderTemplate,
  setTemplateDefault,
  templateDefaultsOf,
  type AvailableTemplate,
  type ItemTemplate,
} from '@shiro/core'
import { describe, expect, it } from 'vitest'
import {
  defaultChange,
  defaultTargets,
  duplicateOf,
  duplicateTemplate,
  freeId,
  libraryList,
  ownTemplateFile,
  removeTemplate,
  renamedSource,
  rolesFor,
  takenIds,
  templateRows,
} from '../src/components/templates/templateSettings'
import { book, entry, note, scene, tpl } from './template-fixtures'

// Settings › Book › Templates (docs/templates/README.md, “Templates in Settings”): what the page
// lists and what each of its actions writes.

describe('the book’s templates by kind', () => {
  it('lists the book’s own by kind, scenes, entries then notes, and leaves the library out', () => {
    const all = [
      note('premise', 'Premise'),
      scene('meet-cute', 'Meet cute'),
      entry('romance-lead', 'Romance lead', 'character'),
      scene('letter', 'Letter', '', 'builtin'),
    ]
    const g = templateRows(all, {}, [])
    expect(g.map((x) => x.kind)).toEqual(['scene', 'entry', 'note'])
    expect(g[0]!.rows.map((r) => r.template.id)).toEqual(['meet-cute'])
  })

  it('gives a book with no templates of its own no group, for the empty state', () => {
    expect(templateRows([scene('letter', 'Letter', '', 'builtin')], {}, [])).toEqual([])
  })

  it('has one switch for a scene or a note, and one per kind and cast role for an entry', () => {
    expect(defaultTargets(scene('a', 'A'), ['lead'])).toEqual([{ kind: 'scene' }])
    expect(defaultTargets(note('b', 'B'), ['lead'])).toEqual([{ kind: 'note' }])
    expect(defaultTargets(entry('c', 'C', 'place'), ['lead'])).toEqual([
      { kind: 'entry', entryKind: 'place' },
    ])
    expect(defaultTargets(entry('d', 'D', 'character'), ['supporting', 'lead'])).toEqual([
      { kind: 'entry', entryKind: 'character' },
      { kind: 'role', role: 'lead' },
      { kind: 'role', role: 'supporting' },
    ])
  })

  it('offers a role default for the roles of the cast, and those with a default already', () => {
    expect(rolesFor([{ role: 'supporting' }], { role: { lead: 'x' } })).toEqual([
      'lead',
      'supporting',
    ])
    expect(rolesFor([], {})).toEqual([])
  })

  it('marks the default for each target, one template per target', () => {
    const all = [scene('meet-cute', 'Meet cute'), scene('first-kiss', 'First kiss')]
    const g = templateRows(all, { scene: 'first-kiss' }, [])
    expect(g[0]!.rows.map((r) => [r.template.id, r.switches[0]!.on])).toEqual([
      ['meet-cute', false],
      ['first-kiss', true],
    ])
    // A plain default (`null`) leaves every switch off.
    expect(templateRows(all, { scene: null }, [])[0]!.rows.every((r) => !r.switches[0]!.on)).toBe(
      true,
    )
  })

  it('sets a default when its switch goes on, and clears it when it goes off', () => {
    expect(defaultChange('meet-cute', true)).toEqual({ set: 'meet-cute' })
    expect(defaultChange('meet-cute', false)).toEqual({ clear: true })
  })
})

describe('Add from the library', () => {
  const all = [
    scene('meet-cute', 'Meet cute', 'for: [romance]\n', 'builtin'),
    scene('letter', 'Letter', '', 'builtin'),
    scene('the-body', 'The body', 'for: [mystery]\n', 'builtin'),
    scene('own', 'Own', '', 'own'),
    scene('own', 'Own', '', 'builtin'),
    note('premise', 'Premise', 'builtin'),
  ]

  it('lists what the book lacks, this genre first, then any book’s, then other genres', () => {
    const l = libraryList(all, 'romance')
    expect(l.more.map((x) => x.id)).toEqual(['meet-cute', 'letter', 'premise'])
    expect(l.elsewhere.map((x) => x.id)).toEqual(['the-body'])
  })

  it('finds by name or description, accents and case aside', () => {
    expect(libraryList(all, 'romance', 'BODY').elsewhere.map((x) => x.id)).toEqual(['the-body'])
    expect(libraryList(all, 'romance', 'body').more).toEqual([])
    expect(libraryList([scene('x', 'Élan')], null, 'elan').more).toEqual([])
    expect(libraryList([scene('x', 'Élan', '', 'builtin')], null, 'elan').more).toHaveLength(1)
  })
})

describe('Duplicate', () => {
  it('finds a free id', () => {
    expect(freeId('a-copy', new Set())).toBe('a-copy')
    expect(freeId('a-copy', new Set(['a-copy', 'a-copy-2']))).toBe('a-copy-3')
  })

  it('renames the front matter and keeps the rest as written', () => {
    expect(renamedSource("---\ntemplate: scene\nname: 'A'\n---\n\nBody\n", "Ann's")).toBe(
      "---\ntemplate: scene\nname: 'Ann''s'\n---\n\nBody\n",
    )
    expect(renamedSource('---\ntemplate: note\n---\nBody', 'B')).toBe(
      "---\ntemplate: note\nname: 'B'\n---\nBody",
    )
  })

  it('copies both languages, each under a name in its own language, with a new id', () => {
    const fr = "---\ntemplate: scene\nname: 'La rencontre'\n---\n\n> Où ?\n"
    const x = tpl(
      'meet-cute',
      "---\ntemplate: scene\nname: 'Meet cute'\n---\n\n> Where?\n",
      'own',
      fr,
    )
    const copy = duplicateOf(x, new Set(['meet-cute', 'meet-cute-copy']), (name, lang) =>
      lang === 'fr' ? `${name} (copie)` : `${name} (copy)`,
    )
    expect(copy.id).toBe('meet-cute-copy-2')
    expect(copy.name).toBe('Meet cute (copy)')
    expect(copy.sources.en).toContain("name: 'Meet cute (copy)'")
    expect(copy.sources.fr).toContain("name: 'La rencontre (copie)'")
    expect(copy.sources.fr).toContain('> Où ?')
  })

  it('writes the copy into the book, beside the template', async () => {
    const v = await book()
    const x = builtinTemplates('en').find(
      (y): y is AvailableTemplate<ItemTemplate> => y.kind === 'scene' && y.id === 'meet-cute',
    )!
    const taken = takenIds('scene', builtinTemplates('en'))
    await duplicateTemplate(v, x, taken, (n) => `${n} (copy)`)
    const own = (await readOwnTemplates(v.fs, 'en')).templates
    expect(own.map((y) => [y.id, y.name])).toEqual([['meet-cute-copy', 'Meet cute (copy)']])
    expect(await v.fs.exists('Templates/Scenes/meet-cute-copy.fr.md')).toBe(true)
  })
})

describe('Edit and Remove from this book', () => {
  it('finds the file of a template in its folder or in Templates itself', async () => {
    const v = await book()
    await v.fs.mkdir('Templates/Scenes')
    await v.fs.write('Templates/Scenes/a.md', "---\ntemplate: scene\nname: 'A'\n---\n")
    await v.fs.write('Templates/b.fr.md', "---\ntemplate: scene\nname: 'B'\n---\n")
    expect(await ownTemplateFile(v, { kind: 'scene', id: 'a', language: 'en' })).toBe(
      'Templates/Scenes/a.md',
    )
    expect(await ownTemplateFile(v, { kind: 'scene', id: 'b', language: 'fr' })).toBe(
      'Templates/b.fr.md',
    )
    expect(await ownTemplateFile(v, { kind: 'note', id: 'a', language: 'en' })).toBeNull()
  })

  it('sends both files to the trash, clears its defaults, and Undo puts everything back', async () => {
    const v = await book()
    await v.fs.mkdir('Templates/Scenes')
    await v.fs.write('Templates/Scenes/kiss.md', "---\ntemplate: scene\nname: 'Kiss'\n---\n")
    await v.fs.write('Templates/Scenes/kiss.fr.md', "---\ntemplate: scene\nname: 'Baiser'\n---\n")
    await setTemplateDefault(v, { kind: 'scene' }, 'kiss')
    const chapter = await v.createFolder(v.manuscript.id, 'One')
    await setFolderTemplate(v, chapter.id, 'scene', 'kiss')

    const { removed, undo } = await removeTemplate(v, { kind: 'scene', id: 'kiss' })
    expect(removed.defaults).toEqual([{ kind: 'scene' }])
    expect(removed.folders).toEqual([chapter.id])
    expect(await v.fs.exists('Templates/Scenes/kiss.md')).toBe(false)
    expect(templateDefaultsOf(v.project).scene).toBeUndefined()
    expect(await listTrash(v.fs)).toHaveLength(1)

    await undo()
    expect(await v.fs.exists('Templates/Scenes/kiss.md')).toBe(true)
    expect(await v.fs.exists('Templates/Scenes/kiss.fr.md')).toBe(true)
    expect(templateDefaultsOf(v.project).scene).toBe('kiss')
    expect(v.node(chapter.id)?.meta.template).toBe('kiss')
    expect(await listTrash(v.fs)).toHaveLength(0)
  })
})
