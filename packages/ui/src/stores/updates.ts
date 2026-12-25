import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { useBackend, type UpdateState } from '../backend/types'
import { saveEverything } from '../composables/saving'
import { keepPlace } from '../updates/place'
import { useUiStore } from './ui'

/** The card waits for this long without a key pressed, so it never lands mid-sentence. */
export const QUIET_BEFORE_CARD_MS = 10_000
/** Refresh and Restart wait this long for what is unsaved or not uploaded, then go ahead. */
export const SAVE_WAIT_MS = 5_000
/**
 * A newer version of the app, and the card that offers it (UpdateCard): on the web a new build
 * is deployed and the page reloads onto it; on the Mac an update is downloaded and installs with
 * a restart, or the next time Shiro quits. Nothing changes until the writer clicks.
 *
 * The card first shows after 10 seconds without typing, so it never lands mid-sentence, and
 * waits for focus mode to end. Once shown it stays: typing does not hide it and it cannot be
 * closed, only Refresh or Restart takes it away. When a part of the app can no longer be
 * loaded, it shows at once. The Mac's "move Shiro to Applications" card stays the same way.
 */
export const useUpdatesStore = defineStore('updates', () => {
  const backend = useBackend()
  const ui = useUiStore()
  const source = backend.updates
  const state = ref<UpdateState>({ status: 'none' })
  const quiet = ref(false)
  /** Refresh or Restart was clicked: what is unsaved is being saved. */
  const applying = ref(false)
  const checking = ref(false)

  let quietTimer: ReturnType<typeof setTimeout> | undefined
  const typed = () => {
    quiet.value = false
    clearTimeout(quietTimer)
    quietTimer = setTimeout(() => (quiet.value = true), QUIET_BEFORE_CARD_MS)
  }
  let started = false
  /** Starts watching, once (App.vue); does nothing where the platform takes no updates. */
  function start() {
    if (started || !source) return
    started = true
    source.watch((s) => {
      state.value = s
    })
    if (typeof document !== 'undefined') document.addEventListener('keydown', typed, true)
    typed()
  }

  const ready = computed(() => (state.value.status === 'ready' ? state.value : null))
  const online = computed(() => backend.cloud?.state.online ?? true)
  /** Something to offer: a version to take, or (Mac) a place the app cannot update from. */
  const due = computed(() => !!ready.value || state.value.status === 'unmovable')
  /** It has shown once for what is due now: from then on it stays, whatever the typing. */
  const shown = ref(false)
  watch(
    () => [due.value, quiet.value, ui.focus] as const,
    ([d, q, f]) => {
      if (!d) shown.value = false
      else if (q && !f) shown.value = true
    },
    { immediate: true, flush: 'sync' },
  )
  /** Whether the card is on screen now. */
  const visible = computed(() => {
    if (applying.value) return true
    if (ready.value?.broken) return true
    // Focus mode keeps the screen empty: the card waits there and comes back after.
    return due.value && shown.value && !ui.focus
  })

  /**
   * Takes the update: every open scene is saved and cloud changes get up to 5 seconds to go up
   * (the button reads "Saving…"), the writer's place is kept, then the page reloads or the app
   * restarts. What did not go up in time is on the device and goes up after.
   */
  async function apply() {
    if (!source || applying.value) return
    applying.value = true
    try {
      await saveEverything().catch(() => false)
      const cloud = backend.cloud
      cloud?.sendNow()
      const end = Date.now() + SAVE_WAIT_MS
      while (cloud?.reachable && cloud.waiting > 0 && Date.now() < end)
        await new Promise((r) => setTimeout(r, 100))
      // A page reload keeps this tab's storage; an app that restarts is a new process.
      keepPlace(document, source.kind === 'restart' ? localStorage : sessionStorage)
      await source.apply()
    } finally {
      // Still here: the reload or the restart did not happen. The card offers it again.
      applying.value = false
    }
  }

  /** Settings, About: looks now. */
  async function check() {
    if (!source || checking.value) return state.value
    checking.value = true
    try {
      state.value = await source.check()
    } finally {
      checking.value = false
    }
    return state.value
  }

  return {
    /** False where this platform takes no updates by itself (phones, dev builds). */
    available: !!source,
    kind: source?.kind ?? 'refresh',
    /** Whether quitting installs a desktop update too (not for the Linux packages). */
    quit: source?.quit ?? true,
    version: source?.version ?? '',
    state,
    ready,
    visible,
    online,
    applying,
    checking,
    start,
    apply,
    check,
  }
})
