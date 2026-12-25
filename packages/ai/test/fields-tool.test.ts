import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { createCustomKind, fieldsOf } from '@shiro/core'
import { describe, expect, it } from 'vitest'
import {
  BUILTIN_SKILLS,
  DEFAULT_GUARDS,
  applyProposal,
  createShiroMcp,
  listProposals,
  newChangeSet,
  runShiroTool,
  runTool,
  type Book,
  type McpHost,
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

async function withFields() {
  const b = await makeBook()
  await b.vault.saveProject({
    fields: [
      { key: 'outcome', name: 'Outcome', type: 'list', options: ['Yes, but', 'No, and'] },
      { key: 'mood', name: 'Mood', type: 'text', on: ['note'] },
    ],
  })
  await b.vault.updateMeta(sceneId(b, 'The Harbour'), { outcome: 'No, and' })
  return b
}

describe('the fields tool', () => {
  it('lists the fields with their choices, files and use', async () => {
    const b = await withFields()
    const r = await runTool('fields', { action: 'list' }, ctx(b))
    expect(r.content).toContain(
      '- Outcome [outcome] (list; choices: Yes, but, No, and; on: scene; 1 with a value)',
    )
    expect(r.content).toContain('- Mood [mood] (text; on: note; 0 with a value)')
  })

  it('creates, renames and changes a field in Auto', async () => {
    const b = await withFields()
    const c = ctx(b)
    const made = await runTool(
      'fields',
      { action: 'create', name: 'Tension', type: 'rating', on: ['scene', 'note'] },
      c,
    )
    expect(made.content).toBe('Added the field Tension [tension].')
    const t = fieldsOf(b.vault, 'all').find((f) => f.key === 'tension')!
    expect(t).toMatchObject({ name: 'Tension', type: 'rating', card: true, on: ['scene', 'note'] })
    // The note field stays where it was.
    expect(fieldsOf(b.vault, 'note').map((f) => f.key)).toEqual(['mood', 'tension'])
    await runTool(
      'fields',
      { action: 'update', field: 'Outcome', rename_choices: { 'No, and': 'No, and worse' } },
      c,
    )
    expect(b.vault.node(sceneId(b, 'The Harbour'))!.meta.outcome).toBe('No, and worse')
    const dup = await runTool('fields', { action: 'create', name: 'outcome' }, c)
    expect(dup.isError).toBe(true)
  })

  it('asks before a choice or a field scenes use goes, then removes their values', async () => {
    const b = await withFields()
    const c = ctx(b)
    const input = { action: 'update', field: 'outcome', choices: ['Yes, but'] }
    const r = await runTool('fields', input, c)
    expect(r.content).toBe('Waiting for the writer to confirm.')
    expect(c.pause?.question).toContain('1 file loses its choice')
    const yes = { ...ctx(b), approved: [{ tool: 'fields', input }] }
    await runTool('fields', input, yes)
    expect(b.vault.node(sceneId(b, 'The Harbour'))!.meta.outcome).toBeUndefined()
    const del = { action: 'delete', field: 'Mood' }
    expect((await runTool('fields', del, ctx(b))).content).toBe(
      'Waiting for the writer to confirm.',
    )
    await runTool('fields', del, { ...ctx(b), approved: [{ tool: 'fields', input: del }] })
    expect(fieldsOf(b.vault, 'all').map((f) => f.key)).toEqual(['outcome'])
  })

  it('over MCP, suggested, a new field is a proposal the writer applies', async () => {
    const b = await withFields()
    const host: McpHost = { client: 'Claude', suggests: true, book: async () => b }
    const server = createShiroMcp(host)
    const [x, y] = InMemoryTransport.createLinkedPair()
    await server.connect(x)
    const client = new Client({ name: 'test', version: '1' })
    await client.connect(y)
    const r = await client.callTool({
      name: 'suggest',
      arguments: { tool: 'fields', input: { action: 'create', name: 'Stakes', type: 'text' } },
    })
    expect(r.structuredContent).toMatchObject({ status: 'proposed' })
    expect(fieldsOf(b.vault, 'all').map((f) => f.key)).not.toContain('stakes')
    const [p] = await listProposals(b)
    await applyProposal(b, p!.change.id, undefined, {
      run: (tool, input) => runShiroTool(host, tool, input),
    })
    expect(fieldsOf(b.vault, 'all').map((f) => f.key)).toContain('stakes')
  })

  it('makes a long text property on a kind of the book’s own, as Settings › Fields does', async () => {
    const b = await withFields()
    await createCustomKind(b.world!.fs, 'Faction')
    const c = ctx(b)
    const made = await runTool(
      'fields',
      { action: 'create', name: 'Purpose', type: 'text', long: true, on: ['faction'] },
      c,
    )
    expect(made.content).toBe('Added the field Purpose [purpose].')
    expect(fieldsOf(b.vault, 'faction')).toEqual([
      { key: 'purpose', name: 'Purpose', type: 'text', long: true, on: ['faction'] },
    ])
    expect((await runTool('fields', { action: 'list' }, c)).content).toContain(
      '- Purpose [purpose] (text; on: faction; long; 0 with a value)',
    )
    const short = await runTool('fields', { action: 'update', field: 'Purpose', long: false }, c)
    expect(short.content).toBe('Updated the field Purpose.')
    expect(fieldsOf(b.vault, 'faction')[0]!.long).toBeUndefined()
    const bad = await runTool(
      'fields',
      { action: 'create', name: 'Size', type: 'number', long: true, on: ['guild'] },
      c,
    )
    expect(bad.content).toContain('"guild" is not a file a field shows on')
  })
})
