import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { useWorkspaceStore } from './workspace'

/**
 * What the writer folded in an outline (Write's parts and chapters, World's kinds, folders and
 * groups), kept with the book so it stays folded on every device: in the book's folder for a book
 * on this computer, in the writer's own document on Shiro Cloud for a cloud book (`.shiro/private`
 * routes there, sync/private.ts). It is the writer's own: a co-author folds their outline apart.
 * This device keeps a copy too, so the outline shows folded at once while the file is read.
 */
export const FOLDS_FILE = '.shiro/private/folds.json'

export type FoldLens = 'write' | 'world'
const LENSES: FoldLens[] = ['write', 'world']

type Folds = Record<FoldLens, Set<string>>

const deviceKey = (lens: FoldLens, project: string) => `shiro.${lens}.folded.${project}`

function ids(v: unknown): Set<string> {
  return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
}

function fromDevice(lens: FoldLens, project: string): Set<string> {
  try {
    return ids(JSON.parse(localStorage.getItem(deviceKey(lens, project)) ?? '[]'))
  } catch {
    return new Set()
  }
}

function toDevice(lens: FoldLens, project: string, set: Set<string>) {
  try {
    localStorage.setItem(deviceKey(lens, project), JSON.stringify([...set]))
  } catch {
    // The book's file still keeps it.
  }
}

/** Waits this long after the last fold before writing the file, so a burst writes once. */
const WRITE_AFTER = 400

export const useFoldsStore = defineStore('folds', () => {
  const workspace = useWorkspaceStore()
  const folds = ref<Folds>({ write: new Set(), world: new Set() })
  /** Folded before the book's file was read: that wins over the file. */
  let touched = false
  let timer: ReturnType<typeof setTimeout> | null = null
  let pending: (() => Promise<void>) | null = null

  async function flush() {
    if (timer) clearTimeout(timer)
    timer = null
    const run = pending
    pending = null
    await run?.()
  }

  function writeLater() {
    const fs = workspace.vault?.fs
    if (!fs) return
    const text = `${JSON.stringify(
      Object.fromEntries(LENSES.map((l) => [l, [...folds.value[l]]])),
      null,
      2,
    )}\n`
    pending = async () => {
      try {
        await fs.write(FOLDS_FILE, text)
      } catch {
        // Kept on this device; the next fold tries the file again.
      }
    }
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => void flush(), WRITE_AFTER)
  }

  watch(
    () => workspace.vault,
    async (vault) => {
      // The book left behind gets its last folds.
      await flush()
      touched = false
      const project = workspace.currentId ?? ''
      folds.value = { write: fromDevice('write', project), world: fromDevice('world', project) }
      const fs = vault?.fs
      if (!fs) return
      let saved: Record<string, unknown> | null = null
      try {
        if (await fs.exists(FOLDS_FILE))
          saved = JSON.parse(await fs.read(FOLDS_FILE)) as Record<string, unknown>
      } catch {
        saved = null
      }
      if (workspace.vault !== vault) return
      if (touched || !saved) {
        // First time with this book's file: what this device had folded starts it.
        if (touched || LENSES.some((l) => folds.value[l].size)) writeLater()
        return
      }
      folds.value = { write: ids(saved.write), world: ids(saved.world) }
      for (const l of LENSES) toDevice(l, project, folds.value[l])
    },
    { immediate: true },
  )

  /** The folded ids of one outline. */
  const of = (lens: FoldLens) => folds.value[lens]

  /** Replaces what one outline has folded, and keeps it with the book. */
  function set(lens: FoldLens, next: Set<string>) {
    const now = folds.value[lens]
    if (now.size === next.size && [...next].every((x) => now.has(x))) return
    folds.value = { ...folds.value, [lens]: next }
    touched = true
    toDevice(lens, workspace.currentId ?? '', next)
    writeLater()
  }

  return { of, set, flush }
})
