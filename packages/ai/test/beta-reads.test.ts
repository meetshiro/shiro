import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { describe, expect, it } from 'vitest'
import type {
  ReviewComment,
  ReviewLink,
  ReviewLinkNew,
  ReviewReader,
  ReviewReaderNew,
} from '@shiro/core'
import { createShiroMcp, readAllComments, type BetaReads, type Book, type McpHost } from '../src'
import { makeBook, sceneId } from './helpers'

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

/** Shiro Cloud's beta reads for one book, in memory. */
function fakeCloud(book: Book) {
  const harbour = sceneId(book, 'The Harbour')
  const ch = book.vault.manuscript.children[0]!.id
  const link: ReviewLink = {
    id: 'L1',
    project: 'p',
    title: 'Salt and Silence',
    access: 'comment',
    url: 'https://cloud/r/L1',
    chapters: [{ id: ch, title: 'Chapter 1', scenes: [harbour] }],
    protected: false,
    expiresAt: null,
    createdAt: '2026-11-01T00:00:00Z',
    revokedAt: null,
    comments: 2,
    penName: null,
    kind: 'beta',
    gets: 'whole',
    released: 1,
    schedule: [],
    questions: [],
    open: true,
    updatedAt: null,
    readers: 2,
    files: {},
    note: '',
    cover: null,
    downloads: 0,
    maxDownloads: null,
    perReader: 3,
    signups: false,
    agreement: null,
  }
  const reader = (id: string, name: string): ReviewReader => ({
    id,
    name,
    url: `https://cloud/r/L1/${id}`,
    via: 'invite',
    invitedAt: null,
    openedAt: '2026-11-02T00:00:00Z',
    seenAt: '2026-11-02T00:00:00Z',
    furthest: 0,
    comments: 1,
    downloads: 0,
    agreed: null,
    revokedAt: null,
  })
  const readers = [reader('r1', 'Ann'), reader('r2', 'Ben')]
  const comments: ReviewComment[] = [
    {
      id: 'c1',
      link: 'L1',
      scene: harbour,
      paragraph: 1,
      quote: 'the water was grey and empty',
      text: 'Where is the ferry?',
      reaction: 'confusing',
      name: 'Ann',
      reader: 'r1',
      at: '2026-11-02T00:00:00Z',
    },
    {
      id: 'c2',
      link: 'L1',
      scene: harbour,
      paragraph: 1,
      quote: 'the water was grey and empty',
      text: '',
      topic: 'unclear',
      name: 'Ben',
      reader: 'r2',
      at: '2026-11-02T00:00:00Z',
    },
  ]
  const made: Omit<ReviewLinkNew, 'project'>[] = []
  const invited: ReviewReaderNew[][] = []
  const api: BetaReads = {
    links: async () => [link],
    create: async (l) => {
      made.push(l)
      return { ...link, id: 'L2', agreement: l.agreement ?? null }
    },
    putImage: async () => undefined,
    readers: async () => readers,
    comments: async () => comments,
    invite: async (_, list) => {
      invited.push(list)
      return list.map((r, i) => reader(`n${i}`, r.name))
    },
    revokeReader: async () => undefined,
    release: async () => link,
    update: async (_, patch) => Object.assign(link, patch),
  }
  return { api, link, made, invited, harbour }
}

describe('beta reads for agents', () => {
  it('is offered only where the writer is signed in to Shiro Cloud', async () => {
    const book = await makeBook()
    const off = await connect(book, 'edit')
    expect((await off.listTools()).tools.map((t) => t.name)).not.toContain('beta_reads')
    const { api } = fakeCloud(book)
    const on = await connect(book, 'edit', { betaReads: async () => api })
    expect((await on.listTools()).tools.map((t) => t.name)).toContain('beta_reads')
  })

  it('reads the round across readers and makes its spots tasks, once', async () => {
    const book = await makeBook()
    const { api, harbour } = fakeCloud(book)
    const c = await connect(book, 'edit', { betaReads: async () => api })
    const sum = textOf(
      await c.callTool({ name: 'beta_reads_read', arguments: { action: 'summary' } }),
    )
    expect(sum).toContain(`[confusing:${harbour}:1] confusing · The Harbour ¶2 · 2 (Ann, Ben)`)
    expect(sum).toContain('Ann: “Where is the ferry?”')
    const readers = textOf(
      await c.callTool({ name: 'beta_reads_read', arguments: { action: 'readers' } }),
    )
    expect(readers).toContain('[r1] Ann: finished, up to Chapter 1')

    const r = await c.callTool({ name: 'beta_reads', arguments: { action: 'tasks' } })
    expect(textOf(r)).toBe('Made 1 task.')
    const tasks = (await readAllComments(book)).filter((x) => x.task)
    expect(tasks).toHaveLength(1)
    expect(tasks[0]).toMatchObject({
      doc: harbour,
      quote: 'the water was grey and empty',
      task: { from: 'readers', spot: `confusing:${harbour}:1` },
    })
    expect(tasks[0]!.text).toContain('2 readers found this unclear (Ann, Ben).')
    const again = await c.callTool({ name: 'beta_reads', arguments: { action: 'tasks' } })
    expect(textOf(again)).toContain('Made 0 tasks; 1 of the spots were already tasks')
  })

  it('shares chapters and invites readers without asking', async () => {
    const book = await makeBook()
    const { api, made, invited } = fakeCloud(book)
    const c = await connect(book, 'edit', { betaReads: async () => api })
    const share = { action: 'share', kind: 'beta', agreement: 'template' }
    await c.callTool({ name: 'beta_reads', arguments: share })
    expect(made).toHaveLength(1)
    expect(made[0]!.chapters[0]!.scenes.map((s) => s.title)).toEqual([
      'The Harbour',
      'The Wheelhouse',
      'Empty',
    ])
    expect(made[0]!.agreement).toContain('Before you read Salt and Silence')

    const invite = { action: 'invite', readers: [{ name: 'Cleo', email: 'cleo@example.com' }] }
    await c.callTool({ name: 'beta_reads', arguments: invite })
    expect(invited).toEqual([[{ name: 'Cleo', email: 'cleo@example.com' }]])
  })

  it('sets and takes off the terms readers accept first', async () => {
    const book = await makeBook()
    const { api, link } = fakeCloud(book)
    const c = await connect(book, 'edit', { betaReads: async () => api })
    const r = await c.callTool({
      name: 'beta_reads',
      arguments: { action: 'update', agreement: 'Keep it to yourself.' },
    })
    expect(textOf(r)).toContain('terms to accept')
    expect(link.agreement).toBe('Keep it to yourself.')
    await c.callTool({ name: 'beta_reads', arguments: { action: 'update', agreement: null } })
    expect(link.agreement).toBeNull()
  })
})
