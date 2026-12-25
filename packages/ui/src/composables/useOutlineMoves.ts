import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { BinderNode } from '@shiro/core'
import type { OutlineChapter } from '../components/write/OutlineTicks.vue'
import { useWorkspaceStore } from '../stores/workspace'
import { useBoardRights } from './useBoardRights'

/** A place in the book: a folder, and a place among its items counted without the one that moves. */
export interface OutlineSpot {
  parent: BinderNode
  index: number
}

/**
 * Moving scenes, chapters and parts in Write's outline, by drag and drop or with Alt+Up and
 * Alt+Down. A part is a folder that holds everything under it (`Vault.outline`): a chapter moves
 * among the book's chapters and parts or into a part, a part stays in the book, and a scene goes
 * into a chapter, or outside any chapter, in a part or in the book. Every move is a place in a
 * folder (`OutlineSpot`), which `spots` gives from what the outline shows; `moveTo` makes it and
 * says it aloud in `said`. A scene among a chapter's scenes is placed the way the Board places it
 * (before the next scene, else after the previous one, else at the end of the chapter), so a
 * chapter's sub-folders keep their scenes. A folder's id is its path, so moving a chapter renames
 * every chapter: a move resolves to the moved item's id after it, or null when nothing moved, and
 * `following` keeps other ids current.
 */
export function useOutlineMoves(chapters: () => OutlineChapter[]) {
  const workspace = useWorkspaceStore()
  const rights = useBoardRights()
  const { t } = useI18n()
  const said = ref('')

  const mayDrag = () => rights.value.any
  const mayMoveChapters = () => {
    const v = workspace.vault
    return !!v && rights.value.folder(v.manuscript.path)
  }

  const kids = (parent: BinderNode, without: string) =>
    parent.children.filter((c) => c.id !== without)

  /** Places around what the outline shows, for the item `id` that moves. */
  function spots(id: string) {
    const v = workspace.vault!
    /** Just before `at`, in its folder. */
    const before = (at: BinderNode): OutlineSpot | null => {
      const parent = v.parentOf(at.id)
      const index = parent ? kids(parent, id).indexOf(at) : -1
      return parent && index >= 0 ? { parent, index } : null
    }
    /** Just after `at`, in its folder; after where it was, when `at` is the one that moves. */
    const after = (at: BinderNode): OutlineSpot | null => {
      const parent = v.parentOf(at.id)
      if (!parent) return null
      if (at.id === id) return { parent, index: parent.children.indexOf(at) }
      const index = kids(parent, id).indexOf(at)
      return index >= 0 ? { parent, index: index + 1 } : null
    }
    const start = (parent: BinderNode): OutlineSpot => ({ parent, index: 0 })
    const end = (parent: BinderNode): OutlineSpot => ({ parent, index: kids(parent, id).length })
    /** `index` among the scenes of a group of the outline, counted without the one that moves. */
    const inGroup = (group: OutlineChapter, index: number): OutlineSpot | null => {
      const list = group.scenes.filter((s) => s.id !== id)
      // Alone among the scenes outside chapters there: it stays where it is.
      if (group.loose && !list.length && group.scenes.length) return null
      const next = list[index] && v.node(list[index].id)
      const prev = list[index - 1] && v.node(list[index - 1]!.id)
      const folder = v.node(group.id)
      return (next && before(next)) || (prev && after(prev)) || (folder ? end(folder) : null)
    }
    return { before, after, start, end, inGroup }
  }

  /** Runs a move, then gives the ids in `keep` (folded chapters, say) as they are after it. */
  async function following(keep: Iterable<string>, run: () => Promise<string | null>) {
    const v = workspace.vault
    const nodes = [...keep].map((id) => v?.node(id) ?? id)
    const moved = await run()
    return { moved, kept: nodes.map((n) => (typeof n === 'string' ? n : n.id)) }
  }

  /** A folder's folders: a part's chapters, or the book's chapters and parts. */
  const foldersIn = (parent: BinderNode) => parent.children.filter((c) => c.kind === 'folder')

  /** Whether the item may go there: a part stays in the book, a chapter in the book or a part. */
  function fits(node: BinderNode, parent: BinderNode): boolean {
    const v = workspace.vault!
    if (node.kind !== 'folder') return true
    if (v.isPart(node)) return parent.id === v.manuscript.id
    return parent.id === v.manuscript.id || v.isPart(parent)
  }

  /** Says where a scene is now: in its chapter, or outside any, in a part or in the book. */
  function saidScene(node: BinderNode) {
    const v = workspace.vault!
    const title = node.title || t('write.untitled')
    const chapter = v.chapterOf(node.id)
    if (chapter) {
      const list = v.scenes(chapter)
      const at = { n: list.indexOf(node) + 1, total: list.length }
      return t('write.moved.scene', { title, chapter: chapter.title, ...at })
    }
    const part = v.partOf(node.id)
    return part
      ? t('write.moved.sceneInPart', { title, part: part.title })
      : t('write.moved.sceneInBook', { title })
  }

  /** Says where a chapter or part is now, among the folders next to it. */
  function saidFolder(node: BinderNode, part: boolean) {
    const v = workspace.vault!
    const parent = v.parentOf(node.id)!
    const list = foldersIn(parent)
    const at = { n: list.indexOf(node) + 1, total: list.length }
    // Its id is its folder's path, which the move changed: its node has its name as it is now.
    const title = node.title || t('write.untitled')
    if (part) return t('write.moved.part', { title, ...at })
    return parent.id === v.manuscript.id
      ? t('write.moved.chapter', { title, ...at })
      : t('write.moved.chapterInPart', { title, part: parent.title, ...at })
  }

  /** Moves a scene, a chapter or a part to `spot`; null when it may not go there or is there. */
  async function moveTo(id: string, spot: OutlineSpot | null): Promise<string | null> {
    const v = workspace.vault
    const node = v?.node(id)
    const from = v?.parentOf(id)
    if (!v || !node || !from || !spot) return null
    const { parent, index } = spot
    if (!fits(node, parent)) return null
    if (node.kind === 'folder') {
      if (!mayMoveChapters()) return null
    } else if (!rights.value.move(from.path, parent.path)) {
      const to = v.chapterOf(parent.id) ?? parent
      said.value = t('board.cannotMove', { chapter: to.title })
      return null
    }
    if (from.id === parent.id && from.children.indexOf(node) === index) return null
    const part = v.isPart(node)
    await v.move(id, parent.id, index)
    workspace.touch()
    said.value = node.kind === 'folder' ? saidFolder(node, part) : saidScene(node)
    return node.id
  }

  /**
   * One step up or down for a scene: among its chapter's scenes, then into the group next to it
   * (the chapter before or after, or the scenes outside chapters there). Past the book's first or
   * last chapter it leaves its chapter, to sit just before or after it, and from there leaves the
   * part: the way out of a chapter, as dragging to the left is.
   */
  function stepScene(id: string, up: boolean) {
    const v = workspace.vault
    const all = chapters()
    const ci = all.findIndex((c) => c.scenes.some((s) => s.id === id))
    const ch = all[ci]
    if (!v || !ch) return Promise.resolve(null)
    const at = spots(id)
    const si = ch.scenes.findIndex((s) => s.id === id)
    if (up && si > 0) return moveTo(id, at.inGroup(ch, si - 1))
    if (!up && si < ch.scenes.length - 1) return moveTo(id, at.inGroup(ch, si + 1))
    const to = all[up ? ci - 1 : ci + 1]
    if (to) return moveTo(id, at.inGroup(to, up ? to.scenes.length : 0))
    // The book's edge: out of the chapter, then out of the part.
    const holder = v.chapterOf(id) ?? v.partOf(id)
    return holder ? moveTo(id, up ? at.before(holder) : at.after(holder)) : Promise.resolve(null)
  }

  /**
   * One step up or down for a chapter or part. A part changes places with the chapter or part next
   * to it. A chapter does among its neighbours; past a part's first or last chapter it leaves the
   * part, just before or after it, and next to a part it goes in, at its end going up or its start
   * going down.
   */
  function stepChapter(id: string, up: boolean) {
    const v = workspace.vault
    const node = v?.node(id)
    const parent = node && v?.parentOf(id)
    if (!v || !node || !parent) return Promise.resolve(null)
    const at = spots(id)
    const list = foldersIn(parent)
    const next = list[list.indexOf(node) + (up ? -1 : 1)]
    if (parent.id !== v.manuscript.id) {
      // In a part: among its chapters, then out of it.
      return moveTo(id, up ? at.before(next ?? parent) : at.after(next ?? parent))
    }
    if (!next) return Promise.resolve(null)
    if (!v.isPart(node) && v.isPart(next)) return moveTo(id, up ? at.end(next) : at.start(next))
    return moveTo(id, up ? at.before(next) : at.after(next))
  }

  return {
    said,
    following,
    mayDrag,
    mayMoveChapters,
    spots,
    moveTo,
    stepScene,
    stepChapter,
  }
}
