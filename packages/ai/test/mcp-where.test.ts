import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { describe, expect, it } from 'vitest'
import { createShiroMcp, type Book, type McpHost, type WriterPlace } from '../src'
import { latelyBlock } from '../src/agent/context'
import { elsewhereLine } from '../src/mcp/where'
import { makeBook } from './helpers'

type Result = {
  content: { type: string; text?: string }[]
  structuredContent?: { status?: string; result?: unknown }
  isError?: boolean
}

async function connect(host: McpHost) {
  const server = createShiroMcp(host)
  const [a, b] = InMemoryTransport.createLinkedPair()
  await server.connect(a)
  const client = new Client({ name: 'test', version: '1' })
  await client.connect(b)
  return client
}
const call = async (c: Client, name: string, args: Record<string, unknown>) =>
  (await c.callTool({ name, arguments: args })) as unknown as Result
const textOf = (r: Result) => r.content.map((x) => x.text ?? '').join('\n')

/**
 * A cloud agent's host: it works on one book (`lp`, The Last Proof) while the writer's app may have
 * another open, as Shiro Cloud sees it from the place their apps share.
 */
function cloudHost(book: Book, place: () => WriterPlace | null, extra: Partial<McpHost> = {}) {
  return {
    client: 'Claude',
    clientId: 'c1',
    surface: 'cloud',
    book: async () => book,
    projects: async () => [
      { id: 'lp', title: 'Salt and Silence', type: 'novel' },
      { id: 'hp', title: 'The Light at Heron Point', type: 'novel' },
    ],
    lifecycle: { current: async () => 'lp' },
    whereWriter: async () => place(),
    ...extra,
  } as McpHost
}

describe('where the writer is, for an outside agent', () => {
  it('names the book, lens and scene the writer has open, as a result and never an error', async () => {
    const book = await makeBook()
    const harbour = book.vault.scenes().find((s) => s.title === 'The Harbour')!
    const c = await connect(
      cloudHost(book, () => ({
        project: { id: 'lp', title: 'Salt and Silence' },
        lens: 'write',
        scene: harbour.id,
      })),
    )
    const r = await call(c, 'project_read', { action: 'focus' })
    expect(r.isError).toBeFalsy()
    expect(r.structuredContent?.result).toMatchObject({
      project: { id: 'lp', title: 'Salt and Silence' },
      view: 'write',
      lens: 'write',
      scene: { id: harbour.id, title: 'The Harbour' },
    })
    expect(textOf(r)).toContain('open in Shiro, in Write, on “The Harbour”')
  })

  it('says the writer has another book open, so "read the whole book" reads theirs', async () => {
    const book = await makeBook()
    const c = await connect(
      cloudHost(book, () => ({
        project: { id: 'hp', title: 'The Light at Heron Point' },
        lens: 'write',
        scene: 's-heron',
      })),
    )
    const focus = await call(c, 'project_read', { action: 'focus' })
    expect(focus.isError).toBeFalsy()
    expect(focus.structuredContent?.result).toMatchObject({
      project: { id: 'hp' },
      scene: { id: 's-heron' },
      working: { id: 'lp', title: 'Salt and Silence' },
    })
    expect(textOf(focus)).toContain('project open id hp')
    // The card says it first, before the book's own lines.
    const card = textOf(await call(c, 'project_read', { action: 'card' }))
    expect(card.split('\n')[0]).toContain('The writer has “The Light at Heron Point” open')
    expect(card).toContain('project open id hp')
  })

  it('adds the host’s notice to other tools’ results, and never to an error of its own', async () => {
    const book = await makeBook()
    let said = 0
    const c = await connect(
      cloudHost(book, () => null, {
        notice: async () => (said++ ? null : 'The writer has “Heron” open in Shiro.'),
      }),
    )
    const first = await call(c, 'read', { what: 'outline' })
    expect(textOf(first)).toContain('The writer has “Heron” open in Shiro.')
    const second = await call(c, 'read', { what: 'outline' })
    expect(textOf(second)).not.toContain('Heron')
  })

  it('answers with no app open, and on a host that cannot see the app', async () => {
    const book = await makeBook()
    const none = await call(await connect(cloudHost(book, () => null)), 'project_read', {
      action: 'focus',
    })
    expect(none.isError).toBeFalsy()
    expect(textOf(none)).toContain('no book open in Shiro')
    // The CLI: no app at all. A result to act on, not a failed call.
    const cli = await call(
      await connect({ client: 'Claude', book: async () => book }),
      'project_read',
      { action: 'focus' },
    )
    expect(cli.isError).toBeFalsy()
    expect(cli.structuredContent?.result).toEqual({ view: 'none' })
  })

  it('writes nothing when the writer is in the agent’s book', () => {
    const p = { project: { id: 'lp', title: 'Salt and Silence' } }
    expect(elsewhereLine(p, { id: 'lp', title: 'Salt and Silence' })).toBeNull()
    expect(elsewhereLine(null, { id: 'lp', title: 'Salt and Silence' })).toBeNull()
    expect(
      elsewhereLine(
        { ...p, project: { id: 'hp', title: 'Heron' }, lens: 'board' },
        { id: 'lp', title: 'Salt and Silence' },
      ),
    ).toBe(
      'The writer has “Heron” open in Shiro (Board), not “Salt and Silence”, the book you work on. Unless they named “Salt and Silence”, they mean the book they have open: open it with project open id hp first.',
    )
  })
})

describe('the card’s Lately', () => {
  it('names the last changes, who made them, where the writer last wrote and what waits', async () => {
    const book = await makeBook()
    book.vault.history.enabled = true
    const harbour = book.vault.scenes().find((s) => s.title === 'The Harbour')!
    // The writer types, then an agent writes in another scene.
    await book.vault.history.batch({ source: 'writer' }, () =>
      book.vault.saveScene(harbour.id, 'Mara reached the harbour late.'),
    )
    const c = await connect(cloudHost(book, () => null))
    const edit = await call(c, 'edit', {
      action: 'insert',
      scene: 'The Wheelhouse',
      anchor: 'Rousse kept his eyes on the channel markers.',
      position: 'after',
      text: 'The radio hissed once and went quiet.',
    })
    expect(edit.isError).toBeFalsy()
    const card = textOf(await call(c, 'project_read', { action: 'card' }))
    expect(card).toContain('Lately in this book')
    expect(card).toMatch(/· Claude: “The Wheelhouse”/)
    expect(card).toMatch(/· the writer: “The Harbour”/)
    expect(card).toContain('The writer last wrote in “The Harbour”')
    // A suggestion of this agent's waits for the writer.
    const s = await call(c, 'suggest', {
      scene: 'The Harbour',
      action: 'replace',
      old: 'late',
      new: 'at last',
    })
    expect(s.isError).toBeFalsy()
    expect(textOf(await call(c, 'project_read', { action: 'card' }))).toContain(
      '1 suggestion of yours waits for the writer',
    )
  })

  it('is left out for a book with no history', async () => {
    const book = await makeBook()
    expect(await latelyBlock(book)).toBeNull()
  })
})
