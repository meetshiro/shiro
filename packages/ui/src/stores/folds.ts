import type { VaultFs } from '@shiro/core'
import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { useWorkspaceStore } from './workspace'

/**
 * What the writer folded in an outline (Write's parts and chapters, World's kinds, folders and
 * groups), kept with the book so it stays folded on every device: in the book's folder for a book
 * on this computer, in the writer's own document on Shiro Cloud for a cloud book (`.shiro/private`
 * routes there, sync/private.ts). It is the writer's own: a co-author folds their outline apart.
 * This device keeps a copy too, so the outline shows folded at once while the file is read.
 *
 * Both copies carry when they last changed (`at`), and the newer one wins when the book opens: a
 * reload a moment after a fold, before the book's file took it, or a fold made offline, keeps the
 * device's newer copy instead of going back to the file's older one. A file that changes later,
 * from another device or once Shiro Cloud has sent the writer's document, is read again.
 */
export const FOLDS_FILE = '.shiro/private/folds.json'

export type FoldLens = 'write' | 'world'
const LENSES: FoldLens[] = ['write', 'world']

type Folds = Record<FoldLens, Set<string>>
/** A copy of the folds and when it last changed, in ms; 0 when it does not say. */
type Kept = { at: number; folds: Folds }

const deviceKey = (project: string) => `shiro.folds.${project}`
/** Where this device kept them before they carried a time: read when nothing newer is there. */
const oldDeviceKey = (lens: FoldLens, project: string) => `shiro.${lens}.folded.${project}`

function ids(v: unknown): Set<string> {
  return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
}

function parse(text: string | null): Kept | null {
  if (!text) return null
  try {
    const v = JSON.parse(text) as Record<string, unknown> | null
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null
    const at = typeof v.at === 'number' && Number.isFinite(v.at) ? v.at : 0
    return { at, folds: { write: ids(v.write), world: ids(v.world) } }
  } catch {
    return null
  }
}

const text = (k: Kept) =>
  `${JSON.stringify(
    { at: k.at, ...Object.fromEntries(LENSES.map((l) => [l, [...k.folds[l]]])) },
    null,
    2,
  )}\n`

function fromDevice(project: string): Kept {
  try {
    const kept = parse(localStorage.getItem(deviceKey(project)))
    if (kept) return kept
    const old = (lens: FoldLens) => {
      try {
        return ids(JSON.parse(localStorage.getItem(oldDeviceKey(lens, project)) ?? '[]'))
      } catch {
        return new Set<string>()
      }
    }
    return { at: 0, folds: { write: old('write'), world: old('world') } }
  } catch {
    return { at: 0, folds: { write: new Set(), world: new Set() } }
  }
}

function toDevice(project: string, k: Kept) {
  try {
    localStorage.setItem(deviceKey(project), text(k))
  } catch {
    // The book's file still keeps it.
  }
}

/** Waits this long after the last fold before writing the file, so a burst writes once. */
const WRITE_AFTER = 400

/** What one fold changed, kept while the book's file is still being read. */
type Change = { lens: FoldLens; add: string[]; drop: string[] }

export const useFoldsStore = defineStore('folds', () => {
  const workspace = useWorkspaceStore()
  const folds = ref<Folds>({ write: new Set(), world: new Set() })
  /** When the folds shown last changed. */
  let at = 0
  /** The book's file has been read: until then folds are kept as changes, laid over it after. */
  let ready = false
  let early: Change[] = []
  let unwatch: (() => void) | null = null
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
    if (!fs || !ready) return
    const body = text({ at, folds: folds.value })
    pending = async () => {
      try {
        await fs.write(FOLDS_FILE, body)
      } catch {
        // Kept on this device, newer than the file: the next opening or fold writes it again.
      }
    }
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => void flush(), WRITE_AFTER)
  }

  // Leaving the page (a reload, a closed tab, the app sent to the background) writes what waits.
  if (typeof window !== 'undefined') {
    const leave = () => void flush()
    window.addEventListener('pagehide', leave)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') leave()
    })
  }

  async function readFile(fs: VaultFs) {
    try {
      return (await fs.exists(FOLDS_FILE)) ? parse(await fs.read(FOLDS_FILE)) : null
    } catch {
      return null
    }
  }

  watch(
    () => workspace.vault,
    async (vault) => {
      // The book left behind gets its last folds.
      await flush()
      unwatch?.()
      unwatch = null
      ready = false
      early = []
      const project = workspace.currentId ?? ''
      const device = fromDevice(project)
      folds.value = device.folds
      at = device.at
      const fs = vault?.fs
      if (!fs) {
        ready = true
        return
      }
      const saved = await readFile(fs)
      if (workspace.vault !== vault) return
      // The newer copy wins; the same age (or neither saying, as before they carried a time)
      // goes to the book's file, which every device shares.
      const fromFile = !!saved && saved.at >= device.at
      const base = fromFile ? saved.folds : device.folds
      const next: Folds = { write: new Set(base.write), world: new Set(base.world) }
      for (const c of early) {
        for (const x of c.add) next[c.lens].add(x)
        for (const x of c.drop) next[c.lens].delete(x)
      }
      const changed = early.length > 0
      early = []
      folds.value = next
      at = changed ? Date.now() : fromFile ? saved.at : device.at
      ready = true
      if (fromFile || changed) toDevice(project, { at, folds: next })
      // The file is behind this device (or missing): it takes the device's copy.
      if (changed || (!fromFile && (saved || LENSES.some((l) => next[l].size)))) writeLater()
      // Changed later by another device, or arriving once Shiro Cloud has sent it.
      unwatch =
        fs.watchFile?.(FOLDS_FILE, () => {
          void readFile(fs).then((later) => {
            if (workspace.vault !== vault || !later || later.at <= at) return
            folds.value = later.folds
            at = later.at
            toDevice(project, later)
          })
        }) ?? null
    },
    { immediate: true },
  )

  /** The folded ids of one outline. */
  const of = (lens: FoldLens) => folds.value[lens]

  /** Replaces what one outline has folded, and keeps it with the book. */
  function set(lens: FoldLens, next: Set<string>) {
    const now = folds.value[lens]
    if (now.size === next.size && [...next].every((x) => now.has(x))) return
    if (!ready)
      early.push({
        lens,
        add: [...next].filter((x) => !now.has(x)),
        drop: [...now].filter((x) => !next.has(x)),
      })
    folds.value = { ...folds.value, [lens]: next }
    at = Date.now()
    toDevice(workspace.currentId ?? '', { at, folds: folds.value })
    writeLater()
  }

  return { of, set, flush }
})
