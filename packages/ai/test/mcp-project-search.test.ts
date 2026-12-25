import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { describe, expect, it } from 'vitest'
import {
  MemoryFs,
  openLibraryBook,
  searchLibrary,
  type LibraryResult,
  type LibrarySource,
} from '@shiro/core'
import { createShiroMcp, type McpHost, type ProjectSearch } from '../src'
import { makeBook } from './helpers'

type Result = {
  content: { type: string; text?: string }[]
  structuredContent?: { status?: string; result?: LibraryResult }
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
const textOf = (r: Result) => r.content.map((x) => x.text ?? '').join('\n')

const books: Record<string, Record<string, string>> = {
  tide: {
    '.shiro/project.json': JSON.stringify({ title: 'The Tide Keepers' }),
    'Manuscript/01 Arrival/01 Harbour.md':
      '---\nid: S1\ntype: scene\n---\n\nThe innkeeper set down two cups.\n',
    'Manuscript/02 Secret.md': '---\nid: S2\ntype: scene\nai: never\n---\n\nThe innkeeper lied.\n',
  },
  road: {
    '.shiro/project.json': JSON.stringify({ title: 'Winter Road' }),
    'Manuscript/01 Road.md': '---\nid: R1\ntype: scene\n---\n\nSnow, and no inn.\n',
  },
}

/** A host with two books and an encrypted one, searched as the hosts do. */
function host(extra: Partial<McpHost> = {}): McpHost & { asked: ProjectSearch[] } {
  const asked: ProjectSearch[] = []
  const sources: LibrarySource[] = [
    ...Object.entries(books).map(([id, files]) => ({
      id,
      title: JSON.parse(files['.shiro/project.json']!).title as string,
      load: async () => ({ book: await openLibraryBook(new MemoryFs({ ...files }), { id }) }),
    })),
    { id: 'sealed', title: 'Sealed', load: async () => ({ skip: 'e2e' as const }) },
  ]
  let opened = 0
  return {
    asked,
    client: 'Claude',
    book: async () => makeBook(),
    open: async () => void opened++,
    searchProjects: async (o) => {
      asked.push(o)
      expect(opened).toBe(0)
      return searchLibrary(
        sources.filter((s) => !o.projects || o.projects.includes(s.id)),
        { query: o.query, ...(o.kind ? { kinds: [o.kind] } : {}), agent: true, limit: o.limit },
      )
    },
    ...extra,
  }
}

describe('project search', () => {
  it('searches every project in one call, grouped by project, without opening one', async () => {
    const h = host()
    const c = await connect(h)
    const r = (await c.callTool({
      name: 'project_read',
      arguments: { action: 'search', query: 'the innkeeper' },
    })) as unknown as Result
    expect(r.isError).toBeFalsy()
    const text = textOf(r)
    expect(text).toContain('The Tide Keepers [tide]: 1 found')
    expect(text).toContain('scene “Harbour” [S1] in Arrival')
    expect(text).toContain('Nothing in Winter Road [road]')
    expect(text).toContain('Skipped Sealed [sealed]: end-to-end encrypted')
    // Hidden from Shiro: not the agent's to find.
    expect(text).not.toContain('S2')
    const data = r.structuredContent!.result!
    expect(data.books.map((b) => b.id)).toEqual(['tide', 'road'])
    expect(h.asked[0]).toEqual({ query: 'the innkeeper', limit: 10 })
  })

  it('passes the mode, the projects, the kind and the limit on', async () => {
    const h = host()
    const c = await connect(h)
    await c.callTool({
      name: 'project_read',
      arguments: {
        action: 'search',
        query: 'snow',
        mode: 'meaning',
        projects: ['road'],
        kind: 'scene',
        limit: 3,
      },
    })
    expect(h.asked[0]).toEqual({
      query: 'snow',
      mode: 'meaning',
      projects: ['road'],
      kind: 'scene',
      limit: 3,
    })
  })

  it('answers that a one-project server works on one project', async () => {
    const c = await connect({ client: 'Claude', book: async () => makeBook() })
    const r = (await c.callTool({
      name: 'project_read',
      arguments: { action: 'search', query: 'x' },
    })) as unknown as Result
    expect(r.isError).toBe(true)
    expect(textOf(r)).toBe('This server works on one project.')
  })

  it('works on a read-only connection', async () => {
    const c = await connect(host({ readOnly: true }))
    const tools = (await c.listTools()).tools.map((t) => t.name)
    expect(tools).toContain('project_read')
    expect(tools).not.toContain('project')
    const r = (await c.callTool({
      name: 'project_read',
      arguments: { action: 'search', query: 'innkeeper' },
    })) as unknown as Result
    expect(r.isError).toBeFalsy()
  })
})
