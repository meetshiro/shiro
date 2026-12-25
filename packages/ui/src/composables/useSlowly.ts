import { onScopeDispose, ref, watch, type WatchSource } from 'vue'

/**
 * True once `busy` has stayed true for `ms`. Waits that end quickly show nothing, so the heron
 * and the ensō never flash on a fast local open.
 */
export function useSlowly(busy: WatchSource<boolean>, ms = 400) {
  const slow = ref(false)
  let timer: ReturnType<typeof setTimeout> | undefined
  watch(
    busy,
    (b) => {
      clearTimeout(timer)
      slow.value = false
      if (b) timer = setTimeout(() => (slow.value = true), ms)
    },
    { immediate: true },
  )
  onScopeDispose(() => clearTimeout(timer))
  return slow
}
