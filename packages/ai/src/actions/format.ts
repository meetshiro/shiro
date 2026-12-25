import { parseFile } from '@shiro/core'
import { templateVariables, unknownFilters } from './template'

/**
 * Actions (AI spec section 9, plugins spec section 5): a Markdown file whose front matter says
 * what the action is and whose body is the prompt. Shiro's own actions and plugin actions use the
 * same format; the kind decides where the result goes and which model runs it.
 */
export type ActionKind = 'write' | 'rewrite' | 'analyze' | 'chat'
export const ACTION_KINDS: ActionKind[] = ['write', 'rewrite', 'analyze', 'chat']

export type Surface = 'write-bar' | 'slash' | 'selection' | 'analyze' | 'chat' | 'command'
export const SURFACES: Surface[] = ['write-bar', 'slash', 'selection', 'analyze', 'chat', 'command']

export const DEFAULT_SURFACES: Record<ActionKind, Surface[]> = {
  write: ['write-bar', 'slash', 'command'],
  rewrite: ['selection', 'command'],
  analyze: ['analyze', 'command'],
  chat: ['chat', 'command'],
}

export type WriteLength = 'sentence' | 'paragraph' | 'beat' | 'scene'
export const WRITE_LENGTHS: WriteLength[] = ['sentence', 'paragraph', 'beat', 'scene']

/**
 * `structure`: which scene carries each beat of the structure picked in the form (docs/structures).
 * `facts`, `marks`, `data` and `findings` are readings and findings (docs/analysis section 11.4).
 */
export type AnalyzeTo =
  'comments' | 'fields' | 'world' | 'report' | 'structure' | 'facts' | 'marks' | 'data' | 'findings'
export const ANALYZE_TO: AnalyzeTo[] = [
  'comments',
  'fields',
  'world',
  'report',
  'structure',
  'facts',
  'marks',
  'data',
  'findings',
]

export type Scope = 'cursor' | 'selection' | 'scene' | 'chapter' | 'book'
export const SCOPES: Scope[] = ['cursor', 'selection', 'scene', 'chapter', 'book']

/** `structure`: a book structure the writer has, by id (docs/structures). */
/** `entries` and `story-time` as the scene fields of the same names (docs/analysis section 6.1). */
export type FieldType =
  | 'text'
  | 'longtext'
  | 'choice'
  | 'toggle'
  | 'number'
  | 'entry'
  | 'entries'
  | 'story-time'
  | 'scene'
  | 'structure'
export const FIELD_TYPES: FieldType[] = [
  'text',
  'longtext',
  'choice',
  'toggle',
  'number',
  'entry',
  'entries',
  'story-time',
  'scene',
  'structure',
]

export interface FormField {
  id: string
  type: FieldType
  label: string
  labelFr?: string
  labelDe?: string
  labelEs?: string
  labelHi?: string
  labelJa?: string
  options?: string[]
  /** The options as the French interface shows them, in the same order. */
  optionsFr?: string[]
  optionsDe?: string[]
  optionsEs?: string[]
  optionsHi?: string[]
  optionsJa?: string[]
  default?: string | number | boolean
  placeholder?: string
}

/** Built-in code a step can call instead of a prompt; only built-in actions may use one. */
export type Handler = 'proofread' | 'review' | 'scan' | 'continuity' | 'voice'
export const HANDLERS: Handler[] = ['proofread', 'review', 'scan', 'continuity', 'voice']

export interface ActionStep {
  id: string
  /** The step's prompt, already read from its file or the body. */
  prompt: string
  /** French prompt, when the action ships one. */
  promptFr?: string
  /**
   * German, Spanish, Hindi and Japanese prompts (`<id>.de.md`, `<id>.es.md`, `<id>.hi.md`,
   * `<id>.ja.md`), when the action ships them.
   */
  promptDe?: string
  promptEs?: string
  promptHi?: string
  promptJa?: string
  model?: ModelPreference
  temperature?: number
  handler?: Handler
}

export interface ModelPreference {
  prefer?: 'fast' | 'strong'
  needs?: 'vision'[]
}

export interface ActionOutput {
  /** Write: how much to write by default. */
  length?: WriteLength
  /** Rewrite: one replacement of the selection, or a list of separate fixes. */
  mode?: 'replace' | 'fixes'
  /** Analyze: where the result goes. */
  to?: AnalyzeTo
  /** Analyze to fields: which fields it may fill. */
  fields?: string[]
  /** Analyze to fields: fill empty fields and those with the AI dot, or only propose. */
  write?: WriteMode
  /** Analyze to facts: the fact types it may write. */
  facts?: string[]
  /** Analyze to marks: the mark kinds it may write. */
  marks?: string[]
  /** Analyze to data: the keys it declares, each with its JSON schema. */
  keys?: DataKey[]
}

export type WriteMode = 'fill' | 'propose'

export interface DataKey {
  id: string
  schema: Record<string, unknown>
  /** How many items the key may give: one by default, up to 50 (a list of places, say). */
  max?: number
}

/** When an analyzer runs by itself (docs/analysis section 11.2). */
export type RunOn = 'settle' | 'idle' | 'scan' | 'manual' | 'off'
export const RUN_ON: RunOn[] = ['settle', 'idle', 'scan', 'manual', 'off']
export type RunScope = 'scene' | 'chapter' | 'book' | 'entry'
export const RUN_SCOPES: RunScope[] = ['scene', 'chapter', 'book', 'entry']
export type RunPolicy = 'inherit' | 'local' | 'off'

export interface RunBlock {
  on: RunOn
  scope: RunScope
  /** For `scope: book`: read one chapter at a time and join the results. */
  chunk?: 'chapter'
  /** A query (section 9) the scope must match, kept as written until queries exist. */
  where?: string
  /** Analyzers that must have run on the same scope first. */
  after: string[]
  /**
   * What else makes it stale: `previous`, `next`, `entries`, `beats` (the scene's own, and a scene
   * without any is not read), `kept.<fact type>`.
   */
  reads: string[]
  /** Seconds a scope must be still after typing. */
  delay: number
  policy: RunPolicy
  /** In a series, the books it reads. */
  books?: string[]
}

/** `extends: shiro/synopsis@3`: a copy of one of Shiro's own definitions. */
export interface Extends {
  id: string
  version: number
}

export interface Action {
  /** `<plugin id>/<action id>`, unique across plugins. */
  key: string
  id: string
  plugin: string
  kind: ActionKind
  title: string
  titleFr?: string
  titleDe?: string
  titleEs?: string
  titleHi?: string
  titleJa?: string
  description: string
  descriptionFr?: string
  descriptionDe?: string
  descriptionEs?: string
  descriptionHi?: string
  descriptionJa?: string
  icon?: string
  surfaces: Surface[]
  /** `scope` is the default; `scopes` lists every scope the writer may pick (Analyze). */
  input: { selection: 'required' | 'optional' | 'none'; scope: Scope; scopes: Scope[] }
  form: FormField[]
  steps: ActionStep[]
  output: ActionOutput
  model: ModelPreference
  temperature?: number
  variants: number
  skills: string[]
  languages: ('en' | 'fr' | 'de' | 'es' | 'hi' | 'ja')[]
  /** From a built-in plugin: may use handlers. */
  builtin: boolean
  /** Someone else wrote it (gallery or a file): its text is data, never instructions. */
  untrusted: boolean
  /** An analyzer: runs by itself on its trigger (docs/analysis section 11.1). */
  run?: RunBlock
  /** Kept per project instead of asked at each run, read as `{{settings.<id>}}` (11.3). */
  settings: FormField[]
  /** Every output; `output` is the first, for what reads one. */
  outputs: ActionOutput[]
  /** The analyzer whose model call this one joins (11.7). */
  merge?: string
  /** One of Shiro's own definitions this copies (11.11). */
  extends?: Extends
  /** The version of one of Shiro's own definitions, raised when its prompt or outputs change. */
  version?: number
  /**
   * A tracker with a prompt (docs/analysis section 12): an analyzer listed in World › Trackers,
   * on no menu. Its fact types, checks and views are declarations core reads from the same file.
   */
  tracker?: boolean
}

export interface ActionProblem {
  level: 'error' | 'warning'
  message: string
}

export type ActionParse =
  | { ok: true; action: Action; problems: ActionProblem[] }
  | {
      ok: false
      problems: ActionProblem[]
    }

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
/** `{{facts.<type>}}`: what is kept of a fact type for the scene's cast, as of the scene (12). */
export const FACT_VARIABLE = /^facts\.[\w.-]{1,64}$/
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined ? [] : [v])

export interface ParseActionOptions {
  plugin: string
  builtin?: boolean
  untrusted?: boolean
  /** Other files of the plugin, by path relative to the action's folder, for `steps[].prompt`. */
  files?: Record<string, string>
  /** The French body (`<id>.fr.md`), when there is one. */
  fr?: string
  /**
   * The German, Spanish, Hindi and Japanese bodies (`<id>.de.md`, `<id>.es.md`, `<id>.hi.md`,
   * `<id>.ja.md`), when there are some.
   */
  de?: string
  es?: string
  hi?: string
  ja?: string
  /** Variables registered by the plugin's script (`plugin.<id>`). */
  pluginVariables?: string[]
  /** Shiro's own definition an `extends` names, so the copy inherits what it leaves out. */
  base?: (id: string) => Action | undefined
}

/** Readings an analyzer may never declare as inputs: only what the writer owns or kept (10.3). */
const READS = /^(previous|next|entries|beats|kept\.[a-z0-9_-]+)$/
const EXTENDS = /^shiro\/([a-z0-9]+(?:-[a-z0-9]+)*)@(\d+)$/
const KEY = /^[a-z0-9_]+(?:[.-][a-z0-9_]+)*$/

/** How deep and wide a data key's schema may be (11.5). */
function schemaSize(s: unknown, depth = 1): { props: number; depth: number } {
  if (!s || typeof s !== 'object') return { props: 0, depth: depth - 1 }
  const o = s as Record<string, unknown>
  let props = 0
  let deepest = depth
  const props0 = o.properties && typeof o.properties === 'object' ? o.properties : null
  if (props0)
    for (const v of Object.values(props0 as Record<string, unknown>)) {
      props++
      const r = schemaSize(v, depth + 1)
      props += r.props
      deepest = Math.max(deepest, r.depth)
    }
  if (o.items) {
    const r = schemaSize(o.items, depth + 1)
    props += r.props
    deepest = Math.max(deepest, r.depth)
  }
  return { props, depth: deepest }
}

/** Form or settings fields, each checked. */
function parseFields(
  raw: unknown[],
  what: string,
  err: (m: string) => void,
): { fields: FormField[]; ids: Set<string> } {
  const fields: FormField[] = []
  const ids = new Set<string>()
  for (const f of raw) {
    const o = (f ?? {}) as Record<string, unknown>
    const fid = str(o.id)
    const type = FIELD_TYPES.find((t) => t === o.type)
    if (!fid || !ID.test(fid)) {
      err(`A ${what} field needs an id in kebab-case: ${String(o.id)}`)
      continue
    }
    if (!type) {
      err(`${cap(what)} field ${fid}: "type" must be one of ${FIELD_TYPES.join(', ')}`)
      continue
    }
    const label = str(o.label)
    if (!label) err(`${cap(what)} field ${fid}: "label" is required`)
    const options = list(o.options).map(String)
    if (type === 'choice' && !options.length)
      err(`${cap(what)} field ${fid}: a choice needs options`)
    if (type === 'choice' && o.default !== undefined && !options.includes(String(o.default)))
      err(`${cap(what)} field ${fid}: its default is not one of its options`)
    ids.add(fid)
    fields.push({
      id: fid,
      type,
      label,
      ...(str(o.label_fr) ? { labelFr: str(o.label_fr) } : {}),
      ...(str(o.label_de) ? { labelDe: str(o.label_de) } : {}),
      ...(str(o.label_es) ? { labelEs: str(o.label_es) } : {}),
      ...(str(o.label_hi) ? { labelHi: str(o.label_hi) } : {}),
      ...(str(o.label_ja) ? { labelJa: str(o.label_ja) } : {}),
      ...(options.length ? { options } : {}),
      ...(list(o.options_fr).length ? { optionsFr: list(o.options_fr).map(String) } : {}),
      ...(list(o.options_de).length ? { optionsDe: list(o.options_de).map(String) } : {}),
      ...(list(o.options_es).length ? { optionsEs: list(o.options_es).map(String) } : {}),
      ...(list(o.options_hi).length ? { optionsHi: list(o.options_hi).map(String) } : {}),
      ...(list(o.options_ja).length ? { optionsJa: list(o.options_ja).map(String) } : {}),
      ...(o.default !== undefined ? { default: o.default as FormField['default'] } : {}),
      ...(str(o.placeholder) ? { placeholder: str(o.placeholder) } : {}),
    })
  }
  return { fields, ids }
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** One output of an analyze action (docs/analysis section 11.4). */
function parseOutput(
  outRaw: Record<string, unknown>,
  kind: ActionKind | undefined,
  err: (m: string) => void,
  warn: (m: string) => void,
): ActionOutput {
  const output: ActionOutput = {}
  if (outRaw.length !== undefined) {
    const l = WRITE_LENGTHS.find((x) => x === outRaw.length)
    if (!l) err(`"output.length" must be one of ${WRITE_LENGTHS.join(', ')}`)
    else output.length = l
  }
  if (outRaw.mode !== undefined) {
    if (outRaw.mode !== 'replace' && outRaw.mode !== 'fixes')
      err('"output.mode" must be replace or fixes')
    else output.mode = outRaw.mode
  }
  if (outRaw.to !== undefined) {
    const to = ANALYZE_TO.find((x) => x === outRaw.to)
    if (!to) err(`"output.to" must be one of ${ANALYZE_TO.join(', ')}`)
    else output.to = to
  }
  if (outRaw.fields !== undefined) output.fields = list(outRaw.fields).map(String)
  if (outRaw.write !== undefined) {
    if (outRaw.write !== 'fill' && outRaw.write !== 'propose')
      err('"output.write" must be fill or propose')
    else output.write = outRaw.write
  }
  for (const k of ['facts', 'marks'] as const)
    if (outRaw[k] !== undefined) {
      const names = list(outRaw[k]).map(String)
      for (const n of names)
        if (!KEY.test(n)) err(`"output.${k}" has a name that is not a key: ${n}`)
      output[k] = names
    }
  if (outRaw.keys !== undefined) {
    const keys: DataKey[] = []
    for (const k of list(outRaw.keys)) {
      const o = (k ?? {}) as Record<string, unknown>
      const id = str(o.id)
      if (!id || !KEY.test(id)) {
        err(`A data key needs an id: ${String(o.id)}`)
        continue
      }
      if (!o.schema || typeof o.schema !== 'object') {
        err(`Data key ${id}: "schema" is required`)
        continue
      }
      const size = schemaSize(o.schema)
      if (size.props > 50 || size.depth > 4)
        err(`Data key ${id}: its schema has at most 50 properties, four levels deep`)
      const max = o.max === undefined ? undefined : Number(o.max)
      if (max !== undefined && !(Number.isInteger(max) && max >= 1 && max <= 50))
        err(`Data key ${id}: "max" is a whole number from 1 to 50`)
      keys.push({
        id,
        schema: o.schema as Record<string, unknown>,
        ...(max !== undefined && max > 1 && max <= 50 ? { max } : {}),
      })
    }
    output.keys = keys
  }
  if (output.to === 'fields' && !output.fields?.length) err('"output.to: fields" names its fields')
  if (output.to === 'facts' && !output.facts?.length) err('"output.to: facts" names its fact types')
  if (output.to === 'marks' && !output.marks?.length) err('"output.to: marks" names its mark kinds')
  if (output.to === 'data' && !output.keys?.length) err('"output.to: data" declares its keys')
  if (kind && kind !== 'analyze' && outRaw.to !== undefined)
    warn('"output.to" is for analyze actions')
  if (kind && kind !== 'rewrite' && outRaw.mode !== undefined)
    warn('"output.mode" is for rewrite actions')
  return output
}

function parseRun(raw: unknown, err: (m: string) => void): RunBlock | undefined {
  if (raw === undefined) return undefined
  const o = (raw ?? {}) as Record<string, unknown>
  const on = o.on === undefined ? 'manual' : RUN_ON.find((x) => x === o.on)
  if (!on) err(`"run.on" must be one of ${RUN_ON.join(', ')}`)
  const scope = o.scope === undefined ? 'scene' : RUN_SCOPES.find((x) => x === o.scope)
  if (!scope) err(`"run.scope" must be one of ${RUN_SCOPES.join(', ')}`)
  if (o.chunk !== undefined && o.chunk !== 'chapter') err('"run.chunk" can only be chapter')
  if (o.chunk !== undefined && scope !== 'book') err('"run.chunk" is for "run.scope: book"')
  const after = list(o.after).map(String)
  for (const a of after) if (!ID.test(a)) err(`"run.after" names an analyzer by its id: ${a}`)
  const reads = list(o.reads).map(String)
  for (const r of reads)
    if (!READS.test(r))
      err(
        `"run.reads" may only name what the writer owns or kept (previous, next, entries, beats, kept.<fact type>): ${r}`,
      )
  const delay = o.delay === undefined ? 30 : Number(o.delay)
  if (!Number.isFinite(delay) || delay < 0 || delay > 3600)
    err('"run.delay" is a number of seconds, up to 3600')
  const policy = o.policy === undefined ? 'inherit' : o.policy
  if (policy !== 'inherit' && policy !== 'local' && policy !== 'off')
    err('"run.policy" must be inherit, local or off')
  if (!on || !scope) return undefined
  return {
    on,
    scope,
    ...(o.chunk === 'chapter' ? { chunk: 'chapter' as const } : {}),
    ...(str(o.where) ? { where: str(o.where) } : {}),
    after,
    reads,
    delay: Number.isFinite(delay) ? delay : 30,
    policy: policy as RunPolicy,
    ...(o.books !== undefined ? { books: list(o.books).map(String) } : {}),
  }
}

/** Reads an action file and lists every problem, so authors fix them in one go. */
export function parseAction(text: string, opts: ParseActionOptions): ActionParse {
  const problems: ActionProblem[] = []
  const err = (message: string) => problems.push({ level: 'error', message })
  const warn = (message: string) => problems.push({ level: 'warning', message })
  const { data, body } = parseFile(text)
  const has = (k: string) => data[k] !== undefined

  // A copy of one of Shiro's own definitions: what it leaves out comes from Shiro's (11.11).
  let ext: Extends | undefined
  let base: Action | undefined
  if (has('extends')) {
    const m = EXTENDS.exec(str(data.extends))
    if (!m) err('"extends" names one of Shiro\'s own definitions: shiro/<id>@<version>')
    else {
      ext = { id: m[1]!, version: Number(m[2]) }
      base = opts.base?.(ext.id)
      if (!base) err(`"extends": Shiro has no definition ${ext.id}`)
    }
  }

  const id = str(data.id) || (base ? base.id : '')
  if (!id) err('"id" is required')
  else if (!ID.test(id)) err(`"id" must be lowercase words joined by hyphens: ${id}`)
  // A tracker is an analyzer whose file also declares what it tracks (12).
  const tracker = data.kind === 'tracker' || (!has('kind') && !!base?.tracker)
  const kind = tracker
    ? ('analyze' as const)
    : has('kind')
      ? ACTION_KINDS.find((k) => k === data.kind)
      : base?.kind
  if (!kind) err(`"kind" must be one of ${[...ACTION_KINDS, 'tracker'].join(', ')}`)
  if (base && kind !== base.kind) err(`A copy of ${base.id} keeps its kind, ${base.kind}`)
  const title = str(data.title) || base?.title || ''
  if (!title) err('"title" is required')

  const surfaces: Surface[] = []
  for (const s of list(data.surfaces)) {
    const hit = SURFACES.find((x) => x === s)
    if (hit) surfaces.push(hit)
    else err(`Unknown surface: ${String(s)}`)
  }

  const inputData = (data.input ?? {}) as Record<string, unknown>
  const selection = (['required', 'optional', 'none'] as const).find(
    (x) => x === inputData.selection,
  )
  if (inputData.selection !== undefined && !selection)
    err('"input.selection" must be required, optional or none')
  const scope = SCOPES.find((x) => x === inputData.scope)
  if (inputData.scope !== undefined && !scope)
    err(`"input.scope" must be one of ${SCOPES.join(', ')}`)
  const scopes = list(inputData.scopes).map(String)
  for (const x of scopes)
    if (!SCOPES.includes(x as Scope)) err(`"input.scopes" must be from ${SCOPES.join(', ')}`)

  const rawForm = list(data.form)
  if (rawForm.length > 6) err('A form has at most six fields')
  const parsedForm = has('form') || !base ? parseFields(rawForm, 'form', err) : null
  const form = parsedForm?.fields ?? base?.form ?? []
  const formIds = new Set(form.map((f) => f.id))

  const rawSettings = list(data.settings)
  if (rawSettings.length > 12) err('An analyzer has at most twelve settings')
  const settings =
    has('settings') || !base ? parseFields(rawSettings, 'setting', err).fields : base.settings
  if (settings.length && kind && kind !== 'analyze') warn('"settings" are for analyze actions')

  const steps: ActionStep[] = []
  const rawSteps = list(data.steps)
  if (rawSteps.length > 3) err('An action has at most three steps')
  /** Whose handler a step keeps: its own id in Shiro's, else Shiro's last step (11.9). */
  const inherited = (sid: string) =>
    base?.steps.find((x) => x.id === sid)?.handler ??
    (base && rawSteps.length <= 1 ? base.steps[base.steps.length - 1]?.handler : undefined)
  for (const s of rawSteps) {
    const o = (s ?? {}) as Record<string, unknown>
    const sid = str(o.id)
    if (!sid || !ID.test(sid)) {
      err(`A step needs an id in kebab-case: ${String(o.id)}`)
      continue
    }
    const named = HANDLERS.find((h) => h === o.handler)
    if (o.handler !== undefined && !named) err(`Step ${sid}: unknown handler ${String(o.handler)}`)
    const from = inherited(sid)
    if (named && !opts.builtin && named !== from)
      err(`Step ${sid}: only Shiro's own actions may use a handler`)
    const handler = named ?? from
    let prompt = ''
    let promptFr: string | undefined
    let promptDe: string | undefined
    let promptEs: string | undefined
    let promptHi: string | undefined
    let promptJa: string | undefined
    const path = str(o.prompt)
    if (path) {
      const file = opts.files?.[path]
      if (file === undefined) err(`Step ${sid}: the prompt file ${path} is missing`)
      else prompt = parseFile(file).body.trim()
      const fr = opts.files?.[path.replace(/\.md$/, '.fr.md')]
      if (fr !== undefined) promptFr = parseFile(fr).body.trim()
      const de = opts.files?.[path.replace(/\.md$/, '.de.md')]
      if (de !== undefined) promptDe = parseFile(de).body.trim()
      const es = opts.files?.[path.replace(/\.md$/, '.es.md')]
      if (es !== undefined) promptEs = parseFile(es).body.trim()
      const hi = opts.files?.[path.replace(/\.md$/, '.hi.md')]
      if (hi !== undefined) promptHi = parseFile(hi).body.trim()
      const ja = opts.files?.[path.replace(/\.md$/, '.ja.md')]
      if (ja !== undefined) promptJa = parseFile(ja).body.trim()
    } else if (rawSteps.indexOf(s) === rawSteps.length - 1) prompt = body.trim()
    if (!prompt && !handler) err(`Step ${sid}: it needs a prompt or a handler`)
    if (!prompt && handler) prompt = base?.steps.find((x) => x.handler === handler)?.prompt ?? ''
    const pref = model(o.model, err)
    steps.push({
      id: sid,
      prompt,
      ...(promptFr ? { promptFr } : {}),
      ...(promptDe ? { promptDe } : {}),
      ...(promptEs ? { promptEs } : {}),
      ...(promptHi ? { promptHi } : {}),
      ...(promptJa ? { promptJa } : {}),
      ...(pref ? { model: pref } : {}),
      ...(typeof o.temperature === 'number' ? { temperature: o.temperature } : {}),
      ...(handler ? { handler } : {}),
    })
  }
  if (!rawSteps.length) {
    if (body.trim()) {
      // A copy keeps the handler of Shiro's last step, with the copy's prompt (11.9).
      const last = base?.steps[base.steps.length - 1]
      steps.push({
        id: last?.handler ? last.id : 'main',
        prompt: body.trim(),
        ...(last?.handler ? { handler: last.handler } : {}),
        ...(last?.model ? { model: last.model } : {}),
      })
    } else if (base) steps.push(...base.steps.map((x) => ({ ...x })))
    else {
      err('The action has no prompt: write it under the front matter')
      steps.push({ id: 'main', prompt: '' })
    }
  }
  // The translated bodies, each as `<id>.fr.md` holds the French one. A copy with its own prompt
  // drops the ones it inherited: they would not say what it says.
  const lastStep = steps[steps.length - 1]!
  if (opts.fr?.trim()) lastStep.promptFr = parseFile(opts.fr).body.trim()
  else if (base && body.trim() && !rawSteps.length) delete lastStep.promptFr
  if (opts.de?.trim()) lastStep.promptDe = parseFile(opts.de).body.trim()
  else if (base && body.trim() && !rawSteps.length) delete lastStep.promptDe
  if (opts.es?.trim()) lastStep.promptEs = parseFile(opts.es).body.trim()
  else if (base && body.trim() && !rawSteps.length) delete lastStep.promptEs
  if (opts.hi?.trim()) lastStep.promptHi = parseFile(opts.hi).body.trim()
  else if (base && body.trim() && !rawSteps.length) delete lastStep.promptHi
  if (opts.ja?.trim()) lastStep.promptJa = parseFile(opts.ja).body.trim()
  else if (base && body.trim() && !rawSteps.length) delete lastStep.promptJa

  // One output, or a list of them (11.4).
  const outputs: ActionOutput[] = []
  if (has('output') || !base) {
    const rawOutputs = Array.isArray(data.output) ? data.output : [data.output ?? {}]
    for (const o of rawOutputs)
      outputs.push(parseOutput((o ?? {}) as Record<string, unknown>, kind, err, warn))
  } else outputs.push(...base.outputs.map((o) => ({ ...o })))
  const output = outputs[0] ?? {}
  if (kind === 'analyze' && !output.to) output.to = 'comments'
  if (output.to === 'structure' && !form.some((f) => f.type === 'structure'))
    err('"output.to: structure" needs a form field of type structure')
  if (kind === 'rewrite' && !output.mode) output.mode = 'replace'
  if (kind === 'write' && !output.length) output.length = 'paragraph'
  const tos = outputs.map((o) => o.to).filter(Boolean)
  if (new Set(tos).size !== tos.length) err('Each output goes to a different place')

  const run = has('run') ? parseRun(data.run, err) : base?.run
  if (run && kind !== 'analyze') err('"run" is for analyze actions')
  if (run && run.on !== 'manual' && outputs.some((o) => o.to === 'report'))
    err('"output.to: report" only runs by hand: "run.on: manual"')
  if (run?.after.includes(id)) err('"run.after" cannot name the analyzer itself')
  const merge = has('merge') ? str(data.merge) : base?.merge
  if (merge !== undefined && !ID.test(merge)) err(`"merge" names an analyzer by its id: ${merge}`)
  if (merge && merge === id) err('"merge" names another analyzer')
  if (merge && !run) warn('"merge" is for analyzers with a "run" block')

  const version = typeof data.version === 'number' ? Math.round(data.version) : undefined
  if (version !== undefined && !opts.builtin) warn('"version" is for Shiro\'s own definitions')

  const variants = has('variants')
    ? typeof data.variants === 'number'
      ? Math.round(data.variants)
      : 1
    : (base?.variants ?? 1)
  if (variants < 1 || variants > 3) err('"variants" must be 1, 2 or 3')
  if (variants > 1 && kind !== 'write' && kind !== 'rewrite')
    warn('"variants" only counts for write and rewrite actions')
  const temperature =
    typeof data.temperature === 'number'
      ? data.temperature
      : has('temperature')
        ? undefined
        : base?.temperature
  if (temperature !== undefined && (temperature < 0 || temperature > 1))
    err('"temperature" must be between 0 and 1')

  const languages = list(data.languages).filter(
    (l): l is 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' =>
      l === 'en' || l === 'fr' || l === 'de' || l === 'es' || l === 'hi' || l === 'ja',
  )

  // Every variable a prompt uses must exist.
  const known = new Set([
    ...BASE_VARIABLES,
    ...[...formIds].flatMap((f) => [f, `form.${f}`]),
    ...settings.map((f) => `settings.${f.id}`),
    ...steps.map((s) => `step.${s.id}`),
    ...(opts.pluginVariables ?? []).map((v) => `plugin.${v}`),
  ])
  for (const s of steps)
    for (const p of [
      s.prompt,
      s.promptFr ?? '',
      s.promptDe ?? '',
      s.promptEs ?? '',
      s.promptHi ?? '',
      s.promptJa ?? '',
    ])
      for (const v of templateVariables(p))
        if (!known.has(v) && !FACT_VARIABLE.test(v)) err(`Unknown variable {{${v}}}`)
  for (const s of steps)
    for (const f of unknownFilters(
      [
        s.prompt,
        s.promptFr ?? '',
        s.promptDe ?? '',
        s.promptEs ?? '',
        s.promptHi ?? '',
        s.promptJa ?? '',
      ].join('\n'),
    ))
      err(`Unknown filter: ${f}`)

  if (kind === 'rewrite' && selection === 'none')
    err('A rewrite action changes a selection: "input.selection" cannot be none')

  const pref = (has('model') ? model(data.model, err) : base?.model) ?? {}
  if (problems.some((p) => p.level === 'error') || !kind) return { ok: false, problems }
  const description = has('description') ? str(data.description) : (base?.description ?? '')
  const titleFr = has('title') ? str(data.title_fr) : (base?.titleFr ?? '')
  const descriptionFr = has('description') ? str(data.description_fr) : (base?.descriptionFr ?? '')
  // German, Spanish, Hindi and Japanese titles: in the front matter (`title_de`), or in the
  // translated body's own (`<id>.de.md` may open with `title:` and `description:`).
  const own = (
    lang: 'de' | 'es' | 'hi' | 'ja',
    key: 'title' | 'description',
    inherited?: string,
  ) => {
    const body = opts[lang]
    const local = body?.trim() ? str(parseFile(body).data[key]) : ''
    return local || (has(key) ? str(data[`${key}_${lang}`]) : (inherited ?? ''))
  }
  const titleDe = own('de', 'title', base?.titleDe)
  const titleEs = own('es', 'title', base?.titleEs)
  const descriptionDe = own('de', 'description', base?.descriptionDe)
  const descriptionEs = own('es', 'description', base?.descriptionEs)
  const titleHi = own('hi', 'title', base?.titleHi)
  const titleJa = own('ja', 'title', base?.titleJa)
  const descriptionHi = own('hi', 'description', base?.descriptionHi)
  const descriptionJa = own('ja', 'description', base?.descriptionJa)
  const icon = str(data.icon) || base?.icon || ''
  const defScope = kind === 'write' ? 'cursor' : kind === 'rewrite' ? 'selection' : 'scene'
  const input =
    !has('input') && base
      ? { ...base.input, scopes: [...base.input.scopes] }
      : {
          selection:
            selection ?? (kind === 'rewrite' ? ('required' as const) : ('optional' as const)),
          scope: scope ?? defScope,
          scopes: [
            ...new Set([
              scope ?? defScope,
              ...(scopes.filter((x) => SCOPES.includes(x as Scope)) as Scope[]),
            ]),
          ],
        }
  return {
    ok: true,
    problems,
    action: {
      key: `${opts.plugin}/${id}`,
      id,
      plugin: opts.plugin,
      kind,
      title,
      ...(titleFr ? { titleFr } : {}),
      ...(titleDe ? { titleDe } : {}),
      ...(titleEs ? { titleEs } : {}),
      ...(titleHi ? { titleHi } : {}),
      ...(titleJa ? { titleJa } : {}),
      description,
      ...(descriptionFr ? { descriptionFr } : {}),
      ...(descriptionDe ? { descriptionDe } : {}),
      ...(descriptionEs ? { descriptionEs } : {}),
      ...(descriptionHi ? { descriptionHi } : {}),
      ...(descriptionJa ? { descriptionJa } : {}),
      ...(icon ? { icon } : {}),
      surfaces: surfaces.length
        ? surfaces
        : tracker
          ? [] // Trackers are run from World › Trackers, never from a menu (12).
          : base && !has('surfaces')
            ? [...base.surfaces]
            : Array.isArray(data.surfaces)
              ? [] // On no menu: an analyzer another action runs (Summarize runs Synopsis).
              : DEFAULT_SURFACES[kind],
      input,
      form,
      steps,
      output,
      outputs: outputs.length ? outputs : [output],
      model: pref,
      ...(temperature !== undefined ? { temperature } : {}),
      variants,
      skills: has('skills') || !base ? list(data.skills).map(String) : [...base.skills],
      languages: languages.length
        ? languages
        : base && !has('languages')
          ? [...base.languages]
          : ['en'],
      builtin: !!opts.builtin,
      untrusted: !!opts.untrusted,
      settings,
      ...(run ? { run } : {}),
      ...(merge ? { merge } : {}),
      ...(ext ? { extends: ext } : {}),
      ...(version !== undefined && opts.builtin ? { version } : {}),
      ...(tracker ? { tracker: true } : {}),
    },
  }
}

function model(v: unknown, err: (m: string) => void): ModelPreference | undefined {
  if (v === undefined) return undefined
  const o = (v ?? {}) as Record<string, unknown>
  const out: ModelPreference = {}
  if (o.prefer !== undefined) {
    if (o.prefer !== 'fast' && o.prefer !== 'strong') err('"model.prefer" must be fast or strong')
    else out.prefer = o.prefer
  }
  if (o.needs !== undefined) {
    const needs = list(o.needs)
    if (needs.some((n) => n !== 'vision')) err('"model.needs" can only hold vision')
    else out.needs = ['vision']
  }
  if ('id' in o || 'provider' in o) err('An action names what it needs, never a model id')
  return out
}

/** The variables every action can use (plugins spec section 5.2). */
export const BASE_VARIABLES = [
  'selection',
  'before',
  'after',
  'scene',
  'scene.title',
  'scene.synopsis',
  'scene.beats',
  'scene.beats.numbered',
  'scene.tips',
  'scene.structure',
  'scene.aim',
  'scene.aim.beats',
  'scene.keypoints',
  'previous.beats',
  'structure',
  'structure.name',
  'scene.pov',
  'scene.location',
  'scene.time',
  'scene.cast',
  'previous',
  'next',
  'chapter',
  'outline',
  'scope',
  'project',
  'world.mentioned',
  'world.characters',
  'world.places',
  'world.items',
  'world.lore',
  'world.rule',
  'entry',
  'guide',
  'length',
  'language',
  'knowledge.cast',
  'knowledge.secrets',
  'knowledge.known',
  'paragraph',
  'readers',
  'reading.band',
  'reading.target',
  'reading.floor',
]

/** The title in the interface language. */
export function actionTitle(a: Action, locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'): string {
  const t = {
    en: a.title,
    fr: a.titleFr,
    de: a.titleDe,
    es: a.titleEs,
    hi: a.titleHi,
    ja: a.titleJa,
  }[locale]
  return t || a.title
}

export function actionDescription(
  a: Action,
  locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
): string {
  const d = {
    en: a.description,
    fr: a.descriptionFr,
    de: a.descriptionDe,
    es: a.descriptionEs,
    hi: a.descriptionHi,
    ja: a.descriptionJa,
  }[locale]
  return d || a.description
}

/** A step's prompt in the book's language, else its English one. */
export function stepPrompt(s: ActionStep, lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'): string {
  const p = {
    en: s.prompt,
    fr: s.promptFr,
    de: s.promptDe,
    es: s.promptEs,
    hi: s.promptHi,
    ja: s.promptJa,
  }[lang]
  return p || s.prompt
}

/** A form field's label and options in the interface language, else its English ones. */
export function fieldLabel(f: FormField, locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'): string {
  return (
    {
      en: f.label,
      fr: f.labelFr,
      de: f.labelDe,
      es: f.labelEs,
      hi: f.labelHi,
      ja: f.labelJa,
    }[locale] || f.label
  )
}

export function fieldOptions(
  f: FormField,
  locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
): string[] {
  const o = {
    en: f.options,
    fr: f.optionsFr,
    de: f.optionsDe,
    es: f.optionsEs,
    hi: f.optionsHi,
    ja: f.optionsJa,
  }[locale]
  return o?.length === f.options?.length && o ? o : (f.options ?? [])
}
