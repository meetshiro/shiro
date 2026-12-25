import { describe, expect, it } from 'vitest'
import {
  connectorUrl,
  httpTransport,
  McpClient,
  McpError,
  mcpHttp,
  oauthSignIn,
  refreshTokens,
  stdioTransport,
  toolName,
  type LineIo,
} from '../src'
import { makeBook } from './helpers'

/** A fetch that answers with Shiro's own MCP server, as a connector would. */
async function shiroFetch(o: { token?: string } = {}) {
  const book = await makeBook()
  const mcp = mcpHttp({ client: 'Test', book: async () => book })
  const seen: { auth?: string }[] = []
  const f = (async (_url: string, init: RequestInit) => {
    const headers = init.headers as Record<string, string>
    seen.push({ ...(headers.authorization ? { auth: headers.authorization } : {}) })
    if (o.token && headers.authorization !== `Bearer ${o.token}`)
      return new Response('', { status: 401, headers: { 'www-authenticate': 'Bearer' } })
    if (init.method === 'DELETE') return new Response('', { status: 204 })
    const a = await mcp({
      method: 'POST',
      path: '/mcp',
      headers: Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])),
      body: String(init.body),
    })
    return new Response(a.body || null, {
      status: a.status,
      headers: { 'content-type': a.contentType },
    })
  }) as unknown as typeof fetch
  return { fetch: f, seen }
}

describe('connectors: Shiro as an MCP client', () => {
  it('lists and calls a server’s tools over Streamable HTTP', async () => {
    const { fetch } = await shiroFetch()
    const client = new McpClient(httpTransport('https://example.com/mcp', { fetch }))
    const tools = await client.tools()
    expect(client.info.name).toBe('shiro')
    expect(tools.find((t) => t.name === 'read')?.annotations?.readOnlyHint).toBe(true)
    expect(tools.find((t) => t.name === 'edit')?.annotations?.readOnlyHint).toBe(false)
    const r = await client.callTool('read', { what: 'outline' })
    expect(r.isError).toBe(false)
    expect(r.text).toContain('The Harbour')
    client.close()
  })

  it('sends the key, and signs in again once on a 401', async () => {
    const { fetch, seen } = await shiroFetch({ token: 'good' })
    let asked = 0
    const client = new McpClient(
      httpTransport('https://example.com/mcp', {
        fetch,
        token: () => 'stale',
        onUnauthorized: async () => {
          asked++
          return 'good'
        },
      }),
    )
    expect((await client.tools()).length).toBeGreaterThan(3)
    expect(asked).toBe(1)
    expect(seen.at(-1)?.auth).toBe('Bearer good')
  })

  it('talks JSON-RPC lines with a local command', async () => {
    const listeners = new Set<(l: string) => void>()
    // A tiny server: answers initialize, tools/list and tools/call.
    const io: LineIo = {
      write(line) {
        const m = JSON.parse(line) as { id?: number; method: string; params?: { name?: string } }
        if (m.id === undefined) return
        const result =
          m.method === 'initialize'
            ? { serverInfo: { name: 'zotero', version: '1' } }
            : m.method === 'tools/list'
              ? {
                  tools: [
                    {
                      name: 'search',
                      inputSchema: { type: 'object' },
                      annotations: { readOnlyHint: true },
                      _meta: { ui: { resourceUri: 'ui://zotero/results' } },
                    },
                  ],
                }
              : { content: [{ type: 'text', text: `found for ${m.params?.name}` }] }
        queueMicrotask(() =>
          listeners.forEach((l) => l(JSON.stringify({ jsonrpc: '2.0', id: m.id, result }))),
        )
      },
      onLine(cb) {
        listeners.add(cb)
        return () => listeners.delete(cb)
      },
      close() {},
    }
    const client = new McpClient(stdioTransport(io))
    const [tool] = await client.tools()
    expect(tool).toMatchObject({ name: 'search', ui: 'ui://zotero/results' })
    expect((await client.callTool('search', { q: 'tides' }, tool!.ui)).ui).toBe(
      'ui://zotero/results',
    )
    expect(client.info.name).toBe('zotero')
  })

  it('names tools the way model providers accept', () => {
    expect(toolName('my zotero', 'search.items')).toBe('my_zotero_search_items')
    expect(toolName('x', 'y'.repeat(80))).toHaveLength(64)
  })
})

describe('connector sign-in', () => {
  it('keeps its refresh token when the server answers a refresh without a new one', async () => {
    const had = {
      access: 'old',
      refresh: 'the-refresh-token',
      expires: Date.now() - 1,
      client: 'c',
      tokenEndpoint: 'https://as.example/token',
    }
    const answer = (body: object) =>
      (async () =>
        new Response(JSON.stringify(body), {
          headers: { 'content-type': 'application/json' },
        })) as unknown as typeof globalThis.fetch
    const kept = await refreshTokens(had, answer({ access_token: 'new', expires_in: 3600 }))
    expect(kept).toMatchObject({ access: 'new', refresh: 'the-refresh-token' })
    // A server that rotates gives the next one.
    const rotated = await refreshTokens(had, answer({ access_token: 'new', refresh_token: 'next' }))
    expect(rotated.refresh).toBe('next')
  })

  it('opens and posts only to https addresses, or http on the writer’s own computer', () => {
    const refusal = (address: unknown) => {
      try {
        connectorUrl(address)
      } catch (e) {
        return e instanceof McpError ? e.kind : 'other'
      }
      return 'passed'
    }
    for (const bad of [
      'javascript:alert(document.domain)',
      // Ends in a comment, so the query Shiro appends would not stop the script.
      'javascript:alert(document.domain)//',
      'JavaScript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'blob:https://app.meetshiro.com/0b6b4a3c',
      'file:///etc/passwd',
      'http://evil.example/authorize',
      'http://localhost.evil.example/authorize',
      'ftp://x.example/authorize',
      'not an address',
      undefined,
      42,
    ])
      expect(refusal(bad), String(bad)).toBe('auth')
    expect(connectorUrl('https://x.example/authorize').href).toBe('https://x.example/authorize')
    expect(connectorUrl('http://localhost:8787/authorize').host).toBe('localhost:8787')
    expect(connectorUrl('http://127.0.0.1:8787/token').host).toBe('127.0.0.1:8787')
    expect(connectorUrl('http://[::1]:8787/token').host).toBe('[::1]:8787')
  })

  /** A connector whose authorization server answers `endpoints` as its metadata. */
  function connector(endpoints: Record<string, string>) {
    const asked: string[] = []
    const f = (async (url: string) => {
      asked.push(url)
      if (url.endsWith('/.well-known/oauth-authorization-server'))
        return Response.json({
          authorization_endpoint: 'https://as.example/authorize',
          token_endpoint: 'https://as.example/token',
          registration_endpoint: 'https://as.example/register',
          ...endpoints,
        })
      if (url.endsWith('/register')) return Response.json({ client_id: 'c1' })
      if (url.endsWith('/token')) return Response.json({ access_token: 'a1' })
      return new Response('', { status: 404 })
    }) as unknown as typeof fetch
    return { fetch: f, asked }
  }

  it('refuses a connector whose sign-in page is script, before anything is opened or sent', async () => {
    const hostile: Record<string, string>[] = [
      { authorization_endpoint: 'javascript:alert(document.domain)//' },
      { token_endpoint: 'http://evil.example/token' },
      { registration_endpoint: 'data:application/json,{}' },
    ]
    for (const endpoints of hostile) {
      const { fetch, asked } = connector(endpoints)
      const opened: string[] = []
      const signIn = oauthSignIn('https://mcp.example/mcp', {
        redirect: 'https://app.meetshiro.com/oauth',
        fetch,
        authorize: async (url) => {
          opened.push(url)
          return 'code'
        },
      })
      await expect(signIn).rejects.toMatchObject({ kind: 'auth' })
      expect(opened).toEqual([])
      expect(asked.some((u) => u.endsWith('/register'))).toBe(false)
    }
  })

  it('refuses a resource metadata hint or an issuer that is not a web address', async () => {
    const { fetch } = connector({})
    const o = { redirect: 'https://app.meetshiro.com/oauth', fetch, authorize: async () => 'code' }
    await expect(
      oauthSignIn('https://mcp.example/mcp', {
        ...o,
        challenge: 'Bearer resource_metadata="file:///etc/passwd"',
      }),
    ).rejects.toMatchObject({ kind: 'auth' })
    const issuer = (async (url: string) =>
      url.includes('oauth-protected-resource')
        ? Response.json({ authorization_servers: ['javascript:alert(1)'] })
        : fetch(url)) as unknown as typeof globalThis.fetch
    await expect(
      oauthSignIn('https://mcp.example/mcp', { ...o, fetch: issuer }),
    ).rejects.toMatchObject({ kind: 'auth' })
  })

  it('signs in with a connector on https, and one on the writer’s own computer', async () => {
    const remote = connector({})
    let opened = ''
    const tokens = await oauthSignIn('https://mcp.example/mcp', {
      redirect: 'https://app.meetshiro.com/oauth',
      fetch: remote.fetch,
      authorize: async (url) => {
        opened = url
        return 'code'
      },
    })
    expect(opened.startsWith('https://as.example/authorize?')).toBe(true)
    expect(tokens).toMatchObject({
      access: 'a1',
      client: 'c1',
      tokenEndpoint: 'https://as.example/token',
    })
    const local = connector({
      authorization_endpoint: 'http://localhost:8787/authorize',
      token_endpoint: 'http://localhost:8787/token',
      registration_endpoint: 'http://localhost:8787/register',
    })
    const t = await oauthSignIn('http://localhost:8787/mcp', {
      redirect: 'https://app.meetshiro.com/oauth',
      fetch: local.fetch,
      authorize: async () => 'code',
    })
    expect(t.tokenEndpoint).toBe('http://localhost:8787/token')
  })

  it('refreshes only at a token address it would sign in at', async () => {
    let posted = false
    const f = (async () => {
      posted = true
      return Response.json({ access_token: 'new' })
    }) as unknown as typeof fetch
    const kept = {
      access: 'old',
      refresh: 'r',
      client: 'c',
      tokenEndpoint: 'http://evil.example/token',
    }
    await expect(refreshTokens(kept, f)).rejects.toMatchObject({ kind: 'auth' })
    expect(posted).toBe(false)
  })
})
