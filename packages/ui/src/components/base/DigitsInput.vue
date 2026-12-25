<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { regroup, skipSeparator } from '../../composables/groupedDigits'

// A field for a whole number, such as a sprint's word target: only digits go in. A letter is
// refused with a short "Numbers only" under the field; a paste keeps its digits ("1,200 words" is
// 1200); the arrow keys step to round numbers (Shift for small steps). Empty is a valid value.
// The field shows the language's thousands separator as it is typed (1,200; 1 200); the model
// holds the digits alone.
defineOptions({ inheritAttrs: false })
const props = withDefaults(
  defineProps<{
    max?: number
    step?: number
    smallStep?: number
    /** The word after the number, inside the field ("words"). */
    suffix?: string
  }>(),
  { max: 99_999, step: 50, smallStep: 10, suffix: '' },
)
const model = defineModel<string>({ default: '' })
const { t, n } = useI18n()
const group = (x: number) => n(x, 'count')
const shown = computed(() => (model.value ? group(Number(model.value)) : ''))

const refused = ref(false)
let hide: ReturnType<typeof setTimeout> | undefined
function refuse() {
  refused.value = true
  clearTimeout(hide)
  hide = setTimeout(() => (refused.value = false), 1600)
}
function clean(v: string): string {
  const d = v.replace(/\D/g, '').replace(/^0+/, '')
  return d ? String(Math.min(props.max, Number(d))) : ''
}
function onBefore(e: InputEvent) {
  if (e.inputType === 'insertText' && e.data && /\D/.test(e.data)) {
    e.preventDefault()
    refuse()
  } else skipSeparator(e)
}
function onInput(e: Event) {
  model.value = regroup(e.target as HTMLInputElement, group, props.max)
}
function onPaste(e: ClipboardEvent) {
  const el = e.target as HTMLInputElement
  e.preventDefault()
  const digits = (e.clipboardData?.getData('text') ?? '').replace(/\D/g, '')
  if (!digits) return refuse()
  const from = el.selectionStart ?? el.value.length
  const to = el.selectionEnd ?? el.value.length
  model.value = clean(el.value.slice(0, from) + digits + el.value.slice(to))
  el.value = shown.value
}
function onKey(e: KeyboardEvent) {
  if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
  e.preventDefault()
  const s = e.shiftKey ? props.smallStep : props.step
  const v = Number(model.value) || 0
  const next = e.key === 'ArrowUp' ? Math.floor(v / s) * s + s : Math.ceil(v / s) * s - s
  model.value = next > 0 ? String(Math.min(props.max, next)) : ''
}
</script>

<template>
  <span class="digits" :class="{ refused }">
    <input
      v-bind="$attrs"
      :value="shown"
      class="shiro-input"
      type="text"
      inputmode="numeric"
      autocomplete="off"
      spellcheck="false"
      @beforeinput="onBefore"
      @input="onInput"
      @paste="onPaste"
      @keydown="onKey"
    />
    <span v-if="suffix" class="suffix" aria-hidden="true">{{ suffix }}</span>
    <span v-if="refused" class="refused-hint" role="status">{{ t('app.numbersOnly') }}</span>
  </span>
</template>

<style scoped>
.digits {
  position: relative;
  display: flex;
  align-items: center;
}
.digits input {
  width: 100%;
  min-width: 0;
  font-variant-numeric: tabular-nums;
}
.digits:has(.suffix) input {
  padding-right: 64px;
}
.suffix {
  position: absolute;
  right: 12px;
  font: var(--type-ui-body);
  color: var(--ink-faint);
  pointer-events: none;
}
.refused input {
  animation: nudge 0.28s var(--ease);
}
.refused-hint {
  position: absolute;
  top: calc(100% + 4px);
  right: 0;
  z-index: 1;
  padding: 2px 8px;
  border-radius: var(--radius-sm);
  background: var(--ink);
  color: var(--on-ink);
  font: var(--type-ui-meta);
  white-space: nowrap;
}
@keyframes nudge {
  25% {
    transform: translateX(-3px);
  }
  75% {
    transform: translateX(3px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .refused input {
    animation: none;
  }
}
</style>
