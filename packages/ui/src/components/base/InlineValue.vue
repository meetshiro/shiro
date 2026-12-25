<script setup lang="ts">
import { nextTick, ref, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'

// A value shown as text that turns into a field where it sits when clicked (Publish › Details).
// Enter or leaving the field keeps it, Esc puts the old value back. Long text grows as you type,
// in the same type it has at rest, so nothing on the page jumps.
defineOptions({ inheritAttrs: false })
const props = withDefaults(
  defineProps<{
    value: string
    /** Shown in place of an empty value, faint. */
    placeholder?: string
    /** What the field is, for screen readers. */
    label: string
    multiline?: boolean
    numeric?: boolean
    /** The value as shown at rest, such as "90,000 words"; the field edits `value`. */
    shown?: string
    readonly?: boolean
  }>(),
  { placeholder: '', multiline: false, numeric: false, shown: undefined, readonly: false },
)
const emit = defineEmits<{ save: [value: string]; done: [] }>()
const { t } = useI18n()

const editing = ref(false)
const draft = ref('')
const field = useTemplateRef<HTMLInputElement | HTMLTextAreaElement>('field')
const rest = useTemplateRef<HTMLButtonElement>('rest')

function grow() {
  const f = field.value
  if (!f || !props.multiline) return
  f.style.height = 'auto'
  f.style.height = `${f.scrollHeight}px`
}

async function edit() {
  if (props.readonly || editing.value) return
  draft.value = props.value
  editing.value = true
  await nextTick()
  grow()
  field.value?.focus()
  if (!props.multiline) field.value?.select()
}

let leaving = false
async function finish(keep: boolean) {
  if (!editing.value || leaving) return
  leaving = true
  const v = draft.value.trim()
  editing.value = false
  if (keep && v !== props.value.trim()) emit('save', v)
  emit('done')
  await nextTick()
  leaving = false
  rest.value?.focus({ preventScroll: true })
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    void finish(false)
  } else if (e.key === 'Enter' && !props.multiline && !e.isComposing) {
    e.preventDefault()
    void finish(true)
  }
}

defineExpose({ edit })
</script>

<template>
  <span class="inline-value" :class="[$attrs.class, { multiline, editing }]">
    <template v-if="editing">
      <textarea
        v-if="multiline"
        ref="field"
        v-model="draft"
        class="iv-field"
        rows="1"
        :aria-label="label"
        :placeholder="placeholder"
        :data-testid="($attrs['data-testid'] as string | undefined) ?? undefined"
        @input="grow"
        @keydown="onKey"
        @blur="finish(true)"
      />
      <input
        v-else
        ref="field"
        v-model="draft"
        class="iv-field"
        :inputmode="numeric ? 'numeric' : undefined"
        :aria-label="label"
        :placeholder="placeholder"
        :data-testid="($attrs['data-testid'] as string | undefined) ?? undefined"
        @keydown="onKey"
        @blur="finish(true)"
      />
      <span class="iv-keys" aria-hidden="true">{{
        multiline ? t('inlineValue.keysLong') : t('inlineValue.keys')
      }}</span>
    </template>
    <button
      v-else
      ref="rest"
      type="button"
      class="iv-rest"
      :class="{ empty: !value }"
      :aria-label="`${label}: ${value ? (shown ?? value) : placeholder}`"
      :disabled="readonly"
      :data-testid="$attrs['data-testid'] ? `${$attrs['data-testid'] as string}-value` : undefined"
      @click="edit"
    >
      {{ value ? (shown ?? value) : placeholder }}
    </button>
  </span>
</template>

<style scoped>
.inline-value {
  display: inline-flex;
  flex-direction: column;
  min-width: 0;
  max-width: 100%;
}
.inline-value.multiline {
  display: flex;
}
.iv-rest,
.iv-field {
  min-width: 0;
  max-width: 100%;
  min-height: 32px;
  margin: 0 -8px;
  padding: 6px 8px;
  border-radius: var(--radius-md);
  color: var(--ink);
  font: inherit;
  text-align: start;
  overflow-wrap: anywhere;
}
.iv-rest {
  border: 1px solid transparent;
  background: none;
  cursor: text;
}
.iv-rest:hover:not(:disabled) {
  background: var(--hover);
}
.iv-rest:disabled {
  cursor: default;
}
.iv-rest.empty {
  color: var(--ink-faint);
}
.multiline .iv-rest {
  white-space: pre-wrap;
}
.iv-field {
  width: calc(100% + 16px);
  border: 1px solid var(--field-edge-hover);
  background: var(--lift);
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
textarea.iv-field {
  display: block;
  overflow: hidden;
  resize: none;
}
.iv-keys {
  margin-top: 4px;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
</style>
