import {
  emptyCanvas,
  facingSide,
  healCanvas,
  mergeCanvas,
  parseCanvas,
  serializeCanvas,
  type CanvasEdge,
  type CanvasNode,
  type CanvasScope,
  type JsonCanvas,
  type VaultFs,
} from '@shiro/core'
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useWorkspaceStore } from '../stores/workspace'

/**
 * What a drag of a scene, note or entry carries, from a whiteboard's binder, the Board's cards or
 * Notes in Write: JSON `{ kind: 'doc' | 'entry', id }`. A whiteboard places a card where it drops.
 */
export const DOC_DRAG = 'application/x-shiro-doc'

const SAVE_DELAY = 400
const HISTORY = 100

/** A copy deep enough to change: new arrays and new card objects, the rest shared. */
function copy(c: JsonCanvas): JsonCanvas {
  return { ...c, nodes: c.nodes.map((n) => ({ ...n })), edges: c.edges.map((e) => ({ ...e })) }
}
function sameShallow(a: object, b: object): boolean {
  const ka = Object.keys(a)
  if (ka.length !== Object.keys(b).length) return false
  return ka.every(
    (k) =>
      (a as Record<string, unknown>)[k] === (b as Record<string, unknown>)[k] ||
      JSON.stringify((a as Record<string, unknown>)[k]) ===
        JSON.stringify((b as Record<string, unknown>)[k]),
  )
}
function same(a: JsonCanvas, b: JsonCanvas): boolean {
  return (
    a.nodes.length === b.nodes.length &&
    a.edges.length === b.edges.length &&
    a.nodes.every((n, i) => sameShallow(n, b.nodes[i]!)) &&
    a.edges.every((e, i) => sameShallow(e, b.edges[i]!))
  )
}

/** Where a whiteboard's cards are: its JSON Canvas file, in the World's file system. */
export interface CanvasFile {
  /** The whiteboard's id: its file may move (a rename) and stay the same whiteboard. */
  id: string
  fs: VaultFs
  path: string
  /** Its name, for the book's history. */
  title?: string
}

/**
 * A whiteboard's cards, its own JSON Canvas file: loaded when it opens, saved a moment after each
 * change. Changes made elsewhere (Obsidian, a co-author, another device, Shiro) are joined card by
 * card with what is on screen: before each save the file is read again, and whatever someone else
 * changed meanwhile is kept. Every change goes through `change`, which keeps an undo history.
 */
export function useCanvas(
  /** The whiteboard's file; none, nothing loads. */
  file: () => CanvasFile | null,
  /** Whether the writer's role lets them change the whiteboard; when not, nothing is written. */
  writable: () => boolean = () => true,
) {
  const workspace = useWorkspaceStore()
  /** A new object after each change, so views re-render. Old ones are never changed: undo keeps them. */
  const canvas = shallowRef<JsonCanvas>(emptyCanvas())
  const loaded = ref(false)
  const undoStack: JsonCanvas[] = []
  const redoStack: JsonCanvas[] = []
  const canUndo = ref(false)
  const canRedo = ref(false)
  let timer: ReturnType<typeof setTimeout> | null = null
  /** The file as last read or written: what both sides started from when the two differ. */
  let onDisk = ''
  let saving: Promise<void> = Promise.resolve()

  const scope = computed<CanvasScope | null>(() =>
    workspace.vault
      ? {
          vault: workspace.vault,
          world: workspace.world,
          ...(workspace.canvasPrefix ? { prefix: workspace.canvasPrefix } : {}),
        }
      : null,
  )

  /** The whiteboard on screen: changes are saved to it even after `file` names another. */
  let current: CanvasFile | null = null
  /** Where the whiteboard on screen is now, after a rename or a move. */
  const here = (): CanvasFile | null => {
    const f = file()
    return f && current && f.id === current.id ? (current = f) : current
  }

  async function readDisk(): Promise<string> {
    const f = here()
    if (!f || !(await f.fs.exists(f.path))) return serializeCanvas(emptyCanvas())
    try {
      return await f.fs.read(f.path)
    } catch {
      return serializeCanvas(emptyCanvas())
    }
  }

  async function load() {
    loaded.value = false
    current = file()
    const s = scope.value
    if (!s || !current) return
    const text = await readDisk()
    const c = parseCanvas(text)
    onDisk = serializeCanvas(c)
    canvas.value = c
    if (healCanvas(c, s) && writable()) await persist(false)
    undoStack.length = redoStack.length = 0
    syncFlags()
    loaded.value = true
  }

  /** Joins what changed on disk since we last looked into what is on screen. */
  async function catchUp(): Promise<boolean> {
    const text = await readDisk()
    if (text === onDisk) return false
    const theirs = parseCanvas(text)
    const merged = mergeCanvas(parseCanvas(onDisk), canvas.value, theirs)
    onDisk = serializeCanvas(theirs)
    const s = scope.value
    if (s) healCanvas(merged, s)
    canvas.value = merged
    redoStack.length = 0
    syncFlags()
    return true
  }

  /** Saves what is on screen; `record` puts the change in the book's history (not a heal). */
  function persist(record = true): Promise<void> {
    const f = here()
    saving = saving.then(async () => {
      if (!f || !workspace.vault) return
      await catchUp()
      const c = copy(canvas.value)
      // Arrows leave from the sides facing each other, as drawn, so Obsidian draws them the same.
      const byId = new Map(c.nodes.map((n) => [n.id, n]))
      for (const e of c.edges) {
        const a = byId.get(e.fromNode)
        const b = byId.get(e.toNode)
        if (!a || !b) continue
        e.fromSide = facingSide(a, b)
        e.toSide = facingSide(b, a)
      }
      const text = serializeCanvas(c)
      if (text === onDisk || !writable()) return
      try {
        const before = onDisk
        await f.fs.write(f.path, text)
        onDisk = text
        if (record)
          await workspace.world?.history?.whiteboard(f.id, f.title ?? '', f.path, before, text)
      } catch {
        // The role changed under us, or the file system refused: the next change tries again.
      }
    })
    return saving
  }

  function schedule() {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => void flush(), SAVE_DELAY)
  }
  async function flush() {
    if (timer) clearTimeout(timer)
    timer = null
    await persist()
  }

  function syncFlags() {
    canUndo.value = undoStack.length > 0
    canRedo.value = redoStack.length > 0
  }

  /** Applies a change to a copy of the canvas, keeps the old one for undo, and saves. */
  function change(fn: (c: JsonCanvas) => void) {
    if (!writable()) return
    const before = canvas.value
    const next = copy(before)
    fn(next)
    if (same(before, next)) return
    undoStack.push(before)
    if (undoStack.length > HISTORY) undoStack.shift()
    redoStack.length = 0
    syncFlags()
    canvas.value = next
    schedule()
  }

  function undo() {
    const prev = undoStack.pop()
    if (!prev) return
    redoStack.push(canvas.value)
    canvas.value = prev
    syncFlags()
    schedule()
  }
  function redo() {
    const next = redoStack.pop()
    if (!next) return
    undoStack.push(canvas.value)
    canvas.value = next
    syncFlags()
    schedule()
  }

  // ---------------------------------------------------------------- helpers

  function add(...nodes: CanvasNode[]) {
    change((c) => c.nodes.push(...nodes))
  }
  function update(id: string, patch: Partial<CanvasNode>) {
    change((c) => {
      const n = c.nodes.find((x) => x.id === id)
      if (n) Object.assign(n, patch)
    })
  }
  /** New positions for several cards at once. */
  function place(positions: Map<string, { x: number; y: number }>) {
    change((c) => {
      for (const n of c.nodes) {
        const p = positions.get(n.id)
        if (p) Object.assign(n, p)
      }
    })
  }
  /** Takes nodes off the canvas, with their arrows. The scenes and entries stay in the book. */
  function remove(ids: string[]) {
    const gone = new Set(ids)
    change((c) => {
      c.nodes = c.nodes.filter((n) => !gone.has(n.id))
      c.edges = c.edges.filter(
        (e) => !gone.has(e.id) && !gone.has(e.fromNode) && !gone.has(e.toNode),
      )
    })
  }
  function connect(from: string, to: string, extra: Partial<CanvasEdge> = {}): string | null {
    if (from === to) return null
    const existing = canvas.value.edges.find((e) => e.fromNode === from && e.toNode === to)
    if (existing) return existing.id
    const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16)
    change((c) => c.edges.push({ id, fromNode: from, toNode: to, toEnd: 'arrow', ...extra }))
    return id
  }
  function updateEdge(id: string, patch: Partial<CanvasEdge>) {
    change((c) => {
      const e = c.edges.find((x) => x.id === id)
      if (!e) return
      Object.assign(e, patch)
      if (e.label === '') delete e.label
    })
  }

  const key = () => {
    const f = file()
    return f ? `${workspace.currentId}:${f.id}` : null
  }
  watch(
    key,
    async () => {
      // What was still to save goes to the whiteboard it was made on.
      if (timer) await flush()
      await load()
    },
    { immediate: true },
  )
  // Changes from outside: on disk (Obsidian, a sync), from a co-author or another device in a cloud
  // project, or from Shiro. Joined with ours, card by card.
  const outside = () => {
    if (loaded.value) void (saving = saving.then(() => catchUp().then(() => undefined)))
  }
  watch(() => workspace.externalChange, outside)
  watch(() => workspace.canvasVersion, outside)
  let unwatch: (() => void) | null = null
  watch(
    () => file()?.path,
    () => {
      unwatch?.()
      const f = file()
      unwatch = (f && f.fs.watchFile?.(f.path, outside)) ?? null
    },
    { immediate: true },
  )
  onBeforeUnmount(() => {
    unwatch?.()
    if (timer) void flush()
  })

  return {
    canvas,
    loaded,
    scope,
    canUndo,
    canRedo,
    change,
    flush,
    undo,
    redo,
    add,
    update,
    place,
    remove,
    connect,
    updateEdge,
    reload: load,
  }
}
