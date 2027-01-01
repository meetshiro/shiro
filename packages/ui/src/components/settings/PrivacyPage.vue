<script setup lang="ts">
import { langOf, type ProjectSummary } from '@shiro/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useBackend } from '../../backend/types'
import { LEGAL_PAGES } from '../../legal'
import { CRASH_CHOICES, crashReports, setCrashChoice } from '../../crash/reports'
import { useAccountStore } from '../../stores/account'
import { setSpotlight, spotlightOn } from '../../native/feed'
import AiSwitch from './AiSwitch.vue'
import BlockedPeople from './BlockedPeople.vue'

// Settings › Privacy: what stays on this device and what leaves it, with the switches that decide.
const props = defineProps<{ project: ProjectSummary | null }>()
const { t, locale } = useI18n()
const router = useRouter()
const backend = useBackend()
const account = useAccountStore()

const desktop = backend.kind === 'desktop'
/** iPhone search (the iPhone and iPad app): the books' scenes and characters, on this device. */
const spotlight = ref(spotlightOn())
function toggleSpotlight() {
  spotlight.value = !spotlight.value
  setSpotlight(spotlight.value, backend.native)
}
const facts = computed(() => [
  ...(desktop ? ['local', 'noServer'] : []),
  // Shiro Cloud counts words and AI use for an account: without one, nothing is counted.
  account.account ? 'counts' : 'noTelemetry',
  'noTraining',
])

const legal = computed(() => LEGAL_PAGES[langOf(locale.value)])
/** In the desktop and phone shells a link opens the system browser, not the app's own window. */
function openLegal(e: MouseEvent) {
  if (!backend.openExternal) return
  e.preventDefault()
  backend.openExternal((e.currentTarget as HTMLAnchorElement).href)
}

function openReport() {
  if (!props.project) return
  void router.push({
    name: 'lens',
    params: { projectId: props.project.id, lens: 'publish' },
    query: { section: 'aiReport' },
  })
}
</script>

<template>
  <p class="intro">{{ t('settings.privacy.intro') }}</p>
  <div class="shiro-islands">
    <section class="shiro-island">
      <ul class="facts">
        <li v-for="f in facts" :key="f">
          {{ t(`settings.privacy.facts.${f}`) }}
        </li>
      </ul>
    </section>

    <section class="shiro-island">
      <AiSwitch />
      <div v-if="desktop && backend.cloud" class="row">
        <div>
          <b>{{ t('settings.account.offline') }}</b>
          <small>{{ t('settings.account.offlineHint') }}</small>
        </div>
        <button
          type="button"
          role="switch"
          class="switch"
          :aria-checked="account.offlineMode"
          :aria-label="t('settings.account.offline')"
          @click="account.setOfflineMode(!account.offlineMode)"
        />
      </div>
      <div v-if="backend.native" class="row">
        <div>
          <b>{{ t('settings.privacy.spotlight') }}</b>
          <small>{{ t('settings.privacy.spotlightHint') }}</small>
        </div>
        <button
          type="button"
          role="switch"
          class="switch"
          data-testid="privacy-spotlight"
          :aria-checked="spotlight"
          :aria-label="t('settings.privacy.spotlight')"
          @click="toggleSpotlight"
        />
      </div>
      <!-- Crash reports (crash/reports.ts): this device's choice; the desktop app asks by default. -->
      <div v-if="crashReports.on" class="row crash">
        <div>
          <b id="crash-reports-label">{{ t('settings.privacy.crash') }}</b>
          <small>{{ t('settings.privacy.crashHint') }}</small>
        </div>
        <div class="shiro-segmented" role="radiogroup" aria-labelledby="crash-reports-label">
          <button
            v-for="c in CRASH_CHOICES"
            :key="c"
            type="button"
            role="radio"
            :aria-checked="crashReports.choice === c"
            :class="{ on: crashReports.choice === c }"
            :data-testid="`crash-choice-${c}`"
            @click="setCrashChoice(c)"
          >
            {{ t(`settings.privacy.crashChoice.${c}`) }}
          </button>
        </div>
      </div>
      <div class="row">
        <div>
          <b>{{ t('settings.privacy.record') }}</b>
          <small>{{ t('settings.privacy.recordHint') }}</small>
        </div>
        <button v-if="project" type="button" class="action" @click="openReport">
          {{ t('settings.privacy.openReport') }}
        </button>
      </div>
      <div class="row">
        <div>
          <b>{{ t('settings.privacy.legal') }}</b>
          <small>{{ t('settings.privacy.legalHint') }}</small>
        </div>
        <span class="legal">
          <a
            :href="legal.privacy"
            target="_blank"
            rel="noopener"
            data-testid="privacy-policy"
            @click="openLegal"
            >{{ t('settings.account.page.privacy') }}</a
          >
          <a :href="legal.terms" target="_blank" rel="noopener" @click="openLegal">{{
            t('settings.account.page.terms')
          }}</a>
        </span>
      </div>
    </section>

    <BlockedPeople v-if="account.account" />
  </div>
</template>

<style scoped>
.intro {
  margin: -12px 0 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.legal {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  font: var(--type-ui-body);
}
.legal a {
  color: inherit;
  text-underline-offset: 3px;
}
.facts {
  margin: 0;
  padding: 0;
  list-style: none;
}
.facts li {
  padding: 11px 0;
  font: 400 18px/24px var(--font-serif);
}
.facts li:first-child {
  padding-top: 0;
}
.facts li:last-child {
  padding-bottom: 6px;
  border-bottom: 0;
}
</style>
