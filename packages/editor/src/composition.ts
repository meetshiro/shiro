import type { EditorView } from '@tiptap/pm/view'

/**
 * Holds a change to what is drawn over the text until the input method is done composing.
 *
 * WebKit (the Mac app) drops a composition when the page touches the text being composed or what
 * sits right beside it: a co-author's caret drawn at the writer's own caret, in the middle of a
 * Japanese or Pinyin conversion, ended it and left the half-typed letters in the text. Measured
 * in the app, `docs/audit/reports/typing.md` (O-6). Chrome keeps its composition through these.
 *
 * `key` names the kind of change: only the last one asked for under a key is run, since each
 * replaces the one before (the cursors as they are now, not as they were a moment ago).
 */
export function afterComposition(view: EditorView, key: unknown, run: () => void) {
  let held = waiting.get(view)
  if (!view.composing) {
    held?.delete(key)
    return run()
  }
  if (!held) waiting.set(view, (held = new Map()))
  const first = !held.size
  held.set(key, run)
  if (first) watch(view)
}

const waiting = new WeakMap<EditorView, Map<unknown, () => void>>()

/** How often a composition whose end was never told is looked at again. */
const LOOK_MS = 250

function watch(view: EditorView) {
  const dom = view.dom
  const flush = () => {
    const held = waiting.get(view)
    if (view.isDestroyed || !held?.size) {
      waiting.delete(view)
      return stop()
    }
    // Still composing, or composing again already: what waits goes on waiting.
    if (view.composing) return
    stop()
    waiting.delete(view)
    for (const run of held.values()) run()
  }
  // After the editor has read the composition's last change, not in the middle of it.
  const soon = () => setTimeout(flush, 0)
  dom.addEventListener('compositionend', soon)
  // A composition can end with no word of it (its node was redrawn under it, the text lost focus).
  const timer = setInterval(flush, LOOK_MS)
  function stop() {
    dom.removeEventListener('compositionend', soon)
    clearInterval(timer)
  }
}
