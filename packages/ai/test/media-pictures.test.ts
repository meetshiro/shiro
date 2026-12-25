import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { describe, expect, it } from 'vitest'
import {
  BUILTIN_SKILLS,
  DEFAULT_GUARDS,
  applyProposal,
  createShiroMcp,
  listProposals,
  newChangeSet,
  runTool,
  type Book,
  type ToolCtx,
} from '../src'
import { makeBook, sceneId } from './helpers'

const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 4,
  0, 0, 0, 3, 8, 6, 0, 0, 0,
])
const WEBP = new Uint8Array([
  ...new TextEncoder().encode('RIFF'),
  0,
  0,
  0,
  0,
  ...new TextEncoder().encode('WEBPVP8 '),
])
const b64 = (d: Uint8Array) => btoa(String.fromCharCode(...d))

const ctx = (book: Book, extra: Partial<ToolCtx> = {}): ToolCtx => ({
  book,
  mode: 'auto',
  changes: newChangeSet('t', 'm'),
  guards: DEFAULT_GUARDS,
  skills: BUILTIN_SKILLS,
  loaded: [],
  ...extra,
})

async function connect(book: Book, role: 'edit' | 'suggest') {
  const server = createShiroMcp({
    client: 'Claude',
    ...(role === 'suggest' ? { suggests: true } : {}),
    book: async () => book,
  })
  const [a, b] = InMemoryTransport.createLinkedPair()
  await server.connect(a)
  const client = new Client({ name: 'test', version: '1' })
  await client.connect(b)
  return client
}

/** A book with a picture attached to Mara, in the World. */
async function withPicture() {
  const b = await makeBook()
  await runTool(
    'media',
    { action: 'import', entry: 'Mara Vey', data: b64(PNG), name: 'mara.png' },
    ctx(b),
  )
  return { b, path: b.world!.find('Mara Vey')!.media[0]! }
}

describe('pictures: view, import for a scene, insert', () => {
  it('shows a World picture as an image, and refuses what it cannot show', async () => {
    const { b, path } = await withPicture()
    const r = await runTool('media', { action: 'view', file: path }, ctx(b))
    expect(r.isError).toBeFalsy()
    expect(r.images).toEqual([{ type: 'image', mime: 'image/png', data: b64(PNG) }])
    await b.world!.fs.writeBytes('World/doc.pdf', new TextEncoder().encode('%PDF-1.7 hello there'))
    expect(
      (await runTool('media', { action: 'view', file: 'World/doc.pdf' }, ctx(b))).isError,
    ).toBe(true)
    expect(
      (await runTool('media', { action: 'view', file: '.shiro/project.json' }, ctx(b))).isError,
    ).toBe(true)
    const big = new Uint8Array(5 * 1024 * 1024 + 10)
    big.set(PNG)
    await b.vault.fs.writeBytes('assets/images/big.png', big)
    const r2 = await runTool('media', { action: 'view', file: 'assets/images/big.png' }, ctx(b))
    expect(r2.content).toContain('too large')
    // A picture of an entry kept from Shiro is not the agent's to see.
    await b.world!.update(b.world!.find('Mara Vey')!.id, { include: 'never' })
    expect((await runTool('media', { action: 'view', file: path }, ctx(b))).isError).toBe(true)
  })

  it('over MCP, view returns the picture itself', async () => {
    const { b, path } = await withPicture()
    const c = await connect(b, 'suggest')
    const r = await c.callTool({ name: 'media_read', arguments: { action: 'view', file: path } })
    expect(r.content).toContainEqual({ type: 'image', data: b64(PNG), mimeType: 'image/png' })
    expect(await listProposals(b)).toEqual([])
  })

  it('brings a picture into the book for a scene, and inserts it at a quote', async () => {
    const b = await makeBook()
    const c = ctx(b)
    const r = await runTool(
      'media',
      { action: 'import', scene: 'The Harbour', data: b64(PNG), name: 'Gull Photo.png' },
      c,
    )
    expect(r.content).toContain('Brought in assets/images/gull-photo.png for The Harbour')
    const webp = await runTool(
      'media',
      { action: 'import', scene: 'The Harbour', data: b64(WEBP), name: 'x.webp' },
      c,
    )
    expect(webp.content).toContain('PNG, JPEG or GIF')
    const id = sceneId(b, 'The Harbour')
    const ins = await runTool(
      'media',
      {
        action: 'insert',
        scene: 'The Harbour',
        file: 'assets/images/gull-photo.png',
        anchor: 'looked everywhere for the ferry',
        alt: 'A gull on a post',
        caption: 'The harbour gull',
      },
      c,
    )
    expect(ins.isError).toBeFalsy()
    expect(b.vault.bodyOf(id)).toContain(
      'grey and empty.\n\n![A gull on a post](assets/images/gull-photo.png "The harbour gull")\n\n“You’re late,” Joss said.',
    )
    await runTool(
      'media',
      {
        action: 'insert',
        scene: id,
        file: 'assets/images/gull-photo.png',
        anchor: 'Mara reached',
        position: 'before',
      },
      c,
    )
    expect(b.vault.bodyOf(id).startsWith('![](assets/images/gull-photo.png)\n\nMara reached')).toBe(
      true,
    )
  })

  it('over MCP, an insert suggested is a proposal; a World file waits as an action', async () => {
    const { b, path } = await withPicture()
    const id = sceneId(b, 'The Wheelhouse')
    await b.vault.fs.mkdir('assets/images')
    await b.vault.fs.writeBytes('assets/images/chart.png', PNG)
    const c = await connect(b, 'suggest')
    const r = await c.callTool({
      name: 'suggest',
      arguments: {
        tool: 'media',
        input: {
          action: 'insert',
          scene: id,
          file: 'assets/images/chart.png',
          anchor: 'Rousse kept',
        },
      },
    })
    expect(r.structuredContent).toMatchObject({ status: 'proposed' })
    expect(b.vault.bodyOf(id)).not.toContain('chart.png')
    const [p] = await listProposals(b)
    expect(p!.change.ops.map((o) => o.kind)).toEqual(['insert'])
    await applyProposal(b, p!.change.id)
    expect(b.vault.bodyOf(id)).toBe(
      'Rousse kept his eyes on the channel markers.\n\n![](assets/images/chart.png)\n',
    )
    const w = await c.callTool({
      name: 'suggest',
      arguments: {
        tool: 'media',
        input: { action: 'insert', scene: id, file: path, anchor: 'Rousse kept' },
      },
    })
    expect(w.structuredContent).toMatchObject({ status: 'proposed' })
    expect(await b.vault.fs.exists('assets/images/mara.png')).toBe(false)
  })
})
