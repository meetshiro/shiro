<script setup lang="ts">
import { Check, X } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'
import IconButton from './IconButton.vue'

// The one way to keep or discard something waiting for the writer (docs/review): Shiro's suggested
// scenes and chapters on the Board, its rewrites in Write, editors' tracked changes. A small
// raised pair, ✓ Keep and ✕ Discard, with room after them for what else the place offers (Write
// again, variants). The place decides when it shows: on hover or focus, always on touch.
withDefaults(
  defineProps<{
    /** Accessible names, when the thing kept has a name ("Keep One Question"). */
    keepLabel?: string
    discardLabel?: string
    /** The writer's role cannot keep it: only Discard shows. */
    noKeep?: boolean
    busy?: boolean
  }>(),
  { keepLabel: '', discardLabel: '', noKeep: false, busy: false },
)
const emit = defineEmits<{ keep: []; discard: [] }>()
const { t } = useI18n()
</script>

<template>
  <span class="keep-marks" role="group" @mousedown.prevent @click.stop @dblclick.stop>
    <IconButton
      v-if="!noKeep"
      class="keep"
      :label="keepLabel || t('review.keep')"
      :size="26"
      :disabled="busy"
      data-testid="keep-mark"
      @click="emit('keep')"
    >
      <Check :size="15" :stroke-width="2.2" aria-hidden="true" />
    </IconButton>
    <IconButton
      :label="discardLabel || t('review.discard')"
      :size="26"
      data-testid="discard-mark"
      @click="emit('discard')"
    >
      <X :size="15" :stroke-width="2" aria-hidden="true" />
    </IconButton>
    <slot />
  </span>
</template>

<style scoped>
.keep-marks {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: var(--radius-md);
  background: var(--sheet);
  border: 1px solid var(--line);
  box-shadow: var(--shadow-card);
}
.keep-marks :deep(.icon-button) {
  border-radius: calc(var(--radius-md) - 2px);
}
.keep-marks :deep(.keep) {
  color: var(--success);
}
.keep-marks :deep(.keep:hover) {
  background: color-mix(in srgb, var(--success) 14%, transparent);
  color: var(--success);
}
</style>
