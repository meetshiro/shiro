import { localDay, sprintBase, sprintWords, type SprintBase } from '@shiro/core'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useFocusStore } from '../stores/focus'
import { usePassesStore } from '../stores/passes'
import { useShiroStore } from '../stores/shiro'
import { useUiStore } from '../stores/ui'
import { useWorkspaceStore } from '../stores/workspace'
import type { WriteMode } from '../stores/passes'

// What happens around a stretch of focus (docs/focus/README.md): it fills the screen, it is for
// writing only, and on the way out it says what was written. The desktop app gives the window's
// own full screen through `windowFullscreen`; elsewhere the page asks the browser.

/** Set by the desktop shell: the window's full screen, which the browser cannot reach. */
export const windowFullscreen: {
  set: ((on: boolean) => Promise<void>) | null
} = { set: null }

/** Chromium's Keyboard Lock: in full screen, Esc goes to the page, and holding it leaves. */
type KeyboardLock = { lock?: (keys: string[]) => Promise<void>; unlock?: () => void }
const keyboardLock = () =>
  (globalThis.navigator as { keyboard?: KeyboardLock } | undefined)?.keyboard

async function fill(on: boolean): Promise<boolean> {
  try {
    if (windowFullscreen.set) {
      await windowFullscreen.set(on)
      return true
    }
    const doc = globalThis.document
    if (!doc?.fullscreenEnabled) return false
    if (on && !doc.fullscreenElement) {
      await doc.documentElement.requestFullscreen()
      // Esc is focus's own (it closes a panel, then leaves): the browser would take it to leave
      // full screen, and focus would stay.
      await keyboardLock()
        ?.lock?.(['Escape'])
        .catch(() => {})
    } else if (!on) {
      keyboardLock()?.unlock?.()
      if (doc.fullscreenElement) await doc.exitFullscreen()
    }
    return true
  } catch {
    // The browser refuses without a click, or the window cannot: focus goes on in the window.
    return false
  }
}

/**
 * A file picker opening over the page takes the browser out of full screen: that is not the writer
 * leaving focus. Called just before the picker's input is clicked; its answer or its cancel ends it.
 */
let picking = false
export function whilePicking(input: HTMLInputElement) {
  picking = true
  const done = () => {
    input.removeEventListener('change', done)
    input.removeEventListener('cancel', done)
    globalThis.removeEventListener('focus', done)
    // The browser's own full screen change may come after the picker answers.
    setTimeout(() => (picking = false), 500)
  }
  input.addEventListener('change', done)
  input.addEventListener('cancel', done)
  // A browser without the input's cancel: the window has the keyboard back once the picker closes.
  globalThis.addEventListener('focus', done)
}

/** Opening in focus happens once, with the first Write of the session. */
let resumed = false

/** The last stretch of focus, for the line shown after leaving it. */
export const lastStretch = ref<{ words: number; minutes: number; n: number } | null>(null)

export function useFocusSession(focusable: () => boolean) {
  const ui = useUiStore()
  const focus = useFocusStore()
  const passes = usePassesStore()
  const shiro = useShiroStore()
  const workspace = useWorkspaceStore()

  let filled = false
  let before: { mode: WriteMode; suggesting: boolean } | null = null
  let base: SprintBase | null = null
  let since = 0

  async function enter() {
    // Focus is for writing: Suggest, Revise and Read wait outside it.
    before = { mode: passes.mode, suggesting: ui.suggesting }
    ui.suggesting = false
    if (passes.mode !== 'draft') passes.setMode('draft')
    base = sprintBase(workspace.days, localDay())
    since = Date.now()
    if (focus.prefs.fullscreen) filled = await fill(true)
  }
  async function leave() {
    if (before) {
      ui.suggesting = before.suggesting
      if (before.mode !== passes.mode) passes.setMode(before.mode)
      before = null
    }
    if (filled) {
      filled = false
      await fill(false)
    }
    const from = base
    const minutes = Math.round((Date.now() - since) / 60_000)
    base = null
    if (!from) return
    await shiro.flushWriting().catch(() => {})
    await workspace.refreshToday().catch(() => {})
    const words = sprintWords(workspace.days, from)
    if (words > 0 || minutes >= 1)
      lastStretch.value = { words, minutes, n: (lastStretch.value?.n ?? 0) + 1 }
  }

  watch(
    () => ui.focus && focusable(),
    (on, was) => {
      focus.set({ wasIn: ui.focus })
      if (on && !was) void enter()
      else if (!on && was) void leave()
    },
  )

  // The browser can leave full screen on its own. Its Esc (where the page cannot keep the key) is
  // the writer leaving: focus goes with it. A file picker opening over the page (a sound, a
  // backdrop, sharing a nook from a folder) is not: focus stays, in the window.
  function onFullscreen() {
    if (!filled || globalThis.document?.fullscreenElement || windowFullscreen.set) return
    filled = false
    keyboardLock()?.unlock?.()
    if (!picking && ui.focus) ui.setFocus(false)
  }
  // Shiro left in focus opens in focus, the first time Write shows.
  watch(
    focusable,
    (can) => {
      if (!can || resumed) return
      resumed = true
      if (focus.prefs.resume && focus.prefs.wasIn && !ui.focus) ui.setFocus(true)
    },
    { immediate: true },
  )
  onMounted(() => globalThis.document?.addEventListener('fullscreenchange', onFullscreen))
  onBeforeUnmount(() => {
    globalThis.document?.removeEventListener('fullscreenchange', onFullscreen)
  })
}
