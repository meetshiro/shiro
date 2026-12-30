import {
  activePass,
  answerBookCheck,
  backToReading,
  clearPassColours,
  doneReading,
  passStep,
  readVerdicts,
  saveVerdicts,
  widenPass,
  type BookAnswer,
  type SceneVerdicts,
  finishPass,
  forgetPassInScenes,
  passesOf,
  passFromTemplate,
  passId,
  passProgress,
  pausePass,
  savePasses,
  scenePass,
  setScenePass,
  startPass,
  tickCheck,
  type PassDef,
  type PassProgress,
  type PassTemplate,
  type SceneStep,
} from '@shiro/core'
import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { checkSceneInPass, passCheckEstimate, sceneHash } from '@shiro/ai'
import { useAiStore } from './ai'
import { usePluginsStore } from './plugins'
import { useShiroStore } from './shiro'
import { useUiStore } from './ui'
import { useWorkspaceStore } from './workspace'

/** Write's postures: drafting as today, revising in the active pass, or reading through. */
export type WriteMode = 'draft' | 'revise' | 'read'

/**
 * Revision passes in the app (Write's Revise posture, the Pass panel, the Board's progress): the
 * project's pass definitions, the active one, and Write's posture. The definitions and each
 * scene's step live in the vault (core/passes.ts); this store keeps them reactive and tells
 * open editors when colours were cleared elsewhere.
 */
export const usePassesStore = defineStore('passes', () => {
  const workspace = useWorkspaceStore()
  const ui = useUiStore()
  /** Write's posture, for this session; every project opens in Draft. */
  const mode = ref<WriteMode>('draft')
  /** The Adjust dialog: a template, a plugin's pass or a pass of the project's, to change first. */
  const starting = ref<{ template?: PassTemplate | string } | null>(null)
  /** Counts clears, so open editors forget the colours they hold (`cleared.pass`). */
  const cleared = ref<{ pass: string | null; n: number }>({ pass: null, n: 0 })

  watch(
    () => workspace.currentId,
    () => {
      mode.value = 'draft'
      starting.value = null
    },
  )

  const list = computed<PassDef[]>(() => {
    void workspace.version
    const v = workspace.vault
    return v ? passesOf(v.project) : []
  })
  const active = computed<PassDef | null>(() => {
    void workspace.version
    const v = workspace.vault
    return v ? activePass(v.project) : null
  })
  /** Each pass's colour, for the editor's decorations. */
  const colors = computed(() => Object.fromEntries(list.value.map((d) => [d.id, d.color])))
  /** The pass new text is written in: only in Revise. */
  const writing = computed(() => (mode.value === 'revise' ? (active.value?.id ?? null) : null))

  function progress(d: PassDef): PassProgress {
    void workspace.version
    const v = workspace.vault
    return v ? passProgress(v, d) : { total: 0, todo: 0, doing: 0, done: 0, skip: 0, ratio: 0 }
  }

  /** Where a scene is in a pass; reactive on saves. */
  function stepOf(scene: string, pass: string) {
    void workspace.version
    const n = workspace.vault?.node(scene)
    return n ? scenePass(n, pass) : { step: 'todo' as SceneStep, checks: [] }
  }

  async function save(next: PassDef[]) {
    const v = workspace.vault
    if (!v) return
    await savePasses(v, next)
    workspace.touch()
  }

  /** Adds a pass at the end (or after the one it follows) and returns its id. */
  async function add(def: Omit<PassDef, 'id' | 'state'> & { id?: string }): Promise<string> {
    const id = passId(
      def.id ?? def.name,
      list.value.map((d) => d.id),
    )
    const made: PassDef = { ...def, id, state: 'todo' }
    await save([...list.value, made])
    return id
  }

  /** A pass from one of Shiro's templates, in the project's language. */
  const fromTemplate = (t: PassTemplate) =>
    passFromTemplate(t, workspace.vault?.project.language ?? 'en')

  async function update(id: string, patch: Partial<PassDef>) {
    await save(list.value.map((d) => (d.id === id ? { ...d, ...patch, id } : d)))
  }

  /** Moves a pass up or down the list. */
  async function move(id: string, by: -1 | 1) {
    const i = list.value.findIndex((d) => d.id === id)
    const j = i + by
    if (i < 0 || j < 0 || j >= list.value.length) return
    const next = [...list.value]
    ;[next[i], next[j]] = [next[j]!, next[i]!]
    await save(next)
  }

  /**
   * The plugins a pass turns on: those off in this project come on when it starts, and go off
   * again when it pauses or finishes. Plugins the writer had on stay as they were.
   */
  async function passPlugins(d: PassDef, on: boolean) {
    const plugins = usePluginsStore()
    const project = workspace.currentId
    if (!project) return
    if (on) {
      const turned: string[] = []
      for (const id of d.plugins ?? []) {
        const p = [...plugins.installed, ...plugins.builtins].find(
          (x) => x.manifest.id === id && !x.held,
        )
        if (!p || !p.enabled || p.blocked || !p.offIn.includes(project)) continue
        await plugins.setInProject(id, true)
        turned.push(id)
      }
      if (turned.length) await update(d.id, { pluginsTurnedOn: turned })
    } else if (d.pluginsTurnedOn?.length) {
      for (const id of d.pluginsTurnedOn) await plugins.setInProject(id, false)
      await update(d.id, { pluginsTurnedOn: undefined })
    }
  }

  /** Starts a pass (pausing the one before), with a snapshot of its scenes, and enters Revise. */
  async function start(id: string, opts: { snapshot?: boolean; snapshotName?: string } = {}) {
    const v = workspace.vault
    if (!v) return null
    const before = active.value
    const name = await startPass(v, id, opts)
    workspace.touch()
    if (before && before.id !== id) await passPlugins(before, false)
    const now = list.value.find((d) => d.id === id)
    if (now) await passPlugins(now, true)
    enter(now ?? null)
    return name
  }

  /** Write's posture for the pass where it is: Read while it reads, else Revise (as suggestions). */
  function enter(d: PassDef | null) {
    if (d && passStep(d) === 'read') {
      ui.suggesting = false
      mode.value = 'read'
      return
    }
    ui.suggesting = !!d?.suggest
    mode.value = 'revise'
  }

  /** Answers one of the active pass's checks about the book. */
  async function answer(id: string, index: number, a: BookAnswer | null) {
    const v = workspace.vault
    if (!v) return
    await answerBookCheck(v, id, index, a)
    workspace.touch()
  }

  /** Reading is done: revise the scenes marked (`only`), or every scene in the pass. */
  async function finishReading(id: string, only?: string[]) {
    const v = workspace.vault
    if (!v) return
    await doneReading(v, id, only)
    workspace.touch()
    if (active.value?.id === id) enter(active.value)
  }

  /** Revise every scene the pass had before reading narrowed it. */
  async function widen(id: string) {
    const v = workspace.vault
    if (!v) return
    await widenPass(v, id)
    workspace.touch()
  }

  async function reread(id: string) {
    const v = workspace.vault
    if (!v) return
    await backToReading(v, id)
    workspace.touch()
    if (active.value?.id === id) enter(active.value)
  }

  // ---------------------------------------------------------------- Shiro's answers

  /** Shiro's answers for the active pass, by scene; loaded when the pass changes. */
  const verdicts = ref<Record<string, SceneVerdicts>>({})
  const asking = ref<string | null>(null)
  watch(
    () => [workspace.currentId, active.value?.id] as const,
    async ([, id]) => {
      const v = workspace.vault
      verdicts.value = v && id ? await readVerdicts(v.fs, id) : {}
    },
    { immediate: true },
  )
  /** Whether the answers for a scene were made from its text as it is now. */
  function verdictsFresh(scene: string): boolean {
    void workspace.version
    const b = useShiroStore().book()
    const v = verdicts.value[scene]
    return !!b && !!v && v.hash === sceneHash(b, scene)
  }
  /** What asking Shiro about one scene costs, before the writer asks. */
  async function askCost(scene: string) {
    const b = useShiroStore().book()
    const d = active.value
    const m = await useAiStore().handle('pass-checks', null, undefined, undefined, { quiet: true })
    return b && d && m ? passCheckEstimate(b, scene, d, m) : null
  }
  /** Asks Shiro whether the active pass's checks hold in a scene. Nothing is ticked. */
  async function askShiro(scene: string) {
    const b = useShiroStore().book()
    const d = active.value
    const v = workspace.vault
    if (!b || !d || !v || asking.value) return false
    const m = await useAiStore().handle('pass-checks')
    if (!m) return false
    asking.value = scene
    try {
      const r = await checkSceneInPass(m, b, scene, d)
      await saveVerdicts(v.fs, d.id, scene, r.verdicts)
      verdicts.value = { ...verdicts.value, [scene]: r.verdicts }
      return true
    } finally {
      asking.value = null
    }
  }

  /** Revise as suggestions, or in the pass's colour; kept on the pass for next time. */
  async function setSuggest(on: boolean) {
    const d = active.value
    if (!d) return
    if (!!d.suggest !== on) await update(d.id, { suggest: on || undefined })
    ui.suggesting = on
    mode.value = 'revise'
  }

  async function pause() {
    const v = workspace.vault
    if (!v) return
    const was = active.value
    await pausePass(v)
    workspace.touch()
    if (was) await passPlugins(was, false)
    if (mode.value !== 'draft') mode.value = 'draft'
    ui.suggesting = false
  }

  async function finish(id: string) {
    const v = workspace.vault
    if (!v) return
    const d = list.value.find((x) => x.id === id)
    const was = active.value?.id === id
    await finishPass(v, id)
    workspace.touch()
    if (d) await passPlugins(d, false)
    if (was && mode.value !== 'draft') {
      mode.value = 'draft'
      ui.suggesting = false
    }
  }

  /** Forgets a pass's colours and deleted text in every scene; the text stays as it is. */
  async function clearColours(id: string | null) {
    const v = workspace.vault
    if (!v) return 0
    const n = await clearPassColours(v.fs, id)
    cleared.value = { pass: id, n: cleared.value.n + 1 }
    return n
  }

  /** Deletes a pass: its colours, and its steps in every scene. */
  async function remove(id: string) {
    const v = workspace.vault
    if (!v) return
    await clearColours(id)
    await forgetPassInScenes(v, id)
    await save(list.value.filter((d) => d.id !== id))
  }

  async function setStep(scene: string, pass: string, step: SceneStep) {
    const v = workspace.vault
    if (!v) return
    await setScenePass(v, scene, pass, { step })
    workspace.touch()
  }

  async function tick(scene: string, pass: string, index: number, on: boolean) {
    const v = workspace.vault
    if (!v) return
    await tickCheck(v, scene, pass, index, on)
    workspace.touch()
  }

  /** Enters a posture; Revise without an active pass opens the list of passes instead. */
  function setMode(m: WriteMode) {
    if (m === 'revise' && !active.value) {
      ui.openSection('pass')
      return
    }
    // Revise keeps the pass's own way of writing: in its colour, or as suggestions.
    if (m === 'revise' && mode.value !== 'revise') ui.suggesting = !!active.value?.suggest
    mode.value = m
  }

  /** Called when Shiro or an outside agent changed the passes: Revise follows the active one. */
  function changed() {
    workspace.touch()
    if (mode.value === 'revise' && !active.value) mode.value = 'draft'
  }

  return {
    mode,
    starting,
    cleared,
    list,
    active,
    colors,
    writing,
    progress,
    stepOf,
    add,
    fromTemplate,
    update,
    move,
    start,
    pause,
    finish,
    clearColours,
    remove,
    setStep,
    tick,
    setMode,
    changed,
    enter,
    answer,
    finishReading,
    widen,
    reread,
    setSuggest,
    verdicts,
    asking,
    verdictsFresh,
    askCost,
    askShiro,
  }
})
