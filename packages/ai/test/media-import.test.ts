import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { describe, expect, it } from 'vitest'
import {
  applyProposal,
  BUILTIN_SKILLS,
  DEFAULT_GUARDS,
  MAX_IMPORT_BYTES,
  checkImportUrl,
  createShiroMcp,
  downloadFile,
  fromBase64,
  listProposals,
  newChangeSet,
  runShiroTool,
  runTool,
  sniffExtension,
  type ToolCtx,
} from '../src'
import { makeBook } from './helpers'

type B = Awaited<ReturnType<typeof makeBook>>

const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 4,
  0, 0, 0, 3, 8, 6, 0, 0, 0,
])
const b64 = (d: Uint8Array) => btoa(String.fromCharCode(...d))

function ctx(book: B, extra: Partial<ToolCtx> = {}): ToolCtx {
  return {
    book,
    mode: 'auto',
    changes: newChangeSet('t', 'm'),
    guards: DEFAULT_GUARDS,
    skills: BUILTIN_SKILLS,
    loaded: [],
    ...extra,
  }
}

/** A fetch that answers every link with `body`, and records what it was asked. */
function fakeFetch(body: Uint8Array, headers: Record<string, string> = {}, status = 200) {
  const asked: string[] = []
  const f = (async (url: string) => {
    asked.push(url)
    return new Response(body as BodyInit, { status, headers })
  }) as unknown as typeof fetch
  return { f, asked }
}

describe('files an agent brings in', () => {
  it('knows a file by its bytes, not its name', () => {
    expect(sniffExtension(PNG)).toBe('png')
    expect(sniffExtension(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe(
      'jpg',
    )
    expect(sniffExtension(new TextEncoder().encode('<svg onload="x()"></svg>'))).toBeNull()
    expect(sniffExtension(new TextEncoder().encode('<!doctype html><html>'))).toBeNull()
  })

  it('reads base64, bare or as a data URL, and names it for its bytes', () => {
    expect(fromBase64(b64(PNG), 'Ploy - profile.jpeg').name).toBe('Ploy - profile.png')
    expect(fromBase64(`data:image/png;base64,${b64(PNG)}`).data).toEqual(PNG)
    expect(() => fromBase64('not base64!')).toThrow(/base64/)
    expect(() => fromBase64(btoa('hello world, not a picture'))).toThrow(/not a file Shiro/)
  })

  it('takes only public https links', () => {
    for (const bad of [
      'http://example.com/a.png',
      'https://localhost/a.png',
      'https://127.0.0.1/a.png',
      'https://10.0.0.4/a.png',
      'https://192.168.1.2/a.png',
      'https://[::1]/a.png',
      'https://[fd00::1]/a.png',
      'https://user:pw@example.com/a.png',
      'https://intranet/a.png',
      'file:///etc/passwd',
    ])
      expect(() => checkImportUrl(bad), bad).toThrow()
    expect(checkImportUrl('https://fdic.gov/a.png').hostname).toBe('fdic.gov')
    expect(checkImportUrl('https://cdn.example.com/x/Ploy.png?sig=1').hostname).toBe(
      'cdn.example.com',
    )
  })

  it('downloads a link, named from its headers or its path', async () => {
    const { f } = fakeFetch(PNG, { 'content-disposition': 'attachment; filename="Ploy.png"' })
    expect((await downloadFile('https://cdn.example.com/abc', f)).name).toBe('Ploy.png')
    const g = fakeFetch(PNG).f
    expect((await downloadFile('https://cdn.example.com/x/Ploy%20face.webp', g)).name).toBe(
      'Ploy face.png',
    )
    await expect(
      downloadFile('https://cdn.example.com/a', fakeFetch(PNG, {}, 403).f),
    ).rejects.toThrow(/403/)
    const big = fakeFetch(PNG, { 'content-length': String(MAX_IMPORT_BYTES + 1) }).f
    await expect(downloadFile('https://cdn.example.com/a', big)).rejects.toThrow(/MB/)
  })
})

describe('media tool: import', () => {
  it("brings a picture in from a link as a character's main image", async () => {
    const b = await makeBook()
    const { f, asked } = fakeFetch(PNG)
    const c = ctx(b, { fetchFile: (url, name) => downloadFile(url, f, name) })
    const r = await runTool(
      'media',
      {
        action: 'import',
        entry: 'Mara',
        url: 'https://cdn.example.com/files/portrait.png?sig=abc',
        name: 'Mara - profile',
      },
      c,
    )
    expect(r.isError).toBeFalsy()
    expect(asked).toEqual(['https://cdn.example.com/files/portrait.png?sig=abc'])
    const e = b.world!.find('Mara Vey')!
    expect(e.media[0]).toMatch(/Characters\/assets\/Mara - profile\.png$/)
    expect(await b.world!.fs.readBytes(e.media[0]!)).toEqual(PNG)
  })

  it('attaches after the main image unless told to make it the main one', async () => {
    const b = await makeBook()
    const c = ctx(b)
    await runTool('media', { action: 'import', entry: 'Mara', data: b64(PNG), name: 'one' }, c)
    await runTool('media', { action: 'import', entry: 'Mara', data: b64(PNG), name: 'two' }, c)
    let e = b.world!.find('Mara Vey')!
    expect(e.media.map((m) => m.split('/').pop())).toEqual(['one.png', 'two.png'])
    await runTool(
      'media',
      { action: 'import', entry: 'Mara', data: b64(PNG), name: 'three', main: true },
      c,
    )
    e = b.world!.find('Mara Vey')!
    expect(e.media[0]!.split('/').pop()).toBe('three.png')
  })

  it('waits as a proposal in Manual, with the file already saved', async () => {
    const b = await makeBook()
    const c = ctx(b, { mode: 'manual' })
    const r = await runTool('media', { action: 'import', entry: 'Mara', data: b64(PNG) }, c)
    expect(r.isError).toBeFalsy()
    expect(c.changes.ops.length).toBe(1)
  })

  it('adds an imported file to a board, with its caption', async () => {
    const b = await makeBook()
    const c = ctx(b)
    await runTool(
      'media',
      { action: 'create_board', name: 'Ploy', confirmed: true },
      { ...c, approved: [{ tool: 'media', input: { action: 'create_board', name: 'Ploy' } }] },
    )
    const input = { action: 'import', board: 'Ploy', data: b64(PNG), caption: 'At the market' }
    const r = await runTool('media', input, { ...c, approved: [{ tool: 'media', input }] })
    expect(r.isError).toBeFalsy()
    const board = b.world!.boards.find((x) => x.name === 'Ploy')!
    expect(board.items).toMatchObject([{ caption: 'At the market', type: 'image' }])
  })

  it('says what is missing', async () => {
    const b = await makeBook()
    const c = ctx(b)
    expect(
      (
        await runTool(
          'media',
          { action: 'import', entry: 'Mara', url: 'https://x.example/a.png' },
          c,
        )
      ).content,
    ).toMatch(/base64/)
    expect((await runTool('media', { action: 'import', entry: 'Mara' }, c)).content).toMatch(
      /link|base64/,
    )
    expect((await runTool('media', { action: 'import', data: b64(PNG) }, c)).content).toMatch(
      /entry or the board/,
    )
    const html = btoa('<!doctype html><p>Sign in</p>')
    const r = await runTool('media', { action: 'import', entry: 'Mara', data: html }, c)
    expect(r.isError).toBe(true)
    expect(b.world!.find('Mara Vey')!.media).toEqual([])
  })
})

describe('media import over MCP', () => {
  it("fetches with the host's fetch, and suggested, only once the writer applies it", async () => {
    const book = await makeBook()
    const { f, asked } = fakeFetch(PNG)
    const host = { client: 'Claude', book: async () => book, fetch: f }
    const server = createShiroMcp(host)
    const [a, z] = InMemoryTransport.createLinkedPair()
    await server.connect(a)
    const client = new Client({ name: 'test', version: '1' })
    await client.connect(z)
    const input = { action: 'import', entry: 'Mara', url: 'https://cdn.example.com/ploy.png' }
    // Suggested, the call waits as itself: nothing is fetched or added yet.
    const s = await client.callTool({ name: 'suggest', arguments: { tool: 'media', input } })
    expect(s.isError).toBeFalsy()
    expect(asked).toEqual([])
    const [p] = await listProposals(book)
    expect(p!.change.ops).toMatchObject([{ kind: 'action', tool: 'media', input }])
    // Applied, it runs as the call, with the host's fetch.
    await applyProposal(book, p!.change.id, undefined, {
      run: (tool, i) => runShiroTool(host, tool, i),
    })
    expect(asked).toEqual(['https://cdn.example.com/ploy.png'])
    expect(book.world!.find('Mara Vey')!.media).toHaveLength(1)
    // Made directly, it lands at once.
    const r = await client.callTool({ name: 'media', arguments: input })
    expect(r.isError).toBeFalsy()
    expect(asked).toHaveLength(2)
    expect(await listProposals(book)).toHaveLength(0)
  })
})
