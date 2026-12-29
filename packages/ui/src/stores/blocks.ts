import type { BlockedPerson, BlockWho } from '@shiro/core'
import { defineStore } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue'
import { useBackend } from '../backend/types'
import { useWorkspaceStore } from './workspace'

/** What the writer is asked before someone is blocked, and what runs once they are. */
export interface BlockAsk {
  /** The person, as the writer sees them where they meet them. */
  name: string
  who: BlockWho
  after?: () => unknown
}

/** The server's answers the writer can act on; anything else says to try again. */
const REFUSALS = ['self', 'email', 'official', 'too_many', 'review']

/**
 * The people this account blocked (Settings › Privacy). Shiro Cloud keeps them out: their
 * invitations, emails and gallery items never arrive. What is left to this app is the books the
 * writer and a blocked person are both in, where `member` names them: presence, comments and For
 * you hide them by it (commentWriters.ts, presence.ts, forYou.ts).
 */
export const useBlocksStore = defineStore('blocks', () => {
  const cloud = useBackend().cloud ?? null
  const workspace = useWorkspaceStore()
  const accountId = computed(() => cloud?.state.account?.id ?? null)

  const list = shallowRef<BlockedPerson[]>([])
  const failed = ref(false)

  async function load() {
    const id = accountId.value
    if (!cloud || !id) return
    try {
      const read = await cloud.api.blocks()
      if (accountId.value !== id) return
      list.value = Array.isArray(read) ? read : []
      failed.value = false
    } catch {
      // Offline, or an older server: what was read before stays.
      if (accountId.value === id) failed.value = true
    }
  }
  // Read again with each cloud project opened: a blocked person may be in it since the last time.
  watch(
    [
      accountId,
      () => (workspace.current?.storage === 'cloud' ? (workspace.currentId ?? null) : null),
    ],
    ([id, project], [before]) => {
      if (id !== before) list.value = []
      if (id && (id !== before || project)) void load()
    },
    { immediate: true },
  )

  /** The blocked people's ids in the books the writer shares with them. */
  const members = computed(() => new Set(list.value.flatMap((b) => b.member ?? [])))
  const isMember = (id: string) => members.value.has(id)

  async function block(who: BlockWho) {
    const made = await cloud!.api.block(who)
    list.value = [made, ...list.value.filter((b) => b.id !== made.id)]
    return made
  }
  async function unblock(id: string) {
    await cloud!.api.unblock(id)
    list.value = list.value.filter((b) => b.id !== id)
  }

  /** The `blocking.errors` key for a failed block. */
  const errorKey = (e: unknown) => {
    const code = (e as { code?: string }).code ?? ''
    return `blocking.errors.${REFUSALS.includes(code) ? code : 'failed'}`
  }

  /** Asked from anywhere, answered in one dialog (components/shell/BlockDialog.vue). */
  const asking = shallowRef<BlockAsk | null>(null)
  function ask(a: BlockAsk) {
    asking.value = a
  }

  return { list, failed, load, members, isMember, block, unblock, errorKey, asking, ask }
})
