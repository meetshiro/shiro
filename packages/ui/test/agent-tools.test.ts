import { describe, expect, it } from 'vitest'
import { MemoryLocalApi } from '../src/backend/memory'
import {
  claudeAddLink,
  claudeCodeCommand,
  claudeDesktopConfig,
  claudeListed,
  cloudMcpUrl,
  cloudToolOf,
  codexCommand,
  cursorConfig,
  cursorInstallLink,
  maskKey,
  mcpUrl,
  nextName,
  vscodeCommand,
  vscodeInstallLink,
} from '../src/components/settings/agentTools'

const key = `shiro_${'ab'.repeat(32)}`
const url = mcpUrl(7341, key)

describe('connecting a tool in Settings › Agents', () => {
  it('puts the key in the address, so every tool takes one field', () => {
    expect(url).toBe(`http://127.0.0.1:7341/mcp/${key}`)
    expect(claudeCodeCommand(url)).toBe(`claude mcp add --transport http --scope user shiro ${url}`)
    expect(codexCommand(url)).toBe(`codex mcp add shiro --url ${url}`)
    expect(JSON.parse(claudeDesktopConfig(url))).toEqual({
      mcpServers: { shiro: { command: 'npx', args: ['-y', 'mcp-remote', url] } },
    })
    expect(JSON.parse(cursorConfig(url))).toEqual({ mcpServers: { shiro: { url } } })
    expect(vscodeCommand(url)).toBe(
      `code --add-mcp '{"name":"shiro","type":"http","url":"${url}"}'`,
    )
  })

  it('opens Shiro’s page in Claude’s directory for Shiro Cloud’s own server', () => {
    const cloud = cloudMcpUrl('https://api.meetshiro.com/')
    expect(claudeListed(cloud)).toBe(true)
    expect(claudeAddLink(cloud)).toBe('https://claude.ai/directory/connectors/shiro')
  })

  it('opens Claude’s Add custom connector filled in for any other server', () => {
    const own = cloudMcpUrl('http://localhost:8787')
    expect(claudeListed(own)).toBe(false)
    expect(claudeAddLink(own)).toBe(
      'https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Shiro&connectorUrl=http%3A%2F%2Flocalhost%3A8787%2Fmcp',
    )
    expect(claudeListed('https://api.meetshiro.com.example.com/mcp')).toBe(false)
  })

  it('opens Add custom connector filled in for an organization, whatever the server', () => {
    for (const base of ['https://api.meetshiro.com', 'http://localhost:8787']) {
      const org = new URL(claudeAddLink(cloudMcpUrl(base), true))
      expect(org.origin + org.pathname).toBe('https://claude.ai/admin-settings/connectors')
      expect(org.searchParams.get('modal')).toBe('add-custom-connector')
      expect(org.searchParams.get('connectorName')).toBe('Shiro')
      expect(org.searchParams.get('connectorUrl')).toBe(cloudMcpUrl(base))
    }
  })

  it('builds the install links Cursor and VS Code read', () => {
    const cursor = new URL(cursorInstallLink(url))
    expect(cursor.protocol).toBe('cursor:')
    expect(cursor.searchParams.get('name')).toBe('shiro')
    expect(JSON.parse(atob(cursor.searchParams.get('config')!))).toEqual({ url })
    const vscode = vscodeInstallLink(url)
    expect(vscode.startsWith('vscode:mcp/install?')).toBe(true)
    expect(JSON.parse(decodeURIComponent(vscode.split('?')[1]!))).toEqual({
      name: 'shiro',
      type: 'http',
      url,
    })
  })

  it('gives Shiro Cloud’s address for a custom connector, with no key in it', () => {
    expect(cloudMcpUrl('https://api.meetshiro.com')).toBe('https://api.meetshiro.com/mcp')
    expect(cloudMcpUrl('http://localhost:8787/')).toBe('http://localhost:8787/mcp')
  })

  it('shows the key as its start and end until asked', () => {
    expect(maskKey(codexCommand(url), key)).toBe(
      'codex mcp add shiro --url http://127.0.0.1:7341/mcp/shiro_abab…abab',
    )
  })

  it('knows Cline by the name it signs up with, apart from Claude', () => {
    expect(cloudToolOf('Cline')).toBe('cline')
    expect(cloudToolOf('Cline CLI')).toBe('cline')
    expect(cloudToolOf('Claude Code')).toBe('claude-code')
    expect(cloudToolOf('Declined agent')).toBe('other')
  })

  it('names a second connection to the same tool apart', () => {
    expect(nextName('Cursor', ['Claude Code'])).toBe('Cursor')
    expect(nextName('Cursor', ['cursor', 'Cursor 2'])).toBe('Cursor 3')
  })

  it('notes when a client last called, and starts over with a new key', async () => {
    const api = new MemoryLocalApi()
    await api.set(true)
    await api.serve(async () => ({ status: 200, contentType: 'application/json', body: '{}' }))
    const { token, state } = await api.addClient('Cursor', 'cursor')
    const id = state.clients[0]!.id
    expect(state.clients[0]).toMatchObject({ tool: 'cursor' })
    expect(state.clients[0]!.lastUsedAt).toBeUndefined()
    const req = { kind: 'mcp' as const, method: 'POST', path: '/mcp', headers: {}, body: '' }
    expect((await api.request(token, req)).status).toBe(200)
    expect((await api.get()).clients[0]!.lastUsedAt).toBeTruthy()

    const fresh = await api.newKey(id)
    expect(fresh.state.clients[0]!.lastUsedAt).toBeUndefined()
    expect((await api.request(token, req)).status).toBe(401)
    expect((await api.request(fresh.token, req)).status).toBe(200)

    const renamed = await api.updateClient(id, { name: '  Cursor on the laptop ' })
    expect(renamed.clients[0]!.name).toBe('Cursor on the laptop')
  })
})
