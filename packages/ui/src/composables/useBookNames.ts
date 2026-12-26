import { bookNames, bookOf, type BookNames } from '@shiro/core'
import { computed } from 'vue'
import { useWorkspaceStore } from '../stores/workspace'

/**
 * What the open book calls its chapters and scenes (Settings › Book › Names, `bookNames` in core):
 * the writer's words, else what the book is. Kept up to date as its settings change.
 */
export function useBookNames() {
  const workspace = useWorkspaceStore()
  return computed<Pick<BookNames, 'chapter' | 'scene'>>(() => {
    void workspace.version
    const v = workspace.vault
    return v ? bookNames(v.project, v.series) : { chapter: 'chapter', scene: 'scene' }
  })
}

/**
 * Whether the open book is fiction (`bookOf` in core), kept up to date. The interface calls the
 * book's body "the story" in fiction and "the main text" outside it.
 */
export function useFiction() {
  const workspace = useWorkspaceStore()
  return computed(() => {
    void workspace.version
    const v = workspace.vault
    return v ? bookOf(v.project, v.series).fiction : true
  })
}

/**
 * What the open book's length is counted in: a Japanese book, written without spaces, has
 * characters. With no book open (Home), characters when one of the writer's books is Japanese, or
 * when there is none yet.
 */
export function useCountUnit() {
  const workspace = useWorkspaceStore()
  return computed<'words' | 'characters'>(() => {
    void workspace.version
    const v = workspace.vault
    const japanese = v
      ? v.project.language === 'ja'
      : !workspace.projects.length || workspace.projects.some((p) => p.language === 'ja')
    return japanese ? 'characters' : 'words'
  })
}
