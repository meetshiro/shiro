import { langOf } from '@shiro/core'
import {
  applyProposal,
  listProposals,
  loadProposal,
  newConversation,
  prose,
  proposalActions,
  PROPOSALS_DIR,
  rejectProposal,
  SETTLED_FILE,
  chatAppTools,
  pluginMediaRefusal,
  type ActionRunner,
  type AppToolbox,
  type Focus,
  type McpHost,
  type PluginsHost,
  type ProjectLifecycle,
  type Proposal,
  type SeriesAdmin,
} from '@shiro/ai'
import {
  GENRES,
  localDay,
  type AgentAllowance,
  type AgentRole,
  type ConnectedAgent,
} from '@shiro/core'
import { defineStore } from 'pinia'
import { ref, shallowRef, watch } from 'vue'
import type { Router } from 'vue-router'
import {
  useBackend,
  type LocalApiAnswer,
  type LocalApiRequest,
  type LocalApiState,
} from '../backend/types'
import { libraryFonts, typstPdf } from '../compile'
import { loadMessages } from '../i18n/messages'
import { useAccountStore } from './account'
import { noteAgentCall } from './agentNews'
import { useAiStore } from './ai'
import { useCommentsStore } from './comments'
import { useInboxStore } from './inbox'
import { useLibraryStore } from './library'
import { useMeaningStore } from './meaning'
import { usePublishStore } from './publish'
import { usePluginsStore } from './plugins'
import { useShiroStore } from './shiro'
import { useSkillsStore } from './skills'
import { useWorkspaceStore } from './workspace'

const VERSION = '0.0.0'

/**
 * Why applying an agent's proposal did not happen: the agent works on Shiro Cloud (`signIn`,
 * `cloud`), or the proposal asks for a tool and no agent on this device made it (`elsewhere`).
 */
export type ApplyProblem = { id: string; reason: 'signIn' | 'cloud' | 'elsewhere' }

/**
 * The actions that agents on this device proposed, by proposal, kept on the device. A proposal is
 * a file in the project. In a book shared through Shiro Cloud any member who may write there can
 * put one by hand, and its actions would run in the app of the writer who applies it, with that
 * writer's rights. So in a shared book this app runs only the actions it has a record of.
 */
const MADE = 'shiro.proposals.made'
const MADE_KEEP = 200
function madeHere(): Record<string, string> {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(MADE) ?? '{}') as unknown
    return v && typeof v === 'object' ? (v as Record<string, string>) : {}
  } catch {
    return {}
  }
}
function rememberMade(proposal: string, actions: unknown[]) {
  const all = Object.entries({ ...madeHere(), [proposal]: JSON.stringify(actions) })
  try {
    globalThis.localStorage?.setItem(
      MADE,
      JSON.stringify(Object.fromEntries(all.slice(-MADE_KEEP))),
    )
  } catch {
    // No storage: the proposal can still be applied in a book that is not shared.
  }
}

/**
 * Outside agents (spec section 13, docs/agents/mcp.md): the desktop app's local MCP server and
 * HTTP API with everything the app can give an agent, the changes agents suggest, which the
 * writer reviews in Comments, and the agents connected to the writer's Shiro Cloud account
 * (Settings › MCP).
 */
export const useAgentsStore = defineStore('agents', () => {
  const backend = useBackend()
  const workspace = useWorkspaceStore()
  const shiro = useShiroStore()
  const skills = useSkillsStore()

  const local = ref<LocalApiState | null>(null)
  const error = ref<'port' | null>(null)
  const proposals = shallowRef<Proposal[]>([])
  const problem = ref<ApplyProblem | null>(null)
  let router: Router | null = null
  let serving = false

  /** Shiro Cloud, when the app is signed in to it. */
  const signedIn = () => (backend.cloud?.state.account ? backend.cloud : null)

  async function load() {
    if (backend.localApi) local.value = await backend.localApi.get()
  }

  async function setEnabled(on: boolean, port?: number) {
    if (!backend.localApi) return
    try {
      local.value = await backend.localApi.set(on, port)
      error.value = null
    } catch {
      error.value = 'port'
      local.value = await backend.localApi.get()
    }
  }

  /** Connects a client and returns its token, which the writer sees once. */
  async function connect(name: string, tool?: string) {
    if (!backend.localApi) return null
    const before = new Set(local.value?.clients.map((c) => c.id))
    const r = await backend.localApi.addClient(name.trim() || 'Agent', tool)
    local.value = r.state
    const made = r.state.clients.find((c) => !before.has(c.id))
    return made ? { id: made.id, token: r.token } : null
  }

  /** A new token for a connected client; the old one stops working. */
  async function newKey(id: string) {
    if (!backend.localApi) return null
    const r = await backend.localApi.newKey(id)
    local.value = r.state
    return r.token
  }

  async function rename(id: string, name: string) {
    if (backend.localApi && name.trim())
      local.value = await backend.localApi.updateClient(id, { name })
  }

  /** Whether an agent on this computer edits and suggests (the default) or only suggests. */
  async function setRole(id: string, role: AgentRole) {
    if (backend.localApi) local.value = await backend.localApi.updateClient(id, { role })
  }

  async function disconnect(id: string) {
    if (backend.localApi) local.value = await backend.localApi.updateClient(id, { remove: true })
  }

  // ---------------------------------------------------------------- what the app gives an agent

  /** After a book moved (into a series), the app follows it to its new id. */
  async function follow(id: string | null) {
    const r = router?.currentRoute.value
    if (!router || !id || !r || r.params.projectId === id) return
    const lens = typeof r.params.lens === 'string' ? r.params.lens : 'write'
    await router.push({ name: 'lens', params: { projectId: id, lens } })
  }

  function lifecycle(): ProjectLifecycle {
    const account = useAccountStore()
    const cloud = signedIn()
    return {
      // The project file already has the new title; the list and the app's header follow it.
      async renamed(id, title) {
        const p = workspace.projects.find((x) => x.id === id)
        if (p) p.title = title
        workspace.touch()
        void usePublishStore().reload()
      },
      async duplicate(id, title) {
        if (!workspace.loaded) await workspace.refresh()
        const p = workspace.projects.find((x) => x.id === id)
        if (!p) throw new Error('No such project.')
        const made = await workspace.duplicate(
          id,
          title?.trim() ||
            (await loadMessages(p.language)).home.menu.copyTitle.replace('{title}', p.title),
        )
        if (!made) throw new Error('The copy was not made.')
        return made
      },
      // As Home's Remove: a cloud project goes to Recently deleted, a folder on this computer is
      // taken off the list and stays on disk, a shared book is left.
      async remove(id) {
        if (!workspace.loaded) await workspace.refresh()
        if (!workspace.projects.some((x) => x.id === id)) throw new Error('No such project.')
        const open = workspace.currentId === id
        await workspace.remove(id)
        if (open) await router?.push({ name: 'home' })
      },
      ...(cloud
        ? {
            async deleted() {
              await account.loadDeleted()
              return account.deletedProjects.map((p) => ({
                id: p.id,
                title: p.title,
                deletedAt: p.deletedAt,
              }))
            },
            async restore(id: string) {
              await account.restoreProject(id)
            },
          }
        : {}),
      current: async () => workspace.currentId,
    }
  }

  function pluginsHost(): PluginsHost {
    const p = usePluginsStore()
    const every = () => {
      const seen = new Set<string>()
      const all = [...p.inProject, ...p.installed, ...p.builtins]
      // One that does not run in this app leaves its place to Shiro's own of the same id.
      return [...all.filter((x) => !x.held), ...all.filter((x) => x.held)].filter((x) => {
        if (seen.has(x.manifest.id)) return false
        seen.add(x.manifest.id)
        return true
      })
    }
    // A plugin that asks for `media` makes pictures and clips with AI. No agent runs its
    // commands, so no agent reaches image or video generation through a plugin: the writer runs
    // them from the command palette, which does not come through here.
    const makesMedia = (id: string) =>
      [...p.inProject, ...p.installed, ...p.builtins].some(
        (x) => x.manifest.id === id && x.manifest.permissions.includes('media'),
      )
    return {
      async list() {
        return every().map((x) => ({
          id: x.manifest.id,
          name: x.manifest.name,
          on: p.activeHere(x),
          ...(x.manifest.permissions.includes('media') ? { media: true } : {}),
          commands: (x.manifest.contributes.commands ?? []).map((c) => ({
            id: c.id,
            title: c.title,
          })),
        }))
      },
      async set(id, on) {
        const x = every().find((y) => y.manifest.id === id)
        if (!x) throw new Error(`No plugin ${id}.`)
        if (x.held)
          throw new Error(
            `${x.manifest.name} does not run in this app, which runs only the plugins built into it. It works in Shiro on a computer or on the web.`,
          )
        if (p.inProject.some((y) => y.manifest.id === id))
          throw new Error(
            `${x.manifest.name} comes with this project: it is on while the project carries it.`,
          )
        if (on && (!x.enabled || x.blocked))
          throw new Error(
            `${x.manifest.name} is off in Shiro: the writer turns it on in Settings › Plugins.`,
          )
        await p.setInProject(id, on)
      },
      // As the command palette runs it; what the plugin says while it runs is the answer.
      async run(id, command) {
        const c = p.contributions.find(
          (x) => x.plugin.id === id && x.kind === 'command' && x.id === command,
        )
        if (!c) throw new Error(`No command ${command} of ${id} is on in this project.`)
        if (makesMedia(id) || c.plugin.permissions.includes('media'))
          throw new Error(pluginMediaRefusal(c.plugin.name))
        const h = await p.hostOf(id)
        if (!h) throw new Error(`${c.plugin.name} is not running.`)
        const before = new Set(p.messages.map((m) => m.id))
        await h.runCommand(command)
        const said = p.messages
          .filter((m) => !before.has(m.id) && m.plugin === c.plugin.name)
          .map((m) => m.text)
        return said.join('\n') || `Ran ${c.title}.`
      },
    }
  }

  function seriesAdmin(): SeriesAdmin {
    const info = () => {
      const s = workspace.series
      if (!s) return null
      return {
        name: s.file.name,
        numbered: s.file.numbering !== 'none',
        ...(s.file.genre ? { genre: s.file.genre } : {}),
        books: s.members
          .filter((m) => m.kind === 'book')
          .map((m, i) => ({
            number: i + 1,
            id: m.id,
            title: m.title,
            ...(m.id === workspace.currentId ? { open: true } : {}),
          })),
      }
    }
    const standalone = () => {
      if (!workspace.currentId) throw new Error('Open a project in Shiro first.')
      if (workspace.series) throw new Error('The book is already in a series.')
      if (workspace.current?.storage !== 'local')
        throw new Error('Series are for books on this computer.')
    }
    return {
      async get() {
        return info()
      },
      async create(name) {
        standalone()
        await workspace.startSeries(name)
        await follow(workspace.currentId)
        return info() ?? {}
      },
      // As Home's Add to a series: the book is backed up, its World merged into the series'.
      async join(series) {
        standalone()
        if (!workspace.loaded) await workspace.refresh()
        const id = workspace.currentId!
        const title = workspace.current?.title
        const target = workspace.projects.find(
          (p) => p.id !== id && p.series && (p.series.name === series || p.id === series),
        )
        if (!target?.series) throw new Error(`No series ${series} on this computer.`)
        const name = target.series.name
        const failed = await workspace.joinSeries({ series: target.id }, [{ id }])
        if (failed.length) throw new Error('The book could not join the series; it is as it was.')
        // The book moved into the series' folder, under a new id.
        const moved = workspace.projects.find(
          (p) => p.series?.name === name && p.title === title && p.series.index === p.series.total,
        )
        if (moved && (await workspace.open(moved.id))) await follow(moved.id)
        return info() ?? {}
      },
      async add(project) {
        if (!workspace.series || !workspace.currentId) throw new Error('The book is in no series.')
        const p = workspace.projects.find((x) => x.id === project)
        if (!p) throw new Error(`No project ${project}.`)
        if (p.series || p.storage !== 'local')
          throw new Error(`${p.title} is not a standalone book on this computer.`)
        const failed = await workspace.joinSeries({ series: workspace.currentId }, [
          { id: project },
        ])
        if (failed.length) throw new Error(`${p.title} could not join the series; it is as it was.`)
        return info() ?? {}
      },
      async order(ids) {
        const s = workspace.series
        if (!s) throw new Error('The book is in no series.')
        const books = s.members.filter((m) => m.kind === 'book')
        const known = books.map((m) => m.id)
        if (ids.length !== books.length || !known.every((id) => id && ids.includes(id)))
          throw new Error(`Give every book of the series once: ${known.join(', ')}.`)
        const folders = ids.map((id) => books.find((m) => m.id === id)!.folder)
        const items = [
          ...folders.map((f) => s.file.items.find((i) => i.folder === f)!),
          ...s.file.items.filter((i) => !folders.includes(i.folder)),
        ]
        await workspace.saveSeries({ items })
        await workspace.loadWorld()
        return info() ?? {}
      },
      async set(fields) {
        if (!workspace.series) throw new Error('The book is in no series.')
        const patch: { name?: string; numbering?: 'number' | 'none'; genre?: string } = {}
        if (typeof fields.name === 'string' && fields.name.trim()) patch.name = fields.name.trim()
        if (typeof fields.numbered === 'boolean')
          patch.numbering = fields.numbered ? 'number' : 'none'
        if ('genre' in fields) {
          const g = fields.genre
          if (g !== null && g !== '' && !GENRES.some((x) => x.id === g))
            throw new Error(`No genre ${String(g)}: ${GENRES.map((x) => x.id).join(', ')}.`)
          patch.genre = typeof g === 'string' && g ? g : undefined
        }
        if (!Object.keys(patch).length) throw new Error('Give name, numbered or genre.')
        await workspace.saveSeries(patch)
        return info() ?? {}
      },
    }
  }

  /** The writer's account on Shiro Cloud, read only: plan, storage, credits and today. */
  async function accountNow(): Promise<Record<string, unknown>> {
    const cloud = signedIn()
    const a = cloud?.state.account
    if (!cloud || !a) throw new Error('Sign in to Shiro Cloud.')
    const billing = await useAiStore()
      .loadBilling()
      .catch(() => null)
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
    const days = (await cloud.api.aiCallDays(zone).catch(() => null))?.days ?? []
    const agents = await cloud.api.agents().catch(() => [] as ConnectedAgent[])
    const toolCalls = await cloud.api.agentAllowance().catch(() => null)
    const today = localDay()
    const calls = agents.flatMap((x) => x.calls).filter((c) => localDay(new Date(c.at)) === today)
    const byDay = new Map<string, { day: string; calls: number; credits: number; usd: number }>()
    for (const d of days) {
      const was = byDay.get(d.day) ?? { day: d.day, calls: 0, credits: 0, usd: 0 }
      byDay.set(d.day, {
        day: d.day,
        calls: was.calls + d.calls,
        credits: was.credits + d.credits,
        usd: Math.round((was.usd + d.usd) * 100) / 100,
      })
    }
    return {
      plan: a.plan,
      storage: { used: a.storage.used, limit: a.storage.limit },
      ...(billing
        ? {
            credits: {
              allowance: billing.allowance,
              used: billing.used,
              // Not named where it is not spent (the iPhone and iPad app).
              ...(useAiStore().spendsExtra ? { prepaid: billing.credits } : {}),
              renewsAt: billing.renewsAt,
            },
          }
        : {}),
      ...(toolCalls ? { toolCalls } : {}),
      today: {
        day: today,
        toolCalls: calls.length,
        failed: calls.filter((c) => !c.ok).length,
      },
      aiByDay: [...byDay.values()].sort((x, y) => y.day.localeCompare(x.day)),
    }
  }

  function host(client: LocalApiRequest['client']): McpHost {
    // Beta reads go through the writer's Shiro Cloud account, when the app is signed in to it.
    const beta = useCommentsStore().betaReads()
    const ai = useAiStore()
    const cloud = signedIn()
    // The write tool is offered only where the writer has a Write model set up.
    const writes = !ai.disabled && !!ai.refFor('agents')
    return {
      ...(beta ? { betaReads: async () => beta } : {}),
      scripts: workspace.scriptProjects(),
      client: client.name,
      clientId: client.id,
      surface: 'local',
      // Noted on this device, so that only these are run when a proposal is applied (`apply`).
      sealActions: (proposal, actions) => {
        rememberMade(proposal, actions)
        return 'device'
      },
      // An outside agent edits as the writer would, and the project's history keeps what it did,
      // or suggests a change; one the writer set to suggest only has no tool that changes the
      // book, and suggests every change (docs/agents/mcp.md).
      ...(client.role === 'suggest' ? { suggests: true } : {}),
      skills: async () => skills.account,
      // The writer's library, as Settings › Skills saves to it.
      saveSkill: skills.agentWrites.saveSkill,
      deleteSkill: skills.agentWrites.deleteSkill,
      // `shiro plugin dev`: the package replaces the installed one and its worker restarts, once
      // the writer installs it in Shiro's own dialog, which names it and lists its permissions.
      // Until then nothing of it is installed or runs; the agent cannot answer for the writer.
      async devPlugin(pkg) {
        const p = usePluginsStore()
        const files = (pkg ?? {}) as { manifest?: unknown; files?: Record<string, string> }
        const parsed = p.packageFromFiles({
          'shiro-plugin.json': JSON.stringify(files.manifest ?? {}),
          ...(files.files ?? {}),
        })
        if (typeof parsed === 'string') throw new Error(parsed)
        return p.installFromOutside(parsed, client)
      },
      plugins: pluginsHost(),
      async book() {
        const b = shiro.book()
        if (!b) throw new Error('Open a project in Shiro first.')
        return b
      },
      async projects() {
        if (!workspace.loaded) await workspace.refresh()
        return workspace.projects.map((p) => ({
          id: p.id,
          title: p.title,
          type: p.type,
          words: p.words,
        }))
      },
      // Every book at once, read beside the open one: the writer's editor stays where it is
      // (docs/search/projects.md 5.4).
      searchProjects: (o) =>
        useLibraryStore().search(
          {
            query: o.query,
            ...(o.mode ? { mode: o.mode } : {}),
            ...(o.projects?.length ? { projects: o.projects } : {}),
            ...(o.kind ? { kinds: [o.kind] } : {}),
            ...(o.limit ? { limit: o.limit } : {}),
            agent: true,
          },
          cloud ? { unsorted: 'Unsorted' } : {},
        ),
      async open(id) {
        if (!(await workspace.open(id))) throw new Error('No such project.')
        await router?.push({ name: 'lens', params: { projectId: id, lens: 'write' } })
      },
      async create({ format, ...opts }) {
        const id = await workspace.create({ ...opts, ...(format ? { book: { format } } : {}) })
        if (!id) throw new Error('The project was not created.')
        return id
      },
      lifecycle: lifecycle(),
      // The media tool's import: a file from a link the agent gives, through the app's own fetch.
      fetch: backend.fetch ?? globalThis.fetch.bind(globalThis),
      saveExport: backend.saveFile
        ? async (name, data) => (await backend.saveFile!(name, data)) ?? null
        : undefined,
      typstPdf,
      fonts: libraryFonts,
      series: () => usePublishStore().exportHost().series!(),
      // Series live in folders on this computer: the desktop app's workspace.
      ...(backend.startSeries && backend.joinSeries ? { seriesAdmin: seriesAdmin() } : {}),
      // The writer's own guards and banned words, as Shiro's chat checks with them.
      guards: async () => JSON.parse(JSON.stringify(ai.guards)) as typeof ai.guards,
      // Where the writer is: the same focus the chat's context reads.
      focus: async () => JSON.parse(JSON.stringify(shiro.focus)) as Focus,
      // Search by meaning with the book's index (docs/search, section 6.2), as the chat does.
      searchMeaning: async (q, keep) => {
        const r = await useMeaningStore().search(q, keep)
        if (!r.byMeaning) throw new Error('No search model')
        return r.hits
      },
      pluginVariables: () => usePluginsStore().allVariables(),
      ...(writes
        ? {
            async writeProse(book, instructions, before) {
              // An agent's call is not the writer's own: a locked keychain just means no.
              const w = await ai.handle('agents', null, undefined, undefined, { quiet: true })
              if (!w) throw new Error('The Write model is not available now.')
              return prose(
                {
                  model: w,
                  writer: w,
                  book,
                  conversation: newConversation('auto'),
                  text: '',
                  focus: shiro.focus,
                  locale: langOf(book.vault.project.language),
                  skills: [],
                  active: [],
                  guards: ai.guards,
                },
                instructions,
                before,
              )
            },
          }
        : {}),
      ...(cloud
        ? {
            // The writer's own inbox on Shiro Cloud, as the inbox tool's Unsorted.
            personalInbox: async () => useInboxStore().personalFs ?? null,
            async feedback(report) {
              return (await cloud.api.agentFeedback(report)).id
            },
            async kindle(name, epub) {
              if (!cloud.state.account?.kindle)
                throw new Error(
                  'The writer has no Kindle address yet: they add it in Publish › KDP.',
                )
              return (await cloud.api.sendToKindle(epub, name)).to
            },
            account: accountNow,
          }
        : {}),
      changed: () => {
        void usePublishStore().reload()
        workspace.touch()
        void refresh()
      },
      // The agent's edit plays in the open editor before it lands, under the agent's name.
      replay: (e) => shiro.replayEdit(e),
    }
  }

  /**
   * The app's own tools for Shiro's chat, the same an outside agent has over MCP: this host, which
   * acts (the chat asks the writer itself), on the open book only. The chat never opens, makes
   * or removes another project, so the host it gets cannot.
   */
  function chatTools(): AppToolbox {
    const h = host({ id: 'shiro', name: 'Shiro', role: 'edit' })
    const life = h.lifecycle
    delete h.projects
    delete h.open
    delete h.create
    delete h.searchProjects
    delete h.devPlugin
    delete h.sealActions
    delete h.replay
    h.lifecycle = {
      ...(life?.renamed ? { renamed: life.renamed } : {}),
      ...(life?.current ? { current: life.current } : {}),
    }
    return chatAppTools(h)
  }
  /** The project list and the app's header follow a title Shiro gave the book. */
  async function renamed(title: string) {
    const id = workspace.currentId
    if (id) await lifecycle().renamed?.(id, title)
  }

  async function handle(req: LocalApiRequest): Promise<LocalApiAnswer> {
    const h = host(req.client)
    // The agent shows in the header's presence stack while it works.
    if (req.kind === 'mcp') noteAgentCall(req.client, req.body, workspace.currentId)
    // The MCP server and its SDK load when the first agent calls, not with the app.
    const { mcpHttp, restApi } = await import('@shiro/ai/mcp-serve')
    const answer = await (req.kind === 'mcp' ? mcpHttp(h, VERSION) : restApi(h, VERSION))(req)
    void refresh()
    return answer
  }

  /** Answers the local server while the app runs; called once, from the app shell. */
  async function serve(r: Router) {
    router = r
    if (!backend.localApi || serving) return
    serving = true
    await backend.localApi.serve(handle)
  }

  // ---------------------------------------------------------------- the proposals review

  async function refresh() {
    const b = shiro.book()
    proposals.value = b ? await listProposals(b).catch(() => []) : []
  }
  watch(() => workspace.currentId, refresh, { immediate: true })
  // Proposals another device, the CLI or Shiro Cloud wrote (or settled) show without reopening.
  let unbus: (() => void) | null = null
  watch(
    () => workspace.vault,
    (v) => {
      unbus?.()
      unbus = v
        ? v.changes.on((c) => {
            if (c.files.some((f) => f.startsWith(`${PROPOSALS_DIR}/`) || f === SETTLED_FILE))
              void refresh()
          })
        : null
    },
    { immediate: true },
  )

  /**
   * The runner for a proposal's actions, where its agent's host is: a local agent's run here,
   * as the same MCP tool on the desktop's own host, with the writer's yes.
   */
  function runnerFor(p: Proposal): ActionRunner {
    return async (tool, input) => {
      const { runShiroTool } = await import('@shiro/ai/mcp-serve')
      return runShiroTool(
        host({ id: p.clientId ?? p.client, name: p.client, role: 'edit' }),
        tool,
        input,
      )
    }
  }

  async function apply(id: string, op?: number) {
    const b = shiro.book()
    if (!b) return
    problem.value = null
    const p = proposals.value.find((x) => x.change.id === id) ?? (await loadProposal(b, id))
    if (!p) return
    if (p.surface === 'cloud') {
      // A cloud agent's proposal: Shiro Cloud applies it with the agent's host, and the change
      // syncs back to every device.
      const cloud = signedIn()
      const project = workspace.currentId
      if (!cloud || !project) {
        problem.value = { id, reason: 'signIn' }
        return
      }
      try {
        await cloud.api.applyProposal(project, id, op)
      } catch {
        problem.value = { id, reason: 'cloud' }
        return
      }
      workspace.touch()
      await refresh()
      return
    }
    // In a shared book, a tool runs only for a proposal an agent on this device made, and only
    // if its actions are the ones that agent proposed.
    const runs = p.change.ops.some(
      (o, i) =>
        o.kind === 'action' && (op === undefined || op === i) && p.change.opState[i] === 'waiting',
    )
    if (
      runs &&
      workspace.current?.storage === 'cloud' &&
      madeHere()[id] !== JSON.stringify(proposalActions(p))
    ) {
      problem.value = { id, reason: 'elsewhere' }
      return
    }
    // Each edit plays in the open editor under the agent's name, then they land together.
    for (const [i, o] of p.change.ops.entries()) {
      if ((op !== undefined && op !== i) || p.change.opState[i] !== 'waiting') continue
      if (o.kind === 'text' && !o.alternative && !o.full)
        await shiro.replayEdit({
          scene: o.scene,
          kind: 'replace',
          old: o.old,
          text: o.new,
          by: p.client,
        })
      else if (o.kind === 'insert' && !o.alternative && o.before.trim())
        await shiro.replayEdit({
          scene: o.scene,
          kind: 'insert',
          anchor: o.before
            .trim()
            .split(/\n\s*\n/)
            .at(-1)!
            .slice(-60),
          position: 'after',
          text: o.text.trim(),
          by: p.client,
        })
    }
    await applyProposal(b, id, op, { run: runnerFor(p) })
    workspace.touch()
    // The words applied are Shiro's: today's own words stay as they were.
    await workspace.refreshToday()
    await refresh()
  }

  async function reject(id: string, op?: number) {
    const b = shiro.book()
    if (!b) return
    if (problem.value?.id === id) problem.value = null
    await rejectProposal(b, id, op)
    await refresh()
  }

  // ---------------------------------------------------------------- agents on Shiro Cloud

  /** The agents connected to the writer's Shiro Cloud account; null until read or signed out. */
  const cloudAgents = shallowRef<ConnectedAgent[] | null>(null)
  const cloudError = ref(false)
  /** The calls they have made and what is left; null when not read, or a server without it. */
  const allowance = shallowRef<AgentAllowance | null>(null)

  async function loadCloud() {
    const cloud = signedIn()
    if (!cloud) {
      cloudAgents.value = null
      allowance.value = null
      return
    }
    // Beside the agents: failing to read it never hides them.
    void cloud.api.agentAllowance().then(
      (a) => (allowance.value = a),
      () => (allowance.value = null),
    )
    try {
      cloudAgents.value = await cloud.api.agents()
      cloudError.value = false
    } catch {
      cloudError.value = true
    }
  }

  async function setCloudAgent(
    clientId: string,
    patch: { projectId?: string | null; role?: AgentRole },
  ) {
    const cloud = signedIn()
    if (!cloud) return
    try {
      const next = await cloud.api.setAgent(clientId, patch)
      cloudAgents.value = (cloudAgents.value ?? []).map((a) => (a.clientId === clientId ? next : a))
      cloudError.value = false
    } catch {
      cloudError.value = true
    }
  }

  async function disconnectCloud(clientId: string) {
    const cloud = signedIn()
    if (!cloud) return
    try {
      await cloud.api.disconnectAgent(clientId)
      cloudAgents.value = (cloudAgents.value ?? []).filter((a) => a.clientId !== clientId)
      cloudError.value = false
    } catch {
      cloudError.value = true
    }
  }

  return {
    local,
    error,
    proposals,
    problem,
    load,
    setEnabled,
    connect,
    newKey,
    rename,
    setRole,
    disconnect,
    host,
    chatTools,
    renamed,
    serve,
    refresh,
    apply,
    reject,
    cloudAgents,
    cloudError,
    allowance,
    loadCloud,
    setCloudAgent,
    disconnectCloud,
  }
})
