import { langOf } from '@shiro/core'
import {
  actionsFromFiles,
  applyAll,
  builtinActions,
  resolveActions,
  shiroBase,
  type Resolved,
  type Source,
  fieldsOp,
  useOfAction,
  isActionFile,
  newChangeSet,
  runAction,
  undoChangeSet,
  type Action,
  type ActionPlace,
  type ActionResult,
  type ExtraTool,
  type ModelHandle,
  type ModelPreference,
  type ModelRef,
  type Scope,
  type Surface,
  type SystemBlock,
  type WriteLength,
  STRUCTURE_SKILL_ALIASES,
  actionTitle,
  isCloudStop,
  FALLBACK_MODEL,
} from '@shiro/ai'
import type { BookStructure } from '@shiro/core'
import { defineStore } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue'
import { useAiWorkStore } from './aiWork'
import { useBackend } from '../backend/types'
import { useAiStore } from './ai'
import { useAnalysisStore } from './analysis'
import { STRUCTURE_BOARD, useBoardStore } from './board'
import { useCommentsStore } from './comments'
import { useInspectorStore } from './inspector'
import { usePluginsStore } from './plugins'
import { useShiroStore } from './shiro'
import { useSkillsStore } from './skills'
import { useStructuresStore } from './structures'
import { useUiStore } from './ui'
import { useWorkspaceStore } from './workspace'
import { useWorldScanStore } from './worldScan'

/** Actions the writer made or duplicated in this project. */
export const PROJECT_ACTIONS = '.shiro/actions'
const LIBRARY_KEY = 'shiro.actions.library'
const PREFS_KEY = 'shiro.actions'

interface Prefs {
  /** Actions turned off, by key. */
  off: string[]
  /** Places an action is left out of while on, as `<key> <surface>`. */
  hidden: string[]
  /** The Write bar's last length and variants, per project. */
  write: Record<string, { length: WriteLength; variants: number }>
}

function loadPrefs(): Prefs {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(PREFS_KEY) ?? '{}') as Partial<Prefs>
    return { off: v.off ?? [], hidden: v.hidden ?? [], write: v.write ?? {} }
  } catch {
    return { off: [], hidden: [], write: {} }
  }
}
function loadLibrary(): Record<string, string> {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(LIBRARY_KEY) ?? '{}') as Record<
      string,
      string
    >
  } catch {
    return {}
  }
}

export interface RunOptions {
  place: ActionPlace
  form?: Record<string, unknown>
  guide?: string
  length?: WriteLength
  variants?: number
  temperature?: number
  entry?: string
  followBeats?: boolean
  fromBeat?: number
  /** Write, a whole scene: the words it aims for, shared out across its beats. */
  words?: number
  /** Write, drafting a scene with the first draft engine: its shared layers and context. */
  draft?: { system: SystemBlock[]; context: string }
  /** Analyze: one of the action's scopes. */
  scope?: Scope
  /** The model for this run only. */
  model?: ModelRef | null
  onText?: (variant: number, text: string) => void
  /** Write, a whole scene beat by beat: told each beat as it starts. */
  onBeat?: (beat: number) => void
  signal?: AbortSignal
  /** Send again from the context inspector: the caller runs it its own way (Write again). */
  again?: () => void
  /** Told the inspector's run for this run, so its surface can open it. */
  onRun?: (id: string) => void
  /**
   * Runs it again on another model, the caller's own way (Write and Rewrite show their result in
   * the text): the credit tooltip's "Try with" Shiro's lighter model.
   */
  lighter?: (model: ModelRef) => void
  /**
   * Told why the run came back with nothing, when it failed (not stopped, not waiting on Shiro
   * Cloud): `off`, `noModel`, `locked`, `unconfirmed`, `needsVision` or the provider's words.
   * A run over many scenes keeps each scene's own reason this way.
   */
  onError?: (message: string) => void
  /**
   * Analyze: how the result is put in the book, around `deliver` (Fill the beats: one at a time,
   * into the run's one entry in History).
   */
  delivering?: (deliver: () => Promise<boolean>) => Promise<boolean>
}

/**
 * Actions (AI spec sections 2 to 5 and 9): every action from Shiro, plugins, the writer's library
 * and this project, which ones are on, the model each runs on, and where results go. Write and
 * Rewrite results go back to the editor; Analyze results become comments, fields, World
 * proposals or a report; Chat actions become a message in the chat.
 */
export const useActionsStore = defineStore('actions', () => {
  const ai = useAiStore()
  const shiro = useShiroStore()
  const workspace = useWorkspaceStore()
  const skills = useSkillsStore()
  const ui = useUiStore()
  const backend = useBackend()

  const prefs = ref<Prefs>(loadPrefs())
  const library = ref<Record<string, string>>(loadLibrary())
  watch(
    prefs,
    (v) => {
      try {
        globalThis.localStorage?.setItem(PREFS_KEY, JSON.stringify(v))
      } catch {
        // Storage full or blocked: the choice holds for this session.
      }
    },
    { deep: true },
  )
  // The library lives on this device and, when signed in, in Shiro Cloud (plugins spec 3.2).
  let fromCloud = false
  let pushTimer: ReturnType<typeof setTimeout> | undefined
  watch(
    library,
    (v) => {
      try {
        globalThis.localStorage?.setItem(LIBRARY_KEY, JSON.stringify(v))
      } catch {
        // As above.
      }
      if (fromCloud) return
      clearTimeout(pushTimer)
      pushTimer = setTimeout(() => void usePluginsStore().saveMyActions(library.value), 1000)
    },
    { deep: true },
  )
  /** The library from Shiro Cloud; actions only this device has are kept and sent up. */
  function mergeLibrary(files: Record<string, string>) {
    const local = library.value
    const merged = { ...local, ...files }
    fromCloud = true
    library.value = merged
    void Promise.resolve().then(() => (fromCloud = false))
    if (Object.keys(local).some((f) => !(f in files))) void usePluginsStore().saveMyActions(merged)
  }

  /** Action files of this project (`.shiro/actions/*.md`), read when it opens. */
  const projectFiles = shallowRef<Record<string, string>>({})
  async function loadProject() {
    const fs = workspace.vault?.fs
    projectFiles.value = {}
    if (!fs || !(await fs.exists(PROJECT_ACTIONS))) return
    const out: Record<string, string> = {}
    for (const e of await fs.list(PROJECT_ACTIONS))
      if (e.kind === 'file' && e.name.endsWith('.md'))
        out[e.name] = await fs.read(`${PROJECT_ACTIONS}/${e.name}`)
    projectFiles.value = out
  }
  watch(
    () => workspace.vault,
    () => void loadProject(),
    { immediate: true },
  )

  /** Action files of the book's series and universe (`<group>/.shiro/actions/`), shared by every book. */
  const groupFiles = shallowRef<{ level: 'series' | 'universe'; files: Record<string, string> }[]>(
    [],
  )
  async function loadGroups() {
    const out: { level: 'series' | 'universe'; files: Record<string, string> }[] = []
    for (const g of workspace.groups) {
      const files: Record<string, string> = {}
      if (await g.fs.exists(PROJECT_ACTIONS).catch(() => false))
        for (const e of await g.fs.list(PROJECT_ACTIONS))
          if (e.kind === 'file' && e.name.endsWith('.md'))
            files[e.name] = await g.fs.read(`${PROJECT_ACTIONS}/${e.name}`)
      out.push({ level: g.file.level === 'universe' ? 'universe' : 'series', files })
    }
    groupFiles.value = out
  }
  watch(
    () => workspace.groups,
    () => void loadGroups(),
    { immediate: true },
  )

  // A file that extends one of Shiro's definitions inherits what it leaves out (docs/analysis 11.11).
  const projectActions = computed(
    () => actionsFromFiles(projectFiles.value, { plugin: 'project', base: shiroBase }).actions,
  )
  /** What is wrong in the project's and the series' files, by file, for the editors. */
  const fileProblems = computed(() => [
    ...actionsFromFiles(projectFiles.value, { plugin: 'project', base: shiroBase }).problems,
    ...groupFiles.value.flatMap(
      (g) => actionsFromFiles(g.files, { plugin: g.level, base: shiroBase }).problems,
    ),
  ])
  const libraryActions = computed(
    () => actionsFromFiles(library.value, { plugin: 'library', base: shiroBase }).actions,
  )
  const pluginActions = computed(() => usePluginsStore().actions)

  /** Where every action comes from, in the order the first with an id wins (11.11). */
  const sources = computed<Source[]>(() => {
    const plugins = usePluginsStore()
    // Plugins the project carries, and Shiro's own, are the same on every device.
    const here = new Set([...plugins.inProject, ...plugins.builtins].map((p) => p.manifest.id))
    return [
      { origin: 'project', actions: projectActions.value },
      ...groupFiles.value.map((g) => ({
        origin: g.level,
        actions: actionsFromFiles(g.files, { plugin: g.level, base: shiroBase }).actions,
      })),
      { origin: 'library', actions: libraryActions.value },
      {
        origin: 'plugin',
        actions: pluginActions.value.filter((a) => here.has(a.plugin)),
        inProject: true,
      },
      { origin: 'plugin', actions: pluginActions.value.filter((a) => !here.has(a.plugin)) },
      { origin: 'shiro', actions: builtinActions() },
    ]
  })
  /** One definition per id: a copy replaces the one it was made from (11.11). */
  const resolved = computed<Map<string, Resolved>>(() => resolveActions(sources.value))
  /** What background reading uses: only what the project holds (10.5). */
  const background = computed<Map<string, Resolved>>(() =>
    resolveActions(sources.value, { background: true }),
  )

  /** Every action, one per id: the project's, the series', the library's, plugins', Shiro's. */
  const all = computed<Action[]>(() => [...resolved.value.values()].map((r) => r.action))
  const enabled = (a: Action) => !prefs.value.off.includes(a.key)
  function setEnabled(key: string, on: boolean) {
    const off = prefs.value.off.filter((k) => k !== key)
    prefs.value = { ...prefs.value, off: on ? off : [...off, key] }
  }
  /** Whether an action that is on shows in one of its places (Settings, Actions, its drawer). */
  const shownOn = (a: Action, surface: Surface) =>
    !prefs.value.hidden.includes(`${a.key} ${surface}`)
  function setShownOn(key: string, surface: Surface, shown: boolean) {
    const id = `${key} ${surface}`
    const hidden = prefs.value.hidden.filter((k) => k !== id)
    prefs.value = { ...prefs.value, hidden: shown ? hidden : [...hidden, id] }
  }
  const byKey = (key: string) => all.value.find((a) => a.key === key)
  /** One of Shiro's own actions by id, or any action by key. */
  const find = (id: string) => byKey(id) ?? all.value.find((a) => a.id === id)
  /** Where an action comes from, in menu order: Shiro's, plugins', the library's, the project's. */
  const rank = (a: Action) =>
    a.builtin ? 0 : a.plugin === 'library' ? 2 : a.plugin === 'project' ? 3 : 1
  /** The actions on one surface, Shiro's first within each kind. */
  function on(surface: Surface, kind?: Action['kind']) {
    return all.value
      .filter(
        (a) =>
          enabled(a) &&
          a.surfaces.includes(surface) &&
          shownOn(a, surface) &&
          (!kind || a.kind === kind),
      )
      .map((a, i) => ({ a, i }))
      .sort((x, y) => rank(x.a) - rank(y.a) || x.i - y.i)
      .map((x) => x.a)
  }

  // ---------------------------------------------------------------- the Write bar's memory

  function writePrefs(): { length: WriteLength; variants: number } {
    return prefs.value.write[workspace.currentId ?? ''] ?? { length: 'paragraph', variants: 1 }
  }
  function setWritePrefs(p: { length: WriteLength; variants: number }) {
    const id = workspace.currentId
    if (!id) return
    prefs.value = { ...prefs.value, write: { ...prefs.value.write, [id]: p } }
  }

  // ---------------------------------------------------------------- models

  /**
   * How an action runs on a model (`useOfAction`): its category from its kind, `prefer: fast`
   * behind the scenes, `prefer: strong` and a whole scene past small models on this computer. A
   * step that prefers another model than the action's own runs on its category alone: the
   * action's own model is for the action's own steps.
   */
  function useFor(a: Action, pref: ModelPreference | undefined = a.model, length?: WriteLength) {
    const u = useOfAction(
      { key: a.key, kind: a.kind, model: pref },
      { strong: a.kind === 'write' && length === 'scene' },
    )
    return pref === a.model || pref?.prefer === a.model.prefer ? u : { ...u, key: `${a.key}#step` }
  }
  /** The model an action runs on now: this run's choice, the book's, the action's own, or its category's. */
  function modelRef(a: Action, length?: WriteLength, override?: ModelRef | null) {
    return ai.refFor(useFor(a, a.model, length), override)
  }

  // ---------------------------------------------------------------- running

  /** Actions running now, by key; the editor shows them as busy. */
  const running = ref<string[]>([])
  const error = ref<{ action: string; message: string } | null>(null)
  /** A short message after an Analyze action, with Undo when it changed fields. */
  const notice = ref<{ text: string; undo?: () => Promise<void> } | null>(null)
  /** A report from an Analyze action, shown in a sheet. */
  const report = ref<{ title: string; markdown: string } | null>(null)

  const askedBy = () => backend.cloud?.state.account?.name || 'me'

  /**
   * An action Shiro Cloud stopped waits, and runs again the way it was started. Stopped on a model
   * other than Shiro's lighter one (`ran`), it may also run again on that one, which costs a
   * fraction: Analyze and Chat actions deliver it here, Write and Rewrite their own way.
   */
  function waitFor(a: Action, opts: RunOptions, ran?: string) {
    const l = useUiStore().locale ?? workspace.vault?.project.language
    const light: ModelRef = { route: 'cloud', provider: 'shiro', modelId: FALLBACK_MODEL }
    const again =
      ran && ran !== FALLBACK_MODEL
        ? opts.lighter
          ? () => opts.lighter!(light)
          : a.kind === 'analyze' || a.kind === 'chat'
            ? () => void runAndDeliver(a, { ...opts, model: light })
            : null
        : null
    ai.waitFor({
      what: 'action',
      label: actionTitle(a, langOf(l)),
      resume: opts.again ?? (() => void runAndDeliver(a, opts)),
      ...(again ? { lighter: { model: ai.nameOf(light), run: again } } : {}),
    })
  }

  async function run(a: Action, opts: RunOptions): Promise<ActionResult | null> {
    const b = shiro.book()
    if (!b || ai.disabled) {
      opts.onError?.('off')
      return null
    }
    error.value = null
    const chosen = opts.model ?? null
    const inspector = useInspectorStore()
    // What it ran on, for the AI history: the scene or chapter, by its title.
    const on = opts.place.scene ?? opts.place.chapter
    const about = on ? workspace.vault?.node(on)?.title : undefined
    const rid = inspector.start(a.kind, '', {
      action: a.key,
      ...(about ? { about } : {}),
      again: opts.again ?? (() => void runAndDeliver(a, opts)),
    })
    opts.onRun?.(rid)
    // Each step may prefer a fast or a strong model; each preference is resolved once.
    const prefs = [a.model, ...a.steps.map((s) => s.model ?? a.model)]
    const handles = new Map<string, ModelHandle>()
    const own = useFor(a, a.model, opts.length)
    for (const p of prefs) {
      const u = useFor(a, p, opts.length)
      if (handles.has(u.key)) continue
      const h = await ai.handle(u, u.key === own.key ? chosen : null, undefined, rid)
      if (h) handles.set(u.key, h)
    }
    let main = handles.get(own.key)
    // An action that needs to see images runs on a model that can (AI spec section 7.2): the
    // kind's model when it sees, else the first of the writer's models that does.
    if (main && a.model.needs?.includes('vision') && !main.profile.vision) {
      main = undefined
      for (const c of ai.choices) {
        const h = await ai.handle(own, c.ref, undefined, rid)
        if (h?.profile.vision) {
          main = h
          break
        }
      }
      if (!main) {
        error.value = { action: a.key, message: 'needsVision' }
        opts.onError?.('needsVision')
        return null
      }
      handles.set(own.key, main)
    }
    if (!main) {
      // An address not confirmed yet holds the free credits back: the action waits for it.
      const unconfirmed = !ai.locked && !!backend.cloud?.state.account?.unconfirmed
      if (unconfirmed) waitFor(a, opts)
      error.value = {
        action: a.key,
        message: ai.locked ? 'locked' : unconfirmed ? 'unconfirmed' : 'noModel',
      }
      opts.onError?.(error.value.message)
      return null
    }
    const pick = (p?: ModelPreference) => handles.get(useFor(a, p, opts.length).key) ?? main
    running.value = [...running.value, a.key]
    // Summarize runs the synopsis analyzer that runs in this project, with its settings, as a
    // proposal (docs/analysis section 11.10): editing the analyzer changes both.
    const analyzer =
      a.builtin && a.id === 'summarize' ? useAnalysisStore().forHand('synopsis') : null
    try {
      const r = await runAction({
        ...(analyzer ? { analyzer } : {}),
        action: a,
        model: pick,
        book: b,
        place: opts.place,
        locale:
          (workspace.vault?.project.language as
            'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' | undefined) ?? 'en',
        // An action's skills by name: its own plugin's first (`<plugin id>/<name>`), or built-in.
        // The book's (its own, the library's voices, which the runner narrows to the scene's, and
        // the library's styles it names as how it sounds).
        skills: [
          ...skills.all.filter(
            (s) =>
              skills.forBook.includes(s) ||
              a.skills.some(
                (n) =>
                  s.name === n ||
                  s.name === `${a.plugin}/${n}` ||
                  s.name === STRUCTURE_SKILL_ALIASES[n],
              ),
          ),
        ],
        guards: ai.guards,
        worldScan: useWorldScanStore().file,
        ...(opts.form ? { form: opts.form } : {}),
        ...(opts.guide !== undefined ? { guide: opts.guide } : {}),
        ...(opts.length ? { length: opts.length } : {}),
        ...(opts.variants ? { variants: opts.variants } : {}),
        ...(opts.temperature !== undefined ? { temperature: opts.temperature } : {}),
        ...(opts.followBeats !== undefined ? { followBeats: opts.followBeats } : {}),
        ...(opts.words ? { words: opts.words } : {}),
        ...(opts.draft ? { draft: opts.draft } : {}),
        ...(opts.fromBeat !== undefined ? { fromBeat: opts.fromBeat } : {}),
        ...(opts.scope ? { scope: opts.scope } : {}),
        ...(opts.entry ? { entry: opts.entry } : {}),
        ...(structureFor(a, opts.form) ? { structure: structureFor(a, opts.form)! } : {}),
        world: inspector.actionWorld,
        onWorld: (picks) => inspector.world(rid, picks),
        ...(a.plugin !== 'project' && a.plugin !== 'library' && !a.builtin
          ? { pluginVariables: await usePluginsStore().variablesFor(a.plugin) }
          : {}),
        ...(opts.onText ? { onText: opts.onText } : {}),
        ...(opts.onBeat ? { onBeat: opts.onBeat } : {}),
        ...(opts.signal ? { signal: opts.signal } : {}),
      })
      if (r) {
        const work = useAiWorkStore()
        work.did(main.id, 'actions')
        if (r.kind === 'analyze' && r.to === 'world') work.did(main.id, 'found', r.proposals.length)
      }
      return r
    } catch (e) {
      // Stopped by Shiro Cloud (pick 1A): the credit card says why, and the action waits for the
      // writer to go on, then runs by itself. Not an error.
      if (isCloudStop(e) && e.kind !== 'paused') {
        waitFor(a, opts, main.id)
        return null
      }
      // Stopped by the writer: each provider's library says so its own way, so the signal decides.
      if ((e as Error).name !== 'AbortError' && !opts.signal?.aborted) {
        error.value = { action: a.key, message: (e as Error).message }
        opts.onError?.((e as Error).message)
      }
      return null
    } finally {
      running.value = running.value.filter((k) => k !== a.key)
    }
  }

  /**
   * Runs an Analyze or Chat action and delivers its result where it belongs. Write and Rewrite
   * actions run from the editor, which shows their results itself.
   */
  async function runAndDeliver(a: Action, opts: RunOptions): Promise<boolean> {
    if (a.kind === 'chat') {
      const r = await run(a, opts)
      if (!r || r.kind !== 'chat') return false
      ui.shiroOpen = true
      await shiro.ask(r.message)
      return true
    }
    const r = await run(a, opts)
    if (!r) return false
    return opts.delivering ? opts.delivering(() => deliver(a, r)) : deliver(a, r)
  }

  /** An action waiting for its form (and scope) before it runs, in the run dialog. */
  const asking = ref<{
    action: Action
    place: ActionPlace
    scope?: Scope
    /** Several scenes picked on the Board: the action runs on each. */
    scenes?: string[]
  } | null>(null)

  /**
   * Runs an Analyze or Chat action from a menu, Cmd+K or the chat: its form first when it has one
   * (plugins spec section 5.1), then on the scope chosen.
   */
  function start(a: Action, place: ActionPlace, scope?: Scope, scenes?: string[]) {
    if (a.form.length) {
      asking.value = {
        action: a,
        place,
        ...(scope ? { scope } : {}),
        ...(scenes ? { scenes } : {}),
      }
      return Promise.resolve(false)
    }
    return scenes
      ? runOnScenes(a, scenes, {})
      : runScoped(a, { place, ...(scope ? { scope } : {}) })
  }

  /** One action on several scenes, one after another (Board multi-selection). */
  async function runOnScenes(a: Action, scenes: string[], opts: Omit<RunOptions, 'place'>) {
    let ok = false
    for (const id of scenes)
      ok = (await runScoped(a, { ...opts, place: { scene: id }, scope: 'scene' })) || ok
    return ok
  }

  /** Field actions on a chapter or the book fill each scene in it, one after another. */
  async function runScoped(a: Action, opts: RunOptions): Promise<boolean> {
    const b = shiro.book()
    const scope = opts.scope && a.input.scopes.includes(opts.scope) ? opts.scope : a.input.scope
    if (b && a.output.to === 'fields' && (scope === 'chapter' || scope === 'book')) {
      // The chapter: the one asked for (a part's chapters with it), else the scene's.
      const chapter =
        opts.place.chapter ??
        (opts.place.scene
          ? (b.vault.chapterOf(opts.place.scene) ?? b.vault.parentOf(opts.place.scene))?.id
          : undefined)
      const root = chapter ? b.vault.node(chapter) : undefined
      const ids = (
        scope === 'book' ? b.vault.scenes() : root?.kind === 'folder' ? b.vault.scenes(root) : []
      ).map((n) => n.id)
      let ok = false
      for (const id of ids)
        ok = (await runAndDeliver(a, { ...opts, place: { scene: id }, scope: 'scene' })) || ok
      return ok
    }
    return runAndDeliver(a, { ...opts, scope })
  }

  /**
   * The book structure an action's `structure` form field names: the one chosen, else the book's
   * own, else the first there is (docs/structures).
   */
  function structureFor(a: Action, form?: Record<string, unknown>): BookStructure | null {
    const f = a.form.find((x) => x.type === 'structure')
    if (!f) return null
    const s = useStructuresStore()
    const id = form?.[f.id] ?? f.default
    return (
      (typeof id === 'string' && id ? s.books.find((x) => x.id === id) : undefined) ??
      s.book ??
      s.books[0] ??
      null
    )
  }

  /** What the last Analyze action left, for the chat's one line (AI spec section 5.5). */
  const delivered = ref<{
    to: 'comments' | 'fields' | 'world' | 'report' | 'structure'
    n: number
    scene?: string
  } | null>(null)

  /**
   * Analyze and Chat actions as one tool for the chat agent (AI spec 5.5, plugins spec 5.3):
   * Review, Continuity and the rest leave comments, fields or World proposals and answer with one
   * line; a Chat action returns its prompt for the agent to follow.
   */
  function chatTools(): ExtraTool[] {
    const list = all.value.filter(
      (a) =>
        enabled(a) &&
        ((a.kind === 'analyze' && a.surfaces.includes('analyze')) ||
          (a.kind === 'chat' && a.surfaces.includes('chat'))),
    )
    if (!list.length) return []
    const b = shiro.book()
    return [
      {
        spec: {
          name: 'run_action',
          description: `Runs one of the writer's actions. Analyze actions never change the text: they leave comments by Shiro (private to the writer), fill scene fields or propose World entries, and you get one line saying what they left. Chat actions give you instructions to follow in your reply. Actions:\n${list
            .map(
              (a) =>
                `- ${a.key} (${a.kind}${a.kind === 'analyze' ? `; scopes: ${a.input.scopes.join(', ')}` : ''}): ${a.description}`,
            )
            .join('\n')}`,
          parameters: {
            type: 'object',
            properties: {
              action: { type: 'string', enum: list.map((a) => a.key) },
              scene: {
                type: 'string',
                description: 'Scene id or title; defaults to the open scene.',
              },
              scope: { type: 'string', enum: ['selection', 'scene', 'chapter', 'book'] },
              guide: { type: 'string', description: 'What to look at, in the writer’s words.' },
            },
            required: ['action'],
          },
        },
        source: 'Shiro',
        readOnly: true,
        async run(input) {
          const i = (input ?? {}) as {
            action?: string
            scene?: string
            scope?: Scope
            guide?: string
          }
          const a = list.find((x) => x.key === i.action)
          if (!a) throw new Error(`No action ${i.action}`)
          const f = shiro.focus
          const named = i.scene
            ? b?.vault
                .scenes()
                .find((n) => n.id === i.scene || n.title.toLowerCase() === i.scene!.toLowerCase())
            : undefined
          const scene =
            named?.id ?? (f.view === 'write' ? f.scene : (workspace.lastScene ?? undefined))
          const place: ActionPlace = {
            ...(scene ? { scene } : {}),
            ...(f.view === 'write' && f.selection && i.scope === 'selection'
              ? { selection: f.selection }
              : {}),
          }
          if (a.kind === 'chat') {
            const r = await run(a, { place, ...(i.guide ? { guide: i.guide } : {}) })
            return r?.kind === 'chat' ? r.message : 'The action did not run.'
          }
          delivered.value = null
          const ok = await runScoped(a, {
            place,
            ...(i.scope ? { scope: i.scope } : {}),
            ...(i.guide ? { guide: i.guide } : {}),
          })
          const d = delivered.value as { to: string; n: number; scene?: string } | null
          if (!ok || !d) return error.value?.message ?? 'The action did not run.'
          const where = d.scene ? (b?.vault.node(d.scene)?.title ?? '') : ''
          return d.to === 'comments'
            ? `Left ${d.n} comments${where ? ` on ${where}` : ''}. The writer sees them in Comments.`
            : d.to === 'fields'
              ? `Filled ${d.n} fields${where ? ` of ${where}` : ''}.`
              : d.to === 'world'
                ? `${d.n} World proposals wait in World.`
                : 'The report is open for the writer.'
        },
      },
    ]
  }

  async function deliver(a: Action, r: ActionResult): Promise<boolean> {
    const b = shiro.book()
    if (!b || r.kind !== 'analyze') return false
    delivered.value = {
      to: r.to,
      n:
        r.to === 'comments'
          ? r.comments.length
          : r.to === 'fields'
            ? Object.keys(r.values).length
            : r.to === 'world'
              ? r.proposals.length
              : r.to === 'structure'
                ? r.matches.length
                : 1,
      ...(r.to === 'fields'
        ? { scene: r.scene }
        : r.to === 'comments' && r.comments[0]
          ? { scene: r.comments[0].scene }
          : {}),
    }
    switch (r.to) {
      case 'comments': {
        const made = await useCommentsStore().addShiro(r.comments, {
          action: a.key,
          model: r.model,
          askedBy: askedBy(),
        })
        delivered.value = { ...delivered.value!, n: made.length }
        ui.shiroOpen = true
        notice.value = { text: made.length ? `comments:${made.length}` : 'comments:0' }
        return true
      }
      case 'fields': {
        const op = fieldsOp(b, r.scene, r.values)
        if (!op) {
          // Shiro read what the writer set differently: its reading waits in the details.
          workspace.touch()
          notice.value = { text: r.proposed?.length ? `proposed:${r.proposed.length}` : 'fields:0' }
          return true
        }
        const cs = newChangeSet(a.title, r.model)
        cs.ops.push(op)
        cs.opState.push('waiting')
        await applyAll(b, cs)
        workspace.touch()
        notice.value = {
          text: `fields:${Object.keys(r.values).length}`,
          undo: async () => {
            await undoChangeSet(b, cs)
            workspace.touch()
            notice.value = null
          },
        }
        return true
      }
      case 'world': {
        const scan = useWorldScanStore()
        await scan.addProposals(r.proposals, r.scan)
        notice.value = { text: `world:${r.proposals.length}` }
        return true
      }
      case 'report':
        report.value = { title: a.title, markdown: r.markdown }
        return true
      case 'structure': {
        // The check shows on the Structure board, its summary included; nothing is saved until the
        // writer tags the scenes.
        const s = useStructuresStore().books.find((x) => x.id === r.structure)
        if (!s) return false
        const matches = Object.fromEntries(r.matches.map((m) => [m.beat, m.scene]))
        useStructuresStore().showCheck(s, matches, r.notes, r.summary)
        useBoardStore().mode = STRUCTURE_BOARD
        return true
      }
    }
  }

  // ---------------------------------------------------------------- the writer's own actions

  /** Saves an action file to this project or the writer's library. */
  async function saveCustom(where: 'project' | 'library' | 'series', file: string, text: string) {
    if (where === 'library') {
      library.value = { ...library.value, [file]: text }
      return
    }
    if (where === 'series') {
      const g = workspace.series
      if (!g) return
      if (!(await g.fs.exists(PROJECT_ACTIONS))) await g.fs.mkdir(PROJECT_ACTIONS)
      await g.fs.write(`${PROJECT_ACTIONS}/${file}`, text)
      await loadGroups()
      return
    }
    const fs = workspace.vault?.fs
    if (!fs) return
    if (!(await fs.exists(PROJECT_ACTIONS))) await fs.mkdir(PROJECT_ACTIONS)
    await fs.write(`${PROJECT_ACTIONS}/${file}`, text)
    await loadProject()
  }
  async function removeCustom(a: Action) {
    const file = `${a.id}.md`
    if (a.plugin === 'library') {
      const next = { ...library.value }
      delete next[file]
      for (const l of ['fr', 'de', 'es', 'hi', 'ja']) delete next[file.replace(/\.md$/, `.${l}.md`)]
      library.value = next
      return
    }
    const fs = a.plugin === 'series' ? workspace.series?.fs : workspace.vault?.fs
    if ((a.plugin !== 'project' && a.plugin !== 'series') || !fs) return
    for (const f of [
      file,
      ...['fr', 'de', 'es', 'hi', 'ja'].map((l) => file.replace(/\.md$/, `.${l}.md`)),
    ])
      if (await fs.exists(`${PROJECT_ACTIONS}/${f}`)) await fs.remove(`${PROJECT_ACTIONS}/${f}`)
    if (a.plugin === 'series') await loadGroups()
    else await loadProject()
  }
  /** The files of the writer's own actions, to edit them. */
  function sourceOf(a: Action): string | null {
    const file = `${a.id}.md`
    if (a.plugin === 'library') return library.value[file] ?? null
    if (a.plugin === 'project') return projectFiles.value[file] ?? null
    return null
  }

  return {
    all,
    on,
    find,
    byKey,
    enabled,
    setEnabled,
    shownOn,
    setShownOn,
    writePrefs,
    setWritePrefs,
    useFor,
    modelRef,
    running,
    error,
    notice,
    report,
    run,
    runAndDeliver,
    runScoped,
    runOnScenes,
    start,
    delivered,
    chatTools,
    asking,
    deliver,
    saveCustom,
    removeCustom,
    sourceOf,
    projectFiles,
    resolved,
    background,
    loadProject,
    /** Reads the project's and the series' action files again, after one was saved. */
    reloadFiles: () => Promise.all([loadProject(), loadGroups()]),
    fileProblems,
    library,
    mergeLibrary,
    isActionFile,
  }
})
