<script setup lang="ts">
import { ALWAYS_SENT, type EmailGroup } from '@shiro/core'
import { Lock } from 'lucide-vue-next'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useBackend } from '../../backend/types'
import { notificationsAnswered } from '../../native/feed'
import { useAccountStore } from '../../stores/account'
import {
  PEOPLE_NOTICES,
  useNotificationsStore,
  type PeopleNotice,
} from '../../stores/notifications'
import { useOnboardingStore } from '../../stores/onboarding'
import { RHYTHM_NOTICES, useRemindersStore, type RhythmNotice } from '../../stores/reminders'
import { useRhythmStore } from '../../stores/rhythm'
import RemindersPage from './RemindersPage.vue'

// You › Notifications (communications settings, picks 1A 2A 3A 4A 5A 6A 7B 8A 9A 10A): everything
// Shiro tells the writer, by what it is about, each part saying how it reaches them. The letters
// (welcome series and weekly letter) by email, under one switch, with the one other email that can
// be turned off; co-authors and readers in Shiro, and as system notices while Shiro is in the
// background; the writing reminders of this device; Shiro's own notices in the app; and, so a no
// is understood, the emails about the account that always come (@shiro/core `EMAIL_KINDS`).
const { t } = useI18n()
const router = useRouter()
const backend = useBackend()
const account = useAccountStore()
const notifications = useNotificationsStore()
const onboarding = useOnboardingStore()
const reminders = useRemindersStore()
const rhythm = useRhythmStore()

const me = computed(() => account.account)
const letters = computed(() => me.value?.newsletter ?? 'off')
const prefs = computed(() => notifications.prefs)

/** This device can show a system notice at all, and the writer has not blocked it. */
const canNotify = computed(() => !!backend.notify || 'Notification' in globalThis)
/**
 * The iPhone's answer to the system's question: until it is asked, system notices show off there,
 * and turning them on asks it (push from Shiro Cloud then comes, native/feed.ts `usePush`).
 */
const nativeStatus = ref<'granted' | 'denied' | 'unasked' | null>(null)
onMounted(async () => {
  nativeStatus.value = (await backend.native?.notifications.status()) ?? null
})
const denied = computed(
  () =>
    nativeStatus.value === 'denied' ||
    (!backend.notify && globalThis.Notification?.permission === 'denied'),
)
/** System notices on, as the switch shows them: on an iPhone, only once allowed there too. */
const systemOn = computed(
  () =>
    prefs.value.system && canNotify.value && (!backend.native || nativeStatus.value === 'granted'),
)
async function setSystem(on: boolean) {
  if (on && backend.native) {
    const ok = await backend.native.notifications.ask().catch(() => false)
    nativeStatus.value = ok ? 'granted' : 'denied'
    notificationsAnswered()
    notifications.setSystem(ok)
    return
  }
  if (on && !backend.notify && globalThis.Notification?.permission === 'default')
    await globalThis.Notification.requestPermission().catch(() => 'denied')
  notifications.setSystem(on)
}

const people = (k: PeopleNotice) => t(`settings.notifications.people.${k}`)
const peopleHint = (k: PeopleNotice) => t(`settings.notifications.peopleHints.${k}`)
const shownNotices = computed(() => RHYTHM_NOTICES.filter((k) => k !== 'wordGoal' || rhythm.weekly))
const noticeLabel = (k: RhythmNotice) => t(`rhythm.reminders.notices.${k}`)
const group = (g: EmailGroup) => t(`settings.notifications.always.${g}`)
// Who bills and sends receipts elsewhere is not for a store's app to name.
const groupHint = (g: EmailGroup) =>
  t(`settings.notifications.alwaysHints.${g === 'plan' && backend.store ? 'planStore' : g}`)
const toProfile = () => router.replace({ name: 'settings', params: { section: 'profile' } })
</script>

<template>
  <p class="intro">{{ t('settings.notifications.intro') }}</p>
  <div class="shiro-islands" data-testid="notifications-page">
    <!-- Letters from Shiro, by email: the welcome series and the weekly letter, one switch. -->
    <section class="shiro-island">
      <h3 class="t-section-title">
        {{ t('settings.notifications.letters') }}
        <span class="how">{{ t('settings.notifications.byEmail') }}</span>
      </h3>
      <template v-if="me">
        <div class="row">
          <div>
            <b>{{ t('settings.notifications.lettersRow') }}</b>
            <small>{{
              letters === 'pending'
                ? t('settings.account.newsletterPending')
                : t('settings.notifications.lettersHint')
            }}</small>
          </div>
          <button
            type="button"
            role="switch"
            class="switch"
            data-testid="letters-switch"
            :aria-checked="letters !== 'off'"
            :aria-label="t('settings.notifications.lettersRow')"
            @click="account.update({ newsletter: letters === 'off' })"
          />
        </div>
        <div class="row">
          <div>
            <b>{{ t('settings.notifications.credits') }}</b>
            <small>{{ t('settings.notifications.creditsHint') }}</small>
          </div>
          <button
            type="button"
            role="switch"
            class="switch"
            data-testid="credits-mail-switch"
            :aria-checked="me.creditsMail !== 'off'"
            :aria-label="t('settings.notifications.credits')"
            @click="account.update({ creditsMail: me.creditsMail === 'off' })"
          />
        </div>
      </template>
      <div v-else class="row">
        <div>
          <b>{{ t('settings.notifications.lettersRow') }}</b>
          <small>{{ t('settings.notifications.signedOut') }}</small>
        </div>
        <button type="button" class="action outline" @click="toProfile">
          {{ t('settings.who.signIn') }}
        </button>
      </div>
    </section>

    <!-- Co-authors and readers, in Shiro: what reaches For you and In your book. -->
    <section class="shiro-island">
      <h3 class="t-section-title">
        {{ t('settings.notifications.peopleTitle') }}
        <span class="how">{{ t('settings.notifications.inShiro') }}</span>
      </h3>
      <div v-for="k in PEOPLE_NOTICES" :key="k" class="row">
        <div>
          <b>{{ people(k) }}</b>
          <small>{{ peopleHint(k) }}</small>
        </div>
        <button
          type="button"
          role="switch"
          class="switch"
          :data-testid="`people-${k}`"
          :aria-checked="prefs.people[k]"
          :aria-label="people(k)"
          @click="notifications.setPeople(k, !prefs.people[k])"
        />
      </div>
      <div class="row">
        <div>
          <b>{{ t('settings.notifications.system') }}</b>
          <small>{{ t('settings.notifications.systemHint') }}</small>
        </div>
        <button
          type="button"
          role="switch"
          class="switch"
          data-testid="system-notices"
          :disabled="!canNotify"
          :aria-checked="systemOn"
          :aria-label="t('settings.notifications.system')"
          @click="setSystem(!systemOn)"
        />
      </div>
      <p v-if="denied && prefs.system" class="note">{{ t('rhythm.reminders.denied') }}</p>
    </section>

    <!-- Your writing, on this computer: the reminders, and the quiet hours. -->
    <section class="shiro-island">
      <h3 class="t-section-title">
        {{ t('settings.notifications.writing') }}
        <span class="how">{{ t('settings.notifications.onDevice') }}</span>
      </h3>
      <RemindersPage />
    </section>

    <!-- Shiro's own notices, in Shiro: tips, What's new, the rhythm's notices. -->
    <section class="shiro-island">
      <h3 class="t-section-title">
        {{ t('settings.notifications.shiro') }}
        <span class="how">{{ t('settings.notifications.inShiro') }}</span>
      </h3>
      <div class="row">
        <div>
          <b>{{ t('settings.start.tips') }}</b>
          <small>{{ t('settings.start.tipsHint') }}</small>
        </div>
        <button
          type="button"
          role="switch"
          class="switch"
          data-testid="tips-switch"
          :aria-checked="!onboarding.tipsOff"
          :aria-label="t('settings.start.tips')"
          @click="onboarding.setTipsOff(!onboarding.tipsOff)"
        />
      </div>
      <div class="row">
        <div>
          <b>{{ t('settings.notifications.whatsNew') }}</b>
          <small>{{ t('settings.notifications.whatsNewHint') }}</small>
        </div>
        <button
          type="button"
          role="switch"
          class="switch"
          data-testid="whats-new-switch"
          :aria-checked="prefs.whatsNew"
          :aria-label="t('settings.notifications.whatsNew')"
          @click="notifications.setWhatsNew(!prefs.whatsNew)"
        />
      </div>
      <div v-for="k in shownNotices" :key="k" class="row">
        <div>
          <b>{{ noticeLabel(k) }}</b>
        </div>
        <button
          type="button"
          role="switch"
          class="switch"
          :data-testid="`notice-${k}`"
          :aria-checked="reminders.notices[k]"
          :aria-label="noticeLabel(k)"
          @click="reminders.setNotice(k, !reminders.notices[k])"
        />
      </div>
    </section>

    <!-- The emails that always come, so a no to the letters is understood. -->
    <section v-if="me" class="shiro-island" data-testid="always-sent">
      <h3 class="t-section-title">
        {{ t('settings.notifications.account') }}
        <span class="how">{{ t('settings.notifications.alwaysSent') }}</span>
      </h3>
      <div v-for="g in ALWAYS_SENT" :key="g" class="row">
        <div>
          <b>{{ group(g) }}</b>
          <small>{{ groupHint(g) }}</small>
        </div>
        <span class="lock">
          <Lock :size="12" :stroke-width="2" aria-hidden="true" />
          {{ t('settings.notifications.alwaysSentShort') }}
        </span>
      </div>
    </section>
  </div>
</template>

<style scoped>
.intro {
  margin: -12px 0 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.how {
  margin-left: 6px;
  font-weight: 400;
  letter-spacing: 0;
  text-transform: none;
  color: var(--ink-faint);
}
.how::before {
  content: '· ';
}
.lock {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: none;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  white-space: nowrap;
}
.note {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--warning);
}
</style>
