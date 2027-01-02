import { defineStore } from 'pinia'
import { computed, shallowRef } from 'vue'

/**
 * What waits for the writer in Write (docs/review): Shiro's rewrites and the tracked changes in the
 * open text, each kind registered by the part that draws it. The review pill counts them all, steps
 * through the first kind that has any, and keeps or discards them all, the same pill as the Board's.
 */
export interface WaitingSource {
  count: number
  /** The one open now, from 0 within this kind; none: null. */
  index: number | null
  step: (dir: 1 | -1) => void
  keepAll: () => void | Promise<void>
  discardAll: () => void
  /** The writer's role cannot keep these. */
  noKeep?: boolean
  /** Shiro wrote these: the pill wears the ensō only while some are counted (docs/design). */
  ai?: boolean
  /** The one open is read in Shiro's tray, which keeps or discards it: alone, it needs no pill. */
  tray?: boolean
}

export const useWaitingStore = defineStore('waiting', () => {
  const sources = shallowRef(new Map<symbol, WaitingSource>())

  function set(id: symbol, s: WaitingSource | null) {
    const next = new Map(sources.value)
    if (s && s.count > 0) next.set(id, s)
    else next.delete(id)
    sources.value = next
  }

  const list = computed(() => [...sources.value.values()])
  const count = computed(() => list.value.reduce((n, s) => n + s.count, 0))
  /** The overall position of the one open, counting the kinds before it. */
  const index = computed(() => {
    let before = 0
    for (const s of list.value) {
      if (s.index !== null) return before + s.index
      before += s.count
    }
    return null
  })
  const noKeep = computed(() => list.value.length > 0 && list.value.every((s) => s.noKeep))
  /** Some of what waits is Shiro's; the writer's own tracked changes alone are not. */
  const ai = computed(() => list.value.some((s) => s.ai))

  function step(dir: 1 | -1) {
    const open = list.value.find((s) => s.index !== null) ?? list.value[0]
    open?.step(dir)
  }
  async function keepAll() {
    for (const s of list.value) if (!s.noKeep) await s.keepAll()
  }
  function discardAll() {
    for (const s of list.value) s.discardAll()
  }

  /** There is something for the pill to say. */
  const pill = computed(() => count.value > (list.value.some((s) => s.tray) ? 1 : 0))

  return { set, pill, count, index, noKeep, ai, step, keepAll, discardAll }
})
