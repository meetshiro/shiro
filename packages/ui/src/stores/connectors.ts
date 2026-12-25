import {
  httpTransport,
  McpClient,
  McpError,
  oauthSignIn,
  refreshTokens,
  stdioTransport,
  toolName,
  type ExtraTool,
  type McpTool,
  type OAuthTokens,
} from '@shiro/ai'
import type { ConnectorContribution } from '@shiro/sdk'
import { defineStore } from 'pinia'
import { computed, markRaw, ref, shallowRef } from 'vue'
import { useBackend } from '../backend/types'
import { isSecretLocked, onSecretsUnlocked, requestSecretAccess } from '../secrets/gate'
import { usePluginsStore } from './plugins'
import { useShiroStore } from './shiro'
import { useWorkspaceStore } from './workspace'

const KEY = 'shiro.connectors'
/** The page the sign-in popup comes back to: the app itself, which hands the code over. */
export const OAUTH_CHANNEL = 'shiro.oauth'

export type ConnectorAuth = 'none' | 'token' | 'oauth'

/** An MCP server the chat can use (plugins spec section 8). Keys and tokens are in secrets. */
export interface Connector {
  id: string
  name: string
  /** A remote server over Streamable HTTP, or on desktop a local command over stdio. */
  url?: string
  command?: string
  args?: string[]
  auth: ConnectorAuth
  /** The plugin that brought this definition, when one did. */
  plugin?: string
  /** Projects it is on in: off everywhere until turned on (spec section 8). */
  onIn: string[]
  addedAt: string
}

export interface ConnectorState {
  /** `locked`: its token is in a keychain not opened yet; never signed out for it. */
  status: 'idle' | 'connecting' | 'ready' | 'signin' | 'locked' | 'error'
  tools: McpTool[]
  error?: string
}

/** A tool waiting for the writer's yes. */
export interface Consent {
  tool: ExtraTool
  input: unknown
  /** Asked every time: a destructive tool. */
  each: boolean
  answer(yes: boolean): void
}

function load(): Connector[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]') as Connector[]
    return Array.isArray(raw) ? raw.filter((c) => c && c.id && (c.url || c.command)) : []
  } catch {
    return []
  }
}

/** The hosts a connector reaches, for its row: the network warning in spec section 8. */
export function hostOf(c: Pick<Connector, 'url' | 'command'>): string {
  if (c.url) {
    try {
      return new URL(c.url).host
    } catch {
      return c.url
    }
  }
  return c.command ?? ''
}

/**
 * Connectors ready to add in one click, so a writer who has never heard of MCP sees what the page
 * is for. Their copy (title, what it does, a prompt to try) is under `settings.connectors.presets`.
 * Only servers whose address or command is known and stable belong here.
 */
export interface ConnectorPreset {
  id: 'zotero' | 'notion' | 'readwise' | 'dropbox' | 'folder'
  url?: string
  command?: string
  args?: string[]
  auth: ConnectorAuth
  /** The writer names a folder, passed as the last argument: one connector per folder. */
  folder?: boolean
  /** What a local command needs on the computer, with where to get it, for its first step. */
  needs?: { tool: string; url: string }
  /** It has a line of its own among its steps (`settings.connectors.presets.<id>.note`). */
  note?: boolean
}

const UV = { tool: 'uv', url: 'https://docs.astral.sh/uv/getting-started/installation/' }
const NODE = { tool: 'Node.js', url: 'https://nodejs.org/en/download' }

export const CONNECTOR_PRESETS: readonly ConnectorPreset[] = [
  { id: 'zotero', command: 'uvx', args: ['zotero-mcp'], auth: 'none', needs: UV, note: true },
  { id: 'notion', url: 'https://mcp.notion.com/mcp', auth: 'oauth' },
  { id: 'readwise', url: 'https://mcp2.readwise.io/mcp', auth: 'oauth' },
  // In beta at Dropbox. Unrelated to backups, which only write to a folder the writer picks.
  { id: 'dropbox', url: 'https://mcp.dropbox.com/mcp', auth: 'oauth', note: true },
  {
    id: 'folder',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-filesystem'],
    auth: 'none',
    folder: true,
    needs: NODE,
    note: true,
  },
]

const PRESET_PREFIX = 'preset/'

/**
 * The preset a connector is, for its row's logo and the prompt it suggests: the one it was added
 * from, or the one whose server it runs when a plugin brought it (Zotero). A folder preset is only
 * known by its id, since its command ends with the writer's folder.
 */
export function presetOf(
  c: Pick<Connector, 'id' | 'url' | 'command' | 'args'>,
): ConnectorPreset | undefined {
  if (c.id.startsWith(PRESET_PREFIX)) {
    const id = c.id.slice(PRESET_PREFIX.length).split('/')[0]
    return CONNECTOR_PRESETS.find((p) => p.id === id)
  }
  return CONNECTOR_PRESETS.find(
    (p) =>
      !p.folder &&
      (p.url
        ? c.url === p.url
        : c.command === p.command && (c.args ?? []).join(' ') === (p.args ?? []).join(' ')),
  )
}

const secretKey = (id: string) => `connector:${id}`

/** The secret names of the connectors added on this device, for moving keys (You › Keys). */
export function connectorSecretNames(): string[] {
  return load().map((c) => secretKey(c.id))
}

export const useConnectorsStore = defineStore('connectors', () => {
  const backend = useBackend()
  const workspace = useWorkspaceStore()
  const list = ref<Connector[]>(load())
  const states = ref<Record<string, ConnectorState>>({})
  const clients = new Map<string, McpClient>()
  /** Tools the writer allowed in a conversation: `conversation id/tool name`. */
  const allowed = new Set<string>()
  const asking = shallowRef<Consent | null>(null)

  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(list.value))
    } catch {
      // Private window: the list lasts as long as the tab.
    }
  }

  const project = computed(() => workspace.currentId)
  const here = computed(() =>
    project.value ? list.value.filter((c) => c.onIn.includes(project.value!)) : [],
  )
  /** Local commands need the desktop app. */
  const canRunLocal = computed(() => !!backend.mcpProcess)

  /** Connector definitions installed plugins bring, not yet added. */
  const offered = computed(() =>
    usePluginsStore()
      // The library's plugins, and the open project's.
      .active.flatMap((p) =>
        (p.manifest.contributes.connectors ?? []).map((c) => ({
          plugin: p.manifest.id,
          pluginName: p.manifest.name,
          def: c,
          added: list.value.some((x) => x.plugin === p.manifest.id && x.id.endsWith(`/${c.id}`)),
        })),
      ),
  )

  function stateOf(id: string): ConnectorState {
    return states.value[id] ?? { status: 'idle', tools: [] }
  }
  function setState(id: string, s: Partial<ConnectorState>) {
    states.value = { ...states.value, [id]: { ...stateOf(id), ...s } }
  }

  // ------------------------------------------------------------ secrets

  /** Never opens the keychain: a locked token throws, and the row says so instead of Sign in. */
  async function readSecret(id: string) {
    try {
      return (await backend.secrets?.get(secretKey(id), { ask: false })) ?? null
    } catch (e) {
      if (isSecretLocked(e)) throw e
      return null
    }
  }
  async function tokens(id: string): Promise<OAuthTokens | null> {
    const raw = await readSecret(id)
    if (!raw) return null
    try {
      return JSON.parse(raw) as OAuthTokens
    } catch {
      return null
    }
  }

  async function bearer(c: Connector): Promise<string | undefined> {
    if (c.auth === 'token') return (await readSecret(c.id)) ?? undefined
    if (c.auth !== 'oauth') return undefined
    let t = await tokens(c.id)
    if (t?.expires && t.expires < Date.now() + 30_000 && t.refresh) {
      t = await refreshTokens(t, backend.fetch).catch(() => null)
      // A background refresh: kept in memory if the keychain is locked, never asking.
      if (t) await backend.secrets?.set(secretKey(c.id), JSON.stringify(t), { ask: false })
    }
    return t?.access
  }

  /** Opens the authorization page in a popup and waits for the code the app hands back. */
  function authorize(url: string, state: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const channel = new BroadcastChannel(OAUTH_CHANNEL)
      const done = (fn: () => void) => {
        channel.close()
        clearTimeout(timer)
        fn()
      }
      const timer = setTimeout(
        () => done(() => reject(new McpError('Signing in took too long', 'auth'))),
        5 * 60_000,
      )
      channel.onmessage = (e: MessageEvent<{ state?: string; code?: string; error?: string }>) => {
        if (e.data?.state !== state) return
        if (e.data.code) done(() => resolve(e.data.code!))
        else done(() => reject(new McpError(e.data.error ?? 'Signing in was cancelled', 'auth')))
      }
      const w = window.open(url, 'shiro-oauth', 'popup,width=520,height=720')
      if (!w) {
        if (backend.openExternal) backend.openExternal(url)
        else done(() => reject(new McpError('Allow pop-ups to sign in', 'auth')))
      }
    })
  }

  const redirect = () => `${location.origin}${location.pathname}?oauth=1`

  /** Signs in to an OAuth connector, then reconnects. */
  async function signIn(id: string, challenge: string | null = null) {
    const c = list.value.find((x) => x.id === id)
    if (!c?.url) return false
    try {
      // On desktop the system browser comes back to a loopback address; in a browser, a popup
      // comes back to the app.
      const outside = backend.oauth ? await backend.oauth.start() : null
      const t = await oauthSignIn(c.url, {
        redirect: outside?.redirect ?? redirect(),
        authorize: outside
          ? async (url, state) => {
              outside.open(url)
              const q = await outside.result
              if (q.state !== state || !q.code)
                throw new McpError(
                  q.error_description ?? q.error ?? 'Signing in was cancelled',
                  'auth',
                )
              return q.code
            }
          : authorize,
        challenge,
        ...(backend.fetch ? { fetch: backend.fetch } : {}),
      })
      await backend.secrets?.set(secretKey(id), JSON.stringify(t))
      disconnect(id)
      await connect(id)
      return true
    } catch (e) {
      setState(id, { status: 'signin', error: (e as Error).message })
      return false
    }
  }

  // ------------------------------------------------------------ clients

  async function clientOf(c: Connector): Promise<McpClient> {
    const known = clients.get(c.id)
    if (known) return known
    let client: McpClient
    if (c.url) {
      client = new McpClient(
        httpTransport(c.url, {
          ...(backend.fetch ? { fetch: backend.fetch } : {}),
          token: () => bearer(c),
          onUnauthorized: async () => {
            // Sign-in opens a window, so it waits for the writer: the row asks instead.
            setState(c.id, { status: 'signin' })
            return null
          },
        }),
      )
    } else {
      if (!backend.mcpProcess) throw new McpError('Local connectors need the desktop app')
      const io = await backend.mcpProcess.spawn(c.command!, c.args ?? [])
      client = new McpClient(stdioTransport(io))
    }
    clients.set(c.id, markRaw(client))
    return client
  }

  async function connect(id: string): Promise<McpTool[]> {
    const c = list.value.find((x) => x.id === id)
    if (!c) return []
    setState(id, { status: 'connecting', error: undefined })
    try {
      const client = await clientOf(c)
      const tools = await client.tools()
      setState(id, { status: 'ready', tools })
      return tools
    } catch (e) {
      disconnect(id)
      if (isSecretLocked(e)) {
        setState(id, { status: 'locked', error: undefined })
        return []
      }
      const auth = e instanceof McpError && e.kind === 'auth'
      if (stateOf(id).status !== 'signin')
        setState(id, { status: auth ? 'signin' : 'error', error: (e as Error).message })
      return []
    }
  }

  /** Try again on a locked row: explains, opens the keychain, connects. */
  async function unlock(id: string) {
    if ((await requestSecretAccess()) === 'ok') await connect(id)
  }
  onSecretsUnlocked(() => {
    for (const [id, st] of Object.entries(states.value))
      if (st.status === 'locked') void connect(id)
  })

  function disconnect(id: string) {
    clients.get(id)?.close()
    clients.delete(id)
  }

  // ------------------------------------------------------------ the list

  async function add(input: {
    name: string
    url?: string
    command?: string
    args?: string[]
    auth: ConnectorAuth
    token?: string
    plugin?: string
    id?: string
  }): Promise<Connector> {
    const c: Connector = {
      id: input.id ?? crypto.randomUUID(),
      name: input.name.trim() || hostOf(input),
      ...(input.url ? { url: input.url.trim() } : {}),
      ...(input.command ? { command: input.command.trim(), args: input.args ?? [] } : {}),
      auth: input.auth,
      ...(input.plugin ? { plugin: input.plugin } : {}),
      // Added from a project: on there, off everywhere else.
      onIn: project.value ? [project.value] : [],
      addedAt: new Date().toISOString(),
    }
    list.value = [...list.value.filter((x) => x.id !== c.id), c]
    save()
    if (input.auth === 'token' && input.token)
      await backend.secrets?.set(secretKey(c.id), input.token.trim())
    if (input.auth === 'oauth') await signIn(c.id)
    else await connect(c.id)
    return c
  }

  /** Adds a definition a plugin brings; the writer still turns it on (spec section 8). */
  function addOffered(plugin: string, def: ConnectorContribution) {
    return add({
      id: `${plugin}/${def.id}`,
      name: def.title,
      ...(def.url ? { url: def.url } : { command: def.command!, args: def.args ?? [] }),
      auth: 'none',
      plugin,
    })
  }

  /**
   * True once a preset's server is in the list, from the preset or from a plugin that brings the
   * same one (Zotero). A folder preset is never done: one per folder.
   */
  function presetAdded(p: ConnectorPreset) {
    return !p.folder && list.value.some((c) => presetOf(c)?.id === p.id)
  }

  /** Adds a preset under the writer's language name; the folder preset needs its path. */
  async function addPreset(p: ConnectorPreset, name: string, folder?: string) {
    const path = folder?.trim()
    if (p.folder && !path) throw new Error('A folder preset needs a folder')
    return add({
      id: p.folder ? `${PRESET_PREFIX}${p.id}/${crypto.randomUUID()}` : PRESET_PREFIX + p.id,
      name,
      ...(p.url
        ? { url: p.url }
        : { command: p.command!, args: [...(p.args ?? []), ...(path ? [path] : [])] }),
      auth: p.auth,
    })
  }

  async function remove(id: string) {
    disconnect(id)
    list.value = list.value.filter((x) => x.id !== id)
    states.value = Object.fromEntries(Object.entries(states.value).filter(([k]) => k !== id))
    save()
    await backend.secrets?.remove(secretKey(id)).catch(() => {})
  }

  function setOnHere(id: string, on: boolean) {
    const p = project.value
    if (!p) return
    list.value = list.value.map((c) =>
      c.id !== id
        ? c
        : { ...c, onIn: on ? [...new Set([...c.onIn, p])] : c.onIn.filter((x) => x !== p) },
    )
    save()
    if (on) void connect(id)
  }

  // ------------------------------------------------------------ the chat

  /** Tools of the connectors on in this project, for the chat agent. */
  async function chatTools(): Promise<ExtraTool[]> {
    const out: ExtraTool[] = []
    for (const c of here.value) {
      const s = stateOf(c.id)
      const tools = s.status === 'ready' ? s.tools : await connect(c.id)
      const prefix =
        c.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_|_$/g, '') || 'mcp'
      for (const t of tools) {
        out.push({
          spec: {
            name: toolName(prefix, t.name),
            description: `${t.description ?? t.title ?? t.name} (from the connector ${c.name})`,
            parameters: t.inputSchema,
          },
          source: c.name,
          readOnly: !!t.annotations?.readOnlyHint,
          confirmEach: !!t.annotations?.destructiveHint,
          async run(input) {
            const client = await clientOf(c)
            const r = await client.callTool(t.name, input, t.ui)
            if (r.isError) throw new Error(r.text || `${c.name} could not do it`)
            const text = r.text || (r.structured !== undefined ? JSON.stringify(r.structured) : '')
            if (!r.ui) return text
            return {
              text,
              app: {
                kind: 'app' as const,
                connector: c.id,
                source: c.name,
                uri: r.ui,
                tool: t.name,
                input,
                result: {
                  text: r.text,
                  ...(r.structured !== undefined ? { structured: r.structured } : {}),
                },
              },
            }
          },
        })
      }
    }
    return out
  }

  /**
   * Asks before a tool that changes something runs: the first time in each conversation, or
   * every time when the connector marks it destructive (spec section 8).
   */
  function approve(t: ExtraTool, input: unknown): Promise<boolean> {
    const key = `${useShiroStore().conv.id}/${t.spec.name}`
    if (!t.confirmEach && allowed.has(key)) return Promise.resolve(true)
    return new Promise((resolve) => {
      asking.value = {
        tool: t,
        input,
        each: !!t.confirmEach,
        answer(yes) {
          asking.value = null
          if (yes && !t.confirmEach) allowed.add(key)
          resolve(yes)
        },
      }
    })
  }

  /** An MCP Apps page from a connector, and a way to call its tools back from the page. */
  async function app(connector: string, uri: string) {
    const c = list.value.find((x) => x.id === connector)
    if (!c) throw new McpError('This connector was removed')
    const client = await clientOf(c)
    return {
      html: await client.readUi(uri),
      callTool: async (name: string, args: unknown) => {
        const s = stateOf(c.id)
        const tool = s.tools.find((x) => x.name === name)
        // Pages may only call read-only tools without asking: the rest go through consent.
        if (!tool?.annotations?.readOnlyHint) {
          const ok = await approve(
            {
              spec: { name, description: tool?.description ?? name, parameters: {} },
              source: c.name,
              readOnly: false,
              confirmEach: !!tool?.annotations?.destructiveHint,
              run: async () => '',
            },
            args,
          )
          if (!ok) throw new McpError('The writer did not allow this tool')
        }
        return client.callTool(name, args)
      },
    }
  }

  return {
    list,
    here,
    offered,
    canRunLocal,
    asking,
    stateOf,
    connect,
    unlock,
    signIn,
    add,
    addOffered,
    presetAdded,
    addPreset,
    remove,
    setOnHere,
    chatTools,
    approve,
    app,
  }
})

/**
 * The sign-in popup lands on the app with `?oauth=1&code=…&state=…`: hand the code to the window
 * that asked, then close. Returns true when this window was that popup.
 */
export function handleOAuthCallback(): boolean {
  if (typeof location === 'undefined') return false
  const q = new URLSearchParams(location.search)
  if (q.get('oauth') !== '1') return false
  const channel = new BroadcastChannel(OAUTH_CHANNEL)
  channel.postMessage({
    state: q.get('state'),
    code: q.get('code'),
    error: q.get('error_description') ?? q.get('error'),
  })
  channel.close()
  window.close()
  return true
}
