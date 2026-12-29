/**
 * What a plugin declares about itself in `shiro-plugin.json` (plugins spec section 3). Shiro
 * shows the layers and permissions before the writer installs it, and the host refuses every
 * call the manifest did not ask for.
 */
export const PERMISSIONS = [
  'read',
  'suggest',
  'comment',
  'ai',
  'media',
  'storage',
  'ui',
  'network',
  'connectors',
  'fields',
] as const
export type Permission = (typeof PERMISSIONS)[number]

/** The languages a plugin's templates and checkers can come in. */
const isLanguage = (l: unknown): l is 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' =>
  l === 'en' || l === 'fr' || l === 'de' || l === 'es' || l === 'hi' || l === 'ja'

/** Permissions a person on the Shiro team checks before a plugin is listed (spec 10.2). */
export const REVIEWED_PERMISSIONS: Permission[] = ['network', 'connectors']

/** Write's postures: drafting, revising in a pass, or reading through. */
export type WriteMode = 'draft' | 'revise' | 'read'
export const WRITE_MODES: readonly WriteMode[] = ['draft', 'revise', 'read']

/**
 * When a contribution is on (revision passes): in these postures, and while one of these passes
 * is active (pass ids: Shiro's `structure`, `scene`, `character`, `dialogue`, `line`, `proof`, the
 * plugin's own, or the writer's). Both lists must match; a missing list matches everything.
 */
export interface When {
  mode?: WriteMode[]
  pass?: string[]
}

/** Whether a contribution with `when` is on where the writer is. */
export function whenMatches(
  when: When | undefined,
  at: { mode?: WriteMode | null; pass?: string | null },
): boolean {
  if (!when) return true
  if (when.mode?.length && !(at.mode && when.mode.includes(at.mode))) return false
  if (when.pass?.length && !(at.pass && when.pass.includes(at.pass))) return false
  return true
}

/** The label colours a pass can take. */
export const PASS_COLORS = ['vermilion', 'ochre', 'moss', 'slate', 'indigo', 'plum'] as const

/** A revision pass the plugin brings, offered in Start a pass beside Shiro's templates. */
export interface PassContribution {
  id: string
  /** The pass's name, such as "Sensitivity pass". */
  title: string
  titleFr?: string
  color: (typeof PASS_COLORS)[number]
  checklist: string[]
  checklistFr?: string[]
  /** Offered after this pass in the list (a Shiro template id or another of the plugin's). */
  after?: string
  /** Sentence-level: bigger changes ask the writer during the pass. */
  sentenceLevel?: boolean
}

export interface CommandContribution {
  id: string
  /** Shown in Cmd+K, in the writer's language when `titleFr` is given. */
  title: string
  titleFr?: string
  /** Shown only in these postures and passes. */
  when?: When
}

export interface ExporterContribution {
  id: string
  title: string
  titleFr?: string
  /** File extension without the dot, such as `fdx`. */
  extension: string
  mime: string
}

export interface ImporterContribution {
  id: string
  title: string
  titleFr?: string
  /** Extensions it reads, without the dot. */
  extensions: string[]
}

/** Text the plugin's script provides to its actions as `{{plugin.<id>}}`, and to the chat. */
export interface VariableContribution {
  id: string
  title: string
  titleFr?: string
}

/** A tool the chat agent can call, named `<last part of the plugin id>_<id>`. */
export interface ToolContribution {
  id: string
  title: string
  titleFr?: string
  /** What the model reads to decide when to call it. */
  description: string
  /** JSON Schema of its input. */
  input?: Record<string, unknown>
  /** Changes nothing: runs without asking. */
  readOnly?: boolean
  /** The chat agent sees it only in these postures and passes. */
  when?: When
}

export type RuleCategory = 'grammar' | 'style' | 'typography'
export const RULE_CATEGORIES: RuleCategory[] = ['grammar', 'style', 'typography']

/** One rule of a checker: the writer can read why it fires and turn it off. */
export interface CheckerRule {
  id: string
  title: string
  titleFr?: string
  /** Why the rule exists, shown with each issue it raises. */
  description?: string
  descriptionFr?: string
  /** Style rules are left out of dialogue when the writer asks for it. */
  category: RuleCategory
  /** The languages it runs for, when not all of the checker's. */
  languages?: ('en' | 'fr' | 'de' | 'es' | 'hi' | 'ja')[]
  /** Off until the writer turns it on. */
  off?: boolean
}

/** Checks the text as the writer types and underlines what it finds (spec section 6.5). */
export interface CheckerContribution {
  id: string
  title: string
  titleFr?: string
  /** The project languages it checks. */
  languages: ('en' | 'fr' | 'de' | 'es' | 'hi' | 'ja')[]
  rules: CheckerRule[]
  /** Underlines only in these postures and passes (a proofreading checker: `pass: ["proof"]`). */
  when?: When
}

/** `board`: a mode in the Board's mode switch, drawn with the `board` component. */
export type PanelLocation = 'side' | 'view' | 'sheet' | 'dialog' | 'board'
export const PANEL_LOCATIONS: PanelLocation[] = ['side', 'view', 'sheet', 'dialog', 'board']

/**
 * Front-matter keys that are Shiro's own. A plugin can claim one in `fields` only when Shiro
 * opens it to plugins (`OPEN_FIELDS`); any other key a plugin names is its own.
 */
export const SHIRO_FIELDS = [
  'id',
  'type',
  'title',
  'synopsis',
  'pov',
  'cast',
  'location',
  'story_time',
  'duration',
  'status',
  'label',
  'beats',
  'plot_beats',
  'plotlines',
  'structure_beat',
  'scene_structure',
  'target',
  'ai',
  'ai_filled',
  'aliases',
  'kind',
  'tags',
  'passes',
] as const
/** Shiro's own fields a plugin may write directly, with `fields`. */
export const OPEN_FIELDS: string[] = ['structure_beat']
const FIELD = /^[a-z][a-z0-9_]*$/

export interface PanelContribution {
  id: string
  title: string
  titleFr?: string
  location: PanelLocation
  /** An HTML panel's file; without it the script draws the panel with Shiro's components. */
  html?: string
  /** Offered only in these postures and passes. */
  when?: When
}

/** An MCP server the chat can use once the writer turns it on (spec section 8). */
export interface ConnectorContribution {
  id: string
  title: string
  titleFr?: string
  /** A remote server (Streamable HTTP). */
  url?: string
  /** Or, on desktop, a local command. */
  command?: string
  args?: string[]
}

/**
 * A check a plugin's script registers (docs/analysis 20.1): a script check runs as is; a template
 * is filled in by the writer with a form, from the parameters it declares here.
 */
export interface StoryCheckContribution {
  id: string
  title: string
  titleFr?: string
  severity?: 'error' | 'warning' | 'note'
  /** A template the writer fills in, rather than a check that runs as is. */
  template?: boolean
  /** A template's parameters, for its form: `{ id, type, optional? }` as Shiro's own templates. */
  params?: {
    id: string
    type: 'fact' | 'query' | 'number' | 'entry' | 'text'
    optional?: boolean
  }[]
}

/** A view the script draws with Shiro's components, listed with the Board's charts. */
export interface StoryViewContribution {
  id: string
  title: string
  titleFr?: string
}

/** A calendar engine the script registers: dates no rules can express (docs/analysis 18.1). */
export interface CalendarEngineContribution {
  id: string
  title: string
  titleFr?: string
}

/** A mark kind (docs/analysis 14.1). */
export interface MarkContribution {
  id: string
  title: string
  titleFr?: string
  color?: string
  line?: string
  /** The areas of checks it keeps quiet: knowledge, facts, time. */
  exempts?: string[]
}

/** A relation label and its type (docs/analysis 17.1). */
export interface RelationContribution {
  label: string
  type: string
  inverse?: string
}

export interface PluginManifest {
  /** Reverse-DNS style and unique in the gallery, such as `com.example.word-cloud`. */
  id: string
  name: string
  nameFr?: string
  version: string
  description: string
  descriptionFr?: string
  author: string
  /** Every listing links to the plugin's source. */
  repository: string
  license?: string
  /** Shiro versions it works with, such as `>=1.4.0`. */
  shiro?: string
  /** Pictures for the gallery's listing page, https only. */
  screenshots?: string[]
  /** An SVG icon in the plugin's folder, such as `icon.svg`. */
  icon?: string
  languages?: ('en' | 'fr' | 'de' | 'es' | 'hi' | 'ja')[]
  /** Whether it uses AI at all; hidden when the writer keeps AI off. */
  ai?: boolean
  /** Skill folders, relative to the manifest. */
  skills?: string[]
  /** Action files, relative to the manifest. */
  actions?: string[]
  /** Structure files (`structure: book` or `scene`), relative to the manifest. */
  structures?: string[]
  /**
   * Templates (docs/templates), relative to the manifest: scene, entry and note template files,
   * and folders holding a book template (`template.md` and the files beside it).
   */
  templates?: string[]
  /**
   * Front-matter fields the plugin may write directly, with Undo, instead of proposing them
   * (needs the `fields` permission). Never the text or a title.
   */
  fields?: string[]
  /** The plugin's script, relative to the manifest; absent for a plugin of skills and actions. */
  main?: string
  permissions: Permission[]
  /** With `network`: the only hosts the plugin may reach, each approved by the writer. */
  hosts?: string[]
  contributes: {
    commands?: CommandContribution[]
    exporters?: ExporterContribution[]
    importers?: ImporterContribution[]
    /** Analyze menu entries whose script returns comments. */
    analyzers?: CommandContribution[]
    /** Grammar and style checkers that underline as the writer types. */
    checkers?: CheckerContribution[]
    variables?: VariableContribution[]
    tools?: ToolContribution[]
    panels?: PanelContribution[]
    connectors?: ConnectorContribution[]
    /** Revision passes, with their checklists. */
    passes?: PassContribution[]
    /** Story data (docs/analysis 20.1): tracker files, relative to the manifest. */
    trackers?: string[]
    /** Check files, and the script's checks and templates. */
    storyChecks?: (string | StoryCheckContribution)[]
    /** View files, and the views the script draws. */
    views?: (string | StoryViewContribution)[]
    marks?: MarkContribution[]
    relations?: RelationContribution[]
    /** Calendar entries to add to a World, and the script's calendar engines. */
    calendars?: (string | CalendarEngineContribution)[]
    /** Scene field definitions the plugin offers to add to a project. */
    fieldTypes?: Record<string, unknown>[]
  }
}

export type Layer =
  | 'skills'
  | 'actions'
  | 'structures'
  | 'templates'
  | 'script'
  | 'panels'
  | 'connectors'
  | 'passes'
  | 'story'

/** Whether a plugin brings story data: trackers, checks, views, marks, relations, calendars. */
export function bringsStory(m: PluginManifest): boolean {
  const c = m.contributes
  return [c.trackers, c.storyChecks, c.views, c.marks, c.relations, c.calendars, c.fieldTypes].some(
    (l) => !!l?.length,
  )
}

/** What a plugin brings, for the gallery's categories and the install sheet. */
export function pluginLayers(m: PluginManifest): Layer[] {
  const out: Layer[] = []
  if (m.skills?.length) out.push('skills')
  if (m.actions?.length) out.push('actions')
  if (m.structures?.length) out.push('structures')
  if (m.templates?.length) out.push('templates')
  if (m.main) out.push('script')
  if (m.contributes.panels?.length) out.push('panels')
  if (m.contributes.connectors?.length) out.push('connectors')
  if (m.contributes.passes?.length) out.push('passes')
  if (bringsStory(m)) out.push('story')
  return out
}

/** Gallery categories (spec section 2): a plugin with several layers shows under each. */
export type Category =
  | 'skills'
  | 'actions'
  | 'structures'
  | 'templates'
  | 'tools'
  | 'panels'
  | 'exporters'
  | 'connectors'

export function pluginCategories(m: PluginManifest): Category[] {
  const out: Category[] = []
  if (m.skills?.length) out.push('skills')
  if (m.actions?.length) out.push('actions')
  if (m.structures?.length) out.push('structures')
  if (m.templates?.length) out.push('templates')
  const c = m.contributes
  if (
    m.main &&
    (c.commands?.length ||
      c.tools?.length ||
      c.variables?.length ||
      c.importers?.length ||
      c.analyzers?.length ||
      c.checkers?.length)
  )
    out.push('tools')
  if (c.panels?.length) out.push('panels')
  if (c.exporters?.length) out.push('exporters')
  if (c.connectors?.length) out.push('connectors')
  return out
}

/**
 * Whether a plugin uses AI (plugins spec section 11.4): what its manifest says, else whether it
 * brings actions or skills or asks for `ai` or `media`.
 */
export function usesAi(m: PluginManifest): boolean {
  if (typeof m.ai === 'boolean') return m.ai
  return (
    !!m.actions?.length ||
    !!m.skills?.length ||
    m.permissions.includes('ai') ||
    m.permissions.includes('media')
  )
}

/** Whether a person reads the code before it is listed: HTML panels, network or connectors. */
export function needsReview(m: PluginManifest): boolean {
  return (
    m.permissions.some((p) => REVIEWED_PERMISSIONS.includes(p)) ||
    !!m.contributes.panels?.some((p) => p.html)
  )
}

/** Whether it runs code at all, which the gallery labels. */
export const runsCode = (m: PluginManifest) =>
  !!m.main || !!m.contributes.panels?.some((p) => p.html)

/** Every file the manifest names, relative to it. */
export function manifestFiles(m: PluginManifest): string[] {
  return [
    ...(m.main ? [m.main] : []),
    ...(m.actions ?? []),
    ...(m.structures ?? []),
    ...(m.templates ?? []).map((t) =>
      /\.md$/.test(t) ? t : `${t.replace(/\/$/, '')}/template.md`,
    ),
    ...(m.skills ?? []).map((s) => (s === '.' ? 'SKILL.md' : `${s.replace(/\/$/, '')}/SKILL.md`)),
    ...(m.contributes.panels ?? []).flatMap((p) => (p.html ? [p.html] : [])),
    ...storyFiles(m),
    ...(m.icon ? [m.icon] : []),
  ]
}

/** The files of a plugin's story data: trackers, check files, view files and calendar entries. */
export function storyFiles(m: PluginManifest): string[] {
  const c = m.contributes
  const paths = (l?: (string | object)[]) =>
    (l ?? []).filter((x): x is string => typeof x === 'string')
  return [...(c.trackers ?? []), ...paths(c.storyChecks), ...paths(c.views), ...paths(c.calendars)]
}

/**
 * The plugin's own files an HTML panel loads (`<script src>`, `<link href>`, `<img src>`),
 * relative to the panel, as paths in the package.
 */
export function panelAssets(html: string, panel: string): string[] {
  const out = new Set<string>()
  for (const m of html.matchAll(/\b(?:src|href)=["']([^"'#?]+)["']/gi)) {
    const ref = m[1]!
    if (/^[a-z][a-z0-9+.-]*:|^\/\/|^\/|^@/i.test(ref)) continue
    const parts: string[] = []
    for (const p of [...panel.split('/').slice(0, -1), ...ref.split('/')]) {
      if (p === '..') parts.pop()
      else if (p && p !== '.') parts.push(p)
    }
    if (parts.length) out.add(parts.join('/'))
  }
  return [...out]
}

const ID = /^[a-z0-9]+(?:[.-][a-z0-9]+)+$/
const LOCAL = /^[a-z][a-z0-9-]*$/
/** Rules one checker declares, each with its own switch in Settings. */
export const MAX_RULES = 200
const SEMVER = /^\d+\.\d+\.\d+(?:-[\w.]+)?$/
const HOST = /^(?:\*\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+$/
/** A path inside the plugin's folder: relative, no `..`, no leading slash. */
const PATH = /^(?!\/)(?!.*(?:^|\/)\.\.(?:\/|$))[\w./-]+$/

export type ManifestResult =
  { ok: true; manifest: PluginManifest } | { ok: false; errors: string[] }

/** Checks a manifest as read from JSON; every problem is listed, so authors fix them in one go. */
export function parseManifest(input: unknown): ManifestResult {
  const errors: string[] = []
  const m = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  const str = (k: string, re?: RegExp) => {
    const v = m[k]
    if (typeof v !== 'string' || !v.trim()) errors.push(`"${k}" is required`)
    else if (re && !re.test(v)) errors.push(`"${k}" is not valid: ${v}`)
    return typeof v === 'string' ? v.trim() : ''
  }
  const opt = (k: string) => (typeof m[k] === 'string' && m[k].trim() ? m[k].trim() : undefined)
  const id = str('id', ID)
  const name = str('name')
  const version = str('version', SEMVER)
  const description = str('description')
  const author = str('author')
  const repository = str('repository', /^https:\/\//)
  let main: string | undefined
  if (m.main !== undefined) {
    if (typeof m.main !== 'string' || !PATH.test(m.main) || !/\.js$/.test(m.main))
      errors.push(`"main" must be a .js file inside the plugin: ${String(m.main)}`)
    else main = m.main
  }
  const paths = (k: 'skills' | 'actions' | 'structures' | 'templates', ext?: RegExp) => {
    const v = m[k]
    if (v === undefined) return undefined
    if (!Array.isArray(v)) {
      errors.push(`"${k}" must be a list`)
      return undefined
    }
    const out: string[] = []
    for (const p of v) {
      if (typeof p !== 'string' || !PATH.test(p) || (ext && !ext.test(p)))
        errors.push(`"${k}" holds a path that is not inside the plugin: ${String(p)}`)
      else out.push(p)
    }
    return out
  }
  const skills = paths('skills')
  const actions = paths('actions', /\.md$/)
  const structures = paths('structures', /\.md$/)
  // A template file, or a folder holding a book template.
  const templates = paths('templates', /\.md$|(?:^|\/)[^./]+\/?$/)
  let fields: string[] | undefined
  if (m.fields !== undefined) {
    if (!Array.isArray(m.fields)) errors.push('"fields" must be a list')
    else {
      fields = []
      for (const f of m.fields) {
        if (typeof f !== 'string' || !FIELD.test(f))
          errors.push(`"fields" holds a name that is not a front-matter key: ${String(f)}`)
        else if ((SHIRO_FIELDS as readonly string[]).includes(f) && !OPEN_FIELDS.includes(f))
          errors.push(`"${f}" is Shiro's own field, which plugins cannot write`)
        else fields.push(f)
      }
    }
  }

  const permissions: Permission[] = []
  if (!Array.isArray(m.permissions)) errors.push('"permissions" must be a list')
  else
    for (const p of m.permissions) {
      if (PERMISSIONS.includes(p as Permission)) permissions.push(p as Permission)
      else errors.push(`Unknown permission: ${String(p)}`)
    }

  let hosts: string[] | undefined
  if (m.hosts !== undefined) {
    if (!Array.isArray(m.hosts)) errors.push('"hosts" must be a list')
    else {
      hosts = m.hosts.filter((h): h is string => typeof h === 'string' && HOST.test(h))
      if (hosts.length !== m.hosts.length)
        errors.push('"hosts" must hold host names like api.example.com')
    }
  }
  if (permissions.includes('network') && !hosts?.length)
    errors.push('The network permission needs the hosts the plugin will reach')
  if (hosts?.length && !permissions.includes('network'))
    errors.push('"hosts" needs the network permission')

  let languages: ('en' | 'fr' | 'de' | 'es' | 'hi' | 'ja')[] | undefined
  if (m.languages !== undefined) {
    if (!Array.isArray(m.languages) || m.languages.some((l) => !isLanguage(l)))
      errors.push('"languages" must list only en, fr, de and es')
    else languages = m.languages as ('en' | 'fr' | 'de' | 'es' | 'hi' | 'ja')[]
  }

  const c = (m.contributes && typeof m.contributes === 'object' ? m.contributes : {}) as Record<
    string,
    unknown
  >
  const list = <T>(
    key: string,
    check: (x: Record<string, unknown>) => T | null,
  ): T[] | undefined => {
    const v = c[key]
    if (v === undefined) return undefined
    if (!Array.isArray(v)) {
      errors.push(`"contributes.${key}" must be a list`)
      return undefined
    }
    const seen = new Set<string>()
    const out: T[] = []
    for (const x of v as Record<string, unknown>[]) {
      const ok = x && typeof x.id === 'string' && LOCAL.test(x.id) && typeof x.title === 'string'
      if (!ok) {
        errors.push(`Each of "contributes.${key}" needs an id (lowercase, dashes) and a title`)
        continue
      }
      if (seen.has(x.id as string)) errors.push(`Two ${key} share the id "${String(x.id)}"`)
      seen.add(x.id as string)
      const r = check(x)
      if (r) out.push(r)
    }
    return out
  }
  const base = (x: Record<string, unknown>) => ({
    id: x.id as string,
    title: x.title as string,
    ...(typeof x.titleFr === 'string' ? { titleFr: x.titleFr } : {}),
  })
  const scoped = (x: Record<string, unknown>): { when?: When } => {
    if (x.when === undefined) return {}
    const w = x.when as Record<string, unknown> | null
    const modes = w && Array.isArray(w.mode) ? w.mode : w?.mode === undefined ? [] : null
    const passes = w && Array.isArray(w.pass) ? w.pass : w?.pass === undefined ? [] : null
    if (
      !w ||
      typeof w !== 'object' ||
      !modes ||
      !passes ||
      modes.some((m) => !WRITE_MODES.includes(m as WriteMode)) ||
      passes.some((p) => typeof p !== 'string' || !LOCAL.test(p))
    ) {
      errors.push(
        `"${String(x.id)}": "when" takes mode (${WRITE_MODES.join(', ')}) and pass (pass ids) lists`,
      )
      return {}
    }
    const out: When = {
      ...(modes.length ? { mode: [...new Set(modes)] as WriteMode[] } : {}),
      ...(passes.length ? { pass: [...new Set(passes as string[])] } : {}),
    }
    return Object.keys(out).length ? { when: out } : {}
  }
  const commands = list<CommandContribution>('commands', (x) => ({ ...base(x), ...scoped(x) }))
  const exporters = list<ExporterContribution>('exporters', (x) => {
    if (typeof x.extension !== 'string' || !/^[a-z0-9]{1,10}$/.test(x.extension)) {
      errors.push(`Exporter "${String(x.id)}" needs an extension like "fdx"`)
      return null
    }
    if (typeof x.mime !== 'string' || !x.mime.includes('/')) {
      errors.push(`Exporter "${String(x.id)}" needs a MIME type`)
      return null
    }
    return { ...base(x), extension: x.extension, mime: x.mime }
  })
  const importers = list<ImporterContribution>('importers', (x) => {
    const ext = Array.isArray(x.extensions) ? x.extensions : []
    if (!ext.length || ext.some((e) => typeof e !== 'string' || !/^[a-z0-9]{1,10}$/.test(e))) {
      errors.push(`Importer "${String(x.id)}" needs the extensions it reads, like ["fdx"]`)
      return null
    }
    return { ...base(x), extensions: ext as string[] }
  })
  const analyzers = list<CommandContribution>('analyzers', (x) => ({ ...base(x), ...scoped(x) }))
  const checkers = list<CheckerContribution>('checkers', (x) => {
    const langs = Array.isArray(x.languages) ? x.languages : []
    if (!langs.length || langs.some((l) => !isLanguage(l))) {
      errors.push(`Checker "${String(x.id)}" needs the languages it checks: en, fr, de, es`)
      return null
    }
    const raw = Array.isArray(x.rules) ? (x.rules as Record<string, unknown>[]) : []
    if (!raw.length || raw.length > MAX_RULES) {
      errors.push(`Checker "${String(x.id)}" needs between 1 and ${MAX_RULES} rules`)
      return null
    }
    const rules: CheckerRule[] = []
    for (const r of raw) {
      const category = RULE_CATEGORIES.find((k) => k === r?.category)
      if (!r || typeof r.id !== 'string' || !LOCAL.test(r.id) || typeof r.title !== 'string') {
        errors.push(`Each rule of checker "${String(x.id)}" needs an id and a title`)
        continue
      }
      if (!category) {
        errors.push(`Rule "${r.id}" needs a category: ${RULE_CATEGORIES.join(', ')}`)
        continue
      }
      if (rules.some((y) => y.id === r.id)) errors.push(`Two rules share the id "${r.id}"`)
      const only = Array.isArray(r.languages)
        ? (r.languages as unknown[]).filter((l): l is 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' =>
            langs.includes(l),
          )
        : []
      const s = (k: string) => (typeof r[k] === 'string' && r[k] ? { [k]: r[k] as string } : {})
      rules.push({
        id: r.id,
        title: r.title,
        ...s('titleFr'),
        ...s('description'),
        ...s('descriptionFr'),
        category,
        ...(only.length ? { languages: only } : {}),
        ...(r.off === true ? { off: true } : {}),
      })
    }
    return {
      ...base(x),
      languages: [...new Set(langs)] as ('en' | 'fr' | 'de' | 'es' | 'hi' | 'ja')[],
      rules,
      ...scoped(x),
    }
  })
  const variables = list<VariableContribution>('variables', base)
  const tools = list<ToolContribution>('tools', (x) => {
    if (typeof x.description !== 'string' || !x.description.trim()) {
      errors.push(`Tool "${String(x.id)}" needs a description for the model`)
      return null
    }
    return {
      ...base(x),
      description: x.description,
      ...(x.input && typeof x.input === 'object'
        ? { input: x.input as Record<string, unknown> }
        : {}),
      ...(x.readOnly === true ? { readOnly: true } : {}),
      ...scoped(x),
    }
  })
  const panels = list<PanelContribution>('panels', (x) => {
    const location = PANEL_LOCATIONS.find((l) => l === x.location)
    if (!location) {
      errors.push(`Panel "${String(x.id)}" needs a location: ${PANEL_LOCATIONS.join(', ')}`)
      return null
    }
    if (
      x.html !== undefined &&
      (typeof x.html !== 'string' || !PATH.test(x.html) || !/\.html$/.test(x.html))
    ) {
      errors.push(`Panel "${String(x.id)}": "html" must be an .html file inside the plugin`)
      return null
    }
    return {
      ...base(x),
      location,
      ...(typeof x.html === 'string' ? { html: x.html } : {}),
      ...scoped(x),
    }
  })
  const connectors = list<ConnectorContribution>('connectors', (x) => {
    const url = typeof x.url === 'string' ? x.url : undefined
    const command = typeof x.command === 'string' ? x.command : undefined
    if (!url === !command) {
      errors.push(`Connector "${String(x.id)}" needs either a url or a command`)
      return null
    }
    if (url && !/^https:\/\//.test(url)) {
      errors.push(`Connector "${String(x.id)}" must use an https url`)
      return null
    }
    return {
      ...base(x),
      ...(url ? { url } : {}),
      ...(command ? { command } : {}),
      ...(Array.isArray(x.args) ? { args: x.args.map(String) } : {}),
    }
  })

  const strings = (v: unknown) =>
    Array.isArray(v) && v.every((c) => typeof c === 'string' && c.trim())
      ? (v as string[]).map((c) => c.trim())
      : null
  const passes = list<PassContribution>('passes', (x) => {
    const color = PASS_COLORS.find((k) => k === x.color)
    if (!color) {
      errors.push(`Pass "${String(x.id)}" needs a color: ${PASS_COLORS.join(', ')}`)
      return null
    }
    const checklist = strings(x.checklist)
    if (!checklist?.length || checklist.length > 30) {
      errors.push(`Pass "${String(x.id)}" needs a checklist of 1 to 30 items`)
      return null
    }
    const fr = x.checklistFr === undefined ? undefined : strings(x.checklistFr)
    if (fr === null || (fr && fr.length !== checklist.length)) {
      errors.push(`Pass "${String(x.id)}": "checklistFr" must translate each item of the checklist`)
      return null
    }
    return {
      ...base(x),
      color,
      checklist,
      ...(fr ? { checklistFr: fr } : {}),
      ...(typeof x.after === 'string' && LOCAL.test(x.after) ? { after: x.after } : {}),
      ...(x.sentenceLevel === true ? { sentenceLevel: true } : {}),
    }
  })

  // Story data (docs/analysis 20.1).
  const rawList = (key: string): unknown[] | undefined => {
    const v = c[key]
    if (v === undefined) return undefined
    if (!Array.isArray(v)) {
      errors.push(`"contributes.${key}" must be a list`)
      return undefined
    }
    return v
  }
  const filePath = (key: string, x: string, ext: RegExp) => {
    if (!PATH.test(x) || !ext.test(x)) {
      errors.push(`"contributes.${key}": ${x} must be a file inside the plugin`)
      return null
    }
    return x
  }
  /** Paths and declared ids, mixed in one list. */
  const mixed = <T extends { id: string }>(
    key: string,
    ext: RegExp,
    check: (x: Record<string, unknown>) => T | null,
  ): (string | T)[] | undefined => {
    const v = rawList(key)
    if (!v) return undefined
    const out: (string | T)[] = []
    const seen = new Set<string>()
    for (const x of v) {
      if (typeof x === 'string') {
        const f = filePath(key, x, ext)
        if (f) out.push(f)
        continue
      }
      const o = x as Record<string, unknown>
      if (!o || typeof o.id !== 'string' || !LOCAL.test(o.id) || typeof o.title !== 'string') {
        errors.push(
          `Each of "contributes.${key}" is a file or needs an id (lowercase, dashes) and a title`,
        )
        continue
      }
      if (seen.has(o.id)) errors.push(`Two ${key} share the id "${o.id}"`)
      seen.add(o.id)
      const r = check(o)
      if (r) out.push(r)
    }
    return out
  }
  const trackers = rawList('trackers')
    ?.map((x) =>
      typeof x === 'string'
        ? filePath('trackers', x, /\.md$/)
        : (errors.push('"contributes.trackers" lists tracker files'), null),
    )
    .filter((x): x is string => !!x)
  const SEVERITIES = ['error', 'warning', 'note']
  const PARAM_TYPES = ['fact', 'query', 'number', 'entry', 'text']
  const storyChecks = mixed<StoryCheckContribution>('storyChecks', /\.md$/, (x) => {
    if (x.severity !== undefined && !SEVERITIES.includes(x.severity as string)) {
      errors.push(`Check "${String(x.id)}" has a severity of error, warning or note`)
      return null
    }
    const params: NonNullable<StoryCheckContribution['params']> = []
    for (const p of Array.isArray(x.params) ? (x.params as Record<string, unknown>[]) : []) {
      if (!p || typeof p.id !== 'string' || !PARAM_TYPES.includes(p.type as string)) {
        errors.push(
          `Each parameter of "${String(x.id)}" needs an id and a type: ${PARAM_TYPES.join(', ')}`,
        )
        continue
      }
      params.push({
        id: p.id,
        type: p.type as 'text',
        ...(p.optional === true ? { optional: true } : {}),
      })
    }
    return {
      ...base(x),
      ...(x.severity ? { severity: x.severity as 'warning' } : {}),
      ...(x.template === true ? { template: true } : {}),
      ...(params.length ? { params } : {}),
    }
  })
  const views = mixed<StoryViewContribution>('views', /\.json$/, base)
  const calendars = mixed<CalendarEngineContribution>('calendars', /\.md$/, base)
  const marks = list<MarkContribution>('marks', (x) => ({
    ...base(x),
    ...(typeof x.color === 'string' ? { color: x.color } : {}),
    ...(typeof x.line === 'string' ? { line: x.line } : {}),
    ...(Array.isArray(x.exempts)
      ? { exempts: (x.exempts as unknown[]).filter((a): a is string => typeof a === 'string') }
      : {}),
  }))
  const relations = rawList('relations')
    ?.map((x) => {
      const o = x as Record<string, unknown>
      if (!o || typeof o.label !== 'string' || !o.label.trim() || typeof o.type !== 'string') {
        errors.push('Each of "contributes.relations" needs a label and a type')
        return null
      }
      return {
        label: o.label.trim(),
        type: o.type,
        ...(typeof o.inverse === 'string' && o.inverse.trim() ? { inverse: o.inverse.trim() } : {}),
      }
    })
    .filter((x): x is RelationContribution => !!x)
  const fieldTypes = rawList('fieldTypes')?.filter((x): x is Record<string, unknown> => {
    const ok = !!x && typeof x === 'object' && typeof (x as { key?: unknown }).key === 'string'
    if (!ok) errors.push('Each of "contributes.fieldTypes" is a field definition with a key')
    return ok
  })
  const scriptStory = [...(storyChecks ?? []), ...(views ?? []), ...(calendars ?? [])].some(
    (x) => typeof x !== 'string',
  )
  if (scriptStory && !main)
    errors.push('Script checks, templates, views and calendar engines need "main"')
  if (scriptStory && !permissions.includes('read'))
    errors.push('Script checks, templates, views and calendar engines need the read permission')

  // What each contribution needs.
  const scripted = [commands, exporters, importers, analyzers, checkers, variables, tools].some(
    (l) => l?.length,
  )
  if (scripted && !main)
    errors.push(
      'Commands, exporters, importers, analyzers, checkers, variables and tools need "main"',
    )
  if (checkers?.length && !permissions.includes('read'))
    errors.push('Checkers need the read permission')
  if (analyzers?.length && !(permissions.includes('read') && permissions.includes('comment')))
    errors.push('Analyzers need the read and comment permissions')
  if (panels?.some((p) => !p.html) && !main)
    errors.push('A panel without "html" is drawn by the script: it needs "main"')
  if (panels?.length && !permissions.includes('ui')) errors.push('Panels need the ui permission')
  if (connectors?.length && !permissions.includes('connectors'))
    errors.push('Connectors need the connectors permission')
  if ((exporters?.length || variables?.length) && !permissions.includes('read'))
    errors.push('Exporters and variables need the read permission')
  if (importers?.length && !permissions.includes('suggest'))
    errors.push('Importers need the suggest permission')
  if (fields?.length && !permissions.includes('fields'))
    errors.push('"fields" needs the fields permission')
  if (permissions.includes('fields') && !fields?.length)
    errors.push('The fields permission needs the "fields" the plugin will write')
  if (panels?.some((p) => p.location === 'board' && p.html))
    errors.push('A board panel is drawn with the board component, not "html"')
  if (
    !main &&
    !skills?.length &&
    !actions?.length &&
    !structures?.length &&
    !templates?.length &&
    !panels?.length &&
    !connectors?.length &&
    !passes?.length &&
    !trackers?.length &&
    !storyChecks?.length &&
    !views?.length &&
    !marks?.length &&
    !relations?.length &&
    !calendars?.length &&
    !fieldTypes?.length
  )
    errors.push(
      'The plugin brings nothing: add skills, actions, structures, templates, a script, panels, connectors or passes',
    )

  if (errors.length) return { ok: false, errors }
  const ai = typeof m.ai === 'boolean' ? m.ai : undefined
  const shiro = opt('shiro')
  if (shiro && !validRange(shiro))
    errors.push(`"shiro" must be a version range such as ">=1.0.0": ${shiro}`)
  const screenshots = Array.isArray(m.screenshots)
    ? m.screenshots.filter((x): x is string => typeof x === 'string' && /^https:\/\//.test(x))
    : undefined
  if (m.screenshots !== undefined && screenshots?.length !== (m.screenshots as unknown[]).length)
    errors.push('"screenshots" must be https links')
  const icon = opt('icon')
  if (icon && (!PATH.test(icon) || !icon.endsWith('.svg')))
    errors.push(`"icon" must be an .svg file inside the plugin: ${icon}`)
  if (errors.length) return { ok: false, errors }
  return {
    ok: true,
    manifest: {
      id,
      name,
      ...(opt('nameFr') ? { nameFr: opt('nameFr')! } : {}),
      version,
      description,
      ...(opt('descriptionFr') ? { descriptionFr: opt('descriptionFr')! } : {}),
      author,
      repository,
      ...(opt('license') ? { license: opt('license')! } : {}),
      ...(shiro ? { shiro } : {}),
      ...(screenshots?.length ? { screenshots: screenshots.slice(0, 8) } : {}),
      ...(icon ? { icon } : {}),
      ...(languages ? { languages } : {}),
      ...(ai !== undefined ? { ai } : {}),
      ...(skills?.length ? { skills } : {}),
      ...(actions?.length ? { actions } : {}),
      ...(structures?.length ? { structures } : {}),
      ...(templates?.length ? { templates } : {}),
      ...(fields?.length ? { fields } : {}),
      ...(main ? { main } : {}),
      permissions,
      ...(hosts ? { hosts } : {}),
      contributes: {
        ...(commands ? { commands } : {}),
        ...(exporters ? { exporters } : {}),
        ...(importers ? { importers } : {}),
        ...(analyzers ? { analyzers } : {}),
        ...(checkers ? { checkers } : {}),
        ...(variables ? { variables } : {}),
        ...(tools ? { tools } : {}),
        ...(panels ? { panels } : {}),
        ...(connectors ? { connectors } : {}),
        ...(passes ? { passes } : {}),
        ...(trackers?.length ? { trackers } : {}),
        ...(storyChecks?.length ? { storyChecks } : {}),
        ...(views?.length ? { views } : {}),
        ...(marks?.length ? { marks } : {}),
        ...(relations?.length ? { relations } : {}),
        ...(calendars?.length ? { calendars } : {}),
        ...(fieldTypes?.length ? { fieldTypes } : {}),
      },
    },
  }
}

/** Shiro's version, as plugins see it; a manifest's `shiro` range is checked against it. */
export const SHIRO_VERSION = '1.0.0'

const parts = (v: string) =>
  v
    .split(/[.-]/)
    .slice(0, 3)
    .map((x) => Number(x) || 0)
function compare(a: string, b: string) {
  const x = parts(a)
  const y = parts(b)
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return (x[i] ?? 0) - (y[i] ?? 0)
  return 0
}
const COMPARATOR = /^(>=|<=|>|<|=|\^|~)?\s*(\d+(?:\.\d+){0,2})$/
const validRange = (r: string) =>
  r
    .split(/\s+/)
    .filter(Boolean)
    .every((c) => COMPARATOR.test(c))

/** Whether `version` is in a range: comparators joined by spaces (`>=1.2.0 <2`), `^`, `~`. */
export function satisfies(range: string, version = SHIRO_VERSION): boolean {
  return range
    .split(/\s+/)
    .filter(Boolean)
    .every((c) => {
      const m = COMPARATOR.exec(c)
      if (!m) return false
      const [, op = '=', v] = m
      const d = compare(version, v!)
      const [major, minor] = parts(v!)
      switch (op) {
        case '>=':
          return d >= 0
        case '<=':
          return d <= 0
        case '>':
          return d > 0
        case '<':
          return d < 0
        case '^':
          return d >= 0 && parts(version)[0] === major
        case '~':
          return d >= 0 && parts(version)[0] === major && parts(version)[1] === minor
        default:
          return d === 0
      }
    })
}

/**
 * French strings kept apart in `locales/fr.json` (`name`, `description`, and `titles` by
 * contribution id) fill the manifest's `…Fr` fields it leaves empty.
 */
export function withLocales(p: PluginPackage): PluginPackage {
  const raw = p.files['locales/fr.json']
  if (!raw) return p
  let fr: {
    name?: unknown
    description?: unknown
    titles?: Record<string, unknown>
    /** Checker rules' explanations, by rule id. */
    rules?: Record<string, unknown>
  }
  try {
    fr = JSON.parse(raw) as typeof fr
  } catch {
    return p
  }
  const s = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined)
  const title = <T extends { id: string; title: string; titleFr?: string }>(x: T): T => {
    const f = s(fr.titles?.[x.id])
    return x.titleFr || !f ? x : { ...x, titleFr: f }
  }
  const m = p.manifest
  const c = m.contributes
  const map = <T extends { id: string; title: string; titleFr?: string }>(l?: T[]) =>
    l ? l.map(title) : undefined
  return {
    ...p,
    manifest: {
      ...m,
      ...(!m.nameFr && s(fr.name) ? { nameFr: s(fr.name)! } : {}),
      ...(!m.descriptionFr && s(fr.description) ? { descriptionFr: s(fr.description)! } : {}),
      contributes: {
        ...c,
        ...(c.commands ? { commands: map(c.commands) } : {}),
        ...(c.exporters ? { exporters: map(c.exporters) } : {}),
        ...(c.importers ? { importers: map(c.importers) } : {}),
        ...(c.analyzers ? { analyzers: map(c.analyzers) } : {}),
        ...(c.checkers
          ? {
              checkers: c.checkers.map((k) => ({
                ...title(k),
                rules: k.rules.map((r) => {
                  const d = s(fr.rules?.[r.id])
                  return { ...title(r), ...(!r.descriptionFr && d ? { descriptionFr: d } : {}) }
                }),
              })),
            }
          : {}),
        ...(c.variables ? { variables: map(c.variables) } : {}),
        ...(c.tools ? { tools: map(c.tools) } : {}),
        ...(c.panels ? { panels: map(c.panels) } : {}),
        ...(c.connectors ? { connectors: map(c.connectors) } : {}),
        ...(c.passes ? { passes: map(c.passes) } : {}),
      },
    },
  }
}

/** A plugin as files: its manifest and every file it names, as text. */
export interface PluginPackage {
  manifest: PluginManifest
  files: Record<string, string>
}

/** The most a plugin folder may weigh, all files together (spec 10.2). */
export const MAX_PACKAGE_BYTES = 5_000_000

/** The files of a package that are read, never run: text, data and drawings. */
const DATA_FILE = /\.(?:md|txt|json|ya?ml|csv|tsv|svg)$|(?:^|\/)(?:LICEN[CS]E|NOTICE)$/i

/**
 * Whether a package brings code of its own: a script, a panel, or any file that is not one of the
 * kinds only ever read (`DATA_FILE`). Stricter than `runsCode`, which reads the manifest alone: an
 * app from a phone store runs no code it did not ship with, so a file it does not know counts.
 */
export const holdsCode = (p: PluginPackage) =>
  !!p.manifest.main ||
  !!p.manifest.contributes.panels?.length ||
  Object.keys(p.files).some((f) => !DATA_FILE.test(f))

/** Checks that a package carries every file its manifest names, and not too much. */
export function checkPackage(p: PluginPackage): string[] {
  const errors: string[] = []
  for (const f of manifestFiles(p.manifest))
    if (p.files[f] === undefined) errors.push(`The manifest names ${f}, which is missing`)
  const bytes = Object.values(p.files).reduce((n, s) => n + s.length, 0)
  if (bytes > MAX_PACKAGE_BYTES) errors.push('The plugin is larger than 5 MB')
  for (const f of Object.keys(p.files))
    if (!PATH.test(f)) errors.push(`A file is outside the plugin: ${f}`)
  return errors
}
