<script setup lang="ts">
import { inQuiet } from '@shiro/core'
import { watch } from 'vue'
import { useBackend } from '../../backend/types'
import { useForYouLine } from '../../composables/forYouLine'
import { useForYouStore } from '../../stores/forYou'
import { useNotificationsStore } from '../../stores/notifications'
import { useRemindersStore } from '../../stores/reminders'
import { useWorkspaceStore } from '../../stores/workspace'

// System notices for what is for the writer (You › Notifications, pick 7B): a tag, a reply or a
// proposal that arrives while Shiro is open in the background shows as the computer's own notice,
// the way the writing reminders do. Never while the writer is looking at Shiro (the Inbox's number
// says it), never in the quiet hours, and never for what was already there when the book opened.
// Nothing is sent when Shiro is closed: there is no push.
const backend = useBackend()
const forYou = useForYouStore()
const notifications = useNotificationsStore()
const reminders = useRemindersStore()
const workspace = useWorkspaceStore()
const { line } = useForYouLine()

/** What this window already knew of, by book: only what arrives after is told. */
let known = new Set<string>()
let book: string | null = null

const away = () => typeof document !== 'undefined' && (document.hidden || !document.hasFocus())
const hhmm = (d: Date) =>
  `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

async function tell(title: string, body: string) {
  try {
    if (backend.notify) await backend.notify(title, body)
    else if (globalThis.Notification?.permission === 'granted') new Notification(title, { body })
  } catch {
    // The system refused: the Inbox still has it.
  }
}

watch(
  () => [workspace.currentId, forYou.items.filter((x) => x.part === 'you')] as const,
  ([id, mine]) => {
    if (id !== book) {
      // A book just opened: what is in it now is not news.
      book = id
      known = new Set(mine.map((x) => x.id))
      return
    }
    const fresh = mine.filter((x) => !known.has(x.id) && !forYou.isRead(x.id))
    for (const x of mine) known.add(x.id)
    if (!fresh.length || !notifications.prefs.system || !away()) return
    if (inQuiet(reminders.prefs, hhmm(new Date()))) return
    const title = workspace.current?.title || 'Shiro'
    const first = fresh[0]!
    const quote = first.kind === 'mention' || first.kind === 'reply' ? first.text : ''
    const body = [line(first), quote].filter(Boolean).join('\n')
    void tell(title, fresh.length > 1 ? `${body}\n+${fresh.length - 1}` : body)
  },
  { immediate: true },
)
</script>

<template>
  <span hidden />
</template>
