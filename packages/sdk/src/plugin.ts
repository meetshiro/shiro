import { connect, type Port } from './protocol'
import type {
  AiRequest,
  BoardItem,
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
  CalendarEngine,
  ReadingDraft,
  StoryCheckContext,
  StoryCheckFinding,
  StoryFact,
  StoryFinding,
  StoryQueryResult,
} from './types'

/** A template a writer fills in with a form: its run gets the parameters in `ctx.params`. */
export interface StoryTemplate {
  run(ctx: StoryCheckContext): StoryCheckFinding[] | Promise<StoryCheckFinding[]>
}

/** The components a panel is drawn with (plugins spec section 7.1). Actions are functions. */
export interface Ui {
  stack(children: UiNode[], gap?: 'small' | 'medium'): UiNode
  list(o: { items: UiNode[]; empty?: UiNode }): UiNode
  item(o: {
    title: string
    subtitle?: string
    detail?: string
    actions?: UiNode[]
    run?: () => unknown
  }): UiNode
  detail(markdown: string): UiNode
  heading(text: string): UiNode
  text(text: string, tone?: 'muted' | 'danger'): UiNode
  form(o: {
    fields: Extract<UiNode, { type: 'form' }>['fields']
    submit: { title: string; run: (values: Record<string, unknown>) => unknown }
  }): UiNode
  button(o: { title: string; run: () => unknown; primary?: boolean }): UiNode
  action(o: { title: string; run: () => unknown }): UiNode
  tabs(tabs: { id: string; title: string; children: UiNode[] }[]): UiNode
  image(url: string, alt: string): UiNode
  video(url: string, alt: string): UiNode
  progress(value: number, label?: string): UiNode
  empty(o: { title: string; text?: string }): UiNode
  chart(o: { kind: 'bar' | 'line'; label: string; points: { x: string; y: number }[] }): UiNode
  table(columns: string[], rows: string[][]): UiNode
  /**
   * Columns of cards and dividers (a `board` panel's view). A draggable divider dropped onto a
   * card calls `onDrop` with both ids.
   */
  board(o: {
    header?: UiNode[]
    columns: { id: string; title: string; detail?: string; items: BoardItemInput[] }[]
    onDrop?: (d: { item: string; onto: string }) => unknown
  }): UiNode
  /** Draws the panel again. */
  refresh(): void
}

/** A board entry as the plugin writes it: a divider's actions are functions. */
export type BoardItemInput =
  | Extract<BoardItem, { kind: 'card' }>
  | (Omit<Extract<BoardItem, { kind: 'divider' }>, 'actions'> & {
      actions?: { title: string; run: () => unknown }[]
    })

/** What a plugin's code sees: Shiro, through the permissions its manifest declares. */
export interface Shiro {
  /** Needs `read`. */
  project(): Promise<ProjectInfo>
  /** Needs `read`. */
  outline(): Promise<OutlineRow[]>
  /** Needs `read`. */
  scene(id: string): Promise<Scene>
  /** Needs `read`: where the writer is. */
  focus(): Promise<FocusInfo>
  world: {
    /** Needs `read`: entries as of this book. */
    list(o?: { kind?: string }): Promise<WorldEntryInfo[]>
    entry(id: string): Promise<WorldEntryInfo>
    /** Needs `suggest`: changes that wait in World's review queue. */
    propose(changes: WorldChange[]): Promise<{ proposals: number }>
  }
  comments: {
    /** Needs `read`: people's comments. */
    list(o?: { scene?: string }): Promise<CommentInfo[]>
    /** Needs `comment`: private to the writer until shared. */
    add(c: CommentDraft): Promise<{ id: string }>
  }
  passes: {
    /** Needs `read`: the revision passes, their checklists and where every scene is. */
    list(): Promise<PassesInfo>
  }
  tasks: {
    /** Needs `comment`: a task on the writer's Worklist, private to them until shared. */
    add(t: TaskDraft): Promise<{ id: string }>
  }
  /** Needs `suggest`. The writer reviews them; a plugin never edits directly. */
  suggest(changes: Suggestion[]): Promise<{ proposal: string }>
  /** Needs `suggest`: new text after a passage. */
  insert(s: InsertSuggestion): Promise<{ proposal: string }>
  /** Needs `suggest`: scene fields, with the AI dot. */
  fields(s: FieldsSuggestion): Promise<{ proposal: string }>
  /**
   * Needs `fields`: writes the fields the manifest declares, directly, in one step the writer can
   * undo. Never the text or a title.
   */
  setFields(changes: FieldChange[]): Promise<void>
  scenes: {
    /** Needs `fields`: an empty scene with its synopsis and the declared fields. */
    add(s: NewScene): Promise<{ id: string }>
  }
  structure: {
    /** Needs `read`: the book laid out by its structure, or by the one a check is showing. */
    book(): Promise<StructureView | null>
    /** Needs `read`: closes the check the board is showing. */
    closeCheck(): Promise<void>
  }
  /** Needs `network`, one of the manifest's hosts, and the writer's approval for that host. */
  fetch(
    url: string,
    init?: { method?: string; headers?: Record<string, string>; body?: string },
  ): Promise<FetchAnswer>
  /** Needs `ai`: `shiro.ai(prompt)` is `shiro.ai.complete({ prompt })`. */
  ai: ((prompt: string, opts?: { system?: string }) => Promise<string>) & {
    /** Needs `ai`. Runs on the writer's model for the kind, never one the plugin names. */
    complete(r: AiRequest): Promise<string>
    /** Needs `ai`. Calls `onText` as the answer arrives. */
    stream(r: AiRequest, onText: (text: string) => void): Promise<string>
    /** Runs one of the plugin's own actions on where the writer is. */
    run(action: string, o?: { form?: Record<string, unknown>; guide?: string }): Promise<unknown>
  }
  media: {
    /** Needs `media`: the writer's image provider. */
    image(r: ImageRequest): Promise<MediaResult>
    video(r: VideoRequest): Promise<MediaResult>
  }
  storage: {
    /** Needs `storage`: up to 1 MB per plugin and project, kept with the project. */
    get<T = unknown>(key: string): Promise<T | undefined>
    set(key: string, value: unknown): Promise<void>
  }
  /** Shows a short message to the writer. */
  notify(text: string): Promise<void>
  /** Needs `read`. */
  on(event: PluginEvent, handler: (data: unknown) => unknown): void
  commands: { register(id: string, run: () => unknown | Promise<unknown>): void }
  exporters: { register(id: string, run: () => ExportResult | Promise<ExportResult>): void }
  importers: {
    register(id: string, run: (file: ImportFile) => ImportResult | Promise<ImportResult>): void
  }
  analyzers: {
    register(
      id: string,
      run: (place: {
        scene?: string
        chapter?: string
      }) => AnalyzerComment[] | Promise<AnalyzerComment[]>,
    ): void
  }
  /**
   * Needs `read`. Called as the writer types, with the paragraphs that changed; returns what to
   * underline. Keep it fast and deterministic: it runs after every pause in typing.
   */
  checkers: {
    register(id: string, run: (r: CheckRequest) => CheckIssue[] | Promise<CheckIssue[]>): void
  }
  variables: { register(id: string, run: () => string | Promise<string>): void }
  tools: { register(id: string, run: (input: unknown) => unknown): void }
  // ---------------------------------------------------------------- story data (docs/analysis 20.2)
  data: {
    /** Needs `read`: a query, text or JSON (section 9). Hidden scenes and entries are left out. */
    query(q: string | object): Promise<StoryQueryResult>
  }
  facts: {
    /** Needs `read`. */
    list(o?: { type?: string; subject?: string; at?: string }): Promise<StoryFact[]>
    /** Needs `read`: every entry's facts as of a position. */
    at(position: string): Promise<StoryFact[]>
    /** Needs `suggest`: one found fact, which waits for the writer. */
    record(f: {
      type: string
      subject: string
      value: unknown
      from: string
      quote?: string
      stance?: string
    }): Promise<void>
  }
  findings: {
    /** Needs `read`. */
    list(o?: { check?: string; scene?: string }): Promise<StoryFinding[]>
  }
  ledger: {
    /** Needs `read`: readings (section 5.1). */
    list(o?: {
      scope?: string
      key?: string
      subject?: string
      by?: string
      state?: string
    }): Promise<Record<string, unknown>[]>
    /** Needs `suggest`: found readings, which wait for the writer. */
    add(readings: ReadingDraft[]): Promise<{ added: number }>
  }
  marks: {
    /** Needs `read`: passages marked (section 14.1). */
    list(o?: { scene?: string; kind?: string }): Promise<Record<string, unknown>[]>
    /** Needs `comment`: marks a passage. */
    add(m: { scene: string; quote: string; kind: string }): Promise<void>
  }
  analysis: {
    /** Needs `read`: the queue and each analyzer's state. */
    status(): Promise<Record<string, unknown>>
    /** Needs `read`: runs one of the plugin's analyzers now. */
    run(id: string, o?: { scope?: string }): Promise<void>
  }
  checks: {
    /** A script check: deterministic, no model, answers within 2 s. */
    register(
      id: string,
      run: (ctx: StoryCheckContext) => StoryCheckFinding[] | Promise<StoryCheckFinding[]>,
    ): void
    /** A template writers fill in with a form; its parameters are declared in the manifest. */
    registerTemplate(id: string, template: StoryTemplate): void
  }
  calendars: {
    /** A calendar engine, for calendar entries with `engine: plugin:<id>`. */
    register(id: string, engine: CalendarEngine): void
  }
  views: {
    /** A view drawn with Shiro's components, listed with the Board's charts. */
    register(id: string, render: (ui: Ui) => UiNode | Promise<UiNode>): void
  }
  panels: {
    register(id: string, render: (ui: Ui) => UiNode | Promise<UiNode>): void
    /** Needs `ui`: opens one of the plugin's panels (a sheet or a dialog, from a command). */
    open(id: string): Promise<void>
    /** Needs `ui`: sends data to an open HTML panel, as an MCP Apps tool result. */
    post(id: string, data: unknown): Promise<void>
  }
}

const defaultPort = () => globalThis as unknown as Port

/**
 * A plugin's entry point. `setup` registers what the manifest declares; Shiro then calls it when
 * the writer asks.
 *
 * ```ts
 * definePlugin((shiro) => {
 *   shiro.commands.register('count-adverbs', async () => {
 *     const card = await shiro.project()
 *     await shiro.notify(`${card.title} has ${card.words} words`)
 *   })
 * })
 * ```
 */
export function definePlugin(
  setup: (shiro: Shiro) => void | Promise<void>,
  port: Port = defaultPort(),
) {
  const reg = {
    command: new Map<string, () => unknown>(),
    exporter: new Map<string, () => ExportResult | Promise<ExportResult>>(),
    importer: new Map<string, (f: ImportFile) => ImportResult | Promise<ImportResult>>(),
    analyzer: new Map<string, (p: { scene?: string; chapter?: string }) => unknown>(),
    checker: new Map<string, (r: CheckRequest) => CheckIssue[] | Promise<CheckIssue[]>>(),
    variable: new Map<string, () => string | Promise<string>>(),
    tool: new Map<string, (input: unknown) => unknown>(),
    panel: new Map<string, (ui: Ui) => UiNode | Promise<UiNode>>(),
    storyCheck: new Map<
      string,
      (ctx: StoryCheckContext) => StoryCheckFinding[] | Promise<StoryCheckFinding[]>
    >(),
    template: new Map<string, StoryTemplate>(),
    calendar: new Map<string, CalendarEngine>(),
    view: new Map<string, (ui: Ui) => UiNode | Promise<UiNode>>(),
  }
  const events = new Map<PluginEvent, ((data: unknown) => unknown)[]>()
  /** Panel actions by id, made fresh each time a panel draws. */
  const handlers = new Map<string, (value?: unknown) => unknown>()
  const streams = new Map<number, (text: string) => void>()
  let nextStream = 1
  const get = <T>(m: Map<string, T>, id: unknown, what: string) => {
    const f = m.get(String((id as { id?: unknown })?.id ?? id))
    if (!f) throw new Error(`This ${what} is not registered`)
    return f
  }
  const rpc = connect(port, {
    async command(p) {
      await get(reg.command, p, 'command')()
      return null
    },
    export: (p) => get(reg.exporter, p, 'exporter')(),
    import: (p) => get(reg.importer, p, 'importer')((p as { file: ImportFile }).file),
    analyze: (p) => get(reg.analyzer, p, 'analyzer')((p as { place?: object }).place ?? {}),
    check: (p) => get(reg.checker, p, 'checker')((p as { request: CheckRequest }).request),
    variable: (p) => get(reg.variable, p, 'variable')(),
    tool: (p) => get(reg.tool, p, 'tool')((p as { input?: unknown }).input),
    async event(p) {
      const e = p as { name: PluginEvent; data: unknown }
      for (const h of events.get(e.name) ?? []) await h(e.data)
      return null
    },
    async panel(p) {
      const id = String((p as { id?: unknown }).id)
      const render = get(reg.panel, id, 'panel')
      handlers.clear()
      return render(makeUi(id))
    },
    async view(p) {
      const id = String((p as { id?: unknown }).id)
      const render = get(reg.view, id, 'view')
      handlers.clear()
      return render(makeUi(`view:${id}`))
    },
    'story-check': (p) => {
      const x = p as { id: string; ctx: Omit<StoryCheckContext, 'query'> }
      return get(reg.storyCheck, x.id, 'check')(storyContext(x.ctx))
    },
    'story-template': (p) => {
      const x = p as { id: string; ctx: Omit<StoryCheckContext, 'query'> }
      return get(reg.template, x.id, 'template').run(storyContext(x.ctx))
    },
    calendar(p) {
      const x = p as { id: string; op: string; texts?: string[]; minutes?: number[] }
      const e = get(reg.calendar, x.id, 'calendar engine')
      if (x.op === 'parse') return (x.texts ?? []).map((t) => safe(() => e.parse(t)))
      if (x.op === 'moons') return (x.minutes ?? []).map((m) => safe(() => e.moons?.(m) ?? []))
      return (x.minutes ?? []).map((m) => safe(() => e.format(m)))
    },
    async 'panel-action'(p) {
      const a = p as { action: string; value?: unknown }
      const h = handlers.get(a.action)
      if (!h) throw new Error('This action is gone; the panel was drawn again')
      await h(a.value)
      return null
    },
    stream(p) {
      const s = p as { id: number; text: string }
      streams.get(s.id)?.(s.text)
      return null
    },
  })

  const storyContext = (c: Omit<StoryCheckContext, 'query'>): StoryCheckContext => ({
    ...c,
    query: (q) => rpc.call<StoryQueryResult>('data.query', { query: q }),
  })
  const safe = <T>(f: () => T): T | null => {
    try {
      return f()
    } catch {
      return null
    }
  }

  let seq = 0
  const bind = (run: (v?: unknown) => unknown) => {
    const id = `a${++seq}`
    handlers.set(id, run)
    return id
  }
  function makeUi(panel: string): Ui {
    return {
      stack: (children, gap) => ({ type: 'stack', children, ...(gap ? { gap } : {}) }),
      list: (o) => ({ type: 'list', items: o.items, ...(o.empty ? { empty: o.empty } : {}) }),
      item: (o) => ({
        type: 'item',
        title: o.title,
        ...(o.subtitle ? { subtitle: o.subtitle } : {}),
        ...(o.detail ? { detail: o.detail } : {}),
        ...(o.actions ? { actions: o.actions } : {}),
        ...(o.run ? { action: bind(o.run) } : {}),
      }),
      detail: (markdown) => ({ type: 'detail', markdown }),
      heading: (text) => ({ type: 'heading', text }),
      text: (text, tone) => ({ type: 'text', text, ...(tone ? { tone } : {}) }),
      form: (o) => ({
        type: 'form',
        fields: o.fields,
        submit: {
          title: o.submit.title,
          action: bind((v) => o.submit.run((v ?? {}) as Record<string, unknown>)),
        },
      }),
      button: (o) => ({
        type: 'button',
        title: o.title,
        action: bind(o.run),
        ...(o.primary ? { primary: true } : {}),
      }),
      action: (o) => ({ type: 'action', title: o.title, action: bind(o.run) }),
      tabs: (tabs) => ({ type: 'tabs', tabs }),
      image: (url, alt) => ({ type: 'image', url, alt }),
      video: (url, alt) => ({ type: 'video', url, alt }),
      progress: (value, label) => ({ type: 'progress', value, ...(label ? { label } : {}) }),
      empty: (o) => ({ type: 'empty', title: o.title, ...(o.text ? { text: o.text } : {}) }),
      chart: (o) => ({ type: 'chart', ...o }),
      table: (columns, rows) => ({ type: 'table', columns, rows }),
      board: (o) => ({
        type: 'board',
        ...(o.header ? { header: o.header } : {}),
        columns: o.columns.map((c) => ({
          ...c,
          items: c.items.map((x): BoardItem =>
            x.kind === 'divider' && x.actions
              ? { ...x, actions: x.actions.map((a) => ({ title: a.title, action: bind(a.run) })) }
              : (x as BoardItem),
          ),
        })),
        ...(o.onDrop
          ? { drop: bind((v) => o.onDrop!((v ?? {}) as { item: string; onto: string })) }
          : {}),
      }),
      refresh: () => void rpc.call('panel-refresh', { id: panel }),
    }
  }

  const add =
    <T>(m: Map<string, T>) =>
    (id: string, run: T) =>
      void m.set(id, run)
  const shiro: Shiro = {
    project: () => rpc.call('project'),
    outline: () => rpc.call('outline'),
    scene: (id) => rpc.call('scene', { id }),
    focus: () => rpc.call('focus'),
    world: {
      list: (o) => rpc.call('world.list', o ?? {}),
      entry: (id) => rpc.call('world.entry', { id }),
      propose: (changes) => rpc.call('world.propose', { changes }),
    },
    comments: {
      list: (o) => rpc.call('comments.list', o ?? {}),
      add: (c) => rpc.call('comments.add', c),
    },
    passes: { list: () => rpc.call('passes.list') },
    tasks: { add: (t) => rpc.call('tasks.add', t) },
    suggest: (changes) => rpc.call('suggest', { changes }),
    insert: (s) => rpc.call('insert', s),
    fields: (s) => rpc.call('fields', s),
    setFields: (changes) => rpc.call('fields.set', { changes }) as Promise<void>,
    scenes: { add: (s) => rpc.call('scenes.add', s) },
    structure: {
      book: () => rpc.call('structure.book'),
      closeCheck: () => rpc.call('structure.closeCheck') as Promise<void>,
    },
    fetch: (url, init) => rpc.call('fetch', { url, ...init }),
    ai: Object.assign(
      (prompt: string, opts?: { system?: string }) => rpc.call<string>('ai', { prompt, ...opts }),
      {
        complete: (r: AiRequest) => rpc.call<string>('ai', r),
        async stream(r: AiRequest, onText: (text: string) => void) {
          const id = nextStream++
          streams.set(id, onText)
          try {
            return await rpc.call<string>('ai', { ...r, stream: id })
          } finally {
            streams.delete(id)
          }
        },
        run: (action: string, o?: { form?: Record<string, unknown>; guide?: string }) =>
          rpc.call('ai.run', { action, ...o }),
      },
    ),
    media: {
      image: (r) => rpc.call('media.image', r),
      video: (r) => rpc.call('media.video', r),
    },
    storage: {
      get: (key) => rpc.call('storage.get', { key }),
      set: (key, value) => rpc.call('storage.set', { key, value }),
    },
    notify: (text) => rpc.call('notify', { text }),
    on(event, handler) {
      events.set(event, [...(events.get(event) ?? []), handler])
      void rpc.call('subscribe', { event })
    },
    commands: { register: add(reg.command) },
    exporters: { register: add(reg.exporter) },
    importers: { register: add(reg.importer) },
    analyzers: { register: add(reg.analyzer) },
    checkers: { register: add(reg.checker) },
    variables: { register: add(reg.variable) },
    tools: { register: add(reg.tool) },
    data: { query: (q) => rpc.call('data.query', { query: q }) },
    facts: {
      list: (o) => rpc.call('facts.list', o ?? {}),
      at: (position) => rpc.call('facts.at', { position }),
      record: (f) => rpc.call('facts.record', f) as Promise<void>,
    },
    findings: { list: (o) => rpc.call('findings.list', o ?? {}) },
    ledger: {
      list: (o) => rpc.call('ledger.list', o ?? {}),
      add: (readings) => rpc.call('ledger.add', { readings }),
    },
    marks: {
      list: (o) => rpc.call('marks.list', o ?? {}),
      add: (m) => rpc.call('marks.add', m) as Promise<void>,
    },
    analysis: {
      status: () => rpc.call('analysis.status'),
      run: (id, o) => rpc.call('analysis.run', { id, ...o }) as Promise<void>,
    },
    checks: { register: add(reg.storyCheck), registerTemplate: add(reg.template) },
    calendars: { register: add(reg.calendar) },
    views: { register: add(reg.view) },
    panels: {
      register: add(reg.panel),
      open: (id) => rpc.call('panel-open', { id }) as Promise<void>,
      post: (id, data) => rpc.call('panel-post', { id, data }) as Promise<void>,
    },
  }
  const ready = (async () => {
    await setup(shiro)
    const ids = (m: Map<string, unknown>) => [...m.keys()]
    await rpc.call('ready', {
      commands: ids(reg.command),
      exporters: ids(reg.exporter),
      importers: ids(reg.importer),
      analyzers: ids(reg.analyzer),
      checkers: ids(reg.checker),
      variables: ids(reg.variable),
      tools: ids(reg.tool),
      panels: ids(reg.panel),
      storyChecks: ids(reg.storyCheck),
      templates: ids(reg.template),
      calendars: ids(reg.calendar),
      views: ids(reg.view),
    })
  })()
  return { shiro, ready }
}
