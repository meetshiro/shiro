import { defineStore } from 'pinia'
import { ref, shallowRef } from 'vue'

/** What the comparison in the pane beside the text compares, for its controls in the drawer. */
export interface CompareControls {
  /** Whose: a scene's History, a conflict, or a take against the book. */
  id: 'history' | 'conflict' | 'alternative'
  scene: string
  versions: { key: string; label: string }[]
  base: string
  currentLabel: string
  forward: boolean
  /** The sentence on what ticks do, when they can be ticked. */
  hint: string | null
  pick: (key: string) => void
  close: () => void
}

/**
 * Compare beside the text (docs/alternatives, spec section 2): the text shows in the pane, its
 * controls (which versions, side by side or inline) in the drawer, where the comparison was asked.
 */
export const useCompareStore = defineStore('compare', () => {
  const CURRENT = 'current'
  const shown = shallowRef<CompareControls | null>(null)
  /** The version compared with: the current text, or another one. */
  const other = ref(CURRENT)
  /** Side by side or inline, the writer's last choice while the app is open. */
  const view = ref<'inline' | 'side'>('side')
  return { CURRENT, shown, other, view }
})
