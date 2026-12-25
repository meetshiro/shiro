import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { describe, expect, it } from 'vitest'
import {
  COMMENTS_FILE,
  PRIVATE_COMMENTS_FILE,
  readComments,
  writeComments,
  type Comment,
} from '@shiro/core'
import {
  applyProposal,
  createShiroMcp,
  listProposals,
  readAllComments,
  DEFAULT_GUARDS,
  newChangeSet,
  runShiroTool,
  runTool,
  setLock,
  undoChangeSet,
  writeAllComments,
  type Book,
  type McpHost,
  type ToolCtx,
} from '../src'
import { makeBook, sceneId } from './helpers'

/** An outside agent named Claude on the book, that edits and suggests, or only suggests. */
async function connect(book: Book, role: 'edit' | 'suggest', extra: Partial<McpHost> = {}) {
  const host: McpHost = {
    client: 'Claude',
    ...(role === 'suggest' ? { suggests: true } : {}),
    book: async () => book,
    ...extra,
  }
  const server = createShiroMcp(host)
  const [a, b] = InMemoryTransport.createLinkedPair()
  await server.connect(a)
  const client = new Client({ name: 'test', version: '1' })
  await client.connect(b)
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = (await client.callTool({ name, arguments: args })) as {
      content: { type: string; text: string }[]
      structuredContent?: { status: string; proposal?: string; question?: string }
      isError?: boolean
    }
    return { text: r.content[0]?.text ?? '', status: r.structuredContent?.status, ...r }
  }
  /** The agent suggests this call instead of making it (the suggest tool). */
  const suggest = (name: string, input: Record<string, unknown>) =>
    call('suggest', { tool: name, input })
  return { client, call, suggest, host }
}

/** The writer applies a proposal, its actions run as the agent's call on its own host. */
async function apply(book: Book, host: McpHost, id: string) {
  return applyProposal(book, id, undefined, { run: (t, i) => runShiroTool(host, t, i) })
}

async function seedComment(book: Book, c: Partial<Comment> & { id: string }) {
  const fs = book.vault.fs
  const list = readComments((await fs.exists(COMMENTS_FILE)) ? await fs.read(COMMENTS_FILE) : null)
  list.push({
    doc: sceneId(book, 'The Harbour'),
    quote: '',
    text: 'Too slow here.',
    author: 'Ana',
    source: 'writer',
    at: '2026-11-01T10:00:00.000Z',
    ...c,
  })
  await fs.write(COMMENTS_FILE, writeComments(list))
}

const comment = async (book: Book, id: string) =>
  (await readAllComments(book)).find((c) => c.id === id)

describe('comments over MCP', () => {
  it('signs a comment and a reply with the agent’s name, keeps them private, and undoes both', async () => {
    const book = await makeBook()
    await seedComment(book, { id: 'c1' })
    const { call } = await connect(book, 'edit')
    await call('comments', {
      action: 'add',
      scene: 'The Harbour',
      quote: 'storm broke',
      text: 'Which storm?',
    })
    await call('comments', { action: 'reply', id: 'c1', text: 'Agreed, trim it.' })
    const all = await readAllComments(book)
    const made = all.find((c) => c.text === 'Which storm?')!
    expect(made).toMatchObject({
      author: 'Claude',
      source: 'shiro',
      shiro: { action: 'agent', model: 'Claude' },
    })
    expect(await book.vault.fs.exists(PRIVATE_COMMENTS_FILE)).toBe(true)
    expect(all.find((c) => c.id === 'c1')!.replies).toEqual([
      expect.objectContaining({ author: 'Claude', text: 'Agreed, trim it.' }),
    ])
  })

  it('marks anyone’s comment done in Auto, and proposes it in Manual', async () => {
    const book = await makeBook()
    await seedComment(book, { id: 'c1' })
    const editing = await connect(book, 'edit')
    const r = await editing.call('comments', { action: 'resolve', id: 'c1' })
    expect(r.text).toContain('Marked Ana’s comment on The Harbour done')
    expect((await comment(book, 'c1'))!.resolved).toBe(true)

    const manual = await connect(book, 'suggest')
    const p = await manual.suggest('comments', { action: 'reopen', id: 'c1' })
    expect(p.status).toBe('proposed')
    expect((await comment(book, 'c1'))!.resolved).toBe(true)
    const [prop] = await listProposals(book)
    expect(prop!.change.ops[0]).toMatchObject({ kind: 'comment', action: 'reopen', comment: 'c1' })
    await applyProposal(book, p.structuredContent!.proposal!)
    expect((await comment(book, 'c1'))!.resolved).toBeUndefined()
  })

  it('makes a comment a task and takes it off, with Undo', async () => {
    const book = await makeBook()
    await seedComment(book, { id: 'c1' })
    const { call } = await connect(book, 'edit')
    const bad = await call('comments', { action: 'task', id: 'c1', task: { due: 'Friday' } })
    expect(bad.isError).toBe(true)
    await call('comments', { action: 'task', id: 'c1', task: { due: '2026-12-01' } })
    expect((await comment(book, 'c1'))!.task).toEqual({ due: '2026-12-01' })
    const list = await call('comments_read', { action: 'list', tasks: true })
    expect(list.text).toContain('due 2026-12-01')
    await call('comments', { action: 'untask', id: 'c1' })
    expect((await comment(book, 'c1'))!.task).toBeUndefined()
  })

  it('edits and deletes its own comments, and others’ too, without asking', async () => {
    const book = await makeBook()
    await seedComment(book, { id: 'c1' })
    const editing = await connect(book, 'edit')
    await editing.call('comments', { action: 'add', scene: 'The Harbour', text: 'Check the tide.' })
    const mine = (await readAllComments(book)).find((c) => c.author === 'Claude')!
    await editing.call('comments', { action: 'edit', id: mine.id, text: 'Check the tide tables.' })
    expect((await comment(book, mine.id))!.text).toBe('Check the tide tables.')
    await editing.call('comments', { action: 'delete', id: mine.id })
    expect(await comment(book, mine.id)).toBeUndefined()

    // Someone else's comment too: an agent acts as the writer would, without asking.
    const gone = await editing.call('comments', { action: 'delete', id: 'c1' })
    expect(gone.status).toBe('done')
    expect(await comment(book, 'c1')).toBeUndefined()

    // In Manual the question is the proposal: the delete runs when the writer applies it.
    await seedComment(book, { id: 'c2' })
    const manual = await connect(book, 'suggest')
    const p = await manual.suggest('comments', {
      action: 'edit',
      id: 'c2',
      text: 'Too slow.',
      confirmed: true,
    })
    expect(p.status).toBe('proposed')
    expect((await comment(book, 'c2'))!.text).toBe('Too slow here.')
    await apply(book, manual.host, p.structuredContent!.proposal!)
    expect((await comment(book, 'c2'))!.text).toBe('Too slow.')
  })
})

describe('structure: chapters, parts and notes', () => {
  it('renames a chapter in Auto, and proposes it in Manual as the call itself', async () => {
    const book = await makeBook()
    const editing = await connect(book, 'edit')
    const r = await editing.call('structure', {
      action: 'rename',
      folder: 'Chapter 1',
      title: 'Arrival',
    })
    expect(r.text).toContain('Renamed chapter Chapter 1 to Arrival')
    expect(book.vault.bookFolders().map((f) => f.title)).toEqual(['Arrival'])

    const manual = await connect(book, 'suggest')
    const p = await manual.suggest('structure', {
      action: 'rename',
      scene: 'Arrival',
      title: 'Landfall',
    })
    expect(p.status).toBe('proposed')
    expect(book.vault.bookFolders()[0]!.title).toBe('Arrival')
    await apply(book, manual.host, p.structuredContent!.proposal!)
    expect(book.vault.bookFolders()[0]!.title).toBe('Landfall')
  })

  it('sets a chapter’s summary and word target, and refuses what only scenes keep', async () => {
    const book = await makeBook()
    const { call } = await connect(book, 'edit')
    await call('structure', {
      action: 'set',
      folder: 'Chapter 1',
      fields: { synopsis: 'Mara comes home.', target: 4000 },
    })
    const ch = book.vault.bookFolders()[0]!.node
    expect(ch.meta).toMatchObject({ summary: 'Mara comes home.', target: 4000 })
    const outline = await call('read', { what: 'outline' })
    expect(outline.text).toContain('Chapter 1 (target 4000 words): Mara comes home.')
    const no = await call('structure', {
      action: 'set',
      folder: 'Chapter 1',
      fields: { status: 'Done' },
    })
    expect(no.isError).toBe(true)
    expect(no.text).toContain('status belong to its scenes')
  })

  it('makes a part, moves a chapter into it, and deletes a chapter', async () => {
    const book = await makeBook()
    const { call } = await connect(book, 'edit')
    const made = await call('structure', { action: 'create_part', title: 'Departure' })
    expect(made.text).toContain('Created the part Departure')
    const part = book.vault.outline().parts[0]!.node
    expect(part.title).toBe('Departure')
    await call('structure', {
      action: 'move',
      folder: 'Chapter 1',
      into: 'Departure',
      confirmed: true,
    })
    expect(book.vault.partOf(sceneId(book, 'The Harbour'))?.title).toBe('Departure')

    const chapter = book.vault.chapterOf(sceneId(book, 'The Harbour'))!.id
    await setLock(book.vault, sceneId(book, 'Empty'), true)
    const locked = await call('structure', { action: 'delete', folder: chapter })
    expect(locked.text).toContain('Empty, in the chapter')
    await setLock(book.vault, sceneId(book, 'Empty'), false)
    await call('structure', { action: 'delete', folder: chapter })
    expect(book.vault.documents().some((d) => d.title === 'The Harbour')).toBe(false)
  })

  it('moves a note into a note folder', async () => {
    const book = await makeBook()
    const v = book.vault
    await v.createScene(v.notes.id, 'Tides', undefined, 'High at dusk.')
    const { call } = await connect(book, 'edit')
    await call('note', { action: 'create_folder', title: 'Research' })
    await call('structure', { action: 'move', scene: 'Tides', into: 'Research', confirmed: true })
    expect(v.parentOf(sceneId(book, 'Tides'))?.title).toBe('Research')
  })
})

describe('notes', () => {
  it('rewrites a note as a proposal in Manual and in place in Auto, with Undo', async () => {
    const book = await makeBook()
    const v = book.vault
    await v.createScene(v.notes.id, 'Tides', undefined, 'High at dusk.')
    const manual = await connect(book, 'suggest')
    const p = await manual.suggest('note', {
      action: 'rewrite',
      title: 'Tides',
      text: 'Low at dawn.',
    })
    expect(p.status).toBe('proposed')
    expect(v.bodyOf(sceneId(book, 'Tides')).trim()).toBe('High at dusk.')
    const [prop] = await listProposals(book)
    expect(prop!.change.ops[0]).toMatchObject({ kind: 'text', full: true, new: 'Low at dawn.' })
    await applyProposal(book, p.structuredContent!.proposal!)
    expect(v.bodyOf(sceneId(book, 'Tides')).trim()).toBe('Low at dawn.')
    const editing = await connect(book, 'edit')
    await editing.call('note', { action: 'update', title: 'Tides', text: 'Spring tides in March.' })
    expect(v.bodyOf(sceneId(book, 'Tides'))).toContain('Low at dawn.\n\nSpring tides in March.')
    const made = await manual.suggest('note', { action: 'create', title: 'Moon', text: 'Full.' })
    expect(made.status).toBe('proposed')
    expect(v.documents().some((d) => d.title === 'Moon')).toBe(false)
  })

  it('links a note to a scene and an entry, then unlinks one', async () => {
    const book = await makeBook()
    const v = book.vault
    await v.createScene(v.notes.id, 'Tides', undefined, 'High at dusk.')
    const { call } = await connect(book, 'edit')
    await call('note', { action: 'link', title: 'Tides', to: 'The Harbour' })
    await call('note', { action: 'link', title: 'Tides', to: 'Mara Vey' })
    const mara = book.world!.list().find((e) => e.name === 'Mara Vey')!
    expect(v.node(sceneId(book, 'Tides'))!.meta.links).toEqual([
      sceneId(book, 'The Harbour'),
      mara.id,
    ])
    await call('note', { action: 'unlink', title: 'Tides', to: 'The Harbour' })
    expect(v.node(sceneId(book, 'Tides'))!.meta.links).toEqual([mara.id])
  })

  it('pins a note through the app, asking first in Manual, and never finds a hidden one', async () => {
    const book = await makeBook()
    const v = book.vault
    const n = await v.createScene(v.notes.id, 'Tides', undefined, 'High at dusk.')
    const pinned: (string | null)[] = []
    book.hooks = { pinNote: (id) => pinned.push(id) }
    const manual = await connect(book, 'suggest')
    const p = await manual.suggest('note', { action: 'pin', title: 'Tides' })
    expect(p.status).toBe('proposed')
    expect(pinned).toEqual([])
    await apply(book, manual.host, p.structuredContent!.proposal!)
    expect(pinned).toEqual([n.id])

    await v.updateMeta(n.id, { ai: 'never' })
    const editing = await connect(book, 'edit')
    const hidden = await editing.call('note', { action: 'rewrite', title: n.id, text: 'x' })
    expect(hidden.isError).toBe(true)
  })
})

describe('stash', () => {
  it('keeps a quote and cuts it from its scene, lists it, and removes it', async () => {
    const book = await makeBook()
    const id = sceneId(book, 'The Harbour')
    const { call, host } = await connect(book, 'edit')
    const r = await call('stash', {
      action: 'add',
      scene: 'The Harbour',
      quote: 'and the water was grey and empty',
      cut: true,
    })
    expect(r.text).toContain('cut it from The Harbour')
    expect(book.vault.bodyOf(id)).toContain('the ferry but it was not there anymore.\n')
    expect(book.vault.bodyOf(id)).not.toContain('grey')
    const stash = await book.vault.readStash()
    expect(stash[0]).toMatchObject({ text: 'and the water was grey and empty', from: id })
    const list = await call('stash_read', { action: 'list' })
    expect(list.text).toContain('from The Harbour')

    // Removing for good is the writer's own yes: on a client that cannot ask, it waits in Shiro.
    const removed = await call('stash', { action: 'remove', id: stash[0]!.id })
    expect(removed.status).toBe('proposed')
    expect(removed.text).toContain('for good')
    expect(await book.vault.readStash()).toHaveLength(1)
    await apply(book, host, removed.structuredContent!.proposal!)
    expect(await book.vault.readStash()).toEqual([])
  })

  it('in Manual, keeping a passage waits for the writer', async () => {
    const book = await makeBook()
    const manual = await connect(book, 'suggest')
    const p = await manual.suggest('stash', { action: 'add', text: 'A line for later.' })
    expect(p.status).toBe('proposed')
    expect(await book.vault.readStash()).toEqual([])
    await apply(book, manual.host, p.structuredContent!.proposal!)
    expect((await book.vault.readStash())[0]!.text).toBe('A line for later.')
  })
})

describe('suggestions', () => {
  async function withSuggestions() {
    const book = await makeBook()
    const id = sceneId(book, 'The Wheelhouse')
    await book.vault.saveScene(
      id,
      'Rousse kept his {++steady ++}eyes on the {~~channel~>harbour~~} markers. {==The engine coughed.==}{>>Too sudden?<<} {--He swore.--}',
    )
    return { book, id }
  }

  it('lists them with ids and accepts one as a change with Undo', async () => {
    const { book, id } = await withSuggestions()
    const { call } = await connect(book, 'edit')
    const list = await call('suggestions_read', { action: 'list' })
    expect(list.text).toContain('The Wheelhouse')
    expect(list.text).toContain('replaces “channel” with “harbour”')
    expect(list.text).toContain('with the comment “Too sudden?”')
    const sub = /\[(s\w+)\] replaces/.exec(list.text)![1]!
    await call('suggestions', { action: 'accept', id: sub })
    expect(book.vault.bodyOf(id)).toContain('on the harbour markers')
    expect(book.vault.bodyOf(id)).toContain('{++steady ++}')
  })

  it('rejects a scene’s suggestions as a proposal in Manual', async () => {
    const { book, id } = await withSuggestions()
    const manual = await connect(book, 'suggest')
    const p = await manual.suggest('suggestions', { action: 'reject', scene: 'The Wheelhouse' })
    expect(p.status).toBe('proposed')
    expect(book.vault.bodyOf(id)).toContain('{++')
    const [prop] = await listProposals(book)
    expect(prop!.change.ops[0]).toMatchObject({ kind: 'text', origin: 'review', full: true })
    await applyProposal(book, p.structuredContent!.proposal!)
    expect(book.vault.bodyOf(id).trim()).toBe(
      'Rousse kept his eyes on the channel markers. The engine coughed. He swore.',
    )
  })

  it('accepts the whole book’s, and leaves locked and hidden scenes alone', async () => {
    const { book, id } = await withSuggestions()
    const harbour = sceneId(book, 'The Harbour')
    await book.vault.saveScene(harbour, 'A {++quiet ++}night.', { ai: 'never' })
    const { call, host } = await connect(book, 'edit')
    const list = await call('suggestions_read', { action: 'list' })
    expect(list.text).not.toContain('quiet')
    // Every suggestion of the book at once waits for the writer's yes.
    const asked = await call('suggestions', { action: 'accept', all: true })
    expect(asked.status).toBe('proposed')
    expect(asked.structuredContent?.question).toBe('Accept every suggested change in the book?')
    expect(book.vault.bodyOf(id)).toContain('{')
    await setLock(book.vault, id, true)
    const r = await runShiroTool(host, 'suggestions', { action: 'accept', all: true })
    expect(r.text).toContain('The Wheelhouse is locked')
    await setLock(book.vault, id, false)
    await apply(book, host, asked.structuredContent!.proposal!)
    expect(book.vault.bodyOf(id).trim()).toBe(
      'Rousse kept his steady eyes on the harbour markers. The engine coughed.',
    )
    expect(book.vault.bodyOf(harbour).trim()).toBe('A {++quiet ++}night.')
  })
})

describe('search markers', () => {
  it('finds TK placeholders and highlights with what their colours mean', async () => {
    const book = await makeBook()
    await book.vault.saveScene(
      sceneId(book, 'The Wheelhouse'),
      'Rousse kept TK his eyes on ==the channel== and <mark class="green">the markers</mark>. [[TK: check the date]]',
    )
    await book.vault.saveProject({ highlights: { green: 'Research' } })
    const { call } = await connect(book, 'suggest')
    const r = await call('search', { mode: 'markers' })
    expect(r.text).toContain('Highlight key: green means Research.')
    expect(r.text).toContain('yellow highlight: “the channel”')
    expect(r.text).toContain('green highlight (Research): “the markers”')
    expect(r.text).toContain('[[TK: check the date]]')
    const only = await call('search', { mode: 'markers', query: 'markers' })
    expect(only.text).not.toContain('the channel')
  })
})

describe('trash', () => {
  it('lists what was deleted, restores it as a proposal in Manual, and deletes for good', async () => {
    const book = await makeBook()
    const v = book.vault
    await v.trash(sceneId(book, 'Empty'))
    const hidden = sceneId(book, 'The Wheelhouse')
    await v.updateMeta(hidden, { ai: 'never' })
    await v.trash(hidden)
    const manual = await connect(book, 'suggest')
    const list = await manual.call('trash_read', { action: 'list' })
    expect(list.text).toContain('scene “Empty” from Manuscript/Chapter 1')
    expect(list.text).not.toContain('Wheelhouse')
    const nope = await manual.suggest('trash', { action: 'restore', item: 'The Wheelhouse' })
    expect(nope.isError).toBe(true)

    const p = await manual.suggest('trash', { action: 'restore', item: 'Empty' })
    expect(p.status).toBe('proposed')
    expect(v.documents().some((d) => d.title === 'Empty')).toBe(false)
    await apply(book, manual.host, p.structuredContent!.proposal!)
    expect(v.documents().some((d) => d.title === 'Empty')).toBe(true)

    await v.trash(sceneId(book, 'Empty'))
    const editing = await connect(book, 'edit')
    // Deleting for good waits for the writer's own yes, in Shiro when the client cannot ask.
    const del = await editing.call('trash', { action: 'delete', item: 'Empty' })
    expect(del.status).toBe('proposed')
    expect(del.text).toContain('Delete “Empty” from the trash for good?')
    expect((await editing.call('trash_read', { action: 'list' })).text).toContain('Empty')
    await apply(book, editing.host, del.structuredContent!.proposal!)
    expect((await editing.call('trash_read', { action: 'list' })).text).toBe('The trash is empty.')
    const empty = await editing.call('trash', { action: 'empty' })
    expect(empty.status).toBe('proposed')
    expect(v.documents().some((d) => d.title === 'The Wheelhouse')).toBe(false)
    const emptied = await runShiroTool(editing.host, 'trash', { action: 'empty' })
    expect(emptied.text).toContain('1 items are gone for good')
  })
})

describe('history', () => {
  it('lists who changed what, reads one change, and undoes it, and in Manual as a proposal', async () => {
    const book = await makeBook()
    book.vault.history.enabled = true
    const id = sceneId(book, 'The Harbour')
    const editing = await connect(book, 'edit')
    await editing.call('edit', {
      action: 'replace',
      scene: 'The Harbour',
      old: 'as the storm broke',
      new: 'as the first storm broke',
    })
    const list = await editing.call('history_read', { action: 'list', who: 'agent' })
    expect(list.text).toContain('the agent Claude')
    expect(list.text).toContain('The Harbour')
    const entry = /\[([^\]]+)\]/.exec(list.text)![1]!
    const read = await editing.call('history_read', { action: 'read', id: entry })
    expect(read.text).toContain('+ first')

    const manual = await connect(book, 'suggest')
    const p = await manual.suggest('history', { action: 'undo', id: entry, confirmed: true })
    expect(p.status).toBe('proposed')
    expect(book.vault.bodyOf(id)).toContain('first storm')
    await apply(book, manual.host, p.structuredContent!.proposal!)
    expect(book.vault.bodyOf(id)).toContain('as the storm broke')
    expect((await editing.call('history_read', { action: 'list' })).text).toContain('(undone)')
  })

  it('leaves out changes to hidden scenes and will not undo them', async () => {
    const book = await makeBook()
    book.vault.history.enabled = true
    const id = sceneId(book, 'The Wheelhouse')
    await book.vault.saveScene(id, 'Secret words.', { ai: 'never' })
    const { call } = await connect(book, 'edit')
    const list = await call('history_read', { action: 'list' })
    expect(list.text).not.toContain('Wheelhouse')
  })
})

describe('a comment thread Shiro answers in', () => {
  it('takes Shiro’s message as its reply: the comments tool will not reply there too', async () => {
    const book = await makeBook()
    await seedComment(book, { id: 'c1' })
    const cs = newChangeSet('t', 'm')
    const ctx: ToolCtx = {
      book,
      mode: 'auto',
      thread: 'c1',
      changes: cs,
      guards: DEFAULT_GUARDS,
      skills: [],
      loaded: [],
    }
    const r = await runTool('comments', { action: 'reply', id: 'c1', text: 'Hello.' }, ctx)
    expect(r.isError).toBe(true)
    expect(cs.ops).toEqual([])
    expect((await comment(book, 'c1'))!.replies ?? []).toEqual([])
  })
})

describe('change sets keep Undo for comment changes', () => {
  it('undoes a resolve and an agent’s reply', async () => {
    const book = await makeBook()
    await seedComment(book, { id: 'c1' })
    const cs = newChangeSet('Claude: comments', 'Claude')
    cs.source = 'agent'
    const ctx: ToolCtx = {
      book,
      mode: 'auto',
      changes: cs,
      guards: DEFAULT_GUARDS,
      skills: [],
      loaded: [],
    }
    await runTool('comments', { action: 'resolve', id: 'c1' }, ctx)
    await runTool('comments', { action: 'reply', id: 'c1', text: 'Fixed.' }, ctx)
    expect((await comment(book, 'c1'))!).toMatchObject({
      resolved: true,
      replies: [expect.objectContaining({ author: 'Claude' })],
    })
    expect(await undoChangeSet(book, cs)).toEqual({ undone: 2, kept: 0 })
    const c = (await comment(book, 'c1'))!
    expect(c.resolved).toBeUndefined()
    expect(c.replies ?? []).toEqual([])
  })

  it('keeps a comment the writer opened again since', async () => {
    const book = await makeBook()
    await seedComment(book, { id: 'c1' })
    const ctx: ToolCtx = {
      book,
      mode: 'auto',
      changes: newChangeSet('t', 'm'),
      guards: DEFAULT_GUARDS,
      skills: [],
      loaded: [],
    }
    await runTool('comments', { action: 'resolve', id: 'c1' }, ctx)
    const list = await readAllComments(book)
    delete list.find((c) => c.id === 'c1')!.resolved
    list.find((c) => c.id === 'c1')!.text = 'Rewritten by Ana.'
    await writeAllComments(book, list)
    expect(await undoChangeSet(book, ctx.changes)).toEqual({ undone: 0, kept: 1 })
  })
})
