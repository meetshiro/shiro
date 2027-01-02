import { onBeforeUnmount, readonly, ref, watch, type Ref } from 'vue'

/**
 * What stands at the foot of the screen, over the keyboard or in its place: the row of writing keys,
 * the slash menu's tray, Shiro's tray. The page ends at its top (AppShell), so its real height is
 * measured and kept in `--dock-height` on the document, with the class `docked` while there is one.
 * Two at once (one leaving as the next comes) count as the taller.
 */
const height = ref(0)
const docks = new Map<symbol, number>()

function apply() {
  height.value = Math.max(0, ...docks.values())
  const root = document.documentElement
  if (height.value) root.style.setProperty('--dock-height', `${height.value}px`)
  else root.style.removeProperty('--dock-height')
  root.classList.toggle('docked', height.value > 0)
}

/** The height of what is docked, 0 when nothing is. */
export const dockHeight = readonly(height)

/** Docks `el` while `on` (left out: for as long as it is there). */
export function useDock(el: Ref<HTMLElement | null | undefined>, on?: Ref<boolean>) {
  const me = Symbol('dock')
  let seen: ResizeObserver | null = null
  const leave = () => {
    seen?.disconnect()
    seen = null
    if (docks.delete(me)) apply()
  }
  watch(
    [el, () => on?.value ?? true] as const,
    ([dom, docked]) => {
      seen?.disconnect()
      if (!dom || !docked) return leave()
      const read = () => {
        docks.set(me, Math.ceil(dom.offsetHeight))
        apply()
      }
      read()
      if (typeof ResizeObserver === 'undefined') return
      seen = new ResizeObserver(read)
      seen.observe(dom)
    },
    { immediate: true, flush: 'post' },
  )
  onBeforeUnmount(leave)
}
