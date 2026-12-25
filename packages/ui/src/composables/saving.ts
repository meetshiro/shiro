import { ref } from 'vue'

/** Something that holds the writer's text until it is saved: an open scene's autosave. */
export interface Saver {
  flush(): Promise<void>
  /** Whether text still waits to be saved, or is being saved. */
  unsaved(): boolean
}

const savers = new Set<Saver>()

/** Joins the savers a window saves before it closes. Returns the way out. */
export function registerSaver(s: Saver): () => void {
  savers.add(s)
  return () => savers.delete(s)
}

/** Whether any text in this window waits to be saved. */
export function anyUnsaved(): boolean {
  return [...savers].some((s) => s.unsaved())
}

/**
 * Saves everything waiting in this window, giving up after `ms` (a disk that hangs). True when
 * nothing is left unsaved. Called before the window closes or the app quits.
 */
export async function saveEverything(ms = 8000): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined
  await Promise.race([
    Promise.allSettled([...savers].map((s) => s.flush())),
    new Promise<void>((r) => (timer = setTimeout(r, ms))),
  ])
  clearTimeout(timer)
  return !anyUnsaved()
}

/**
 * Set when closing was stopped because text could not be saved: the shell says so, and closing
 * again closes anyway (the recovery copies still hold the text).
 */
export const closeBlocked = ref(false)
