import {
  parseMindMap,
  pathKey,
  serializeMindMap,
  type Entry,
  type MindNode,
  type MindPath,
} from '@shiro/core'
import { onBeforeUnmount, ref, watch, type Ref } from 'vue'
import { entryLocked, useWorld } from '../../composables/useWorld'
import { useWorkspaceStore } from '../../stores/workspace'

/** The label colours main branches take in turn (option M3 B). */
export const BRANCH_COLOURS = [
  'var(--label-vermilion)',
  'var(--label-indigo)',
  'var(--label-moss)',
  'var(--label-ochre)',
  'var(--label-plum)',
  'var(--label-slate)',
]
export const branchColour = (b: number) =>
  b < 0 ? 'var(--ink)' : BRANCH_COLOURS[b % BRANCH_COLOURS.length]!

const FOLD_KEY = (id: string) => `shiro.mindmap.folded.${id}`

/**
 * A mind map page's tree, shared by its Map and Outline views: changes save to the entry's notes
 * a moment after the last one, and the notes changed elsewhere (Shiro, another device) load back
 * whenever the writer is not in the middle of an edit.
 */
export function useMindMap(entry: Ref<Entry>) {
  const w = useWorld()
  const workspace = useWorkspaceStore()
  const parsed = parseMindMap(entry.value.body, entry.value.name)
  const root = ref<MindNode>(parsed.root)
  let rest = parsed.rest
  let saved = entry.value.body
  let timer: ReturnType<typeof setTimeout> | null = null
  /** True while an idea's text is being typed: outside changes wait. */
  const busy = ref(false)

  const folded = ref<Set<string>>(
    new Set(
      (() => {
        try {
          return JSON.parse(localStorage.getItem(FOLD_KEY(entry.value.id)) ?? '[]') as string[]
        } catch {
          return []
        }
      })(),
    ),
  )
  function toggleFold(p: MindPath) {
    const k = pathKey(p)
    const next = new Set(folded.value)
    if (next.has(k)) next.delete(k)
    else next.add(k)
    folded.value = next
    try {
      localStorage.setItem(FOLD_KEY(entry.value.id), JSON.stringify([...next]))
    } catch {
      // Folding is a convenience of this browser.
    }
  }

  async function flush() {
    if (timer) clearTimeout(timer)
    timer = null
    const body = serializeMindMap({ root: root.value, rest })
    if (body === saved) return
    saved = body
    await w.update(entry.value.id, {}, body)
  }
  function set(next: MindNode, now = false) {
    // Locked, the map stays as it is in the file: nothing is drawn that would not be kept.
    if (entryLocked(entry.value)) return
    root.value = next
    if (timer) clearTimeout(timer)
    if (now) void flush()
    else timer = setTimeout(() => void flush(), 400)
  }
  watch(
    // The World keeps one object per entry: its version says when the notes changed.
    () => {
      void workspace.worldVersion
      return entry.value.body
    },
    (body) => {
      if (body === saved || busy.value || timer) return
      const m = parseMindMap(body, entry.value.name)
      root.value = m.root
      rest = m.rest
      saved = body
    },
  )
  onBeforeUnmount(() => void flush())
  return { root, set, flush, busy, folded, toggleFold }
}
