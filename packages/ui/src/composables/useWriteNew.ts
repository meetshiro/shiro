import type { BinderNode, Place, Vault } from '@shiro/core'
import { ref } from 'vue'

/**
 * Write's New beyond its three events (scene, chapter, part): what its search alone offers
 * (Prologue, Epilogue, the title page), asked of WriteLens as `askPage` asks for a page, so the
 * outline's New reaches the view without a chain of events through both outline views.
 */
export const writeNewAsk = ref<{ what: 'prologue' | 'epilogue' | 'title'; n: number } | null>(null)
let asks = 0
export function askWriteNew(what: 'prologue' | 'epilogue' | 'title') {
  writeNewAsk.value = { what, n: ++asks }
}

/** Bumped by ⌘⇧N (shortcut `new-menu`): Write's New opens its menu, search focused. */
export const newMenuAsk = ref(0)
export function openNewMenu() {
  newMenuAsk.value++
}

type T = (key: string, values?: Record<string, unknown>) => string

/** A node's name as the outline shows it. */
function nameOf(n: BinderNode, t: T) {
  return n.title || t('write.untitled')
}

/**
 * Where a place is, in words, for the main button's tooltip and the menu's rows: "After The
 * harbour", "At the end of Arrival", "In a new Chapter 1", "At the start of the book".
 */
export function describePlace(v: Vault, p: Place, t: T): string {
  if (!p.parent) return t('write.new.where.first')
  if (p.after) return t('write.new.where.after', { name: nameOf(p.after, t) })
  if (p.what === 'part' && p.index === 0) return t('write.new.where.start')
  if (p.parent === v.manuscript) return t('write.new.where.bookEnd')
  return t('write.new.where.end', { name: nameOf(p.parent, t) })
}
