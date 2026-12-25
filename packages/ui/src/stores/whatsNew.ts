import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { useBackend } from '../backend/types'
import { PRODUCT_UPDATES } from '../whatsNew/updates'
import { arrivedSince, freshSince, laterSeen, PILE } from '../whatsNew/fresh'
import { useAttentionStore } from './attention'
import { useNotificationsStore } from './notifications'
import { useOnboardingStore } from './onboarding'
import { QUIET_BEFORE_CARD_MS, useUpdatesStore } from './updates'
import { useUiStore } from './ui'

const KEY = 'shiro.whatsNew'

function load(): string | null {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? 'null') as { seen?: unknown }
    return typeof v?.seen === 'string' ? v.seen : null
  } catch {
    return null
  }
}

/**
 * What's new (whatsNew/updates.ts): the pile of the five newest entries, dealt in the bottom left
 * corner once per release, with New on the ones this writer has not been shown.
 *
 * "Seen" is the newest entry shown, kept on this device and, once signed in, on the account, so a
 * writer with a laptop and the web sees the pile on one of them; the later of the two wins. It
 * moves to the newest entry as soon as the pile is on screen, whether or not anything is clicked.
 *
 * The pile waits for the first run to be behind, 10 seconds without typing, focus mode to end and
 * the update card to be gone: a new version is said before what is in it. A writer who just went
 * through the first run, or whose account is from the newest entry's day or later, has nothing to
 * catch up on, and the in-memory build (dev, tests) deals nothing by itself.
 */
export const useWhatsNewStore = defineStore('whatsNew', () => {
  const backend = useBackend()
  const ui = useUiStore()
  const onboarding = useOnboardingStore()
  const notifications = useNotificationsStore()
  const updates = useUpdatesStore()
  const attention = useAttentionStore()
  const cloud = backend.cloud ?? null

  const seen = ref<string | null>(load())
  /** The pile is dealt: by itself for what is new, or from the avatar menu's What's new. */
  const dealt = ref(false)
  /** The entries that wear New on the pile now dealt, fixed when it was dealt. */
  const marked = ref<string[]>([])
  /** The card on top: 0 is the newest. */
  const at = ref(0)
  const quiet = ref(false)

  const fresh = computed(() => freshSince(seen.value))
  const pile = computed(() => PRODUCT_UPDATES.slice(0, PILE))

  watch(seen, (s) => {
    try {
      globalThis.localStorage?.setItem(KEY, JSON.stringify({ seen: s }))
    } catch {
      // Storage blocked: the pile may come up again next time.
    }
  })

  let pushing = 0
  async function push() {
    const s = seen.value
    if (!cloud?.signedIn || !s) return
    pushing++
    try {
      await cloud.updateAccount({ whatsNewSeen: s })
    } catch {
      // Offline: the next sign-in sends it.
    } finally {
      pushing--
    }
  }
  if (cloud)
    watch(
      () => cloud.state.account,
      (account) => {
        if (!account || pushing) return
        const theirs = account.whatsNewSeen ?? null
        const later = laterSeen(seen.value, theirs)
        if (later !== seen.value) seen.value = later
        if (later && later !== theirs) void push()
      },
      { immediate: true },
    )

  /** The writer has been shown everything up to the newest entry. */
  function markSeen() {
    const newest = PRODUCT_UPDATES[0]?.id ?? null
    if (!newest || laterSeen(seen.value, newest) === seen.value) return
    seen.value = newest
    void push()
  }

  /** The writer opened the pile from the avatar menu: it shows whatever else is up. */
  const asked = ref(false)

  /** Deals the pile from the top. `marking`: the entries that wear New. */
  function deal(marking: string[] = [], byHand = false) {
    if (!pile.value.length) return
    asked.value = byHand
    marked.value = marking
    at.value = 0
    dealt.value = true
    markSeen()
  }
  /** The avatar menu's What's new: the pile again, New only on what was not shown yet. */
  function open() {
    deal(
      fresh.value.map((u) => u.id),
      true,
    )
  }
  function next() {
    if (at.value < pile.value.length - 1) at.value++
    else close()
  }
  function close() {
    dealt.value = false
  }

  let timer: ReturnType<typeof setTimeout> | undefined
  const typed = () => {
    quiet.value = false
    clearTimeout(timer)
    timer = setTimeout(() => (quiet.value = true), QUIET_BEFORE_CARD_MS)
  }
  // A writer who answers the first run here has just arrived: everything so far is old news.
  watch(
    () => onboarding.needed,
    (needed, was) => {
      if (was && !needed) markSeen()
    },
  )

  let started = false
  /** Starts watching for a moment to deal what is new, once (WhatsNewPile). */
  function start() {
    if (started) return
    started = true
    if (typeof document !== 'undefined') document.addEventListener('keydown', typed, true)
    typed()
    watch(
      () =>
        onboarding.guided &&
        // You › Notifications can stop the pile dealing itself; the avatar menu still opens it.
        notifications.prefs.whatsNew &&
        fresh.value.length > 0 &&
        quiet.value &&
        !ui.focus &&
        !updates.visible &&
        // Unasked: never beside another card, nor in an opening that already had one.
        !attention.spoke &&
        !attention.quiet('tip', 'whats-new') &&
        !dealt.value,
      (due) => {
        if (!due) return
        // No news for someone who just arrived.
        if (arrivedSince(cloud?.state.account?.createdAt)) markSeen()
        else deal(fresh.value.map((u) => u.id))
      },
      { immediate: true },
    )
  }

  /** On screen: dealt, and nothing else has the corner or the writer's attention. */
  const visible = computed(
    () =>
      dealt.value &&
      !ui.focus &&
      !updates.visible &&
      (asked.value || !attention.quiet('tip', 'whats-new')),
  )

  return { seen, fresh, pile, marked, at, dealt, visible, start, open, deal, next, close, markSeen }
})
