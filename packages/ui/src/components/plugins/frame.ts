import { PANEL_CSP, PANEL_CSS, PANEL_TOKENS } from '@shiro/sdk'

/**
 * HTML panels and MCP Apps pages (plugins spec sections 7.2 and 8): the page runs in an
 * `<iframe sandbox="allow-scripts">` with no network, and talks to Shiro with JSON-RPC 2.0 over
 * postMessage, as MCP Apps hosts do.
 */

/** The tokens' current values, by `--shiro-*` name. */
export function tokenMap(el: Element = document.documentElement): Record<string, string> {
  const style = getComputedStyle(el)
  const out: Record<string, string> = {}
  for (const t of PANEL_TOKENS) {
    const v = style.getPropertyValue(`--${t}`).trim()
    if (v) out[`--shiro-${t}`] = v
  }
  return out
}

const css = (vars: Record<string, string>) =>
  Object.entries(vars)
    .map(([k, v]) => `${k}: ${v};`)
    .join(' ')

/** Applies new tokens and the theme when Shiro's change, without reloading the page. */
const LIVE_TOKENS = `<script>addEventListener('message',function(e){var m=e.data;if(e.source!==parent||!m||m.method!=='ui/notifications/host-context-changed'||!m.params)return;var v=m.params.styles&&m.params.styles.variables;if(v)for(var k in v)document.documentElement.style.setProperty(k,v[k]);if(m.params.theme)document.documentElement.dataset.theme=m.params.theme})</script>`

const escapeAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
const safeInline = (s: string) => s.replace(/<\/(script|style)/gi, '<\\/$1')

/**
 * The page as the frame loads it: the security policy and the tokens first, and the plugin's own
 * scripts and stylesheets (relative `src` and `href`) inlined from its files.
 */
export function framePage(
  html: string,
  o: {
    files?: Record<string, string>
    base?: string
    theme: string
    tokens: Record<string, string>
  },
): string {
  const resolve = (ref: string) => {
    if (/^[a-z]+:|^\/\//i.test(ref)) return undefined
    const parts = [...(o.base ? o.base.split('/').slice(0, -1) : []), ...ref.split('/')]
    const out: string[] = []
    for (const p of parts) {
      if (p === '..') out.pop()
      else if (p && p !== '.') out.push(p)
    }
    return o.files?.[out.join('/')]
  }
  let page = html
    .replace(
      /<script\b([^>]*?)\bsrc=["']([^"']+)["']([^>]*)>\s*<\/script>/gi,
      (all, a: string, src: string, b: string) => {
        const code = resolve(src)
        return code === undefined ? '' : `<script${a}${b}>${safeInline(code)}</script>`
      },
    )
    .replace(/<link\b[^>]*rel=["']stylesheet["'][^>]*>/gi, (tag) => {
      const href = /href=["']([^"']+)["']/i.exec(tag)?.[1]
      if (href === '@shiro/sdk/panel.css') return ''
      const css = href ? resolve(href) : undefined
      return css === undefined ? '' : `<style>${safeInline(css)}</style>`
    })
  const policy = `<meta http-equiv="Content-Security-Policy" content="${escapeAttr(PANEL_CSP)}">`
  const head = `<meta name="color-scheme" content="light dark"><style>:root { ${css(o.tokens)} } ${PANEL_CSS}</style>${LIVE_TOKENS}`
  // A page without tags of its own is wrapped whole: the policy comes before anything of it.
  if (!/<head[^>]*>/i.test(page) && !/<html[^>]*>/i.test(page))
    return `<!doctype html><html data-theme="${escapeAttr(o.theme)}"><head>${policy}${head}</head><body>${page}</body></html>`
  if (/<head[^>]*>/i.test(page)) page = page.replace(/<head[^>]*>/i, (h) => `${h}${head}`)
  else page = page.replace(/<html[^>]*>/i, (h) => `${h}<head>${head}</head>`)
  page = page.replace(/<html\b/i, `<html data-theme="${escapeAttr(o.theme)}"`)
  // The policy is the first thing of the page, not placed where a `<head>` is found: that text
  // can be inside a comment or a title, and the page would then have no policy at all.
  return `<!doctype html>${policy}${page}`
}

type Json = Record<string, unknown>

/**
 * Whether the writer is asked before a link from a panel opens in their browser. A panel has no
 * network of its own; the address of a page it asks to open could carry text out of the book.
 * Shiro's own pages open at once.
 */
export function asksBeforeOpening(url: string): boolean {
  try {
    const u = new URL(url)
    const shiro = u.hostname === 'meetshiro.com' || u.hostname.endsWith('.meetshiro.com')
    return !(u.protocol === 'https:' && shiro)
  } catch {
    return true
  }
}

export interface FrameHost {
  /** The page called one of its tools. Returns an MCP CallToolResult. */
  callTool(name: string, args: unknown): Promise<Json>
  openLink?(url: string): void
  /** The page asked for its height. */
  resize?(height: number): void
  hostContext(): Json
  /** The page finished `ui/initialize`: ready for tool input and results. */
  initialized?(): void
}

/** Answers the page's JSON-RPC requests and returns a sender for notifications. */
export function bridge(frame: () => Window | null, host: FrameHost) {
  const post = (m: Json) => frame()?.postMessage({ jsonrpc: '2.0', ...m }, '*')
  async function answer(m: Json) {
    const id = m.id
    const params = (m.params ?? {}) as Json
    try {
      let result: unknown
      switch (m.method) {
        case 'ui/initialize':
          result = {
            protocolVersion: (params.protocolVersion as string | undefined) ?? '2025-06-18',
            hostInfo: { name: 'Shiro', version: '1.0.0' },
            hostCapabilities: { openLinks: {}, serverTools: {} },
            hostContext: host.hostContext(),
          }
          break
        case 'tools/call':
          result = await host.callTool(String(params.name ?? ''), params.arguments ?? {})
          break
        case 'ui/open-link':
          if (typeof params.url === 'string' && /^https?:\/\//.test(params.url))
            host.openLink?.(params.url)
          result = {}
          break
        case 'ping':
          result = {}
          break
        case 'ui/notifications/size-changed':
          if (typeof params.height === 'number') host.resize?.(params.height)
          return
        case 'ui/notifications/initialized':
          host.initialized?.()
          return
        default:
          if (id === undefined) return
          post({
            id,
            error: { code: -32601, message: `Shiro does not support ${String(m.method)}` },
          })
          return
      }
      if (id !== undefined) post({ id, result })
    } catch (e) {
      if (id !== undefined) post({ id, error: { code: -32000, message: (e as Error).message } })
    }
  }
  const onMessage = (e: MessageEvent) => {
    if (!frame() || e.source !== frame()) return
    const m = e.data as Json | null
    if (!m || m.jsonrpc !== '2.0' || typeof m.method !== 'string') return
    void answer(m)
  }
  window.addEventListener('message', onMessage)
  return {
    notify: (method: string, params: unknown) => post({ method, params }),
    close: () => window.removeEventListener('message', onMessage),
  }
}

/** A tool's answer as MCP Apps expects it. */
export function toolResult(value: unknown): Json {
  const text = typeof value === 'string' ? value : JSON.stringify(value ?? null)
  return {
    content: [{ type: 'text', text }],
    ...(value !== null && typeof value === 'object' ? { structuredContent: value } : {}),
  }
}
