import { stashAdd, stashRemove, type StashItem } from '@shiro/core'
import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { useWorkspaceStore } from './workspace'

/**
 * The open project's stash: passages cut from the text to keep for later, newest first, in
 * `.shiro/stash.json`. Read again when the project changes or its files change outside Shiro.
 */
export const useStashStore = defineStore('stash', () => {
  const workspace = useWorkspaceStore()
  const list = ref<StashItem[]>([])

  async function load() {
    list.value = (await workspace.vault?.readStash()) ?? []
  }
  watch(
    () => [workspace.vault, workspace.externalChange],
    () => void load(),
    { immediate: true },
  )

  /** Keeps a passage, read from the file first so another window's cuts are not lost. */
  async function add(text: string, from?: string | null) {
    const v = workspace.vault
    if (!v) return
    const title = from ? v.node(from)?.title : undefined
    list.value = stashAdd(await v.readStash(), {
      text,
      ...(from ? { from } : {}),
      ...(title ? { title } : {}),
    })
    await v.saveStash(list.value)
  }

  async function remove(id: string) {
    const v = workspace.vault
    if (!v) return
    list.value = stashRemove(await v.readStash(), id)
    await v.saveStash(list.value)
  }

  return { list, load, add, remove }
})
