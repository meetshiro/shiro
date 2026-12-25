import { describe, expect, it } from 'vitest'
import {
  applyImport,
  applySeriesImport,
  isShiro,
  MemoryFs,
  planImport,
  sourceFromZip,
  Vault,
  vaultsZip,
  vaultZip,
  World,
  type ImportSource,
  type SeriesFile,
  type SeriesIo,
  type VaultFs,
} from '../src'

/** A source over a MemoryFs's files, as a picked folder lists them (hidden ones included). */
function folderSource(name: string, fs: MemoryFs, prefix = ''): ImportSource {
  return {
    name,
    files: [...fs.files.keys()].map((p) => `${prefix}${p}`),
    read: (p) => fs.readBytes(p.slice(prefix.length)),
  }
}

async function book(title = 'Low Water') {
  const fs = new MemoryFs()
  const v = await Vault.create(fs, { title, language: 'en', type: 'novel' })
  const ch = await v.createFolder(v.manuscript.id, 'Chapter One')
  const a = await v.createScene(ch.id, 'The Quay')
  await v.saveScene(a.id, 'Mara waited on the quay.', { synopsis: 'Waiting.', status: 'Draft' })
  const b = await v.createScene(ch.id, 'Gone')
  await v.saveScene(b.id, 'Cut this.', {})
  await v.trash(b.id)
  const n = await v.createScene(v.notes.id, 'Ideas')
  await v.saveScene(n.id, 'A storm in book two.', {})
  await fs.mkdir('World')
  const world = await World.open(fs, 'World')
  await world.create('character', 'Mara', {})
  await fs.writeBytes('Research/map.png', new Uint8Array([137, 80, 78, 71]))
  await fs.write('.shiro/dictionary.txt', 'Mara\n')
  await fs.write('.shiro/stats/2026-11-10.json', '{"words":12}')
  await v.scan()
  return { fs, v, scene: a.id }
}

describe('importing a Shiro project', () => {
  it('brings back the zip Export makes, whole, under a new project id', async () => {
    const { fs, v, scene } = await book()
    const source = sourceFromZip('Low Water.zip', await vaultZip(fs, 'Low Water'))
    expect(isShiro(source)).toBe(true)
    const plan = await planImport(source)
    expect(plan.kind).toBe('shiro')
    expect(plan.title).toBe('Low Water')
    expect(plan.manuscript.map((n) => n.title)).toEqual(['Chapter One'])
    expect(plan.manuscript[0]!.children.map((n) => n.title)).toEqual(['The Quay'])
    expect(plan.manuscript[0]!.children[0]!.body).toContain('Mara waited')
    expect(plan.notes.map((n) => n.title)).toEqual(['Ideas'])
    expect(plan.shiro?.entries).toBe(1)
    expect(plan.report).toEqual([{ key: 'trash', count: 1 }])

    const to = new MemoryFs()
    const made = await applyImport(plan, to, { title: 'Low Water (2)' })
    expect(made.project.id).not.toBe(v.project.id)
    expect(made.project.title).toBe('Low Water (2)')
    // Scene ids, fields, notes, World, research files and settings come along as they were.
    const doc = await made.readScene(scene)
    expect(doc.body).toContain('Mara waited on the quay.')
    expect(doc.data.synopsis).toBe('Waiting.')
    expect(made.notes.children.map((n) => n.title)).toEqual(['Ideas'])
    expect((await World.open(to, 'World')).list().map((e) => e.name)).toEqual(['Mara'])
    expect(await to.readBytes('Research/map.png')).toEqual(new Uint8Array([137, 80, 78, 71]))
    expect(await to.read('.shiro/dictionary.txt')).toBe('Mara\n')
    // The trash and this device's daily stats stay behind.
    expect(await to.exists('.trash')).toBe(false)
    expect(await to.exists('.shiro/stats/2026-11-10.json')).toBe(false)
  })

  it('reads a project folder picked directly', async () => {
    const { fs } = await book('Salt')
    const plan = await planImport(folderSource('Salt', fs))
    expect(plan.kind).toBe('shiro')
    expect(plan.title).toBe('Salt')
    expect(plan.manuscript[0]!.children).toHaveLength(1)
  })

  it('takes one project of several, and a series book with the series World as its own', async () => {
    const lone = await book('The Long Shift')
    const low = await book('Low Water')
    // Low Water is book 1 of a series: its World lives in the series folder, not the book.
    await low.fs.remove('World')
    const series = new MemoryFs()
    await series.write(
      '.shiro/series.json',
      JSON.stringify({
        name: 'The Tide Keepers',
        genre: 'fantasy',
        extensions: ['maps'],
        fields: [{ key: 'tide', name: 'Tide', type: 'text' }],
      }),
    )
    await series.mkdir('World')
    await (await World.open(series, 'World')).create('place', 'Saltmarsh', {})
    const zip = await vaultsZip([
      { fs: lone.fs, folder: 'The Long Shift' },
      { fs: series, folder: 'The Tide Keepers' },
      { fs: low.fs, folder: 'The Tide Keepers/Low Water' },
    ])
    const source = sourceFromZip('Books.zip', zip)

    const first = await planImport(source)
    expect(first.shiro?.projects.map((p) => [p.title, p.series])).toEqual([
      ['The Long Shift', undefined],
      ['Low Water', 'The Tide Keepers'],
    ])
    expect(first.title).toBe('The Long Shift')
    expect(first.report).toContainEqual({ key: 'otherProjects', items: ['Low Water'] })

    const plan = await planImport(source, { project: 'The Tide Keepers/Low Water/' })
    expect(plan.title).toBe('Low Water')
    expect(plan.shiro?.entries).toBe(1)
    expect(plan.report).toContainEqual({ key: 'series', items: ['The Tide Keepers'] })
    const to = new MemoryFs()
    const made = await applyImport(plan, to)
    expect((await World.open(to, 'World')).list().map((e) => e.name)).toEqual(['Saltmarsh'])
    const project = JSON.parse(await to.read('.shiro/project.json')) as Record<string, unknown>
    expect(project.genre).toBe('fantasy')
    expect(project.extensions).toContain('maps')
    expect(project.fields).toEqual([{ key: 'tide', name: 'Tide', type: 'text' }])
    expect(made.project.id).not.toBe(low.v.project.id)
  })

  it('leaves a plain Markdown folder to the Markdown importer', async () => {
    const fs = new MemoryFs({ 'Manuscript/One.md': 'First.', 'Notes/Idea.md': 'An idea.' })
    const plan = await planImport(folderSource('Draft', fs))
    expect(plan.kind).toBe('markdown')
  })

  it('takes the book, not its series, from a zip of one book in its series folder', async () => {
    const low = await book('Low Water')
    await low.fs.remove('World')
    const series = new MemoryFs({ '.shiro/series.json': '{"name":"The Tide Keepers"}' })
    const zip = await vaultsZip([
      { fs: series, folder: 'The Tide Keepers' },
      { fs: low.fs, folder: 'The Tide Keepers/Low Water' },
    ])
    const plan = await planImport(sourceFromZip('Low Water.zip', zip), { series: true })
    expect(plan.title).toBe('Low Water')
    expect(plan.shiro?.series).toBeUndefined()
    expect(plan.shiro?.projects.map((p) => p.books)).toEqual([1, undefined])
  })

  it('makes a whole series: its books in order, its World, its settings', async () => {
    const { zip, low, high } = await seriesZip()
    const source = sourceFromZip('The Tide Keepers.zip', zip)
    // Without series, a series' books are offered one by one.
    expect((await planImport(source)).shiro?.projects.every((p) => !p.books)).toBe(true)

    const plan = await planImport(source, { series: true })
    expect(plan.title).toBe('The Tide Keepers')
    expect(plan.shiro?.projects[0]).toEqual({
      root: 'The Tide Keepers/',
      title: 'The Tide Keepers',
      books: 2,
    })
    expect(plan.shiro?.series?.books.map((b) => b.title)).toEqual(['Low Water', 'High Water'])
    expect(plan.manuscript.map((n) => n.title)).toEqual(['Low Water', 'High Water'])
    expect(plan.shiro?.entries).toBe(1)
    await expect(applyImport(plan, new MemoryFs())).rejects.toThrow()

    const app = fakeSeries()
    const first = await applySeriesImport(plan, app.io, { title: 'Tide Keepers' })
    expect(first).toBe('book-1')
    const file = JSON.parse(await app.series!.read('.shiro/series.json')) as SeriesFile
    expect(file.name).toBe('Tide Keepers')
    expect(file.id).toBe('NEWSERIES')
    expect(file.items.map((i) => i.folder)).toEqual(['Low Water', 'High Water'])
    // The source's settings come along; folders and ids follow the new books.
    expect(file.releases).toEqual([{ folder: 'High Water', status: 'writing' }])
    expect(file.chronology).toEqual(['High Water', 'Low Water'])
    const ids = await Promise.all(
      app.books.map(
        async (b) => (JSON.parse(await b.fs.read('.shiro/project.json')) as { id: string }).id,
      ),
    )
    expect(ids).not.toContain(low.v.project.id)
    expect(file.fields).toEqual([{ key: 'tide', name: 'Tide', type: 'text', books: [ids[1]] }])
    expect((await World.open(app.series!, 'World')).list().map((e) => e.name)).toEqual([
      'Saltmarsh',
    ])
    // Each book whole, without the series' World inside it.
    const second = await Vault.open(app.books[1]!.fs)
    await second.scan()
    expect(second.project.title).toBe('High Water')
    expect(second.scenes().length).toBe(high.scenes)
    expect(await app.books[1]!.fs.exists('World/.world.json')).toBe(false)
  })
})

/** A series of two books exported as Home does, with settings that name a book. */
async function seriesZip() {
  const low = await book('Low Water')
  const high = await book('High Water')
  await low.fs.remove('World')
  await high.fs.remove('World')
  const series = new MemoryFs()
  await series.write(
    '.shiro/series.json',
    JSON.stringify({
      id: 'OLDSERIES',
      name: 'The Tide Keepers',
      level: 'series',
      items: [
        { folder: 'Low', title: 'Low Water', kind: 'book' },
        { folder: 'High', title: 'High Water', kind: 'book' },
      ],
      chronology: ['High', 'Low'],
      releases: [{ folder: 'High', status: 'writing' }],
      fields: [{ key: 'tide', name: 'Tide', type: 'text', books: [high.v.project.id] }],
    }),
  )
  await series.mkdir('World')
  await (await World.open(series, 'World')).create('place', 'Saltmarsh', {})
  const zip = await vaultsZip([
    { fs: series, folder: 'The Tide Keepers' },
    // Listed second in the series, first in the zip: reading order comes from series.json.
    { fs: high.fs, folder: 'The Tide Keepers/High' },
    { fs: low.fs, folder: 'The Tide Keepers/Low' },
  ])
  return { zip, low, high: { scenes: high.v.scenes().length } }
}

/** A backend's series calls over memory, as the web app's: book folders are named by title. */
function fakeSeries() {
  const books: { id: string; fs: MemoryFs }[] = []
  const state: { series?: MemoryFs; io: SeriesIo; books: typeof books } = {
    books,
    io: {
      async create(b, fill) {
        const fs = new MemoryFs()
        await fill(fs)
        books.push({ id: `book-${books.length + 1}`, fs })
        return books.at(-1)!.id
      },
      async start(id, name) {
        const fs = new MemoryFs()
        const file = {
          id: 'NEWSERIES',
          name,
          level: 'series',
          items: [
            {
              folder: 'Low Water',
              title: 'Low Water',
              kind: 'book',
            },
          ],
        }
        await fs.write('.shiro/series.json', JSON.stringify(file))
        state.series = fs
        return { id, fs: fs as VaultFs }
      },
      async add(b, fill) {
        const id = await state.io.create(b, fill)
        const file = JSON.parse(await state.series!.read('.shiro/series.json')) as SeriesFile
        file.items.push({ folder: b.title, title: b.title, kind: 'book' })
        await state.series!.write('.shiro/series.json', JSON.stringify(file))
        return id
      },
    },
  }
  return state
}
