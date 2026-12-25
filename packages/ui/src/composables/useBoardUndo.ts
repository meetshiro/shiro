import { isOutlineChange, type HistoryEntry } from '@shiro/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useNoticesStore } from '../stores/notices'
import { useWorkspaceStore } from '../stores/workspace'
import { useHistoryList } from './useHistoryList'

/**
 * Cmd+Z and Cmd+Shift+Z on the Board (docs/history, "On the Board"): the writer's last change to
 * the binder (a card moved, a chapter made, a scene renamed or deleted, its details edited, cards
 * merged) is taken back through the project history, so the undo is an entry of its own and the
 * History in the panel shows it. Typing, Replace all, Shiro's and co-authors' changes are left to
 * the History. Redo puts back what the Board undid, as long as nothing changed since.
 */
export function useBoardUndo() {
  const { t } = useI18n()
  const workspace = useWorkspaceStore()
  const notices = useNoticesStore()
  const h = useHistoryList(ref(null))
  const me = computed(() => workspace.vault?.history.by)

  /** What the Board undid, the newest last, for Redo. */
  const undone: string[] = []
  /** The last entry the Board's undo or redo made: Redo waits while it is still the newest. */
  let made: string | null = null

  function boardChange(e: HistoryEntry): boolean {
    if (e.undoes || e.undoneBy || e.source !== 'writer') return false
    if (e.by && e.by !== me.value) return false
    // The same changes the Board's Versions lists.
    return isOutlineChange(e, (id) => workspace.vault?.node(id)?.kind === 'note')
  }

  function say(text: string, action?: { label: string; run: () => void }) {
    notices.say({ text, key: 'board-undo', ...(action ? { action } : {}) })
  }
  /** The history's own words when some of it could not be taken back, ours otherwise. */
  function told(e: HistoryEntry, again: boolean) {
    const plain = again ? t('history.redone') : t('history.done')
    if (h.said.value && h.said.value !== plain) return say(h.said.value)
    const what = h.describe(e)
    if (again)
      say(t('board.undo.redone', { what }), { label: t('board.undo.undo'), run: () => undo() })
    else say(t('board.undo.undone', { what }), { label: t('board.undo.redo'), run: () => redo() })
  }

  async function undo() {
    const v = workspace.vault
    if (!v || h.busy.value) return
    const list = await v.history.list()
    // Something else changed since the Board's last undo: what it undid can no longer come back.
    if (list[0]?.id !== made) undone.length = 0
    const e = list.find(boardChange)
    if (!e) return say(t('board.undo.nothing'))
    await h.undo([e])
    const after = await v.history.get(e.id)
    if (!after?.undoneBy) return say(h.said.value || t('history.nothing'))
    made = after.undoneBy
    undone.push(e.id)
    told(e, false)
  }

  async function redo() {
    const v = workspace.vault
    if (!v || h.busy.value) return
    const list = await v.history.list()
    const id = list[0]?.id === made ? undone.at(-1) : undefined
    const e = id ? await v.history.get(id) : null
    const u = e?.undoneBy ? await v.history.get(e.undoneBy) : null
    if (!e || !u) {
      undone.length = 0
      return say(t('board.undo.nothingToRedo'))
    }
    undone.pop()
    await h.undo([u], true)
    const after = await v.history.get(u.id)
    made = after?.undoneBy ?? null
    told(e, true)
  }

  return { undo, redo }
}
