import { changedScenes, scanWorld } from '@shiro/ai'
import {
  applyWorldProposal,
  readWorldScan,
  WORLD_SCAN_FILE,
  type WorldProposal,
  type WorldScanFile,
} from '@shiro/core'
import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { useAiWorkStore } from './aiWork'
import { useAiStore } from './ai'
import { useShiroStore } from './shiro'
import { useWorkspaceStore } from './workspace'

/** Applied proposals kept in the queue as a log. */
const LOG = 30

/**
 * Scan for World and its review queue (spec section 9, Scan). In Manual mode proposals wait for
 * the writer; in Auto mode they are applied at once and kept as a log.
 */
export const useWorldScanStore = defineStore('worldScan', () => {
  const workspace = useWorkspaceStore()
  const ai = useAiStore()
  const shiro = useShiroStore()
  const file = ref<WorldScanFile>({ scanned: {}, queue: [] })
  const state = ref<'idle' | 'busy' | 'failed' | 'no-model' | 'nothing'>('idle')

  async function load() {
    const fs = workspace.vault?.fs
    file.value = readWorldScan(
      fs && (await fs.exists(WORLD_SCAN_FILE)) ? await fs.read(WORLD_SCAN_FILE) : null,
    )
    state.value = 'idle'
  }
  watch(
    () => workspace.vault,
    () => void load(),
    { immediate: true },
  )

  async function save(next: WorldScanFile) {
    const applied = next.queue.filter((p) => p.state === 'applied')
    const keep = new Set(applied.slice(-LOG))
    const queue = next.queue.filter((p) => p.state === 'waiting' || keep.has(p))
    file.value = { ...next, queue }
    await workspace.vault?.fs.write(WORLD_SCAN_FILE, `${JSON.stringify(file.value, null, 2)}\n`)
  }

  const waiting = computed(() => file.value.queue.filter((p) => p.state === 'waiting'))
  const applied = computed(() => file.value.queue.filter((p) => p.state === 'applied').reverse())
  const forEntry = (name: string) =>
    waiting.value.filter((p) => p.name.toLowerCase() === name.toLowerCase())

  async function apply(p: WorldProposal) {
    const w = workspace.world
    if (!w) return
    const entry = await applyWorldProposal(w, p, workspace.bookIndex)
    workspace.touchWorld()
    return { ...p, entry, state: 'applied' as const }
  }

  async function scan() {
    const b = shiro.book()
    if (!b?.world || state.value === 'busy') return
    if (!changedScenes(b, file.value).length) {
      state.value = 'nothing'
      return
    }
    const m = await ai.handle('world-scan')
    if (!m) {
      state.value = 'no-model'
      return
    }
    state.value = 'busy'
    const r = await scanWorld(m, b, file.value).catch(() => null)
    if (!r) {
      state.value = 'failed'
      return
    }
    useAiWorkStore().did(m.id, 'found', r.proposals.length)
    let queue = r.scan.queue
    // Auto and Max both apply what Shiro finds.
    if (ai.defaultMode !== 'manual') {
      const fresh = new Set(r.proposals.map((p) => p.id))
      const out: WorldProposal[] = []
      for (const p of queue) out.push(fresh.has(p.id) ? ((await apply(p)) ?? p) : p)
      queue = out
    }
    await save({ scanned: r.scan.scanned, queue })
    state.value = r.proposals.length ? 'idle' : 'nothing'
  }

  /** Accepts a proposal, with the writer's edits to its name and fields. */
  async function accept(id: string, edits?: Pick<WorldProposal, 'name' | 'fields'>) {
    const p = file.value.queue.find((x) => x.id === id)
    if (!p) return
    const done = await apply({ ...p, ...edits })
    if (done)
      await save({ ...file.value, queue: file.value.queue.map((x) => (x.id === id ? done : x)) })
  }

  /** Proposals from an Analyze action (Find characters and places, or a plugin's). */
  async function addProposals(list: WorldProposal[], scan?: WorldScanFile) {
    const base = scan ?? file.value
    const known = new Set(base.queue.map((p) => p.id))
    await save({ ...base, queue: [...base.queue, ...list.filter((p) => !known.has(p.id))] })
  }

  async function reject(id: string) {
    await save({ ...file.value, queue: file.value.queue.filter((x) => x.id !== id) })
  }

  return { file, state, waiting, applied, forEntry, scan, accept, reject, addProposals }
})
