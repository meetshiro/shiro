import { localDay } from '@shiro/core'
import { onBeforeUnmount, watch } from 'vue'
import type { Router } from 'vue-router'
import { useBackend } from '../backend/types'
import { useTrayText } from '../desk/feed'
import { useInboxStore } from '../stores/inbox'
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
  const text = useTrayText()
  let timer: ReturnType<typeof setTimeout> | undefined
  // Signed out, the phone has no books to count: the widgets keep their buttons alone, and the
  // line of the account that was signed in goes with it.
  const line = () => (backend.cloud && !backend.cloud.signedIn ? '' : text().status)
  watch(
    () => (writer.loading ? null : `${localDay()} ${line()}`),
    (now) => {
      if (now === null) return
      clearTimeout(timer)
      timer = setTimeout(() => {
        void widgets
          .today({ day: localDay(), line: line(), at: new Date().toISOString() })
          .catch(() => undefined)
      }, WIDGET_SETTLE_MS)
    },
    { immediate: true },
  )
  onBeforeUnmount(() => clearTimeout(timer))
}
