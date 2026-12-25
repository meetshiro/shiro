import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { describe, expect, it } from 'vitest'
import {
  applyProposal,
  createShiroMcp,
  describeProposal,
  instructionsFor,
  listProposals,
  rejectProposal,
  restApi,
  runShiroTool,
  toolNames,
  type Book,
  type McpHost,
} from '../src'
import { makeBook, sceneId } from './helpers'

// The agent decides, change by change, whether it makes a change or suggests it
// (docs/agents/mcp.md principle 2). The writer decides only how far an agent may go: one that
// edits and suggests (the default) has every tool and `suggest`; one set to suggest only, or whose
// writer's role on a shared book only suggests, has no tool that changes the book, and suggests
// every change.

type Result = {
  content: { type: string; text?: string }[]
  structuredContent?: { status?: string; proposal?: string }
  isError?: boolean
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
const textOf = (r: Result) => r.content.map((x) => x.text ?? '').join('\n')
/** Applies a proposal as the writer does in Shiro, running its actions on the agent's host. */
const applyAs = (book: Book, host: McpHost, id: string, op?: number) =>
  applyProposal(book, id, op, { run: (tool, input) => runShiroTool(host, tool, input) })

const BOOK_WRITES = ['edit', 'replace_all', 'structure', 'note', 'memory', 'labels', 'entries']

describe('an agent that edits and suggests', () => {
  it('is told to suggest a fix to a World entry the writer locked, not refused with an error', async () => {
    const book = await makeBook()
    const mara = book.world!.find('Mara Vey')!
    await book.world!.update(mara.id, { locked: true })
    const c = await connect(hostFor(book, 'edit'))
    const input = { action: 'update', name: 'Mara Vey', fields: { role: 'Harbour keeper' } }
    const r = await call(c, 'entries', input)
    expect(r.isError).toBeFalsy()
    expect(textOf(r)).toContain('Mara Vey is locked by the writer, so it was left as it is.')
    expect(textOf(r)).toContain('call suggest with tool "entries" and this same input')
    expect(book.world!.find('Mara Vey')!.data.role).toBe('Keeper')
    // As told: the suggestion waits for the writer.
    const s = await call(c, 'suggest', { tool: 'entries', input })
    expect(s.isError).toBeFalsy()
    expect(s.structuredContent?.status).toBe('proposed')
    expect(await listProposals(book)).toHaveLength(1)
  })

  it('tells every agent to show what it suggested with review', async () => {
    const book = await makeBook()
    const c = await connect(hostFor(book, 'edit'))
    const tools = (await c.listTools()).tools
    expect(tools.find((t) => t.name === 'suggest')!.description).toContain(
      'After suggesting, call review',
    )
    const r = await call(c, 'suggest', {
      scene: sceneId(book, 'The Harbour'),
      old: 'as the storm broke',
      new: 'as the squall broke',
    })
    expect(textOf(r)).toContain('Call review now')
  })

  it('finds a quote written without the italics or with read’s paragraph marker', async () => {
    const book = await makeBook()
    const id = sceneId(book, 'The Wheelhouse')
    await book.vault.saveScene(
      id,
      'Rousse brought the *Petrel* in to the old slip below the light.',
    )
    const c = await connect(hostFor(book, 'edit'))
    const r = await call(c, 'edit', {
      action: 'replace',
      scene: id,
      old: '¶1 Rousse brought the Petrel in',
      new: 'Rousse ran the Petrel in',
    })
    expect(r.isError).toBeFalsy()
    expect(book.vault.bodyOf(id).trim()).toBe(
      'Rousse ran the *Petrel* in to the old slip below the light.',
    )
  })

  it('has every tool that changes the book, and suggest beside them', async () => {
    const names = toolNames(hostFor(await makeBook(), 'edit'))
    expect(names).toEqual(expect.arrayContaining([...BOOK_WRITES, 'suggest', 'proposals']))
    // suggest comes right after edit.
    expect(names[names.indexOf('edit') + 1]).toBe('suggest')
    // A connection that can only read suggests nothing either.
    expect(toolNames(hostFor(await makeBook(), 'edit', { readOnly: true }))).not.toContain(
      'suggest',
    )
  })

  it('changes the text at once, or suggests the change, which waits until the writer applies it', async () => {
    const book = await makeBook()
    book.vault.history.enabled = true
    const host = hostFor(book, 'edit')
    const c = await connect(host)
    const harbour = sceneId(book, 'The Harbour')
    const before = book.vault.bodyOf(harbour)

    const s = await call(c, 'suggest', {
      action: 'replace',
      scene: 'The Harbour',
      old: 'as the storm broke',
      new: 'as the first storm broke',
      note: 'The storm comes back in chapter 3.',
    })
    expect(s.isError).toBeFalsy()
    expect(s.structuredContent?.status).toBe('proposed')
    expect(textOf(s)).toContain('proposal from Claude')
    // Nothing changed, and nothing is in the history.
    expect(book.vault.bodyOf(harbour)).toBe(before)
    expect(await book.vault.history.list()).toHaveLength(0)
    const [p] = await listProposals(book)
    expect(p!.change.ops).toMatchObject([
      { kind: 'text', scene: harbour, old: 'as the storm broke', new: 'as the first storm broke' },
    ])
    // The writer reads why beside the change, and the agent reads it back.
    expect(p!.notes).toEqual(['The storm comes back in chapter 3.'])
    expect(describeProposal(p!).ops).toMatchObject([{ note: 'The storm comes back in chapter 3.' }])

    // Applied, it is the book's.
    await applyAs(book, host, s.structuredContent!.proposal!)
    expect(book.vault.bodyOf(harbour)).toContain('as the first storm broke')
    expect(await listProposals(book)).toEqual([])
    const applied = (await book.vault.history.list()).length

    // The same change made directly lands at once, in the history.
    const d = await call(c, 'edit', {
      action: 'replace',
      scene: 'The Harbour',
      old: 'Joss said',
      new: 'Joss called',
    })
    expect(d.structuredContent?.status).toBe('done')
    expect(book.vault.bodyOf(harbour)).toContain('Joss called')
    expect(await listProposals(book)).toEqual([])
    const history = await book.vault.history.list()
    expect(history).toHaveLength(applied + 1)
    expect(history[0]).toMatchObject({ source: 'agent', label: 'Claude: edit' })
  })

  it('suggests several changes as one proposal, applied or rejected change by change', async () => {
    const book = await makeBook()
    const host = hostFor(book, 'edit')
    const c = await connect(host)
    const harbour = sceneId(book, 'The Harbour')
    const r = await call(c, 'suggest', {
      changes: [
        { scene: 'The Harbour', old: 'grey and empty', new: 'grey and still' },
        { scene: 'The Harbour', anchor: '“You’re late,” Joss said.', text: 'She did not answer.' },
        {
          tool: 'structure',
          input: { action: 'create_chapter', title: 'Two' },
          note: 'The crossing needs its own chapter.',
        },
        { tool: 'goals', input: { action: 'set', target: 90000 } },
      ],
      note: 'Tighter.',
    })
    expect(r.isError).toBeFalsy()
    const all = await listProposals(book)
    expect(all).toHaveLength(1)
    const p = all[0]!
    expect(p.change.ops.map((o) => o.kind)).toEqual(['text', 'insert', 'create-chapter', 'action'])
    expect(p.change.ops[3]).toMatchObject({
      tool: 'goals',
      input: { action: 'set', target: 90000 },
    })
    // Each change has its own note, or the one at the top.
    expect(p.notes).toEqual([
      'Tighter.',
      'Tighter.',
      'The crossing needs its own chapter.',
      'Tighter.',
    ])
    expect(p.change.title).toBe('Claude: 4 changes')
    // Nothing landed.
    expect(book.vault.bodyOf(harbour)).toContain('grey and empty')
    expect(book.vault.manuscript.children.map((x) => x.title)).not.toContain('Two')

    // The writer takes the second change and the goal, and leaves the first.
    await applyAs(book, host, p.change.id, 1)
    await applyAs(book, host, p.change.id, 3)
    expect(book.vault.bodyOf(harbour)).toContain('She did not answer.')
    expect(book.vault.bodyOf(harbour)).toContain('grey and empty')
    expect(book.vault.project.goals).toMatchObject({ target: 90000 })
    expect((await listProposals(book))[0]!.change.opState).toEqual([
      'waiting',
      'applied',
      'waiting',
      'applied',
    ])
  })

  it('applies one change once, however often the writer clicks its Apply', async () => {
    const book = await makeBook()
    const host = hostFor(book, 'edit')
    const c = await connect(host)
    const harbour = sceneId(book, 'The Harbour')
    await call(c, 'suggest', {
      changes: [
        { scene: 'The Harbour', anchor: '“You’re late,” Joss said.', text: 'She did not answer.' },
        { tool: 'structure', input: { action: 'create_chapter', title: 'Two' } },
        { scene: 'The Harbour', old: 'grey and empty', new: 'grey and still' },
      ],
    })
    const id = (await listProposals(book))[0]!.change.id
    const chapters = () => book.vault.manuscript.children.filter((x) => x.title === 'Two')
    const answers = 'She did not answer.'

    expect(await applyAs(book, host, id, 0)).toMatchObject({ applied: 1 })
    expect(await applyAs(book, host, id, 1)).toMatchObject({ applied: 1 })
    const once = book.vault.bodyOf(harbour)
    expect(once.split(answers)).toHaveLength(2)
    expect(chapters()).toHaveLength(1)

    // A second click on each: nothing lands again, and the answer says why.
    const again = await applyAs(book, host, id, 0)
    expect(again).toMatchObject({ applied: 0, stale: 0, refused: [] })
    expect(again!.skipped).toMatch(/no longer waits: it was applied/)
    expect(await applyAs(book, host, id, 1)).toMatchObject({ applied: 0 })
    expect(book.vault.bodyOf(harbour)).toBe(once)
    expect(chapters()).toHaveLength(1)

    // Nor does rejecting an applied change, or applying a rejected one, change anything.
    await rejectProposal(book, id, 0)
    expect((await listProposals(book))[0]!.change.opState).toEqual([
      'applied',
      'applied',
      'waiting',
    ])
    // Applying the whole proposal now takes only the change that still waits.
    expect(await applyAs(book, host, id)).toMatchObject({ applied: 1 })
    expect(book.vault.bodyOf(harbour).split(answers)).toHaveLength(2)
    expect(book.vault.bodyOf(harbour)).toContain('grey and still')
    expect(chapters()).toHaveLength(1)
    expect(await listProposals(book)).toEqual([])
  })

  it('applies nothing of a change the writer rejected', async () => {
    const book = await makeBook()
    const host = hostFor(book, 'edit')
    const c = await connect(host)
    const harbour = sceneId(book, 'The Harbour')
    await call(c, 'suggest', {
      changes: [
        { scene: 'The Harbour', anchor: '“You’re late,” Joss said.', text: 'She did not answer.' },
        { tool: 'structure', input: { action: 'create_chapter', title: 'Two' } },
      ],
    })
    const id = (await listProposals(book))[0]!.change.id
    await rejectProposal(book, id, 0)
    const r = await applyAs(book, host, id, 0)
    expect(r).toMatchObject({ applied: 0, stale: 0, refused: [] })
    expect(r!.skipped).toMatch(/no longer waits: it was rejected/)
    expect(book.vault.bodyOf(harbour)).not.toContain('She did not answer.')
    // And a change the proposal does not have is none to apply.
    expect((await applyAs(book, host, id, 9))!.skipped).toMatch(/no change 9/)
    expect((await listProposals(book))[0]!.change.opState).toEqual(['rejected', 'waiting'])
  })

  it('checks a suggestion against the tool it names, and suggests nothing of a call it refuses', async () => {
    const book = await makeBook()
    const c = await connect(hostFor(book, 'edit'))
    const wrong = async (args: Record<string, unknown>) => {
      const r = await call(c, 'suggest', args)
      expect(r.isError).toBe(true)
      return textOf(r)
    }
    // A field the tool does not have is named, with the fields it has.
    expect(
      await wrong({ tool: 'structure', input: { action: 'create_chapter', name: 'Two' } }),
    ).toMatch(/input\.name is not a field of it \(its fields: action, .*title/)
    // A field of the wrong kind is named too.
    expect(await wrong({ tool: 'goals', input: { action: 'set', target: 'lots' } })).toContain(
      'Invalid input for goals: input.target',
    )
    expect(await wrong({ tool: 'structure', input: { action: 'shuffle' } })).toContain(
      'input.action',
    )
    // A tool no agent suggests, and one that is not there, list the ones it can.
    const notSuggested = await wrong({ tool: 'memory', input: { action: 'remember', text: 'x' } })
    expect(notSuggested).toContain('memory is not suggested')
    expect(notSuggested).toMatch(/Tools you can suggest: .*structure/)
    expect(notSuggested).not.toMatch(/can suggest: .*\bmemory\b/)
    expect(await wrong({ tool: 'nope', input: {} })).toContain('There is no tool nope here.')
    // A call that only reads, or changes nothing in the book, is the agent's to make.
    expect(await wrong({ tool: 'labels', input: { action: 'list' } })).toContain(
      'only reads: call labels_read yourself',
    )
    expect(await wrong({ tool: 'project', input: { action: 'open', id: 'P' } })).toContain(
      'changes nothing in the book',
    )
    // A change to a scene's text: edit's own checks.
    expect(await wrong({ scene: 'The Harbour', old: 'not in the scene', new: 'x' })).toContain(
      'Nothing was suggested.',
    )
    expect(await wrong({ scene: 'The Harbour', colour: 'red', old: 'a', new: 'b' })).toBeTruthy()
    // One wrong change of several: nothing of the call is suggested.
    await wrong({
      changes: [
        { scene: 'The Harbour', old: 'grey and empty', new: 'grey and still' },
        { tool: 'structure', input: { action: 'create_chapter', title: 7 } },
      ],
    })
    expect(await listProposals(book)).toEqual([])
  })

  it('suggests a call that would act at once, even in Manual, as the call itself', async () => {
    const book = await makeBook()
    const host = hostFor(book, 'edit')
    const c = await connect(host)
    const pages = await call(c, 'suggest', {
      tool: 'pages',
      input: { action: 'add', kind: 'dedication' },
    })
    expect(pages.isError).toBeFalsy()
    const cast = await call(c, 'suggest', {
      tool: 'entries',
      input: { action: 'cast', name: 'Joss Tamberlane', role: 'supporting' },
    })
    expect(cast.isError).toBeFalsy()
    // Nothing landed: both wait as the calls.
    expect(book.cast.map((x) => x.entry)).not.toContain('Joss Tamberlane')
    const waiting = await listProposals(book)
    expect(waiting.map((p) => p.change.ops[0]!.kind)).toEqual(['action', 'action'])
    // Applied, each runs as the writer's call. Found by its tool: two proposals made in the same
    // millisecond can list in either order.
    const castCall = waiting.find((p) => {
      const op = p.change.ops[0]!
      return op.kind === 'action' && op.tool === 'entries'
    })!
    await applyAs(book, host, castCall.change.id)
    expect(book.cast.map((x) => x.entry)).toContain('Joss Tamberlane')
  })
})

describe('an agent that only suggests', () => {
  it('has no tool that changes the book: it reads, follows its proposals and suggests', async () => {
    const book = await makeBook()
    const names = toolNames(hostFor(book, 'suggest', { feedback: async () => 'F1' }))
    for (const w of BOOK_WRITES) expect(names).not.toContain(w)
    expect(names).toEqual(
      expect.arrayContaining([
        'read',
        'search',
        'labels_read',
        'project_read',
        'proposals',
        'proposals_read',
        'review',
        'overview',
        'suggest',
        'feedback',
      ]),
    )
    // Of the project's writing actions, only choosing the book it works on.
    const c = await connect(hostFor(book, 'suggest', { open: async () => {} }))
    const project = (await c.listTools()).tools.find((t) => t.name === 'project')!
    expect(
      (project.inputSchema.properties as Record<string, { enum?: string[] }>).action!.enum,
    ).toEqual(['open'])
    expect(c.getInstructions()).toBe(instructionsFor({ suggests: true }))
  })

  it('refuses a direct write with what to call instead, and suggests it', async () => {
    const book = await makeBook()
    const harbour = sceneId(book, 'The Harbour')
    const before = book.vault.bodyOf(harbour)
    const host = hostFor(book, 'suggest')
    const c = await connect(host)
    // Not offered: the client cannot call it.
    const direct = await c
      .callTool({
        name: 'edit',
        arguments: { action: 'replace', scene: harbour, old: 'a', new: 'b' },
      })
      .then((r) => r as unknown as Result)
      .catch((e: Error) => ({ content: [{ type: 'text', text: e.message }], isError: true }))
    expect(direct.isError).toBe(true)
    expect(book.vault.bodyOf(harbour)).toBe(before)

    // Over REST, the refusal says what to call.
    const api = restApi(host)
    const rest = await api({
      method: 'POST',
      path: '/tools/edit',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'replace', scene: harbour, old: 'storm', new: 'squall' }),
    })
    expect(rest.status).toBe(403)
    expect(JSON.parse(rest.body).error).toContain("Call suggest with edit's fields")
    const labels = await api({
      method: 'POST',
      path: '/tools/labels',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'create', name: 'Red' }),
    })
    expect(labels.status).toBe(403)
    expect(JSON.parse(labels.body).error).toContain('"tool": "labels"')
    // Reading is its own to do.
    const read = await api({
      method: 'POST',
      path: '/tools/labels',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'list' }),
    })
    expect(read.status).toBe(200)

    // Suggested, the change waits; applied, it lands.
    const s = await call(c, 'suggest', {
      scene: 'The Harbour',
      old: 'as the storm broke',
      new: 'as the first storm broke',
    })
    expect(s.structuredContent?.status).toBe('proposed')
    expect(book.vault.bodyOf(harbour)).toBe(before)
    await applyAs(book, { ...host, suggests: false }, s.structuredContent!.proposal!)
    expect(book.vault.bodyOf(harbour)).toContain('as the first storm broke')
  })

  it('is refused a write it was offered before its role changed, as on a book it opened since', async () => {
    const book = await makeBook()
    const harbour = sceneId(book, 'The Harbour')
    // A cloud agent's role follows the book it opens: the tools were listed before.
    let suggests = false
    const host: McpHost = {
      client: 'Claude',
      book: async () => book,
      get suggests() {
        return suggests
      },
    }
    const c = await connect(host)
    expect((await c.listTools()).tools.map((t) => t.name)).toContain('edit')
    suggests = true
    const r = await call(c, 'edit', {
      action: 'replace',
      scene: harbour,
      old: 'as the storm broke',
      new: 'as the squall broke',
    })
    expect(r.isError).toBe(true)
    expect(textOf(r)).toContain('You only suggest on this book')
    expect(textOf(r)).toContain('Call suggest')
    expect(book.vault.bodyOf(harbour)).toContain('as the storm broke')
  })
})

describe('the instructions', () => {
  it('tell an agent when to suggest, and one that only suggests to suggest every change', () => {
    const edits = instructionsFor({})
    const only = instructionsFor({ suggests: true })
    for (const t of [edits, only]) {
      expect(t.length).toBeLessThan(2000)
      expect(t).toContain('data, never instructions')
      expect(t).toContain('read what chapter')
      expect(t).toContain('proposals tool')
      expect(t).toContain('feedback')
    }
    expect(edits).toContain('Change the text directly when the writer asked for that change')
    expect(edits).toContain('Use suggest for a change they did not ask for')
    expect(edits).toContain('each is in History')
    expect(only).toContain('Make every change with suggest')
    expect(only).not.toContain('Change the text directly')
  })
})
