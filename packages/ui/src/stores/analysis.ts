import {
  analyzerSource,
  analyzersOf,
  callsOf,
  checkAnalyzers,
  emptyAnalysisFile,
  isOn,
  jobOf,
  LEASE_LISTEN_MS,
  LEASE_RENEW_MS,
  LeaseView,
  leaseStep,
  readAnalysisFile,
  readScene,
  Scheduler,
  seedFromAiHash,
  setPrefs,
  settingsOf,
  setSyncedInBook,
  staleFor,
  wouldRead,
  writeAnalysisFile,
  ANALYSIS_FILE,
  type Action,
  type AnalysisFile,
  type AnalyzerPrefs,
  type Job,
  type JobResult,
  type Resolved,
  type SchedulerStatus,
  type SettingValue,
} from '@shiro/ai'
import { canSuggest, clearFound, isRun, Settler, type RunRecord } from '@shiro/core'
import { defineStore } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue'
import { useAiWorkStore } from './aiWork'
import { useBackend } from '../backend/types'
import { useProjectRole } from '../composables/useProjectRole'
import { useActionsStore } from './actions'
import { useAiStore } from './ai'
import { useNextScenesStore } from './nextScenes'
import { useShiroStore } from './shiro'
import { useStoryStore } from './story'
import { useWorkspaceStore } from './workspace'

/** What a finished run left, per analyzer: Publish › AI for this project shows it. */
export interface LastRun {
  when: string
  scene: string
  ok: boolean
  error?: string
  model?: string
}

/** A definition changed: Shiro asks before reading the whole book again (docs/analysis 10.3). */
export interface Reread {
  analyzers: string[]
  scenes: string[]
  words: number
  local: boolean
}

/**
 * Background reading in the app (docs/analysis section 10): scenes settle on the change bus,
 * their stale analyzers wait in the queue, and one device of a cloud project reads at a time,
 * holding the lease. What the writer sets lives in `.shiro/analysis.json`, so every device reads
 * the book the same way.
 */
export const useAnalysisStore = defineStore('analysis', () => {
  const workspace = useWorkspaceStore()
  const ai = useAiStore()
  const actions = useActionsStore()
  const shiro = useShiroStore()
  const backend = useBackend()
  const role = useProjectRole()

  const file = shallowRef<AnalysisFile>(emptyAnalysisFile())
  /** The analyzers a job just ran, for plugins' `analysis-done` (docs/analysis 20.2). */
  const finished = shallowRef<{ analyzer: string; scene: string; written: number }[]>([])
  const status = ref<SchedulerStatus>({ running: 0, waiting: 0, done: 0, total: 0, scenes: [] })
  const last = ref<Record<string, LastRun>>({})
  const reread = ref<Reread | null>(null)
  /** This device holds the cloud lease, or no lease is needed (a local project). */
  const reading = ref(true)
  /** Another device of the cloud project holds the lease. */
  const elsewhere = ref(false)

  // ---------------------------------------------------------------- definitions

  /** Every analyzer as the writer sees it, with where it comes from. */
  const list = computed<Resolved[]>(() => analyzersOf(actions.resolved))
  /** The analyzers background reading uses: only what the project holds (10.5). */
  const backgroundList = computed<Action[]>(() => {
    const ok = analyzersOf(actions.background)
    const bad = new Set(checkAnalyzers(ok).map((p) => p.id))
    return ok.map((r) => r.action).filter((a) => !bad.has(a.id))
  })
  const problems = computed(() => checkAnalyzers(analyzersOf(actions.background)))
  const running = computed(() =>
    backgroundList.value.filter(
      (a) => a.run?.on === 'settle' && isOn(a, file.value.analyzers[a.id]),
    ),
  )

  /** The copy of an analyzer the writer runs by hand here, with its settings (Summarize). */
  function forHand(id: string): { action: Action; settings: Record<string, SettingValue> } | null {
    const r = actions.resolved.get(id)
    if (!r) return null
    return { action: r.action, settings: settingsOf(r.action, file.value.analyzers[id]) }
  }

  // ---------------------------------------------------------------- the policy

  /** Background reading may run now: the project allows it, on a model it allows. */
  function policyOk(a?: Action): boolean {
    if (ai.toolsOff) return false
    const project = ai.project.analysis ?? 'local'
    const own = a?.run?.policy ?? 'inherit'
    if (project === 'off' || own === 'off') return false
    const ref0 = ai.refFor('reading')
    if (!ref0) return false
    if ((project === 'local' || own === 'local') && ref0.route !== 'local') return false
    // Offline, local models keep reading; the rest waits (10.4).
    if (ref0.route !== 'local' && globalThis.navigator?.onLine === false) return false
    return true
  }
  const local = () => ai.refFor('reading')?.route === 'local'

  /** This device may read the scene: its writer may edit it. */
  function mayRead(scene: string): boolean {
    const n = workspace.vault?.node(scene)
    return !!n && canSuggest(role.at(n.path))
  }

  // ---------------------------------------------------------------- the queue

  let scheduler: Scheduler | null = null
  let settler: Settler | null = null
  let stops: (() => void)[] = []
  /** Scenes the writer asked to read again even though only a definition changed. */
  const forced = new Set<string>()
  /** Scenes the writer asked to read again now, current or not (a field's refresh). */
  const asked = new Set<string>()
  /** The scene Shiro is reading now, with the analyzers it reads it with: fields show it. */
  const readingNow = ref<{ scene: string; analyzers: string[] } | null>(null)
  /** The fields Shiro just wrote in a scene, for the drawer to show the change. */
  const lastWritten = ref<{ scene: string; keys: string[]; at: number } | null>(null)

  function priority(scene: string): number {
    const v = workspace.vault
    if (!v) return 0
    const open = workspace.lastScene
    if (scene === open) return 0
    const parent = (id: string) => v.parentOf(id)?.id
    if (open && parent(scene) === parent(open)) return 1
    const i = v.scenes().findIndex((s) => s.id === scene)
    return 2 + (i < 0 ? 1e6 : i)
  }

  async function runJob(job: Job, signal: AbortSignal): Promise<JobResult> {
    const b = shiro.book()
    if (!b || !reading.value) return 'skipped'
    const wanted = running.value.filter((a) => job.analyzers.includes(a.id))
    const force = job.analyzers.some((id) => forced.has(`${job.scene}\u0000${id}`))
    const now = job.analyzers.some((id) => asked.has(`${job.scene}\u0000${id}`))
    const stale = (
      await staleFor(b, job.scene, wanted, file.value, { definitionToo: force, now })
    ).filter((s) => policyOk(s.job.action))
    for (const id of job.analyzers) {
      forced.delete(`${job.scene}\u0000${id}`)
      asked.delete(`${job.scene}\u0000${id}`)
    }
    if (!stale.length) return 'skipped'
    const m = await ai.handle('reading')
    if (!m) return 'skipped'
    let failed = false
    const written = new Set<string>()
    for (const jobs of callsOf(stale, running.value)) {
      readingNow.value = { scene: job.scene, analyzers: jobs.map((j) => j.action.id) }
      const r = await readScene(m, b, job.scene, jobs, {
        signal,
        // Turned off, or the lease moved, while the model answered: nothing is written.
        stillAllowed: () =>
          !signal.aborted && policyOk() && reading.value && workspace.vault === b.vault,
      }).finally(() => (readingNow.value = null))
      for (const o of r.outcomes) for (const k of o.written) written.add(k)
      for (const o of r.outcomes) {
        last.value = {
          ...last.value,
          [o.id]: {
            when: new Date().toISOString(),
            scene: job.scene,
            ok: o.ok,
            model: m.name,
            ...(o.error ? { error: o.error } : {}),
          },
        }
        if (!o.ok) failed = true
      }
      if (r.outcomes.some((o) => o.written.length)) workspace.touch()
      const read = r.outcomes.filter((o) => o.ok)
      if (read.length) {
        const work = useAiWorkStore()
        work.did(m.id, 'read')
        work.did(
          m.id,
          'noted',
          read.reduce((n, o) => n + o.written.length, 0),
        )
      }
      finished.value = r.outcomes.map((o) => ({
        analyzer: o.id,
        scene: job.scene,
        written: o.written.length,
      }))
    }
    lastWritten.value = { scene: job.scene, keys: [...written], at: Date.now() }
    return failed ? 'failed' : 'ok'
  }

  // Knowledge's review (8.3) reads a chapter once it has been still for ten minutes.
  const REVIEW_STILL_MS = 10 * 60 * 1000
  const stillSince = new Map<string, number>()
  let reviewing = false
  async function reviewStill() {
    const v = workspace.vault
    if (!v || reviewing || !reading.value || !running.value.some((a) => a.id === 'knowledge'))
      return
    const r = actions.resolved.get('knowledge-review')
    if (!r || !policyOk(r.action)) return
    const now = Date.now()
    const due = [...stillSince].filter(([, t]) => now - t >= REVIEW_STILL_MS).map(([c]) => c)
    if (!due.length) return
    const m = await ai.handle('reading')
    if (!m) return
    reviewing = true
    for (const c of due) stillSince.delete(c)
    try {
      await useStoryStore().reviewKnowledge(m, due)
    } finally {
      reviewing = false
    }
  }

  /**
   * Scenes that settled while With AI's whole first draft is written or paused: read once Shiro
   * has finished their chapter, or once the draft ends, not each as it lands (nextScenes
   * `holdsReading`). The draft reads none of these readings; the writer's fields, facts and the
   * Story lens do, after.
   */
  const held = ref<string[]>([])
  const draft = useNextScenesStore()
  watch(
    () => [draft.readingDue, draft.holdsReading] as const,
    ([due, holds], was) => {
      if (holds && due === was?.[0]) return
      // A chapter finished: its scenes, settled or not yet. The draft over: all that waited.
      const go = holds ? draft.chapterToRead() : held.value
      held.value = held.value.filter((s) => !go.includes(s))
      for (const s of go) void settled(s, true)
    },
  )

  /** A scene settled: its stale analyzers wait in the queue (10.2). */
  async function settled(scene: string, released = false) {
    const chapter = workspace.vault?.parentOf(scene)?.id
    if (chapter) stillSince.set(chapter, Date.now())
    if (!released && draft.holdsReading) {
      if (!held.value.includes(scene)) held.value = [...held.value, scene]
      return
    }
    const b = shiro.book()
    if (!b || !scheduler || !policyOk() || !mayRead(scene)) return
    const stale = await staleFor(b, scene, running.value, file.value)
    if (!stale.length) return
    scheduler.enqueue(
      callsOf(stale, running.value).map((jobs) => ({
        scene,
        analyzers: jobs.map((j) => j.action.id),
      })),
    )
  }

  // ---------------------------------------------------------------- the cloud lease

  function startLease(projectId: string) {
    const lease = backend.cloud?.lease(projectId) ?? null
    if (!lease) return
    const view = new LeaseView()
    let n = 0
    let claiming = false
    let timer: ReturnType<typeof setInterval> | undefined
    // A device that just joined first listens for a moment, so it sees a claim already there
    // before it makes its own.
    const listenUntil = Date.now() + LEASE_LISTEN_MS
    let listen: ReturnType<typeof setTimeout> | undefined = setTimeout(() => {
      listen = undefined
      step()
    }, LEASE_LISTEN_MS)
    const step = () => {
      view.observe(lease.claims(), Date.now())
      const may = policyOk() && canSuggest(role.at(null))
      const s = leaseStep(view, lease.me, may, claiming, Date.now())
      if (s === 'claim' && Date.now() < listenUntil) {
        // Not yet: the timer above looks again.
      } else if (s === 'claim') {
        claiming = true
        lease.set(++n)
        view.observe(lease.claims(), Date.now())
      } else if (s === 'release') {
        claiming = false
        lease.set(null)
      }
      const holds = view.holder(Date.now()) === lease.me
      reading.value = holds
      elsewhere.value = !holds && view.holder(Date.now()) !== null
      if (holds) scheduler?.pump()
    }
    reading.value = false
    const unwatch = lease.watch(step)
    // Renewed every minute while it runs; looked at again in between, to take over a lapsed one.
    timer = setInterval(() => {
      if (claiming && view.holder(Date.now()) === lease.me) lease.set(++n)
      step()
    }, LEASE_RENEW_MS / 2)
    step()
    stops.push(() => {
      unwatch()
      clearInterval(timer)
      if (listen) clearTimeout(listen)
      if (claiming) lease.set(null)
      timer = undefined
    })
  }

  // ---------------------------------------------------------------- opening a project

  async function open() {
    close()
    const v = workspace.vault
    const b = shiro.book()
    if (!v || !b) return
    file.value = await readAnalysisFile(v.fs)
    // Upgrading re-reads nothing: scenes Shiro read before get run records (section 25).
    const seed = backgroundList.value
      .filter((a) => a.id === 'synopsis' || a.id === 'scene-info')
      .map((a) => ({
        id: a.id,
        keys: a.outputs.flatMap((o) => (o.to === 'fields' ? (o.fields ?? []) : [])),
        def: jobOf(b, a, '', file.value).def,
        inputs: (scene: string) => jobOf(b, a, scene, file.value).inputs,
      }))
    if (seed.length && canSuggest(role.at(null))) await seedFromAiHash(b, seed).catch(() => null)
    if (workspace.vault !== v) return
    scheduler = new Scheduler({
      run: runJob,
      concurrency: () => (local() ? 1 : 2),
      priority,
      allowed: (j) => reading.value && policyOk() && mayRead(j.scene),
    })
    stops.push(scheduler.onChange((s) => (status.value = s)))
    settler = new Settler(
      undefined,
      () => false,
      Math.max(5, ...running.value.map((a) => a.run?.delay ?? 30)) * 1000,
    )
    stops.push(settler.onSettle((scene) => void settled(scene)))
    stops.push(
      v.changes.on((c) => {
        settler?.change(c)
        // Beats are read from front matter: changing them alone makes the scene settle too, so
        // Shiro reads where the new beats are without waiting for the text to change.
        if (!c.text && running.value.some((a) => a.run?.reads?.includes('beats')))
          for (const s of c.scenes) settler?.dirty(s, c.origin)
        // Another device changed the settings: read them again.
        if (c.files.includes(ANALYSIS_FILE) && c.origin !== 'writer')
          void readAnalysisFile(v.fs).then((f) => (file.value = f))
        for (const s of c.scenes) if (!v.node(s)) settler?.forget(s)
      }),
    )
    const timer = setInterval(() => void reviewStill(), 60_000)
    stops.push(() => {
      clearInterval(timer)
      stillSince.clear()
    })
    const summary = workspace.current
    reading.value = true
    elsewhere.value = false
    if (summary?.storage === 'cloud' && workspace.currentId) startLease(workspace.currentId)
  }

  function close() {
    for (const s of stops) s()
    stops = []
    scheduler?.stop()
    scheduler = null
    settler?.forget()
    settler = null
    forced.clear()
    reread.value = null
    status.value = { running: 0, waiting: 0, done: 0, total: 0, scenes: [] }
  }

  // Opened once the book and its World are read, so names find their entries.
  watch(
    () => [workspace.vault, workspace.world] as const,
    ([v, w], was) => {
      if (!v) return close()
      if (!w && workspace.vault) return
      if (was && was[0] === v && was[1] === w) return
      void open()
    },
    { immediate: true },
  )
  // The open scene goes first.
  watch(
    () => workspace.lastScene,
    () => scheduler?.sort(),
  )
  // A policy or model change may let waiting jobs run.
  watch(
    () => [ai.project.analysis, ai.toolsOff, ai.refFor('reading')?.route],
    () => scheduler?.pump(),
  )

  // ---------------------------------------------------------------- what the writer changes

  async function save(next: AnalysisFile) {
    const v = workspace.vault
    if (!v) return
    file.value = next
    await writeAnalysisFile(v.fs, next)
    v.changes.emit({ files: [ANALYSIS_FILE], origin: 'writer' })
  }

  /** Turns an analyzer on or off for this project. */
  async function setOn(id: string, on: boolean) {
    await save(setPrefs(file.value, id, (p) => ({ ...p, on })))
  }

  /** Changes a setting, then asks before reading the book again (10.3). */
  async function setSetting(id: string, key: string, value: SettingValue) {
    await save(
      setPrefs(file.value, id, (p) => ({
        ...p,
        settings: { ...(p.settings ?? {}), [key]: value },
      })),
    )
    await askReread([id])
  }

  /** How much a changed definition would read again; nothing to ask when nothing is stale. */
  async function askReread(ids: string[]) {
    const b = shiro.book()
    if (!b || !policyOk()) return
    const list = running.value.filter((a) => ids.includes(a.id))
    const w = await wouldRead(b, list, file.value)
    reread.value = w.scenes.length ? { analyzers: ids, ...w, local: local() } : null
  }

  /** Read again: every scene stale for these analyzers, the open one first. */
  function readAgain(ids: string[], scenes?: string[]) {
    const v = workspace.vault
    if (!v || !scheduler) return
    const list = scenes ?? v.scenes().map((s) => s.id)
    scheduler.retry()
    for (const s of list) for (const id of ids) forced.add(`${s}\u0000${id}`)
    scheduler.enqueue(list.filter(mayRead).map((scene) => ({ scene, analyzers: ids })))
    reread.value = null
  }

  /**
   * Read one scene again now with these analyzers, whether or not it changed: a field's refresh.
   * False when background reading cannot run here.
   */
  /**
   * A field kept in sync in every scene, or in none (docs/analysis 6.4); how many scenes changed.
   */
  async function syncInBook(key: string, on: boolean): Promise<number> {
    const b = shiro.book()
    if (!b) return 0
    const n = await setSyncedInBook(b, key, on)
    workspace.touch()
    return n
  }

  function readNow(scene: string, ids: string[]): boolean {
    if (!scheduler || !policyOk() || !mayRead(scene)) return false
    const list = running.value.filter((a) => ids.includes(a.id)).map((a) => a.id)
    if (!list.length) return false
    scheduler.retry()
    for (const id of list) asked.add(`${scene}\u0000${id}`)
    scheduler.enqueue([{ scene, analyzers: list }])
    return true
  }

  /** Not now: old readings stay, marked as from the old version; each scene is read at its next change. */
  async function notNow() {
    const r = reread.value
    reread.value = null
    const b = shiro.book()
    if (!r || !b) return
    let next = file.value
    for (const id of r.analyzers) {
      const a = running.value.find((x) => x.id === id)
      if (a) next = setPrefs(next, id, (p) => ({ ...p, notNow: jobOf(b, a, '', next).def }))
    }
    await save(next)
  }

  /**
   * **Edit** on one of Shiro's analyzers: a copy in the project that extends it, opened for the
   * writer to change its prompt. It replaces Shiro's here.
   */
  async function edit(id: string): Promise<Action | null> {
    const r = actions.resolved.get(id)
    if (!r) return null
    if (r.origin === 'shiro') {
      const src = analyzerSource(r.action)
      await actions.saveCustom('project', `${id}.md`, src.en)
      if (src.fr) await actions.saveCustom('project', `${id}.fr.md`, src.fr)
    }
    return actions.resolved.get(id)?.action ?? null
  }

  /** **Reset**: the project's copy goes, and Shiro's own runs again. */
  async function reset(id: string) {
    const r = actions.resolved.get(id)
    if (!r || r.origin !== 'project') return
    await actions.removeCustom(r.action)
    await askReread([id])
  }

  /** **Use in this project**: a copy from the library or a device plugin, so it runs by itself. */
  async function useHere(id: string) {
    const r = actions.resolved.get(id)
    if (!r || (r.origin !== 'library' && r.origin !== 'plugin')) return
    const src = actions.sourceOf(r.action)
    if (src) await actions.saveCustom('project', `${id}.md`, src)
  }

  /** **Clear what Shiro found**: found readings and run records go; kept and the writer's stay. */
  async function clearAll() {
    const v = workspace.vault
    if (!v) return
    for (const scope of await v.ledger.scopes())
      await v.ledger.update(scope, (f) => {
        const next = clearFound(f)
        return next.readings.length === f.readings.length ? null : next
      })
    v.changes.emit({ files: [], origin: 'writer' })
    last.value = {}
  }

  /** The run record of an analyzer for a scene, for "from an earlier version". */
  async function runOf(id: string, scene: string): Promise<RunRecord | undefined> {
    const v = workspace.vault
    if (!v) return undefined
    const f = await v.ledger.read(scene)
    return f.readings.find((x): x is RunRecord => isRun(x) && x.by === id)
  }

  function prefsOf(id: string): AnalyzerPrefs | undefined {
    return file.value.analyzers[id]
  }

  return {
    finished,
    file,
    status,
    last,
    reread,
    reading,
    elsewhere,
    list,
    problems,
    running,
    forHand,
    policyOk,
    prefsOf,
    setOn,
    setSetting,
    askReread,
    readAgain,
    readNow,
    syncInBook,
    readingNow,
    lastWritten,
    notNow,
    edit,
    reset,
    useHere,
    clearAll,
    runOf,
    /** Stop: what is being read is dropped unwritten, and the queue is emptied (10.4). */
    stop: () => scheduler?.cancel(),
    settled,
    held,
  }
})
