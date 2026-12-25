import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import type { ForYouItem } from '../composables/forYou'

// You › Notifications (communications settings, picks 1A 2A 3A 4A 5A 6A 7B 8A 9A 10A): the
// switches for what Shiro shows in the app and as system notices, kept on this device like the
// writing reminders. The letters switch is the account's own (`newsletter`), and the reminders keep
// their store (stores/reminders.ts).

const KEY = 'shiro.notifications'

/** The kinds of For you and In your book items, each with its switch. */
export const PEOPLE_NOTICES = ['tags', 'proposals', 'readers', 'takes'] as const
export type PeopleNotice = (typeof PEOPLE_NOTICES)[number]

/** Which switch lets an item of For you through. */
export const NOTICE_OF: Record<ForYouItem['kind'], PeopleNotice> = {
  mention: 'tags',
  reply: 'tags',
  note: 'tags',
  proposal: 'proposals',
  readers: 'readers',
  take: 'takes',
}

export interface NotificationPrefs {
  people: Record<PeopleNotice, boolean>
  /** What asks something of the writer comes as a system notice while Shiro is in the background. */
  system: boolean
  /** The What's new pile deals itself when something ships. */
  whatsNew: boolean
}

export const DEFAULT_NOTIFICATIONS: NotificationPrefs = {
  people: { tags: true, proposals: true, readers: true, takes: true },
  system: true,
  whatsNew: true,
}

function load(): NotificationPrefs {
  try {
    const raw = JSON.parse(
      globalThis.localStorage?.getItem(KEY) ?? '{}',
    ) as Partial<NotificationPrefs>
    return {
      people: { ...DEFAULT_NOTIFICATIONS.people, ...(raw.people ?? {}) },
      system: typeof raw.system === 'boolean' ? raw.system : DEFAULT_NOTIFICATIONS.system,
      whatsNew: typeof raw.whatsNew === 'boolean' ? raw.whatsNew : DEFAULT_NOTIFICATIONS.whatsNew,
    }
  } catch {
    return structuredClone(DEFAULT_NOTIFICATIONS)
  }
}

export const useNotificationsStore = defineStore('notifications', () => {
  const prefs = ref<NotificationPrefs>(load())
  watch(
    prefs,
    (p) => {
      try {
        globalThis.localStorage?.setItem(KEY, JSON.stringify(p))
      } catch {
        // Storage off: the choices hold for this session.
      }
    },
    { deep: true },
  )

  /** Whether this kind of item reaches For you and In your book. */
  const shows = (kind: ForYouItem['kind']) => prefs.value.people[NOTICE_OF[kind]]

  function setPeople(k: PeopleNotice, on: boolean) {
    prefs.value = { ...prefs.value, people: { ...prefs.value.people, [k]: on } }
  }
  function setSystem(on: boolean) {
    prefs.value = { ...prefs.value, system: on }
  }
  function setWhatsNew(on: boolean) {
    prefs.value = { ...prefs.value, whatsNew: on }
  }

  return { prefs, shows, setPeople, setSystem, setWhatsNew }
})
