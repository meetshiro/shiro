<script setup lang="ts">
import { Minus, Plus } from 'lucide-vue-next'
import { PopoverAnchor, PopoverContent, PopoverPortal, PopoverRoot } from 'reka-ui'
import { computed, nextTick, ref, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { returnFocusTo } from '../../composables/focusReturn'
import { regroup, skipSeparator } from '../../composables/groupedDigits'

// Publish › Goals: a number of words (the book's goal, the words per day) shown as text. A click
// opens a small card with the number between − and +, the usual sizes, and Remove. Enter or
// clicking away keeps it, Esc puts the old one back.
defineOptions({ inheritAttrs: false })
const props = defineProps<{
  value: number | undefined
  /** What the number is, for the card and screen readers. */
  label: string
  /** The value as shown at rest, such as "85,000 words". */
  shown: (n: number) => string
  /** The word after the number in the card ("words", "words a day"). */
  unit: string
  step: number
  sizes: number[]
  /** Offered when the card opens on nothing yet, such as today's figure from the deadline. */
  start?: number
}>()
const emit = defineEmits<{ save: [value: number | undefined]; close: [] }>()
const { t, n } = useI18n()

const open = ref(false)
const draft = ref('')
const field = useTemplateRef<HTMLInputElement>('field')
const button = useTemplateRef<HTMLButtonElement>('button')
let cancelled = false

const parse = (s: string) => {
  const v = Number.parseInt(s.replace(/\D/g, ''), 10)
  return Number.isFinite(v) && v > 0 ? v : undefined
}
const current = computed(() => parse(draft.value))
/** As the writer types, the number takes the language's separators (85,000; 85 000). */
function onInput(e: Event) {
  const el = e.target as HTMLInputElement
  regroup(el, (x) => n(x, 'count'))
  draft.value = el.value
}

function setOpen(v: boolean) {
  if (v) {
    cancelled = false
    const from = props.value ?? props.start
    draft.value = from ? n(from, 'count') : ''
  } else if (!cancelled) {
    const next = current.value
    if (next !== props.value) emit('save', next)
  }
  open.value = v
  if (!v) emit('close')
}
function stepBy(dir: 1 | -1) {
  const v = current.value ?? 0
  // Steps land on round numbers: 84,250 + 1,000 is 85,000, not 85,250.
  const next =
    dir > 0
      ? Math.floor(v / props.step) * props.step + props.step
      : Math.ceil(v / props.step) * props.step - props.step
  draft.value = next > 0 ? n(next, 'count') : ''
  // Back to the field, so Enter keeps the number and the arrows go on stepping.
  field.value?.focus()
}
function pick(v: number) {
  draft.value = n(v, 'count')
  setOpen(false)
}
function remove() {
  draft.value = ''
  setOpen(false)
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'Enter' && !e.isComposing) {
    e.preventDefault()
    setOpen(false)
  } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    e.preventDefault()
    stepBy(e.key === 'ArrowUp' ? 1 : -1)
  }
}
function onEscape() {
  cancelled = true
}
/** Opens the card: a "+" chip that just showed this row calls it. */
async function edit() {
  await nextTick()
  setOpen(true)
}
defineExpose({ edit })
</script>

<template>
  <PopoverRoot :open="open" @update:open="setOpen">
    <PopoverAnchor as-child>
      <button
        ref="button"
        type="button"
        class="goal-value"
        v-bind="$attrs"
        aria-haspopup="dialog"
        :aria-expanded="open"
        :aria-label="value ? `${label}: ${shown(value)}` : label"
        :data-state="open ? 'open' : 'closed'"
        @click="setOpen(!open)"
      >
        <span v-if="value">{{ shown(value) }}</span>
        <span v-else class="unset">{{ label }}</span>
      </button>
    </PopoverAnchor>
    <PopoverPortal>
      <PopoverContent
        class="shiro-menu goal-pop"
        align="start"
        :side-offset="6"
        :aria-label="label"
        data-testid="goal-number-card"
        @open-auto-focus.prevent="(field?.focus(), field?.select())"
        @close-auto-focus="(e: Event) => returnFocusTo(e, button)"
        @interact-outside="(e) => button?.contains(e.target as Node) && e.preventDefault()"
        @escape-key-down="onEscape"
      >
        <div class="stepper">
          <button
            type="button"
            class="step"
            :aria-label="t('publish.goals.less', { n: n(step, 'count') })"
            :disabled="!current"
            @click="stepBy(-1)"
          >
            <Minus :size="14" :stroke-width="1.8" aria-hidden="true" />
          </button>
          <input
            ref="field"
            :value="draft"
            class="mono-count"
            inputmode="numeric"
            :aria-label="label"
            data-testid="goal-number-field"
            @beforeinput="skipSeparator"
            @input="onInput"
            @keydown="onKey"
            @blur="draft = current ? n(current, 'count') : ''"
          />
          <button
            type="button"
            class="step"
            :aria-label="t('publish.goals.more', { n: n(step, 'count') })"
            @click="stepBy(1)"
          >
            <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />
          </button>
          <span class="unit">{{ unit }}</span>
        </div>
        <div class="sizes" role="group" :aria-label="t('publish.goals.sizes')">
          <button
            v-for="s in sizes"
            :key="s"
            type="button"
            class="size"
            :class="{ on: current === s }"
            @click="pick(s)"
          >
            {{ n(s, 'count') }}
          </button>
        </div>
        <template v-if="value">
          <div class="shiro-menu-sep" />
          <button type="button" class="shiro-menu-item muted" @click="remove">
            {{ t('publish.goals.remove') }}
          </button>
        </template>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>

<style scoped src="./goal-field.css"></style>
<style scoped>
.stepper {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px;
}
.stepper input {
  width: 96px;
  height: 32px;
  padding: 0 8px;
  border: 1px solid var(--field-edge);
  border-radius: var(--radius-md);
  background: var(--field, var(--lift));
  font-size: 14px;
  text-align: center;
  color: var(--ink);
}
.stepper input:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 0;
}
.step {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  color: var(--ink);
  cursor: pointer;
}
.step:hover:not(:disabled) {
  background: var(--hover);
}
.step:disabled {
  color: var(--ink-faint);
  cursor: default;
}
.unit {
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
</style>
