import {
  continueAt,
  courseEdition,
  coursePictures,
  currencyFor,
  formatMoney,
  parseCourseListing,
  WATCHED_AT,
  type CourseEdition,
  type CourseFile,
  type CourseListing,
  type CoursePack,
  type CourseProgress,
  type Currency,
} from '@shiro/core'
import { defineStore } from 'pinia'
import { computed, onScopeDispose, reactive, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../backend/types'
import { useAiStore } from './ai'
import { useCheckoutStore, type Paid } from './checkout'

const read = <T>(key: string, fallback: T): T => {
  try {
    const v = localStorage.getItem(key)
    return v ? (JSON.parse(v) as T) : fallback
  } catch {
    return fallback
  }
}
const write = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Storage full or blocked: the list lasts this session.
  }
}

/**
 * Shiro Courses (docs/courses.md): every live course, held or not, with where the writer stopped.
 * Nothing is asked of Cloud before sign-in. The list is kept per account on this device, so Home
 * shows the courses offline; the lessons themselves stream and need a connection.
 */
export const useCoursesStore = defineStore('courses', () => {
  const backend = useBackend()
  const cloud = backend.cloud ?? null
  const { locale } = useI18n({ useScope: 'global' })
  const accountId = computed(() => cloud?.state.account?.id ?? null)
  const keptKey = (id: string) => `shiro.courses.${id}`

  const list = shallowRef<CourseListing[]>([])
  const state = ref<'idle' | 'loading' | 'ready' | 'offline'>('idle')
  let asking = false
  let lastAsked = 0

  watch(
    accountId,
    (id) => {
      list.value = id
        ? read<unknown[]>(keptKey(id), [])
            .map(parseCourseListing)
            .filter((l): l is CourseListing => !!l)
        : []
      state.value = id ? 'loading' : 'idle'
      if (id) void refresh()
    },
    { immediate: true },
  )

  /** Reads every course and keeps the list on this device. */
  async function refresh() {
    const id = accountId.value
    if (!cloud || !id || asking) return
    asking = true
    lastAsked = Date.now()
    try {
      const { courses } = await cloud.api.myCourses()
      if (accountId.value !== id) return
      const got = courses.map(parseCourseListing).filter((l): l is CourseListing => !!l)
      // Progress saved meanwhile on this device wins until Cloud has it too.
      list.value = got.map((l) => {
        const mine = list.value.find((x) => x.course.id === l.course.id)?.progress
        return mine && (!l.progress || mine.updatedAt > l.progress.updatedAt)
          ? { ...l, progress: mine }
          : l
      })
      write(keptKey(id), list.value)
      state.value = 'ready'
    } catch {
      if (accountId.value === id && state.value !== 'ready') state.value = 'offline'
    } finally {
      asking = false
    }
  }

  // Read again when the connection comes back, and when the app returns after a while: a course
  // bought in the browser, or unlocked by a deck added elsewhere, shows without a restart.
  const AGAIN_AFTER = 5 * 60_000
  const onOnline = () => void refresh()
  const onVisible = () => {
    if (document.visibilityState === 'visible' && Date.now() - lastAsked > AGAIN_AFTER)
      void refresh()
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('online', onOnline)
    document.addEventListener('visibilitychange', onVisible)
    onScopeDispose(() => {
      window.removeEventListener('online', onOnline)
      document.removeEventListener('visibilitychange', onVisible)
    })
  }

  const listing = (id: string) => list.value.find((l) => l.course.id === id) ?? null
  /** The courses the writer holds: what Home shows. */
  const held = computed(() => list.value.filter((l) => l.held))
  const edition = (c: CoursePack): CourseEdition => courseEdition(c, locale.value)
  /** The course that comes with a deck, by the deck's course id. */
  const forDeck = (deckCourse: string | undefined) => (deckCourse ? listing(deckCourse) : null)

  // ---------------------------------------------------------------------------- pictures

  /** Object URLs of the posters, by sha256: asked once, kept for the session. */
  const urls = reactive<Record<string, string>>({})
  const pending = new Set<string>()
  function url(sha: CourseFile | undefined): string | null {
    if (!sha) return null
    if (!urls[sha] && !pending.has(sha) && cloud && accountId.value) {
      pending.add(sha)
      void cloud.api
        .courseFile(sha)
        .then((data) => {
          const bytes = data as Uint8Array<ArrayBuffer>
          // An SVG poster only shows with its type; photos are sniffed by the browser.
          const svg = new TextDecoder().decode(bytes.subarray(0, 256)).includes('<svg')
          urls[sha] = URL.createObjectURL(
            new Blob([bytes], svg ? { type: 'image/svg+xml' } : undefined),
          )
        })
        .catch(() => pending.delete(sha))
    }
    return urls[sha] ?? null
  }
  /** Asks for every picture a course shows before any video. */
  const warm = (c: CoursePack) => coursePictures(c).forEach(url)

  /** A short-lived address a lesson or trailer streams from; null offline or not allowed. */
  async function streamUrl(sha: CourseFile): Promise<string | null> {
    if (!cloud || !accountId.value) return null
    try {
      return (await cloud.api.courseStream(sha)).url
    } catch {
      return null
    }
  }

  // ---------------------------------------------------------------------------- progress

  function setProgress(id: string, p: CourseProgress) {
    list.value = list.value.map((l) => (l.course.id === id ? { ...l, progress: p } : l))
    if (accountId.value) write(keptKey(accountId.value), list.value)
  }

  /**
   * Keeps where the writer is in a lesson: here at once, in Cloud every few seconds of watching
   * and when the lesson stops, so it follows them to their other devices.
   */
  let sendTimer: ReturnType<typeof setTimeout> | null = null
  let toSend: { id: string; lesson: string; at: number; done: boolean } | null = null
  function mark(id: string, lesson: string, at: number, duration: number, now = false) {
    const l = listing(id)
    if (!l?.held) return
    const was = l.progress?.lessons ?? {}
    const done = !!was[lesson]?.done || (duration > 0 && at >= duration * WATCHED_AT)
    setProgress(id, {
      lessons: { ...was, [lesson]: { at: Math.round(at), done } },
      last: lesson,
      updatedAt: new Date().toISOString(),
    })
    toSend = { id, lesson, at, done }
    if (sendTimer) clearTimeout(sendTimer)
    sendTimer = setTimeout(() => void send(), now ? 0 : 5000)
  }
  async function send() {
    sendTimer = null
    const s = toSend
    toSend = null
    if (!s || !cloud || !accountId.value) return
    try {
      const { progress } = await cloud.api.saveCourseProgress(s.id, s.lesson, s.at, s.done)
      setProgress(s.id, progress)
    } catch {
      // Offline: kept on this device, sent with the next lesson watched.
    }
  }
  const flush = () => {
    if (sendTimer) {
      clearTimeout(sendTimer)
      void send()
    }
  }

  /** Where to continue a course, in the writer's edition. */
  const next = (l: CourseListing) => continueAt(edition(l.course), l.progress)

  // ---------------------------------------------------------------------------- buying

  const currency = computed<Currency>(
    () =>
      useAiStore().billing?.currency ??
      currencyFor(typeof navigator === 'undefined' ? locale.value : navigator.language),
  )
  /** What a course costs, or nothing: a phone app from a store shows no price (decision B6). */
  const priceOf = (l: CourseListing) =>
    l.prices && !backend.store
      ? formatMoney(l.prices[currency.value], currency.value, locale.value)
      : ''
  /** Sent to checkout this time: when the window comes back, the list is read again. */
  const checkingOut = ref<string | null>(null)
  /** Opens checkout and waits for the course to be held; `then` is the thank you's one action. */
  async function buy(id: string, then?: Paid['action']): Promise<'opened' | 'failed'> {
    if (!cloud || !accountId.value || backend.store) return 'failed'
    // In a browser, the tab is taken during the click: after the request it would be blocked.
    const pay = useCheckoutStore()
    const at = pay.reserve()
    try {
      const { url: to } = await cloud.api.checkoutCourse(id, currency.value)
      checkingOut.value = id
      const listing = () => list.value.find((l) => l.course.id === id)
      const name = (() => {
        const l = listing()
        return l ? edition(l.course).title : ''
      })()
      pay.start(
        {
          kind: 'course',
          name,
          url: to,
          check: async () => {
            await refresh()
            if (!listing()?.held) return null
            checkingOut.value = null
            return { kind: 'course', name, action: then }
          },
        },
        at,
      )
      return 'opened'
    } catch {
      at.drop()
      return 'failed'
    }
  }
  if (typeof window !== 'undefined') {
    const back = () => {
      if (checkingOut.value && document.visibilityState === 'visible') {
        checkingOut.value = null
        void refresh()
      }
    }
    document.addEventListener('visibilitychange', back)
    window.addEventListener('focus', back)
    onScopeDispose(() => {
      document.removeEventListener('visibilitychange', back)
      window.removeEventListener('focus', back)
    })
  }

  return {
    list,
    held,
    state,
    signedIn: computed(() => !!accountId.value),
    store: !!backend.store,
    /** The iPhone and iPad app: Shiro Cloud lists only the courses that open there. */
    appStore: !!backend.appStore,
    refresh,
    listing,
    forDeck,
    edition,
    url,
    warm,
    streamUrl,
    mark,
    flush,
    next,
    priceOf,
    buy,
  }
})
