import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { describe, expect, it } from 'vitest'
import {
  createShiroMcp,
  HALVES,
  TOOLS,
  VIEW_TOOLS,
  withoutAsking,
  type Book,
  type McpHost,
} from '../src'
import { makeBook } from './helpers'

/** A host with every member set, so every tool is offered. */
function fullHost(book: Book, extra: Partial<McpHost> = {}): McpHost {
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
    ...extra,
  } as McpHost
}

interface Listed {
  name: string
  description?: string
  inputSchema: Record<string, unknown>
}

async function listed(host: McpHost): Promise<Listed[]> {
  const server = createShiroMcp(host)
  const [a, b] = InMemoryTransport.createLinkedPair()
  await server.connect(a)
  const client = new Client({ name: 'test', version: '1' })
  await client.connect(b)
  return (await client.listTools()).tools as Listed[]
}

/** Every field description of a JSON schema, at any depth, by its path. */
function fieldWords(schema: unknown, at = ''): [string, string][] {
  if (!schema || typeof schema !== 'object') return []
  const s = schema as Record<string, unknown>
  const own: [string, string][] =
    at && typeof s.description === 'string' ? [[at, s.description]] : []
  const props = (s.properties ?? {}) as Record<string, unknown>
  return [
    ...own,
    ...Object.entries(props).flatMap(([k, v]) => fieldWords(v, at ? `${at}.${k}` : k)),
    ...(s.items ? fieldWords(s.items, `${at}[]`) : []),
    ...((s.anyOf as unknown[] | undefined) ?? []).flatMap((v) => fieldWords(v, at)),
  ]
}

/** Each text a tool shows an agent: its description and its fields', by where they are. */
const textsOf = (t: Listed): [string, string][] => [
  ['description', t.description ?? ''],
  ...fieldWords(t.inputSchema),
]

const balanced = (s: string) => {
  let depth = 0
  for (const c of s) {
    depth += c === '(' ? 1 : c === ')' ? -1 : 0
    if (depth < 0) return false
  }
  return depth === 0
}

/**
 * Words that tell an agent the writer is asked first. Over MCP only the calls of server.ts
 * `WRITERS_YES` ask (the writer's own yes), so only those tools may say so.
 */
const SAYS_ASKED =
  /\basks? the writer\b|\bthe writer is (?:always )?asked\b|\bask in Manual\b|\bin Manual\b/i
const ASKS_OVER_MCP = new Set([
  'trash',
  'stash',
  'snapshots',
  'skill',
  'suggestions',
  'members',
  'pen_names',
])

/** What cannot be taken back, as the tools' words say it. */
const FOR_GOOD = /cannot be undone|for good/g

/** The words a tool is written with, before Shiro takes the asking out of them for MCP. */
function sourceOf(name: string): string | null {
  const base = name.replace(/_read$/, '')
  const halves = HALVES[base]
  if (halves) return name.endsWith('_read') ? halves.read : halves.write
  const all = [...TOOLS, ...VIEW_TOOLS] as readonly { name: string; description: string }[]
  return all.find((t) => t.name === name)?.description ?? null
}

/** A text's sentences, never cut inside a parenthesis. */
function sentences(s: string): string[] {
  const out: string[] = []
  let depth = 0
  let from = 0
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    depth += c === '(' ? 1 : c === ')' ? -1 : 0
    if (depth === 0 && (c === '.' || c === '?') && /\s/.test(s[i + 1] ?? ' ')) {
      out.push(s.slice(from, i + 1).trim())
      from = i + 1
    }
  }
  const rest = s.slice(from).trim()
  return rest ? [...out, rest] : out
}

describe('Shiro over MCP: what the tools say', () => {
  const hosts: [string, Partial<McpHost>][] = [
    ['an agent that edits', {}],
    ['an agent that only suggests', { suggests: true }],
    ['an agent that only reads', { readOnly: true }],
  ]

  for (const [who, extra] of hosts)
    it(`keeps every parenthesis closed and asks only where it asks, for ${who}`, async () => {
      const tools = await listed(fullHost(await makeBook(), extra))
      const open: string[] = []
      const asked: string[] = []
      for (const t of tools)
        for (const [where, text] of textsOf(t)) {
          if (!balanced(text)) open.push(`${t.name} ${where}: ${text}`)
          if (SAYS_ASKED.test(text) && !ASKS_OVER_MCP.has(t.name.replace(/_read$/, '')))
            asked.push(`${t.name} ${where}: ${text}`)
        }
      expect(open).toEqual([])
      expect(asked).toEqual([])
    })

  it('loses no sentence but the ones about asking, and never what cannot be undone', async () => {
    const tools = await listed(fullHost(await makeBook()))
    const lost: string[] = []
    const undone: string[] = []
    for (const t of tools) {
      const source = sourceOf(t.name)
      if (!source) continue
      const said = t.description ?? ''
      for (const s of sentences(source))
        if (!SAYS_ASKED.test(s) && !/confirmed/.test(s) && !said.includes(s))
          lost.push(`${t.name}: ${s}`)
      if ((said.match(FOR_GOOD) ?? []).length < (source.match(FOR_GOOD) ?? []).length)
        undone.push(`${t.name}: ${said}`)
    }
    expect(lost).toEqual([])
    expect(undone).toEqual([])
  })

  it('language says nothing over MCP about asking the writer for a coined word', async () => {
    const tools = await listed(fullHost(await makeBook()))
    const language = tools.find((t) => t.name === 'language')!
    expect(language.description).toContain('a word you invent goes in with coined: true)')
    expect(language.description).not.toMatch(/asked/)
    const coined = fieldWords(language.inputSchema).find(([k]) => k === 'coined')![1]
    expect(coined).toBe('add_words: true when you invented these words.')
  })

  it('takes out only the words about asking (the original passes, trash and entries words)', () => {
    // passes, before it had words of its own for MCP: the parenthesis stays closed.
    expect(
      withoutAsking(
        'update its name, checklist or scope; delete one (every scene forgets it; asks the writer). create and update wait for the writer in Manual. During a sentence-level pass, keep to sentences.',
      ),
    ).toBe(
      'update its name, checklist or scope; delete one (every scene forgets it). During a sentence-level pass, keep to sentences.',
    )
    // trash, the same: what cannot be undone stays.
    expect(
      withoutAsking(
        'Restore an item where it was, delete one for good, or empty the trash. Restoring asks in Manual; deleting and emptying always ask the writer, and cannot be undone.',
      ),
    ).toBe(
      'Restore an item where it was, delete one for good, or empty the trash. Deleting and emptying cannot be undone.',
    )
    // entries' from_scene: the clause about the scene leaving stays, without the asking.
    expect(
      withoutAsking(
        'create: make the entry from a scene of the book (its title or id). It leaves the book (to its trash) unless keep is true; leaving asks the writer.',
      ),
    ).toBe(
      'create: make the entry from a scene of the book (its title or id). It leaves the book (to its trash) unless keep is true.',
    )
  })
})
