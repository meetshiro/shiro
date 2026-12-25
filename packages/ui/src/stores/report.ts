import {
  builtinReaders,
  estimateReport,
  newReport,
  planReport,
  projectReaders,
  readerId,
  removeProjectReader,
  reportComments,
  runReport,
  saveProjectReader,
  type ModelHandle,
  type ReaderPersona,
  type ReportEstimate,
} from '@shiro/ai'
import {
  bookOf,
  deleteReport,
  langOf,
  listReports,
  saveReport,
  type ReportRun,
  type ReportScope,
} from '@shiro/core'
import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { useBackend } from '../backend/types'
import { useAiStore } from './ai'
import { useCommentsStore } from './comments'
import { usePassesStore } from './passes'
import { useShiroStore } from './shiro'
import { useWorkspaceStore } from './workspace'

/**
 * The manuscript report in the app (agent/manuscript.ts): the runs the writer made for the open
 * book, the readers who can read along, the estimate before a run, and the run itself, saved after
 * every chapter so closing the app only pauses it. When a run is done, its notes become Shiro's
 * comments in the text, private to the writer until shared.
 */
export const useReportStore = defineStore('report', () => {
  const workspace = useWorkspaceStore()
  const ai = useAiStore()
  const shiro = useShiroStore()
  const comments = useCommentsStore()
  const passes = usePassesStore()
  const backend = useBackend()

  const runs = ref<ReportRun[]>([])
  const mine = ref<ReaderPersona[]>([])
  /** The run the report sheet shows; the dialog to start one. */
  const viewing = ref<string | null>(null)
  const starting = ref<{ scope?: ReportScope } | null>(null)
  /** The run under way in this window, and how to pause it. */
  const running = ref<string | null>(null)
  let abort: AbortController | null = null

  const lang = computed(() => langOf(workspace.vault?.project.language))
  const genre = computed(() => {
    const v = workspace.vault
    return v ? bookOf(v.project, v.series).genre : null
  })
  const readers = computed<ReaderPersona[]>(() => [
    ...builtinReaders(lang.value, genre.value),
    ...mine.value,
  ])

  async function load() {
    const v = workspace.vault
    if (!v) {
      runs.value = []
      mine.value = []
      return
    }
    runs.value = await listReports(v.fs)
    mine.value = await projectReaders(v.fs)
  }
  watch(
    () => workspace.currentId,
    () => {
      viewing.value = null
      starting.value = null
      void load()
    },
    { immediate: true },
  )

  const latest = computed(() => runs.value.find((r) => r.state === 'done') ?? null)
  const shown = computed(() => runs.value.find((r) => r.id === viewing.value) ?? null)

  /** The two models a report runs on: one reads the chapters, the other writes the letter. */
  async function models(): Promise<{ reads: ModelHandle; writes: ModelHandle } | null> {
    if (ai.toolsOff) return null
    const reads = await ai.handle('manuscript')
    const writes = (await ai.handle('manuscript-letter')) ?? reads
    return reads && writes ? { reads, writes } : null
  }

  const pick = (ids: readonly string[]) =>
    ids.map((id) => readers.value.find((r) => r.id === id)).filter((r): r is ReaderPersona => !!r)

  /** What a run would read and cost, before it starts. */
  async function estimate(
    scope: ReportScope,
    readerIds: readonly string[],
  ): Promise<(ReportEstimate & { reads: string; writes: string }) | null> {
    const b = shiro.book()
    const m = await models()
    if (!b || !m) return null
    const plan = planReport(b, scope, pick(readerIds), runs.value)
    return {
      ...estimateReport(plan, pick(readerIds), m.reads, m.writes),
      reads: m.reads.name,
      writes: m.writes.name,
    }
  }

  async function persist(run: ReportRun) {
    const v = workspace.vault
    if (!v) return
    await saveReport(v.fs, run)
    const i = runs.value.findIndex((r) => r.id === run.id)
    if (i >= 0) runs.value.splice(i, 1, run)
    else runs.value = [run, ...runs.value]
  }

  /** Adds a finished run's notes to the text, the editor's as Shiro's and each reader's under their name. */
  async function addComments(run: ReportRun, model: string) {
    const all = reportComments(run).filter((c) => workspace.vault?.node(c.scene))
    const askedBy = backend.cloud?.state.account?.name || 'me'
    const editor = all.filter((c) => !c.reader)
    if (editor.length)
      await comments.addShiro(editor, { action: 'shiro/manuscript', model, askedBy, run: run.id })
    for (const r of pick(run.readers)) {
      const theirs = all.filter((c) => c.reader === r.id)
      if (theirs.length)
        await comments.addShiro(theirs, {
          action: 'shiro/manuscript',
          model,
          askedBy,
          run: run.id,
          reader: r.id,
          author: r.name,
        })
    }
  }

  async function go(run: ReportRun) {
    const b = shiro.book()
    const m = await models()
    if (!b || !m) return null
    abort = new AbortController()
    running.value = run.id
    viewing.value = run.id
    try {
      const done = await runReport({
        book: b,
        reads: m.reads,
        writes: m.writes,
        run,
        readers: pick(run.readers),
        previous: runs.value.filter((r) => r.id !== run.id),
        onProgress: persist,
        signal: abort.signal,
      })
      if (done.state === 'done') {
        await addComments(done, m.writes.name)
        workspace.touch()
      }
      return done
    } finally {
      running.value = null
      abort = null
    }
  }

  /** Starts a run: the estimate is the one the writer saw, the limit theirs. */
  async function start(scope: ReportScope, readerIds: readonly string[], limit?: number) {
    const m = await models()
    const b = shiro.book()
    if (!m || !b) return null
    const chosen = pick(readerIds)
    const e = estimateReport(planReport(b, scope, chosen, runs.value), chosen, m.reads, m.writes)
    const active = passes.active
    const run = newReport(
      scope,
      chosen,
      { reads: m.reads.name, writes: m.writes.name },
      {
        estimate: e,
        ...(limit ? { limit } : {}),
        ...(active ? { pass: active.id } : {}),
        ...(active?.snapshot ? { snapshot: active.snapshot } : {}),
      },
    )
    starting.value = null
    await persist(run)
    return go(run)
  }

  /** Goes on with a paused run; a new limit raises the one it stopped at. */
  async function resume(id: string, limit?: number) {
    const r = runs.value.find((x) => x.id === id)
    if (!r || running.value) return null
    const next = structuredClone(r)
    if (next.cost && limit) next.cost.limit = limit
    else if (next.cost && next.cost.spent >= next.cost.limit)
      next.cost.limit = Math.ceil((next.cost.limit + next.cost.estimate) * 100) / 100
    return go(next)
  }

  function pause() {
    abort?.abort()
  }

  async function remove(id: string) {
    const v = workspace.vault
    if (!v || running.value === id) return
    await deleteReport(v.fs, id)
    runs.value = runs.value.filter((r) => r.id !== id)
    if (viewing.value === id) viewing.value = null
  }

  async function saveReader(r: Omit<ReaderPersona, 'id'> & { id?: string }) {
    const v = workspace.vault
    if (!v) return null
    const id =
      r.id ??
      readerId(
        r.name,
        mine.value.map((x) => x.id),
      )
    const made: ReaderPersona = { ...r, id }
    await saveProjectReader(v.fs, made)
    mine.value = [...mine.value.filter((x) => x.id !== id), made].sort((a, z) =>
      a.name.localeCompare(z.name),
    )
    return made
  }

  async function removeReader(id: string) {
    const v = workspace.vault
    if (!v) return
    await removeProjectReader(v.fs, id)
    mine.value = mine.value.filter((x) => x.id !== id)
  }

  return {
    runs,
    readers,
    mine,
    viewing,
    starting,
    running,
    latest,
    shown,
    load,
    estimate,
    start,
    resume,
    pause,
    remove,
    saveReader,
    removeReader,
  }
})
