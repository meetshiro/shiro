import { describe, expect, it } from 'vitest'
import { agentDoing, doingOf } from '../src/mcp/meta'

const call = (name: string, args: Record<string, unknown> = {}, id = 1) => ({
  jsonrpc: '2.0',
  id,
  method: 'tools/call',
  params: { name, arguments: args },
})

describe('what an agent is doing in the book', () => {
  it('reads with the read half of a tool and with actions that change nothing', () => {
    expect(doingOf('history_read', { action: 'list' })).toBe('read')
    expect(doingOf('project_read', { action: 'search' })).toBe('read')
    expect(doingOf('read', { what: 'scene' })).toBe('read')
    expect(doingOf('search', {})).toBe('read')
    expect(doingOf('alternatives', { action: 'list' })).toBe('read')
  })
  it('changes the book with any other call, and makes a take with alternatives', () => {
    expect(doingOf('edit', { action: 'replace' })).toBe('change')
    expect(doingOf('structure', { action: 'move' })).toBe('change')
    expect(doingOf('alternatives', { action: 'create' })).toBe('alternative')
    // Not a read half: the tool for beta reads.
    expect(doingOf('beta_reads', { action: 'create' })).toBe('change')
  })
  it('reads when it opens a book, and exports with compile and export', () => {
    expect(doingOf('project', { action: 'open', id: 'p2' })).toBe('read')
    expect(doingOf('project_read', { action: 'card' })).toBe('read')
    expect(doingOf('export', { action: 'export' })).toBe('export')
    expect(doingOf('compile', { preset: 'ebook' })).toBe('export')
    expect(doingOf('export_read', { action: 'check' })).toBe('read')
    // Changing an edition is a change to the book.
    expect(doingOf('export', { action: 'set' })).toBe('change')
    expect(agentDoing([call('read', { what: 'outline' }), call('compile', {}, 2)])).toBe('export')
    expect(agentDoing([call('compile', {}), call('edit', { action: 'insert' }, 2)])).toBe('change')
  })
  it('takes the most of a batch, and nothing from a message that calls no tool', () => {
    expect(agentDoing(call('read', { what: 'outline' }))).toBe('read')
    expect(
      agentDoing([call('read', { what: 'scene' }), call('edit', { action: 'insert' }, 2)]),
    ).toBe('change')
    expect(
      agentDoing([
        call('alternatives', { action: 'create' }),
        call('edit', { action: 'replace' }, 2),
        call('search', {}, 3),
      ]),
    ).toBe('alternative')
    expect(agentDoing({ jsonrpc: '2.0', id: 1, method: 'tools/list' })).toBeNull()
    expect(agentDoing(null)).toBeNull()
    expect(agentDoing(call('edit', null as never))).toBe('change')
  })
})
