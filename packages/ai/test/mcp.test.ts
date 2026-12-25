import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { describe, expect, it } from 'vitest'
import { bookCopy, newPenName, readPublish } from '@shiro/core'
import {
  applyProposal,
  createShiroMcp,
  listProposals,
  proposalActions,
  rejectProposal,
  PROVENANCE_FILE,
  type Book,
  type McpHost,
} from '../src'
import { makeBook } from './helpers'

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
const textOf = (r: unknown) =>
  ((r as { content: { type: string; text: string }[] }).content[0]?.text ?? '') as string
/** The agent suggests this call instead of making it (the suggest tool). */
const suggest = (c: Client, tool: string, input: Record<string, unknown>) =>
  c.callTool({ name: 'suggest', arguments: { tool, input } })

describe('Shiro over MCP', () => {
  it('lists Shiro’s own tools and the app’s actions, without the ones only Shiro needs', async () => {
    const c = await connect(await makeBook(), 'edit')
    const names = (await c.listTools()).tools.map((t) => t.name)
    expect(names).toEqual(
      expect.arrayContaining([
        'read',
        'search',
        'edit',
        'structure',
        'entries',
        'folders',
        'media',
        'maps',
        'style_sheet',
        'language',
        'whiteboard',
        'project',
        'export',
        'proposals',
        'suggest',
        'goals',
        'snapshots',
        'publish',
      ]),
    )
    expect(names).not.toContain('ask')
    expect(names).not.toContain('web')
    expect(names).not.toContain('image')
  })

  it('offers write only where the host has a Write model, and writes with it', async () => {
    const plain = await connect(await makeBook(), 'edit')
    expect((await plain.listTools()).tools.map((t) => t.name)).not.toContain('write')

    const book = await makeBook()
    const asked: string[] = []
    const c = await connect(book, 'edit', {
      writeProse: async (_b, instructions) => {
        asked.push(instructions)
        return 'The bell rang once.'
      },
    })
    expect((await c.listTools()).tools.map((t) => t.name)).toContain('write')
    const scene = book.vault.scenes().find((s) => s.title === 'The Wheelhouse')!.id
    const r = await c.callTool({
      name: 'write',
      arguments: { scene, instructions: 'One more line.' },
    })
    expect(r.isError).toBeFalsy()
    expect(asked).toEqual(['One more line.'])
    expect(book.vault.bodyOf(scene)).toContain('The bell rang once.')
  })

  it('reads the outline and the project card as resources', async () => {
    const c = await connect(await makeBook(), 'suggest')
    const card = await c.readResource({ uri: 'shiro://project/card' })
    expect((card.contents[0] as { text: string }).text).toContain('Salt and Silence')
    const r = await c.callTool({ name: 'read', arguments: { what: 'outline' } })
    expect(textOf(r)).toContain('The Harbour')
  })

  it('names the spelling in the project card and creates projects with one', async () => {
    const book = await makeBook()
    await book.vault.saveProject({ spelling: 'en-GB' })
    const made: unknown[] = []
    const c = await connect(book, 'edit', {
      create: async (o) => {
        made.push(o)
        return 'NEW'
      },
    })
    const card = await c.callTool({ name: 'project_read', arguments: { action: 'card' } })
    expect(textOf(card)).toContain('written in British English, with British spelling')
    await c.callTool({
      name: 'project',
      arguments: { action: 'create', title: 'Tide', spelling: 'en-AU' },
    })
    expect(made).toEqual([{ title: 'Tide', type: 'novel', language: 'en', spelling: 'en-AU' }])
    const wrong = await c.callTool({
      name: 'project',
      arguments: { action: 'create', title: 'Marée', language: 'fr', spelling: 'en-GB' },
    })
    expect(textOf(wrong)).toContain('not a variant of fr')
    expect(made).toHaveLength(1)
  })

  it('an agent that only suggests suggests an edit, which waits as a proposal named after the client', async () => {
    const book = await makeBook()
    const c = await connect(book, 'suggest')
    const scene = book.vault.scenes()[0]!
    const r = await suggest(c, 'edit', {
      action: 'replace',
      scene: 'The Harbour',
      old: 'as the storm broke',
      new: 'as the first storm broke',
    })
    expect(textOf(r)).toContain('proposal from Claude')
    expect((await book.vault.readScene(scene.id)).body).toContain('as the storm broke')
    const props = await listProposals(book)
    expect(props).toHaveLength(1)
    expect(props[0]!.client).toBe('Claude')
    expect(props[0]!.change.ops[0]).toMatchObject({ kind: 'text', new: 'as the first storm broke' })
  })

  it('edits an invented language as Shiro’s chat does: words, coined words, proposals', async () => {
    const book = await makeBook()
    await book.world!.create('language', 'Old Saltish', {
      lexicon: [{ word: 'kael', pos: 'noun', meaning: 'light' }],
    })
    const editing = await connect(book, 'edit')
    const read = await editing.callTool({ name: 'language_read', arguments: { action: 'read' } })
    expect(textOf(read)).toContain('kael (noun): light')
    const card = await editing.readResource({ uri: 'shiro://project/card' })
    expect((card.contents[0] as { text: string }).text).toContain(
      'Old Saltish (code x-salt, 1 word)',
    )
    // A coined word lands at once: the outside agent acts as the writer would.
    const args = {
      action: 'add_words',
      coined: true,
      words: [{ meaning: 'until', word: 'varrin' }],
    }
    const added = await editing.callTool({ name: 'language', arguments: args })
    expect(textOf(added)).toContain('Added to Old Saltish: varrin (until).')
    expect(book.world!.find('Old Saltish')!.data.lexicon).toHaveLength(2)
    // Suggested, the change waits in Shiro as a proposal.
    const suggesting = await connect(book, 'suggest')
    const r = await suggest(suggesting, 'language', {
      action: 'add_words',
      words: [{ word: 'tholl', meaning: 'deep water' }],
    })
    expect(textOf(r)).toContain('proposal from Claude')
    expect(book.world!.find('Old Saltish')!.data.lexicon).toHaveLength(2)
    expect(await listProposals(book)).toHaveLength(1)
  })

  it('a host that signs its actions leaves its signature on the proposal that holds one', async () => {
    const book = await makeBook()
    // Merging two scenes asks the writer first: suggested, the call itself waits, as an action.
    const args = { action: 'merge', scene: 'The Harbour' }
    // A host that does not sign (the CLI, the desktop app): no signature.
    await suggest(await connect(book, 'suggest'), 'structure', args)
    const [plain] = await listProposals(book)
    expect(proposalActions(plain!)).toMatchObject([{ kind: 'action', tool: 'structure' }])
    expect(plain!.seal).toBeUndefined()
    // One that does (Shiro Cloud) signs the proposal's id and its actions, as it will run them.
    const signed: { id: string; actions: unknown[] }[] = []
    const cloud = await connect(book, 'suggest', {
      client: 'ChatGPT',
      sealActions: (id, actions) => {
        signed.push({ id, actions })
        return 'signature'
      },
    })
    await suggest(cloud, 'structure', args)
    const mine = (await listProposals(book)).find((p) => p.client === 'ChatGPT')!
    expect(mine.seal).toBe('signature')
    expect(signed).toEqual([{ id: mine.change.id, actions: proposalActions(mine) }])
  })

  it('for an agent that edits, an edit lands and is recorded with the client’s name', async () => {
    const book = await makeBook()
    const c = await connect(book, 'edit')
    const scene = book.vault.scenes()[0]!
    await c.callTool({
      name: 'edit',
      arguments: {
        action: 'replace',
        scene: scene.id,
        old: 'as the storm broke',
        new: 'as the first storm broke',
      },
    })
    expect((await book.vault.readScene(scene.id)).body).toContain('as the first storm broke')
    const log = await book.vault.fs.read(PROVENANCE_FILE)
    expect(log).toContain('"model":"Claude"')
  })

  it('compiles an EPUB through the host', async () => {
    const saved: string[] = []
    const c = await connect(await makeBook(), 'suggest', {
      saveExport: async (name, data) => {
        saved.push(`${name}:${data.byteLength > 1000}`)
        return `/tmp/${name}`
      },
    })
    const r = await c.callTool({ name: 'compile', arguments: { preset: 'kdp-ebook' } })
    expect(textOf(r)).toContain('Saved Salt and Silence.epub')
    expect(saved).toEqual(['Salt and Silence.epub:true'])
  })

  it('the writer applies or rejects an agent’s proposal from the review list', async () => {
    const book = await makeBook()
    const c = await connect(book, 'suggest')
    const scene = book.vault.scenes()[0]!
    for (const [old, now] of [
      ['as the storm broke', 'as the first storm broke'],
      ['You’re late', 'You are late'],
    ])
      await suggest(c, 'edit', { action: 'replace', scene: scene.id, old, new: now })
    // Two proposals made in the same millisecond list in either order: find each by its text.
    const props = await listProposals(book)
    expect(props).toHaveLength(2)
    const proposing = (text: string) =>
      props.find((p) => JSON.stringify(p.change.ops).includes(text))
    const first = proposing('as the first storm broke')
    const second = proposing('You are late')
    expect(await applyProposal(book, first!.change.id)).toMatchObject({ applied: 1 })
    expect((await book.vault.readScene(scene.id)).body).toContain('as the first storm broke')
    await rejectProposal(book, second!.change.id)
    expect((await book.vault.readScene(scene.id)).body).toContain('You’re late')
    expect(await listProposals(book)).toHaveLength(0)
    expect(await applyProposal(book, '../escape')).toBeNull()
  })

  it('shows the book’s pen name and sets what the book keeps for itself', async () => {
    const book = await makeBook()
    const pen = { ...newPenName('Mara Vell'), bio: { en: 'By the sea.' }, alsoBy: ['Gull Island'] }
    await book.vault.saveProject({ publish: { penName: bookCopy(pen) } })
    const c = await connect(book, 'edit')
    const got = JSON.parse(
      textOf(await c.callTool({ name: 'publish_read', arguments: { action: 'get' } })),
    )
    expect(got).toMatchObject({
      author: 'Mara Vell',
      penName: { id: pen.id, name: 'Mara Vell' },
      aboutTheAuthor: 'By the sea.',
      alsoBy: ['Gull Island'],
    })
    await c.callTool({
      name: 'publish',
      arguments: {
        action: 'set',
        fields: { bio: 'Written for this book.', alsoBy: ['The Ledger'] },
      },
    })
    const after = readPublish(book.vault.project)
    expect(after.own).toEqual({ bio: 'Written for this book.', alsoBy: ['The Ledger'] })
    expect(after.penName!.name).toBe('Mara Vell')
    await c.callTool({ name: 'publish', arguments: { action: 'set', fields: { bio: '' } } })
    expect(readPublish(book.vault.project).own).toEqual({ alsoBy: ['The Ledger'] })
  })
})
