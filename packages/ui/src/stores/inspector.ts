import { newId } from '@shiro/core'
import type { SentRequest, WorldPick, WorldWhy } from '@shiro/ai'
import { defineStore } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue'
import { useWorkspaceStore } from './workspace'

export type RunKind = 'chat' | 'write' | 'rewrite' | 'analyze' | 'other'

export interface SentEntry {
  id: string
  name: string
  why: WorldWhy
  mentions: number
}

/** One chat turn, ghost text or action run, and every request it made. */
export interface InspectedRun {
  id: string
  kind: RunKind
  /** The writer's message for a chat run; empty for others. */
  title: string
  /** The action an action run ran, by key. */
  action?: string
  at: string
  requests: SentRequest[]
  /** World entries sent with it, and why. */
  world: SentEntry[]
  /** Scenes and notes the writer set to always go to Shiro, sent with a chat turn. */
  docs?: SentEntry[]
  /** A chat run: its conversation and reply, where Pin and Leave out apply. */
  conversation?: string
  turn?: string
  /** What the run was for, as the writer knows it (a conversation, a scene), for the AI history. */
  about?: string
  /** Sends the same request again, with what the writer pinned or left out since. */
  again?: () => void
}

/** Runs kept for the session; older ones drop off. */
const KEEP = 30

/**
 * The context inspector (what each AI request sent): every request the AI store makes is copied
 * here, grouped by the chat turn or action run that made it. Kept in memory while the project is
 * open, never saved or sent. Actions share one set of pinned and left-out World entries.
 */
export const useInspectorStore = defineStore('inspector', () => {
  const runs = shallowRef<InspectedRun[]>([])
  /** Bumped when a run or a request changes in place. */
  const tick = ref(0)
  /** The run the sheet shows; null when it is closed. */
  const shown = ref<string | null>(null)
  /** After Send again, the sheet moves to the next run of this kind. */
  let following: RunKind | null = null
  /** World entries pinned to or left out of every action this session. */
  const actionWorld = ref<{ pinned: string[]; excluded: string[] }>({ pinned: [], excluded: [] })
  // Each project starts with nothing: requests and pins stay with the project they were made in.
  watch(
    () => useWorkspaceStore().currentId,
    () => {
      runs.value = []
      shown.value = null
      actionWorld.value = { pinned: [], excluded: [] }
    },
  )

  function start(kind: RunKind, title: string, extra: Partial<InspectedRun> = {}): string {
    const run: InspectedRun = {
      id: newId(),
      kind,
      title,
      at: new Date().toISOString(),
      requests: [],
      world: [],
      ...extra,
    }
    runs.value = [run, ...runs.value].slice(0, KEEP)
    if (following === kind && shown.value) shown.value = run.id
    following = null
    return run.id
  }
  const get = (id: string | null | undefined) =>
    id ? runs.value.find((r) => r.id === id) : undefined

  function update(id: string, patch: Partial<InspectedRun>) {
    const r = get(id)
    if (!r) return
    Object.assign(r, patch)
    tick.value++
  }

  /** A request started or ended; one without a run of its own starts one. */
  function record(req: SentRequest, kind: RunKind = 'other', title = '') {
    const r = get(req.run) ?? get(start(kind, title, { id: req.run }))
    if (!r) return
    if (!r.requests.includes(req)) r.requests.push(req)
    tick.value++
  }

  function world(id: string, picks: WorldPick[]) {
    update(id, {
      world: picks.map((p) => ({
        id: p.entry.id,
        name: p.entry.name,
        why: p.why,
        mentions: p.mentions,
      })),
    })
  }

  const forTurn = (turn: string) => runs.value.find((r) => r.turn === turn)

  function show(id?: string | null) {
    shown.value = id ?? runs.value[0]?.id ?? null
  }
  function close() {
    shown.value = null
  }
  /** A run's own button: opens it, or closes it when it is the one shown. */
  function toggle(id: string) {
    if (shown.value === id) close()
    else show(id)
  }
  function again(id: string) {
    const r = get(id)
    if (!r?.again) return
    following = r.kind
    r.again()
  }

  function pinForActions(id: string) {
    const w = actionWorld.value
    actionWorld.value = {
      pinned: w.pinned.includes(id) ? w.pinned : [...w.pinned, id],
      excluded: w.excluded.filter((x) => x !== id),
    }
  }
  function excludeForActions(id: string) {
    const w = actionWorld.value
    actionWorld.value = {
      pinned: w.pinned.filter((x) => x !== id),
      excluded: w.excluded.includes(id) ? w.excluded : [...w.excluded, id],
    }
  }
  function resetForActions(id: string) {
    const w = actionWorld.value
    actionWorld.value = {
      pinned: w.pinned.filter((x) => x !== id),
      excluded: w.excluded.filter((x) => x !== id),
    }
  }

  const list = computed(() => {
    void tick.value
    return runs.value
  })

  return {
    runs: list,
    tick,
    shown,
    actionWorld,
    start,
    get,
    update,
    record,
    world,
    forTurn,
    show,
    close,
    toggle,
    again,
    pinForActions,
    excludeForActions,
    resetForActions,
  }
})
