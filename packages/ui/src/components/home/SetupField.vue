<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

/**
 * A setup screen's answer: a name (one line) or a short text. Empty, Tab takes the placeholder as
 * the answer (a small Tab hint says so); with words in it, Tab moves on as usual. The placeholders
 * are examples today, and Shiro's proposals later. In a short text Enter breaks the line, and
 * Cmd+Enter (Ctrl+Enter) goes on to the next step (SetupScreen).
 */
const props = defineProps<{
  id: string
  placeholder?: string
  multiline?: boolean
  name?: boolean
  testid?: string
  /** The placeholder is Shiro's answer to take, not an example (docs/start-with-ai). */
  suggest?: boolean
  /** Shown when there is no placeholder: a plain prompt, never taken with Tab. */
  prompt?: string
  /** Shiro is writing it again: held as it is until its answer lands. */
  readonly?: boolean
}>()
const value = defineModel<string>({ required: true })
const { t } = useI18n()
/**
 * Shown as an example, never as if it were the answer (docs/templates/README.md, “Setup screens”).
 */
const shown = computed(() =>
  props.placeholder && !props.suggest
    ? t('home.create.setup.example', { text: props.placeholder })
    : (props.placeholder ?? props.prompt),
)

/** Empty, with a placeholder to take: the Tab hint shows. */
const tabHint = computed(() => !value.value && !!props.placeholder && !props.readonly)
function onKey(e: KeyboardEvent) {
  if (
    e.key !== 'Tab' ||
    e.shiftKey ||
    e.isComposing ||
    value.value ||
    !props.placeholder ||
    props.readonly
  )
    return
  e.preventDefault()
  value.value = props.placeholder
}
</script>

<template>
  <span class="setup-field" :class="{ name, multiline }">
    <textarea
      v-if="multiline"
      :id="id"
      class="field shiro-input"
      rows="2"
      :value="value"
      :readonly="readonly"
      :placeholder="shown"
      :data-testid="testid"
      :aria-describedby="tabHint ? `${id}-tab` : undefined"
      @input="value = ($event.target as HTMLTextAreaElement).value"
      @keydown="onKey"
    />
    <input
      v-else
      :id="id"
      class="field shiro-input"
      :value="value"
      :readonly="readonly"
      :placeholder="shown"
      autocomplete="off"
      :data-testid="testid"
      :aria-describedby="tabHint ? `${id}-tab` : undefined"
      @input="value = ($event.target as HTMLInputElement).value"
      @keydown="onKey"
    />
    <!-- Said with the field, so a screen reader hears what Tab does. -->
    <span v-if="tabHint" :id="`${id}-tab`" class="hint">
      <kbd>Tab</kbd>
      {{ suggest ? t('home.create.setup.tabShiro') : t('home.create.setup.tabFill') }}
    </span>
  </span>
</template>

<style scoped>
.setup-field {
  position: relative;
  display: block;
}
.setup-field.name {
  max-width: 360px;
}
.field {
  box-sizing: border-box;
  width: 100%;
  padding-right: 96px;
}
.field::placeholder {
  color: var(--ink-faint);
}
/* Only while the field has the focus: the hint is for the key, not for the pointer. A touch
   screen has no Tab key: never there. */
@media (hover: none) and (pointer: coarse) {
  .setup-field .hint {
    display: none !important;
  }
}
.hint {
  position: absolute;
  right: var(--space-3);
  top: 50%;
  transform: translateY(-50%);
  display: none;
  align-items: center;
  gap: 4px;
  font: var(--type-ui-caption);
  color: var(--ink-faint);
  pointer-events: none;
}
.multiline .hint {
  top: auto;
  bottom: var(--space-2);
  transform: none;
}
.setup-field:focus-within .hint {
  display: inline-flex;
}
kbd {
  font: inherit;
  padding: 0 5px;
  border: 1px solid var(--line-strong);
  border-radius: 4px;
  background: var(--sheet-sunken);
  color: var(--ink-muted);
}
</style>
