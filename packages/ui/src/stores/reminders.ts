import { DEFAULT_REMINDERS, reminderPrefsOf, type ReminderPrefs } from '@shiro/core'
import { defineStore } from 'pinia'
import { ref, watch } from 'vue'

// You › Reminders (docs/goals): the writing-time reminder and the midweek line, kept on this device
// only (each device schedules its own, and nothing about them leaves it), and a switch for each of
// the notices Shiro says in the app about the writer's rhythm.

const KEY = 'shiro.reminders'

/** The notices about the rhythm, each with its switch. */
export const RHYTHM_NOTICES = ['wordGoal', 'milestones', 'records', 'deadline', 'breaks'] as const
export type RhythmNotice = (typeof RHYTHM_NOTICES)[number]

/** What the reminders remember between launches. */
interface State {
  /** Reminders already sent, as "YYYY-MM-DD:kind", the last few. */
  sent: string[]
  /** The day of the last reminder sent, until it is known whether a session followed. */
  waiting: string | null
  /** Reminders in a row with no session after them. */
  ignored: number
  /** The reminder offer was made (once). */
  offered: boolean
  /** The week whose record was last told, by its first day. */
  recordWeek: string | null
  /** The week a deadline at risk was last told, by book. */
  deadlineWeek: Record<string, string>
}

interface Saved {
  prefs?: Partial<ReminderPrefs>
  notices?: Partial<Record<RhythmNotice, boolean>>
  state?: Partial<State>
}

function load(): Saved {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '{}') as Saved
  } catch {
    return {}
  }
}

export const useRemindersStore = defineStore('reminders', () => {
  const saved = load()
  const prefs = ref<ReminderPrefs>(reminderPrefsOf({ ...DEFAULT_REMINDERS, ...saved.prefs }))
  const notices = ref<Record<RhythmNotice, boolean>>({
    wordGoal: true,
    milestones: true,
    records: true,
    deadline: true,
    breaks: true,
    ...saved.notices,
  })
  const state = ref<State>({
    sent: [],
    waiting: null,
    ignored: 0,
    offered: false,
    recordWeek: null,
    deadlineWeek: {},
    ...saved.state,
  })

  watch(
    [prefs, notices, state],
    () => {
      try {
        globalThis.localStorage?.setItem(
          KEY,
          JSON.stringify({ prefs: prefs.value, notices: notices.value, state: state.value }),
        )
      } catch {
        // Storage full or off: the reminders hold for this session.
      }
    },
    { deep: true },
  )

  function setPrefs(patch: Partial<ReminderPrefs>) {
    prefs.value = reminderPrefsOf({ ...prefs.value, ...patch })
  }
  function setNotice(k: RhythmNotice, on: boolean) {
    notices.value = { ...notices.value, [k]: on }
  }

  return { prefs, notices, state, setPrefs, setNotice }
})
