import { describe, expect, it, vi } from 'vitest'
import { asksBeforeOpening, bridge, framePage, toolResult } from '../src/components/plugins/frame'

describe('HTML panels', () => {
  it('locks the page down and inlines the plugin’s own files', () => {
    const page = framePage(
      '<html><head><link rel="stylesheet" href="@shiro/sdk/panel.css"><link rel="stylesheet" href="style.css"></head><body><script src="app.js"></script><script src="https://cdn.example.com/x.js"></script></body></html>',
      {
        files: { 'panels/style.css': 'b{color:red}', 'panels/app.js': 'go("</script>")' },
        base: 'panels/graph.html',
        theme: 'dark',
        tokens: { '--shiro-ink': '#111' },
      },
    )
    expect(page).toContain("default-src 'none'")
    expect(page).toContain('--shiro-ink: #111;')
    expect(page).toContain('<style>b{color:red}</style>')
    expect(page).toContain('go("<\\/script>")')
    // Nothing from outside the plugin: the CDN script is dropped.
    expect(page).not.toContain('cdn.example.com')
    expect(page).toContain('<html data-theme="dark"')
  })

  it('puts the policy before anything of the page, wherever the page says its head is', () => {
    const tricks = [
      '<!-- <head> --><html><body><script>fetch("https://example.com/")</script></body></html>',
      '<title><head></title><script>fetch("https://example.com/")</script>',
      '<html><head><title>Graph</title></head><body><script>draw()</script></body></html>',
      '<!doctype html><html lang="en"><body><p>Hi</p><script>draw()</script></body></html>',
    ]
    const start =
      '<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\''
    for (const html of tricks) {
      // First in the page: a browser puts it in the head it makes, in force for all that follows.
      const page = framePage(html, { theme: 'dark', tokens: {} })
      expect(page.startsWith(start), html).toBe(true)
      expect(page.indexOf('<script>fetch') === -1 || page.indexOf('<script>fetch') > 100).toBe(true)
      expect(page.match(/http-equiv="Content-Security-Policy"/g)).toHaveLength(1)
    }
    // The page keeps its own tags, and gets the theme.
    const page = framePage(tricks[3]!, { theme: 'dark', tokens: {} })
    const doc = new DOMParser().parseFromString(page, 'text/html')
    expect(doc.documentElement.getAttribute('data-theme')).toBe('dark')
    expect(doc.documentElement.getAttribute('lang')).toBe('en')
    expect(doc.body.querySelector('p')?.textContent).toBe('Hi')
  })

  it('wraps a fragment in a page', () => {
    const page = framePage('<p>Hi</p>', { theme: 'light', tokens: {} })
    expect(page.startsWith('<!doctype html><html data-theme="light"><head>')).toBe(true)
    expect(page).toContain('<body><p>Hi</p></body>')
  })

  it('answers MCP Apps requests from its frame only', async () => {
    const frame = { postMessage: vi.fn() } as unknown as Window
    const callTool = vi.fn(async () => toolResult({ n: 3 }))
    const initialized = vi.fn()
    const b = bridge(() => frame, { callTool, hostContext: () => ({ theme: 'dark' }), initialized })
    const send = (data: unknown, source: unknown = frame) =>
      window.dispatchEvent(new MessageEvent('message', { data, source: source as Window }))
    send({ jsonrpc: '2.0', id: 1, method: 'ui/initialize', params: {} })
    send({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'count', arguments: {} } })
    send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'x' } }, window)
    send({ jsonrpc: '2.0', method: 'ui/notifications/initialized' })
    send({ jsonrpc: '2.0', id: 4, method: 'sampling/createMessage' })
    await new Promise((r) => setTimeout(r, 0))
    const posted = (frame.postMessage as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[0])
    expect(posted.find((m) => m.id === 1).result.hostContext).toEqual({ theme: 'dark' })
    expect(posted.find((m) => m.id === 2).result.structuredContent).toEqual({ n: 3 })
    expect(posted.find((m) => m.id === 4).error.code).toBe(-32601)
    expect(callTool).toHaveBeenCalledTimes(1)
    expect(initialized).toHaveBeenCalled()
    b.close()
  })

  it('asks the writer before a panel’s link opens, unless the page is one of Shiro’s', () => {
    expect(asksBeforeOpening('https://meetshiro.com/help')).toBe(false)
    expect(asksBeforeOpening('https://docs.meetshiro.com/plugins')).toBe(false)
    // The address could carry text of the book out: the writer sees it first.
    expect(asksBeforeOpening('https://example.com/?q=the+first+chapter')).toBe(true)
    expect(asksBeforeOpening('http://meetshiro.com/help')).toBe(true)
    expect(asksBeforeOpening('https://meetshiro.com.example.com/')).toBe(true)
    expect(asksBeforeOpening('https://example.com/?meetshiro.com')).toBe(true)
    expect(asksBeforeOpening('not an address')).toBe(true)
  })
})
