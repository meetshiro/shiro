import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { listAlternatives, readAlternative, saveAlternative, createAlternative } from '@shiro/core'
import { describe, expect, it } from 'vitest'
import {
  applyProposal,
  createShiroMcp,
  listProposals,
  newChangeSet,
  proposeOps,
  runTool,
  setLock,
  undoChangeSet,
  DEFAULT_GUARDS,
  type Book,
  type ToolCtx,
} from '../src'
import { makeBook, sceneId } from './helpers'

async function connect(book: Book, role: 'edit' | 'suggest') {
  const server = createShiroMcp({
    client: 'Claude',
    ...(role === 'suggest' ? { suggests: true } : {}),
    book: async () => book,
  })
  const [a, b] = InMemoryTransport.createLinkedPair()
  await server.connect(a)
  const client = new Client({ name: 'test', version: '1' })
  await client.connect(b)
  return client
}
const textOf = (r: unknown) =>
  ((r as { content: { type: string; text: string }[] }).content[0]?.text ?? '') as string
/** Its reads are offered apart, read only (`alternatives_read`), as Claude asks of connectors. */
const READS = ['list', 'read', 'compare']
const call = (c: Client, args: Record<string, unknown>) =>
  c
    .callTool({
      name: READS.includes(String(args.action)) ? 'alternatives_read' : 'alternatives',
      arguments: args,
    })
    .then(textOf)
/** The agent suggests the call instead of making it (the suggest tool). */
const suggest = (c: Client, args: Record<string, unknown>) =>
  c.callTool({ name: 'suggest', arguments: { tool: 'alternatives', input: args } }).then(textOf)

const MARA = 'Joss watched her come in from the tiller, soaked to the bone.'

describe('alternatives over MCP', () => {
  it('lists the tool, not read only, and describes how to try another take', async () => {
    const c = await connect(await makeBook(), 'edit')
    const t = (await c.listTools()).tools.find((x) => x.name === 'alternatives')!
    expect(t.annotations?.readOnlyHint).toBe(false)
    expect(t.description).toContain('create an alternative instead of rewriting the scene')
    const props = (t.inputSchema as { properties: Record<string, unknown> }).properties
    expect(Object.keys(props)).toEqual(
      expect.arrayContaining(['action', 'scene', 'alternative', 'text', 'pov', 'keep']),
    )
    // An agent never confirms: it acts as the writer would.
    expect(Object.keys(props)).not.toContain('confirmed')
    const edit = (await c.listTools()).tools.find((x) => x.name === 'edit')!
    expect(Object.keys((edit.inputSchema as { properties: object }).properties)).toContain(
      'alternative',
    )
  })

  it('a new alternative suggested waits as a proposal; applying it leaves the book as it was', async () => {
    const book = await makeBook()
    const id = sceneId(book, 'The Harbour')
    const before = (await book.vault.readScene(id)).body
    const c = await connect(book, 'suggest')
    const r = await suggest(c, {
      action: 'create',
      scene: 'The Harbour',
      name: "Joss's POV",
      note: 'From the quay',
      pov: '[[Joss Tamberlane]]',
      text: MARA,
    })
    expect(r).toContain('Proposed a new alternative "Joss\'s POV" of The Harbour')
    expect(r).toContain('proposal from Claude')
    expect(await listAlternatives(book.vault, id)).toEqual([])
    const [p] = await listProposals(book)
    expect(p!.change.ops[0]).toMatchObject({ kind: 'alternative', action: 'create', by: 'Claude' })
    expect(await applyProposal(book, p!.change.id)).toMatchObject({ applied: 1 })
    const list = await listAlternatives(book.vault, id)
    expect(list.map((a) => [a.name, a.inBook, a.origin])).toEqual([
      ['Original', true, 'typed'],
      ["Joss's POV", false, 'agent'],
    ])
    expect(list[1]).toMatchObject({
      by: 'Claude',
      pov: '[[Joss Tamberlane]]',
      note: 'From the quay',
    })
    expect((await book.vault.readScene(id)).body).toBe(before)
    // Its text is generated, for the AI use report once it is in the book.
    expect(await book.vault.fs.read('.shiro/provenance.jsonl')).toContain(
      `"alternative":"${list[1]!.id}"`,
    )
  })

  it('for an agent that edits, create lands and use switches at once, both in the history', async () => {
    const book = await makeBook()
    const id = sceneId(book, 'The Harbour')
    book.vault.history.enabled = true
    const c = await connect(book, 'edit')
    await call(c, { action: 'create', scene: id, name: 'Joss', text: MARA })
    expect((await listAlternatives(book.vault, id)).length).toBe(2)
    const done = await call(c, { action: 'use', scene: id, alternative: 'Joss' })
    expect(done).toContain('Joss is in the book now')
    expect((await book.vault.readScene(id)).body).toContain(MARA)
    expect(book.vault.node(id)!.meta.alternative).toBe('Joss')
    const [entry] = await book.vault.history.list()
    expect(entry).toMatchObject({ source: 'agent', label: 'Claude: alternatives' })
    expect(entry!.ops[0]).toMatchObject({ kind: 'alternative', action: 'use' })
  })

  it('reads, lists and compares alternatives, and shows them in the outline', async () => {
    const book = await makeBook()
    const id = sceneId(book, 'The Harbour')
    await createAlternative(book.vault, id, { name: 'Joss', text: MARA, pov: 'Joss' })
    const c = await connect(book, 'suggest')
    expect(await call(c, { action: 'list', scene: id })).toMatch(/Original \[\w+\] \(in the book\)/)
    expect(await call(c, { action: 'read', scene: id, alternative: 'joss' })).toContain(MARA)
    const cmp = await call(c, {
      action: 'compare',
      scene: id,
      alternative: 'Original',
      with: 'Joss',
    })
    expect(cmp).toMatch(/\d+ changes? from Original to Joss/)
    const read = textOf(
      await c.callTool({ name: 'read', arguments: { what: 'scene', id, alternative: 'Joss' } }),
    )
    expect(read).toContain('alternative Joss')
    expect(read).toContain('(not in the book)')
    expect(read).toContain(MARA)
    const inBook = textOf(await c.callTool({ name: 'read', arguments: { what: 'scene', id } }))
    expect(inBook).toContain('In the book: Original; also Joss')
    const outline = textOf(await c.callTool({ name: 'read', arguments: { what: 'outline' } }))
    expect(outline).toContain('Alternatives: Original (in the book), Joss.')
    const res = await c.readResource({ uri: 'shiro://project/outline' })
    const rows = JSON.parse((res.contents[0] as { text: string }).text)
    expect(rows[0]).toMatchObject({ alternative: 'Original' })
    expect(rows[0].alternatives[1]).toMatchObject({ name: 'Joss', inBook: false, pov: 'Joss' })
    const listed = await c.listResources()
    const uri = listed.resources.find((r) => r.uri.includes('/alternatives'))!.uri
    const one = JSON.parse(((await c.readResource({ uri })).contents[0] as { text: string }).text)
    expect(one).toMatchObject({ scene: id, inBook: 'Original' })
    expect(one.alternatives.map((a: { name: string }) => a.name)).toEqual(['Original', 'Joss'])
  })

  it('edits and writes in an alternative that is not in the book, never the book', async () => {
    const book = await makeBook()
    const id = sceneId(book, 'The Harbour')
    await createAlternative(book.vault, id, { name: 'Joss', text: MARA })
    const words = book.vault.words
    const c = await connect(book, 'edit')
    const r = textOf(
      await c.callTool({
        name: 'edit',
        arguments: {
          action: 'replace',
          scene: id,
          alternative: 'Joss',
          old: 'soaked to the bone',
          new: 'soaked through',
        },
      }),
    )
    expect(r).toContain('Changed The Harbour, alternative Joss (not in the book)')
    expect(await readAlternative(book.vault, id, 'Joss')).toContain('soaked through')
    expect(book.vault.words).toBe(words)
    expect((await book.vault.readScene(id)).body).not.toContain('soaked')
  })

  it('refuses changes in a locked scene and never finds a hidden one', async () => {
    const book = await makeBook()
    const id = sceneId(book, 'The Harbour')
    const c = await connect(book, 'edit')
    await setLock(book.vault, id, true)
    expect(await call(c, { action: 'create', scene: id, name: 'B' })).toContain('is locked')
    expect(await call(c, { action: 'list', scene: id })).toContain('no alternatives')
    await setLock(book.vault, id, false)
    await book.vault.updateMeta(id, { ai: 'never' })
    expect(await call(c, { action: 'list', scene: id })).toContain('No scene')
    expect(await call(c, { action: 'create', scene: 'The Harbour', name: 'B' })).toContain(
      'No scene',
    )
  })

  it('refuses what cannot be: a second name, deleting the one in the book, an unknown one', async () => {
    const book = await makeBook()
    const id = sceneId(book, 'The Harbour')
    await createAlternative(book.vault, id, { name: 'Joss', text: MARA })
    const c = await connect(book, 'edit')
    expect(await call(c, { action: 'create', scene: id, name: 'joss' })).toContain('already has')
    expect(await call(c, { action: 'delete', scene: id, alternative: 'Original' })).toContain(
      'is in the book',
    )
    expect(await call(c, { action: 'use', scene: id, alternative: 'Nope' })).toContain(
      'In the book: Original; also Joss',
    )
  })

  it('goes stale when the writer switched before the proposal was applied', async () => {
    const book = await makeBook()
    const id = sceneId(book, 'The Harbour')
    await createAlternative(book.vault, id, { name: 'Joss', text: MARA })
    await createAlternative(book.vault, id, { name: 'Dark', text: 'No one came.' })
    const c = await connect(book, 'suggest')
    await suggest(c, { action: 'use', scene: id, alternative: 'Joss' })
    const { useAlternative } = await import('@shiro/core')
    await useAlternative(book.vault, id, 'Dark')
    const [p] = await listProposals(book)
    expect(await applyProposal(book, p!.change.id)).toMatchObject({ applied: 0, stale: 1 })
  })
})

describe('alternatives in a change set', () => {
  const ctxOf = (book: Book, mode: ToolCtx['mode']): ToolCtx => {
    const cs = newChangeSet('Shiro: try it', 'model')
    return { book, mode, changes: cs, guards: DEFAULT_GUARDS, skills: [], loaded: [] }
  }

  it('undoes made, used, renamed, deleted and settled alternatives', async () => {
    const book = await makeBook()
    const id = sceneId(book, 'The Harbour')
    const original = (await book.vault.readScene(id)).body
    const ctx = ctxOf(book, 'auto')
    await runTool('alternatives', { action: 'create', scene: id, name: 'Joss', text: MARA }, ctx)
    ctx.approved = [
      { tool: 'alternatives', input: { action: 'use', scene: id, alternative: 'Joss' } },
    ]
    await runTool('alternatives', { action: 'use', scene: id, alternative: 'Joss' }, ctx)
    await runTool(
      'alternatives',
      { action: 'update', scene: id, alternative: 'Joss', name: 'J' },
      ctx,
    )
    expect((await book.vault.readScene(id)).body).toContain(MARA)
    expect((await undoChangeSet(book, ctx.changes)).undone).toBe(3)
    expect(await listAlternatives(book.vault, id)).toEqual([])
    expect((await book.vault.readScene(id)).body).toBe(original)

    await createAlternative(book.vault, id, { name: 'Joss', text: MARA })
    await saveAlternative(book.vault, id, 'Joss', MARA)
    const ctx2 = ctxOf(book, 'auto')
    ctx2.approved = [
      { tool: 'alternatives', input: { action: 'settle', scene: id, alternative: 'Joss' } },
    ]
    const settled = await runTool(
      'alternatives',
      { action: 'settle', scene: id, alternative: 'Joss' },
      ctx2,
    )
    expect(settled.content).toContain('settled on Joss')
    expect(await listAlternatives(book.vault, id)).toEqual([])
    await undoChangeSet(book, ctx2.changes)
    const back = await listAlternatives(book.vault, id)
    // Made again, with new ids: the same names, and the same one in the book.
    expect(back.map((a) => [a.name, a.inBook]).sort()).toEqual([
      ['Joss', false],
      ['Original', true],
    ])
    expect((await book.vault.readScene(id)).body).toBe(original)
  })
})

describe('compiling an alternate edition over MCP', () => {
  it('prints the alternatives named in the call where scenes have them', async () => {
    const book = await makeBook()
    const id = sceneId(book, 'The Harbour')
    await createAlternative(book.vault, id, { name: 'Dark', text: 'No one came back.' })
    const saved: string[] = []
    const server = createShiroMcp({
      client: 'Claude',
      suggests: true,
      book: async () => book,
      saveExport: async (name, data) => {
        saved.push(new TextDecoder().decode(data))
        return `/tmp/${name}`
      },
    })
    const [a, b] = InMemoryTransport.createLinkedPair()
    await server.connect(a)
    const c = new Client({ name: 'test', version: '1' })
    await c.connect(b)
    await c.callTool({ name: 'compile', arguments: { preset: 'ebook', format: 'md' } })
    await c.callTool({
      name: 'compile',
      arguments: { preset: 'ebook', format: 'md', alternatives: 'Dark' },
    })
    expect(saved[0]).toContain('Mara reached the harbour')
    expect(saved[1]).toContain('No one came back.')
    expect(saved[1]).not.toContain('Mara reached the harbour')
    expect(saved[1]).toContain('Rousse kept his eyes')
  })
})

describe('an editor’s alternative, proposed in Suggest mode', () => {
  it('waits as a proposal; applied, it is the writer’s in the history', async () => {
    const book = await makeBook()
    const id = sceneId(book, 'The Harbour')
    book.vault.history.enabled = true
    const pid = await proposeOps(
      book,
      'Ana',
      [
        {
          kind: 'alternative',
          action: 'create',
          scene: id,
          title: 'The Harbour',
          name: 'Ana’s take',
          from: 'empty',
          origin: 'typed',
          by: 'Ana',
        },
      ],
      'New alternative “Ana’s take” of The Harbour',
      'writer',
    )
    expect(await listAlternatives(book.vault, id)).toEqual([])
    expect(await applyProposal(book, pid)).toMatchObject({ applied: 1 })
    const made = (await listAlternatives(book.vault, id)).find((a) => a.name === 'Ana’s take')!
    expect(made).toMatchObject({ origin: 'typed', by: 'Ana', inBook: false })
    const [entry] = await book.vault.history.list()
    expect(entry).toMatchObject({ source: 'writer' })
  })
})

describe('today’s words and alternatives', () => {
  it('Shiro’s words in an alternative not in the book are not today’s, nor Shiro’s share of them', async () => {
    const book = await makeBook()
    const id = sceneId(book, 'The Harbour')
    const before = await book.vault.wordsOn()
    const c = await connect(book, 'edit')
    await call(c, { action: 'create', scene: id, name: 'Joss', text: MARA })
    await c.callTool({
      name: 'edit',
      arguments: {
        action: 'replace',
        scene: id,
        alternative: 'Joss',
        old: 'soaked to the bone',
        new: 'soaked through and shaking',
      },
    })
    expect(await book.vault.wordsOn()).toEqual(before)
  })
})
