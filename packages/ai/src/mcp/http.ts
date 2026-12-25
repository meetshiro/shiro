import { createMcpHandler } from '@modelcontextprotocol/server'
import { spellingOf, worldJson, typeOf } from '@shiro/core'
import { isHidden, outline, readFor, visibleEntries } from '../agent/book'
import { READ_ACTIONS, readsOnly } from './meta'
import { createShiroMcp, suggestingRefuses, type McpHost } from './server'

/** One HTTP request, as the desktop app's local server forwards it (the token already checked). */
export interface HttpExchange {
  method: string
  path: string
  headers: Record<string, string>
  body: string
}

export interface HttpAnswer {
  status: number
  contentType: string
  body: string
}

const json = (status: number, value: unknown): HttpAnswer => ({
  status,
  contentType: 'application/json',
  body: JSON.stringify(value),
})

/** Shiro over MCP's Streamable HTTP transport, one fresh server per request. */
export function mcpHttp(
  host: McpHost,
  version = '0.0.0',
): (x: HttpExchange) => Promise<HttpAnswer> {
  const handler = createMcpHandler(() => createShiroMcp(host, version), { responseMode: 'json' })
  return async (x) => {
    const res = await handler.fetch(
      new Request(`http://127.0.0.1${x.path}`, {
        method: x.method,
        headers: x.headers,
        ...(x.method === 'GET' || x.method === 'HEAD' ? {} : { body: x.body }),
      }),
    )
    return {
      status: res.status,
      contentType: res.headers.get('content-type') ?? 'application/json',
      body: await res.text(),
    }
  }
}

/** A JSON body from either answer shape: plain JSON, or one Server-Sent Event. */
function payload(a: HttpAnswer): unknown {
  const text = a.contentType.includes('text/event-stream')
    ? a.body
        .split('\n')
        .filter((l) => l.startsWith('data:'))
        .map((l) => l.slice(5).trim())
        .pop()
    : a.body
  return text ? JSON.parse(text) : null
}

/**
 * The local HTTP API (spec section 13): plain JSON for scripts. Reads come straight from the
 * project; `POST /tools/<name>` runs any MCP tool with the same rules (locks, and only the tools
 * an agent is offered), so the API can never do more than an agent can.
 */
export function restApi(
  host: McpHost,
  version = '0.0.0',
): (x: HttpExchange) => Promise<HttpAnswer> {
  const mcp = mcpHttp(host, version)
  let next = 1
  let offered: Promise<Set<string>> | null = null
  const rpc = async (method: string, params: unknown) => {
    const a = await mcp({
      method: 'POST',
      path: '/mcp',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        'mcp-protocol-version': '2025-06-18',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: next++, method, params }),
    })
    return payload(a) as { result?: unknown; error?: { message: string } } | null
  }
  return async (x) => {
    const path = x.path.split('?')[0]!.replace(/\/+$/, '') || '/'
    try {
      if (x.method === 'GET' && path === '/tools') {
        const r = (await rpc('tools/list', {}))?.result as { tools?: unknown[] } | undefined
        return json(200, r?.tools ?? [])
      }
      if (x.method === 'GET') {
        const b = await host.book()
        const v = b.vault
        if (path === '/project')
          return json(200, {
            id: v.project.id,
            title: v.project.title,
            type: typeOf(v.project),
            language: v.project.language,
            spelling: spellingOf(v.project),
            words: v.words,
            scenes: v.scenes().length,
          })
        if (path === '/outline') return json(200, outline(b))
        // Entries kept from Shiro, or from a later book, stay out, as in Shiro's own reads.
        if (path === '/world')
          return json(200, b.world ? JSON.parse(worldJson(b.world, visibleEntries(b))) : [])
        const scene = /^\/scenes\/([^/]+)$/.exec(path)
        if (scene) {
          const id = decodeURIComponent(scene[1]!)
          if (!v.node(id)) return json(404, { error: 'No such scene' })
          // A scene or note hidden from Shiro is the writer's alone: not its title, path or
          // details either, as the outline shows it.
          if (isHidden(b, id)) return json(200, { id, hidden: true, body: '' })
          const d = await v.readScene(id)
          return json(200, {
            id: d.id,
            title: d.title,
            path: d.path,
            meta: d.data,
            body: await readFor(b, id),
          })
        }
      }
      if (x.method === 'POST' && path === '/plugins/dev') {
        if (!host.devPlugin) return json(404, { error: 'This app does not load plugins' })
        let pkg: unknown
        try {
          pkg = JSON.parse(x.body)
        } catch {
          return json(400, { error: 'The body must be JSON' })
        }
        // Only the writer installs it, in Shiro's own dialog: this answers what became of it.
        let a
        try {
          a = await host.devPlugin(pkg)
        } catch (e) {
          return json(400, { error: (e as Error).message })
        }
        if (a.status === 'loaded') return json(200, { loaded: a.name })
        if (a.status === 'waiting')
          return json(202, {
            waiting: a.name,
            message: `Waiting for the writer to approve ${a.name} in Shiro. Nothing of it runs until they install it.`,
          })
        if (a.status === 'cancelled')
          return json(403, {
            error: `The writer did not install ${a.name}. Nothing was installed.`,
          })
        return json(409, {
          error: `Shiro is already asking the writer about another plugin. Send ${a.name} again once they answer.`,
        })
      }
      const tool = /^\/tools\/([a-z_]+)$/.exec(path)
      if (x.method === 'POST' && tool) {
        let args: unknown = {}
        try {
          args = x.body ? JSON.parse(x.body) : {}
        } catch {
          return json(400, { error: 'The body must be JSON' })
        }
        // REST takes a tool whole, as it always has: a reading action goes to its reading half
        // where MCP offers the tool in two (`<name>_read`, server.ts).
        const input = (args && typeof args === 'object' ? args : {}) as Record<string, unknown>
        let name = tool[1]!
        if (name in READ_ACTIONS && READ_ACTIONS[name] !== 'all' && readsOnly(name, input)) {
          offered ??= rpc('tools/list', {}).then(
            (l) =>
              new Set(
                ((l?.result as { tools?: { name: string }[] })?.tools ?? []).map((t) => t.name),
              ),
          )
          if ((await offered).has(`${name}_read`)) name = `${name}_read`
        } else if (host.readOnly && !readsOnly(name, input))
          return json(403, { error: 'This connection can only read.' })
        // An agent that only suggests has no tool that changes the book: it calls suggest.
        const refused = suggestingRefuses(host, name, input)
        if (refused) return json(403, { error: refused })
        const r = await rpc('tools/call', { name, arguments: args })
        if (r?.error) return json(400, { error: r.error.message })
        const res = r?.result as { content?: { type: string; text?: string }[]; isError?: boolean }
        const text = (res?.content ?? []).map((c) => c.text ?? '').join('\n')
        return json(res?.isError ? 400 : 200, { text, ...(res?.isError ? { error: text } : {}) })
      }
      return json(404, { error: 'Not found' })
    } catch (e) {
      return json(500, { error: (e as Error).message })
    }
  }
}
