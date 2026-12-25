import {
  DEFAULT_RHYTHM,
  MAX_BREAK_DAYS,
  breakOn,
  daysApart,
  firstDayOf,
  localDay,
  rhythmOf,
  rhythmToAccount,
  shiftDay,
  writingDaysFromBooks,
  type Break,
  type Rhythm,
} from '@shiro/core'
import { defineStore } from 'pinia'
import { computed, inject, ref, watch } from 'vue'
import { BackendKey } from '../backend/types'

// How the writer counts their writing (docs/goals/README.md): daily or weekly, writing days,
// sessions a week, a minimum, forgiving a slip, breaks. The writer's, not a book's: kept on this
// device and, signed in, on the account, so every device counts the same way.

const KEY = 'shiro.rhythm'

interface Saved {
  rhythm?: Record<string, string | number | boolean>
}

function load(): Saved {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '{}') as Saved
  } catch {
    return {}
  }
}

export const useRhythmStore = defineStore('rhythm', () => {
  const saved = load()
  /** The rhythm as set; null until the writer chose one, or it was worked out from their books. */
  const stored = ref<Rhythm | null>(saved.rhythm ? rhythmOf(saved.rhythm) : null)
  const firstDay = firstDayOf(globalThis.navigator?.language)
  /** The rhythm every count reads, with the week starting where the writer lives. */
  const rhythm = computed<Rhythm>(() => ({ ...(stored.value ?? DEFAULT_RHYTHM), firstDay }))
  const weekly = computed(() => rhythm.value.mode === 'weekly')
  /** Writing freely: no run, no week to hold, no reminders; only the words written. */
  const free = computed(() => rhythm.value.mode === 'free')

  const cloud = inject(BackendKey, null)?.cloud ?? null
  let pushTimer: ReturnType<typeof setTimeout> | undefined
  let pushing = 0
  let applying = false

  function keep(r: Rhythm) {
    try {
      globalThis.localStorage?.setItem(KEY, JSON.stringify({ rhythm: rhythmToAccount(r) }))
    } catch {
      // Storage full or off: the rhythm holds for this session.
    }
  }

  function push(r: Rhythm) {
    if (!cloud?.signedIn || applying) return
    clearTimeout(pushTimer)
    pushTimer = setTimeout(() => {
      pushing++
      void cloud
        .updateAccount({ rhythm: rhythmToAccount(r) })
        .catch(() => {})
        .finally(() => pushing--)
    }, 800)
  }

  /** Changes the rhythm: what is not given stays. */
  function set(patch: Partial<Rhythm>) {
    // The first day of the week is the device's, never stored: rhythmOf leaves it out.
    const next = rhythmOf({ ...rhythm.value, ...patch })
    stored.value = next
    keep(next)
    push(next)
  }

  if (cloud)
    watch(
      () => cloud.state.account?.rhythm,
      (theirs) => {
        if (pushing) return
        if (!theirs) {
          // An account that has none yet takes this device's.
          if (stored.value && cloud.signedIn) push(stored.value)
          return
        }
        const r = rhythmOf(theirs)
        applying = true
        stored.value = r
        keep(r)
        applying = false
      },
      { immediate: true },
    )

  /**
   * A writer from before the rhythm: daily, so a run they are proud of carries on, with the writing
   * days their books had (most recently opened first). Done once; never over a rhythm set.
   */
  function migrate(books: (number[] | undefined)[]) {
    if (stored.value || cloud?.state.account?.rhythm) return
    const writingDays = writingDaysFromBooks(books)
    set({ mode: 'daily', ...(writingDays ? { writingDays } : {}) })
  }

  /** The break running today, if any. */
  const currentBreak = computed<Break | undefined>(() => breakOn(rhythm.value, localDay()))

  /** Takes a break from today to `to` (at most 90 days), ending any break that runs today. */
  function startBreak(to: string) {
    const today = localDay()
    const last = shiftDay(today, MAX_BREAK_DAYS - 1)
    const end = to < today ? today : daysApart(today, to) >= MAX_BREAK_DAYS ? last : to
    const kept = rhythm.value.breaks.filter((b) => b.to < today)
    set({ breaks: [...kept, { from: today, to: end }] })
  }

  /** Ends the break running today: it stops yesterday, or goes if it started today. */
  function endBreak() {
    const today = localDay()
    const breaks = rhythm.value.breaks.flatMap((b) => {
      if (!(b.from <= today && today <= b.to)) return [b]
      return b.from < today ? [{ from: b.from, to: shiftDay(today, -1) }] : []
    })
    set({ breaks })
  }

  return {
    rhythm,
    weekly,
    free,
    chosen: computed(() => stored.value !== null),
    set,
    migrate,
    currentBreak,
    startBreak,
    endBreak,
  }
})
