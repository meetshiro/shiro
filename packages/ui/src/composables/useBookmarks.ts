import { thirdLens, type Bookmark, type BookmarkItem } from '@shiro/core'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useBookmarksStore } from '../stores/bookmarks'
import { useUiStore } from '../stores/ui'
import { useWorkspaceStore } from '../stores/workspace'

/**
 * The open project's bookmarks, and where each one opens: Write for scenes and notes, a chapter as
 * one text in Write, a folder of notes unfolded in the Notes panel, World or Research for entries
 * and Media boards.
 */
export function useBookmarks() {
  const store = useBookmarksStore()
  const workspace = useWorkspaceStore()
  const ui = useUiStore()
  const router = useRouter()
  const { t } = useI18n()

  function open(b: Bookmark | BookmarkItem) {
    const p = workspace.current
    if (!p) return
    const write = (query: Record<string, string>) =>
      router.push({ name: 'lens', params: { projectId: p.id, lens: 'write' }, query })
    if (b.kind === 'doc') void write({ scene: b.id })
    else if (b.kind === 'folder') {
      const n = workspace.vault?.node(b.id)
      if (n && workspace.vault && n.path.startsWith(`${workspace.vault.manuscript.path}/`))
        // A chapter opens at its first scene, as Write shows scenes.
        void write({ scope: `chapter:${b.id}` })
      else {
        // The whole tree of notes is the whole project's: Write opens there, and its Notes unfold.
        void write({ scope: 'book' }).then(() => {
          ui.notesOpen = true
          ui.revealNote = b.id
        })
      }
    } else
      void router.push({
        name: 'lens',
        params: { projectId: p.id, lens: thirdLens(p.type) },
        query: { [b.kind]: b.id },
      })
  }

  /** What a bookmark is, as its row says: Scene, Chapter, Character, Media board. */
  const kindOf = (b: BookmarkItem) =>
    b.type === 'scene' || b.type === 'note' || b.type === 'chapter' || b.type === 'folder'
      ? t(`bookmarks.${b.type}`)
      : t(`world.kind.${b.type === 'board' ? 'media' : b.type}`)

  return { store, open, kindOf }
}
