<script setup lang="ts">
import { passphraseStrength, passwordStrength } from '@shiro/core'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

// How strong a new password is, under the field as it is typed: four bars that fill and take
// colour, a word for the strength, and what to change while Shiro would refuse it. The same rule
// Shiro Cloud holds the password to (packages/core password.ts). Nothing shows until typing.
// `passphrase`: an encryption passphrase, held to more (core sync/e2e/passphrase.ts); the
// screen that asks for it says what is wrong in its own words.
const props = defineProps<{ password: string; email?: string; passphrase?: boolean }>()
const { t } = useI18n()
const s = computed(() => {
  if (!props.passphrase) return passwordStrength(props.password, props.email ?? '')
  const p = passphraseStrength(props.password, props.email ?? '')
  return { ...p, problem: p.problem === 'common' ? p.problem : null }
})
/** 0 to 4 bars: a refused password never shows more than one. */
const bars = computed(() => (s.value.ok ? s.value.score : Math.min(s.value.score, 1)))
const tone = computed(() =>
  !s.value.ok ? 'weak' : s.value.score >= 4 ? 'strong' : s.value.score >= 3 ? 'good' : 'fair',
)
</script>

<template>
  <div
    v-if="password"
    class="meter"
    :class="tone"
    data-testid="password-meter"
    :data-ok="s.ok"
    aria-live="polite"
  >
    <div class="bars" aria-hidden="true">
      <i v-for="n in 4" :key="n" :class="{ on: n <= Math.max(bars, 1) }" />
    </div>
    <p>
      <b>{{ t(`settings.account.strength.${tone}`) }}</b>
      <span v-if="s.problem">{{ t(`settings.account.strength.problems.${s.problem}`) }}</span>
    </p>
  </div>
</template>

<style scoped>
.meter {
  display: flex;
  flex-direction: column;
  gap: 6px;
  /* Its own line under the field, not stuck to its edge. */
  margin-top: 8px;
  --tone: var(--danger);
}
.meter.fair {
  --tone: var(--warning);
}
.meter.good,
.meter.strong {
  --tone: var(--success);
}
.bars {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 4px;
}
.bars i {
  height: 4px;
  border-radius: 2px;
  background: var(--line);
  transition: background var(--dur-drawer, 0.2s) var(--ease, ease-out);
}
.bars i.on {
  background: var(--tone);
}
p {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 6px;
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
b {
  font-weight: 600;
  color: var(--tone);
}
@media (prefers-reduced-motion: reduce) {
  .bars i {
    transition: none;
  }
}
</style>
