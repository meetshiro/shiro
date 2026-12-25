// Whether to hold still: the system's Reduce motion, or Shiro's own switch in Settings › Appearance
// (App.vue sets `data-motion="reduce"` on the root for it, and base.css calms every transition).
export function stillMotion(): boolean {
  if (typeof document !== 'undefined' && document.documentElement?.dataset.motion === 'reduce')
    return true
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}
