/** Runs `fn` once the browser has nothing better to do, or after `timeout` ms at the latest. */
export function whenIdle(fn: () => void, timeout = 2000) {
  if (typeof window === 'undefined') return
  if ('requestIdleCallback' in window) window.requestIdleCallback(fn, { timeout })
  else setTimeout(fn, Math.min(timeout, 300))
}
