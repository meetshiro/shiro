import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { useBackend } from '../backend/types'
import { agentBrand } from '../components/write/agentBrand'
import { opScene } from '../composables/changeOps'
import { forYou, type ForYouItem } from '../composables/forYou'
import { useProjectRole } from '../composables/useProjectRole'
import { useAgentsStore } from './agents'
import { useAlternativesStore } from './alternatives'
import { useCommentWritersStore } from './commentWriters'
import { useNotificationsStore } from './notifications'
import { useOnboardingStore } from './onboarding'
import { useWorkspaceStore } from './workspace'

const KEY = 'shiro.forYou.'
/** Nothing older is listed: a month of what was said. */
const WINDOW_MS = 30 * 86_400_000

interface Kept {
  /** Items marked read, by id. */
  read: Record<string, 1>
  /** When a tag in a note was first seen here: notes do not say when a line was written. */
  first: Record<string, string>
}

/**
 * The Inbox's For you tab (composables/forYou.ts): what asks something of this writer in the open
 * book, and below it what happened there. The rail's Inbox counts only the first part, unread.
 * What was read is kept per device and book; what was acted on leaves the list by itself.
 */
export const useForYouStore = defineStore('forYou', () => {
  const workspace = useWorkspaceStore()
  const writers = useCommentWritersStore()
  const agents = useAgentsStore()
  const alts = useAlternativesStore()
  const onboarding = useOnboardingStore()
  const notifications = useNotificationsStore()
  const role = useProjectRole()
  const cloud = useBackend().cloud ?? null

  /** The names this writer goes by: their account's and their profile's. */
  const me = computed(() =>
    [cloud?.state.account?.name, onboarding.answers?.name].filter(
      (n): n is string => typeof n === 'string' && !!n.trim(),
    ),
  )
  /** The name a new comment or a tag is signed with. */
  const myName = computed(() => me.value[0] ?? '')

  const kept = ref<Kept>({ read: {}, first: {} })
  function read(id: string | null): Kept {
    if (!id) return { read: {}, first: {} }
    try {
      const k = JSON.parse(localStorage.getItem(KEY + id) ?? 'null') as Kept | null
      if (k && typeof k.read === 'object' && typeof k.first === 'object') return k
    } catch {
      /* private window or bad data */
    }
    return { read: {}, first: {} }
  }
  function write() {
    const id = workspace.currentId
    if (!id) return
    try {
      localStorage.setItem(KEY + id, JSON.stringify(kept.value))
    } catch {
      /* not kept across launches then */
    }
  }
  watch(
    () => workspace.currentId,
    (id) => (kept.value = read(id)),
    { immediate: true },
  )

  /** Every note's text and every card's description (the Board shows a scene by it). */
  const notes = computed(() => {
    void workspace.version
    const v = workspace.vault
    if (!v) return []
    const now = new Date().toISOString()
    const out: { id: string; text: string; at: string }[] = []
    for (const n of v.documents()) {
      const text =
        n.kind === 'note'
          ? v.bodyOf(n.id)
          : typeof n.meta.synopsis === 'string'
            ? n.meta.synopsis
            : ''
      if (text.includes('@')) out.push({ id: n.id, text, at: kept.value.first[n.id] ?? now })
    }
    return out
  })

  const items = computed<ForYouItem[]>(() => {
    void workspace.version
    if (!workspace.vault) return []
    const since = new Date(Date.now() - WINDOW_MS).toISOString()
    const takes = Object.entries(alts.lists).flatMap(([scene, list]) =>
      list
        .filter((a) => a.origin === 'agent' && !a.inBook)
        .map((a) => ({ id: a.id, scene, name: a.name, by: a.by ?? '', at: a.at })),
    )
    // You › Notifications: a kind the writer turned off is not listed, nor counted.
    return forYou({
      me: me.value,
      // Nothing a blocked person said asks for the writer.
      comments: writers.seen,
      proposals: role.full.value
        ? agents.proposals
            .filter((p) => p.change.opState.includes('waiting') && !writers.hidesName(p.client))
            .map((p) => ({
              id: p.change.id,
              client: p.client,
              at: p.at,
              title: p.change.title,
              doc: p.change.ops.map(opScene).find(Boolean) ?? null,
              agent: p.change.source === 'agent' || agentBrand(p.client).tone !== 'other',
            }))
        : [],
      takes,
      notes: notes.value,
      isAgent: (name) => agentBrand(name).tone !== 'other',
      since,
    }).filter((x) => notifications.shows(x.kind))
  })
  // A tag in a note is dated when this device first sees it.
  watch(notes, (list) => {
    const first = { ...kept.value.first }
    let changed = false
    for (const n of list)
      if (!first[n.id]) {
        first[n.id] = new Date().toISOString()
        changed = true
      }
    if (changed) {
      kept.value = { ...kept.value, first }
      write()
    }
  })

  const isRead = (id: string) => !!kept.value.read[id]
  const unread = computed(() => items.value.filter((x) => x.part === 'you' && !isRead(x.id)))
  /** The number on the rail's Inbox: only what asks something of the writer. */
  const count = computed(() => unread.value.length)

  function markRead(ids: string[]) {
    const read = { ...kept.value.read }
    for (const id of ids) read[id] = 1
    // Only what is still listed is kept, so the record does not grow for ever.
    const live = new Set(items.value.map((x) => x.id))
    for (const id of Object.keys(read)) if (!live.has(id)) delete read[id]
    kept.value = { ...kept.value, read }
    write()
  }
  const markAllRead = () => markRead(items.value.map((x) => x.id))

  return { me, myName, items, count, isRead, markRead, markAllRead }
})
