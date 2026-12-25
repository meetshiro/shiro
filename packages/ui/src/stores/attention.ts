import { defineStore } from 'pinia'
import { computed, onBeforeUnmount, ref, watch, type Ref } from 'vue'

/**
 * How much a card asks of the writer, wherever it shows (the notice stack, the top right card,
 * the bottom left corner). A notice that answers what the writer just did ("Cut to the stash")
 * has no level: it is feedback, and always shows.
 *
 * - `needed`: something waits on the writer (AI stopped, a card declined, a new version, a crash
 *   report, an address to confirm). Always shows; never holds anything back but tips.
 * - `moment`: something happened for them (the free AI is ready, the credits are back, the
 *   welcome gift, a record). One at a time.
 * - `tip`: a tip, What's New, the reminder offer, the month running low. Only when nothing else
 *   is up, and at most one unasked card each time Shiro opens.
 */
export type AttentionLevel = 'needed' | 'moment' | 'tip'

/**
 * Which cards are up, across every surface, so they take turns rather than pile up (2026-11-25:
 * a tip came beside the free AI is ready card). Each card claims its place while it shows and lets
 * go when it goes; a card that should wait asks `quiet` first.
 */
export const useAttentionStore = defineStore('attention', () => {
  const claims = ref<Record<string, AttentionLevel>>({})
  /**
   * An unasked card (a moment or a tip) showed since Shiro opened: tips wait for the next opening.
   * Not kept anywhere: a new window, or Shiro opened again, starts over.
   */
  const spoke = ref(false)

  function claim(id: string, level: AttentionLevel) {
    if (claims.value[id] !== level) claims.value = { ...claims.value, [id]: level }
    if (level !== 'needed') spoke.value = true
  }

  function release(id: string) {
    if (!(id in claims.value)) return
    const next = { ...claims.value }
    delete next[id]
    claims.value = next
  }

  /** Something other than `self` is up that a card of this level gives way to. */
  function quiet(level: AttentionLevel, self?: string) {
    if (level === 'needed') return false
    return Object.entries(claims.value).some(
      ([id, l]) => id !== self && (level === 'tip' || l === 'moment'),
    )
  }

  /** A moment or something needed is up: an open tip folds out of its way. */
  const pressing = computed(() => Object.values(claims.value).some((l) => l !== 'tip'))

  return { claims, spoke, claim, release, quiet, pressing }
})

/** Claims `id` at `level` while `on`, and lets it go when it is not, or when the card unmounts. */
export function useAttentionClaim(
  id: string,
  level: Ref<AttentionLevel | null> | AttentionLevel,
  on: Ref<boolean>,
) {
  const attention = useAttentionStore()
  const lv = typeof level === 'string' ? () => level : () => level.value
  watch(
    () => [on.value, lv()] as const,
    ([shows, l]) => (shows && l ? attention.claim(id, l) : attention.release(id)),
    { immediate: true },
  )
  onBeforeUnmount(() => attention.release(id))
}
