<script setup lang="ts">
import type { BreakLook } from '@shiro/core'
import { computed, nextTick, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { BREAK_CHOICES, isLook, lookOf, type BreakChoice } from '../../composables/useSceneBreak'
import BreakMark from './BreakMark.vue'

// The section break's styles, from its toolbar in Write: Shiro's ornaments and text marks. Pointing
// at one shows it on every break in the text; choosing it changes the book's style. Arrow keys
// move between them; Escape goes back to the text.
const props = defineProps<{
  /** The look the book has now. */
  look: BreakLook
  nameOf: (l: BreakLook) => string
  /** Put the keyboard on the chosen style when opened. */
  autofocus?: boolean
}>()
const emit = defineEmits<{
  preview: [choice: BreakChoice | null]
  pick: [choice: BreakChoice]
  close: []
}>()
const { t } = useI18n()

const COLUMNS = 4
const opts = ref<HTMLButtonElement[]>([])
const chosen = computed(() => BREAK_CHOICES.findIndex((c) => isLook(c, props.look)))
const at = ref(Math.max(0, chosen.value))
const pointed = ref<number | null>(null)
const shown = computed(() => {
  const i = pointed.value ?? chosen.value
  return i < 0 ? props.nameOf(props.look) : props.nameOf(lookOf(BREAK_CHOICES[i]!))
})

function point(i: number | null) {
  pointed.value = i
  emit('preview', i === null ? null : BREAK_CHOICES[i]!)
}

function onKey(e: KeyboardEvent) {
  const n = BREAK_CHOICES.length
  const step: Record<string, number> = {
    ArrowLeft: -1,
    ArrowRight: 1,
    ArrowUp: -COLUMNS,
    ArrowDown: COLUMNS,
  }
  let next: number | null = null
  if (e.key in step) next = Math.min(n - 1, Math.max(0, at.value + step[e.key]!))
  else if (e.key === 'Home') next = 0
  else if (e.key === 'End') next = n - 1
  else if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    point(null)
    emit('close')
    return
  }
  if (next === null) return
  e.preventDefault()
  at.value = next
  opts.value[next]?.focus()
}

onMounted(() => {
  if (props.autofocus) void nextTick(() => opts.value[at.value]?.focus())
})
</script>

<template>
  <div class="break-styles">
    <p class="head">{{ t('write.sceneBreak.style') }}</p>
    <div
      class="grid"
      role="radiogroup"
      :aria-label="t('write.sceneBreak.style')"
      @keydown="onKey"
      @mouseleave="point(null)"
    >
      <button
        v-for="(c, i) in BREAK_CHOICES"
        :key="'ornament' in c ? c.ornament : `text:${c.text}`"
        ref="opts"
        type="button"
        role="radio"
        class="opt"
        :aria-checked="i === chosen"
        :aria-label="nameOf(lookOf(c))"
        :title="nameOf(lookOf(c))"
        :tabindex="i === at ? 0 : -1"
        :data-testid="`break-style-${'ornament' in c ? c.ornament : i}`"
        @mouseenter="point(i)"
        @focus="((at = i), point(i))"
        @blur="point(null)"
        @click="emit('pick', c)"
      >
        <BreakMark :look="lookOf(c)" />
      </button>
    </div>
    <p class="name" aria-live="polite">{{ shown }}</p>
    <p class="note">{{ t('write.sceneBreak.everywhere') }}</p>
  </div>
</template>

<style scoped>
.break-styles {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 288px;
  max-width: calc(100 * var(--vw) - 32px);
  padding: 6px;
  white-space: normal;
}
.head {
  margin: 0;
  font: var(--type-ui-label);
  color: var(--ink-faint);
}
.grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
}
.opt {
  display: grid;
  place-items: center;
  height: 48px;
  padding: 4px 6px;
  border: 1px solid var(--line);
  border-radius: calc(var(--radius-md) - 4px);
  background: var(--sheet);
  color: var(--ink);
  overflow: hidden;
}
.opt:hover {
  border-color: var(--line-control);
}
.opt[aria-checked='true'] {
  border-color: var(--ai);
  box-shadow: inset 0 0 0 1px var(--ai);
  color: var(--ai);
}
.opt:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
.name {
  margin: 0;
  font: var(--type-ui-body-strong);
  color: var(--ink);
  min-height: 20px;
}
.note {
  margin: 0;
  padding-top: 8px;
  border-top: 1px solid var(--line);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
</style>
