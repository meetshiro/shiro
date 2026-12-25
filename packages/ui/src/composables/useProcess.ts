import {
  activeProcess,
  markStep,
  nextStep,
  openStep,
  stepState,
  stopProcess,
  type ProcessStep,
} from '@shiro/core'
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useWorkspaceStore } from '../stores/workspace'
import { useBookmarks } from './useBookmarks'

/**
 * The book's process (docs/book, "Processes"): its steps with where each stands, the next one,
 * and what moves it on. Shown in the book's drawer, and its next step on the Board's line.
 */
export function useProcess() {
  const workspace = useWorkspaceStore()
  const { open } = useBookmarks()
  const router = useRouter()

  const active = computed(() => {
    void workspace.version
    const v = workspace.vault
    return v ? activeProcess(v) : null
  })
  const steps = computed(() => {
    const v = workspace.vault
    const a = active.value
    if (!v || !a) return []
    return a.def.steps.map((s) => ({ ...s, state: stepState(v, a.state, s) }))
  })
  const next = computed(() => {
    const v = workspace.vault
    const a = active.value
    return v && a ? nextStep(v, a.def, a.state) : null
  })
  const doneCount = computed(() => steps.value.filter((s) => s.state !== 'todo').length)
  /** Where the next step is, counted from 1. */
  const nextNumber = computed(() => steps.value.findIndex((s) => s.id === next.value?.id) + 1)

  /** Opens where a step is worked on: its note in Write, or the whole book. */
  async function go(step: ProcessStep) {
    const v = workspace.vault
    const a = active.value
    if (!v || !a) return
    const n = await openStep(v, a.def, step)
    workspace.touch()
    if (n) open({ kind: 'doc', id: n.id })
    // A step written in the manuscript opens the whole book in Write.
    else if (workspace.current)
      void router.push({
        name: 'lens',
        params: { projectId: workspace.current.id, lens: 'write' },
        query: { scope: 'book' },
      })
  }
  async function mark(step: ProcessStep, how: 'done' | 'skipped') {
    const v = workspace.vault
    if (!v) return
    await markStep(v, step.id, how)
    workspace.touch()
  }
  async function stop() {
    const v = workspace.vault
    if (!v) return
    await stopProcess(v)
    workspace.touch()
  }

  return { active, steps, next, nextNumber, doneCount, go, mark, stop }
}
