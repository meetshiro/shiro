import { describe, expect, it } from 'vitest'
import {
  addFromTemplate,
  additionItems,
  allStyles,
  applyBookTemplate,
  bookFor,
  bookTemplateFiles,
  builtinTemplates,
  designOf,
  editionPath,
  editionSettings,
  findStyle,
  MemoryFs,
  newEdition,
  nextBookTemplate,
  parseBookTemplate,
  readEditions,
  readStyles,
  saveEditionSettings,
  scriptDocument,
  templateAdditions,
  templateBook,
  templateStructures,
  toScriptTypst,
  Vault,
  writeEditions,
  writeStyle,
  type BookTemplate,
  type Edition,
  type ExportStyle,
} from '../src'

// Editions and styles in a book template (docs/templates/README.md, “Editions and styles”):
// `compile.yaml` names the book's own editions and the styles they use, `compile.fr.yaml` is the
// French book's, and the script templates ship their formats' editions.

const head = '---\ntemplate: book\nname: Tides\n---\n'
const tideStyle: ExportStyle = {
  id: 'tide',
  name: 'Tide',
  fonts: { heading: 'Cinzel', body: 'Lora' },
  opening: 'rule',
  ornament: 'fleuron',
  dropCaps: true,
}
const compileYaml = [
  'presets:',
  '  manuscript: { fontSize: 12, leading: 2 }',
  'editions:',
  '  - id: store-ebook',
  '    from: ebook',
  "    name: 'Store ebook'",
  '    stores: [kindle, kobo]',
  '    settings: { style: tide, dropCaps: true }',
  '  - { id: proof, from: print-6x9, name: Proof, settings: { style: hearth } }',
  '',
].join('\n')
const files = (more: Record<string, string> = {}): Record<string, string> => ({
  'template.md': head,
  'compile.yaml': compileYaml,
  'styles/tide.json': JSON.stringify(tideStyle),
  ...more,
})
const parse = (f: Record<string, string>, lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en') =>
  parseBookTemplate(f, 'tides', lang)

const starter = { chapter: 'Chapter 1', scene: 'Scene 1' }
async function bookFrom(
  t: BookTemplate,
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en',
  title = 'High Water',
) {
  const v = await Vault.create(new MemoryFs(), { title, book: templateBook(t), language: lang })
  await applyBookTemplate(v, {
    template: t,
    book: templateStructures(t, lang).book,
    scene: null,
    target: t.target,
    start: t.start,
    starter,
    available: builtinTemplates(lang).filter((x) => x.kind !== 'book') as never,
  })
  return v
}
const ids = (list: Edition[]) => list.map((e) => e.id)

describe('compile.yaml', () => {
  it('reads presets, editions and the styles they name', () => {
    const r = parse(files())
    expect(r.problems).toEqual([])
    const t = r.template!
    expect(t.compile).toEqual({ manuscript: { fontSize: 12, leading: 2 } })
    expect(t.editions).toEqual([
      {
        id: 'store-ebook',
        kind: 'book',
        from: 'ebook',
        name: 'Store ebook',
        stores: ['kindle', 'kobo'],
        settings: { style: 'tide', dropCaps: true },
      },
      {
        id: 'proof',
        kind: 'book',
        from: 'print-6x9',
        name: 'Proof',
        settings: { style: 'hearth' },
      },
    ])
    expect(t.styles).toEqual([tideStyle])
  })

  it.each([
    ['ebook: { dropCaps: true }', '"ebook" is a preset: its settings go under `presets`'],
    ['presets: { paperback: {} }', '"paperback" is not a preset'],
    [
      'presets: { ebook: { dropcaps: true } }',
      'presets.ebook: "dropcaps" is not a compile setting',
    ],
    ['presets: { ebook: { fontSize: big } }', 'presets.ebook: "fontSize" is a number'],
    ['presets: { ebook: { format: odt } }', '"format: odt" must be one of'],
    ['presets: { ebook: { front: { cover: true } } }', '`front.cover` is not yes or no'],
    ['presets: { ebook: { exclude: [a] } }', '`exclude` names a book’s own chapters'],
    [
      'presets: { ebook: { style: sea } }',
      '"style: sea" is none of Shiro’s styles, and not in styles/',
    ],
    ['editions: { a: 1 }', '`editions` is a list'],
    ['editions: [{ from: ebook }]', 'an edition needs an `id`'],
    ['editions: [{ id: ebook, from: ebook }]', 'editions.ebook: "ebook" is a preset'],
    ['editions: [{ id: a, from: paperback }]', 'editions.a: `from` is the preset it starts from'],
    ['editions: [{ id: a, from: ebook }, { id: a, from: ebook }]', 'editions.a: a second "a"'],
    [
      'editions: [{ id: a, from: ebook, hidden: true }]',
      'editions.a: "hidden" is not an edition’s',
    ],
    ['editions: [{ id: a, kind: bible, from: ebook }]', 'box sets and bibles are a series’'],
    ['editions: [{ id: a, from: ebook, stores: [amazon] }]', '`stores` is a list of'],
    ['editions: [{ id: a, from: ebook, settings: { style: sea } }]', '"style: sea" is none of'],
  ])('refuses %s', (yaml, why) => {
    const r = parse({ 'template.md': head, 'compile.yaml': `${yaml}\n` })
    expect(r.problems.join('\n').replace(/'/g, '’')).toContain(why)
  })

  it.each([
    [{ ...tideStyle, id: 'sea' }, 'its `id` is "sea", not "tide"'],
    [{ ...tideStyle, headingImage: 'assets/wave.png' }, 'an image in a book'],
    [{ ...tideStyle, ornament: 'assets/wave.png' }, 'is not one of Shiro’s ornaments'],
    [{ ...tideStyle, colour: 'blue' }, '"colour" is not a style’s'],
  ])('refuses a style file with %j', (style, why) => {
    const r = parse(files({ 'styles/tide.json': JSON.stringify(style) }))
    expect(r.problems.join('\n').replace(/'/g, '’')).toContain(why)
  })

  it('refuses a style file in Shiro’s name, or one that is not JSON', () => {
    const r = parse({
      'template.md': head,
      'styles/hearth.json': JSON.stringify({ ...tideStyle, id: 'hearth' }),
      'styles/sea.json': '{ id: sea',
    })
    expect(r.problems.join('\n')).toContain('"hearth" is one of Shiro\'s styles')
    expect(r.problems.join('\n')).toContain('styles/sea.json:')
  })

  it('gives a French book compile.fr.yaml and the French style, else the English ones', () => {
    const f = files({
      'compile.fr.yaml': compileYaml.replace("'Store ebook'", "'Livre des librairies'"),
      'styles/tide.fr.json': JSON.stringify({ ...tideStyle, name: 'Marée' }),
    })
    const fr = parse(f, 'fr').template!
    expect(fr.editions[0]!.name).toBe('Livre des librairies')
    expect(fr.styles[0]!.name).toBe('Marée')
    expect(parse(f, 'en').template!.editions[0]!.name).toBe('Store ebook')
    // No French file: the English one.
    expect(parse(files(), 'fr').template!.editions[0]!.name).toBe('Store ebook')
  })
})

describe('a book made from the template', () => {
  it('has its editions after the shipped ones, its style, and their settings, once', async () => {
    const t = parse(files()).template!
    const v = await bookFrom(t)
    const list = await readEditions(v.fs, 'book')
    expect(ids(list)).toEqual([
      'kdp-ebook',
      'kdp-paperback',
      'kdp-hardcover',
      'ebook',
      'print-5.5x8.5',
      'print-6x9',
      'manuscript',
      'large-print',
      'markdown',
      'store-ebook',
      'proof',
    ])
    const ebook = list.find((e) => e.id === 'store-ebook')!
    expect(ebook).toEqual({
      id: 'store-ebook',
      kind: 'book',
      from: 'ebook',
      name: 'Store ebook',
      stores: ['kindle', 'kobo'],
    })
    const s = await editionSettings(v.fs, ebook, 'en')
    expect(s).toMatchObject({ format: 'epub', style: 'tide', dropCaps: true })
    expect(findStyle(await allStyles(v.fs), s.style)).toMatchObject({ home: 'book' })
    expect(await readStyles(v.fs)).toEqual([tideStyle])
    expect(JSON.parse(await v.fs.read(editionPath('manuscript')))).toEqual({
      fontSize: 12,
      leading: 2,
    })
    // Publish opens on its first edition.
    expect(v.project.publish).toMatchObject({ preset: 'store-ebook' })
    // Added again: nothing twice.
    await addFromTemplate(v, { template: t })
    expect(ids(await readEditions(v.fs, 'book')).filter((x) => x === 'store-ebook')).toHaveLength(1)
  })

  it('keeps the book’s own edition, settings and style on a clash', async () => {
    const t = parse(files()).template!
    const v = await Vault.create(new MemoryFs(), { title: 'Low Water', language: 'en' })
    const mine: Edition = { id: 'store-ebook', kind: 'book', from: 'kdp-ebook', name: 'Mine' }
    await writeEditions(v.fs, [mine])
    await saveEditionSettings(
      v.fs,
      mine,
      { ...(await editionSettings(v.fs, mine, 'en')), fontSize: 14 },
      'en',
    )
    await writeStyle(v.fs, { ...tideStyle, name: 'My tide', opening: 'band' })
    const add = await templateAdditions(v, t)
    expect(ids(add.editions)).toEqual(['proof'])
    expect(add.styles).toEqual([])
    await addFromTemplate(v, { template: t })
    const list = await readEditions(v.fs, 'book')
    expect(list).toEqual([mine, { id: 'proof', kind: 'book', from: 'print-6x9', name: 'Proof' }])
    expect(await editionSettings(v.fs, mine, 'en')).toMatchObject({ fontSize: 14, format: 'epub' })
    expect((await readStyles(v.fs))[0]).toMatchObject({ name: 'My tide', opening: 'band' })
  })

  it('offers the editions and styles it lacks, one line each (Add from a template, What’s new)', async () => {
    const t = parse(files()).template!
    const v = await Vault.create(new MemoryFs(), { title: 'Low Water', language: 'en' })
    const items = additionItems(await templateAdditions(v, t)).filter(
      (i) => i.group === 'editions' || i.group === 'styles',
    )
    expect(items).toEqual([
      { id: 'edition:store-ebook', group: 'editions', name: 'Store ebook' },
      { id: 'edition:proof', group: 'editions', name: 'Proof' },
      { id: 'style:tide', group: 'styles', name: 'Tide' },
    ])
  })
})

describe('the script templates ship their formats', () => {
  const script = async (id: string, lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja') => {
    const t = builtinTemplates(lang).find((x) => x.id === id) as BookTemplate
    const v = await bookFrom(t, lang, 'The Long Night')
    const list = await readEditions(v.fs, 'book', true)
    const opened = list.find((e) => e.id === (v.project.publish as { preset: string }).preset)!
    return { t, v, list, opened, settings: await editionSettings(v.fs, opened, lang) }
  }
  const industry = {
    format: 'pdf',
    script: true,
    fontSize: 12,
    leading: 1,
    headers: false,
    recto: false,
    front: { title: true, copyright: false, dedication: false, epigraph: false, toc: false },
    back: { alsoBy: false, readingOrder: false, about: false, newsletter: false },
  }

  it.each([
    ['feature-film', 'spec-script', 'Spec script', 'Scénario'],
    ['tv-hour', 'episode-script', 'Episode script', 'Scénario de l’épisode'],
    ['half-hour', 'episode-script', 'Episode script', 'Scénario de l’épisode'],
  ])('%s: industry pages, Courier 12 on Letter, A4 in French', async (id, edition, en, fr) => {
    for (const [lang, name] of [
      ['en', en],
      ['fr', fr],
    ] as const) {
      const { v, list, opened, settings } = await script(id, lang)
      expect(opened).toEqual({ id: edition, kind: 'book', from: 'script-pdf', name })
      // The shipped script editions stay, the template's after them.
      expect(ids(list)).toEqual(['script-pdf', 'final-draft', 'fountain', 'script-word', edition])
      expect(settings).toMatchObject(industry)
      const book = bookFor({ vault: v, world: null, settings, publish: {}, series: null })
      const src = toScriptTypst(book, { titlePage: settings.front.title })
      expect(src).toContain('"Courier Prime"')
      expect(src).toContain('size: 12pt')
      expect(src).toContain(
        lang === 'fr' ? 'paper: "a4"' : 'width: 8.5in, height: 11in, margin: (left: 1.5in',
      )
      // Page numbers top right from page two, and a title page.
      expect(src).toContain('if n > 1 { align(right)')
      expect(src).toContain('#v(3in)')
      expect(scriptDocument(book).stage).toBe(false)
    }
  })

  it.each(['one-act-play', 'full-length-play'])(
    '%s: a manuscript on pages set for the stage, and a reading edition in its style',
    async (id) => {
      for (const lang of ['en', 'fr'] as const) {
        const { v, list, opened, settings } = await script(id, lang)
        expect(opened).toMatchObject({ id: 'submission-script', from: 'script-pdf' })
        expect(opened.name).toBe(lang === 'fr' ? 'Manuscrit de la pièce' : 'Submission script')
        expect(settings).toMatchObject(industry)
        const scene = v.scenes()[0]!
        await v.saveScene(scene.id, 'JEAN\nWho is there?\n\n(She opens the door.)\n')
        const book = bookFor({ vault: v, world: null, settings, publish: {}, series: null })
        // Names centred and directions set in, as the stage page has them (`STAGE`).
        expect(scriptDocument(book).stage).toBe(true)
        const reading = list.find((e) => e.id === 'reading-edition')!
        expect(reading).toMatchObject({ from: 'print-5.5x8.5' })
        const r = await editionSettings(v.fs, reading, lang)
        expect(r).toMatchObject({ format: 'pdf', style: 'play-text', numbering: 'none' })
        expect(r.script).toBeUndefined()
        const style = findStyle(await allStyles(v.fs), r.style)
        expect(style.home).toBe('book')
        expect(style.style.name).toBe(lang === 'fr' ? 'Texte de théâtre' : 'Play text')
        const d = designOf(style.style)!
        expect(d.fonts).toEqual({ heading: 'Libre Baskerville', body: 'Libre Baskerville' })
        // Each act opens on its title alone, no chapter number.
        expect(d.opening.labelText).toBe('none')
        // French print keeps its own conventions: the contents at the end.
        expect(r.tocAtEnd).toBe(lang === 'fr')
      }
    },
  )
})

describe('Save project as template keeps the editions and their styles', () => {
  async function bookWithEditions() {
    const v = await Vault.create(new MemoryFs(), { title: 'Low Water', language: 'en' })
    const mine = newEdition('book', 'ebook', { name: 'Store ebook', stores: ['kobo'] })
    const shipped = (await readEditions(v.fs, 'book')).filter((e) => e.id !== 'markdown')
    await writeEditions(v.fs, [...shipped, mine])
    await writeStyle(v.fs, { ...tideStyle, headingImage: 'assets/style/wave.png' })
    const base = await editionSettings(v.fs, mine, 'en')
    await saveEditionSettings(v.fs, mine, { ...base, style: 'tide', exclude: ['chapter-1'] }, 'en')
    return { v, mine }
  }

  it('writes compile.yaml and the style files, and a second book has them', async () => {
    const { v, mine } = await bookWithEditions()
    const { files: out } = await bookTemplateFiles(
      v,
      { id: 'low-water', name: 'Low Water' },
      {
        binder: false,
        extensions: false,
        labels: false,
        compile: true,
        styles: true,
        structures: false,
      },
    )
    expect(
      Object.keys(out)
        .filter((f) => /compile|styles/.test(f))
        .sort(),
    ).toEqual(['compile.yaml', 'styles/tide.json'])
    // The heading image is a file in the book, which a template does not carry.
    expect(JSON.parse(out['styles/tide.json']!)).toEqual(tideStyle)
    const t = parseBookTemplate(out, 'low-water')
    expect(t.problems).toEqual([])
    // Its chapters left out are this book's: the next book has others.
    expect(t.template!.editions).toEqual([{ ...mine, settings: { style: 'tide' } }])
    const v2 = await bookFrom(t.template!)
    const list = await readEditions(v2.fs, 'book')
    expect(list.at(-1)).toEqual(mine)
    // A shipped edition taken off the list stays this book's.
    expect(ids(list)).toContain('markdown')
    expect(await editionSettings(v2.fs, mine, 'en')).toMatchObject({
      style: 'tide',
      format: 'epub',
    })
    expect(await readStyles(v2.fs)).toEqual([tideStyle])
  })

  it('without the styles, the edition falls back on Classic rather than be refused', async () => {
    const { v } = await bookWithEditions()
    const { files: out } = await bookTemplateFiles(
      v,
      { id: 'low-water', name: 'Low Water' },
      { binder: false, extensions: false, labels: false, compile: true, structures: false },
    )
    expect(out['styles/tide.json']).toBeUndefined()
    const t = parseBookTemplate(out, 'low-water')
    expect(t.problems).toEqual([])
    expect(t.template!.editions[0]!.settings).toEqual({})
  })

  it('a series’ next book carries them', async () => {
    const { v, mine } = await bookWithEditions()
    const t = await nextBookTemplate(v, {
      name: 'Next book',
      description: '',
      question: 'Who comes back?',
      leads: 'The leads',
      everyone: 'Everyone',
      nobody: 'No one',
      note: 'Where we left them',
      prompts: [],
      person: 'Where is {name} now?',
    })
    expect(t.editions.map((e) => e.id)).toEqual([mine.id])
    expect(t.styles.map((s) => s.id)).toEqual(['tide'])
  })
})
