<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { givenSamples, openSample, type SampleId } from '../../onboarding/samples'
import { useOnboardingStore, type WriterLevel } from '../../stores/onboarding'

// Settings › Getting started: the first run's answers, changed later (docs/onboarding). How much
// the writer has written (for Shiro's emails), tips and tours, and a fresh copy of a sample.
// Language and AI on or off keep their own pages (Language, Privacy) and are only pointed to here.
const { t } = useI18n()
const onboarding = useOnboardingStore()
const router = useRouter()
const LEVELS: WriterLevel[] = ['first', 'some', 'pro']
/** The samples the first run gave, whatever AI is now. */
const samples = computed(() => givenSamples(onboarding.answers))

async function sample(id: SampleId) {
  const made = await openSample(id)
  if (made) void router.push({ name: 'lens', params: { projectId: made, lens: 'write' } })
}
function replayTours() {
  onboarding.resetTours()
}
const toNotifications = () =>
  router.replace({ name: 'settings', params: { section: 'notifications' } })
</script>

<template>
  <p class="intro">{{ t('settings.start.intro') }}</p>
  <div class="shiro-islands">
    <section class="shiro-island">
      <div class="row">
        <div>
          <b>{{ t('settings.start.level') }}</b>
          <small>{{ t('settings.start.levelHint') }}</small>
        </div>
        <div class="shiro-segmented" role="radiogroup" :aria-label="t('settings.start.level')">
          <button
            v-for="l in LEVELS"
            :key="l"
            type="button"
            role="radio"
            :aria-checked="onboarding.level === l"
            :class="{ on: onboarding.level === l }"
            @click="onboarding.answer({ level: l })"
          >
            {{ t(`settings.start.levels.${l}`) }}
          </button>
        </div>
      </div>
    </section>

    <section class="shiro-island">
      <div class="row">
        <div>
          <b>{{ t('settings.start.tips') }}</b>
          <small>{{ t('settings.start.tipsHint') }}</small>
        </div>
        <!-- The switch is on You › Notifications, with Shiro's other notices. -->
        <button type="button" class="action" @click="toNotifications">
          {{ t('settings.sections.notifications') }}
        </button>
      </div>
      <div class="row">
        <div>
          <b>{{ t('settings.start.tours') }}</b>
          <small>{{ t('settings.start.toursHint') }}</small>
        </div>
        <button
          type="button"
          class="action"
          :disabled="!onboarding.toured.length"
          @click="replayTours"
        >
          {{ t('settings.start.replay') }}
        </button>
      </div>
      <div class="row">
        <div>
          <b>{{ t('settings.start.checklist') }}</b>
          <small>{{ t('settings.start.checklistHint') }}</small>
        </div>
        <button
          type="button"
          role="switch"
          class="switch"
          data-testid="checklist-switch"
          :aria-checked="!onboarding.checklistHidden"
          :aria-label="t('settings.start.checklist')"
          @click="onboarding.hideChecklist(!onboarding.checklistHidden)"
        />
      </div>
    </section>

    <section class="shiro-island">
      <div v-for="s in samples" :key="s" class="row">
        <div>
          <b>{{ t(`settings.start.samples.${s}`) }}</b>
          <small>{{ t(`settings.start.samples.${s}Hint`) }}</small>
        </div>
        <button type="button" class="action" :data-testid="`open-sample-${s}`" @click="sample(s)">
          {{ t('settings.start.openCopy') }}
        </button>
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
</style>
