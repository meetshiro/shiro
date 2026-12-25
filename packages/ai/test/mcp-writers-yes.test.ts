import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { describe, expect, it } from 'vitest'
import {
  applyProposal,
  createShiroMcp,
  listProposals,
  runShiroTool,
  writersQuestion,
  type Book,
  type McpHost,
  type Members,
  type PenNames,
  type Readers,
} from '../src'
import { makeBook, sceneId } from './helpers'

type Result = {
  content: { type: string; text?: string }[]
  structuredContent?: { status?: string; proposal?: string; question?: string; declined?: boolean }
  isError?: boolean
}

type Answer = 'accept' | 'decline' | 'cancel' | null

/**
 * An outside agent's connection. `answer`: the client asks the writer (it declared elicitation)
 * and the writer gives this answer; null for a client that cannot ask.
 */
async function connect(host: McpHost, answer: Answer) {
  const server = createShiroMcp(host)
  const [a, b] = InMemoryTransport.createLinkedPair()
  await server.connect(a)
  const asked: string[] = []
  const client = new Client(
    { name: 'test', version: '1' },
    answer ? { capabilities: { elicitation: { form: {} } } } : {},
  )
  if (answer)
    client.setRequestHandler('elicitation/create', async (r) => {
      asked.push((r.params as { message: string }).message)
      return { action: answer, ...(answer === 'accept' ? { content: {} } : {}) }
    })
  await client.connect(b)
  const call = async (name: string, args: Record<string, unknown>) =>
    (await client.callTool({ name, arguments: args })) as unknown as Result
  return { call, asked }
}

const textOf = (r: Result) => r.content.map((x) => x.text ?? '').join('\n')

function hostFor(book: Book, extra: Partial<McpHost> = {}): McpHost {
  return { client: 'Claude', clientId: 'c1', book: async () => book, ...extra }
}

async function withTrash() {
  const book = await makeBook()
  await book.vault.trash(sceneId(book, 'Empty'))
  return book
}

/** Whether the scene "Empty" is still in the trash, as the trash lists it. */
const inTrash = async (book: Book) => {
  const { call } = await connect(hostFor(book), null)
  return textOf(await call('trash_read', { action: 'list' })).includes('Empty')
}

describe('the writer’s own yes over MCP', () => {
  it('names the calls that need it, and no others', () => {
    expect(writersQuestion('trash', { action: 'empty' })).toMatch(/cannot be undone/)
    expect(writersQuestion('trash', { action: 'delete', item: 'x' })).toMatch(/for good/)
    expect(writersQuestion('trash', { action: 'restore', item: 'x' })).toBeNull()
    expect(writersQuestion('stash', { action: 'remove', id: 's1' })).toMatch(/for good/)
    expect(writersQuestion('stash', { action: 'add', text: 'x' })).toBeNull()
    expect(writersQuestion('snapshots', { action: 'delete', scene: 's', snapshot: 'a' })).toMatch(
      /for good/,
    )
    expect(writersQuestion('snapshots', { action: 'restore', snapshot: 'a' })).toBeNull()
    expect(writersQuestion('skill', { action: 'delete', name: 'x' })).toMatch(/Delete the skill/)
    expect(writersQuestion('suggestions', { action: 'accept', all: true })).toMatch(/every/)
    expect(writersQuestion('suggestions', { action: 'accept', id: 's1' })).toBeNull()
    expect(
      writersQuestion('members', { action: 'invite', email: 'a@b.c', role: 'editor' }),
    ).toMatch(/History cannot take that back/)
    expect(writersQuestion('members', { action: 'role', id: 'm1', role: 'coauthor' })).toBeTruthy()
    expect(writersQuestion('members', { action: 'remove', id: 'm1' })).toMatch(/Remove m1/)
    expect(writersQuestion('members', { action: 'revoke', id: 'i1' })).toMatch(
      /Revoke the invite i1/,
    )
    expect(writersQuestion('readers', { action: 'remove', id: 'r1' })).toMatch(/no more emails/)
    expect(writersQuestion('readers', { action: 'answer', id: 'q1', text: 'x' })).toBeNull()
    expect(writersQuestion('readers', { action: 'remove' })).toBeNull()
    expect(writersQuestion('pen_names', { action: 'publish_page', id: 'p1', page: {} })).toMatch(
      /Anyone/,
    )
    expect(writersQuestion('pen_names', { action: 'take_down', id: 'p1' })).toBeTruthy()
    expect(writersQuestion('pen_names', { action: 'update', id: 'p1' })).toBeNull()
    expect(writersQuestion('stash', { action: 'remove' })).toBeNull()
    expect(writersQuestion('members', { action: 'invite', role: 'editor' })).toBeNull()
  })

  it('asks in a client that can ask, and acts on yes', async () => {
    const book = await withTrash()
    const { call, asked } = await connect(hostFor(book), 'accept')
    const r = await call('trash', { action: 'empty' })
    expect(asked).toEqual([
      'Empty the trash? Everything in it is deleted for good, and this cannot be undone.',
    ])
    expect(r.structuredContent?.status).toBe('done')
    expect(textOf(r)).toContain('gone for good')
    expect(await inTrash(book)).toBe(false)
    expect(await listProposals(book)).toHaveLength(0)
  })

  it('changes nothing when the writer says no', async () => {
    for (const answer of ['decline', 'cancel'] as const) {
      const book = await withTrash()
      const { call, asked } = await connect(hostFor(book), answer)
      const r = await call('trash', { action: 'delete', item: 'Empty' })
      expect(asked).toHaveLength(1)
      expect(r.isError).toBeFalsy()
      expect(r.structuredContent?.declined).toBe(true)
      expect(textOf(r)).toContain('Nothing was changed')
      expect(await inTrash(book)).toBe(true)
      expect(await listProposals(book)).toHaveLength(0)
    }
  })

  it('in a client that cannot ask, waits in Shiro until the writer applies it', async () => {
    const book = await withTrash()
    const host = hostFor(book)
    const { call } = await connect(host, null)
    const r = await call('trash', { action: 'empty' })
    expect(r.structuredContent?.status).toBe('proposed')
    expect(textOf(r)).toContain('needs the writer')
    expect(await inTrash(book)).toBe(true)
    const [p] = await listProposals(book)
    expect(p!.change.ops).toMatchObject([{ kind: 'action', tool: 'trash' }])
    await applyProposal(book, r.structuredContent!.proposal!, undefined, {
      run: (t, i) => runShiroTool(host, t, i),
    })
    expect(await inTrash(book)).toBe(false)
  })

  it('never asks the writer’s own app or script: its calls are theirs', async () => {
    const book = await withTrash()
    const { call } = await connect(hostFor(book, { writersOwn: true }), null)
    const r = await call('trash', { action: 'empty' })
    expect(r.structuredContent?.status).toBe('done')
    expect(await inTrash(book)).toBe(false)
  })

  it('never asks about a call that names nothing; the tool refuses it', async () => {
    const book = await withTrash()
    const { call, asked } = await connect(hostFor(book), 'accept')
    const r = await call('stash', { action: 'remove' })
    expect(asked).toHaveLength(0)
    expect(r.isError).toBe(true)
  })

  it('shares the book and publishes an author page only on the writer’s yes', async () => {
    const book = await makeBook()
    const invited: string[] = []
    const published: string[] = []
    const members: Members = {
      list: async () => ({ members: [] }),
      invite: async (o) => (invited.push(o.email), { invited: o.email }),
      role: async () => ({}),
      revoke: async () => {},
      remove: async () => {},
    }
    const penNames: PenNames = {
      list: async () => [],
      create: async () => ({}),
      update: async () => ({}),
      remove: async () => {},
      page: async () => null,
      publishPage: async (id) => (published.push(id), { id }),
      takeDown: async () => {},
    }
    const host = hostFor(book, { members, penNames })
    const quiet = await connect(host, null)
    const r = await quiet.call('members', {
      action: 'invite',
      email: 'ana@example.com',
      role: 'editor',
    })
    expect(r.structuredContent?.status).toBe('proposed')
    expect(invited).toEqual([])
    const page = await quiet.call('pen_names', { action: 'publish_page', id: 'p1', page: {} })
    expect(page.structuredContent?.status).toBe('proposed')
    expect(published).toEqual([])

    const no = await connect(host, 'decline')
    await no.call('members', { action: 'invite', email: 'ana@example.com', role: 'editor' })
    expect(invited).toEqual([])

    const yes = await connect(host, 'accept')
    await yes.call('members', { action: 'invite', email: 'ana@example.com', role: 'editor' })
    await yes.call('pen_names', { action: 'publish_page', id: 'p1', page: {} })
    expect(invited).toEqual(['ana@example.com'])
    expect(published).toEqual(['p1'])
    // Reading needs no yes.
    expect((await quiet.call('members_read', { action: 'list' })).structuredContent?.status).toBe(
      'done',
    )
  })

  it('waits for the writer on every action that destroys for good or reaches other people', async () => {
    const book = await withTrash()
    const ran: string[] = []
    const members: Members = {
      list: async () => ({ members: [] }),
      invite: async () => (ran.push('members invite'), {}),
      role: async () => (ran.push('members role'), {}),
      revoke: async () => void ran.push('members revoke'),
      remove: async () => void ran.push('members remove'),
    }
    const readers: Readers = {
      list: async () => [],
      questions: async () => [],
      answer: async () => ({}),
      remove: async () => void ran.push('readers remove'),
    }
    const penNames: PenNames = {
      list: async () => [],
      create: async () => ({}),
      update: async () => ({}),
      remove: async () => void ran.push('pen_names delete'),
      page: async () => null,
      publishPage: async () => (ran.push('pen_names publish_page'), {}),
      takeDown: async () => void ran.push('pen_names take_down'),
    }
    const { call } = await connect(hostFor(book, { members, penNames, readers }), null)
    const calls: [string, Record<string, unknown>][] = [
      ['trash', { action: 'delete', item: 'Empty' }],
      ['trash', { action: 'empty' }],
      ['stash', { action: 'remove', id: 's1' }],
      ['snapshots', { action: 'delete', scene: 'Empty', snapshot: 'a1' }],
      ['members', { action: 'invite', email: 'ana@example.com', role: 'editor' }],
      ['members', { action: 'role', id: 'm1', role: 'coauthor' }],
      ['members', { action: 'revoke', id: 'i1' }],
      ['members', { action: 'remove', id: 'm1' }],
      ['readers', { action: 'remove', id: 'r1' }],
      ['pen_names', { action: 'publish_page', id: 'p1', page: {} }],
      ['pen_names', { action: 'take_down', id: 'p1' }],
      ['pen_names', { action: 'delete', id: 'p1' }],
    ]
    for (const [tool, input] of calls)
      expect(
        (await call(tool, input)).structuredContent?.status,
        `${tool} ${String(input.action)}`,
      ).toBe('proposed')
    expect(ran).toEqual([])
    expect(await inTrash(book)).toBe(true)
    expect(await listProposals(book)).toHaveLength(calls.length)
  })

  it('says so in the words of each tool that needs it', async () => {
    const book = await makeBook()
    const server = createShiroMcp(hostFor(book))
    const [a, b] = InMemoryTransport.createLinkedPair()
    await server.connect(a)
    const client = new Client({ name: 'test', version: '1' })
    await client.connect(b)
    const tools = (await client.listTools()).tools
    for (const name of ['trash', 'stash', 'snapshots', 'skill', 'suggestions'])
      expect(tools.find((t) => t.name === name)?.description, name).toMatch(/the writer confirms/)
  })
})
