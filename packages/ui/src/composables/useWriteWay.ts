import { computed } from 'vue'
import { useProjectRole } from './useProjectRole'
import { usePassesStore } from '../stores/passes'
import { useShiroStore } from '../stores/shiro'
import { useUiStore } from '../stores/ui'
import { useWorkspaceStore } from '../stores/workspace'

/** How the writer is working in Write: as usual, suggesting, revising in a pass, or reading. */
export type WriteWay = 'draft' | 'suggest' | 'revise' | 'read'

/** The order the modes come in, in the menu and when a key steps through them. */
export const WAYS: readonly WriteWay[] = ['draft', 'suggest', 'revise', 'read']

/**
 * The way the writer is working, the ways open to them in the scene the caret is in, and how to
 * change it. Shared by the footer's mode menu and Write's keys, so both step through the same list.
 */
export function useWriteWay() {
  const passes = usePassesStore()
  const shiro = useShiroStore()
  const ui = useUiStore()
  const role = useProjectRole()
  const workspace = useWorkspaceStore()

  /** The scene the caret is in, whatever the sheet holds. */
  const sceneId = computed(() => (shiro.focus.view === 'write' ? shiro.focus.scene : null))
  const way = computed<WriteWay>(() =>
    passes.mode === 'draft' && ui.suggesting ? 'suggest' : passes.mode,
  )
  /** Suggesting needs a scene the writer may edit. */
  const canSuggest = computed(() => {
    void workspace.version
    const id = sceneId.value
    return !shiro.isLocked(id) && role.can(id ? workspace.vault?.node(id)?.path : null) === 'edit'
  })
  const ways = computed<WriteWay[]>(() => WAYS.filter((w) => w !== 'suggest' || canSuggest.value))

  function pick(next: WriteWay) {
    ui.suggesting = next === 'suggest'
    passes.setMode(next === 'suggest' ? 'draft' : next)
  }
  /** The next way in the list, back to Write after the last. Revise is skipped without a pass. */
  function cycle() {
    const list = ways.value.filter((w) => w !== 'revise' || passes.active)
    pick(list[(list.indexOf(way.value) + 1) % list.length] ?? 'draft')
  }
  /** Suggest on, or back to Write. */
  function toggleSuggest() {
    if (way.value === 'suggest') pick('draft')
    else if (canSuggest.value) pick('suggest')
  }

  return { sceneId, way, ways, canSuggest, pick, cycle, toggleSuggest }
}
