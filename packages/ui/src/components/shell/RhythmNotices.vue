<script setup lang="ts">
import {
  IGNORED_BEFORE_ASKING,
  counts,
  forecast,
  localDay,
  ownWords,
  planReminders,
  shiftDay,
  weekOf,
  type PlannedReminder,
} from '@shiro/core'
import { onBeforeUnmount, onMounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useBackend } from '../../backend/types'
import { useAttentionStore } from '../../stores/attention'
import { useNoticesStore } from '../../stores/notices'
import { useRemindersStore } from '../../stores/reminders'
import { useRhythmStore } from '../../stores/rhythm'
import { useWorkspaceStore } from '../../stores/workspace'
import { useWriterStore } from '../../stores/writer'

// The writer's rhythm, said (docs/goals, "Reminders and notices"): the writing-time reminder and
// the midweek line as system notices while Shiro runs, and the notices in the app (the day's word
// goal in a weekly rhythm, book milestones, records, a deadline at risk, the reminder offer, and
// turning the reminders down when they go unanswered). Draws nothing itself.
const { t, d } = useI18n()
const router = useRouter()
const backend = useBackend()
const notices = useNoticesStore()
const attention = useAttentionStore()
const reminders = useRemindersStore()
const rhythm = useRhythmStore()
const workspace = useWorkspaceStore()
const writer = useWriterStore()

const hm = (x = new Date()) =>
  `${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`
const toReminders = () => router.push({ name: 'settings', params: { section: 'notifications' } })

// ---------------------------------------------------------------- reminders

const LINES = ['a', 'b', 'c', 'd', 'e', 'f'] as const
/** A line from the kind's pool, never the one sent last. */
function lineFor(kind: PlannedReminder['kind'], where: string) {
  const last = reminders.state.sent.at(-1)?.split(':')[2]
  const pool = LINES.filter((l) => l !== last)
  const pick = pool[Math.floor(Math.random() * pool.length)] ?? 'a'
  const n = rhythm.rhythm.perWeek - writer.run.week.sessions
  return { pick, text: t(`rhythm.remind.${kind}.${pick}`, { where, n }, n) }
}

/** Where the writer stopped, for the reminder: the scene, else the book. */
function where() {
  const p = writer.items[0]
  return p?.activity.summary?.last?.scene || p?.summary.title || t('rhythm.remind.yourBook')
}

async function send(r: PlannedReminder) {
  const { pick, text } = lineFor(r.kind, where())
  const s = reminders.state
  s.sent = [...s.sent, `${r.day}:${r.kind}:${pick}`].slice(-30)
  s.waiting = r.day
  try {
    if (backend.notify) await backend.notify('Shiro', text)
    else if (globalThis.Notification?.permission === 'granted')
      new Notification('Shiro', { body: text })
  } catch {
    // The system refused: nothing more to do until the next one.
  }
}

/** Whether a reminder went unanswered, once its day is over or a session came after it. */
function settle() {
  const s = reminders.state
  if (!s.waiting) return
  const today = localDay()
  if (counts(writer.days[s.waiting], rhythm.rhythm)) {
    s.ignored = 0
    s.waiting = null
  } else if (s.waiting < today) {
    s.ignored++
    s.waiting = null
  }
  if (s.ignored >= IGNORED_BEFORE_ASKING && reminders.prefs.turnDown) {
    s.ignored = 0
    notices.say({
      text: t('rhythm.notice.turnDown'),
      sticky: true,
      key: 'rhythm-turn-down',
      action: { label: t('rhythm.notice.turnDownAction'), run: () => void toReminders() },
    })
  }
}

/** Sends what is due: a reminder whose minute came in the last ten minutes, once. */
function tick() {
  if (writer.loading) return
  settle()
  const now = new Date()
  const today = localDay(now)
  const plan = planReminders(
    reminders.prefs,
    rhythm.rhythm,
    writer.days,
    today,
    hm(new Date(now.getTime() - 10 * 60_000)),
    1,
  )
  for (const r of plan) {
    if (r.day !== today || r.time > hm(now)) continue
    if (reminders.state.sent.some((x) => x.startsWith(`${r.day}:${r.kind}`))) continue
    // The phone showed it itself at its minute (scheduled below): only its answer is kept here.
    if (native) {
      const s = reminders.state
      s.sent = [
        ...s.sent,
        `${r.day}:${r.kind}:${scheduled.get(`${r.day}:${r.kind}`) ?? 'a'}`,
      ].slice(-30)
      s.waiting = r.day
    } else void send(r)
  }
}

// ---------------------------------------------------------------- on the iPhone

// The iPhone app is asleep at the writer's hour: the reminders of the week to come are scheduled
// on the phone, each with its line, and again whenever the day's writing or the choices change. A
// day that already counts has none, so reaching the goal takes today's away.
const native = backend.native
/** The line each scheduled reminder got, by day and kind, for the count of unanswered ones. */
const scheduled = new Map<string, string>()
if (native)
  watch(
    () =>
      writer.loading
        ? null
        : JSON.stringify([reminders.prefs, rhythm.rhythm, writer.days[localDay()] ?? null]),
    (now) => {
      if (now === null) return
      const plan = planReminders(reminders.prefs, rhythm.rhythm, writer.days, localDay(), hm(), 7)
      scheduled.clear()
      const list = plan.map((r) => {
        const { pick, text } = lineFor(r.kind, where())
        scheduled.set(`${r.day}:${r.kind}`, pick)
        return {
          id: `${r.day}:${r.kind}`,
          title: 'Shiro',
          body: text,
          day: r.day,
          time: r.time,
          link: 'shiro://open?to=%2F',
        }
      })
      void native.notifications.remind(list).catch(() => undefined)
    },
    { immediate: true },
  )
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  tick()
  timer = setInterval(tick, 30_000)
})
onBeforeUnmount(() => clearInterval(timer))

// ---------------------------------------------------------------- notices

const SHARES: Record<number, string> = { 0.25: 'quarter', 0.5: 'half', 0.75: 'threeQuarters' }
watch(
  () => workspace.goalReached,
  () => {
    if (!rhythm.weekly || !reminders.notices.wordGoal) return
    notices.say({ text: t('rhythm.notice.wordGoal', { n: workspace.dailyGoal }), key: 'word-goal' })
  },
)
watch(
  () => workspace.bookMark,
  (m) => {
    if (!m || m.share === 1 || !reminders.notices.milestones) return
    notices.say({ text: t(`rhythm.notice.share.${SHARES[m.share]}`), key: 'book-share' })
  },
)

/** Once a week, after it: the week just gone, if it was the best for a while. */
function record() {
  if (!reminders.notices.records) return
  const r = rhythm.rhythm
  const last = shiftDay(weekOf(localDay(), r.firstDay), -7)
  if (reminders.state.recordWeek === last) return
  reminders.state.recordWeek = last
  const totals = new Map<string, number>()
  for (const [k, s] of Object.entries(writer.days)) {
    const w = weekOf(k, r.firstDay)
    totals.set(w, (totals.get(w) ?? 0) + ownWords(s))
  }
  const words = totals.get(last) ?? 0
  if (!words) return
  // The latest earlier week that did as well; a record needs a month at least since then.
  const before = [...totals]
    .filter(([w, n]) => w < last && n >= words)
    .map(([w]) => w)
    .sort()
    .at(-1)
  if (!before || before > shiftDay(last, -28)) return
  notices.say({
    text: t('rhythm.notice.record', {
      month: d(new Date(`${before}T12:00:00`), { month: 'long' }),
    }),
    ms: 9000,
    level: 'moment',
  })
}

/** Once a week a book: a deadline the pace now misses by a week or more. */
function deadlines() {
  if (!reminders.notices.deadline) return
  const r = rhythm.rhythm
  const today = localDay()
  const week = weekOf(today, r.firstDay)
  for (const p of writer.items) {
    const g = p.activity.goals
    if (!g.target || !g.deadline || g.deadline < today) continue
    if (reminders.state.deadlineWeek[p.summary.id] === week) continue
    const f = forecast(g, p.summary.words, p.activity.days, today, r)
    if (f?.ahead === null || f?.ahead === undefined || f.ahead > -7) continue
    reminders.state.deadlineWeek = { ...reminders.state.deadlineWeek, [p.summary.id]: week }
    const late = -f.ahead
    const weekly = r.mode === 'weekly'
    notices.say({
      text: t(
        weekly ? 'rhythm.notice.lateWeekly' : 'rhythm.notice.lateDaily',
        { title: p.summary.title, n: late },
        late,
      ),
      sticky: true,
      key: `deadline-${p.summary.id}`,
      level: 'needed',
      action: {
        label:
          weekly && r.perWeek < 7 ? t('rhythm.notice.addSession') : t('rhythm.notice.moveDate'),
        run: () => {
          if (weekly && r.perWeek < 7) rhythm.set({ perWeek: r.perWeek + 1 })
          else
            void router.push({
              name: 'lens',
              params: { projectId: p.summary.id, lens: 'publish' },
              query: { section: 'goals' },
            })
        },
      },
    })
  }
}

/** Once: on the second day that counts or later, a reminder at the writer's hour is offered. */
function offer() {
  const s = reminders.state
  if (s.offered || reminders.prefs.writingTime) return
  if (!backend.notify && !('Notification' in globalThis)) return
  const counted = Object.values(writer.days).filter((x) => counts(x, rhythm.rhythm)).length
  if (counted < 2) return
  // An unasked card: not beside another, nor in an opening that already had one. It is offered
  // again the next day that counts.
  if (attention.spoke || attention.quiet('tip')) return
  s.offered = true
  // On the tip's card, painted with an evening bell: what the reminder does, when it comes, and
  // where to change it. Asked once: No thanks leaves it there, the page still has it.
  notices.say({
    text: t('rhythm.notice.hour.title'),
    sticky: true,
    key: 'reminder-offer',
    look: 'tip',
    level: 'tip',
    colour: 'ochre',
    eyebrow: t('rhythm.notice.hour.place'),
    action: { label: t('rhythm.notice.hour.act'), run: () => void toReminders() },
    tip: {
      scene: 'hour',
      place: t('rhythm.notice.hour.place'),
      body: [[{ text: t('rhythm.notice.hour.body') }], [{ text: t('rhythm.notice.hour.after') }]],
      off: { label: t('rhythm.notice.hour.later'), run: () => {} },
    },
  })
}

watch(
  () => writer.loading,
  (busy) => {
    if (busy) return
    record()
    deadlines()
  },
  { immediate: true },
)
// The offer comes as today starts to count while the writer works, never on opening Shiro: the
// moment a reminder would have been about.
watch(
  () => counts(writer.days[localDay()], rhythm.rhythm),
  (now, was) => {
    if (now && !was && !writer.loading && workspace.vault) offer()
  },
)
</script>

<template>
  <span hidden />
</template>
