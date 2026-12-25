import {
  dayRun,
  localDay,
  mergeDays,
  ownWords,
  readActivity,
  weekOf,
  weekSummary,
  weeksInARow,
  type DayRun,
  type DayStats,
  type ProjectActivity,
  type ProjectSummary,
  type RhythmMode,
  type WeekSummary,
} from '@shiro/core'
import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { useBackend } from '../backend/types'
import { useRhythmStore } from './rhythm'
import { useWorkspaceStore } from './workspace'
import { writerDays } from './writerDays'

export interface HomeProject {
  summary: ProjectSummary
  activity: ProjectActivity
  /** Last change: the summary cache, else when it was last opened. */
  at: string
}

/** Where the writer stands in their rhythm today. */
export interface WriterRun {
  mode: RhythmMode
  /** Daily: days in a row, and the days forgiven. */
  days: DayRun
  /** Weekly: held weeks in a row. */
  weeks: number
  /** This week, as the weekly rhythm counts it. */
  week: WeekSummary
  /** The run in the writer's unit: days or weeks. None when writing freely. */
  n: number
  /** The writer's own words this calendar week. */
  weekWords: number
  /** The last day they wrote a word of their own, if any. */
  lastDay: string | null
  /** Something was ever counted, so a run of zero is a new start rather than a first one. */
  started: boolean
}

/**
 * The writer across their books (docs/goals): every book's days merged, the open book's as it is
 * being written, and their run (days or weeks) from them. Home, Write, the chat and Progress all read
 * the run from here, so it is the same everywhere.
 */
export const useWriterStore = defineStore('writer', () => {
  const backend = useBackend()
  const workspace = useWorkspaceStore()
  const rhythmStore = useRhythmStore()

  const items = ref<HomeProject[]>([])
  const loading = ref(true)
  let loadedFor: unknown = null

  async function load() {
    loading.value = true
    const list = workspace.projects
    loadedFor = list
    const read = await Promise.all(
      list.map(async (summary) => {
        // Cloud projects are not opened just to list them: that would connect to each one.
        const none = (): ProjectActivity => ({ summary: null, days: {}, sprints: [], goals: {} })
        const activity =
          summary.storage === 'cloud'
            ? none()
            : await readActivity(await backend.fs(summary.id)).catch(none)
        return { summary, activity, at: activity.summary?.updatedAt ?? summary.updatedAt }
      }),
    )
    if (loadedFor !== list) return
    read.sort((a, b) => b.at.localeCompare(a.at))
    items.value = read
    loading.value = false
    // A writer from before the rhythm brings the writing days their books had.
    rhythmStore.migrate(read.map((p) => p.activity.goals.writingDays))
  }
  watch(() => workspace.projects, load, { immediate: true })

  /** Every book's days, the open book's live. */
  const days = computed<Record<string, DayStats>>(() => {
    const open = workspace.currentId
    const list = items.value.map((p) =>
      p.summary.id === open && workspace.vault ? workspace.days : p.activity.days,
    )
    if (open && workspace.vault && !items.value.some((p) => p.summary.id === open))
      list.push(workspace.days)
    return mergeDays(list)
  })

  watch(days, (d) => (writerDays.value = d), { immediate: true })

  /** The writer's own words today, across books. */
  const today = computed(() => ownWords(days.value[localDay()]))

  const run = computed<WriterRun>(() => {
    const r = rhythmStore.rhythm
    const day = localDay()
    const d = dayRun(days.value, day, r)
    const weeks = weeksInARow(days.value, day, r)
    const week = weekSummary(days.value, weekOf(day, r.firstDay), r)
    const started = Object.values(days.value).some((s) => ownWords(s) > 0 || s.removed > 0)
    const from = weekOf(day, r.firstDay)
    let weekWords = 0
    let lastDay: string | null = null
    for (const [k, s] of Object.entries(days.value)) {
      const w = ownWords(s)
      if (k >= from && k <= day) weekWords += Math.max(0, w)
      if (w > 0 && k <= day && (!lastDay || k > lastDay)) lastDay = k
    }
    return {
      mode: r.mode,
      days: d,
      weeks,
      week,
      n: r.mode === 'weekly' ? weeks : r.mode === 'free' ? 0 : d.days,
      weekWords,
      lastDay,
      started,
    }
  })

  /**
   * Ticks when the week comes to hold while the writer works in a book: the heron's flight in a
   * weekly rhythm. Never on the first count after the books are read.
   */
  const weekHeld = ref(0)
  watch(
    () => [run.value.week.from, run.value.week.held, workspace.days] as const,
    ([from, held], old) => {
      if (!old || loading.value || !workspace.vault || !rhythmStore.weekly) return
      const [wasFrom, wasHeld, wasDays] = old
      if (from === wasFrom && held && !wasHeld && wasDays !== workspace.days) weekHeld.value++
    },
  )

  /**
   * The heron's flight (GoalFlight, and focus mode's own answer): the day's word goal in a daily
   * rhythm, the week holding in a weekly one, and a book reaching its target in both. Its `why` is
   * what screen readers hear.
   */
  const heron = ref<{ at: number; why: 'day' | 'week' | 'target' } | null>(null)
  const fly = (why: 'day' | 'week' | 'target') =>
    (heron.value = { at: (heron.value?.at ?? 0) + 1, why })
  watch(weekHeld, () => fly('week'))
  watch(
    () => workspace.goalReached,
    () => {
      if (!rhythmStore.weekly) fly('day')
    },
  )
  watch(
    () => workspace.bookMark,
    (m) => {
      if (m?.share === 1) fly('target')
    },
  )

  return { items, loading, load, days, today, run, weekHeld, heron }
})
