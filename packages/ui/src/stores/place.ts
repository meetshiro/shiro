import type { VaultFs } from '@shiro/core'
import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { useWorkspaceStore } from './workspace'

/**
 * Where the writer is in the book: the scene, and the paragraph at the top of the screen. Kept with
 * the book like the outline's folds (stores/folds.ts: the book's folder, or the writer's own document
 * on Shiro Cloud), so a phone opens where the computer stopped. Only ever one place, the last one.
 */
export const PLACE_FILE = '.shiro/private/place.json'

export interface Place {
  /** When, in ms: the newer of two copies wins. */
  at: number
  scene: string
  /** The paragraph at the top of the screen, counted from 0; -1 for the end of the text. */
  block: number
}

function parse(text: string): Place | null {
  try {
    const v = JSON.parse(text) as Partial<Place> | null
    return v &&
      typeof v.scene === 'string' &&
      Number.isInteger(v.block) &&
      typeof v.at === 'number' &&
      Number.isFinite(v.at)
      ? { at: v.at, scene: v.scene, block: v.block! }
      : null
  } catch {
    return null
  }
}

/** Waits this long after the last move before writing the file: scrolling must not write all along. */
const WRITE_AFTER = 3000

export const usePlaceStore = defineStore('place', () => {
  const workspace = useWorkspaceStore()
  const place = ref<Place | null>(null)
  /** The first scene shown since the book opened takes the place up, and no other. */
  let taken = false
  function take(): boolean {
    const first = !taken
    taken = true
    return first
  }
  /** The writer asked to go on writing (Continue): the next scene shown takes the caret, and the keys. */
  const writing = ref(false)
  /** Resolves once the open book's file was read (or had none). */
  let read: Promise<void> = Promise.resolve()
  let timer: ReturnType<typeof setTimeout> | null = null
  let pending: (() => Promise<void>) | null = null

  async function flush() {
    if (timer) clearTimeout(timer)
    timer = null
    const run = pending
    pending = null
    await run?.()
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', () => void flush())
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') void flush()
    })
  }

  async function load(fs: VaultFs) {
    try {
      const kept = (await fs.exists(PLACE_FILE)) ? parse(await fs.read(PLACE_FILE)) : null
      if (workspace.vault?.fs !== fs) return
      if (kept && kept.at > (place.value?.at ?? 0)) place.value = kept
    } catch {
      // No place: the scene opens at the end of its text.
    }
  }
  watch(
    () => workspace.vault,
    (vault) => {
      void flush()
      place.value = null
      taken = false
      read = vault ? load(vault.fs) : Promise.resolve()
    },
    { immediate: true },
  )

  /** Notes where the writer is now. */
  function set(scene: string, block: number) {
    const fs = workspace.vault?.fs
    if (!fs || (place.value?.scene === scene && place.value.block === block)) return
    const next: Place = { at: Date.now(), scene, block }
    place.value = next
    pending = async () => {
      try {
        await fs.write(PLACE_FILE, `${JSON.stringify(next)}\n`)
      } catch {
        // The next move writes it again.
      }
    }
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => void flush(), WRITE_AFTER)
  }

  return { place, writing, take, ready: () => read, set, flush }
})
