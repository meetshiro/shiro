import { onBeforeUnmount, onMounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Router } from 'vue-router'
import { useBackend } from '../backend/types'
import { useRhythmStore } from '../stores/rhythm'
import { savedSprintPlan, useSprintStore } from '../stores/sprint'
import { useWorkspaceStore } from '../stores/workspace'
import { useWriterStore } from '../stores/writer'
import { todayGoal, trayText } from './status'
import type { DeskAction, DeskSprint, DeskTray } from './types'

// What the app's windows tell the desk (docs/desk): the tray's lines, the sprint for the pill,
// the book this window shows. And what the tray asks of them: start a sprint.

/** How long the pill keeps its closing line ("+612 words · day 9"). */
export const PILL_DONE_MS = 6000

/** The tray's lines as this window counts them now, in its language. */
export function useTrayText(): () => DeskTray {
  const { t, n } = useI18n()
  const writer = useWriterStore()
  const rhythmStore = useRhythmStore()
  return () =>
    trayText(
      {
        today: writer.today,
        goal: todayGoal(writer.items, writer.days, rhythmStore.rhythm),
        run: writer.run,
        rhythm: rhythmStore.rhythm,
        away: !!rhythmStore.currentBreak,
        plan: savedSprintPlan(),
      },
      (key, named, plural) =>
        plural === undefined ? t(key, named ?? {}) : t(key, named ?? {}, plural),
      (value) => n(value, 'count'),
    )
}

/**
 * Runs in each app window of the desktop app (App.vue): keeps the tray and the pill fed, and
 * carries out what the tray asks. Does nothing where there is no desk.
 */
export function useDeskFeed(router: Router) {
  const desk = useBackend().desk
  if (!desk) return
  const workspace = useWorkspaceStore()
  const writer = useWriterStore()
  const sprint = useSprintStore()
  const text = useTrayText()
  const stops: (() => void)[] = []
  let gone = false
  const later = (p: Promise<() => void>) =>
    void p.then((stop) => (gone ? stop() : stops.push(stop))).catch(() => {})

  // Which book this window shows: a capture goes there by default.
  watch(
    () => workspace.currentId,
    (id) => desk.project(id ?? null),
    { immediate: true },
  )

  // The tray: once the books are read, then whenever a number or the language changes.
  let trayTimer: ReturnType<typeof setTimeout> | undefined
  watch(
    () => (writer.loading ? null : JSON.stringify(text())),
    (line) => {
      if (line === null) return
      clearTimeout(trayTimer)
      trayTimer = setTimeout(() => desk.tray(text()), 300)
    },
    { immediate: true },
  )

  // The pill: this window's sprint, as its store holds it. A window that is not running the
  // sprint says nothing, so it never clears what the window that is running it said.
  let said = false
  let doneTimer: ReturnType<typeof setTimeout> | undefined
  const now = (): DeskSprint | null => {
    const r = sprint.run
    if (!r || !sprint.here) return null
    return {
      phase: r.phase,
      endsAt: r.endsAt,
      left: sprint.left,
      words: sprint.words,
      ...(r.phase === 'sprint' && sprint.plan.target ? { target: sprint.plan.target } : {}),
    }
  }
  const send = () => {
    if (doneTimer) return
    const s = now()
    if (!s && !said) return
    said = !!s
    desk.sprint(s)
  }
  watch(
    () => {
      const r = sprint.run
      return r && sprint.here ? [r.phase, r.endsAt, r.round, sprint.words].join('|') : ''
    },
    send,
    { immediate: true },
  )
  // A sprint just ended here: one calm line, then the break's time or nothing.
  watch(
    () => sprint.cycle.length,
    (n, was) => {
      const last = sprint.cycle.at(-1)
      if (!last || n <= was || !said) return
      clearTimeout(doneTimer)
      desk.sprint({
        phase: 'done',
        endsAt: null,
        left: 0,
        words: last.words,
        run: writer.run.n,
        mode: writer.run.mode,
      })
      doneTimer = setTimeout(() => {
        doneTimer = undefined
        said = true
        send()
      }, PILL_DONE_MS)
    },
  )

  /** Starts a sprint in the book open here, opening the one worked on last when none is. */
  async function startSprint(minutes: number | null) {
    if (sprint.run) return
    if (!workspace.currentId) {
      if (!workspace.projects.length) await workspace.refresh()
      const last = writer.items[0]?.summary ?? workspace.projects[0]
      if (!last) return
      await router.push({ name: 'lens', params: { projectId: last.id, lens: 'write' } })
    }
    // The book's vault loads after its page: the sprint counts words in it.
    if (!workspace.vault)
      await new Promise<void>((resolve) => {
        const stop = watch(
          () => workspace.vault,
          (v) => {
            if (!v) return
            stop()
            resolve()
          },
        )
        setTimeout(() => {
          stop()
          resolve()
        }, 15_000)
      })
    if (!workspace.vault || sprint.run) return
    await sprint.start(minutes ? { minutes } : {})
  }

  async function act() {
    const a: DeskAction | null = await desk!.takeAction().catch(() => null)
    if (!a) return
    if (a.kind === 'sprint') await startSprint(a.minutes)
    else if (a.kind === 'new-project')
      await router.push({ name: 'home', query: { do: 'new-project' } })
  }

  onMounted(() => {
    later(desk.onAction(() => void act()))
    void act()
  })
  onBeforeUnmount(() => {
    gone = true
    clearTimeout(trayTimer)
    clearTimeout(doneTimer)
    for (const stop of stops) stop()
  })
}
