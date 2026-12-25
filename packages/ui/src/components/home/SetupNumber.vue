<script setup lang="ts">
import { numberOf, type SetupQuestion } from '@shiro/core'
import { Minus, Plus } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { regroup, skipSeparator } from '../../composables/groupedDigits'

/**
 * A `number` question on a setup screen (docs/start-with-ai, "The steps Shiro writes"): a whole
 * number with its unit, typed or moved with − and + (the arrow keys too), and under the unit a
 * line that says what follows from it ("about 15 chapters").
 */
const props = defineProps<{ q: SetupQuestion; id: string; testid: string; hint?: string }>()
const value = defineModel<string>({ required: true })
const { t, n } = useI18n()

const now = computed(() => numberOf(value.value))
const by = computed(() => props.q.by ?? 1)
const clamp = (x: number) => Math.min(props.q.max ?? Infinity, Math.max(props.q.min ?? 0, x))
function move(d: 1 | -1) {
  const x = now.value ?? props.q.min ?? 0
  // Off the grid, the first step lands on it.
  const next =
    d > 0
      ? Math.floor(x / by.value) * by.value + by.value
      : Math.ceil(x / by.value) * by.value - by.value
  value.value = String(clamp(next))
}
/** Shown with the language's separators, regrouped as the writer types; kept once they leave. */
const shown = computed(() => (now.value === null ? '' : n(now.value, 'count')))
const grouping = (e: Event) => regroup(e.target as HTMLInputElement, (x) => n(x, 'count'))
/**
 * A number typed by hand is kept within the bounds, as − and + keep it, once the writer leaves: on
 * its change, and on its blur, as the screen leaves the field before it goes (Cmd+Enter, Escape).
 */
function typed(e: Event) {
  const el = e.target as HTMLInputElement
  const x = numberOf(el.value)
  value.value = x === null ? '' : String(clamp(x))
  // The same value as before leaves the field as typed: it shows the number kept.
  el.value = shown.value
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    e.preventDefault()
    move(e.key === 'ArrowUp' ? 1 : -1)
  }
}
</script>

<template>
  <div class="number">
    <span class="box">
      <button
        type="button"
        class="step"
        :aria-label="t('home.create.setup.less')"
        :disabled="now !== null && q.min !== undefined && now <= q.min"
        @click="move(-1)"
      >
        <Minus :size="14" :stroke-width="2" aria-hidden="true" />
      </button>
      <input
        :id="id"
        class="field"
        inputmode="numeric"
        autocomplete="off"
        :value="shown"
        :data-testid="testid"
        @beforeinput="skipSeparator"
        @input="grouping"
        @change="typed"
        @blur="typed"
        @keydown="onKey"
      />
      <button
        type="button"
        class="step"
        :aria-label="t('home.create.setup.more')"
        :disabled="now !== null && q.max !== undefined && now >= q.max"
        @click="move(1)"
      >
        <Plus :size="14" :stroke-width="2" aria-hidden="true" />
      </button>
    </span>
    <!-- The unit, and under it what follows from the number. -->
    <span v-if="q.unit || hint" class="beside">
      <span v-if="q.unit" class="unit">{{ q.unit }}</span>
      <span v-if="hint" class="hint">{{ hint }}</span>
    </span>
  </div>
</template>

<style scoped>
.number {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2) var(--space-3);
}
.box {
  display: inline-flex;
  align-items: center;
  border: 1px solid var(--field-edge);
  border-radius: var(--radius-md);
  background: var(--lift);
}
.box:focus-within {
  border-color: var(--field-edge-hover);
}
.step {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border: 0;
  background: none;
  color: var(--ink-muted);
  cursor: pointer;
}
.step:hover:not(:disabled) {
  color: var(--ink);
  background: var(--hover);
}
.step:disabled {
  opacity: 0.4;
  cursor: default;
}
.field {
  width: 96px;
  height: 34px;
  border: 0;
  background: none;
  text-align: center;
  font: var(--type-ui-body-strong);
  font-variant-numeric: tabular-nums;
  color: var(--ink);
  outline: none;
}
.beside {
  display: flex;
  flex-direction: column;
}
.unit {
  font: var(--type-ui-body);
  color: var(--ink);
}
.hint {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
</style>
