import type { Component } from 'vue'

/**
 * One of the scene's actions in the drawer's ⋯ menu (ScenePage.vue), handed in by the sheet that
 * holds the scene (Write: star, versions, trash). A danger action goes last, under a rule.
 */
export interface PageAction {
  id: string
  label: string
  icon: Component
  testid: string
  run: () => void
  /** A state shown on the item, as the star's fill. */
  on?: boolean
  danger?: boolean
}
