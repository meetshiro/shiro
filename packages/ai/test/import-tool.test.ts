import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import {
  BUILTIN_SKILLS,
  DEFAULT_GUARDS,
  applyProposal,
  createShiroMcp,
  listProposals,
  newChangeSet,
  runTool,
  sniffDocument,
  type Book,
  type ImportedFile,
  type McpHost,
  type ToolCtx,
} from '../src'
import { makeBook } from './helpers'

const ctx = (book: Book, extra: Partial<ToolCtx> = {}): ToolCtx => ({
  book,
  mode: 'auto',
  changes: newChangeSet('t', 'm'),
  guards: DEFAULT_GUARDS,
  skills: BUILTIN_SKILLS,
  loaded: [],
  ...extra,
})
const b64 = (d: Uint8Array) => btoa(String.fromCharCode(...d))
const enc = (s: string) => new TextEncoder().encode(s)

const MARKDOWN = `# Low tide

## The pier

The pier was slick with weed.

## The boathouse

Rousse counted the oars twice.

# High water

## The flood

The water came in over the sill.
`

/** A small Word document: two chapters by Heading 1, scenes by Heading 2. */
function docx(): Uint8Array {
  const p = (text: string, style?: string) =>
    `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}<w:r><w:t>${text}</w:t></w:r></w:p>`
  const w = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
  return zipSync({
    '[Content_Types].xml': strToU8(
      '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
    ),
    'word/styles.xml': strToU8(
      `<?xml version="1.0"?><w:styles ${w}><w:style w:styleId="Heading1"><w:name w:val="heading 1"/></w:style><w:style w:styleId="Heading2"><w:name w:val="heading 2"/></w:style></w:styles>`,
    ),
    'word/document.xml': strToU8(
      `<?xml version="1.0"?><w:document ${w}><w:body>${p('The ferry', 'Heading1')}${p('Departure', 'Heading2')}${p('The horn sounded twice.')}${p('Crossing', 'Heading2')}${p('Mid-channel the fog closed in.')}</w:body></w:document>`,
    ),
  })
}

async function connect(book: Book, role: 'edit' | 'suggest', extra: Partial<McpHost> = {}) {
  const server = createShiroMcp({
    client: 'Claude',
    ...(role === 'suggest' ? { suggests: true } : {}),
    book: async () => book,
    ...extra,
  })
  const [a, b] = InMemoryTransport.createLinkedPair()
  await server.connect(a)
  const client = new Client({ name: 'test', version: '1' })
  await client.connect(b)
  return client
}

describe('the import tool', () => {
  it('knows documents by their bytes', () => {
    expect(sniffDocument(docx(), 'x.zip')).toBe('docx')
    expect(sniffDocument(zipSync({ 'a.md': strToU8('# A') }))).toBe('zip')
    expect(sniffDocument(enc('{\\rtf1 Hello}'))).toBe('rtf')
    expect(sniffDocument(enc('# Hello'), 'notes.md')).toBe('md')
    expect(sniffDocument(enc('Hello'))).toBe('txt')
    expect(sniffDocument(enc('<!doctype html><html></html>'))).toBeNull()
    expect(
      sniffDocument(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0])),
    ).toBeNull()
  })

  it('previews and adds a Markdown document at the end of the book in Auto', async () => {
    const b = await makeBook()
    const c = ctx(b)
    const data = b64(enc(MARKDOWN))
    const p = await runTool('import', { action: 'preview', data, name: 'tides.md' }, c)
    expect(p.content).toContain('tides.md would add 2 chapters and 3 scenes')
    expect(p.content).toContain('Low tide (2 scenes, 11 words)')
    expect(p.content).toContain('  - The pier (6 words)')
    expect(b.vault.scenes()).toHaveLength(3)
    const r = await runTool('import', { action: 'add', data, name: 'tides.md' }, c)
    expect(r.content).toContain('Added 2 chapters and 3 scenes')
    const chapters = b.vault.manuscript.children.map((n) => n.title)
    expect(chapters).toEqual(['Chapter 1', 'Low tide', 'High water'])
    const flood = b.vault.scenes().find((s) => s.title === 'The flood')!
    expect(b.vault.bodyOf(flood.id)).toBe('The water came in over the sill.')
  })

  it('adds after a chapter, and reads RTF and text', async () => {
    const b = await makeBook()
    await b.vault.createFolder(b.vault.manuscript.id, 'Coda')
    const c = ctx(b)
    const rtf = b64(enc('{\\rtf1\\ansi The gulls were loud.\\par}'))
    await runTool('import', { action: 'add', data: rtf, name: 'gulls.rtf', after: 'Chapter 1' }, c)
    expect(b.vault.manuscript.children.map((n) => n.title)).toEqual(['Chapter 1', 'gulls', 'Coda'])
    const text = 'Chapter One\n\nThe rope held.\n\n***\n\nThen it did not.\n'
    const t = await runTool('import', { action: 'preview', data: b64(enc(text)), name: 'r.txt' }, c)
    expect(t.content).toContain('1 chapter and 2 scenes')
    const html = await runTool(
      'import',
      { action: 'preview', data: b64(enc('<html><body>x</body></html>')) },
      c,
    )
    expect(html.isError).toBe(true)
  })

  it('over MCP, suggested, a Word document from an upload link is one proposal', async () => {
    const b = await makeBook()
    let taken = 0
    const host: Partial<McpHost> = {
      links: {
        link: async () => ({ url: '', expiresAt: '' }),
        upload: async () => ({ id: 'u1', url: '', expiresAt: '' }),
        take: async (): Promise<ImportedFile | null> => {
          taken++
          return taken === 1 ? { data: docx(), name: 'Ferry.docx' } : null
        },
      },
    }
    const client = await connect(b, 'suggest', host)
    const pre = await client.callTool({
      name: 'import_read',
      arguments: { action: 'preview', upload: 'u1' },
    })
    expect((pre.content as { text: string }[])[0]!.text).toContain(
      'Ferry.docx would add 1 chapter and 2 scenes',
    )
    // The upload was read once; the session keeps it for the add.
    const r = await client.callTool({
      name: 'suggest',
      arguments: { tool: 'import', input: { action: 'add', upload: 'u1' } },
    })
    expect(r.structuredContent).toMatchObject({ status: 'proposed' })
    expect(b.vault.scenes()).toHaveLength(3)
    const [p] = await listProposals(b)
    expect(p!.change.ops.map((o) => o.kind)).toEqual([
      'create-chapter',
      'create-scene',
      'create-scene',
    ])
    await applyProposal(b, p!.change.id)
    const crossing = b.vault.scenes().find((s) => s.title === 'Crossing')!
    expect(b.vault.bodyOf(crossing.id)).toBe('Mid-channel the fog closed in.')
    expect(b.vault.parentOf(crossing.id)?.title).toBe('The ferry')
  })

  it('over MCP, for an agent that edits, fetches a document from a link', async () => {
    const b = await makeBook()
    const f = (async () =>
      new Response(enc(MARKDOWN) as BodyInit, {
        headers: { 'content-disposition': 'attachment; filename="tides.md"' },
      })) as unknown as typeof fetch
    const client = await connect(b, 'edit', { fetch: f })
    const r = await client.callTool({
      name: 'import',
      arguments: { action: 'add', url: 'https://example.com/tides' },
    })
    expect(r.structuredContent).toMatchObject({ status: 'done' })
    expect(b.vault.scenes().map((s) => s.title)).toContain('The boathouse')
  })
})
