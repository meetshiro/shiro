/** Whether a keyboard event carries a key, as the DOM type says it always does. */
export function hasKey(e: Event): boolean {
  return typeof (e as KeyboardEvent).key === 'string'
}

/**
 * Stops keyboard events that carry no key before any of the app's listeners sees them.
 *
 * Browser autofill, password managers and extensions dispatch plain events named keydown or keyup
 * with no `key`, though the DOM type promises a string. Shiro's window and document listeners
 * (shortcuts, the sprint, stray typing, sign-in, the first run and others) read `e.key.length` or
 * `e.key.toLowerCase()`, so each one threw on such an event. The window's capture phase is the
 * first stop of every keyboard event in the page, so one listener there, added before the app
 * mounts, keeps them all out. An event without a key types nothing, so nothing is lost.
 */
export function dropKeylessKeys(target: Window = window): () => void {
  const stop = (e: Event) => {
    if (!hasKey(e)) e.stopImmediatePropagation()
  }
  target.addEventListener('keydown', stop, true)
  target.addEventListener('keyup', stop, true)
  return () => {
    target.removeEventListener('keydown', stop, true)
    target.removeEventListener('keyup', stop, true)
  }
}
