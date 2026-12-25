import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { MemoryFs, readEditions, Vault, World, type SeriesMember } from '@shiro/core'
import { createShiroMcp, exportParameters, runExport, type Book, type ExportHost } from '../src'

async function vault(title: string, text: string, links?: Record<string, string>) {
  const v = await Vault.create(new MemoryFs(), { title, type: 'novel', language: 'en' })
  const c = await v.createFolder(v.manuscript.id, 'One')
  const s = await v.createScene(c.id, 'Start')
  await v.saveScene(s.id, text)
  if (links) await v.saveProject({ publish: { stores: links } })
  return v
}

async function setup() {
  const one = await vault('Low Water', 'The tide went out.', { kindle: 'https://amzn.example/1' })
  const two = await vault('Salt and Silence', 'Mara waited.')
  const world = await World.open(new MemoryFs(), 'World')
  await world.create('character', 'Mara Vey', { role: 'Ferrywoman' })
  const book: Book = { vault: two, world, book: 2, cast: [] }
  const members: SeriesMember[] = [
    { vault: one, number: 1 },
    { vault: two, number: 2 },
  ]
  const seriesFs = new MemoryFs()
  const saved: { name: string; data: Uint8Array }[] = []
  const host: ExportHost = {
    book: async () => book,
    series: async () => ({ name: 'The Tide Keepers', fs: seriesFs, members }),
    async save(files) {
      saved.push(...files)
      return files.map((f) => `/out/${f.name}`)
    },
  }
  return { book, host, saved, seriesFs, two }
}

const call = async (host: ExportHost, input: Record<string, unknown>) => {
  const r = await runExport(host, input)
  if (r.isError) throw new Error(r.text)
  return r.text
}

describe('the export tool', () => {
  it('lists editions, styles and every choice', async () => {
    const { host } = await setup()
    const list = JSON.parse(await call(host, { action: 'list' }))
    expect(list.editions.map((e: { id: string }) => e.id)).toContain('kdp-ebook')
    expect(list.styles.map((s: { id: string }) => s.id)).toContain('fantasy')
    expect(list.series.books).toEqual(['Low Water', 'Salt and Silence'])
    const styles = JSON.parse(await call(host, { action: 'styles' }))
    expect(styles.openings).toContain('band')
    expect(styles.ornaments.map((o: { id: string }) => o.id)).toContain('fleuron')
    expect(styles.fonts.map((f: { family: string }) => f.family)).toContain('Cinzel')
    // Chat models get the same schema as JSON.
    expect(JSON.stringify(exportParameters())).toContain('save_style')
  })

  it('changes an edition’s settings, stores and style, and copies a shipped style it changes', async () => {
    const { host, two, seriesFs } = await setup()
    await call(host, {
      action: 'set',
      edition: 'kdp-ebook',
      settings: { dropCaps: true, back: { teaser: true } },
      stores: ['kindle', 'kobo'],
    })
    const got = JSON.parse(await call(host, { action: 'get', edition: 'kdp-ebook' }))
    expect(got.settings.dropCaps).toBe(true)
    expect(got.settings.back).toMatchObject({ teaser: true, alsoBy: true })
    expect(got.stores).toEqual(['kindle', 'kobo'])
    expect((await readEditions(two.fs, 'book')).find((e) => e.id === 'kdp-ebook')?.stores).toEqual([
      'kindle',
      'kobo',
    ])
    const r = await call(host, {
      action: 'save_style',
      style: 'fantasy',
      fields: {
        name: 'Tide',
        pairing: 'playfair-lora',
        opening: 'band',
        elements: { title: { size: 2.4 } },
      },
    })
    expect(r).toContain('id tide')
    expect(r).toContain('this is a copy')
    // Kept in the series, for every book.
    expect(await seriesFs.exists('.shiro/styles/tide.json')).toBe(true)
    const tide = JSON.parse(await call(host, { action: 'style', style: 'tide' }))
    expect(tide).toMatchObject({
      fonts: { heading: 'Playfair Display', body: 'Lora' },
      home: 'series',
    })
    expect(tide.elements.title.size).toBe(2.4)
    await call(host, { action: 'set', edition: 'kdp-ebook', style: 'tide' })
    const bad = await runExport(host, {
      action: 'set',
      edition: 'kdp-ebook',
      settings: { nope: 1 },
    })
    expect(bad.isError).toBe(true)
  })

  it('exports one EPUB for an ebook made for several stores, unless the stores are named', async () => {
    const { host, saved } = await setup()
    await call(host, { action: 'set', edition: 'kdp-ebook', stores: ['kindle', 'kobo'] })
    // "Export the book as an EPUB": one file, one line.
    const out = await call(host, { action: 'export', edition: 'kdp-ebook' })
    expect(saved.map((f) => f.name)).toEqual(['Salt and Silence.epub'])
    expect(out).toBe('Exported Salt and Silence.epub: /out/Salt and Silence.epub')
    // With every edition, or the stores named, one EPUB per store.
    saved.length = 0
    await call(host, { action: 'export', edition: 'kdp-ebook', stores: ['kindle', 'kobo'] })
    expect(saved.map((f) => f.name)).toEqual([
      'Salt and Silence (Kindle).epub',
      'Salt and Silence (Kobo).epub',
    ])
  })

  it('exports one EPUB per store, with each store’s links', async () => {
    const { host, saved } = await setup()
    await call(host, { action: 'set', edition: 'kdp-ebook', stores: ['kindle', 'kobo'] })
    const out = await call(host, {
      action: 'export',
      edition: 'kdp-ebook',
      stores: ['kindle', 'kobo'],
    })
    expect(out).toContain('Exported Salt and Silence (Kindle).epub')
    expect(out).toContain('Exported Salt and Silence (Kobo).epub')
    const kindle = unzipSync(saved[0]!.data)
    const all = Object.entries(kindle)
      .filter(([k]) => k.endsWith('.xhtml'))
      .map(([, v]) => strFromU8(v))
      .join('')
    expect(all).toContain('https://amzn.example/1')
    // Only some stores.
    saved.length = 0
    await call(host, { action: 'export', edition: 'kdp-ebook', stores: ['kobo'] })
    expect(saved.map((f) => f.name)).toEqual(['Salt and Silence (Kobo).epub'])
  })

  it('makes a box set and a bible for the series, checks and exports them', async () => {
    const { host, saved, seriesFs } = await setup()
    const made = await call(host, {
      action: 'create',
      kind: 'box-set',
      name: 'Omnibus',
      from: 'ebook',
      boxSet: { books: ['Low Water', 'Salt and Silence'], title: 'The Tide Keepers Omnibus' },
    })
    expect(made).toContain('Created box-set edition Omnibus')
    const box = (await readEditions(seriesFs, 'series'))[0]!
    expect(box.boxSet?.title).toBe('The Tide Keepers Omnibus')
    await call(host, {
      action: 'create',
      kind: 'bible',
      name: 'For the narrator',
      from: 'ebook',
      settings: { format: 'html' },
      bible: { audience: 'narrator', asOf: 2 },
    })
    const checks = JSON.parse(await call(host, { action: 'check', edition: box.id }))
    expect(checks.map((c: { id: string }) => c.id)).toContain('cover')
    const out = await call(host, { action: 'export', all: true, editions: [] })
    expect(out).toContain('Exported The Tide Keepers Omnibus.epub')
    expect(out).toContain('Exported The Tide Keepers Series bible.html')
    expect(out).toContain('print PDF is not available here')
    const bible = strFromU8(saved.find((f) => f.name.endsWith('bible.html'))!.data)
    expect(bible).toContain('Mara Vey')
  })

  it('asks before deleting, and links set store links in Details', async () => {
    const { host, two } = await setup()
    const ask = await call(host, { action: 'delete', edition: 'markdown' })
    expect(ask).toContain('Ask the writer')
    await call(host, { action: 'delete', edition: 'markdown', confirmed: true })
    expect((await readEditions(two.fs, 'book')).find((e) => e.id === 'markdown')?.hidden).toBe(true)
    await call(host, { action: 'links', links: { kobo: 'https://kobo.example/2', other: null } })
    expect(JSON.parse(await call(host, { action: 'links' }))).toEqual({
      kobo: 'https://kobo.example/2',
    })
    expect((await runExport(host, { action: 'links', links: { kobo: 'kobo.com' } })).isError).toBe(
      true,
    )
  })

  it('is on the MCP server', async () => {
    const { book, host } = await setup()
    const server = createShiroMcp({
      client: 'Claude',
      book: async () => book,
      series: host.series!,
      saveExport: async (name) => `/out/${name}`,
    })
    const [a, b] = InMemoryTransport.createLinkedPair()
    await server.connect(a)
    const client = new Client({ name: 'test', version: '1' })
    await client.connect(b)
    expect((await client.listTools()).tools.map((t) => t.name)).toContain('export')
    const r = await client.callTool({
      name: 'export',
      arguments: { action: 'export', edition: 'ebook' },
    })
    expect((r as { content: { text: string }[] }).content[0]!.text).toContain(
      'Exported Salt and Silence.epub',
    )
  })
})
