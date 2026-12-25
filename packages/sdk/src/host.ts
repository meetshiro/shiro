import type { Permission, PluginManifest } from './manifest'
import { PLUGIN_EVENTS } from './types'
import { connect, type Port } from './protocol'
import type {
  AiRequest,
  AnalyzerComment,
  CheckIssue,
  CheckRequest,
  CommentDraft,
  CommentInfo,
  ExportResult,
  FetchAnswer,
  FieldChange,
  FieldsSuggestion,
  FocusInfo,
  ImageRequest,
  ImportFile,
  ImportResult,
  InsertSuggestion,
  MediaResult,
  OutlineRow,
  PassesInfo,
  PluginEvent,
  TaskDraft,
  ProjectInfo,
  NewScene,
  Scene,
  StructureView,
  Suggestion,
  UiNode,
  VideoRequest,
  WorldChange,
  WorldEntryInfo,
  EngineDate,
  ReadingDraft,
  StoryCheckContext,
  StoryCheckFinding,
  StoryFact,
  StoryFinding,
  StoryQueryResult,
} from './types'

/** What a script check is given, without the query function the worker adds. */
export type StoryCheckInput = Omit<StoryCheckContext, 'query'>

/** What the app gives plugins; the host checks permissions before each call reaches it. */
export interface HostServices {
  project(): Promise<ProjectInfo>
  outline(): Promise<OutlineRow[]>
  scene(id: string): Promise<Scene>
  focus?(): Promise<FocusInfo>
  worldList?(kind?: string): Promise<WorldEntryInfo[]>
  worldEntry?(id: string): Promise<WorldEntryInfo>
  worldPropose?(plugin: PluginManifest, changes: WorldChange[]): Promise<number>
  comments?(scene?: string): Promise<CommentInfo[]>
  addComment?(plugin: PluginManifest, c: CommentDraft): Promise<string>
  /** The revision passes and where every scene is in them. */
  passes?(): Promise<PassesInfo>
  /** Adds a task to the writer's Worklist; returns its id. */
  addTask?(plugin: PluginManifest, t: TaskDraft): Promise<string>
  /** Saves the changes as a proposal from the plugin and returns its id. */
  suggest(plugin: PluginManifest, changes: Suggestion[]): Promise<string>
  insert?(plugin: PluginManifest, s: InsertSuggestion): Promise<string>
  fields?(plugin: PluginManifest, s: FieldsSuggestion): Promise<string>
  /** Writes declared fields directly, as one step the writer can undo. */
  setFields?(plugin: PluginManifest, changes: FieldChange[]): Promise<void>
  /** Adds an empty scene with its synopsis and declared fields; returns its id. */
  addScene?(plugin: PluginManifest, s: NewScene): Promise<string>
  /** The book laid out by its structure, or by the structure a check is showing. */
  structure?(): Promise<StructureView | null>
  /** Closes the check the board is showing. */
  closeCheck?(): Promise<void>
  fetch(
    url: string,
    init: { method: string; headers: Record<string, string>; body?: string },
  ): Promise<FetchAnswer>
  ai(
    prompt: string,
    opts: Omit<AiRequest, 'prompt'> & { plugin?: PluginManifest; onText?: (t: string) => void },
  ): Promise<string>
  runAction?(
    plugin: PluginManifest,
    action: string,
    o: { form?: Record<string, unknown>; guide?: string },
  ): Promise<unknown>
  image?(plugin: PluginManifest, r: ImageRequest): Promise<MediaResult>
  video?(plugin: PluginManifest, r: VideoRequest): Promise<MediaResult>
  storageGet?(plugin: PluginManifest, key: string): Promise<unknown>
  storageSet?(plugin: PluginManifest, key: string, value: unknown): Promise<void>
  notify(plugin: PluginManifest, text: string): Promise<void>
  /** Asks the writer once per host whether the plugin may reach it. */
  approveHost(plugin: PluginManifest, host: string): Promise<boolean>
  /** A panel asked to be drawn again. */
  refreshPanel?(plugin: PluginManifest, panel: string): void
  /** A command opened a panel. */
  openPanel?(plugin: PluginManifest, panel: string): void
  /** The script sent data to an open HTML panel. */
  postPanel?(plugin: PluginManifest, panel: string, data: unknown): void
  // Story data (docs/analysis 20.2); hidden scenes and entries are never given.
  query?(q: unknown): Promise<StoryQueryResult>
  facts?(o: { type?: string; subject?: string; at?: string }): Promise<StoryFact[]>
  findings?(o: { check?: string; scene?: string }): Promise<StoryFinding[]>
  ledger?(o: Record<string, string | undefined>): Promise<Record<string, unknown>[]>
  marks?(o: { scene?: string; kind?: string }): Promise<Record<string, unknown>[]>
  analysisStatus?(): Promise<Record<string, unknown>>
  /** Adds found readings from the plugin, which wait for the writer. */
  addReadings?(plugin: PluginManifest, readings: ReadingDraft[]): Promise<number>
  addMark?(plugin: PluginManifest, m: { scene: string; quote: string; kind: string }): Promise<void>
  runAnalysis?(plugin: PluginManifest, id: string, scope?: string): Promise<void>
}

export class PermissionError extends Error {}

/** Whether `hostname` is one of the manifest's hosts (`*.example.com` covers subdomains). */
export function hostAllowed(hosts: string[] | undefined, hostname: string) {
  return (hosts ?? []).some((h) =>
    h.startsWith('*.') ? hostname.endsWith(h.slice(1)) && hostname !== h.slice(2) : hostname === h,
  )
}

const MAX_SUGGESTIONS = 200
/** A call the plugin does not answer in this time fails (plugins spec section 6.1). */
export const CALL_TIMEOUT = 30_000
/** After this many failures in a row, the plugin is paused. */
export const MAX_FAILURES = 3
/** Paragraphs in one call to a checker, and issues it may return for them. */
export const MAX_CHECK_PARAGRAPHS = 200
export const MAX_CHECK_ISSUES = 1000
/** Each plugin's own store, per project. */
export const STORAGE_BYTES = 1_000_000

export type Registered = Record<
  | 'commands'
  | 'exporters'
  | 'importers'
  | 'analyzers'
  | 'checkers'
  | 'variables'
  | 'tools'
  | 'panels'
  | 'storyChecks'
  | 'templates'
  | 'calendars'
  | 'views',
  string[]
>

/** A script check answers within this (docs/analysis 20.2). */
export const STORY_CHECK_TIMEOUT = 2_000
/** The most findings one script check may return. */
export const MAX_STORY_FINDINGS = 500

/**
 * Shiro's side of one running plugin: answers its calls within its manifest, and runs what it
 * registered when the writer asks.
 */
export function createPluginHost(
  manifest: PluginManifest,
  port: Port,
  services: HostServices,
  opts: { timeout?: number; onPaused?: (reason: string) => void } = {},
) {
  const approved = new Map<string, boolean>()
  /** Hosts the writer is being asked about right now. */
  const asking = new Map<string, Promise<boolean>>()
  const subscribed = new Set<PluginEvent>()
  let registered: Registered | null = null
  let markReady: () => void = () => {}
  const ready = new Promise<void>((r) => (markReady = r))
  let failures = 0
  let paused = false
  let lastUsed = Date.now()

  const need = (...ps: Permission[]) => {
    for (const p of ps)
      if (!manifest.permissions.includes(p))
        throw new PermissionError(`${manifest.name} did not ask for the ${p} permission`)
  }
  const str = (v: unknown, what: string) => {
    if (typeof v !== 'string' || !v) throw new Error(`${what} is required`)
    return v
  }
  const missing = (what: string) => {
    throw new Error(`This version of Shiro cannot ${what}`)
  }
  const c = manifest.contributes
  const declared = <T extends { id: string }>(l?: (string | T)[]) =>
    (l ?? []).filter((x): x is T => typeof x !== 'string')

  const rpc = connect(port, {
    'data.query': (p) => (
      need('read'),
      services.query?.((p as { query?: unknown })?.query) ?? missing('read story data')
    ),
    'facts.list': (p) => (
      need('read'),
      services.facts?.((p ?? {}) as { type?: string }) ?? missing('read facts')
    ),
    'facts.at': (p) => (
      need('read'),
      services.facts?.({ at: str((p as { position?: unknown })?.position, 'A position') }) ??
        missing('read facts')
    ),
    'findings.list': (p) => (
      need('read'),
      services.findings?.((p ?? {}) as { check?: string }) ?? missing('read findings')
    ),
    'ledger.list': (p) => (
      need('read'),
      services.ledger?.((p ?? {}) as Record<string, string>) ?? missing('read the ledger')
    ),
    'marks.list': (p) => (
      need('read'),
      services.marks?.((p ?? {}) as { scene?: string }) ?? missing('read marks')
    ),
    'analysis.status': () => (
      need('read'),
      services.analysisStatus?.() ?? missing('say what Shiro is reading')
    ),
    async 'analysis.run'(p) {
      need('read')
      const x = (p ?? {}) as { id?: unknown; scope?: unknown }
      const id = str(x.id, 'An analyzer id')
      if (!(manifest.actions ?? []).length && !(c.trackers ?? []).length)
        throw new Error(`${manifest.name} has no analyzers`)
      await (services.runAnalysis?.(
        manifest,
        id,
        typeof x.scope === 'string' ? x.scope : undefined,
      ) ?? missing('run analyzers'))
      return null
    },
    async 'ledger.add'(p) {
      need('suggest')
      const list = (p as { readings?: unknown })?.readings
      if (!Array.isArray(list) || !list.length) throw new Error('Add at least one reading')
      if (list.length > MAX_SUGGESTIONS)
        throw new Error(`At most ${MAX_SUGGESTIONS} readings at once`)
      const readings: ReadingDraft[] = (list as Record<string, unknown>[]).map((x) => ({
        scope: str(x?.scope, 'A scope'),
        key: str(x?.key, 'A key'),
        value: x.value ?? null,
        ...(typeof x.subject === 'string' ? { subject: x.subject } : {}),
        ...(typeof x.quote === 'string' ? { quote: x.quote.slice(0, 1000) } : {}),
        ...(typeof x.from === 'string' ? { from: x.from } : {}),
        ...(typeof x.until === 'string' ? { until: x.until } : {}),
      }))
      return {
        added: (await services.addReadings?.(manifest, readings)) ?? missing('add readings'),
      }
    },
    async 'facts.record'(p) {
      need('suggest')
      const x = (p ?? {}) as Record<string, unknown>
      const from = str(x.from, 'A position')
      const r: ReadingDraft = {
        scope: from,
        key: `fact:${str(x.type, 'A fact type')}`,
        subject: str(x.subject, 'A subject'),
        value: x.value ?? null,
        from,
        ...(typeof x.quote === 'string' ? { quote: x.quote.slice(0, 1000) } : {}),
      }
      await (services.addReadings?.(manifest, [r]) ?? missing('record facts'))
      return null
    },
    async 'marks.add'(p) {
      need('comment')
      const x = (p ?? {}) as Record<string, unknown>
      await (services.addMark?.(manifest, {
        scene: str(x.scene, 'A scene id'),
        quote: str(x.quote, 'The passage'),
        kind: str(x.kind, 'A mark kind'),
      }) ?? missing('add marks'))
      return null
    },
    ready(p) {
      const r = p as Record<string, unknown>
      const pick = (v: unknown, declared: { id: string }[] = []) =>
        (Array.isArray(v) ? v : []).filter(
          (id): id is string => typeof id === 'string' && declared.some((d) => d.id === id),
        )
      registered = {
        commands: pick(r.commands, c.commands),
        exporters: pick(r.exporters, c.exporters),
        importers: pick(r.importers, c.importers),
        analyzers: pick(r.analyzers, c.analyzers),
        checkers: pick(r.checkers, c.checkers),
        variables: pick(r.variables, c.variables),
        tools: pick(r.tools, c.tools),
        panels: pick(
          r.panels,
          (c.panels ?? []).filter((x) => !x.html),
        ),
        storyChecks: pick(
          r.storyChecks,
          declared(c.storyChecks).filter((x) => !x.template),
        ),
        templates: pick(
          r.templates,
          declared(c.storyChecks).filter((x) => x.template),
        ),
        calendars: pick(r.calendars, declared(c.calendars)),
        views: pick(r.views, declared(c.views)),
      }
      markReady()
      return null
    },
    project: () => (need('read'), services.project()),
    outline: () => (need('read'), services.outline()),
    scene: (p) => (need('read'), services.scene(str((p as { id?: unknown })?.id, 'A scene id'))),
    focus: () => (need('read'), services.focus?.() ?? missing('say where the writer is')),
    'world.list': (p) => (
      need('read'),
      services.worldList?.((p as { kind?: string })?.kind) ?? missing('read World')
    ),
    'world.entry': (p) => (
      need('read'),
      services.worldEntry?.(str((p as { id?: unknown })?.id, 'An entry id')) ??
        missing('read World')
    ),
    async 'world.propose'(p) {
      need('suggest')
      const list = (p as { changes?: unknown })?.changes
      if (!Array.isArray(list) || !list.length) throw new Error('Propose at least one change')
      const changes = (list as Record<string, unknown>[]).slice(0, MAX_SUGGESTIONS).map((x) => ({
        entry: str(x?.entry, 'An entry name'),
        ...(typeof x.kind === 'string' ? { kind: x.kind } : {}),
        field: str(x?.field, 'A field'),
        value: str(x?.value, 'A value'),
        quote: str(x?.quote, 'The sentence it comes from'),
        scene: str(x?.scene, 'A scene id'),
      }))
      return {
        proposals:
          (await services.worldPropose?.(manifest, changes)) ?? missing('propose World changes'),
      }
    },
    'comments.list': (p) => (
      need('read'),
      services.comments?.((p as { scene?: string })?.scene) ?? missing('read comments')
    ),
    async 'comments.add'(p) {
      need('comment')
      const x = (p ?? {}) as Record<string, unknown>
      const d: CommentDraft = {
        scene: str(x.scene, 'A scene id'),
        quote: typeof x.quote === 'string' ? x.quote : '',
        text: str(x.text, 'The comment').slice(0, 4000),
      }
      return { id: (await services.addComment?.(manifest, d)) ?? missing('add comments') }
    },
    'passes.list': () => (need('read'), services.passes?.() ?? missing('read passes')),
    async 'tasks.add'(p) {
      need('comment')
      const x = (p ?? {}) as Record<string, unknown>
      const due = typeof x.due === 'string' ? x.due : undefined
      if (due !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(due))
        throw new Error('A due day is written YYYY-MM-DD')
      const t: TaskDraft = {
        scene: str(x.scene, 'A scene id'),
        quote: typeof x.quote === 'string' ? x.quote : '',
        text: str(x.text, 'The task').slice(0, 4000),
        ...(typeof x.pass === 'string' && x.pass ? { pass: x.pass } : {}),
        ...(due ? { due } : {}),
      }
      return { id: (await services.addTask?.(manifest, t)) ?? missing('add tasks') }
    },
    async suggest(p) {
      need('suggest')
      const list = (p as { changes?: unknown })?.changes
      if (!Array.isArray(list) || !list.length) throw new Error('Suggest at least one change')
      if (list.length > MAX_SUGGESTIONS)
        throw new Error(`At most ${MAX_SUGGESTIONS} changes at once`)
      const changes: Suggestion[] = list.map((x: Record<string, unknown>) => ({
        scene: str(x?.scene, 'A scene id'),
        find: str(x?.find, 'The text to find'),
        replace: typeof x.replace === 'string' ? x.replace : '',
        ...(typeof x.note === 'string' ? { note: x.note } : {}),
      }))
      return { proposal: await services.suggest(manifest, changes) }
    },
    async insert(p) {
      need('suggest')
      const x = (p ?? {}) as Record<string, unknown>
      const s: InsertSuggestion = {
        scene: str(x.scene, 'A scene id'),
        after: typeof x.after === 'string' ? x.after : '',
        text: str(x.text, 'The text'),
      }
      return { proposal: (await services.insert?.(manifest, s)) ?? missing('insert text') }
    },
    async fields(p) {
      need('suggest')
      const x = (p ?? {}) as Record<string, unknown>
      const values = (x.values && typeof x.values === 'object' ? x.values : {}) as Record<
        string,
        unknown
      >
      const keys = ['synopsis', 'pov', 'location', 'time', 'cast', 'beats']
      const s: FieldsSuggestion = {
        scene: str(x.scene, 'A scene id'),
        values: Object.fromEntries(Object.entries(values).filter(([k]) => keys.includes(k))),
      }
      return { proposal: (await services.fields?.(manifest, s)) ?? missing('fill fields') }
    },
    async 'fields.set'(p) {
      need('fields')
      const list = (p as { changes?: unknown })?.changes
      if (!Array.isArray(list) || !list.length) throw new Error('Write at least one field')
      if (list.length > MAX_SUGGESTIONS)
        throw new Error(`At most ${MAX_SUGGESTIONS} fields at once`)
      const changes: FieldChange[] = (list as Record<string, unknown>[]).map((x) => {
        const field = str(x?.field, 'A field')
        if (!manifest.fields?.includes(field))
          throw new PermissionError(`${manifest.name} did not declare the field "${field}"`)
        return { scene: str(x?.scene, 'A scene id'), field, value: x.value ?? null }
      })
      await (services.setFields?.(manifest, changes) ?? missing('write fields'))
      return null
    },
    async 'scenes.add'(p) {
      need('fields')
      const x = (p ?? {}) as Record<string, unknown>
      const fields = (x.fields && typeof x.fields === 'object' ? x.fields : {}) as Record<
        string,
        unknown
      >
      for (const k of Object.keys(fields))
        if (!manifest.fields?.includes(k))
          throw new PermissionError(`${manifest.name} did not declare the field "${k}"`)
      const s: NewScene = {
        after: typeof x.after === 'string' ? x.after : '',
        title: str(x.title, 'A title').slice(0, 200),
        ...(typeof x.synopsis === 'string' ? { synopsis: x.synopsis.slice(0, 4000) } : {}),
        fields,
      }
      return { id: (await services.addScene?.(manifest, s)) ?? missing('add scenes') }
    },
    'structure.book': () => (need('read'), services.structure?.() ?? missing('read structures')),
    async 'structure.closeCheck'() {
      need('read')
      await (services.closeCheck?.() ?? missing('read structures'))
      return null
    },
    async fetch(p) {
      need('network')
      const r = p as { url?: unknown; method?: unknown; headers?: unknown; body?: unknown }
      const url = new URL(str(r.url, 'A URL'))
      if (url.protocol !== 'https:')
        throw new PermissionError('Plugins reach the network over https only')
      if (!hostAllowed(manifest.hosts, url.hostname))
        throw new PermissionError(`${url.hostname} is not in ${manifest.name}’s manifest`)
      if (!approved.has(url.hostname)) {
        // Requests to a new host started together share one question to the writer.
        let asked = asking.get(url.hostname)
        if (!asked) {
          asked = services
            .approveHost(manifest, url.hostname)
            .finally(() => asking.delete(url.hostname))
          asking.set(url.hostname, asked)
        }
        approved.set(url.hostname, await asked)
      }
      if (!approved.get(url.hostname))
        throw new PermissionError(`The writer did not allow ${url.hostname}`)
      const headers: Record<string, string> = {}
      if (r.headers && typeof r.headers === 'object')
        for (const [k, v] of Object.entries(r.headers)) if (typeof v === 'string') headers[k] = v
      return services.fetch(url.toString(), {
        method: typeof r.method === 'string' ? r.method.toUpperCase() : 'GET',
        headers,
        ...(typeof r.body === 'string' ? { body: r.body } : {}),
      })
    },
    ai(p) {
      need('ai')
      const r = (p ?? {}) as Record<string, unknown>
      const kind = ['write', 'rewrite', 'analyze', 'chat'].find(
        (k) => k === r.kind,
      ) as AiRequest['kind']
      const stream = typeof r.stream === 'number' ? r.stream : null
      return services.ai(str(r.prompt, 'A prompt'), {
        plugin: manifest,
        ...(kind ? { kind } : {}),
        ...(typeof r.system === 'string' ? { system: r.system } : {}),
        ...(r.schema && typeof r.schema === 'object'
          ? { schema: r.schema as Record<string, unknown> }
          : {}),
        ...(typeof r.temperature === 'number' ? { temperature: r.temperature } : {}),
        ...(stream !== null
          ? {
              onText: (text: string) =>
                void rpc.call('stream', { id: stream, text }).catch(() => {}),
            }
          : {}),
      })
    },
    'ai.run'(p) {
      need('ai')
      const r = (p ?? {}) as Record<string, unknown>
      const action = str(r.action, 'An action id')
      if (!(manifest.actions ?? []).length) throw new Error(`${manifest.name} has no actions`)
      return (
        services.runAction?.(manifest, action, {
          ...(r.form && typeof r.form === 'object'
            ? { form: r.form as Record<string, unknown> }
            : {}),
          ...(typeof r.guide === 'string' ? { guide: r.guide } : {}),
        }) ?? missing('run actions')
      )
    },
    'media.image'(p) {
      need('media')
      const r = (p ?? {}) as Record<string, unknown>
      return (
        services.image?.(manifest, {
          prompt: str(r.prompt, 'A prompt'),
          ...(typeof r.aspect === 'string' ? { aspect: r.aspect as ImageRequest['aspect'] } : {}),
        }) ?? missing('make images')
      )
    },
    'media.video'(p) {
      need('media')
      const r = (p ?? {}) as Record<string, unknown>
      return (
        services.video?.(manifest, {
          image: str(r.image, 'An image'),
          ...(r.seconds === 10 ? { seconds: 10 as const } : { seconds: 5 as const }),
          ...(typeof r.aspect === 'string' ? { aspect: r.aspect as VideoRequest['aspect'] } : {}),
        }) ?? missing('make clips')
      )
    },
    'storage.get'(p) {
      need('storage')
      return (
        services.storageGet?.(manifest, str((p as { key?: unknown })?.key, 'A key')) ??
        missing('keep data')
      )
    },
    async 'storage.set'(p) {
      need('storage')
      const r = (p ?? {}) as { key?: unknown; value?: unknown }
      const size = JSON.stringify(r.value ?? null).length
      if (size > STORAGE_BYTES) throw new Error('A plugin keeps at most 1 MB')
      await (services.storageSet?.(manifest, str(r.key, 'A key'), r.value) ?? missing('keep data'))
      return null
    },
    subscribe(p) {
      need('read')
      const e = (p as { event?: unknown })?.event
      if (PLUGIN_EVENTS.includes(e as PluginEvent)) subscribed.add(e as PluginEvent)
      return null
    },
    'panel-refresh'(p) {
      need('ui')
      services.refreshPanel?.(manifest, str((p as { id?: unknown })?.id, 'A panel'))
      return null
    },
    'panel-open'(p) {
      need('ui')
      const id = str((p as { id?: unknown })?.id, 'A panel')
      if (!manifest.contributes.panels?.some((x) => x.id === id))
        throw new Error(`No panel ${id} in ${manifest.name}`)
      services.openPanel?.(manifest, id)
      return null
    },
    'panel-post'(p) {
      need('ui')
      const r = (p ?? {}) as { id?: unknown; data?: unknown }
      if (JSON.stringify(r.data ?? null).length > STORAGE_BYTES)
        throw new Error('A panel message is at most 1 MB')
      services.postPanel?.(manifest, str(r.id, 'A panel'), r.data)
      return null
    },
    notify: (p) =>
      services.notify(manifest, str((p as { text?: unknown })?.text, 'A message').slice(0, 280)),
  })

  /** A call into the plugin: it must have registered `id`, answer in time, and not be paused. */
  async function call<T>(
    kind: keyof Registered,
    id: string,
    method: string,
    params: object,
    timeout = opts.timeout ?? CALL_TIMEOUT,
  ) {
    if (paused) throw new Error(`${manifest.name} is paused after failing ${MAX_FAILURES} times`)
    let timer: ReturnType<typeof setTimeout> | undefined
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error(`${manifest.name} did not answer in time`)),
        timeout,
      )
    })
    late.catch(() => undefined)
    /** A failed call counts toward the pause. */
    const counted = async <R>(work: Promise<R>): Promise<R> => {
      try {
        return await Promise.race([work, late])
      } catch (e) {
        if (++failures >= MAX_FAILURES) {
          paused = true
          opts.onPaused?.((e as Error).message)
        }
        throw e
      }
    }
    try {
      // A script that threw before it registered anything never becomes ready: that wait is
      // inside the time limit too, or the call would never end.
      await counted(ready)
      if (!registered![kind].includes(id))
        throw new Error(`No ${kind.slice(0, -1)} ${id} in ${manifest.name}`)
      lastUsed = Date.now()
      const r = await counted(rpc.call<T>(method, { id, ...params }))
      failures = 0
      return r
    } finally {
      clearTimeout(timer)
      lastUsed = Date.now()
    }
  }

  return {
    manifest,
    ready,
    /** What the plugin registered, limited to what it declared. */
    get registered() {
      return registered
    },
    get paused() {
      return paused
    },
    /** When it last ran something, to stop it after a while idle. */
    get lastUsed() {
      return lastUsed
    },
    runCommand: (id: string) => call<null>('commands', id, 'command', {}).then(() => undefined),
    async runExporter(id: string): Promise<ExportResult> {
      const r = await call<ExportResult>('exporters', id, 'export', {})
      if (!r || (typeof r.data !== 'string' && !(r.data instanceof Uint8Array)))
        throw new Error(`${manifest.name} returned no file`)
      return r
    },
    async runImporter(id: string, file: ImportFile): Promise<ImportResult> {
      const r = await call<ImportResult>('importers', id, 'import', { file })
      if (!r || !Array.isArray(r.scenes)) throw new Error(`${manifest.name} returned nothing`)
      return r
    },
    async runAnalyzer(id: string, place: { scene?: string; chapter?: string }) {
      const r = await call<AnalyzerComment[]>('analyzers', id, 'analyze', { place })
      return Array.isArray(r) ? r.slice(0, 50) : []
    },
    /**
     * Runs a checker on paragraphs. Only issues that fall inside their paragraph and name one of
     * the checker's declared rules are kept.
     */
    async runChecker(id: string, request: CheckRequest): Promise<CheckIssue[]> {
      need('read')
      const checker = c.checkers?.find((x) => x.id === id)
      if (!checker) throw new Error(`No checker ${id} in ${manifest.name}`)
      const paragraphs = request.paragraphs.slice(0, MAX_CHECK_PARAGRAPHS)
      const r = await call<unknown>('checkers', id, 'check', {
        request: {
          language: request.language,
          ...(request.spelling ? { spelling: request.spelling } : {}),
          locale: request.locale,
          paragraphs,
        },
      })
      if (!Array.isArray(r)) return []
      const rules = new Set(checker.rules.map((x) => x.id))
      const out: CheckIssue[] = []
      for (const x of r.slice(0, MAX_CHECK_ISSUES) as Record<string, unknown>[]) {
        const text = paragraphs[x?.paragraph as number]
        const { start, end } = x ?? {}
        if (
          text === undefined ||
          !Number.isInteger(start) ||
          !Number.isInteger(end) ||
          (start as number) < 0 ||
          (end as number) <= (start as number) ||
          (end as number) > text.length ||
          typeof x.rule !== 'string' ||
          !rules.has(x.rule) ||
          typeof x.message !== 'string'
        )
          continue
        const replacements = Array.isArray(x.replacements)
          ? x.replacements
              .filter((v): v is string => typeof v === 'string' && v.length <= 200)
              .slice(0, 6)
          : []
        out.push({
          paragraph: x.paragraph as number,
          start: start as number,
          end: end as number,
          rule: x.rule,
          message: x.message.slice(0, 300),
          ...(replacements.length ? { replacements } : {}),
        })
      }
      return out
    },
    async variable(id: string): Promise<string> {
      const r = await call<unknown>('variables', id, 'variable', {})
      return typeof r === 'string' ? r : JSON.stringify(r ?? '')
    },
    runTool: (id: string, input: unknown) => call<unknown>('tools', id, 'tool', { input }),
    /** Whether the plugin listens to the writer's work (`shiro.on`): it keeps running. */
    listens: () => subscribed.size > 0,
    renderPanel: (id: string) => call<UiNode>('panels', id, 'panel', {}),
    panelAction: (panel: string, action: string, value?: unknown) =>
      call<null>('panels', panel, 'panel-action', { action, value }),
    /**
     * Runs a script check or template (docs/analysis 20.2). Findings that name passages of scenes
     * it was not given are dropped, as are malformed ones.
     */
    async runStoryCheck(
      id: string,
      ctx: StoryCheckInput,
      opts2: { template?: boolean } = {},
    ): Promise<StoryCheckFinding[]> {
      need('read')
      const r = await call<unknown>(
        opts2.template ? 'templates' : 'storyChecks',
        id,
        opts2.template ? 'story-template' : 'story-check',
        { ctx },
        opts.timeout ?? STORY_CHECK_TIMEOUT,
      )
      if (!Array.isArray(r)) return []
      const given = new Set(ctx.scenes.map((x) => x.id))
      const entries = new Set(ctx.entries.map((x) => x.id))
      const out: StoryCheckFinding[] = []
      for (const x of r.slice(0, MAX_STORY_FINDINGS) as Record<string, unknown>[]) {
        if (!x || typeof x.key !== 'string' || typeof x.message !== 'string') continue
        const passages = (Array.isArray(x.passages) ? x.passages : []) as Record<string, unknown>[]
        if (passages.some((p) => !p || !given.has(p.scene as string))) continue
        const sev = ['error', 'warning', 'note'].includes(x.severity as string)
          ? { severity: x.severity as 'warning' }
          : {}
        const subjects = Array.isArray(x.subjects)
          ? (x.subjects as unknown[]).filter((s): s is string => entries.has(s as string))
          : []
        out.push({
          key: x.key.slice(0, 200),
          message: x.message.slice(0, 500),
          passages: passages.map((p) => ({
            scene: p.scene as string,
            ...(typeof p.quote === 'string' ? { quote: p.quote.slice(0, 1000) } : {}),
          })),
          ...(subjects.length ? { subjects } : {}),
          ...sev,
        })
      }
      return out
    },
    /** Reads story times with a calendar engine; null for those it does not read. */
    async calendarParse(id: string, texts: string[]): Promise<(EngineDate | null)[]> {
      const r = await call<unknown>('calendars', id, 'calendar', { op: 'parse', texts })
      return texts.map((_, i) => {
        const d = Array.isArray(r) ? (r[i] as EngineDate | null) : null
        return d && Number.isFinite(d.minutes)
          ? { minutes: d.minutes, ...(d.timed ? { timed: true } : {}) }
          : null
      })
    },
    /** Writes minutes as dates with a calendar engine. */
    async calendarFormat(id: string, minutes: number[]): Promise<(string | null)[]> {
      const r = await call<unknown>('calendars', id, 'calendar', { op: 'format', minutes })
      return minutes.map((_, i) => {
        const v = Array.isArray(r) ? r[i] : null
        return typeof v === 'string' ? v.slice(0, 200) : null
      })
    },
    renderView: (id: string) => call<UiNode>('views', id, 'view', {}),
    viewAction: (view: string, action: string, value?: unknown) =>
      call<null>('views', view, 'panel-action', { action, value }),
    /** Tells the plugin about the writer's work, if it asked to hear about it. */
    emit(event: PluginEvent, data: unknown) {
      if (subscribed.has(event) && !paused)
        void rpc.call('event', { name: event, data }).catch(() => {})
    },
    stop() {
      rpc.close()
    },
  }
}
