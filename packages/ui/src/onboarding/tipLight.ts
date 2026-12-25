import { shallowRef } from 'vue'
import { targetsOf } from './tours'

/**
 * What a tip lights (docs/onboarding, Tips): the part of the app its lines are about, under the lens
 * tour's ink wash, never when the tip arrives but while the pointer (or focus) rests on its card, and
 * for a few seconds after its Show me. Selectors are tried in order, as a tour step's are.
 */
export interface TipLightSpec {
  targets: string[]
  /** Light every on-screen match of the first target that has one, as one box. */
  group?: boolean
}

/** The parts lit now, or null. TipLight draws the wash around them. */
export const tipLit = shallowRef<HTMLElement[] | null>(null)

/** The on-screen parts a tip names; empty when none is on screen. */
export function partsOf(spec: TipLightSpec): HTMLElement[] {
  return targetsOf({ id: '', targets: spec.targets, group: spec.group })
}

let held: ReturnType<typeof setTimeout> | undefined

/** Lights the tip's part while `on`; a light held by Show me runs out on its own. */
export function lightTip(spec: TipLightSpec | undefined, on: boolean) {
  if (held) return
  const parts = on && spec ? partsOf(spec) : []
  tipLit.value = parts.length ? parts : null
}

/** How long Show me keeps the part lit. */
export const HOLD_MS = 3000

/** The first part a tip names anywhere on the page, scrolled out of sight or not. */
function firstOf(spec: TipLightSpec): HTMLElement | null {
  for (const s of spec.targets) {
    const el = document.querySelector<HTMLElement>(s)
    if (el && el.getClientRects().length) return el
  }
  return null
}

/**
 * Lights the part for a few seconds after Show me went there: waits a moment for the place to lay
 * itself out, and scrolls the part into view when its list runs past the window (the trash, last in
 * Publish's list).
 */
export async function holdTip(spec: TipLightSpec, wait = 2500) {
  const until = Date.now() + wait
  let el = firstOf(spec)
  while (!el && Date.now() < until) {
    await new Promise((r) => setTimeout(r, 100))
    el = firstOf(spec)
  }
  if (!el) return
  let parts = partsOf(spec)
  if (!parts.length) {
    el.scrollIntoView({ block: 'center' })
    await new Promise((r) => setTimeout(r, 150))
    parts = partsOf(spec)
  }
  if (!parts.length) return
  clearTimeout(held)
  tipLit.value = parts
  held = setTimeout(() => {
    held = undefined
    tipLit.value = null
  }, HOLD_MS)
}

/** Puts the light out at once (the tip went away). */
export function dropTipLight() {
  clearTimeout(held)
  held = undefined
  tipLit.value = null
}
