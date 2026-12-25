import { execFileSync } from 'node:child_process'
import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { describe, expect, it } from 'vitest'
import {
  applyProposal,
  createShiroMcp,
  listProposals,
  rejectProposal,
  runShiroTool,
  TICKET_KEY,
  VIEW_URI,
  type Book,
  type McpHost,
} from '../src'
import { makeBook } from './helpers'

// The views' data is read loosely here, as the view reads it.
/* eslint-disable @typescript-eslint/no-explicit-any */
type Result = {
  content: { type: string; text?: string }[]
  structuredContent?: Record<string, any>
  isError?: boolean
  _meta?: Record<string, any>
}

function hostFor(book: Book, extra: Partial<McpHost> = {}): McpHost {
  return { client: 'Claude', clientId: 'c1', suggests: true, book: async () => book, ...extra }
}

/** A host whose writer applies and rejects from Shiro's view, as on Shiro Cloud for Claude. */
function reviewing(book: Book): McpHost {
  const host = hostFor(book)
  host.review = {
    apply: async (id, op) =>
      (await applyProposal(book, id, op, {
        run: (tool, input) => runShiroTool(host, tool, input),
      }))!,
    reject: (id, op) => rejectProposal(book, id, op),
  }
  return host
}

async function connect(host: McpHost) {
  const server = createShiroMcp(host)
  const [a, b] = InMemoryTransport.createLinkedPair()
  await server.connect(a)
  const client = new Client({ name: 'test', version: '1' })
  await client.connect(b)
  return client
}
const call = async (c: Client, name: string, args: Record<string, unknown> = {}) =>
  (await c.callTool({ name, arguments: args })) as unknown as Result

async function proposeEdit(c: Client, book: Book) {
  const s = book.vault.scenes().find((x) => x.title === 'The Harbour')!
  await call(c, 'suggest', {
    action: 'replace',
    scene: s.id,
    old: 'as the storm broke',
    new: 'as the first squall broke',
    note: 'A squall is sudden.',
  })
  return s
}

describe('Shiro’s views in Claude (MCP Apps)', () => {
  it('lists the two tools the view draws, and its page, as an MCP App', async () => {
    const c = await connect(hostFor(await makeBook()))
    const tools = (await c.listTools()).tools
    for (const name of ['overview', 'review']) {
      const t = tools.find((x) => x.name === name)!
      expect(t._meta).toMatchObject({ ui: { resourceUri: VIEW_URI }, 'ui/resourceUri': VIEW_URI })
      expect(t.annotations?.readOnlyHint).toBe(true)
    }
    // Without a host that applies for the writer, the view has no buttons to call.
    expect(tools.map((t) => t.name)).not.toContain('review_apply')
    const page = (await c.readResource({ uri: VIEW_URI })).contents[0] as unknown as {
      mimeType: string
      text: string
      _meta: { ui: Record<string, unknown> }
    }
    expect(page.mimeType).toBe('text/html;profile=mcp-app')
    expect(page._meta.ui).toMatchObject({ prefersBorder: true })
    expect(page.text.startsWith('<!doctype html>')).toBe(true)
    // Everything inline, and nothing inside a script that would end it early.
    expect(page.text.match(/<\/script>/g)).toHaveLength(2)
    expect(page.text).toContain('<script type="module">')
    expect(page.text).toContain('name="color-scheme" content="light dark"')
  })

  it('keeps applying and rejecting to the view, out of the model’s reach', async () => {
    const c = await connect(reviewing(await makeBook()))
    const tools = (await c.listTools()).tools
    for (const name of ['review_apply', 'review_reject']) {
      const t = tools.find((x) => x.name === name)!
      expect(t._meta).toMatchObject({ ui: { resourceUri: VIEW_URI, visibility: ['app'] } })
      // Applying replaces the book's text and rejecting throws a proposal away, as proposals does.
      expect(t.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: true })
    }
    const hint = (name: string) => tools.find((x) => x.name === name)!.annotations?.idempotentHint
    // A second click on either changes nothing: a change that no longer waits is skipped.
    expect(hint('review_reject')).toBe(true)
    expect(hint('review_apply')).toBe(true)
    const ro = await connect({ ...reviewing(await makeBook()), readOnly: true })
    const names = (await ro.listTools()).tools.map((t) => t.name)
    expect(names).toEqual(expect.arrayContaining(['overview', 'review']))
    expect(names).not.toContain('review_apply')
  })

  it('gives the book at a glance, as data for the view and as text', async () => {
    const book = await makeBook()
    await book.vault.saveProject({ goals: { target: 80000, daily: 500 } })
    const c = await connect(hostFor(book))
    await proposeEdit(c, book)
    const r = await call(c, 'overview')
    const o = r.structuredContent!
    expect(o).toMatchObject({ view: 'overview', title: 'Salt and Silence', scenes: 3, waiting: 1 })
    expect(o.chapters).toHaveLength(1)
    expect(o.chapters[0].scenes.map((s: { title: string }) => s.title)).toEqual([
      'The Harbour',
      'The Wheelhouse',
      'Empty',
    ])
    expect(o.goals).toMatchObject({ target: 80000, daily: 500 })
    expect(o.statuses[0]).toMatchObject({ scenes: 2 })
    const text = r.content[0]!.text!
    expect(text).toContain('Salt and Silence')
    expect(text).toContain('The Wheelhouse')
    expect(text).toContain('1 proposals wait')
  })

  it('shows what waits as a diff, and the writer applies it from the view', async () => {
    const book = await makeBook()
    const c = await connect(reviewing(book))
    const s = await proposeEdit(c, book)
    const r = await call(c, 'review')
    const [p] = r.structuredContent!.proposals
    expect(r.structuredContent).toMatchObject({ view: 'review', canApply: true })
    expect(p.title).toBe('The Harbour')
    expect(p.changes[0]).toMatchObject({ what: 'edit', target: 'The Harbour', state: 'waiting' })
    const diff = p.changes[0].diff as { t: string; s: string }[]
    expect(diff.find((x) => x.t === 'del')?.s).toContain('storm')
    expect(diff.find((x) => x.t === 'add')?.s).toContain('first squall')
    expect(r.content[0]!.text).toContain('{+')
    // Why the agent suggests it, beside the change.
    expect(p.changes[0].why).toBe('A squall is sudden.')
    expect(r.content[0]!.text).toContain('Why: A squall is sudden.')
    // Nothing landed yet: the agent only suggests.
    expect(book.vault.bodyOf(s.id)).toContain('as the storm broke')

    // The ticket reaches the view in the result's _meta, never the model's text or data.
    const ticket = r._meta?.[TICKET_KEY] as string
    expect(ticket).toMatch(/^[0-9a-f]{48}$/)
    expect(JSON.stringify([r.content, r.structuredContent])).not.toContain(ticket)
    // The model, without the view's ticket, cannot apply what it suggested.
    for (const args of [{ id: p.id }, { id: p.id, ticket: 'guess' }]) {
      const refused = await call(c, 'review_apply', args)
      expect(refused.isError).toBe(true)
      expect(refused.content[0]!.text).toContain('Only the writer applies or rejects')
    }
    expect(book.vault.bodyOf(s.id)).toContain('as the storm broke')

    const done = await call(c, 'review_apply', { id: p.id, ticket })
    expect(done.isError).toBeFalsy()
    expect(done.structuredContent).toMatchObject({ applied: { id: p.id, applied: 1 } })
    expect(done.structuredContent!.proposals).toHaveLength(0)
    expect(book.vault.bodyOf(s.id)).toContain('as the first squall broke')
  })

  it('lands one change once, however often the writer clicks its Apply', async () => {
    const book = await makeBook()
    const c = await connect(reviewing(book))
    const s = book.vault.scenes().find((x) => x.title === 'The Harbour')!
    await call(c, 'suggest', {
      changes: [
        { scene: s.id, anchor: '“You’re late,” Joss said.', text: 'She did not answer.' },
        { scene: s.id, old: 'as the storm broke', new: 'as the first squall broke' },
      ],
    })
    const shown = await call(c, 'review')
    const [p] = shown.structuredContent!.proposals
    const ticket = shown._meta![TICKET_KEY] as string
    const first = await call(c, 'review_apply', { id: p.id, op: 0, ticket })
    expect(first.structuredContent).toMatchObject({ applied: { applied: 1 } })
    const once = book.vault.bodyOf(s.id)
    expect(once.split('She did not answer.')).toHaveLength(2)

    const again = await call(c, 'review_apply', { id: p.id, op: 0, ticket })
    expect(again.isError).toBeFalsy()
    expect(again.structuredContent).toMatchObject({ applied: { applied: 0, stale: 0 } })
    expect(again.content[0]!.text).toMatch(/^Change 0 of this proposal no longer waits/)
    expect(book.vault.bodyOf(s.id)).toBe(once)
    // The other change still waits.
    expect(again.structuredContent!.proposals[0].changes[1]).toMatchObject({ state: 'waiting' })
  })

  it('tells the view and the model what the writer decided in Shiro', async () => {
    const book = await makeBook()
    const c = await connect(reviewing(book))
    const s = book.vault.scenes().find((x) => x.title === 'The Harbour')!
    await call(c, 'suggest', {
      changes: [
        { scene: s.id, old: 'as the storm broke', new: 'as the first squall broke' },
        { scene: s.id, anchor: '“You’re late,” Joss said.', text: 'She did not answer.' },
      ],
    })
    const shown = await call(c, 'review')
    const [p] = shown.structuredContent!.proposals
    // Named for what it changes, not "2 changes".
    expect(p.title).toBe('The Harbour')
    expect(shown.structuredContent!.settled).toEqual([])
    // In Shiro, the writer applies one change and rejects the other: the proposal leaves the
    // list, and the view, reading again, finds what became of each.
    await applyProposal(book, p.id, 0)
    await rejectProposal(book, p.id, 1)
    const again = await call(c, 'review')
    expect(again.structuredContent!.proposals).toHaveLength(0)
    expect(again.structuredContent!.settled[0]).toMatchObject({
      id: p.id,
      state: 'applied',
      ops: ['applied', 'rejected'],
      from: 'Claude',
    })
    expect(again.content[0]!.text).toContain('Settled in the last hour')
    expect(again.content[0]!.text).toContain(`Proposal ${p.id}`)
    expect(again.content[0]!.text).toContain('0. applied, 1. rejected')
  })

  it('keeps a change to a locked entry waiting until the writer unlocks it', async () => {
    const book = await makeBook()
    const c = await connect(reviewing(book))
    const mara = book.world!.find('Mara Vey')!
    await book.world!.update(mara.id, { locked: true })
    const s = await call(c, 'suggest', {
      tool: 'entries',
      input: { action: 'update', name: 'Mara Vey', fields: { role: 'Harbour keeper' } },
    })
    expect(s.isError).toBeFalsy()
    expect(s.content[0]!.text).toContain('Mara Vey is locked: the writer unlocks it to apply.')
    expect(s.content[0]!.text).toContain('Call review now')
    const shown = await call(c, 'review')
    const [p] = shown.structuredContent!.proposals
    const ticket = shown._meta![TICKET_KEY] as string
    const held = await call(c, 'review_apply', { id: p.id, ticket })
    expect(held.structuredContent).toMatchObject({ applied: { applied: 0, locked: ['Mara Vey'] } })
    expect(held.content[0]!.text).toContain('Mara Vey is locked')
    expect(held.structuredContent!.proposals[0].changes[0].state).toBe('waiting')
    expect(book.world!.find('Mara Vey')!.data.role).toBe('Keeper')
    // Unlocked, it applies.
    await book.world!.update(mara.id, { locked: false })
    const done = await call(c, 'review_apply', { id: p.id, op: 0, ticket })
    expect(done.structuredContent).toMatchObject({ applied: { applied: 1 } })
    expect(book.world!.find('Mara Vey')!.data.role).toBe('Harbour keeper')
  })

  it('rejects from the view, and says where to decide when the host cannot', async () => {
    const book = await makeBook()
    const c = await connect(reviewing(book))
    await proposeEdit(c, book)
    const shown = await call(c, 'review')
    const [p] = shown.structuredContent!.proposals
    expect((await call(c, 'review_reject', { id: p.id })).isError).toBe(true)
    expect(await listProposals(book)).toHaveLength(1)
    await call(c, 'review_reject', { id: p.id, ticket: shown._meta![TICKET_KEY] })
    expect(await listProposals(book)).toHaveLength(0)

    const plain = await connect(hostFor(book))
    await proposeEdit(plain, book)
    const r = await call(plain, 'review')
    expect(r.structuredContent).toMatchObject({ canApply: false })
    expect(r.content[0]!.text).toContain('in Shiro')
  })

  it('opens a chapter in the reader, by name or from a scene, without the writer’s notes', async () => {
    const book = await makeBook()
    const v = book.vault
    const ch2 = await v.createFolder(v.manuscript.id, 'Chapter 2')
    const s = await v.createScene(ch2.id, 'The Letter')
    await v.saveScene(s.id, 'The handwriting was *hers*.%%check the date%%\n\nShe kept it.', {})
    const c = await connect(hostFor(book))
    const tools = (await c.listTools()).tools
    expect(tools.find((t) => t.name === 'reading')?._meta).toMatchObject({
      ui: { resourceUri: VIEW_URI },
    })

    const first = await call(c, 'reading', { chapter: 'Chapter 1' })
    const r = first.structuredContent!
    expect(r).toMatchObject({ view: 'reading', chapter: { title: 'Chapter 1', scenes: 3 } })
    expect(r.scenes[0].paragraphs).toHaveLength(3)
    expect(r.prev).toBeNull()
    expect(r.next).toMatchObject({ id: ch2.id, title: 'Chapter 2' })
    // The model is told what the writer sees, not given the chapter twice.
    expect(first.content[0]!.text).not.toContain('Mara reached the harbour')

    const second = (await call(c, 'reading', { scene: s.id })).structuredContent!
    expect(second).toMatchObject({ focus: s.id, chapter: { id: ch2.id } })
    expect(second.scenes[0].paragraphs).toEqual(['The handwriting was *hers*.', 'She kept it.'])
    expect((await call(c, 'reading', { chapter: 'Chapter 9' })).isError).toBe(true)
  })

  it('keeps a scene hidden from Shiro out of the reader', async () => {
    const book = await makeBook()
    const s = book.vault.scenes()[0]!
    await book.vault.saveScene(s.id, book.vault.bodyOf(s.id), {
      ...book.vault.node(s.id)!.meta,
      ai: 'never',
    })
    const c = await connect(hostFor(book))
    const r = (await call(c, 'reading', {})).structuredContent!
    expect(r.scenes[0]).toMatchObject({ hidden: true, paragraphs: [] })
    expect(JSON.stringify(r)).not.toContain('harbour as the storm')
  })

  it('is built from views/: the generated page is up to date', () => {
    expect(() =>
      execFileSync('node', ['scripts/views.mjs', '--check'], {
        cwd: new URL('..', import.meta.url),
      }),
    ).not.toThrow()
  })
})
