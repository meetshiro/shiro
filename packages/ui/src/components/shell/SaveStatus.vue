<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { SAVE_ICONS, useSaveStatus, useSaveView } from '../../composables/useSaveStatus'
import { useTooltip } from '../../composables/useTooltip'
import Tooltip from '../base/Tooltip.vue'

// In Write, at the right of the sheet's header: whether the text is safe, as one icon.
// The pointer (or the focus) on it explains the state in the shared tooltip. Right after a save the word "Saved" shows
// beside the check for two seconds; states that need the writer (a failed save, saving paused,
// read only) keep their word, so nobody has to hover to learn something is wrong. Focus shows the
// same icon and tooltip (FocusCorner).
/** In the line under the text (pick 2B): the word always beside the mark, as a status line. */
const props = defineProps<{ inline?: boolean }>()
const status = useSaveStatus()
const { shown, label, hint, when, loud, clickable } = useSaveView()
const FLASH_MS = 2000

const flash = ref(false)
let flashTimer: ReturnType<typeof setTimeout> | undefined
watch(
  () => status.state.value,
  (s, before) => {
    if (s !== 'saved') {
      clearTimeout(flashTimer)
      flash.value = false
      return
    }
    // Opening a scene is not a save: only a change that was written shows the word.
    if (before === 'saving' || before === 'dirty' || before === 'error') {
      flash.value = true
      clearTimeout(flashTimer)
      flashTimer = setTimeout(() => (flash.value = false), FLASH_MS)
    }
  },
)
onBeforeUnmount(() => clearTimeout(flashTimer))

const labelShown = computed(
  () => props.inline || loud.value || (shown.value === 'saved' && flash.value),
)
const tip = useTooltip()
function click() {
  if (clickable.value) status.retry.value?.()
}
</script>

<template>
  <component
    :is="clickable ? 'button' : 'span'"
    v-if="shown"
    :type="clickable ? 'button' : undefined"
    :tabindex="clickable ? undefined : 0"
    class="save-status"
    :class="[`is-${shown}`, { clickable, inline }]"
    :aria-label="label"
    :aria-describedby="tip.anchor.value ? tip.id : undefined"
    :data-word-save="status.state.value"
    data-testid="save-status"
    v-on="tip.on"
    @click="click"
  >
    <component
      :is="SAVE_ICONS[shown]"
      class="icon"
      :class="{ spin: shown === 'saving' }"
      :size="14"
      :stroke-width="shown === 'dirty' ? 5 : 1.8"
      aria-hidden="true"
    />
    <span class="label" :class="{ shown: labelShown }" aria-hidden="true">{{ label }}</span>
  </component>
  <Tooltip :id="tip.id" :anchor="tip.anchor.value" :label="label" :hint="hint" :status="when" />
</template>

<style scoped>
/* A state, not a tool (pick 2C): a small faint mark with no button slot, set apart from the
   tools by space. Only a state that needs the writer (a failed save) is a button. */
.save-status {
  flex: none;
  display: inline-flex;
  align-items: center;
  height: 32px;
  margin-right: 10px;
  padding: 0 4px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  font: var(--type-ui-body);
  color: var(--ink-faint);
  white-space: nowrap;
  cursor: default;
}
.save-status.clickable:hover {
  background: var(--hover);
}
.save-status:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
}
.save-status.clickable {
  cursor: pointer;
}
.is-error {
  color: var(--danger);
}
.is-paused {
  color: var(--warning);
}
.is-blocked {
  color: var(--ink-muted);
}
.icon {
  flex: none;
}
.label {
  overflow: hidden;
  max-width: 0;
  opacity: 0;
  transition:
    max-width 0.25s ease,
    opacity 0.25s ease,
    margin 0.25s ease;
}
.label.shown {
  max-width: 220px;
  margin-left: 6px;
  opacity: 1;
}
.spin {
  animation: save-spin 1s linear infinite;
}
@keyframes save-spin {
  to {
    transform: rotate(360deg);
  }
}
.save-status.inline {
  height: 24px;
  margin-right: 0;
  padding: 0 6px;
  font: inherit;
}
.save-status.inline .label.shown {
  margin-left: 5px;
}
@media (prefers-reduced-motion: reduce) {
  .spin {
    animation: none;
  }
  .label {
    transition: none;
  }
}
</style>
