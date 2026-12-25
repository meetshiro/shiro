<script setup lang="ts">
import { computed, ref } from 'vue'

// A six-digit code, drawn as six boxes split 3 + 3 like the email prints it (123 456). Under the
// boxes lies one real field, so a paste, the keyboard's suggestion and the system's one-time-code
// autofill fill all six at once, and the caret, selection and deleting are the browser's own. No
// maxlength: a pasted "123 456" is seven characters, and the digits are kept as it comes in.
// The sixth digit hands the code on: there is no button to press.
const props = defineProps<{
  modelValue: string
  id?: string
  label?: string
  invalid?: boolean
  busy?: boolean
  /** The field's test id: the email's code by default. */
  testId?: string
}>()
const emit = defineEmits<{ 'update:modelValue': [value: string]; complete: [code: string] }>()

const LENGTH = 6
const field = ref<HTMLInputElement | null>(null)
const focused = ref(false)
const digits = computed(() => props.modelValue.replace(/\D/g, '').slice(0, LENGTH))
/** The box the next digit goes in; the last one once all six are there. */
const current = computed(() => Math.min(digits.value.length, LENGTH - 1))

function onInput(e: Event) {
  const el = e.target as HTMLInputElement
  const next = el.value.replace(/\D/g, '').slice(0, LENGTH)
  // The field keeps digits only, so the caret always stands after the last one.
  if (el.value !== next) el.value = next
  emit('update:modelValue', next)
  if (next.length === LENGTH) emit('complete', next)
}
/** Arrow keys and clicks would move the caret into the middle; the boxes only fill in order. */
function keepCaretAtEnd() {
  const el = field.value
  if (!el) return
  const n = el.value.length
  if (el.selectionStart !== n || el.selectionEnd !== n) el.setSelectionRange(n, n)
}

defineExpose({ focus: () => field.value?.focus() })
</script>

<template>
  <div class="code-input" :class="{ focused, invalid, busy }" :aria-busy="busy || undefined">
    <input
      :id="id"
      ref="field"
      :value="digits"
      type="text"
      inputmode="numeric"
      autocomplete="one-time-code"
      pattern="[0-9]*"
      :aria-label="label"
      :aria-invalid="invalid || undefined"
      :readonly="busy"
      spellcheck="false"
      :data-testid="testId ?? 'sign-in-code-input'"
      @input="onInput"
      @focus="focused = true"
      @blur="focused = false"
      @select="keepCaretAtEnd"
      @click="keepCaretAtEnd"
      @keyup="keepCaretAtEnd"
    />
    <template v-for="i in LENGTH" :key="i">
      <span v-if="i === LENGTH / 2 + 1" class="dash" aria-hidden="true" />
      <span class="box" :class="{ current: i - 1 === current }" aria-hidden="true">{{
        digits[i - 1] ?? ''
      }}</span>
    </template>
  </div>
</template>

<style scoped>
.code-input {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
/* The real field covers the boxes, unseen: a click anywhere on them lands in it. */
.code-input input {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  padding: 0;
  border: 0;
  opacity: 0;
  color: transparent;
  caret-color: transparent;
  background: transparent;
  font-size: 16px;
  cursor: text;
}
.code-input input:focus-visible {
  outline: none;
}
.box {
  display: grid;
  place-items: center;
  width: 42px;
  height: 50px;
  border-radius: var(--radius-md);
  background: var(--lift);
  box-shadow: inset 0 0 0 1px var(--field-edge);
  color: var(--ink);
  font: 500 22px/1 var(--font-mono);
  font-variant-numeric: tabular-nums;
  transition: box-shadow 0.12s;
}
.code-input:hover .box {
  box-shadow: inset 0 0 0 1px var(--field-edge-hover);
}
.dash {
  width: 10px;
  height: 2px;
  border-radius: 1px;
  background: var(--ink-faint);
}
.focused .box.current {
  box-shadow: inset 0 0 0 2px var(--ink);
}
.focused .box.current:empty::after {
  content: '';
  width: 2px;
  height: 24px;
  background: var(--ink);
  animation: caret 1s steps(1) infinite;
}
@keyframes caret {
  50% {
    opacity: 0;
  }
}
.invalid .box {
  box-shadow: inset 0 0 0 1px var(--danger);
}
.invalid {
  animation: shake 0.3s;
}
@keyframes shake {
  25% {
    transform: translateX(-5px);
  }
  75% {
    transform: translateX(5px);
  }
}
.busy .box {
  opacity: 0.55;
}
@media (max-width: 380px) {
  .code-input {
    gap: 6px;
  }
  .box {
    width: 36px;
    height: 44px;
    font-size: 19px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .invalid,
  .focused .box.current:empty::after {
    animation: none;
  }
}
</style>
