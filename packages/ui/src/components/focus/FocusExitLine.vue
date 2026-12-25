<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { lastStretch } from '../../focus/session'

// On the way out of focus, one quiet line says what the stretch held, then goes.
const { t, n } = useI18n()
const shown = ref<string | null>(null)
let timer: ReturnType<typeof setTimeout> | undefined
watch(
  () => lastStretch.value?.n,
  () => {
    const s = lastStretch.value
    if (!s) return
    const words = t('focusPanel.exitWords', { n: n(s.words, 'count') }, s.words)
    shown.value = s.minutes >= 1 ? `${words} ${t('focusPanel.exitTime', { n: s.minutes })}` : words
    clearTimeout(timer)
    timer = setTimeout(() => (shown.value = null), 3200)
  },
)
onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <Transition name="exit-line">
    <p v-if="shown" class="exit-line" role="status" data-testid="focus-exit-line">{{ shown }}</p>
  </Transition>
</template>

<style scoped>
.exit-line {
  position: fixed;
  left: 50%;
  bottom: calc(56px + env(safe-area-inset-bottom, 0px));
  z-index: 40;
  transform: translateX(-50%);
  margin: 0;
  padding: 8px 16px;
  border-radius: var(--radius-pill);
  background: var(--lift);
  box-shadow: var(--shadow-float);
  color: var(--ink);
  font: var(--type-ui-body);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  pointer-events: none;
}
.exit-line-enter-active,
.exit-line-leave-active {
  transition:
    opacity 0.4s var(--ease),
    transform 0.4s var(--ease);
}
.exit-line-enter-from,
.exit-line-leave-to {
  opacity: 0;
  transform: translate(-50%, 6px);
}
</style>
