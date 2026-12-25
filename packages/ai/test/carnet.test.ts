import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { MemoryFs, parseFile, Vault, World } from '@shiro/core'
import { describe, expect, it } from 'vitest'
import {
  BUILTIN_SKILLS,
  CARNET_WITHOUT,
  createShiroMcp,
  DEFAULT_GUARDS,
  instructions,
  newChangeSet,
  projectCard,
  runTool,
  startersContext,
  toolbox,
  type Book,
  type ToolCtx,
} from '../src'

// Shiro in a Carnet (docs/specs/2026-12-06-carnet.md, "Shiro and MCP"): its card names pages and
// folders, its instructions speak of pages, and the book's tools are not offered.

async function makeCarnet(): Promise<Book> {
  const fs = new MemoryFs()
  const vault = await Vault.create(fs, {
    title: 'Garden',
    type: 'carnet',
    language: 'en',
    welcome: { title: 'Welcome', body: 'This is your Carnet.' },
  })
  const world = await World.open(fs, '')
  await fs.mkdir('Ideas')
  await world.create('custom', 'Plan', {}, { folder: 'Ideas' })
  await world.create('custom', 'Seeds', {}, { folder: 'Ideas' })
  return { vault, world, book: null, cast: [] }
}

const ctx = (book: Book): ToolCtx => ({
  book,
  mode: 'auto',
  changes: newChangeSet('t', 'm'),
  guards: DEFAULT_GUARDS,
  skills: BUILTIN_SKILLS,
  loaded: [],
})

describe('Shiro in a Carnet', () => {
  it('has a card of pages and folders, with no book in it', async () => {
    const card = projectCard(await makeCarnet())
    expect(card).toContain('"Garden", a Carnet')
    expect(card).toContain('Ideas (2 pages)')
    expect(card).toMatch(/\d+ pages in all\./)
    expect(card).not.toMatch(/Statuses|Labels|chapter/i)
  })

  it('is told of pages, not scenes', () => {
    const text = instructions('agent', 'en', 'scene', 'auto', { carnet: true })
    expect(text).toContain('Carnet')
    expect(text).toContain('notes_mode edit')
    expect(text).not.toContain('Call the unit of text a "scene"')
  })

  it('is not offered the book’s tools', () => {
    const names = toolbox(undefined, { carnet: true }).specs.map((t) => t.name)
    for (const name of CARNET_WITHOUT) expect(names).not.toContain(name)
    expect(names).toEqual(expect.arrayContaining(['entries', 'search']))
    expect(toolbox(undefined).specs.map((t) => t.name)).toContain('edit')
  })

  it('suggests starters about a page, in a Carnet rather than a book', async () => {
    const b = await makeCarnet()
    const plan = b.world!.find('Plan')!
    await b.world!.savePage(plan.id, 'Sow beans in May.')
    const ctx = startersContext(b, { focus: { view: 'world', entry: plan.id }, language: 'en' })!
    expect(ctx).toContain('Carnet: Garden')
    expect(ctx).toContain('reading the page "Plan"')
    expect(ctx).toContain('Sow beans in May.')
    expect(ctx).not.toMatch(/Book:|World entry/)
  })

  it('changes part of a page by an exact quote, and says when the quote is not there', async () => {
    const b = await makeCarnet()
    const plan = b.world!.find('Plan')!
    await b.world!.savePage(plan.id, 'Sow beans in May. Water them daily.')
    const c = ctx(b)
    await runTool(
      'entries',
      { action: 'update', name: 'Plan', notes_mode: 'edit', quote: 'in May', notes: 'in April' },
      c,
    )
    expect(await b.world!.readPage(plan.id)).toContain('Sow beans in April. Water them daily.')
    const missing = await runTool(
      'entries',
      { action: 'update', name: 'Plan', notes_mode: 'edit', quote: 'in June', notes: 'x' },
      c,
    )
    expect(missing.content).toMatch(/quote/i)
    expect(await b.world!.readPage(plan.id)).toContain('in April')
  })
})

describe('a Carnet over MCP', () => {
  async function connect(book: Book) {
    const server = createShiroMcp({ client: 'Claude', book: async () => book })
    const [a, b] = InMemoryTransport.createLinkedPair()
    await server.connect(a)
    const client = new Client({ name: 'test', version: '1' })
    await client.connect(b)
    return client
  }
  const textOf = (r: unknown) =>
    (r as { content: { type: string; text: string }[] }).content[0]?.text ?? ''

  it('refuses the tools for a book, and works on pages', async () => {
    const c = await connect(await makeCarnet())
    const read = await c.callTool({ name: 'read', arguments: { what: 'outline' } })
    expect(read.isError).toBe(true)
    expect(textOf(read)).toContain('Carnet')
    const goals = await c.callTool({ name: 'goals_read', arguments: { action: 'get' } })
    expect(textOf(goals)).toContain('is a Carnet')
    const pages = await c.callTool({ name: 'entries_read', arguments: { action: 'list' } })
    expect(pages.isError).toBeFalsy()
    expect(textOf(pages)).toContain('Plan')
  })
})

describe('Shiro works on a Carnet as it is', () => {
  async function vault(): Promise<{ b: Book; fs: MemoryFs }> {
    const fs = new MemoryFs({
      '.obsidian/app.json': '{}',
      'Welcome.md': 'Hello beans, see [[Plan]]. [[TK: check the dates]]',
      'Ideas/Plan.md': 'Sow beans in May.',
      'Dup/Plan.md': 'Another plan, no beans here... one bean.',
      'Hidden.md': '---\ninclude: never\n---\nSecret beans.',
    })
    const vault = await Vault.open(fs, 'Garden', { kind: 'carnet' })
    const world = await World.open(fs, '')
    return { b: { vault, world, book: null, cast: [] }, fs }
  }

  it('searches the words, mentions and markers of every page it may read', async () => {
    const { b } = await vault()
    const c = ctx(b)
    const text = await runTool('search', { mode: 'text', query: 'beans' }, c)
    expect(text.content).toContain('Welcome')
    expect(text.content).toContain('Plan [path:Ideas/Plan.md] (Ideas)')
    expect(text.content).not.toContain('Secret')
    const mentions = await runTool('search', { mode: 'mentions', query: 'Plan' }, c)
    expect(mentions.content).toMatch(/Welcome .*: 1/)
    const markers = await runTool('search', { mode: 'markers' }, c)
    expect(markers.content).toContain('check the dates')
    const meaning = await runTool('search', { mode: 'meaning', query: 'beans' }, c)
    expect(meaning.content).not.toContain('with read')
  })

  it("comments on a passage of a page, and lists a page's threads", async () => {
    const { b } = await vault()
    const c = ctx(b)
    const made = await runTool(
      'comments',
      { action: 'add', scene: 'Ideas/Plan', quote: 'beans in May', text: 'Or in June?' },
      c,
    )
    expect(made.content).toMatch(/comment on Plan/)
    const listed = await runTool('comments', { action: 'list', scene: 'Ideas/Plan' }, c)
    expect(listed.content).toContain('Plan · ')
    expect(listed.content).toContain('Or in June?')
    // The other page of that name has none, and a passage that is not there is refused.
    const twin = await runTool('comments', { action: 'list', scene: 'Dup/Plan' }, c)
    expect(twin.content).toBe('No comments.')
    const none = await runTool(
      'comments',
      { action: 'add', scene: 'Welcome', quote: 'not in the page', text: 'x' },
      c,
    )
    expect(none.isError ?? none.content).toBeTruthy()
    expect(none.content).not.toMatch(/Added/)
  })

  it('makes a page in the folder named, whatever the folder is called', async () => {
    const { b, fs } = await vault()
    const c = ctx(b)
    await runTool('entries', { action: 'create', name: 'Seeds', folder: 'Ideas' }, c)
    const made = parseFile(await fs.read('Ideas/Seeds.md'))
    expect(made.data).not.toHaveProperty('type')
    await runTool('entries', { action: 'create', name: 'Rows', at: 'Ideas', kind: 'mindmap' }, c)
    expect(parseFile(await fs.read('Ideas/Rows.md')).data.type).toBe('mindmap')
    // No such folder: nothing is made in a kind's folder that is not there.
    const none = await runTool(
      'entries',
      { action: 'create', name: 'Mara', folder: 'Characters' },
      c,
    )
    expect(none.content).toMatch(/No folder/)
    // A name another folder has is free here, and a page is told from its twin by its path.
    await runTool('entries', { action: 'create', name: 'Plan' }, c)
    expect(await fs.exists('Plan.md')).toBe(true)
    await runTool('entries', { action: 'update', name: 'Dup/Plan', notes: 'More.' }, c)
    expect(await fs.read('Dup/Plan.md')).toContain('More.')
    expect(await fs.read('Ideas/Plan.md')).not.toContain('More.')
  })

  it('gives a page a kind, and takes it away, where the page is', async () => {
    const { b, fs } = await vault()
    const c = ctx(b)
    await runTool('entries', { action: 'turn_into', name: 'Ideas/Plan', kind: 'idea' }, c)
    expect(parseFile(await fs.read('Ideas/Plan.md')).data.type).toBe('idea')
    await runTool('entries', { action: 'turn_into', name: 'Ideas/Plan', kind: 'page' }, c)
    expect(parseFile(await fs.read('Ideas/Plan.md')).data).not.toHaveProperty('type')
  })

  it('keeps its card the same when a page is made', async () => {
    const { b } = await vault()
    const card = projectCard(b, { counts: false })
    await b.world!.create('custom', 'One more', {}, { folder: 'Ideas' })
    expect(projectCard(b, { counts: false })).toBe(card)
    expect(card).toContain('Folders at the root: Dup, Ideas.')
    expect(projectCard(b)).toContain('Ideas (2 pages)')
  })
})
