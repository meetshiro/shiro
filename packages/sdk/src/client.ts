import type { OutlineRow, ProjectInfo, Scene } from './types'

/** Where the API answers: Shiro Cloud, or the desktop app's local server. */
export const CLOUD_API = 'https://api.meetshiro.com/v1/api'
export const LOCAL_API = 'http://127.0.0.1:7341/api/v1'

export interface ToolInfo {
  name: string
  description?: string
  inputSchema?: unknown
}

export class ShiroApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

/**
 * A small client for Shiro's HTTP API, for scripts and integrations. The same calls work on
 * cloud projects (a token from Shiro Cloud) and on the project open in the desktop app (a token
 * from Settings, Agents). Writes go through the tools, with the same rules as any agent.
 */
export class ShiroClient {
  private readonly base: string
  private readonly doFetch: typeof fetch

  constructor(private o: { token: string; base?: string; fetch?: typeof fetch }) {
    this.base = (o.base ?? CLOUD_API).replace(/\/+$/, '')
    this.doFetch = o.fetch ?? ((...a) => fetch(...a))
  }

  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await this.doFetch(`${this.base}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${this.o.token}`,
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    })
    const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string }
    if (!res.ok) throw new ShiroApiError(res.status, data.error ?? data.message ?? res.statusText)
    return data as T
  }

  project() {
    return this.call<ProjectInfo>('GET', '/project')
  }
  outline() {
    return this.call<OutlineRow[]>('GET', '/outline')
  }
  world() {
    return this.call<unknown[]>('GET', '/world')
  }
  scene(id: string) {
    return this.call<Scene>('GET', `/scenes/${encodeURIComponent(id)}`)
  }
  tools() {
    return this.call<ToolInfo[]>('GET', '/tools')
  }
  /** Runs one of Shiro's tools; in Manual mode, edits come back as a proposal for the writer. */
  tool(name: string, input: Record<string, unknown> = {}) {
    return this.call<{ text: string }>('POST', `/tools/${encodeURIComponent(name)}`, input)
  }
}
