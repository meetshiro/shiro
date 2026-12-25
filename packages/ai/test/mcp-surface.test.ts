import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { describe, expect, it } from 'vitest'
import { MemoryFs, readPublish, Vault, type Goals } from '@shiro/core'
import {
  applyProposal,
  createShiroMcp,
  HALVES,
  INSTRUCTIONS,
  instructionsFor,
  listProposals,
  runShiroTool,
  TOOL_META,
  toolMeta,
  toolNames,
  type Book,
  type McpHost,
} from '../src'
import { READ_ACTIONS } from '../src/mcp/meta'
import { makeBook } from './helpers'

type Result = {
  content: { type: string; text?: string }[]
  structuredContent?: { status?: string; proposal?: string; result?: unknown }
  isError?: boolean
}

/** A host with every member set, so every tool is offered. */
function fullHost(book: Book): McpHost {
  const f = async () => ({}) as never
  const any = new Proxy({}, { get: () => f }) as never
  return {
    client: 'Claude',
    clientId: 'c1',
    book: async () => book,
    feedback: f,
    account: f,
    saveExport: f,
    links: any,
    members: any,
    rhythm: any,
    penNames: any,
    readers: any,
    plugins: any,
    seriesAdmin: any,
    review: any,
    betaReads: f,
    lifecycle: any,
  } as McpHost
}

function hostFor(book: Book, role: 'edit' | 'suggest', extra: Partial<McpHost> = {}): McpHost {
  return {
    client: 'Claude',
    clientId: 'c1',
    ...(role === 'suggest' ? { suggests: true } : {}),
    book: async () => book,
    ...extra,
  }
}

async function connect(host: McpHost) {
  const server = createShiroMcp(host)
  const [a, b] = InMemoryTransport.createLinkedPair()
  await server.connect(a)
  const client = new Client({ name: 'test', version: '1' })
  await client.connect(b)
  return client
}

async function call(c: Client, name: string, args: Record<string, unknown>) {
  return (await c.callTool({ name, arguments: args })) as unknown as Result
}
/** The agent suggests this call instead of making it (the suggest tool). */
const suggest = (c: Client, tool: string, input: Record<string, unknown>) =>
  call(c, 'suggest', { tool, input })
const textOf = (r: Result) => r.content.map((x) => x.text ?? '').join('\n')

describe('Shiro over MCP: the surface', () => {
  it('gives every tool a title and the four hints, and keeps the instructions short', async () => {
    const c = await connect(hostFor(await makeBook(), 'suggest'))
    const tools = (await c.listTools()).tools
    for (const t of tools) {
      const base = t.name.replace(/_read$/, '')
      expect(TOOL_META[base], t.name).toBeDefined()
      expect(t.title).toBe(toolMeta(t.name, { reads: t.name !== base }).title)
      expect(t.annotations).toMatchObject({
        readOnlyHint: expect.any(Boolean),
        destructiveHint: expect.any(Boolean),
        idempotentHint: expect.any(Boolean),
        openWorldHint: expect.any(Boolean),
      })
    }
    expect(INSTRUCTIONS.length).toBeLessThan(2000)
    expect(INSTRUCTIONS).toContain('feedback')
    // Feedback is offered to the writer, never sent on the agent's own.
    expect(INSTRUCTIONS).toContain('send it only when they say yes')
    expect(INSTRUCTIONS).not.toMatch(/call feedback/)
    expect(INSTRUCTIONS).toContain('wait for the writer’s own yes')
    expect(INSTRUCTIONS).toContain('land at once')
    expect(INSTRUCTIONS).toContain('Use suggest for a change they did not ask for')
    // An agent that only suggests is told to suggest every change.
    const suggesting = instructionsFor({ suggests: true })
    expect(suggesting.length).toBeLessThan(2000)
    expect(suggesting).toContain('Make every change with suggest')
    expect(suggesting).not.toContain('land at once')
    expect(`${INSTRUCTIONS}${suggesting}`).not.toMatch(/\b(Manual|Auto)\b/)
  })

  it('gives each half of a split tool its own words and only its own fields', async () => {
    const tools = (await (await connect(fullHost(await makeBook()))).listTools()).tools
    const byName = new Map(tools.map((t) => [t.name, t]))
    const actions = (t: (typeof tools)[number]) =>
      ((t.inputSchema.properties?.action as { enum?: string[] })?.enum ?? []) as string[]
    for (const r of tools.filter((t) => t.name.endsWith('_read'))) {
      const base = r.name.replace(/_read$/, '')
      const w = byName.get(base)
      expect(HALVES[base], `${base} has its own words in halves.ts`).toBeDefined()
      const fields = Object.keys(r.inputSchema.properties ?? {}).filter((k) => k !== 'action')
      expect(fields.sort(), r.name).toEqual([...HALVES[base]!.fields].sort())
      if (!w) continue
      for (const k of HALVES[base]!.fields)
        expect(w.inputSchema.properties, `${base}.${k}`).toHaveProperty(k)
      // The writing half's words name none of the reading actions as its own.
      expect(w.description).toContain(`use ${r.name}`)
      expect(actions(w).some((a) => actions(r).includes(a))).toBe(false)
    }
    // The reviewer's cases: a read-only tool never says it can change the book.
    const words = (n: string) => byName.get(n)!.description ?? ''
    expect(words('comments_read')).not.toMatch(/\badd\b|\breply\b/)
    expect(words('trash_read')).not.toMatch(/\brestore\b|\bdelete\b|\bempty\b/)
    expect(Object.keys(byName.get('members_read')!.inputSchema.properties ?? {})).toEqual([
      'action',
    ])
    expect(words('inbox').split(' To read (')[0]).not.toMatch(/\blist\b|read one/)
    expect(words('inbox')).toMatch(/add:.*file:.*discard:/)
    expect(words('language')).toMatch(/^The World’s invented languages/)
    expect(words('passes').split('(').length).toBe(words('passes').split(')').length)
    for (const t of tools)
      expect(words(t.name).split('(').length, t.name).toBe(words(t.name).split(')').length)
  })

  it('never names a writing action in a reading half, nor a reading action in a writing half', async () => {
    const tools = (await (await connect(fullHost(await makeBook()))).listTools()).tools
    const byName = new Map(tools.map((t) => [t.name, t]))
    const actions = (t: (typeof tools)[number]) =>
      ((t.inputSchema.properties?.action as { enum?: string[] })?.enum ?? []) as string[]
    // An action is named as one where it leads ("add: …", "read, write: …", "a/b: …"), opens a
    // clause ("create one; add a note"), or is in a "for" list ("For read and undo").
    const named = (text: string, of: readonly string[]) =>
      of.filter((a) =>
        new RegExp(
          `(?:^|[.;:(]\\s+|,\\s+(?:or\\s+|and\\s+)?|\\b(?:and|or)\\s+|/|\\b[Ff]or\\s+)${a}(?=[\\s:,/;.)]|$)`,
        ).test(text),
      )
    /** Every description of a JSON schema, at any depth, by its path. */
    const said = (schema: unknown, at: string): [string, string][] => {
      if (!schema || typeof schema !== 'object') return []
      const s = schema as Record<string, unknown>
      const own: [string, string][] = typeof s.description === 'string' ? [[at, s.description]] : []
      return [
        ...own,
        ...Object.entries(s).flatMap(([k, v]) =>
          k === 'description' ? [] : said(v, k === 'properties' ? at : `${at}.${k}`),
        ),
      ]
    }
    const leaks: string[] = []
    let halves = 0
    for (const r of tools.filter((t) => t.name.endsWith('_read'))) {
      const base = r.name.replace(/_read$/, '')
      const reads = actions(r)
      const meant = READ_ACTIONS[base]
      expect(Array.isArray(meant), base).toBe(true)
      // Its action enum holds reading actions only.
      expect(
        reads.filter((a) => !(meant as readonly string[]).includes(a)),
        r.name,
      ).toEqual([])
      const w = byName.get(base)
      const writes = w ? actions(w) : []
      halves++
      const props = (r.inputSchema.properties ?? {}) as Record<string, unknown>
      for (const [path, text] of [
        [r.name, r.description ?? ''] as [string, string],
        ...Object.entries(props)
          .filter(([k]) => k !== 'action')
          .flatMap(([k, v]) => said(v, `${r.name}.${k}`)),
      ]) {
        const wrong = named(text, writes)
        if (wrong.length) leaks.push(`${path} names ${wrong.join(', ')}: ${text}`)
      }
      if (!w) continue
      const own = (w.description ?? '').split(' To read (')[0]!
      const wrong = named(own, reads)
      if (wrong.length) leaks.push(`${base} names ${wrong.join(', ')}: ${own}`)
    }
    expect(halves).toBeGreaterThanOrEqual(35)
    expect(leaks).toEqual([])
    // A field keeps its words for the reading actions, and the whole tool keeps them all.
    const field = (tool: string, k: string) =>
      (byName.get(tool)!.inputSchema.properties?.[k] as { description?: string }).description
    expect(field('comments_read', 'id')).toBe('Comment id, for read.')
    expect(field('history_read', 'id')).toBe('For read: the entry, by the id list gives.')
    expect(field('story_read', 'scene')).toBe(
      'facts and knowledge: as of this scene. findings and marks: in this scene.',
    )
    expect(field('suggestions_read', 'scene')).toBe(
      'A scene (id or title): for list, only its suggestions.',
    )
    expect(field('entries_read', 'kind')).toMatch(/^One of character, place, .*list: only/)
    expect(field('comments', 'id')).toContain('for read, reply, resolve')
  })

  it('offers what waits for the writer to every agent, since every agent can suggest', async () => {
    const book = await makeBook()
    const uris = async (role: 'edit' | 'suggest') =>
      (await (await connect(hostFor(book, role))).listResources()).resources.map((r) => r.uri)
    expect(await uris('suggest')).toContain('shiro://project/proposals')
    expect(await uris('edit')).toContain('shiro://project/proposals')
    for (const role of ['edit', 'suggest'] as const)
      expect(toolNames(hostFor(book, role))).toEqual(
        expect.arrayContaining(['proposals', 'proposals_read', 'suggest', 'review']),
      )
    const edits = await connect(hostFor(book, 'edit'))
    expect(edits.getInstructions()).toBe(INSTRUCTIONS)
    const suggests = await connect(hostFor(book, 'suggest'))
    expect(suggests.getInstructions()).toBe(instructionsFor({ suggests: true }))
  })

  it('offers a host tool only where the host gives it', async () => {
    const book = await makeBook()
    const plain = toolNames(hostFor(book, 'edit'))
    for (const name of [
      'feedback',
      'account',
      'files',
      'members',
      'pen_names',
      'readers',
      'plugins',
      'series',
      'compile',
    ])
      expect(plain).not.toContain(name)
    const full = toolNames(
      hostFor(book, 'edit', {
        feedback: async () => 'f1',
        account: async () => ({}),
        saveExport: async () => '/tmp/x',
      }),
    )
    expect(full).toEqual(expect.arrayContaining(['feedback', 'account', 'compile', 'proposals']))
  })

  it('describes proposal reads and withdrawal after splitting and marks immediate removal', async () => {
    const c = await connect(hostFor(await makeBook(), 'suggest'))
    const tools = (await c.listTools()).tools
    const read = tools.find((t) => t.name === 'proposals_read')!
    const write = tools.find((t) => t.name === 'proposals')!
    expect(read.description).toContain('list: return its waiting proposals')
    expect(read.description).toContain('read: return one proposal by id')
    expect(read.description).not.toContain('withdraw:')
    expect(read.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false })
    expect(write.description).toContain('withdraw: immediately remove its waiting proposal')
    expect(write.description).toContain('without applying them to the manuscript')
    expect(write.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: true })
  })

  it('marks removals and replacements as destructive while keeping their reads non-destructive', async () => {
    const c = await connect(hostFor(await makeBook(), 'edit'))
    const tools = (await c.listTools()).tools
    for (const name of ['style_sheet', 'language', 'adapt']) {
      expect(tools.find((t) => t.name === name)?.annotations).toMatchObject({
        readOnlyHint: false,
        destructiveHint: true,
      })
      expect(tools.find((t) => t.name === `${name}_read`)?.annotations).toMatchObject({
        readOnlyHint: true,
        destructiveHint: false,
      })
    }
  })

  it('reads adaptation guidance and progress without saving preferences or changing the script', async () => {
    const book = await makeBook()
    const script = await Vault.create(new MemoryFs(), {
      title: 'Script',
      type: 'novel',
      language: 'en',
    })
    await book.vault.saveProject({
      adaptation: {
        project: script.project.id,
        title: 'Script',
        format: 'screenplay',
        closeness: 'balanced',
      },
    })
    const before = await book.vault.fs.read('.shiro/project.json')
    const c = await connect(
      hostFor(book, 'edit', {
        readOnly: true,
        scripts: {
          open: async () => script,
          create: async () => {
            throw new Error('A read must not create a script project')
          },
        },
      }),
    )
    const def = (await c.listTools()).tools.find((t) => t.name === 'adapt_read')!
    expect(def.description).toContain('brief: return source prose and adaptation guidance')
    expect(def.description).toContain('status: return adaptation progress')
    expect(def.description).not.toContain('outline:')
    for (const field of ['steps', 'scene', 'fountain'])
      expect(Object.keys(def.inputSchema.properties ?? {})).not.toContain(field)
    const brief = await call(c, 'adapt_read', {
      action: 'brief',
      source: 'Chapter 1',
      closeness: 'faithful',
    })
    expect(brief.isError).toBeFalsy()
    expect(textOf(brief)).toContain('Faithful')
    expect(textOf(brief)).toContain('Mara reached the harbour')
    const status = await call(c, 'adapt_read', { action: 'status', closeness: 'free' })
    expect(status.isError).toBeFalsy()
    expect(textOf(status)).toContain('script scenes')
    expect(await book.vault.fs.read('.shiro/project.json')).toBe(before)
    expect(script.scenes()).toHaveLength(0)
  })

  it('a write of the app suggested is a proposal holding an action, applied as that call', async () => {
    const book = await makeBook()
    const host = hostFor(book, 'suggest')
    const c = await connect(host)
    const r = await suggest(c, 'goals', { action: 'set', daily: 1200 })
    expect(r.structuredContent?.status).toBe('proposed')
    expect((book.vault.project.goals as Goals | undefined)?.daily).toBeUndefined()

    const [p] = await listProposals(book)
    expect(p!.clientId).toBe('c1')
    expect(p!.change.ops[0]).toMatchObject({ kind: 'action', tool: 'goals' })
    expect(r.structuredContent?.proposal).toBe(p!.change.id)

    // A retried call returns the proposal already waiting.
    const again = await suggest(c, 'goals', { action: 'set', daily: 1200 })
    expect(again.structuredContent?.proposal).toBe(p!.change.id)
    expect(await listProposals(book)).toHaveLength(1)

    const applied = await applyProposal(book, p!.change.id, undefined, {
      run: (tool, input) => runShiroTool(host, tool, input),
    })
    expect(applied).toMatchObject({ applied: 1 })
    expect((book.vault.project.goals as Goals).daily).toBe(1200)
    expect(await listProposals(book)).toHaveLength(0)

    // The agent learns what the writer did.
    const list = await call(c, 'proposals_read', { action: 'list' })
    expect(JSON.stringify(list.structuredContent?.result)).toContain(p!.change.id)
  })

  it('without a runner, an action op waits', async () => {
    const book = await makeBook()
    const c = await connect(hostFor(book, 'suggest'))
    await suggest(c, 'publish', { action: 'set', fields: { subtitle: 'A novel' } })
    const [p] = await listProposals(book)
    expect(await applyProposal(book, p!.change.id)).toMatchObject({ applied: 0 })
    expect(await listProposals(book)).toHaveLength(1)
    expect(readPublish(book.vault.project).subtitle).toBeUndefined()
  })

  it('a confirm-class tool call suggested becomes a proposal, whatever confirmed says', async () => {
    const book = await makeBook()
    const host = hostFor(book, 'suggest')
    const c = await connect(host)
    const r = await suggest(c, 'whiteboard', { action: 'create', name: 'Act two', confirmed: true })
    expect(r.structuredContent?.status).toBe('proposed')
    const [p] = await listProposals(book)
    expect(p!.change.ops.at(-1)).toMatchObject({ kind: 'action', tool: 'whiteboard' })
    await applyProposal(book, p!.change.id, undefined, {
      run: (tool, input) => runShiroTool(host, tool, input),
    })
    const list = await call(await connect(hostFor(book, 'edit')), 'whiteboard_read', {
      action: 'list',
    })
    expect(textOf(list)).toContain('Act two')
  })

  it('for an agent that edits, a confirm-class call runs without asking, and its tools have no confirmed', async () => {
    const book = await makeBook()
    const c = await connect(hostFor(book, 'edit'))
    const s = book.vault.scenes()[0]!
    await call(c, 'snapshots', { action: 'take', scene: s.id, name: 'One' })
    const snap = (await book.vault.listSnapshots(s.id))[0]!
    const r = await call(c, 'snapshots', { action: 'restore', scene: s.id, snapshot: snap.id })
    expect(r.structuredContent?.status).toBe('done')
    for (const t of (await c.listTools()).tools) {
      expect(Object.keys(t.inputSchema.properties ?? {})).not.toContain('confirmed')
      expect(t.description).not.toMatch(/needs? confirmed/)
    }
  })

  it('for an agent that edits, an edit lands in the history and as a new version named for the agent', async () => {
    const book = await makeBook()
    book.vault.history.enabled = true
    const c = await connect(hostFor(book, 'edit'))
    const s = book.vault.scenes()[0]!
    const old = book.vault.bodyOf(s.id).trim().split(/\s+/).slice(0, 3).join(' ')
    const r = await call(c, 'edit', { action: 'replace', scene: s.id, old, new: 'A new start' })
    expect(r.structuredContent?.status).toBe('done')
    expect(book.vault.bodyOf(s.id)).toContain('A new start')
    const names = (await book.vault.listSnapshots(s.id)).map((x) => x.name)
    expect(names).toContain('Changed by Claude')
    expect(names.some((n) => n?.startsWith('Before Claude'))).toBe(true)
    const [entry] = await book.vault.history.list()
    expect(entry).toMatchObject({ source: 'agent' })
  })

  it('an agent withdraws its own proposal and not another agent’s', async () => {
    const book = await makeBook()
    const a = await connect(hostFor(book, 'suggest'))
    const b = await connect(hostFor(book, 'suggest', { client: 'Cursor', clientId: 'c2' }))
    const r = await suggest(a, 'goals', { action: 'set', target: 90000 })
    const id = r.structuredContent!.proposal!
    expect((await call(b, 'proposals', { action: 'withdraw', id })).isError).toBe(true)
    expect((await call(a, 'proposals', { action: 'withdraw', id })).isError).toBeFalsy()
    expect(await listProposals(book)).toHaveLength(0)
  })

  it('a read-only connection sees and makes reads only', async () => {
    const book = await makeBook()
    const c = await connect(hostFor(book, 'edit', { readOnly: true }))
    const names = (await c.listTools()).tools.map((t) => t.name)
    expect(names).toContain('read')
    expect(names).not.toContain('edit')
    // A tool that also writes is offered by its reading half only.
    expect(names).toContain('goals_read')
    expect(names).not.toContain('goals')
    expect((await call(c, 'goals_read', { action: 'get' })).isError).toBeFalsy()
  })

  it('offers the reads of a tool apart, read only, so Claude runs them without asking', async () => {
    const book = await makeBook()
    const list = async (role: 'edit' | 'suggest') =>
      (await (await connect(hostFor(book, role))).listTools()).tools
    const editing = await list('edit')
    const read = editing.find((t) => t.name === 'comments_read')!
    const write = editing.find((t) => t.name === 'comments')!
    expect(read.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false })
    expect(read.title).toBe('Comments and tasks (read only)')
    const props = (t: typeof read) =>
      (t.inputSchema as { properties: Record<string, { enum?: string[] }> }).properties
    expect(props(read).action!.enum).toEqual(['list', 'read'])
    // Fields for writing only stay with the writing half, which keeps every field.
    expect(Object.keys(props(read))).not.toContain('text')
    expect(Object.keys(props(read))).not.toContain('confirmed')
    expect(props(write).action!.enum).not.toContain('list')
    expect(Object.keys(props(write))).toEqual(expect.arrayContaining(['text', 'scene', 'id']))
    expect(write.description).toContain('comments_read')
    expect(write.annotations?.destructiveHint).toBe(true)
    // An agent that only suggests has the reading half alone, the same.
    const suggesting = await list('suggest')
    expect(suggesting.find((t) => t.name === 'comments_read')).toEqual(read)
    expect(suggesting.find((t) => t.name === 'comments')).toBeUndefined()
    // A field that says it is not for an action still serves the others.
    const snaps = props(suggesting.find((t) => t.name === 'snapshots_read')!)
    expect(Object.keys(snaps)).toContain('scene')
  })

  it('sends feedback through the host, with the agent’s name', async () => {
    const got: unknown[] = []
    const c = await connect(
      hostFor(await makeBook(), 'suggest', {
        feedback: async (r) => {
          got.push(r)
          return 'fb1'
        },
      }),
    )
    const r = await call(c, 'feedback', {
      kind: 'missing_tool',
      message: 'No way to resolve a comment from here.',
      tool: 'comments',
    })
    expect(r.structuredContent).toMatchObject({ status: 'done', feedback: 'fb1' })
    expect(got).toEqual([
      {
        kind: 'missing_tool',
        message: 'No way to resolve a comment from here.',
        tool: 'comments',
        client: 'Claude',
      },
    ])
  })

  it('compares a snapshot with the current text and snapshots the whole book', async () => {
    const book = await makeBook()
    const c = await connect(hostFor(book, 'edit'))
    const s = book.vault.scenes()[0]!
    await call(c, 'snapshots', { action: 'take', scene: s.id })
    const snap = (await book.vault.listSnapshots(s.id))[0]!
    await book.vault.saveScene(s.id, book.vault.bodyOf(s.id).replace('storm', 'squall'))
    const d = await call(c, 'snapshots_read', { action: 'compare', scene: s.id, snapshot: snap.id })
    expect(textOf(d)).toContain('squall')
    await call(c, 'snapshots', { action: 'book', name: 'Before revision' })
    expect((await book.vault.listSnapshots(s.id)).some((x) => x.name === 'Before revision')).toBe(
      true,
    )
  })

  it('sets every publish field, the cover, and the goals', async () => {
    const book = await makeBook()
    await book.vault.fs.writeBytes('World/cover.png', new Uint8Array([137, 80, 78, 71]))
    const c = await connect(hostFor(book, 'edit'))
    await call(c, 'publish', {
      action: 'set',
      fields: { isbn: '978-1-23', publisher: 'Gull Press', aiUse: 'none', year: '2027' },
    })
    expect(readPublish(book.vault.project)).toMatchObject({
      isbn: '978-1-23',
      publisher: 'Gull Press',
      aiUse: 'none',
      year: '2027',
    })
    await call(c, 'publish', { action: 'cover', image: 'World/cover.png' })
    expect(readPublish(book.vault.project).cover).toBe('World/cover.png')
    await call(c, 'goals', { action: 'set', target: 90_000, daily: 800 })
    await call(c, 'goals', { action: 'set', daily: null })
    expect(book.vault.project.goals).toEqual({ target: 90_000 })
  })

  it('renames the book and changes its spelling', async () => {
    const book = await makeBook()
    const renamed: string[] = []
    const c = await connect(
      hostFor(book, 'edit', {
        lifecycle: { current: async () => 'p1', renamed: async (_id, t) => void renamed.push(t) },
      }),
    )
    await call(c, 'project', { action: 'rename', title: 'Salt' })
    expect(book.vault.project.title).toBe('Salt')
    expect(renamed).toEqual(['Salt'])
    await call(c, 'project', { action: 'settings', spelling: 'en-GB' })
    expect(book.vault.project.spelling).toBe('en-GB')
  })
})
