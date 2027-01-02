import { localDay } from '@shiro/core'
import { onBeforeUnmount, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Router } from 'vue-router'
import { useBackend, type WidgetToday } from '../backend/types'
import { useTrayText } from '../desk/feed'
import { todayGoal } from '../desk/status'
import { useInboxStore } from '../stores/inbox'
import { useRhythmStore } from '../stores/rhythm'
import { savedSprintPlan, SPRINT_DEFAULTS } from '../stores/sprint'
import { useWriterStore } from '../stores/writer'

// What the phone's home-screen widgets ask of the app, and what they show (docs/specs in the
// private repository, 2026-11-15-capture-widgets.md).

/** Pages that hold the Inbox's sheet: Home and a project. */
const HOLDS_INBOX = new Set(['home', 'lens'])

/**
 * A `shiro://capture` link (a widget, Shortcuts) opens the Inbox as it asks: writing, recording
 * a memo, or with the camera at hand, its captures marked as the link's. From a page without
 * the sheet (You, Settings) the app goes Home first.
 */
export function useCaptureLinks(router: Router) {
  const links = useBackend().captureLinks
  if (!links) return
  const inbox = useInboxStore()
  const stop = links.listen((ask) => {
    const name = router.currentRoute.value.name
    if (typeof name !== 'string' || !HOLDS_INBOX.has(name)) void router.push('/')
    inbox.openWith({ text: ask.text, mode: ask.mode, via: ask.via })
  })
  onBeforeUnmount(stop)
}

/** How long the line waits for the numbers to settle before the widgets hear it. */
export const WIDGET_SETTLE_MS = 2000

/**
 * Keeps the widgets' line: the tray's, for today, whenever it changes while the app is open.
 * The shell keeps it where only the widgets read it.
 */
export function useWidgetFeed() {
  const backend = useBackend()
  const widgets = backend.widgets
  if (!widgets) return
  const writer = useWriterStore()
  const rhythm = useRhythmStore()
  const { t, n } = useI18n()
  const text = useTrayText()
  let timer: ReturnType<typeof setTimeout> | undefined
  // Signed out, the phone has no books to count: the widgets keep their buttons alone, and the
  // line of the account that was signed in goes with it.
  const line = () => (backend.cloud && !backend.cloud.signedIn ? '' : text().status)
  const snapshot = (): Omit<WidgetToday, 'at'> => {
    const said = { day: localDay(), line: line() }
    if (!said.line) return said
    const book = writer.items[0]?.summary.title
    const days = writer.run.n && writer.run.mode === 'daily' ? writer.run.days.days : 0
    return {
      ...said,
      words: Math.max(0, writer.today),
      goal: todayGoal(writer.items, writer.days, rhythm.rhythm),
      run: days > 1 ? t('desk.tray.days', { n: n(days, 'count') }, days) : '',
      ...(book
        ? {
            sprint: {
              book,
              minutes: savedSprintPlan()?.minutes ?? SPRINT_DEFAULTS.minutes,
              words: t('sprint.native.words'),
              paused: t('sprint.native.paused'),
              break: t('sprint.native.break'),
              done: t('sprint.native.done'),
            },
          }
        : {}),
    }
  }
  watch(
    () => (writer.loading ? null : JSON.stringify(snapshot())),
    (now) => {
      if (now === null) return
      clearTimeout(timer)
      timer = setTimeout(() => {
        void widgets.today({ ...snapshot(), at: new Date().toISOString() }).catch(() => undefined)
      }, WIDGET_SETTLE_MS)
    },
    { immediate: true },
  )
  onBeforeUnmount(() => clearTimeout(timer))
}
