import {
  canComment,
  canEdit,
  canSuggest,
  roleAt,
  topRole,
  type BinderNode,
  type Folders,
  type ProjectAccess,
  type ProjectRole,
} from '@shiro/core'
import { computed } from 'vue'
import { useBackend } from '../backend/types'
import { useWorkspaceStore } from '../stores/workspace'

/** What a writer may do with a passage: edit it, suggest new words, comment, or only read. */
export type Can = 'edit' | 'suggest' | 'comment' | 'view'

export function canOf(r: ProjectRole): Can {
  return canEdit(r) ? 'edit' : canSuggest(r) ? 'suggest' : canComment(r) ? 'comment' : 'view'
}

/**
 * The writer's role in the open project (spec section 12): owner for local projects and their
 * own cloud ones, else the role they were invited with, for the book and per chapter.
 */
export function useProjectRole() {
  const cloud = useBackend().cloud ?? null
  const workspace = useWorkspaceStore()
  const access = computed<ProjectAccess>(() => {
    const id = workspace.currentId
    return (id && cloud?.access(id)) || { role: 'owner' }
  })
  /** Where the chapters with a stable id are, from the binder. */
  const folders = computed<Folders>(() => {
    void workspace.version
    const out = new Map<string, string>()
    const walk = (n: BinderNode) => {
      if (n.kind !== 'folder') return
      if (n.folderId) out.set(n.path, n.folderId)
      n.children.forEach(walk)
    }
    const m = workspace.vault?.manuscript
    if (m) walk(m)
    return out
  })
  /** The role at a path in the project, or for the book. */
  const at = (path?: string | null) =>
    path ? roleAt(access.value, path, folders.value) : access.value.role
  return {
    access,
    folders,
    at,
    can: (path?: string | null) => canOf(at(path)),
    /** The most the writer may do anywhere, for menus that act on the whole project. */
    top: computed(() => topRole(access.value)),
    /** Owners and co-authors of the whole book: nothing is held back from them. */
    full: computed(() => canEdit(access.value.role)),
  }
}
