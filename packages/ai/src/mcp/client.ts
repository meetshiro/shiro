/**
 * Connectors (plugins spec section 8): Shiro as an MCP client. A connector is an MCP server the
 * chat can use: remote over Streamable HTTP, with OAuth when it asks, or on desktop a local
 * command over stdio. Only what the chat needs is here: initialize, list tools, call a tool, and
 * read a tool's MCP Apps page (`ui://`).
 */

export const MCP_PROTOCOL = '2025-06-18'

export interface McpTool {
  name: string
  title?: string
  description?: string
  inputSchema: Record<string, unknown>
  annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean; title?: string }
  /** MCP Apps: the page that shows this tool's results. */
  ui?: string
}

export interface McpToolResult {
  text: string
  isError: boolean
  /** An MCP Apps page to show with the result. */
  ui?: string
  structured?: unknown
}

type Json = Record<string, unknown>

/** Sends one JSON-RPC message and returns the answer to it, or null for a notification. */
export interface McpTransport {
  request(message: Json): Promise<Json | null>
  close(): void
}

export class McpError extends Error {
  constructor(
    message: string,
    readonly kind: 'auth' | 'network' | 'protocol' = 'protocol',
  ) {
    super(message)
  }
}

// ---------------------------------------------------------------- Streamable HTTP

export interface HttpOptions {
  fetch?: typeof fetch
  /** A bearer token: a key the writer pasted, or one OAuth gave. */
  token?: () => string | undefined | Promise<string | undefined>
  /** Called once on a 401: signs in (OAuth) and returns a new token, or null to give up. */
  onUnauthorized?: (challenge: string | null) => Promise<string | null>
}

/** Reads a JSON answer, or the event with our id in a Server-Sent Events answer. */
async function answerOf(res: Response, id: unknown): Promise<Json | null> {
  const type = res.headers.get('content-type') ?? ''
  const text = await res.text()
  if (!text.trim()) return null
  if (!type.includes('text/event-stream')) return JSON.parse(text) as Json
  for (const block of text.split(/\n\n/)) {
    const data = block
      .split('\n')
      .filter((l) => l.startsWith('data:'))
      .map((l) => l.slice(5).trim())
      .join('\n')
    if (!data) continue
    const msg = JSON.parse(data) as Json
    if (msg.id === id) return msg
  }
  return null
}

export function httpTransport(url: string, o: HttpOptions = {}): McpTransport {
  const doFetch = o.fetch ?? fetch
  let session: string | null = null
  let retried = false
  let fresh: string | null = null
  async function send(message: Json): Promise<Json | null> {
    const token = fresh ?? (await o.token?.())
    const res = await doFetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        'mcp-protocol-version': MCP_PROTOCOL,
        ...(session ? { 'mcp-session-id': session } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(message),
    }).catch((e: Error) => {
      throw new McpError(e.message, 'network')
    })
    if (res.status === 401) {
      if (!o.onUnauthorized || retried) throw new McpError('The server asks to sign in', 'auth')
      retried = true
      const next = await o.onUnauthorized(res.headers.get('www-authenticate'))
      if (!next) throw new McpError('Signing in did not finish', 'auth')
      fresh = next
      return send(message)
    }
    retried = false
    if (!res.ok && res.status !== 202)
      throw new McpError(`The server answered ${res.status}`, 'network')
    session = res.headers.get('mcp-session-id') ?? session
    return 'id' in message ? answerOf(res, message.id) : null
  }
  return {
    request: send,
    close() {
      if (session)
        void doFetch(url, { method: 'DELETE', headers: { 'mcp-session-id': session } }).catch(
          () => {},
        )
    },
  }
}

// ---------------------------------------------------------------- stdio

/** A local process the desktop app started; lines in and out. */
export interface LineIo {
  write(line: string): void
  onLine(cb: (line: string) => void): () => void
  close(): void
}

export function stdioTransport(io: LineIo): McpTransport {
  const waiting = new Map<unknown, (m: Json) => void>()
  const off = io.onLine((line) => {
    let m: Json
    try {
      m = JSON.parse(line) as Json
    } catch {
      return
    }
    const w = waiting.get(m.id)
    if (w && ('result' in m || 'error' in m)) {
      waiting.delete(m.id)
      w(m)
    }
  })
  return {
    request(message) {
      if (!('id' in message)) {
        io.write(JSON.stringify(message))
        return Promise.resolve(null)
      }
      return new Promise((resolve, reject) => {
        const t = setTimeout(() => {
          waiting.delete(message.id)
          reject(new McpError('The connector did not answer in time', 'network'))
        }, 60_000)
        waiting.set(message.id, (m) => {
          clearTimeout(t)
          resolve(m)
        })
        io.write(JSON.stringify(message))
      })
    },
    close() {
      off()
      io.close()
    },
  }
}

// ---------------------------------------------------------------- the client

export class McpClient {
  private next = 1
  private ready: Promise<void> | null = null
  info: { name?: string; version?: string } = {}

  constructor(private t: McpTransport) {}

  private async call<T>(method: string, params: Json = {}): Promise<T> {
    const m = await this.t.request({ jsonrpc: '2.0', id: this.next++, method, params })
    if (!m) throw new McpError(`No answer to ${method}`)
    if (m.error) throw new McpError(String((m.error as Json).message ?? 'The connector failed'))
    return m.result as T
  }

  /** Initializes once; every other call waits for it. */
  connect() {
    this.ready ??= (async () => {
      const r = await this.call<{ serverInfo?: { name?: string; version?: string } }>(
        'initialize',
        {
          protocolVersion: MCP_PROTOCOL,
          capabilities: {
            extensions: {
              'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] },
            },
          },
          clientInfo: { name: 'Shiro', version: '1.0.0' },
        },
      )
      this.info = r.serverInfo ?? {}
      await this.t.request({ jsonrpc: '2.0', method: 'notifications/initialized' })
    })()
    return this.ready
  }

  async tools(): Promise<McpTool[]> {
    await this.connect()
    const out: McpTool[] = []
    let cursor: string | undefined
    for (let page = 0; page < 20; page++) {
      const r = await this.call<{ tools?: Json[]; nextCursor?: string }>(
        'tools/list',
        cursor ? { cursor } : {},
      )
      for (const t of r.tools ?? []) {
        const meta = (t._meta ?? {}) as Json
        const ui = ((meta.ui as Json | undefined)?.resourceUri ?? meta['ui/resourceUri']) as
          string | undefined
        out.push({
          name: String(t.name),
          ...(typeof t.title === 'string' ? { title: t.title } : {}),
          ...(typeof t.description === 'string' ? { description: t.description } : {}),
          inputSchema: (t.inputSchema as Json) ?? { type: 'object' },
          ...(t.annotations ? { annotations: t.annotations as McpTool['annotations'] } : {}),
          ...(typeof ui === 'string' && ui.startsWith('ui://') ? { ui } : {}),
        })
      }
      if (!r.nextCursor) break
      cursor = r.nextCursor
    }
    return out
  }

  async callTool(name: string, args: unknown, ui?: string): Promise<McpToolResult> {
    await this.connect()
    const r = await this.call<{
      content?: { type: string; text?: string }[]
      isError?: boolean
      structuredContent?: unknown
    }>('tools/call', { name, arguments: args ?? {} })
    const text = (r.content ?? [])
      .map((c) => (c.type === 'text' ? (c.text ?? '') : `[${c.type}]`))
      .join('\n')
    return {
      text,
      isError: !!r.isError,
      ...(r.structuredContent !== undefined ? { structured: r.structuredContent } : {}),
      ...(ui ? { ui } : {}),
    }
  }

  /** An MCP Apps page: the HTML of a `ui://` resource. */
  async readUi(uri: string): Promise<string> {
    await this.connect()
    const r = await this.call<{ contents?: { text?: string; mimeType?: string }[] }>(
      'resources/read',
      { uri },
    )
    const page = (r.contents ?? []).find((c) => typeof c.text === 'string')
    if (!page?.text) throw new McpError('The connector sent no page')
    return page.text
  }

  close() {
    this.t.close()
  }
}

// ---------------------------------------------------------------- OAuth

export interface OAuthTokens {
  access: string
  refresh?: string
  /** When the access token ends, in ms since 1970. */
  expires?: number
  client: string
  tokenEndpoint: string
}

/** The hosts a connector may sign in over plain `http:`: a server on the writer's own computer. */
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]'])

/**
 * An address the connector gave for its sign-in, before Shiro fetches it, posts to it or opens
 * it. The connector chooses these, so a hostile one could answer `javascript:` and have the app
 * open it as itself, or send the writer's sign-in somewhere other than a web server. Only
 * `https:` passes, and `http:` on the writer's own computer, where connectors are developed.
 */
export function connectorUrl(address: unknown): URL {
  const refused = () =>
    new McpError('The connector gave a sign-in address Shiro will not open', 'auth')
  if (typeof address !== 'string') throw refused()
  let url: URL
  try {
    url = new URL(address)
  } catch {
    throw refused()
  }
  if (url.protocol === 'https:') return url
  if (url.protocol === 'http:' && LOOPBACK.has(url.hostname)) return url
  throw refused()
}

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')

/**
 * Signs in to a connector with OAuth 2.1 (authorization code with PKCE, and dynamic client
 * registration), as MCP servers ask. `authorize` opens the page and resolves with the code from
 * the redirect.
 */
export async function oauthSignIn(
  serverUrl: string,
  o: {
    redirect: string
    authorize: (url: string, state: string) => Promise<string>
    fetch?: typeof fetch
    challenge?: string | null
  },
): Promise<OAuthTokens> {
  const doFetch = o.fetch ?? fetch
  const base = new URL(serverUrl)
  // Where the authorization server is: the resource's metadata, else the server's own origin.
  let issuer = base.origin
  const hint = /resource_metadata="([^"]+)"/.exec(o.challenge ?? '')?.[1]
  for (const u of [
    hint === undefined ? undefined : connectorUrl(hint).href,
    `${base.origin}/.well-known/oauth-protected-resource${base.pathname}`,
    `${base.origin}/.well-known/oauth-protected-resource`,
  ]) {
    if (!u) continue
    const r = await doFetch(u).catch(() => null)
    if (r?.ok) {
      const meta = (await r.json()) as { authorization_servers?: string[] }
      if (meta.authorization_servers?.[0]) {
        issuer = meta.authorization_servers[0]
        break
      }
    }
  }
  const asMeta = await doFetch(
    `${connectorUrl(issuer).origin}/.well-known/oauth-authorization-server`,
  )
  if (!asMeta.ok) throw new McpError('The connector does not say how to sign in', 'auth')
  const as = (await asMeta.json()) as {
    authorization_endpoint?: unknown
    token_endpoint?: unknown
    registration_endpoint?: unknown
  }
  if (!as.registration_endpoint) throw new McpError('The connector needs a key instead', 'auth')
  // Every address is checked before the first is used, so a refused one opens no page.
  const auth = connectorUrl(as.authorization_endpoint)
  const token = connectorUrl(as.token_endpoint).href
  const registration = connectorUrl(as.registration_endpoint).href
  const reg = await doFetch(registration, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      client_name: 'Shiro',
      redirect_uris: [o.redirect],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    }),
  })
  if (!reg.ok) throw new McpError('The connector refused Shiro as a client', 'auth')
  const client = ((await reg.json()) as { client_id: string }).client_id
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)))
  const challenge = b64url(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))),
  )
  const state = b64url(crypto.getRandomValues(new Uint8Array(16)))
  auth.search = new URLSearchParams({
    response_type: 'code',
    client_id: client,
    redirect_uri: o.redirect,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state,
    resource: serverUrl,
  }).toString()
  const code = await o.authorize(auth.toString(), state)
  return tokenRequest(doFetch, token, client, {
    grant_type: 'authorization_code',
    code,
    redirect_uri: o.redirect,
    code_verifier: verifier,
    client_id: client,
    resource: serverUrl,
  })
}

/** Uses the refresh token for a new access token. */
export async function refreshTokens(
  t: OAuthTokens,
  doFetch: typeof fetch = fetch,
): Promise<OAuthTokens> {
  if (!t.refresh) throw new McpError('Sign in again', 'auth')
  // Tokens kept from before the sign-in checked its addresses are checked here.
  const next = await tokenRequest(doFetch, connectorUrl(t.tokenEndpoint).href, t.client, {
    grant_type: 'refresh_token',
    refresh_token: t.refresh,
    client_id: t.client,
  })
  // A server that does not rotate refresh tokens answers without one: the one in hand stays good.
  return next.refresh ? next : { ...next, refresh: t.refresh }
}

async function tokenRequest(
  doFetch: typeof fetch,
  endpoint: string,
  client: string,
  body: Record<string, string>,
): Promise<OAuthTokens> {
  const r = await doFetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body).toString(),
  })
  if (!r.ok) throw new McpError('Signing in did not finish', 'auth')
  const t = (await r.json()) as {
    access_token: string
    refresh_token?: string
    expires_in?: number
  }
  return {
    access: t.access_token,
    ...(t.refresh_token ? { refresh: t.refresh_token } : {}),
    ...(t.expires_in ? { expires: Date.now() + t.expires_in * 1000 } : {}),
    client,
    tokenEndpoint: endpoint,
  }
}

/** A tool name the model providers accept: letters, digits, `_` and `-`, 64 at most. */
export const toolName = (prefix: string, name: string) =>
  `${prefix}_${name}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64)
