import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { readFindings } from '@shiro/core'
import { describe, expect, it } from 'vitest'
import {
  BUILTIN_SKILLS,
  DEFAULT_GUARDS,
  createShiroMcp,
  listProposals,
  loadStory,
  newChangeSet,
  runTool,
  type Book,
  type ToolCtx,
} from '../src'
import { makeBook, sceneId } from './helpers'

const ctx = (book: Book, mode: ToolCtx['mode'] = 'auto'): ToolCtx => ({
  book,
  mode,
  changes: newChangeSet('t', 'm'),
  guards: DEFAULT_GUARDS,
  skills: BUILTIN_SKILLS,
  loaded: [],
})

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

describe('the story tool', () => {
  it('records a fact kept with the entry, and reads it as of a scene', async () => {
    const b = await makeBook()
    const harbour = sceneId(b, 'The Harbour')
    const c = ctx(b)
    const r = await runTool(
      'story',
      {
        action: 'record',
        entry: 'Mara',
        type: 'allegiance',
        value: 'The Guild',
        scene: 'The Harbour',
        quote: 'Mara reached the harbour',
      },
      c,
    )
    expect(r.isError).toBeFalsy()
    expect(r.content).toBe('Recorded: allegiance of Mara Vey is The Guild from The Harbour.')
    const mara = b.world!.find('Mara Vey')!
    expect(mara.data.allegiance).toEqual([
      { value: 'The Guild', from: harbour, source: 'Mara reached the harbour' },
    ])
    expect(b.vault.project.schema).toBeGreaterThanOrEqual(2)
    const facts = await runTool('story', { action: 'facts', entry: 'Mara' }, c)
    expect(facts.content).toContain('allegiance = The Guild (from "The Harbour", kept)')
    expect(facts.content).not.toContain('Mara reached the harbour')
    const byType = await runTool(
      'story',
      { action: 'facts', type: 'allegiance', scene: 'The Wheelhouse' },
      c,
    )
    expect(byType.content).toContain('Mara Vey: allegiance = The Guild')
  })

  it('records knowledge as found by the agent, and reads who knows what', async () => {
    const b = await makeBook()
    const c = ctx(b)
    const r = await runTool(
      'story',
      {
        action: 'record',
        entry: 'Mara Vey',
        type: 'knows',
        value: 'The ferry is gone',
        scene: 'The Harbour',
        quote: 'it was not there anymore',
      },
      c,
    )
    expect(r.content).toContain("It waits for the writer's Keep")
    const live = await b.vault.readings.read(sceneId(b, 'The Harbour'))
    expect(live.readings).toEqual([
      expect.objectContaining({ by: 'agent', key: 'knows', state: 'found' }),
    ])
    const k = await runTool('story', { action: 'knowledge', scene: 'The Wheelhouse' }, c)
    expect(k.content).toContain('Mara Vey: The ferry is gone, learned in "The Harbour", found')
    // The writer's yes makes it theirs, kept.
    const input = {
      action: 'record',
      entry: 'Mara Vey',
      type: 'knows',
      value: 'Joss is late',
      scene: 'The Harbour',
    }
    const yes = { ...ctx(b), approved: [{ tool: 'story', input }] }
    await runTool('story', input, yes)
    const after = await b.vault.readings.read(sceneId(b, 'The Harbour'))
    expect(after.readings).toContainEqual(
      expect.objectContaining({ by: 'writer:me', value: 'Joss is late', state: 'kept' }),
    )
  })

  it('lists, dismisses and restores findings', async () => {
    const b = await makeBook()
    const c = ctx(b)
    const all = await runTool('story', { action: 'findings' }, c)
    // Mara is at the harbour and on open water at the same story time.
    expect(all.content).toContain('one-place')
    const id = /\[([^\]]+)\] \w+, one-place/.exec(all.content)![1]!
    const d = await runTool('story', { action: 'dismiss', finding: id }, c)
    expect(d.isError).toBeFalsy()
    expect((await readFindings(b.vault.fs)).file.dismissed[id]).toBeDefined()
    expect((await runTool('story', { action: 'findings' }, c)).content).not.toContain(id)
    expect((await runTool('story', { action: 'findings', dismissed: true }, c)).content).toContain(
      id,
    )
    await runTool('story', { action: 'restore', finding: id }, c)
    expect((await readFindings(b.vault.fs)).file.dismissed[id]).toBeUndefined()
  })

  it('never shows what comes from a hidden scene or an entry kept from Shiro', async () => {
    const b = await makeBook()
    const wheel = sceneId(b, 'The Wheelhouse')
    await b.vault.readings.add(wheel, [
      {
        by: 'knowledge',
        subject: `entry:${b.world!.find('Mara Vey')!.id}`,
        key: 'knows',
        value: 'The secret code',
        state: 'found',
      },
    ])
    expect(
      (await runTool('story', { action: 'knowledge', scene: 'Empty' }, ctx(b))).content,
    ).toContain('The secret code')
    await b.vault.updateMeta(wheel, { ai: 'never' })
    const c = ctx(b)
    const k = await runTool('story', { action: 'knowledge', scene: 'Empty' }, c)
    expect(k.content).not.toContain('The secret code')
    expect((await runTool('story', { action: 'findings' }, c)).content).not.toContain('one-place')
    const rec = await runTool(
      'story',
      { action: 'record', entry: 'Mara', type: 'knows', value: 'x', scene: wheel },
      c,
    )
    expect(rec.isError).toBe(true)
    // The checks still see everything: only what the agent is told is narrowed.
    expect((await loadStory(b)).findings.some((f) => f.check === 'one-place')).toBe(true)
    await b.world!.update(b.world!.find('Joss Tamberlane')!.id, { include: 'never' })
    const j = await runTool('story', { action: 'facts', entry: 'Joss' }, c)
    expect(j.isError).toBe(true)
  })

  it('over MCP, record and dismiss suggested wait for the writer', async () => {
    const b = await makeBook()
    // A project whose schema already holds steps: the fact is an entry change, proposed as one.
    await b.vault.raiseSchema(2)
    const client = await connect(b, 'suggest')
    const r = await client.callTool({
      name: 'suggest',
      arguments: {
        tool: 'story',
        input: {
          action: 'record',
          entry: 'Mara',
          type: 'rank',
          value: 'Captain',
          scene: 'The Harbour',
        },
      },
    })
    expect(r.structuredContent).toMatchObject({ status: 'proposed' })
    expect(b.world!.find('Mara Vey')!.data.rank).toBeUndefined()
    const all = textOf(
      await client.callTool({ name: 'story_read', arguments: { action: 'findings' } }),
    )
    const id = /\[([^\]]+)\] \w+, one-place/.exec(all)![1]!
    const d = await client.callTool({
      name: 'suggest',
      arguments: { tool: 'story', input: { action: 'dismiss', finding: id } },
    })
    expect(d.structuredContent).toMatchObject({ status: 'proposed' })
    expect((await readFindings(b.vault.fs)).file.dismissed[id]).toBeUndefined()
    const props = await listProposals(b)
    expect(props).toHaveLength(2)
    expect(props.flatMap((p) => p.change.ops.map((o) => o.kind)).sort()).toEqual([
      'action',
      'entry',
    ])
  })

  it('over MCP in Auto, a dismissal lands', async () => {
    const b = await makeBook()
    const client = await connect(b, 'edit')
    const all = textOf(
      await client.callTool({ name: 'story_read', arguments: { action: 'findings' } }),
    )
    const id = /\[([^\]]+)\] \w+, one-place/.exec(all)![1]!
    const d = await client.callTool({
      name: 'story',
      arguments: { action: 'dismiss', finding: id },
    })
    expect(d.structuredContent).toMatchObject({ status: 'done' })
    expect((await readFindings(b.vault.fs)).file.dismissed[id]).toMatchObject({ by: 'Claude' })
  })
})
