import { defineStore } from 'pinia'
import { ref } from 'vue'

/** A scene, note or World/Research entry the writer had open, and when. */
export interface RecentItem {
  kind: 'doc' | 'entry'
  id: string
  at: number
}

interface Saved {
  /** Per project, the most recent first. */
  items: Record<string, RecentItem[]>
  /** How often each Cmd+K command was run, for the few shown before the writer types. */
  uses: Record<string, number>
}

const KEY = 'shiro.recent'
const KEEP = 20

function read(): Saved {
  try {
    const raw = globalThis.localStorage?.getItem(KEY)
    const v = raw ? (JSON.parse(raw) as Partial<Saved>) : {}
    return { items: v.items ?? {}, uses: v.uses ?? {} }
  } catch {
    return { items: {}, uses: {} }
  }
}

/**
 * What Cmd+K offers before the writer types: the scenes, notes and entries opened last in each
 * project, and the commands run most. Kept on this computer only, like the other UI preferences.
 */
export const useRecentStore = defineStore('recent', () => {
  const state = ref<Saved>(read())

  function save() {
    try {
      globalThis.localStorage?.setItem(KEY, JSON.stringify(state.value))
    } catch {
      // Storage can be unavailable; recents then last for the session only.
    }
  }

  function visit(project: string, kind: RecentItem['kind'], id: string) {
    const list = state.value.items[project] ?? []
    if (list[0]?.kind === kind && list[0].id === id) return
    state.value.items[project] = [
      { kind, id, at: Date.now() },
      ...list.filter((x) => !(x.kind === kind && x.id === id)),
    ].slice(0, KEEP)
    save()
  }

  function of(project: string): RecentItem[] {
    return state.value.items[project] ?? []
  }

  function used(command: string) {
    state.value.uses[command] = (state.value.uses[command] ?? 0) + 1
    save()
  }

  /** The `n` commands run most, filled up from `fallback` in its order. */
  function top(available: string[], fallback: string[], n: number): string[] {
    const uses = state.value.uses
    const ran = available
      .filter((id) => (uses[id] ?? 0) > 0)
      .sort((a, b) => (uses[b] ?? 0) - (uses[a] ?? 0))
    const out = ran.slice(0, n)
    for (const id of fallback) {
      if (out.length >= n) break
      if (available.includes(id) && !out.includes(id)) out.push(id)
    }
    return out
  }

  return { visit, of, used, top }
})
