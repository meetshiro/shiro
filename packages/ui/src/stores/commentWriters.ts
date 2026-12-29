import type { Comment, CommentReply } from '@shiro/core'
import { defineStore } from 'pinia'
import { computed, watch } from 'vue'
import { useBackend } from '../backend/types'
import { useBlocksStore } from './blocks'
import { useCommentsStore } from './comments'
import { usePresenceStore } from './presence'

const same = (name: string) => name.trim().toLowerCase()

/**
 * Which member of the open cloud project wrote a comment or a reply, to block them from it and to
 * hide what someone blocked says there. A comment only holds the name it was signed with, which its
 * writer chooses and may take from somebody else, so what Shiro Cloud noted in the text comes first.
 * The name counts only where nothing was noted (from before the cloud), and one member goes by it.
 */
export const useCommentWritersStore = defineStore('commentWriters', () => {
  const cloud = useBackend().cloud ?? null
  const comments = useCommentsStore()
  const presence = usePresenceStore()
  const blocks = useBlocksStore()

  const me = computed(() => cloud?.state.account ?? null)
  /** The writer of each comment and reply, by the text: `id`, and `id@at` for a reply. */
  const noted = computed(() => {
    void comments.list
    const id = presence.project
    return (id && cloud ? cloud.commentMembers(id) : null) ?? new Map<string, string>()
  })
  const others = computed(
    () =>
      [...noted.value.values()].some((id) => id !== me.value?.id) ||
      comments.list.some(
        (c) =>
          c.source === 'writer' &&
          [c, ...(c.replies ?? [])].some((x) => same(x.author) !== same(me.value?.name ?? '')),
      ),
  )
  // The names members go by now: read when somebody else wrote here, or somebody is blocked.
  watch(
    [() => presence.project, others, () => blocks.members],
    ([id, some, blocked]) => {
      if (id && (some || blocked.size)) presence.loadPeople()
    },
    { immediate: true },
  )

  /** The member who wrote a comment or a reply: never this writer, null when not known. */
  function memberOf(c: Comment, r?: CommentReply): string | null {
    if (!presence.project || (r ? !!r.shiro : c.source === 'review')) return null
    const by = noted.value.get(r ? `${c.id}@${r.at}` : c.id)
    if (by) return by === me.value?.id ? null : by
    const name = same((r ?? c).author)
    if (!name || name === same(me.value?.name ?? '')) return null
    const named = [...presence.people].filter(([, p]) => same(p.name) === name).map(([id]) => id)
    return named.length === 1 && named[0] !== me.value?.id ? named[0]! : null
  }

  /**
   * Who may be blocked from a thread, each by the name they go by in the project: the one they
   * signed with may be another member's. Someone who left it since is not there to block.
   */
  function blockable(c: Comment): { member: string; name: string }[] {
    const ids = [memberOf(c), ...(c.replies ?? []).map((r) => memberOf(c, r))]
    return [...new Set(ids)].flatMap((id) => {
      const who = id && !blocks.isMember(id) ? presence.people.get(id) : null
      return who ? [{ member: id!, name: who.name }] : []
    })
  }

  /** Whether someone the writer blocked wrote it. */
  function hides(c: Comment, r?: CommentReply): boolean {
    if (!blocks.members.size) return false
    const by = memberOf(c, r)
    return !!by && blocks.isMember(by)
  }

  /** Whether a name in the open project is a blocked person's, and nobody else's there. */
  function hidesName(name: string): boolean {
    if (!blocks.members.size) return false
    const named = [...presence.people].filter(([, p]) => same(p.name) === same(name))
    return named.length > 0 && named.every(([id]) => blocks.isMember(id))
  }

  /** The comments without what a blocked person wrote, for what tells the writer of news. */
  const seen = computed(() =>
    blocks.members.size
      ? comments.list
          .filter((c) => !hides(c))
          .map((c) =>
            c.replies?.some((r) => hides(c, r))
              ? { ...c, replies: c.replies.filter((r) => !hides(c, r)) }
              : c,
          )
      : comments.list,
  )

  return { memberOf, blockable, hides, hidesName, seen }
})
