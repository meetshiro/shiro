/**
 * Each tool's title and hints (spec docs/agents/mcp.md section 8). Clients read the hints to
 * decide what to ask the person before a call: read only, whether something is deleted or
 * overwritten, whether the same call twice does no more than once, and whether it reaches outside
 * the book (links, email, other people). A test holds every tool to an entry here.
 */
export interface ToolMeta {
  title: string
  readOnly: boolean
  destructive: boolean
  idempotent: boolean
  openWorld: boolean
}

const read = (title: string, openWorld = false): ToolMeta => ({
  title,
  readOnly: true,
  destructive: false,
  idempotent: true,
  openWorld,
})
const write = (
  title: string,
  o: { destructive?: boolean; idempotent?: boolean; openWorld?: boolean } = {},
): ToolMeta => ({
  title,
  readOnly: false,
  destructive: o.destructive ?? false,
  idempotent: o.idempotent ?? false,
  openWorld: o.openWorld ?? false,
})

export const TOOL_META: Record<string, ToolMeta> = {
  // Shiro's own tools
  read: read('Read the book'),
  search: read('Search the book'),
  count: read('Count words and check the readers'),
  check: read('Check guards and continuity'),
  report: read('Read the manuscript report'),
  skill: write('Skills', { destructive: true }),
  edit: write('Edit a scene', { destructive: true }),
  replace_all: write('Replace everywhere', { destructive: true }),
  write: write('Write prose with the Write model'),
  structure: write('Scenes, chapters and parts', { destructive: true }),
  labels: write('Labels', { destructive: true }),
  entries: write('World and Research entries', { destructive: true }),
  folders: write('Notebook folders and shelves', { destructive: true }),
  media: write('Pictures, files and boards', { destructive: true, openWorld: true }),
  maps: write('Maps', { destructive: true }),
  style_sheet: write('Style sheet', { destructive: true, idempotent: true }),
  language: write('Invented languages', { destructive: true, idempotent: true }),
  whiteboard: write('Whiteboards', { destructive: true }),
  note: write('Notes', { destructive: true }),
  stash: write('Stash', { destructive: true }),
  memory: write('Project memory', { destructive: true }),
  book: write('Book settings and structure', { destructive: true, idempotent: true }),
  pages: write('Pages before and after the story', { destructive: true }),
  comments: write('Comments and tasks', { destructive: true }),
  suggestions: write('Suggested changes', { destructive: true }),
  passes: write('Revision passes', { destructive: true }),
  alternatives: write('Scene alternatives', { destructive: true }),
  beta_reads: write('Beta reads and review links', { destructive: true, openWorld: true }),
  inbox: write('Inbox', { destructive: true }),
  translations: write('Translations', { destructive: true }),
  story: write('Story data: facts, knowledge, findings'),
  fields: write('Scene and note fields', { destructive: true }),
  trash: write('Trash', { destructive: true }),
  history: write('Change history', { destructive: true }),
  import: write('Import a document', { openWorld: true }),
  adapt: write('Adapt into a script', { destructive: true }),
  // The app's actions
  project: write('Projects', { destructive: true }),
  snapshots: write('History: snapshots', { destructive: true }),
  goals: write('Writing goals and progress', { idempotent: true }),
  publish: write('Book details and cover', { idempotent: true }),
  compile: write('Compile the book'),
  export: write('Export editions', { destructive: true, openWorld: true }),
  proposals: write('Proposals waiting for the writer', { destructive: true, idempotent: true }),
  // Leaves a proposal and changes nothing; the same suggestion twice keeps the one waiting.
  suggest: write('Suggest a change', { idempotent: true }),
  feedback: write('Send feedback to Shiro', { idempotent: true, openWorld: true }),
  account: read('Plan, storage and usage'),
  files: write('Download and upload links', { openWorld: true }),
  members: write('Co-authors and roles', { destructive: true, openWorld: true }),
  pen_names: write('Pen names and author pages', { destructive: true, openWorld: true }),
  rhythm: write('How the writer counts their writing', { idempotent: true }),
  readers: write('Reader list and questions', { destructive: true, openWorld: true }),
  plugins: write('Plugins', { openWorld: true }),
  series: write('Series', { idempotent: true }),
  // Shiro's views in the client (MCP Apps, views/tools.ts)
  overview: read('Book overview'),
  review: read('Changes waiting for you'),
  reading: read('Read a chapter'),
  // Called only by the view, on the writer's click (views/tools.ts). Applying replaces the book's
  // text and rejecting throws a proposal away; a change that no longer waits is skipped, so a
  // second click on either changes nothing (applyProposal).
  review_apply: write('Apply a change', { destructive: true, idempotent: true }),
  review_reject: write('Reject a change', { destructive: true, idempotent: true }),
}

/**
 * A tool's title and hints as offered. `reads`: the half of a tool that only reads (`<name>_read`).
 * The hints say what the tool does once it runs. An agent that only suggests is not offered the
 * tools that change the book (server.ts), so its hints are those of the tools it has.
 */
export function toolMeta(name: string, o: { reads?: boolean } = {}): ToolMeta {
  const base = o.reads ? name.replace(/_read$/, '') : name
  const m = TOOL_META[base]
  if (!m) throw new Error(`No title and hints for the tool ${base} (packages/ai/src/mcp/meta.ts).`)
  if (o.reads) return { ...read(`${m.title} (read only)`, m.openWorld) }
  return m
}

/** What a tool's MCP registration says about it. */
export function annotationsOf(name: string, o: { reads?: boolean } = {}) {
  const m = toolMeta(name, o)
  return {
    title: m.title,
    annotations: {
      title: m.title,
      readOnlyHint: m.readOnly,
      destructiveHint: m.destructive,
      idempotentHint: m.idempotent,
      openWorldHint: m.openWorld,
    },
  }
}

/**
 * What a read-only connection may call (the `shiro.read` scope on Shiro Cloud): a whole tool when
 * it only reads, else the actions of it that change nothing. A tool with none is not offered.
 */
export const READ_ACTIONS: Record<string, 'all' | readonly string[]> = {
  read: 'all',
  search: 'all',
  count: 'all',
  check: 'all',
  account: 'all',
  skill: ['list', 'load'],
  labels: ['list'],
  entries: ['list'],
  folders: ['list'],
  media: ['list', 'view'],
  maps: ['read', 'distance'],
  style_sheet: ['read'],
  language: ['list', 'read'],
  whiteboard: ['list', 'read'],
  stash: ['list'],
  book: ['get'],
  pages: ['list'],
  comments: ['list', 'read'],
  suggestions: ['list'],
  passes: ['list', 'status'],
  alternatives: ['list', 'read', 'compare'],
  beta_reads: ['list', 'readers', 'summary', 'comments'],
  inbox: ['list', 'read'],
  translations: ['list', 'read', 'glossary'],
  adapt: ['brief', 'status'],
  story: ['facts', 'knowledge', 'findings', 'marks'],
  fields: ['list'],
  trash: ['list'],
  history: ['list', 'read'],
  import: ['preview'],
  project: ['card', 'list', 'deleted', 'focus', 'search'],
  snapshots: ['list', 'compare', 'versions', 'version'],
  goals: ['get', 'history'],
  publish: ['get'],
  proposals: ['list', 'read'],
  files: ['list', 'link'],
  members: ['list'],
  pen_names: ['list', 'page'],
  rhythm: ['get'],
  readers: ['list', 'questions'],
  plugins: ['list'],
  series: ['get'],
  export: ['list', 'get', 'styles', 'style', 'check'],
  overview: 'all',
  reading: 'all',
  review: 'all',
}

/** Whether a read-only connection may make this call. */
export function readsOnly(tool: string, input: Record<string, unknown>): boolean {
  const r = READ_ACTIONS[tool]
  if (!r) return false
  if (r === 'all') return true
  const action = input.action ?? input.what ?? input.mode
  return typeof action === 'string' && r.includes(action)
}

/**
 * What an agent is doing in a book, for its face on the writer's devices: reading it, exporting
 * it (a file made from it, the book unchanged), changing it or making a take.
 */
export type AgentDoing = 'alternative' | 'change' | 'export' | 'read'
export const AGENT_DOINGS: readonly AgentDoing[] = ['alternative', 'change', 'export', 'read']

/**
 * What one tool call has an agent doing: the half of a tool that only reads (`<name>_read`) and
 * the actions that change nothing read, and so does opening a book (`project open`, which only
 * changes the book the agent works on); compiling and exporting make a file; `alternatives`
 * otherwise makes or picks a take.
 */
export function doingOf(tool: string, input: Record<string, unknown>): AgentDoing {
  const name = tool.endsWith('_read') ? tool.slice(0, -'_read'.length) : tool
  if (tool.endsWith('_read') || readsOnly(name, input)) return 'read'
  if (name === 'project' && input.action === 'open') return 'read'
  if (name === 'compile' || (name === 'export' && input.action === 'export')) return 'export'
  return name === 'alternatives' ? 'alternative' : 'change'
}

const WEIGHT: Record<AgentDoing, number> = { read: 0, export: 1, change: 2, alternative: 3 }

/**
 * What a JSON-RPC message (or batch) has an agent doing, from its tool calls: a take over a
 * change over a read. Null when it calls no tool.
 */
export function agentDoing(message: unknown): AgentDoing | null {
  let doing: AgentDoing | null = null
  for (const m of Array.isArray(message) ? message : [message]) {
    const r = m as { method?: unknown; params?: { name?: unknown; arguments?: unknown } } | null
    if (r?.method !== 'tools/call' || typeof r.params?.name !== 'string') continue
    const args = r.params.arguments
    const d = doingOf(
      r.params.name,
      args && typeof args === 'object' ? (args as Record<string, unknown>) : {},
    )
    if (!doing || WEIGHT[d] > WEIGHT[doing]) doing = d
  }
  return doing
}

/**
 * Where in the book one of an agent's calls works, as the call names it: a scene (or a note), a
 * chapter or part, or a Notebook page (World, Research), by id or by title, for the devices to find
 * in the book they have open. `part` says what of it: its text or its details (description, beats,
 * properties…). Shown on the agent's pill and card, and followed by whoever follows the agent.
 */
export interface AgentPlace {
  kind: 'scene' | 'chapter' | 'entry'
  ref: string
  part?: 'text' | 'details'
  /**
   * A chapter read a page at a time: the scene this page starts at, by its number in the chapter
   * (`read`'s `from`), so whoever follows the agent turns the page with it.
   */
  from?: number
}

/** The longest name of a place kept: past it, a call names no place. */
const PLACE_MAX = 200
const refOf = (x: unknown): string | null => {
  if (typeof x !== 'string') return null
  const r = x.trim()
  return r && r.length <= PLACE_MAX ? r : null
}

/** A page of a chapter, as `read` counts its scenes: a whole number from 2 up, else none. */
const pageOf = (x: unknown): number | undefined =>
  typeof x === 'number' && Number.isInteger(x) && x > 1 && x <= 10_000 ? x : undefined

/** The place one tool call works in, or null for a call about the whole book (or none). */
export function placeOf(tool: string, input: Record<string, unknown>): AgentPlace | null {
  const name = tool.endsWith('_read') ? tool.slice(0, -'_read'.length) : tool
  const at = (
    kind: AgentPlace['kind'],
    ref: unknown,
    part?: AgentPlace['part'],
    from?: number,
  ): AgentPlace | null => {
    const r = refOf(ref)
    return r ? { kind, ref: r, ...(part ? { part } : {}), ...(from ? { from } : {}) } : null
  }
  switch (name) {
    case 'read':
      if (input.what === 'scene' || input.what === 'note') return at('scene', input.id, 'text')
      if (input.what === 'chapter') return at('chapter', input.id, 'text', pageOf(input.from))
      if (input.what === 'entry') return at('entry', input.id)
      // One chapter or part outlined alone; the whole book's outline names no place.
      if (input.what === 'outline') return at('chapter', input.id)
      return null
    case 'search':
      return at('chapter', input.chapter)
    case 'structure': {
      // A chapter is named as `folder`, or as `scene` when no scene has that name: the devices
      // look for a scene first, then a chapter.
      const named = at('chapter', input.folder, 'details') ?? at('scene', input.scene, 'details')
      if (named) return named
      // A scene, chapter or part being made is found by its title once it is in the book.
      const makes = typeof input.action === 'string' && input.action.startsWith('create')
      return makes ? at('scene', input.title, 'details') : null
    }
    case 'note':
      // A note being made is found by its title once it is there; a note folder is no page.
      return input.action === 'create_folder' ? null : at('scene', input.title, 'text')
    case 'labels': {
      const scenes = Array.isArray(input.scenes) ? input.scenes : []
      return at('scene', scenes[scenes.length - 1], 'details')
    }
    case 'entries':
      return at('entry', input.name)
    case 'media':
      return at('scene', input.scene, 'text') ?? at('entry', input.entry)
    case 'maps':
      return at('entry', input.entry)
    case 'language':
      return at('entry', input.language)
    case 'replace_all':
      // Across one chapter, or the whole book (no place).
      return input.scope === 'chapter' ? at('chapter', input.chapter, 'text') : null
    case 'suggest': {
      // The change it suggests, as the tool that would have made it names its place: the last of
      // several, as a batch of calls.
      const one = (c: unknown): AgentPlace | null => {
        if (!c || typeof c !== 'object' || Array.isArray(c)) return null
        const x = c as Record<string, unknown>
        const inner = x.input
        return (
          at('scene', x.scene, 'text') ??
          (typeof x.tool === 'string' &&
          x.tool !== 'suggest' &&
          inner &&
          typeof inner === 'object' &&
          !Array.isArray(inner)
            ? placeOf(x.tool, inner as Record<string, unknown>)
            : null)
        )
      }
      let place = one(input)
      for (const c of Array.isArray(input.changes) ? input.changes.slice(0, 50) : [])
        place = one(c) ?? place
      return place
    }
  }
  return at('scene', input.scene, 'text') ?? at('entry', input.entry)
}

/**
 * Where a JSON-RPC message (or batch) has an agent working: the place of its last tool call that
 * names one. Null when none does.
 */
export function agentPlace(message: unknown): AgentPlace | null {
  let place: AgentPlace | null = null
  for (const m of Array.isArray(message) ? message : [message]) {
    const r = m as { method?: unknown; params?: { name?: unknown; arguments?: unknown } } | null
    if (r?.method !== 'tools/call' || typeof r.params?.name !== 'string') continue
    const args = r.params.arguments
    place =
      placeOf(
        r.params.name,
        args && typeof args === 'object' && !Array.isArray(args)
          ? (args as Record<string, unknown>)
          : {},
      ) ?? place
  }
  return place
}
