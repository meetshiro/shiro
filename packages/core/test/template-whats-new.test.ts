import { describe, expect, it } from 'vitest'
import {
  additionItems,
  applyBookTemplate,
  applyWhatsNew,
  isNewerTemplate,
  MemoryFs,
  parseBookTemplate,
  readPluginTemplates,
  skipWhatsNew,
  templateAdditions,
  templateCopyHash,
  templateStructures,
  templateVersionOf,
  Vault,
  whatsNew,
  type BookTemplate,
} from '../src'
import { HARBOUR } from './fixtures/subtemplates'

// What's new in this template (docs/templates/README.md, “What's new”): a book keeps its template's
// version and the hash of each subtemplate as copied; a newer version offers what the book lacks,
// the new version of a subtemplate it never edited, and a copy beside one the writer edited.

const starter = { chapter: 'Chapter 1', scene: 'Scene 1' }
const copyName = (name: string, lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja') =>
  lang === 'fr' ? `${name} (nouvelle version)` : `${name} (new version)`

/** Harbour at `version`, with `edit` applied to its files. */
function harbourAt(
  version: string | null,
  edit: (files: Record<string, string>) => void = () => {},
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en',
): BookTemplate {
  const files = { ...HARBOUR }
  if (version)
    files['template.md'] = files['template.md']!.replace(
      'name: Harbour\n',
      `name: Harbour\nversion: '${version}'\n`,
    )
  edit(files)
  const r = parseBookTemplate(files, 'harbour', language)
  if (!r.template || r.problems.length) throw new Error(r.problems.join('; '))
  return r.template
}

/** Version 1.1: a new scene template, a new note, a storm that asks more, and no tide table. */
const harbourNext = (version = '1.1', language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en') =>
  harbourAt(
    version,
    (f) => {
      f['template.md'] = f['template.md']!.replace(
        'scenes: [storm, meet-cute]',
        'scenes: [storm, meet-cute, landfall]',
      ).replace('  notes: [tide-table]\n', '')
      delete f['notes/tide-table.md']
      f['chapters/harbour-chapter.md'] = f['chapters/harbour-chapter.md']!.replace(
        'template: tide-table, ',
        '',
      )
      f['binder.yaml'] = f['binder.yaml']!.replace(
        '  - { title: Premise, template: premise }\n',
        '  - { title: Premise, template: premise }\n  - { title: Charts }\n',
      )
      f['scenes/landfall.md'] = '---\ntemplate: scene\nname: Landfall\n---\n\n> Who is waiting?\n'
      f['scenes/storm.md'] = f['scenes/storm.md']!.replace(
        '> What does the storm keep them from?',
        '> What does the storm keep them from?\n\n> Who would they call, if the line held?',
      )
      f['scenes/storm.fr.md'] = f['scenes/storm.fr.md']!.replace(
        '> Qu’est-ce que la tempête les empêche de faire ?',
        '> Qu’est-ce que la tempête les empêche de faire ?\n\n> Qui appelleraient-ils ?',
      )
    },
    language,
  )

async function bookFrom(t: BookTemplate) {
  const v = await Vault.create(new MemoryFs(), {
    title: 'Low Water',
    book: { genre: 'romance', fiction: true, shape: 'book', format: 'prose' },
    language: t.language,
  })
  await applyBookTemplate(v, {
    template: t,
    book: null,
    scene: null,
    target: 80000,
    start: 'chapters',
    starter,
    answers: {},
  })
  return v
}

const ids = (n: Awaited<ReturnType<typeof whatsNew>>) => n?.items.map((i) => i.id) ?? []

describe('a template’s version', () => {
  it('is read from template.md, and a number with a dot is refused', () => {
    expect(harbourAt('1.10').version).toBe('1.10')
    expect(harbourAt(null).version).toBeNull()
    const two = parseBookTemplate(
      {
        ...HARBOUR,
        'template.md': HARBOUR['template.md']!.replace(
          'name: Harbour\n',
          'name: Harbour\nversion: 2\n',
        ),
      },
      'harbour',
    )
    expect(two.template?.version).toBe('2')
    expect(two.problems).toEqual([])
    for (const [line, problem] of [
      [
        'version: 1.10',
        "`version` 1.1 is a number: write it in quotes ('1.10'), or 1.10 reads as 1.1",
      ],
      ['version: soon', '`version` is numbers joined by dots, such as 1.4.0'],
    ] as const) {
      const r = parseBookTemplate(
        {
          ...HARBOUR,
          'template.md': HARBOUR['template.md']!.replace(
            'name: Harbour\n',
            `name: Harbour\n${line}\n`,
          ),
        },
        'harbour',
      )
      expect(r.problems).toEqual([problem])
    }
  })

  it('is its plugin’s when template.md has none, the writer’s own included', () => {
    const files = Object.fromEntries(Object.entries(HARBOUR).map(([p, x]) => [`harbour/${p}`, x]))
    const plugin = { id: 'my.templates.harbour', name: 'Harbour', version: '0.0.3' }
    const book = readPluginTemplates(files, ['harbour'], plugin, 'en').templates.find(
      (x) => x.id === 'harbour',
    ) as BookTemplate
    expect(book.version).toBe('0.0.3')
    // Its own wins.
    files['harbour/template.md'] = files['harbour/template.md']!.replace(
      'name: Harbour\n',
      "name: Harbour\nversion: '2.0'\n",
    )
    const own = readPluginTemplates(files, ['harbour'], plugin, 'en').templates.find(
      (x) => x.id === 'harbour',
    ) as BookTemplate
    expect(own.version).toBe('2.0')
  })

  it('compares part by part, as numbers', () => {
    expect(isNewerTemplate('1.10', '1.9')).toBe(true)
    expect(isNewerTemplate('1.9', '1.10')).toBe(false)
    expect(isNewerTemplate('1.0', '1')).toBe(false)
    expect(isNewerTemplate('1.0.1', '1')).toBe(true)
    // A template with no version is never newer; a book with none has any version as older.
    expect(isNewerTemplate(null, '1')).toBe(false)
    expect(isNewerTemplate('1', null)).toBe(true)
  })
})

describe('a book made from a template', () => {
  it('keeps the template’s id and version, and the hash of each file it copied', async () => {
    const v = await bookFrom(harbourAt('1.0'))
    expect(v.project.template).toBe('harbour')
    expect(templateVersionOf(v.project)).toBe('1.0')
    const copies = v.project.template_copies!
    for (const path of ['Templates/Scenes/storm.md', 'Templates/Scenes/storm.fr.md']) {
      expect(copies[path]).toBe(templateCopyHash(await v.fs.read(path)))
    }
    // A template with no version: nothing to keep.
    const none = await bookFrom(harbourAt(null))
    expect(none.project.template_version).toBeUndefined()
  })
})

describe('what’s new in a newer version', () => {
  it('lists exactly what templateAdditions gives, then the updated subtemplates', async () => {
    const v = await bookFrom(harbourAt('1.0'))
    const next = harbourNext()
    const news = await whatsNew(v, next)
    const adds = await templateAdditions(
      v,
      next,
      {},
      undefined,
      templateStructures(next, 'en').book,
    )
    expect(news!.from).toBe('1.0')
    expect(news!.to).toBe('1.1')
    expect(news!.additions).toEqual(adds)
    expect(ids(news)).toEqual([
      ...additionItems(adds).map((i) => i.id),
      'update:chapter:harbour-chapter',
      'update:scene:storm',
    ])
    expect(additionItems(adds).map((i) => i.id)).toEqual([
      'note:note.charts',
      'template:scene:landfall',
    ])
  })

  it('offers nothing when the versions are equal, the template older, versionless or another', async () => {
    const v = await bookFrom(harbourAt('1.1'))
    expect(await whatsNew(v, harbourNext('1.1'))).toBeNull()
    expect(await whatsNew(v, harbourNext('1.0.9'))).toBeNull()
    expect(await whatsNew(v, harbourAt(null))).toBeNull()
    const other = { ...harbourNext('9'), id: 'lighthouse' }
    expect(await whatsNew(v, other)).toBeNull()
  })

  it('replaces an unedited subtemplate in both languages, and keeps the new hash', async () => {
    const v = await bookFrom(harbourAt('1.0'))
    const next = harbourNext()
    const news = await whatsNew(v, next)
    const storm = news!.updates.find((u) => u.id === 'storm')!
    expect(storm.files.map((f) => f.language)).toEqual(['en', 'fr'])
    expect(storm.files[0]!.book).not.toContain('if the line held')
    expect(storm.files[0]!.template).toContain('if the line held')
    await applyWhatsNew(v, next, { ids: ['update:scene:storm'], copyName })
    const en = await v.fs.read('Templates/Scenes/storm.md')
    const fr = await v.fs.read('Templates/Scenes/storm.fr.md')
    expect(en).toContain('Who would they call, if the line held?')
    expect(fr).toContain('Qui appelleraient-ils ?')
    expect(v.project.template_copies!['Templates/Scenes/storm.md']).toBe(templateCopyHash(en))
    expect(v.project.template_copies!['Templates/Scenes/storm.fr.md']).toBe(templateCopyHash(fr))
    // What it did not take stays offered, and the book keeps its version until it has it all.
    expect(ids(await whatsNew(v, next))).toEqual([
      'note:note.charts',
      'template:scene:landfall',
      'update:chapter:harbour-chapter',
    ])
    expect(templateVersionOf(v.project)).toBe('1.0')
  })

  it('leaves an edited subtemplate alone and adds the new one beside it, once', async () => {
    const v = await bookFrom(harbourAt('1.0'))
    const mine = (await v.fs.read('Templates/Scenes/storm.md')).replace(
      '> What does the storm keep them from?',
      '> What does the storm take from Mara?',
    )
    await v.fs.write('Templates/Scenes/storm.md', mine)
    const next = harbourNext()
    const news = await whatsNew(v, next)
    expect(news!.updates.map((u) => u.id)).toEqual(['harbour-chapter'])
    expect(news!.copies.map((c) => c.id)).toEqual(['storm'])
    const done = await applyWhatsNew(v, next, { ids: ['copy:scene:storm'], copyName })
    expect(done.copies).toEqual([{ kind: 'scene', id: 'storm-new', of: 'storm' }])
    expect(await v.fs.read('Templates/Scenes/storm.md')).toBe(mine)
    const copy = await v.fs.read('Templates/Scenes/storm-new.md')
    expect(copy).toContain("name: 'Storm (new version)'")
    expect(copy).toContain('if the line held')
    expect(await v.fs.read('Templates/Scenes/storm-new.fr.md')).toContain(
      "name: 'Tempête (nouvelle version)'",
    )
    // Taken: not offered again, and the writer's copy is still theirs.
    const after = await whatsNew(v, next)
    expect(ids(after)).toEqual([
      'note:note.charts',
      'template:scene:landfall',
      'update:chapter:harbour-chapter',
    ])
  })

  it('treats a copy with no hash kept as edited', async () => {
    const v = await bookFrom(harbourAt('1.0'))
    const {
      ['Templates/Scenes/storm.md']: _e,
      ['Templates/Scenes/storm.fr.md']: _f,
      ...rest
    } = v.project.template_copies!
    void _e
    void _f
    await v.saveProject({ template_copies: rest })
    const news = await whatsNew(v, harbourNext())
    expect(news!.updates.map((u) => u.id)).toEqual(['harbour-chapter'])
    expect(news!.copies.map((c) => c.id)).toEqual(['storm'])
  })

  it('keeps a subtemplate the new version dropped, and never touches the book’s text', async () => {
    const v = await bookFrom(harbourAt('1.0'))
    const scene = v.manuscript.children[0]!.children[0]!
    await v.saveScene(scene.id, 'Mara walked down to the harbour.\n')
    const fs = v.fs as MemoryFs
    const before = new Map(
      [...fs.files]
        .filter(([p]) => !p.startsWith('.shiro/') && !p.startsWith('Templates/'))
        .map(([p, f]) => [p, f.text]),
    )
    const next = harbourNext()
    const news = await whatsNew(v, next)
    const done = await applyWhatsNew(v, next, { ids: ids(news), copyName })
    expect(done.done).toBe(true)
    expect(templateVersionOf(v.project)).toBe('1.1')
    expect(await v.fs.read('Templates/Notes/tide-table.md')).toContain('When is high water')
    for (const [path, text] of before) expect(fs.files.get(path)?.text, path).toBe(text)
    // Applied: the note and the new scene template are the book's.
    expect(v.notes.children.map((n) => n.title)).toContain('Charts')
    expect(await v.fs.exists('Templates/Scenes/landfall.md')).toBe(true)
    expect(await whatsNew(v, next)).toBeNull()
  })

  it('stops after Skip this version, until a still newer one', async () => {
    const v = await bookFrom(harbourAt('1.0'))
    await skipWhatsNew(v, harbourNext())
    expect(templateVersionOf(v.project)).toBe('1.1')
    expect(await whatsNew(v, harbourNext())).toBeNull()
    // Nothing was added.
    expect(await v.fs.exists('Templates/Scenes/landfall.md')).toBe(false)
    expect(ids(await whatsNew(v, harbourNext('1.2')))).toEqual([
      'note:note.charts',
      'template:scene:landfall',
      'update:chapter:harbour-chapter',
      'update:scene:storm',
    ])
  })
})
