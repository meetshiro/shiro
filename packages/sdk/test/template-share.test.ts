import { describe, expect, it } from 'vitest'
import { templatesFromFiles, zipTexts } from '@shiro/core'
import {
  checkTemplateShare,
  deleteWriterTemplate,
  describeWriterTemplate,
  duplicateWriterTemplate,
  packTemplate,
  planTemplateImport,
  readTemplateShare,
  nextSharedVersion,
  renameWriterTemplate,
  setTemplateLook,
  templateBrings,
  templateSharePackage,
  writeWriterTemplateFile,
  writerTemplatePackage,
  writerTemplates,
  type PluginPackage,
} from '../src'

// The template library and sharing by file (docs/templates/README.md, “Sharing by file” and
// “The library”): what the app's shelf, My library and Settings › Book › Templates do with the
// writer's own templates, and what `shiro template export` and `import` do, all here.

const manifest = (id: string, templates: string[], name = 'Tide book') => ({
  id,
  name,
  version: '1.0.0',
  description: 'A book template.',
  author: 'Me',
  repository: 'https://meetshiro.com',
  permissions: [],
  templates,
  contributes: {},
})

/** A book template of the writer's, as Save project as template saves it, in both languages. */
const tideBook = (): PluginPackage => ({
  manifest: manifest('my.templates.tide-book', ['tide-book']),
  files: {
    'tide-book/template.md':
      '---\ntemplate: book\nname: "Tide book"\ndescription: "A book by the sea."\ncategory: Sea\nicon: compass\nfiction: true\nsubtemplates:\n  scenes: [storm]\n---\n',
    'tide-book/template.fr.md':
      '---\ntemplate: book\nname: "Le livre des marées"\ndescription: "Un livre au bord de la mer."\ncategory: Mer\nicon: compass\nfiction: true\nsubtemplates:\n  scenes: [storm]\n---\n',
    'tide-book/scenes/storm.md':
      '---\ntemplate: scene\nname: Storm\n---\n\n> What does the storm take?\n',
    'tide-book/scenes/storm.fr.md':
      '---\ntemplate: scene\nname: Tempête\n---\n\n> Qu’emporte la tempête ?\n',
  },
})
const myTemplates = (): PluginPackage => ({
  manifest: manifest('my.templates.library', ['scenes/letter-home.md'], 'My templates'),
  files: {
    'scenes/letter-home.md': "---\ntemplate: scene\nname: 'Letter home'\n---\n\n> Who writes?\n",
    'scenes/letter-home.fr.md':
      "---\ntemplate: scene\nname: 'Lettre à la maison'\n---\n\n> Qui écrit ?\n",
  },
})
const library = () => [tideBook(), myTemplates()]
const copyName = (name: string, language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja') =>
  language === 'fr' ? `${name} (copie)` : `${name} (copy)`
const book = (p: PluginPackage, lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en') =>
  templatesFromFiles(p.files, lang).templates.find((t) => t.kind === 'book')!

describe('the writer’s templates', () => {
  it('lists every one, book and item, with its plugin', () => {
    expect(writerTemplates(library()).map((t) => `${t.plugin}:${t.kind}:${t.id}`)).toEqual([
      'my.templates.tide-book:book:tide-book',
      'my.templates.library:scene:letter-home',
    ])
  })

  it('duplicates a book template as a plugin of its own, a new id, the same content in both languages', () => {
    const c = duplicateWriterTemplate(library(), 'book', 'tide-book', copyName)!
    expect(c.id).toBe('tide-book-copy')
    const p = c.put[0]!
    expect(p.manifest.id).toBe('my.templates.tide-book-copy')
    expect(p.manifest.templates).toEqual(['tide-book-copy'])
    expect(Object.keys(p.files).sort()).toEqual([
      'tide-book-copy/scenes/storm.fr.md',
      'tide-book-copy/scenes/storm.md',
      'tide-book-copy/template.fr.md',
      'tide-book-copy/template.md',
    ])
    expect(book(p).name).toBe('Tide book (copy)')
    expect(book(p, 'fr').name).toBe('Le livre des marées (copie)')
    // Only the names changed: the subtemplates are the same files.
    expect(p.files['tide-book-copy/scenes/storm.fr.md']).toBe(
      tideBook().files['tide-book/scenes/storm.fr.md'],
    )
    expect(book(p)).toMatchObject({ category: 'Sea', icon: 'compass' })
    expect(book(p).templates.map((t) => t.id)).toEqual(['storm'])
  })

  it('duplicates an item template beside it in My templates', () => {
    const c = duplicateWriterTemplate(library(), 'scene', 'letter-home', copyName)!
    const p = c.put[0]!
    expect(p.manifest.id).toBe('my.templates.library')
    expect(p.manifest.templates).toEqual(['scenes/letter-home-copy.md', 'scenes/letter-home.md'])
    expect(p.files['scenes/letter-home-copy.fr.md']).toContain("name: 'Lettre à la maison (copie)'")
  })

  it('renames in the writer’s language without losing the other', () => {
    const fr = renameWriterTemplate(library(), 'book', 'tide-book', 'Marées hautes', 'fr')!.put[0]!
    expect(book(fr, 'fr').name).toBe('Marées hautes')
    expect(book(fr, 'en').name).toBe('Tide book')
    expect(fr.manifest).toMatchObject({ name: 'Tide book', nameFr: 'Marées hautes' })
    const en = renameWriterTemplate(library(), 'scene', 'letter-home', 'Postcard', 'en')!.put[0]!
    expect(en.files['scenes/letter-home.md']).toContain("name: 'Postcard'")
    expect(en.files['scenes/letter-home.fr.md']).toContain('Lettre à la maison')
  })

  it('sets how a scene template names its scenes, and takes it away (scene names)', () => {
    const set = describeWriterTemplate(
      library(),
      'scene',
      'letter-home',
      { names: 'Day {n:book}' },
      'en',
    )!.put[0]!
    expect(set.files['scenes/letter-home.md']).toContain("names: 'Day {n:book}'")
    expect(set.files['scenes/letter-home.md']).toContain("name: 'Letter home'")
    const gone = describeWriterTemplate(
      [tideBook(), set],
      'scene',
      'letter-home',
      { names: null },
      'en',
    )!.put[0]!
    expect(gone.files['scenes/letter-home.md']).not.toContain('names:')
    // A book template has no such key.
    const book = describeWriterTemplate(library(), 'book', 'tide-book', { names: 'number' }, 'en')!
      .put[0]!
    expect(book.files['tide-book/template.md']).not.toContain('names:')
  })

  it('sets the shelf group in the writer’s language and the icon in both', () => {
    const p = setTemplateLook(library(), 'tide-book', { category: 'Romans', icon: 'moon' }, 'fr')!
      .put[0]!
    expect(book(p, 'fr')).toMatchObject({ category: 'Romans', icon: 'moon' })
    expect(book(p, 'en')).toMatchObject({ category: 'Sea', icon: 'moon' })
    const cleared = setTemplateLook([p], 'tide-book', { icon: null }, 'en')!.put[0]!
    expect(book(cleared).icon).toBeNull()
    expect(book(cleared).category).toBe('Sea')
  })

  it('writes a subtemplate’s Markdown, and nothing that is not the template’s', () => {
    const text = '---\ntemplate: scene\nname: Storm\n---\n\n> Who is out in it?\n'
    const p = writeWriterTemplateFile(
      library(),
      'book',
      'tide-book',
      'tide-book/scenes/storm.md',
      text,
    )!.put[0]!
    expect(p.files['tide-book/scenes/storm.md']).toBe(text)
    expect(p.manifest.version).toBe('1.0.1')
    expect(
      writeWriterTemplateFile(library(), 'book', 'tide-book', 'scenes/letter-home.md', text),
    ).toBeNull()
  })

  it('deletes a book template’s plugin, and an item template’s files alone', () => {
    expect(deleteWriterTemplate(library(), 'book', 'tide-book')).toEqual({
      put: [],
      remove: ['my.templates.tide-book'],
    })
    const two = duplicateWriterTemplate(library(), 'scene', 'letter-home', copyName)!.put[0]!
    const left = deleteWriterTemplate([two], 'scene', 'letter-home')!.put[0]!
    expect(Object.keys(left.files)).toEqual([
      'scenes/letter-home-copy.md',
      'scenes/letter-home-copy.fr.md',
    ])
    // The last one takes My templates with it.
    expect(deleteWriterTemplate([myTemplates()], 'scene', 'letter-home')!.remove).toEqual([
      'my.templates.library',
    ])
  })
})

describe('Export template and Import template', () => {
  it('round-trips a book template with its subtemplates byte for byte', () => {
    const zip = packTemplate(writerTemplatePackage(library(), 'book', 'tide-book')!)
    const r = readTemplateShare({ zip }, 'Me')
    if (!r.ok) throw new Error(JSON.stringify(r.problems))
    expect(r.pkg.files).toEqual(tideBook().files)
    // Into a library that has it not: the same plugin, as the writer's own.
    const plan = planTemplateImport([myTemplates()], r.pkg, { author: 'Me' })
    if ('clashes' in plan) throw new Error('clash')
    expect(plan.put[0]!.manifest.id).toBe('my.templates.tide-book')
    expect(plan.put[0]!.files).toEqual(tideBook().files)
    expect(plan.ids).toEqual([{ kind: 'book', id: 'tide-book' }])
  })

  it('carries its editions and its style files, and refuses a style that points outside', () => {
    const style = {
      id: 'tide',
      name: 'Tide',
      fonts: { heading: 'Cinzel', body: 'Lora' },
      opening: 'rule',
    }
    const p = tideBook()
    p.files['tide-book/compile.yaml'] =
      'editions:\n  - { id: store-ebook, from: ebook, name: Store ebook, settings: { style: tide } }\n'
    p.files['tide-book/styles/tide.json'] = JSON.stringify(style)
    p.files['tide-book/styles/tide.fr.json'] = JSON.stringify({ ...style, name: 'Marée' })
    const r = readTemplateShare({ zip: packTemplate(p) }, 'Me')
    if (!r.ok) throw new Error(JSON.stringify(r.problems))
    expect(r.pkg.files).toEqual(p.files)
    expect(book(r.pkg).editions.map((e) => e.id)).toEqual(['store-ebook'])
    expect(book(r.pkg, 'fr').styles).toEqual([{ ...style, name: 'Marée' }])
    // An ornament or heading image is a file somewhere else: never fetched, the template refused.
    p.files['tide-book/styles/tide.json'] = JSON.stringify({
      ...style,
      ornament: 'https://example.com/vine.svg',
    })
    const bad = readTemplateShare({ zip: packTemplate(p) }, 'Me')
    expect(bad.ok).toBe(false)
    expect(JSON.stringify(bad)).toContain('is not one of Shiro')
  })

  it('asks when the id is already there, then replaces or keeps both', () => {
    const zip = packTemplate(writerTemplatePackage(library(), 'book', 'tide-book')!)
    const r = readTemplateShare({ zip }, 'Me')
    if (!r.ok) throw new Error('refused')
    expect(planTemplateImport(library(), r.pkg, { author: 'Me' })).toEqual({
      clashes: [{ kind: 'book', id: 'tide-book', name: 'Tide book' }],
    })
    const replace = planTemplateImport(library(), r.pkg, { author: 'Me', keep: 'replace' })
    if ('clashes' in replace) throw new Error('clash')
    expect(replace.put[0]!.manifest).toMatchObject({
      id: 'my.templates.tide-book',
      version: '1.0.1',
    })
    const both = planTemplateImport(library(), r.pkg, { author: 'Me', keep: 'both', copyName })
    if ('clashes' in both) throw new Error('clash')
    expect(both.ids).toEqual([{ kind: 'book', id: 'tide-book-2' }])
    const p = both.put[0]!
    expect(p.manifest.id).toBe('my.templates.tide-book-2')
    expect(book(p).name).toBe('Tide book (copy)')
    expect(book(p, 'fr').templates.find((t) => t.id === 'storm')?.name).toBe('Tempête')
  })

  it('exports an item template on its own and imports it into My templates', () => {
    const pkg = writerTemplatePackage(library(), 'scene', 'letter-home')!
    expect(Object.keys(pkg.files)).toEqual(['scenes/letter-home.md', 'scenes/letter-home.fr.md'])
    const r = readTemplateShare({ zip: packTemplate(pkg) }, 'Me')
    if (!r.ok) throw new Error('refused')
    expect(planTemplateImport(library(), r.pkg, { author: 'Me' })).toEqual({
      clashes: [{ kind: 'scene', id: 'letter-home', name: 'Letter home' }],
    })
    const both = planTemplateImport(library(), r.pkg, { author: 'Me', keep: 'both', copyName })
    if ('clashes' in both) throw new Error('clash')
    expect(both.put[0]!.manifest.templates).toEqual([
      'scenes/letter-home-2.md',
      'scenes/letter-home.md',
    ])
  })

  it('reads a bare template file and a book template’s folder', () => {
    const file = readTemplateShare(
      { file: 'harbour.md', text: '---\ntemplate: scene\nname: Harbour\n---\n\n> Who waits?\n' },
      'Me',
    )
    if (!file.ok) throw new Error('refused')
    expect(file.pkg.manifest).toMatchObject({
      id: 'my.templates.harbour',
      templates: ['scenes/harbour.md'],
    })
    const folder = readTemplateShare(
      {
        files: {
          'tide-book/template.md': tideBook().files['tide-book/template.md']!,
          'tide-book/scenes/storm.md': tideBook().files['tide-book/scenes/storm.md']!,
        },
      },
      'Me',
    )
    if (!folder.ok) throw new Error(JSON.stringify(folder.problems))
    expect(folder.templates.map((t) => t.id)).toEqual(['tide-book'])
  })

  it('refuses a zip with a path outside its folder', () => {
    const zip = zipTexts({
      'shiro-plugin.json': JSON.stringify(manifest('my.templates.x', ['x.md'])),
      '../escape.md': '---\ntemplate: scene\nname: X\n---\n',
    })
    expect(readTemplateShare({ zip }, 'Me')).toEqual({
      ok: false,
      problems: [{ code: 'outside', file: '../escape.md' }],
    })
    expect(readTemplateShare({ files: { '/etc/passwd.md': 'x' } }, 'Me')).toEqual({
      ok: false,
      problems: [{ code: 'outside', file: '/etc/passwd.md' }],
    })
  })

  it('refuses one larger than the gallery takes', () => {
    const zip = zipTexts({
      'shiro-plugin.json': JSON.stringify(manifest('my.templates.x', ['x.md'])),
      'x.md': `---\ntemplate: scene\nname: X\n---\n\n${'a'.repeat(5_100_000)}\n`,
    })
    expect(readTemplateShare({ zip }, 'Me')).toEqual({
      ok: false,
      problems: [{ code: 'too-large', max: 5_000_000 }],
    })
  })

  // Sharing (docs/templates/README.md, “Sharing by file”), written first: a folder or a bare file
  // is held to the limits a zip is, its size in bytes; a file that is not text refuses it, in a zip
  // too.
  it('holds a folder to 500 files and a bare file to its bytes, as a zip is held', () => {
    const many = Object.fromEntries(
      Array.from({ length: 501 }, (_, i) => [
        `t${i}.md`,
        `---\ntemplate: scene\nname: T${i}\n---\n`,
      ]),
    )
    expect(readTemplateShare({ files: many }, 'Me')).toEqual({
      ok: false,
      problems: [{ code: 'too-many', max: 500 }],
    })
    // 2.6 million "é" is 5.2 million bytes, though 2.6 million UTF-16 units.
    const text = `---\ntemplate: scene\nname: X\n---\n\n${'é'.repeat(2_600_000)}\n`
    expect(readTemplateShare({ file: 'x.md', text }, 'Me')).toEqual({
      ok: false,
      problems: [{ code: 'too-large', max: 5_000_000 }],
    })
  })

  it('refuses a file that is not text, from a folder or a zip, rather than leave it out', () => {
    const files = {
      'shiro-plugin.json': JSON.stringify(manifest('my.templates.x', ['x.md'])),
      'x.md': '---\ntemplate: scene\nname: X\n---\n',
      'cover.png': '\u0089PNG',
    }
    expect(readTemplateShare({ files }, 'Me')).toEqual({
      ok: false,
      problems: [{ code: 'not-text', file: 'cover.png' }],
    })
    expect(readTemplateShare({ zip: zipTexts(files) }, 'Me')).toEqual({
      ok: false,
      problems: [{ code: 'not-text', file: 'cover.png' }],
    })
  })

  it('refuses a template with a problem, with the parser’s reason', () => {
    const files = { ...tideBook().files }
    files['tide-book/template.md'] = files['tide-book/template.md']!.replace(
      'icon: compass',
      'icon: anchor',
    )
    const r = readTemplateShare({ zip: packTemplate({ ...tideBook(), files }) }, 'Me')
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.problems).toEqual([
      expect.objectContaining({
        code: 'check',
        file: 'tide-book',
        detail: expect.stringContaining('"icon: anchor" is not one of Shiro\'s icons'),
      }),
    ])
  })

  it('refuses anything that runs: a template carries no code', () => {
    const pkg = tideBook()
    const r = readTemplateShare(
      {
        zip: packTemplate({
          manifest: { ...pkg.manifest, main: 'main.js', permissions: ['read'] },
          files: { ...pkg.files, 'main.js': 'definePlugin(() => {})' },
        }),
      },
      'Me',
    )
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.problems).toContainEqual({ code: 'more-than-templates', layers: ['script'] })
  })
})

describe('Share link', () => {
  it('shares a book template as its plugin, an item template under a link of its own kind', () => {
    expect(templateSharePackage(library(), 'book', 'tide-book')).toEqual(tideBook())
    const scene = templateSharePackage(library(), 'scene', 'letter-home')!
    expect(scene.manifest.id).toBe('my.templates.scene.letter-home')
    expect(Object.keys(scene.files)).toEqual(['scenes/letter-home.md', 'scenes/letter-home.fr.md'])
    expect(checkTemplateShare(scene).ok).toBe(true)
  })

  it('checks what is sent as an import is checked: paths, text only, limits, no code', () => {
    const ok = checkTemplateShare(tideBook())
    expect(ok.ok).toBe(true)
    const p = tideBook()
    const refused = (files: Record<string, string>, manifest = p.manifest) => {
      const r = checkTemplateShare({ manifest, files })
      return r.ok ? [] : r.problems.map((x) => x.code)
    }
    expect(refused({ ...p.files, '../evil.md': 'x' })).toEqual(['outside'])
    expect(refused({ ...p.files, 'tide-book/cover.png': 'x' })).toEqual(['not-text'])
    const many = Object.fromEntries(
      Array.from({ length: 501 }, (_, i) => [`tide-book/notes/n${i}.txt`, '']),
    )
    expect(refused({ ...p.files, ...many })).toEqual(['too-many'])
    expect(refused({ ...p.files, 'tide-book/big.txt': 'x'.repeat(5 * 1024 * 1024 + 1) })).toEqual([
      'too-large',
    ])
    // A script is not text a template holds; an action is more than a template.
    expect(
      refused(
        { ...p.files, 'main.js': 'definePlugin(() => {})' },
        { ...p.manifest, main: 'main.js', permissions: ['read'] },
      ),
    ).toEqual(['not-text'])
    expect(
      refused(
        {
          ...p.files,
          'actions/noir.md':
            '---\nid: noir\nkind: rewrite\ntitle: Noir\n---\nAs noir: {{selection}}\n',
        },
        { ...p.manifest, actions: ['actions/noir.md'] },
      ),
    ).toEqual(['more-than-templates'])
  })

  it('goes one version past the plugin, its own version and the one last shared', () => {
    expect(nextSharedVersion(tideBook(), null).manifest.version).toBe('1.0.1')
    expect(nextSharedVersion(tideBook(), '1.0.4').manifest.version).toBe('1.0.5')
    const p = tideBook()
    p.files['tide-book/template.md'] = p.files['tide-book/template.md']!.replace(
      'fiction: true',
      "fiction: true\nversion: '2.1'",
    )
    const next = nextSharedVersion(p, '1.0.4')
    expect(next.manifest.version).toBe('2.1.1')
    expect(book(next).version).toBe('2.1.1')
    // The French file sets none, and is left as it is.
    expect(next.files['tide-book/template.fr.md']).toBe(p.files['tide-book/template.fr.md'])
  })

  it('says what a book template brings beside its subtemplates, for the preview', () => {
    const style = {
      id: 'tide',
      name: 'Tide',
      fonts: { heading: 'Cinzel', body: 'Lora' },
      opening: 'rule',
    }
    const p = tideBook()
    p.files['tide-book/binder.yaml'] =
      'cast:\n  - { name: Keeper, slot: keeper }\nnotes:\n  - { title: Tides, slot: tides }\n'
    p.files['tide-book/binder.fr.yaml'] =
      'cast:\n  - { name: Gardienne, slot: keeper }\nnotes:\n  - { title: Marées, slot: tides }\n'
    p.files['tide-book/compile.yaml'] =
      'editions:\n  - { id: store-ebook, from: ebook, name: Store ebook, settings: { style: tide } }\n'
    p.files['tide-book/styles/tide.json'] = JSON.stringify(style)
    p.files['tide-book/styles/tide.fr.json'] = JSON.stringify({ ...style, name: 'Marée' })
    p.files['tide-book/kinds/lighthouse.md'] = "---\nname: 'Lighthouse'\nicon: lamp\n---\n"
    p.files['tide-book/kinds/lighthouse.fr.md'] = "---\nname: 'Phare'\nicon: lamp\n---\n"
    const b = templateBrings(p)
    expect(b).toMatchObject({
      cast: [{ id: 'keeper', name: 'Keeper', nameFr: 'Gardienne' }],
      notes: [{ id: 'tides', name: 'Tides', nameFr: 'Marées' }],
      styles: [{ id: 'tide', name: 'Tide', nameFr: 'Marée' }],
      kinds: [{ id: 'lighthouse', name: 'Lighthouse', nameFr: 'Phare' }],
      editions: [{ id: 'store-ebook', name: 'Store ebook' }],
    })
    expect(templateBrings(myTemplates())).toBeUndefined()
  })
})
