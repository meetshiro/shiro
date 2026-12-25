// The tools Settings › MCP walks a writer through connecting, and what each one needs pasted.
// On this computer every tool gets the key inside the address (`/mcp/<key>`), which the local
// server accepts, so each one needs one field and never a separate header. On Shiro Cloud the
// address has no key: the tool signs in to Shiro (OAuth) the first time it connects.

import { DEFAULT_API } from '@shiro/core/sync/api'

export const AGENT_TOOLS = [
  'claude-desktop',
  'claude-code',
  'codex',
  'gemini',
  'cursor',
  'vscode',
  'cline',
  'other',
] as const
export type AgentToolId = (typeof AGENT_TOOLS)[number]

/** Product names stay as they are in every language; Other is translated by the page. */
export const TOOL_NAMES: Record<Exclude<AgentToolId, 'other'>, string> = {
  'claude-code': 'Claude Code',
  cursor: 'Cursor',
  codex: 'Codex',
  gemini: 'Gemini',
  'claude-desktop': 'Claude',
  vscode: 'VS Code',
  cline: 'Cline',
}

export const SERVER_NAME = 'shiro'
/** What a writer names Shiro in an app that shows the name, like Claude's connectors. */
export const CONNECTOR_NAME = 'Shiro'
/** Claude's connector page (Customize › Connectors), on the web; the desktop app shows the same. */
export const CLAUDE_CONNECTORS = 'https://claude.ai/customize/connectors'
/** The same page for a Team or Enterprise Owner, who adds a connector for everyone. */
export const CLAUDE_ORG_CONNECTORS = 'https://claude.ai/admin-settings/connectors'

/** Shiro's page in Claude's connectors directory. Its address never changes. */
export const CLAUDE_LISTING = 'https://claude.ai/directory/connectors/shiro'

/** Whether Claude's directory lists this server: only Shiro Cloud's own, not a local or other one. */
export function claudeListed(url: string) {
  return url === cloudMcpUrl(DEFAULT_API)
}

/**
 * Where Add to Claude goes: Shiro's page in Claude's directory, when that lists the server. For
 * any other server, and for an organization's Owner, it is Claude's install link, which opens Add
 * custom connector with the name and address filled in to check and add.
 * https://claude.com/docs/connectors/building/directory-vs-custom
 */
export function claudeAddLink(url: string, org = false) {
  if (!org && claudeListed(url)) return CLAUDE_LISTING
  const q = new URLSearchParams({
    modal: 'add-custom-connector',
    connectorName: CONNECTOR_NAME,
    connectorUrl: url,
  })
  return `${org ? CLAUDE_ORG_CONNECTORS : CLAUDE_CONNECTORS}?${q.toString().replace(/\+/g, '%20')}`
}

export function isAgentTool(id: string | undefined): id is AgentToolId {
  return (AGENT_TOOLS as readonly string[]).includes(id ?? '')
}

export function mcpUrl(port: number, token: string) {
  return `http://127.0.0.1:${port}/mcp/${token}`
}

/** Shiro Cloud's own MCP server, which apps add by its address and sign in to with OAuth. */
export function cloudMcpUrl(base: string) {
  return `${base.replace(/\/+$/, '')}/mcp`
}

export function apiUrl(port: number) {
  return `http://127.0.0.1:${port}/api/v1`
}

/** The key as the page shows it until the writer asks to see it: its start and end. */
export function maskKey(text: string, token: string) {
  if (!token) return text
  return text.split(token).join(`${token.slice(0, 10)}…${token.slice(-4)}`)
}

export function claudeCodeCommand(url: string) {
  return `claude mcp add --transport http --scope user ${SERVER_NAME} ${url}`
}

export function codexCommand(url: string) {
  return `codex mcp add ${SERVER_NAME} --url ${url}`
}

/** Codex signs in to a server that asks for it (Shiro Cloud) with its own command. */
export function codexLogin() {
  return `codex mcp login ${SERVER_NAME}`
}

export function geminiCommand(url: string) {
  return `gemini mcp add --transport http --scope user ${SERVER_NAME} ${url}`
}

/** Cursor's own file for servers in every project, for when the install link can't be used. */
export function cursorConfig(url: string) {
  return JSON.stringify({ mcpServers: { [SERVER_NAME]: { url } } }, null, 2)
}

/** Claude Desktop reaches a server on this computer through the mcp-remote bridge. */
export function claudeDesktopConfig(url: string) {
  return JSON.stringify(
    { mcpServers: { [SERVER_NAME]: { command: 'npx', args: ['-y', 'mcp-remote', url] } } },
    null,
    2,
  )
}

export function vscodeCommand(url: string) {
  return `code --add-mcp '${JSON.stringify({ name: SERVER_NAME, type: 'http', url })}'`
}

/** Cursor's own install link: Cursor opens and asks before adding the server. */
export function cursorInstallLink(url: string) {
  const bytes = new TextEncoder().encode(JSON.stringify({ url }))
  const config = btoa(String.fromCharCode(...bytes))
  return `cursor://anysphere.cursor-deeplink/mcp/install?name=${SERVER_NAME}&config=${encodeURIComponent(config)}`
}

/** VS Code's own install link: VS Code opens and asks before adding the server. */
export function vscodeInstallLink(url: string) {
  return `vscode:mcp/install?${encodeURIComponent(JSON.stringify({ name: SERVER_NAME, type: 'http', url }))}`
}

/** A name not yet in the list: "Cursor", then "Cursor 2", "Cursor 3"… */
export function nextName(name: string, taken: readonly string[]) {
  const names = new Set(taken.map((n) => n.trim().toLowerCase()))
  if (!names.has(name.toLowerCase())) return name
  let i = 2
  while (names.has(`${name} ${i}`.toLowerCase())) i++
  return `${name} ${i}`
}

/** "4 minutes ago", "yesterday", or the date once it is more than a week old. */
export function agoText(
  iso: string,
  now: number,
  o: { locale: string; justNow: string; date: (d: Date) => string },
) {
  const s = Math.round((new Date(iso).getTime() - now) / 1000)
  if (s > -60) return o.justNow
  const rtf = new Intl.RelativeTimeFormat(o.locale, { numeric: 'auto' })
  if (s > -3600) return rtf.format(Math.round(s / 60), 'minute')
  if (s > -86400) return rtf.format(Math.round(s / 3600), 'hour')
  if (s > -7 * 86400) return rtf.format(Math.round(s / 86400), 'day')
  return o.date(new Date(iso))
}

/** Which tool an agent on Shiro Cloud is, from the name it gave when it signed up (OAuth). */
export function cloudToolOf(name: string): AgentToolId {
  const n = name.toLowerCase()
  if (n.includes('claude code')) return 'claude-code'
  if (n.includes('codex')) return 'codex'
  if (n.includes('gemini')) return 'gemini'
  if (n.includes('cursor')) return 'cursor'
  if (/\bcline\b/.test(n)) return 'cline'
  if (n.includes('vs code') || n.includes('vscode') || n.includes('visual studio code'))
    return 'vscode'
  if (n.includes('claude')) return 'claude-desktop'
  return 'other'
}
