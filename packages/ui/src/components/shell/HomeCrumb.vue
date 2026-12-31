<script setup lang="ts">
import { House } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'
import { useTooltip } from '../../composables/useTooltip'
import Tooltip from '../base/Tooltip.vue'

// The first crumb of the book's name where it heads the sheet (Write's outline, the Board): a
// house that goes back to Home, then a slash, so the name reads as one place inside another. The
// house starts at the sheet header's inset, where the name used to, and the name follows it.
const { t } = useI18n()
const tip = useTooltip()
</script>

<template>
  <span class="home-crumb">
    <RouterLink
      to="/"
      class="home-link tap"
      :aria-label="t('app.backHome')"
      :aria-describedby="tip.anchor.value ? tip.id : undefined"
      data-testid="home-crumb"
      v-on="tip.on"
    >
      <House :size="14" :stroke-width="1.8" aria-hidden="true" />
    </RouterLink>
    <span class="slash" aria-hidden="true">/</span>
    <Tooltip :id="tip.id" :anchor="tip.anchor.value" :label="t('app.backHome')" />
  </span>
</template>

<style scoped>
.home-crumb {
  display: inline-flex;
  align-items: center;
  flex: none;
}
/* 24px square, its icon at the sheet header's inset: the hover pill reaches 5px back past it. */
.home-link {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  margin-left: -5px;
  border-radius: var(--radius-sm);
  color: var(--ink-faint);
  transition:
    color var(--dur-outline) var(--ease),
    background var(--dur-outline) var(--ease);
}
.home-link:hover,
.home-link:focus-visible {
  color: var(--ink);
  background: var(--hover);
}
.slash {
  margin: 0 6px 0 3px;
  font: var(--type-ui-body);
  color: var(--ink-faint);
  opacity: 0.6;
}
</style>
