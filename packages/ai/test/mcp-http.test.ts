import { describe, expect, it } from 'vitest'
import { listProposals, mcpHttp, restApi, type McpHost } from '../src'
import { makeBook } from './helpers'

const HEADERS = {
  'content-type': 'application/json',
  accept: 'application/json, text/event-stream',
  'mcp-protocol-version': '2025-06-18',
}

async function host(role: 'edit' | 'suggest' = 'edit'): Promise<McpHost> {
  const book = await makeBook()
  return {
    client: 'Cursor',
    ...(role === 'suggest' ? { suggests: true } : {}),
    book: async () => book,
  }
}

describe('Shiro over HTTP', () => {
  it('answers MCP initialize and tools/list over Streamable HTTP', async () => {
    const mcp = mcpHttp(await host())
    const init = await mcp({
      method: 'POST',
      path: '/mcp',
      headers: HEADERS,
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-06-18',
          capabilities: {},
          clientInfo: { name: 'Cursor', version: '1' },
        },
      }),
    })
    expect(init.status).toBe(200)
    expect(init.body).toContain('"name":"shiro"')
    const list = await mcp({
      method: 'POST',
      path: '/mcp',
      headers: HEADERS,
      body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }),
    })
    expect(list.body).toContain('"name":"export"')
    expect(list.body).toContain('"name":"suggest"')
  })

  it('serves the REST API: reads, and tools with the same rules', async () => {
    const h = await host('suggest')
    const api = restApi(h)
    const get = async (path: string) => {
      const a = await api({ method: 'GET', path, headers: {}, body: '' })
      return { status: a.status, value: JSON.parse(a.body) }
    }
    expect((await get('/project')).value).toMatchObject({
      title: 'Salt and Silence',
      language: 'en',
      spelling: 'en-US',
      scenes: 3,
    })
    const rows = (await get('/outline')).value as { id: string; title: string }[]
    expect(rows.map((r) => r.title)).toContain('The Harbour')
    const scene = await get(`/scenes/${encodeURIComponent(rows[0]!.id)}`)
    expect(scene.value.body).toContain('as the storm broke')
    expect((await get('/scenes/nope')).status).toBe(404)
    expect(((await get('/world')).value as unknown[]).length).toBe(3)
    const change = {
      action: 'replace',
      scene: 'The Harbour',
      old: 'as the storm broke',
      new: 'as the first storm broke',
    }
    // An agent that only suggests: edit is not its to call, suggest is.
    const edit = await api({
      method: 'POST',
      path: '/tools/edit',
      headers: {},
      body: JSON.stringify(change),
    })
    expect(edit.status).toBe(403)
    expect(JSON.parse(edit.body).error).toContain('Call suggest')
    const suggested = await api({
      method: 'POST',
      path: '/tools/suggest',
      headers: {},
      body: JSON.stringify(change),
    })
    expect(suggested.status).toBe(200)
    expect(JSON.parse(suggested.body).text).toContain('proposal from Cursor')
    expect(await listProposals(await h.book())).toHaveLength(1)
    expect(
      (await api({ method: 'POST', path: '/tools/edit', headers: {}, body: '{' })).status,
    ).toBe(400)
  })
  it('takes a tool whole over REST, reads and writes alike, as before MCP offered it in two', async () => {
    const h = await host()
    const api = restApi(h)
    const post = async (tool: string, args: Record<string, unknown>, on = api) => {
      const a = await on({
        method: 'POST',
        path: `/tools/${tool}`,
        headers: {},
        body: JSON.stringify(args),
      })
      return { status: a.status, value: JSON.parse(a.body) as { text?: string; error?: string } }
    }
    const goals = await post('goals', { action: 'get' })
    expect(goals.status).toBe(200)
    expect(goals.value.text).toContain('words')
    expect((await post('goals', { action: 'set', daily: 900 })).status).toBe(200)
    const ro = restApi({ ...h, readOnly: true })
    expect((await post('goals', { action: 'get' }, ro)).status).toBe(200)
    const refused = await post('goals', { action: 'set', daily: 10 }, ro)
    expect(refused.status).toBe(403)
    expect(refused.value.error).toContain('only read')
  })
})
