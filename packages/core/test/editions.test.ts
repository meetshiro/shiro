import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import {
  bibleDefaults,
  buildBible,
  builtinStyle,
  compileEdition,
  defaultEditions,
  editionFileName,
  editionSettings,
  exportChecks,
  MemoryFs,
  newEdition,
  presetSettings,
  readEditions,
  saveEditionSettings,
  storeLink,
  Vault,
  World,
  writeEditions,
  bookFor,
  type SeriesContext,
} from '../src'

async function book(title: string, text: string, description?: string) {
  const v = await Vault.create(new MemoryFs(), { title, type: 'novel', language: 'en' })
  const c = await v.createFolder(v.manuscript.id, 'One')
  const s = await v.createScene(c.id, 'Start')
  await v.saveScene(s.id, text)
  if (description) await v.saveProject({ publish: { description } })
  return v
}

const series = (current: number): SeriesContext => ({
  name: 'The Tide Keepers',
  number: current,
  books: [
    {
      title: 'Low Water',
      number: 1,
      links: { kindle: 'https://amzn.example/1', kobo: 'https://kobo.example/1' },
    },
    { title: 'Salt and Silence', number: 2, links: { kindle: 'https://amzn.example/2' } },
    {
      title: 'The Far Bank',
      number: 3,
      description: 'Mara crosses at last.',
      links: { kindle: 'https://amzn.example/3', other: 'https://books2read.example/3' },
    },
  ].map((b) => ({ ...b, current: b.number === current })),
})

describe('editions', () => {
  it('a book without the file has the shipped presets as editions, saved where presets were', async () => {
    const fs = new MemoryFs()
    const list = await readEditions(fs, 'book')
    expect(list.map((e) => e.id)).toEqual(defaultEditions().map((e) => e.id))
    const kindle = list[0]!
    const s = await editionSettings(fs, kindle, 'en')
    await saveEditionSettings(fs, kindle, { ...s, dropCaps: true }, 'en')
    // Only the change is kept, in the preset's old file.
    expect(JSON.parse(await fs.read('.shiro/compile/kdp-ebook.json'))).toEqual({ dropCaps: true })
    expect((await editionSettings(fs, kindle, 'en')).dropCaps).toBe(true)
    expect(await readEditions(new MemoryFs(), 'series')).toEqual([])
  })

  it('keeps new editions, box sets and bibles in the list', async () => {
    const fs = new MemoryFs()
    const kobo = newEdition('book', 'ebook', { name: 'Wide', stores: ['kobo', 'apple'] })
    const box = newEdition('box-set', 'ebook')
    await writeEditions(fs, [kobo, box])
    const back = await readEditions(fs, 'series')
    expect(back[0]).toMatchObject({
      kind: 'book',
      from: 'ebook',
      name: 'Wide',
      stores: ['kobo', 'apple'],
    })
    expect(back[1]!.boxSet).toMatchObject({ books: [], contents: 'chapters', bookFront: true })
  })

  it('names files by title, label and store', () => {
    expect(editionFileName('Salt: and Silence', 'epub')).toBe(
      'Salt  and Silence.epub'.replace('  ', ' '),
    )
    expect(editionFileName('Salt and Silence', 'epub', { store: 'kobo', several: true })).toBe(
      'Salt and Silence (Kobo).epub',
    )
    expect(editionFileName('Salt and Silence', 'epub', { store: 'kobo' })).toBe(
      'Salt and Silence.epub',
    )
  })
})

describe('store editions', () => {
  it('links each store’s back matter to that store, with the universal link as fallback', async () => {
    expect(storeLink({ kobo: 'k', other: 'u' }, 'kobo')).toBe('k')
    expect(storeLink({ other: 'u' }, 'apple')).toBe('u')
    expect(storeLink({ kindle: 'a' }, 'apple')).toBeUndefined()
    const v = await book('Salt and Silence', 'Mara waited.')
    const settings = presetSettings('ebook', 'en')
    settings.back = { ...settings.back, teaser: true }
    const kobo = bookFor({
      vault: v,
      world: null,
      settings,
      publish: {},
      series: series(2),
      store: 'kobo',
    })
    const order = kobo.sections.find((s) => s.kind === 'reading-order')!
    const items = (order.blocks[0] as { items: { runs: { text: string; href?: string }[] }[][] })
      .items
    expect(items[0]![0]!.runs[0]).toMatchObject({
      text: 'Low Water',
      href: 'https://kobo.example/1',
    })
    // The book itself and a book with no Kobo link carry no link.
    expect(items[1]![0]!.runs[0]!.href).toBeUndefined()
    const teaser = kobo.sections.find((s) => s.kind === 'teaser')!
    expect(teaser.title).toBe('Coming next')
    expect(JSON.stringify(teaser.blocks)).toContain('Mara crosses at last.')
    expect(JSON.stringify(teaser.blocks)).toContain('Find The Far Bank here')
    expect(JSON.stringify(teaser.blocks)).toContain('https://books2read.example/3')
  })

  it('exports one EPUB per store', async () => {
    const v = await book('Salt and Silence', 'Mara waited.')
    const edition = newEdition('book', 'ebook', { stores: ['kindle', 'kobo'] })
    const files = await compileEdition({
      vault: v,
      world: null,
      publish: {},
      series: series(2),
      edition,
      settings: presetSettings('ebook', 'en'),
      style: builtinStyle('hearth')!,
    })
    expect(files.map((f) => [f.name, f.store])).toEqual([
      ['Salt and Silence (Kindle).epub', 'kindle'],
      ['Salt and Silence (Kobo).epub', 'kobo'],
    ])
    const order = (f: (typeof files)[number]) =>
      Object.entries(unzipSync(f.data))
        .filter(([k]) => k.endsWith('reading-order.xhtml'))
        .map(([, x]) => strFromU8(x))[0]!
    expect(order(files[0]!)).toContain('https://amzn.example/1')
    expect(order(files[1]!)).toContain('https://kobo.example/1')
  })
})

describe('checks before export', () => {
  it('lists what to fix, worst first, with where to fix it', async () => {
    const v = await book('Salt and Silence', 'Mara waited.\n\n![](assets/images/x.png)')
    const settings = presetSettings('ebook', 'en')
    const b = bookFor({ vault: v, world: null, settings, publish: {}, series: series(2) })
    const checks = exportChecks({
      book: b,
      settings,
      publish: { isbn: '978-0-00-000000-1' },
      series: series(2),
      stores: ['apple'],
      markers: 2,
      fonts: [{ family: 'Minion Pro', found: true, embedding: 'restricted' }],
      hasCover: false,
    })
    expect(checks.map((c) => c.id)).toEqual([
      'font-licence',
      'isbn',
      'markers',
      'alt',
      'store-links',
      'cover',
    ])
    expect(checks.find((c) => c.id === 'store-links')!.vars).toMatchObject({
      store: 'Apple Books',
      books: 'Low Water',
    })
  })
})

describe('box set', () => {
  it('puts the books in one, each after its title page, with one back matter', async () => {
    const one = await book('Low Water', 'The tide went out.')
    const two = await book('Salt and Silence', 'Mara waited.')
    const three = await book('The Far Bank', 'She crossed.')
    await one.saveProject({
      publish: { penName: { id: 'p', name: 'Ines Marlowe' }, dedication: 'For J.' },
    })
    const box = newEdition('box-set', 'ebook')
    box.boxSet = {
      ...box.boxSet!,
      title: 'The Tide Keepers: Books 1 and 2',
      books: [one.project.id, two.project.id],
    }
    const ctx = series(1)
    const [file] = await compileEdition({
      vault: one,
      world: null,
      publish: {},
      series: ctx,
      edition: box,
      settings: {
        ...presetSettings('ebook', 'en'),
        back: { ...presetSettings('ebook', 'en').back, teaser: true },
      },
      style: null,
      seriesFs: new MemoryFs(),
      members: [
        { vault: one, number: 1 },
        { vault: two, number: 2 },
        { vault: three, number: 3 },
      ],
    })
    expect(file!.name).toBe('The Tide Keepers  Books 1 and 2.epub'.replace('  ', ' '))
    const files = unzipSync(file!.data)
    const nav = strFromU8(files['OEBPS/nav.xhtml']!)
    expect(nav).toContain('Book 1 · Low Water')
    expect(nav).toContain('Book 2 · Salt and Silence')
    const text = Object.entries(files)
      .filter(([k]) => k.endsWith('.xhtml'))
      .map(([, x]) => strFromU8(x))
      .join('\n')
    expect(text).toContain('went out.')
    expect(text).toContain('waited.')
    expect(text).not.toContain('crossed.')
    // Book 1's dedication goes with book 1; the teaser is for book 3.
    expect(text).toContain('For J.')
    expect(text).toContain('The Far Bank')
  })
})

describe('series bible', () => {
  async function world() {
    const w = await World.open(new MemoryFs(), 'World')
    await w.create('character', 'Mara Vey', {
      role: { 1: 'Ferrywoman', 3: 'Keeper of the north light' },
      appearance: 'Salt in her hair.',
      pronunciation: 'MAH-ra VAY',
      voice: 'Low, slow, Breton vowels.',
    })
    await w.create('character', 'Joss Tamberlane', { role: 'Harbourmaster' })
    await w.create('character', 'The Drowned King', { role: 'Villain' })
    await w.create('place', 'Port Laurent', { description: 'A harbour town.' })
    await w.saveStyle([{ word: 'saltmark', kind: 'invented', note: 'a tide line on stone' }])
    return w
  }
  const books = [
    {
      id: 'b1',
      title: 'Low Water',
      number: 1,
      cast: [
        { entry: 'Mara Vey', role: 'lead' as const },
        { entry: 'Joss Tamberlane', role: 'supporting' as const },
      ],
    },
    {
      id: 'b2',
      title: 'Salt and Silence',
      number: 2,
      cast: [{ entry: 'Mara Vey', role: 'lead' as const }],
    },
    {
      id: 'b3',
      title: 'The Far Bank',
      number: 3,
      cast: [{ entry: 'The Drowned King', role: 'new' as const }],
    },
  ]

  it('gives leads a dossier and others a card, as of a book, with no later facts', async () => {
    const b = buildBible({
      world: await world(),
      options: bibleDefaults('editor', 2),
      name: 'The Tide Keepers',
      author: 'Ines Marlowe',
      lang: 'en',
      books,
      settings: presetSettings('ebook', 'en'),
    })
    const titles = b.sections.map((s) => s.title).filter(Boolean)
    expect(titles).toEqual(['Contents', 'Mara Vey', 'Characters', 'Places', 'Style sheet'])
    const mara = JSON.stringify(b.sections.find((s) => s.title === 'Mara Vey')!.blocks)
    expect(mara).toContain('Ferrywoman')
    expect(mara).not.toContain('Keeper of the north light')
    expect(mara).toContain('Low Water (lead), Salt and Silence (lead)')
    const all = JSON.stringify(b.sections)
    // First seen in book 3: left out of a bible as of book 2.
    expect(all).not.toContain('Drowned King')
  })

  it('gives a narrator names to say and voices, a translator a glossary', async () => {
    const w = await world()
    const narrator = buildBible({
      world: w,
      options: bibleDefaults('narrator'),
      name: 'The Tide Keepers',
      author: '',
      lang: 'fr',
      books,
      settings: presetSettings('ebook', 'fr'),
    })
    const voices = narrator.sections.find((s) => s.title === 'Voix et noms')!
    expect(JSON.stringify(voices.blocks)).toContain('MAH-ra VAY')
    const translator = buildBible({
      world: w,
      options: bibleDefaults('translator'),
      name: 'The Tide Keepers',
      author: '',
      lang: 'en',
      books,
      settings: presetSettings('ebook', 'en'),
    })
    const glossary = translator.sections.find((s) => s.title === 'Glossary')!
    expect(JSON.stringify(glossary.blocks)).toContain('saltmark')
    expect(JSON.stringify(glossary.blocks)).toContain('Port Laurent')
  })

  it('prints an invented language: its loanwords in the glossary, its dictionary after', async () => {
    const w = await world()
    await w.create('language', 'Old Saltish', {
      lexicon: [
        { word: 'tholl', pos: 'noun', meaning: 'deep water', say: '/θɔl/', loan: true },
        { word: 'kael', pos: 'noun', meaning: 'light; the lamp', say: '/kaɪl/ KILE' },
      ],
    })
    const b = buildBible({
      world: w,
      options: bibleDefaults('translator'),
      name: 'The Tide Keepers',
      author: '',
      lang: 'en',
      books,
      settings: presetSettings('ebook', 'en'),
    })
    const glossary = JSON.stringify(b.sections.find((s) => s.title === 'Glossary')!.blocks)
    expect(glossary).toContain('tholl')
    expect(glossary).toContain('Old Saltish word')
    expect(glossary).not.toContain('kael')
    const dict = b.sections.find((s) => s.title === 'Old Saltish: dictionary')!
    const text = JSON.stringify(dict.blocks)
    // Sorted as a dictionary: kael before tholl.
    expect(text.indexOf('kael')).toBeLessThan(text.indexOf('tholl'))
    expect(text).toContain('KILE')
  })

  it('exports as an edition in any format', async () => {
    const v = await book('Salt and Silence', 'Mara waited.')
    const bible = newEdition('bible', 'ebook', { name: 'Bible' })
    for (const format of ['epub', 'docx', 'html', 'md'] as const) {
      const [file] = await compileEdition({
        vault: v,
        world: await world(),
        publish: {},
        series: series(2),
        edition: bible,
        settings: { ...presetSettings('ebook', 'en'), format },
        style: builtinStyle('literary')!,
      })
      expect(file!.name).toBe(`The Tide Keepers Series bible.${format}`)
      expect(file!.data.length).toBeGreaterThan(200)
    }
  })
})
