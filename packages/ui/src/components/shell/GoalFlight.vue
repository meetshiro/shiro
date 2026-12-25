<script setup lang="ts">
import { usePreferredReducedMotion } from '@vueuse/core'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWriterStore } from '../../stores/writer'
import BrandArt from '../base/BrandArt.vue'

// The heron crosses the top of the sheet once, and the words are announced: the day's goal in a
// daily rhythm, the week holding in a weekly one, a book reaching its target (docs/goals).
const { t } = useI18n()
const writer = useWriterStore()
const motion = usePreferredReducedMotion()

const flight = ref(0)
const said = computed(() =>
  writer.heron?.why === 'week'
    ? t('rhythm.weekHeld')
    : writer.heron?.why === 'target'
      ? t('progress.reached')
      : t('goals.reached'),
)
let timer: ReturnType<typeof setTimeout> | undefined
watch(
  () => writer.heron?.at,
  () => {
    clearTimeout(timer)
    flight.value++
    // The flight lasts 1.9s; the still heron rests a little longer, then fades.
    timer = setTimeout(() => (flight.value = 0), motion.value === 'reduce' ? 2400 : 2100)
  },
)
onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <div class="flight" aria-live="polite">
    <Transition name="fade">
      <BrandArt v-if="flight" :key="flight" name="heron-milestone" class="heron" />
    </Transition>
    <span v-if="flight" class="sr-only">{{ said }}</span>
  </div>
</template>

<style scoped>
.flight {
  position: absolute;
  inset: 48px 0 auto;
  pointer-events: none;
  z-index: 1;
}
.heron {
  display: block;
  width: 100%;
  max-width: 1200px;
  aspect-ratio: 4 / 1;
  margin: 0 auto;
  color: var(--ink);
}
.fade-leave-active {
  transition: opacity var(--dur-slide) var(--ease);
}
.fade-leave-to {
  opacity: 0;
}
</style>
