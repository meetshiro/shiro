import {
  isBookmarked,
  moveBookmark,
  resolveBookmarks,
  toggleBookmark,
  type Bookmark,
} from '@shiro/core'
import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { useWorkspaceStore } from './workspace'

/**
 * The open project's bookmarks: scenes, notes, chapters, folders of notes, entries, sources and
 * Media boards starred from Write, Board, Notes and World, listed beside Notes, in the World index
 * and on Cmd+K.
 */
export const useBookmarksStore = defineStore('bookmarks', () => {
  const workspace = useWorkspaceStore()
  const list = ref<Bookmark[]>([])

  async function load() {
    list.value = (await workspace.vault?.readBookmarks()) ?? []
  }
  // The vault moves stars itself when folders are renamed or moved and scenes merged, and reads
  // the file again when it changes outside Shiro; it keeps the list in memory, so this is cheap.
  watch(
    () => [workspace.vault, workspace.version, workspace.externalChange],
    () => void load(),
    { immediate: true },
  )

  /** Those that still point at something, in the writer's order. */
  const items = computed(() => {
    void workspace.version
    void workspace.worldVersion
    const v = workspace.vault
    return v ? resolveBookmarks(list.value, v, workspace.world) : []
  })

  const has = (b: Bookmark) => isBookmarked(list.value, b)
  async function toggle(b: Bookmark) {
    const v = workspace.vault
    if (!v) return
    list.value = toggleBookmark(list.value, b)
    await v.saveBookmarks(list.value)
  }
  async function move(b: Bookmark, target: Bookmark, place: 'before' | 'after') {
    const v = workspace.vault
    const next = moveBookmark(list.value, b, target, place)
    if (!v || next === list.value) return
    list.value = next
    await v.saveBookmarks(next)
  }

  return { list, items, load, has, toggle, move }
})
