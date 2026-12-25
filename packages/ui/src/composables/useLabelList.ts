import { moveInFilter, saveLabels, valueUse, type LabelDef, type ValueMoves } from '@shiro/core'
import { computed, ref } from 'vue'
import { useBoardStore } from '../stores/board'
import { useWorkspaceStore } from '../stores/workspace'

/**
 * The project's scene labels and how a writer changes them from wherever a label is picked. Every
 * change goes through `saveLabels`, so a rename or a delete reaches the scenes, the smart
 * collections, the Board's filter and (in a cloud project) the shared doc.
 */
export function useLabelList() {
  const workspace = useWorkspaceStore()
  const board = useBoardStore()
  const busy = ref(false)

  const labels = computed<LabelDef[]>(() => workspace.labels)
  /** How many scenes use each label, for the delete question. */
  const use = computed(() => {
    void workspace.version
    return workspace.vault ? valueUse(workspace.vault, 'label') : new Map<string, number>()
  })

  /** Saves the whole list; scenes using a label in `moved` follow it. False when it failed. */
  async function save(next: LabelDef[], moved: ValueMoves = {}): Promise<boolean> {
    const v = workspace.vault
    if (!v || busy.value) return false
    busy.value = true
    try {
      await saveLabels(v, next, moved)
      if (Object.keys(moved).length) {
        board.filter = moveInFilter(board.filter, 'label', moved)
        board.collections = await v.readCollections()
      }
      workspace.touch()
      return true
    } catch {
      return false
    } finally {
      busy.value = false
    }
  }

  const taken = (name: string, except?: string) =>
    labels.value.some(
      (l) => l.name !== except && l.name.toLowerCase() === name.trim().toLowerCase(),
    )

  return { labels, use, busy, save, taken }
}
