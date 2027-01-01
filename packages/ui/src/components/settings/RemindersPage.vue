<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'
import { useDaysInWords } from '../../composables/useDaysInWords'
import { notificationsAnswered } from '../../native/feed'
import { useRemindersStore } from '../../stores/reminders'
import { useRhythmStore } from '../../stores/rhythm'

// Your writing, on You › Notifications (docs/goals): the writing-time reminder and the midweek line,
// kept on this device (each device sends its own, and nothing about them leaves it), and the quiet
// hours, which also hold system notices back. The notices about the rhythm are on the page itself.
const { t } = useI18n()
const backend = useBackend()
const store = useRemindersStore()
const rhythm = useRhythmStore()
const { words: daysInWords, name, WEEK } = useDaysInWords()
const p = computed(() => store.prefs)
const weekly = computed(() => rhythm.weekly)
/** This device can show a system notice at all. */
const canNotify = computed(() => !!backend.notify || 'Notification' in globalThis)
/** The iPhone's answer to the system's question, once asked. */
const nativeDenied = ref(false)
onMounted(async () => {
  nativeDenied.value = (await backend.native?.notifications.status()) === 'denied'
})
const denied = computed(
  () => nativeDenied.value || (!backend.notify && globalThis.Notification?.permission === 'denied'),
)

async function setWritingTime(on: boolean) {
  if (on && backend.native) {
    nativeDenied.value = !(await backend.native.notifications.ask().catch(() => false))
    notificationsAnswered()
  } else if (on && !backend.notify && globalThis.Notification?.permission === 'default')
    await globalThis.Notification.requestPermission().catch(() => 'denied')
  // A weekly writer with no days picked yet starts on the days the rhythm plans.
  const days =
    on && weekly.value && !p.value.days.length
      ? [1, 3, 5].slice(0, rhythm.rhythm.perWeek)
      : undefined
  store.setPrefs({ writingTime: on, ...(days ? { days } : {}) })
}
function toggleDay(i: number) {
  const set = new Set(p.value.days)
  if (set.has(i)) set.delete(i)
  else set.add(i)
  store.setPrefs({ days: [...set] })
}
</script>

<template>
  <div class="reminders" data-testid="reminders-page">
    <section class="shiro-island">
      <div class="row">
        <div>
          <b>{{ t('rhythm.reminders.writingTime') }}</b>
          <small>{{
            weekly
              ? t('rhythm.reminders.writingTimeWeekly')
              : t('rhythm.reminders.writingTimeDaily')
          }}</small>
        </div>
        <button
          type="button"
          role="switch"
          class="switch"
          data-testid="reminder-switch"
          :disabled="!canNotify"
          :aria-checked="p.writingTime"
          :aria-label="t('rhythm.reminders.writingTime')"
          @click="setWritingTime(!p.writingTime)"
        />
      </div>
      <p v-if="denied" class="note">{{ t('rhythm.reminders.denied') }}</p>
      <template v-if="p.writingTime">
        <div class="row">
          <div>
            <b
              ><label for="reminder-hour">{{ t('rhythm.reminders.hour') }}</label></b
            >
            <small>{{ t('rhythm.reminders.hourHint') }}</small>
          </div>
          <input
            id="reminder-hour"
            type="time"
            class="shiro-input"
            data-testid="reminder-hour"
            :value="p.hour"
            @change="store.setPrefs({ hour: ($event.target as HTMLInputElement).value })"
          />
        </div>
        <div v-if="weekly" class="row">
          <div>
            <b>{{ t('rhythm.reminders.days') }}</b>
            <small>{{ t('rhythm.reminders.daysHint') }}</small>
          </div>
          <div class="days" role="group" :aria-label="t('rhythm.reminders.days')">
            <button
              v-for="i in WEEK"
              :key="i"
              type="button"
              class="day"
              :aria-pressed="p.days.includes(i)"
              :aria-label="name(i, 'long')"
              @click="toggleDay(i)"
            >
              {{ name(i, 'narrow') }}
            </button>
          </div>
        </div>
        <div v-else class="row">
          <div>
            <b>{{ t('rhythm.reminders.days') }}</b>
            <small>{{
              t('rhythm.reminders.onWritingDays', { days: daysInWords(rhythm.rhythm.writingDays) })
            }}</small>
          </div>
          <RouterLink :to="{ name: 'settings', params: { section: 'rhythm' } }" class="action">{{
            t('rhythm.goals.change')
          }}</RouterLink>
        </div>
        <div v-if="weekly" class="row">
          <div>
            <b>{{ t('rhythm.reminders.midweek') }}</b>
            <small>{{ t('rhythm.reminders.midweekHint') }}</small>
          </div>
          <button
            type="button"
            role="switch"
            class="switch"
            :aria-checked="p.midweek"
            :aria-label="t('rhythm.reminders.midweek')"
            @click="store.setPrefs({ midweek: !p.midweek })"
          />
        </div>
      </template>
    </section>

    <section class="shiro-island">
      <div class="row">
        <div>
          <b>{{ t('rhythm.reminders.quiet') }}</b>
          <small>{{ t('rhythm.reminders.quietHint') }}</small>
        </div>
        <span class="field">
          <input
            type="time"
            class="shiro-input"
            :aria-label="t('rhythm.reminders.quietFrom')"
            :value="p.quietFrom"
            @change="store.setPrefs({ quietFrom: ($event.target as HTMLInputElement).value })"
          />
          <span class="small">{{ t('rhythm.reminders.to') }}</span>
          <input
            type="time"
            class="shiro-input"
            :aria-label="t('rhythm.reminders.quietTo')"
            :value="p.quietTo"
            @change="store.setPrefs({ quietTo: ($event.target as HTMLInputElement).value })"
          />
        </span>
      </div>
      <div class="row">
        <div>
          <b>{{ t('rhythm.reminders.turnDown') }}</b>
          <small>{{ t('rhythm.reminders.turnDownHint') }}</small>
        </div>
        <button
          type="button"
          role="switch"
          class="switch"
          :aria-checked="p.turnDown"
          :aria-label="t('rhythm.reminders.turnDown')"
          @click="store.setPrefs({ turnDown: !p.turnDown })"
        />
      </div>
    </section>
  </div>
</template>

<style scoped>
.reminders {
  display: contents;
}
.note {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--warning);
}
.field,
.days {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.day {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  border: 1px solid var(--line-strong);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-body);
  cursor: pointer;
}
.day[aria-pressed='true'] {
  background: var(--ink);
  border-color: var(--ink);
  color: var(--sheet);
}
.small {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
</style>
