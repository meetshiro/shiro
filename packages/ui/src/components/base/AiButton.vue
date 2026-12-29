<script setup lang="ts">
import { CloudOff } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAiStore, type UseOf } from '../../stores/ai'
import BrandArt from './BrandArt.vue'

// The button of every AI action (docs/design, "AI actions", pick B of 2026-11-16): Shiro's ensō
// before the label in the AI colour, on the AI tint, with the corners of every other button, and
// the thinking ensō while it works. With AI off in the app or in the project the
// button is not drawn at all, so no screen offers what cannot run. `variant` picks the weight:
// `soft` (the default) for an action among others, `primary` for the one answer of an empty
// state, `quiet` for a toolbar (smaller, the same tint).
const props = withDefaults(
  defineProps<{
    busy?: boolean
    disabled?: boolean
    variant?: 'soft' | 'primary' | 'quiet'
    small?: boolean
    /** Part of the chat: still shown when AI is on in the chat only. */
    chat?: boolean
    /** The model use it runs on, to tell whether it needs a connection. */
    use?: UseOf
  }>(),
  { busy: false, disabled: false, variant: 'soft', small: false, use: 'chat' },
)
const ai = useAiStore()
const off = computed(() => (props.chat ? ai.disabled : ai.toolsOff))
// Offline on a model not on this device, the button stays where it is, marked by a cloud, and
// says it needs a connection rather than failing once pressed.
const { t } = useI18n()
const far = computed(() => !props.busy && ai.needsConnection(props.use ?? 'chat'))
</script>

<template>
  <button
    v-if="!off"
    type="button"
    class="ai-action"
    :class="[props.variant, { small: props.small, busy: props.busy, far }]"
    :disabled="props.disabled || props.busy || far"
    :aria-busy="props.busy || undefined"
    :title="far ? t('offline.needs') : undefined"
    data-ai-action
  >
    <BrandArt :name="props.busy ? 'thinking' : 'enso-small'" class="mark" />
    <span class="label"><slot /></span>
    <CloudOff
      v-if="far"
      class="far-mark"
      :size="13"
      :stroke-width="1.8"
      :aria-label="t('offline.needs')"
    />
  </button>
</template>

<style scoped>
.ai-action.far {
  opacity: 0.6;
}
.far-mark {
  flex: none;
  color: var(--ink-muted);
}
.ai-action {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 34px;
  padding: 0 14px 0 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: var(--ai-soft);
  color: var(--ink);
  font: var(--type-ui-body-strong);
  white-space: nowrap;
}
.ai-action.small {
  height: 28px;
  padding: 0 12px 0 8px;
  gap: 5px;
}
.mark {
  width: 16px;
  height: 16px;
  color: var(--ai);
}
.small .mark {
  width: 14px;
  height: 14px;
}
.ai-action:hover:not(:disabled) {
  box-shadow: inset 0 0 0 1.5px var(--ai);
}
.ai-action.primary {
  background: var(--ai);
  color: var(--on-ink);
}
.ai-action.primary .mark {
  color: var(--on-ink);
}
.ai-action.primary:hover:not(:disabled) {
  box-shadow: none;
  background: color-mix(in srgb, var(--ai) 86%, var(--ink));
}
.ai-action.quiet {
  height: 28px;
  padding: 0 10px 0 8px;
  gap: 6px;
  border-radius: 8px;
}
.ai-action:disabled {
  cursor: default;
}
.ai-action:disabled:not(.busy) {
  opacity: 0.5;
}
</style>
