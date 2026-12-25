<script setup lang="ts">
import { X } from 'lucide-vue-next'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { SAVE_ICONS, useSaveStatus, useSaveView } from '../../composables/useSaveStatus'
import { useTooltip } from '../../composables/useTooltip'
import { useUiStore } from '../../stores/ui'
import Tooltip from '../base/Tooltip.vue'

// Top right in focus (docs/focus/README.md): the save icon of the sheet's header (SaveStatus), with
// the same tooltip, and a round × out. The word stays beside the icon when something is wrong.
// Both go while the writer types, but a save that fails stays in sight. "Esc leaves focus" is
// said once, as focus starts.
defineProps<{ quiet: boolean }>()
const { t } = useI18n()
const ui = useUiStore()
const save = useSaveStatus()
const { shown, label, hint: saveHint, when, loud: unsafe, clickable } = useSaveView()
const tone = computed(() =>
  unsafe.value ? 'bad' : shown.value === 'saved' || !shown.value ? 'good' : 'wait',
)
const tip = useTooltip()
function retry() {
  if (clickable.value) save.retry.value?.()
}
// A touch screen has no Esc key: the hint is for keyboards only.
const hint = ref(!globalThis.matchMedia?.('(hover: none) and (pointer: coarse)').matches)
let timer: ReturnType<typeof setTimeout> | undefined
onMounted(() => (timer = setTimeout(() => (hint.value = false), 4000)))
onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <div class="focus-corner" :class="{ quiet: quiet && !unsafe, unsafe }" data-testid="focus-corner">
    <Transition name="esc-hint">
      <span v-if="hint && !quiet" class="esc-hint" data-testid="focus-esc-hint">{{
        t('focusPanel.escHint')
      }}</span>
    </Transition>
    <component
      :is="clickable ? 'button' : 'span'"
      v-if="shown"
      :type="clickable ? 'button' : undefined"
      class="status"
      :class="`is-${shown}`"
      :tabindex="clickable ? undefined : 0"
      :data-state="shown"
      :data-tone="tone"
      :aria-label="label"
      :aria-describedby="tip.anchor.value ? tip.id : undefined"
      data-testid="focus-save"
      v-on="tip.on"
      @click="retry"
    >
      <span v-if="unsafe" class="word" aria-hidden="true">{{ label }}</span>
      <component
        :is="SAVE_ICONS[shown]"
        class="icon"
        :class="{ spin: shown === 'saving' }"
        :size="16"
        :stroke-width="shown === 'dirty' ? 5 : 1.8"
        aria-hidden="true"
      />
    </component>
    <Tooltip
      :id="tip.id"
      :anchor="tip.anchor.value"
      :label="label"
      :hint="saveHint"
      :status="when"
    />
    <button
      type="button"
      class="leave"
      :aria-label="t('shell.leaveFocus')"
      :title="t('shell.leaveFocus')"
      data-testid="focus-leave"
      @click="ui.setFocus(false)"
    >
      <X :size="16" :stroke-width="2" aria-hidden="true" />
    </button>
  </div>
</template>

<style scoped>
.focus-corner {
  position: fixed;
  top: calc(14px + env(safe-area-inset-top, 0px));
  right: calc(18px + env(safe-area-inset-right, 0px));
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--ink);
  transition: opacity 0.8s var(--ease);
}
.focus-corner.quiet {
  opacity: 0;
  pointer-events: none;
}
.leave {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--sheet) 72%, transparent);
  box-shadow:
    0 0 0 1px color-mix(in srgb, var(--focus-glass) 30%, transparent),
    var(--shadow-float);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  color: var(--ink);
  cursor: pointer;
  transition: background 0.15s var(--ease);
}
.leave:hover {
  background: color-mix(in srgb, var(--sheet) 94%, transparent);
}
.leave:focus-visible,
.status:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
/* The status: the header's save icon in a glass circle like the ×; its word beside it when
   something is wrong. */
.status {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-width: 34px;
  height: 34px;
  padding: 0 9px;
  border: 0;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--sheet) 72%, transparent);
  box-shadow:
    0 0 0 1px color-mix(in srgb, var(--focus-glass) 30%, transparent),
    var(--shadow-float);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  color: var(--ink-muted);
  font: var(--type-ui-body);
  white-space: nowrap;
  cursor: default;
  transition: background 0.15s var(--ease);
}
.status:hover {
  background: color-mix(in srgb, var(--sheet) 94%, transparent);
}
button.status {
  cursor: pointer;
}
.status.is-error {
  color: var(--danger);
}
.status.is-paused {
  color: var(--warning);
}
.icon {
  flex: none;
}
.spin {
  animation: focus-save-spin 1s linear infinite;
}
@keyframes focus-save-spin {
  to {
    transform: rotate(360deg);
  }
}
.esc-hint {
  padding: 2px 10px;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--sheet) 72%, transparent);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  color: var(--ink-muted);
  font: var(--type-ui-meta);
}
.esc-hint-leave-active {
  transition: opacity 0.8s var(--ease);
}
.esc-hint-leave-to {
  opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
  .spin {
    animation: none;
  }
}
</style>
