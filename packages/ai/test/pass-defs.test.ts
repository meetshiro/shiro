import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { passesOf, scenePasses } from '@shiro/core'
import { describe, expect, it } from 'vitest'
import {
  BUILTIN_SKILLS,
  DEFAULT_GUARDS,
  createShiroMcp,
  listProposals,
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

describe('pass definitions', () => {
  it('creates a pass from a template and one of the writer’s own, and changes it', async () => {
    const b = await makeBook()
    const c = ctx(b)
    const t = await runTool('passes', { action: 'create', template: 'dialogue' }, c)
    expect(t.content).toContain('Added the Dialogue pass [dialogue]')
    const own = await runTool(
      'passes',
      {
        action: 'create',
        name: 'Weather pass',
        checklist: ['Is the storm consistent?'],
        scope: 'chapters',
        within: ['Chapter 1'],
      },
      c,
    )
    expect(own.isError).toBeFalsy()
    const list = passesOf(b.vault.project)
    expect(list.map((d) => d.id)).toEqual(['dialogue', 'weather-pass'])
    expect(list[1]).toMatchObject({
      name: 'Weather pass',
      checklist: ['Is the storm consistent?'],
      state: 'todo',
      scope: { kind: 'chapters' },
    })
    await runTool(
      'passes',
      { action: 'update', pass: 'Weather pass', checklist: ['Storm', 'Tide'], scope: 'all' },
      c,
    )
    expect(passesOf(b.vault.project)[1]).toMatchObject({
      checklist: ['Storm', 'Tide'],
      scope: { kind: 'all' },
    })
    const dup = await runTool('passes', { action: 'create', name: 'weather pass' }, c)
    expect(dup.isError).toBe(true)
  })

  it('deleting a pass asks, then every scene forgets it', async () => {
    const b = await makeBook()
    const c = ctx(b)
    await runTool('passes', { action: 'create', template: 'line' }, c)
    await runTool('passes', { action: 'set', pass: 'line', scene: 'The Harbour', step: 'doing' }, c)
    const id = sceneId(b, 'The Harbour')
    expect(scenePasses(b.vault.node(id)!).line?.step).toBe('doing')
    const input = { action: 'delete', pass: 'line' }
    expect((await runTool('passes', input, c)).content).toBe('Waiting for the writer to confirm.')
    const yes = { ...ctx(b), approved: [{ tool: 'passes', input }] }
    expect((await runTool('passes', input, yes)).content).toContain('1 scene forgot it')
    expect(passesOf(b.vault.project)).toEqual([])
    expect(b.vault.node(id)!.meta.passes).toBeUndefined()
  })

  it('over MCP, a new pass suggested waits for the writer', async () => {
    const b = await makeBook()
    const server = createShiroMcp({ client: 'Claude', suggests: true, book: async () => b })
    const [x, y] = InMemoryTransport.createLinkedPair()
    await server.connect(x)
    const client = new Client({ name: 'test', version: '1' })
    await client.connect(y)
    const r = await client.callTool({
      name: 'suggest',
      arguments: { tool: 'passes', input: { action: 'create', template: 'proof' } },
    })
    expect(r.structuredContent).toMatchObject({ status: 'proposed' })
    expect(passesOf(b.vault.project)).toEqual([])
    const [p] = await listProposals(b)
    expect(p!.change.ops[0]).toMatchObject({ kind: 'action', tool: 'passes' })
  })
})
