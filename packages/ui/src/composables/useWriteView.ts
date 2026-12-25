import { useMediaQuery } from '@vueuse/core'
import { computed, onBeforeUnmount, watch } from 'vue'
import type { BinderNode } from '@shiro/core'
import { useRoute, useRouter, type LocationQuery, type LocationQueryRaw } from 'vue-router'
import { useUiStore } from '../stores/ui'
import { useWorkspaceStore } from '../stores/workspace'

// How Write opens the manuscript: the whole book as one text (the continuous view), or one scene at
// a time. The writer chooses in Settings › Editor, and a book can choose for itself in Publish ›
// Project › Writing (kept in its `project.json`, so co-writers share it). Write itself has no switch
// between the two.
//
// Write's URL carries the text in view as `scope`: `book` or `collection:<id>` for several scenes as
// one text, `scene` for one scene on its own whatever the setting. A link to a scene with no `scope`
// follows the setting. A chapter (`chapter:<id>`) shows the chapter's page, its scenes as cards or a
// list (ChapterPage.vue), as a World folder shows its entries.

export const WRITE_VIEWS = ['book', 'scene'] as const
export type WriteView = (typeof WRITE_VIEWS)[number]

/** Several scenes as one text in Write: a chapter, a collection or the whole book. */
export type TextScope = 'book' | `chapter:${string}` | `collection:${string}`

export const isWriteView = (v: unknown): v is WriteView =>
  typeof v === 'string' && (WRITE_VIEWS as readonly string[]).includes(v)

/** A view saved before the chapter view went: the chapter reads as the whole book. */
const viewOf = (v: unknown): WriteView | null =>
  v === 'chapter' ? 'book' : isWriteView(v) ? v : null

export function textScopeOf(s: unknown): TextScope | null {
  return typeof s === 'string' &&
    (s === 'book' || s.startsWith('chapter:') || s.startsWith('collection:'))
    ? (s as TextScope)
    : null
}

/** The `scope` that shows one scene on its own, whatever the setting. */
export const ALONE = 'scene'

export function useWriteView() {
  const ui = useUiStore()
  const workspace = useWorkspaceStore()

  /** The book's own choice; null follows the writer's. */
  const book = computed<WriteView | null>(() => {
    void workspace.version
    return viewOf(workspace.vault?.project.writeView)
  })
  /** The writer's choice, for every book that has none of its own. */
  const mine = computed<WriteView>(() => viewOf(ui.editor.view) ?? 'scene')
  // A phone opens on the scene you left, one scene at a time (picked 2026-11-16, 2A): the whole book
  // as one text is too long a page to find your place in on a small screen.
  const phone = useMediaQuery('(max-width: 699px)')
  /** How Write shows this book. */
  const view = computed<WriteView>(() => (phone.value ? 'scene' : (book.value ?? mine.value)))

  async function setBook(v: WriteView | null) {
    const vault = workspace.vault
    if (!vault) return
    await vault.saveProject({ writeView: v ?? undefined })
    workspace.touch()
  }

  /**
   * The text the setting shows a scene in, or null for the scene alone: notes, and every scene in
   * the scene view, are shown alone.
   */
  function scopeFor(sceneId: string | null | undefined): TextScope | null {
    void workspace.version
    const v = workspace.vault
    if (!v || view.value === 'scene') return null
    const id = sceneId ?? v.scenes()[0]?.id
    const node = id ? v.node(id) : undefined
    if (node && node.kind !== 'scene') return null
    return v.scenes().length ? 'book' : null
  }

  /**
   * Shows a scene as Write shows scenes: the setting decides, except in a tab of one scene on its
   * own, which stays so.
   */
  function follow(query: LocationQuery, id: string): LocationQueryRaw {
    const { scope, ...rest } = query
    return { ...rest, scene: id, ...(scope === ALONE ? { scope } : {}) }
  }
  /** Shows a scene on its own, whatever the setting. */
  function alone(query: LocationQuery, id: string): LocationQueryRaw {
    const { scope: _scope, ...rest } = query
    void _scope
    return { ...rest, scene: id, ...(view.value === 'scene' ? {} : { scope: ALONE }) }
  }

  return { view, book, mine, setBook, scopeFor, follow, alone }
}

/**
 * Applies the setting to Write: a link to a scene with no `scope` opens in the text the setting
 * shows it in. Called once, by the project view, after the desk's tabs (so the rail can first
 * send Write back to its last tab).
 */
export function useWriteViewHost() {
  const workspace = useWorkspaceStore()
  const route = useRoute()
  const router = useRouter()
  const wv = useWriteView()

  /**
   * For the address of a chapter that is gone: null, to drop it. Undefined for anything else,
   * a chapter that is there included: its address shows its page (ChapterPage.vue).
   */
  function chapterOf(scope: unknown): null | undefined {
    if (typeof scope !== 'string' || !scope.startsWith('chapter:')) return undefined
    const v = workspace.vault
    if (!v) return null
    return v.node(scope.slice('chapter:'.length))?.kind === 'folder' ? undefined : null
  }
  /** A gone chapter's address, as the address of the scene in it, if any, else of nothing. */
  function fromChapter(q: LocationQuery, first: string | null): LocationQueryRaw {
    const { scope: _scope, ...rest } = q
    void _scope
    const scene = first ?? (typeof q.scene === 'string' ? q.scene : undefined)
    const query = { ...rest, ...(scene ? { scene } : {}) }
    const scope = wv.scopeFor(scene)
    return scope ? { ...query, scope } : query
  }

  const inWrite = (to: {
    name?: unknown
    params: Record<string, unknown>
    query: Record<string, unknown>
  }) =>
    to.name === 'lens' &&
    to.params.lens === 'write' &&
    to.params.projectId === workspace.currentId &&
    // A blank tab shows no text.
    to.query.blank === undefined

  const off = router.beforeEach((to) => {
    if (!inWrite(to)) return
    // A chapter opens at its first scene, as the setting shows scenes (once the book is read).
    const chapter = chapterOf(to.query.scope)
    if (chapter !== undefined) {
      if (!workspace.vault) return
      return {
        name: 'lens',
        params: to.params,
        query: fromChapter(to.query, chapter),
        hash: to.hash,
      }
    }
    if (to.query.scope !== undefined) return
    const scope = wv.scopeFor(typeof to.query.scene === 'string' ? to.query.scene : null)
    if (!scope) return
    return { name: 'lens', params: to.params, query: { ...to.query, scope }, hash: to.hash }
  })
  onBeforeUnmount(off)

  // When the book opens, Write may show before the book is read, and the setting can change while
  // Write is open (Settings over the book): apply it once the book is there.
  watch(
    () =>
      [
        inWrite(route) &&
          (route.query.scope === undefined || chapterOf(route.query.scope) !== undefined),
        workspace.vault,
        wv.view.value,
        route.query.scene,
      ] as const,
    ([bare, vault, , scene]) => {
      if (!bare || !vault) return
      const chapter = chapterOf(route.query.scope)
      if (chapter !== undefined) {
        void router.replace({ query: fromChapter(route.query, chapter) })
        return
      }
      const scope = wv.scopeFor(typeof scene === 'string' ? scene : null)
      if (scope) void router.replace({ query: { ...route.query, scope } })
    },
    { immediate: true },
  )

  // A chapter's id is its folder's path: renamed, moved, or renumbered with Shiro's names
  // ("Chapter 3"), its page follows it to its new address instead of closing.
  let shown: BinderNode | null = null
  watch(
    () => [route.query.scope, workspace.version, workspace.vault] as const,
    ([scope, , v]) => {
      if (!v || !inWrite(route) || typeof scope !== 'string' || !scope.startsWith('chapter:')) {
        shown = null
        return
      }
      const n = v.node(scope.slice('chapter:'.length))
      if (n?.kind === 'folder') shown = n
      else if (shown && v.node(shown.id) === shown)
        void router.replace({ query: { ...route.query, scope: `chapter:${shown.id}` } })
    },
    { immediate: true },
  )
}
