import {
  keywordsFor,
  moveInFilter,
  saveKeywords,
  type KeywordDef,
  type LabelColor,
} from '@shiro/core'
import { useBoardStore } from '../stores/board'
import { useWorkspaceStore } from '../stores/workspace'

/**
 * Renames or recolours one of the project's keywords from where it shows (a chip's pen), the way
 * the Keywords list does it in Settings › Fields: every scene, note and Notebook entry that
 * has it follows, and so do the Board's filter and saved collections.
 */
export function useKeywordEdit() {
  const workspace = useWorkspaceStore()
  const board = useBoardStore()

  const defs = (): KeywordDef[] => (workspace.vault ? keywordsFor(workspace.vault.project) : [])

  /** Whether another keyword already has this name. */
  const taken = (name: string, except: string) =>
    defs().some(
      (d) =>
        d.name.toLowerCase() !== except.toLowerCase() &&
        d.name.toLowerCase() === name.toLowerCase(),
    )

  /** Saves `name` as `to`, in `color`. Returns false when nothing could be saved. */
  async function edit(name: string, to: string, color: LabelColor): Promise<boolean> {
    const v = workspace.vault
    if (!v) return false
    const list = defs()
    const renamed = to !== name
    // A keyword typed on a scene before the list knew it still gets its row.
    const known = list.some((d) => d.name === name)
    const next = known
      ? list.map((d) => (d.name === name ? { name: to, color } : d))
      : [...list, { name: to, color }]
    const moved = renamed ? { [name]: to } : {}
    await saveKeywords(v, next, moved)
    if (renamed) {
      // Notebook entries keep keywords in their own files.
      const w = workspace.world
      for (const e of w?.list() ?? []) {
        const k = e.data.keywords
        const has = Array.isArray(k) ? k.map(String) : typeof k === 'string' && k ? [k] : []
        if (!has.includes(name)) continue
        const out = [...new Set(has.map((x) => (x === name ? to : x)))]
        await w!.update(e.id, { keywords: out })
      }
      if (w) workspace.touchWorld()
      board.filter = moveInFilter(board.filter, 'keyword', moved)
      board.collections = await v.readCollections()
    }
    workspace.touch()
    return true
  }

  return { taken, edit }
}
