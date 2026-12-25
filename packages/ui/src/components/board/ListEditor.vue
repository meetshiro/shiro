<script setup lang="ts">
import { parseShift, shiftText } from '@shiro/core'
import { Check } from 'lucide-vue-next'
import { computed, nextTick, onMounted, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWorkspaceStore } from '../../stores/workspace'
import { pageWindow } from '../../uiZoom'
import RichField from '../base/RichField.vue'

// A List mode cell being edited (docs/board, "List"): it opens over the cell, the cell's own size,
// and closes on Enter, Tab or a click elsewhere, which keep what was typed, or Escape, which drops
// it. A one-line value offers what other scenes hold (names, places); a choice is a short list
// found by typing; a long value is a box that grows, a scene's description a rich text field that
// grows (formatted, kept as Markdown); a value shift is its value and its turn.
export interface EditorOption {
  value: string
  label: string
  /** A colour dot before it (a label, a status step). */
  color?: string
}
export type EditorHow = 'enter' | 'tab' | 'back' | 'blur'

const props = defineProps<{
  kind: 'text' | 'long' | 'rich' | 'choice' | 'shift'
  /** The cell's box, in the page's own pixels (the list reads it through uiZoom). */
  rect: { left: number; top: number; width: number; height: number }
  value: string
  label: string
  options?: EditorOption[]
  suggestions?: string[]
  inputType?: 'text' | 'number' | 'date'
  /** What was typed to open it, which takes the value's place. */
  typed?: string
  /** How many scenes the edit goes to, when more than one is chosen. */
  many?: number
}>()
const emit = defineEmits<{ commit: [value: string, how: EditorHow]; cancel: [] }>()
const { t } = useI18n()
const workspace = useWorkspaceStore()
const uid = useId()

const root = ref<HTMLElement | null>(null)
const field = ref<HTMLInputElement | HTMLTextAreaElement | null>(null)
const rich = ref<InstanceType<typeof RichField>>()
/** A box where Enter keeps the value and Shift+Enter starts a new line. */
const lines = computed(() => props.kind === 'long' || props.kind === 'rich')
const text = ref(
  props.typed ??
    (props.kind === 'shift'
      ? (parseShift(props.value)?.value ?? '')
      : props.kind === 'choice'
        ? ''
        : props.value),
)
let done = false

// ---------------------------------------------------------------- a choice, or suggestions

/** A long choice list is found by typing; a choice opened by a letter starts filtered by it. */
const filtering = computed(() => props.kind === 'choice' && (props.options?.length ?? 0) > 6)

const list = computed<EditorOption[]>(() => {
  const q = filtering.value ? text.value.trim().toLowerCase() : ''
  if (props.kind === 'choice') {
    const all = props.options ?? []
    return q ? all.filter((o) => o.label.toLowerCase().includes(q)) : all
  }
  if (props.kind === 'shift') return props.options ?? []
  if (props.kind !== 'text' || !props.suggestions?.length) return []
  // Names: what follows the last comma is what is being typed.
  const part = text.value.split(',').pop()!.trim().toLowerCase()
  if (!part) return []
  return props.suggestions
    .filter((s) => s.toLowerCase().includes(part) && s.toLowerCase() !== part)
    .slice(0, 6)
    .map((s) => ({ value: s, label: s }))
})
const current = computed(() =>
  props.kind === 'shift'
    ? (() => {
        const s = parseShift(props.value)
        return s ? `${s.from}${s.to}` : ''
      })()
    : props.value,
)
const active = ref(-1)
function startActive() {
  // A choice opened by a letter starts on the first option that begins with it.
  const typed = props.kind === 'choice' && !filtering.value ? (props.typed ?? '').toLowerCase() : ''
  const i = typed
    ? list.value.findIndex((o) => o.label.toLowerCase().startsWith(typed))
    : list.value.findIndex((o) => o.value === current.value)
  active.value = props.kind === 'text' ? -1 : Math.max(0, i)
}
const optionId = (i: number) => `${uid}-o${i}`

onMounted(async () => {
  startActive()
  await nextTick()
  if (rich.value) return rich.value.focus('end')
  const el = field.value ?? root.value
  el?.focus()
  if (field.value && !props.typed) field.value.select?.()
  if (field.value instanceof HTMLTextAreaElement) grow()
})

function grow() {
  const el = field.value
  if (!(el instanceof HTMLTextAreaElement)) return
  el.style.height = 'auto'
  el.style.height = `${Math.min(el.scrollHeight, 320)}px`
}

function commit(how: EditorHow, value?: string) {
  if (done) return
  done = true
  if (value !== undefined) return emit('commit', value, how)
  if (props.kind === 'choice') {
    const o = list.value[active.value]
    return o && o.value !== props.value
      ? emit('commit', o.value, how)
      : emit('commit', props.value, how)
  }
  if (props.kind === 'shift') {
    const o = list.value[active.value]
    return emit('commit', shiftOf(o?.value ?? current.value), how)
  }
  emit('commit', text.value, how)
}
function cancel() {
  if (done) return
  done = true
  emit('cancel')
}
/** A value shift as front matter keeps it, from the turn chosen and the value typed. */
function shiftOf(turn: string): string {
  if (!turn) return ''
  return shiftText({
    value: text.value.trim(),
    from: turn[0] === '+' ? '+' : '-',
    to: turn[1] === '+' ? '+' : '-',
  })
}
function pick(o: EditorOption) {
  if (props.kind === 'text') {
    // A suggestion finishes the name being typed.
    const parts = text.value.split(',')
    parts[parts.length - 1] = (parts.length > 1 ? ' ' : '') + o.value
    text.value = parts.join(',')
    active.value = -1
    void nextTick(() => field.value?.focus())
    return
  }
  if (props.kind === 'shift') return commit('enter', shiftOf(o.value))
  commit('enter', o.value)
}

function onKey(e: KeyboardEvent) {
  if (e.isComposing) return
  const n = list.value.length
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    return cancel()
  }
  if (
    (e.key === 'ArrowDown' || e.key === 'ArrowUp') &&
    n &&
    !(field.value instanceof HTMLTextAreaElement)
  ) {
    e.preventDefault()
    const d = e.key === 'ArrowDown' ? 1 : -1
    active.value = active.value < 0 ? (d > 0 ? 0 : n - 1) : (active.value + d + n) % n
    return
  }
  if (e.key === 'Enter') {
    if (lines.value && e.shiftKey) return
    // Before a rich field hears it: there Enter would start a paragraph.
    e.preventDefault()
    e.stopPropagation()
    const o = list.value[active.value]
    if (props.kind === 'text' && o) return pick(o)
    return commit('enter')
  }
  if (e.key === 'Tab') {
    e.preventDefault()
    e.stopPropagation()
    return commit(e.shiftKey ? 'back' : 'tab')
  }
}
function onFocusOut(e: FocusEvent) {
  const to = e.relatedTarget
  if (to instanceof Node && root.value?.contains(to)) return
  commit('blur')
}

const width = computed(() =>
  Math.max(props.rect.width + 2, lines.value ? 380 : props.kind === 'text' ? 220 : 260),
)
/** Kept inside the window: a cell near its right edge opens its editor toward the left. */
const left = computed(() => {
  const max = (typeof window === 'undefined' ? 1e4 : pageWindow().width) - width.value - 8
  return Math.max(8, Math.min(props.rect.left - 1, max))
})
</script>

<template>
  <div
    ref="root"
    class="list-editor"
    :class="kind"
    :style="{
      left: `${left}px`,
      top: `${rect.top - 1}px`,
      width: `${width}px`,
      '--cell-h': `${rect.height + 2}px`,
    }"
    tabindex="-1"
    data-testid="list-editor"
    @keydown.capture="onKey"
    @focusout="onFocusOut"
    @mousedown.stop
  >
    <RichField
      v-if="kind === 'rich'"
      ref="rich"
      v-model="text"
      class="field rich"
      :lang="workspace.vault?.project.language"
      :label="label"
      testid="list-editor-rich"
    />
    <textarea
      v-else-if="kind === 'long'"
      ref="field"
      v-model="text"
      class="field"
      rows="2"
      :aria-label="label"
      @input="grow"
    />
    <input
      v-else-if="kind === 'text' || kind === 'shift' || filtering"
      ref="field"
      v-model="text"
      class="field"
      :type="inputType ?? 'text'"
      :aria-label="kind === 'shift' ? t('board.shift.stake') : label"
      :placeholder="
        kind === 'shift' ? t('board.shift.stake') : kind === 'choice' ? t('board.table.find') : ''
      "
      role="combobox"
      :aria-expanded="list.length > 0"
      :aria-controls="`${uid}-list`"
      :aria-activedescendant="active >= 0 && list[active] ? optionId(active) : undefined"
      autocomplete="off"
      spellcheck="false"
    />
    <p v-else class="field still" :aria-label="label" tabindex="-1">{{ label }}</p>
    <ul
      v-if="list.length"
      :id="`${uid}-list`"
      class="options"
      role="listbox"
      :aria-label="kind === 'shift' ? t('board.shift.turn') : label"
    >
      <li
        v-for="(o, i) in list"
        :id="optionId(i)"
        :key="o.value"
        role="option"
        class="option"
        :class="{ active: i === active }"
        :aria-selected="i === active"
        :data-option="o.value"
        @mousedown.prevent
        @mouseenter="active = i"
        @click="pick(o)"
      >
        <i v-if="o.color" class="dot" :style="{ background: o.color }" aria-hidden="true" />
        <span class="name">{{ o.label }}</span>
        <Check
          v-if="o.value === current && kind !== 'text'"
          :size="14"
          :stroke-width="2"
          aria-hidden="true"
        />
      </li>
    </ul>
    <p class="keys" aria-hidden="true">
      <span v-if="many && many > 1" class="many">{{ t('board.table.many', { n: many }) }}</span>
      <span><kbd>↵</kbd>{{ t('board.table.keep') }}</span>
      <span v-if="lines"><kbd>⇧↵</kbd>{{ t('board.table.newLine') }}</span>
      <span><kbd>Esc</kbd>{{ t('board.composerCancel') }}</span>
    </p>
  </div>
</template>

<style scoped>
.list-editor {
  position: fixed;
  z-index: 70;
  display: flex;
  flex-direction: column;
  border-radius: 8px;
  background: var(--card);
  box-shadow:
    var(--shadow-float),
    0 0 0 1.5px var(--focus);
  overflow: hidden;
  animation: editor-in var(--dur-fast, 120ms) var(--ease-out);
}
@keyframes editor-in {
  from {
    opacity: 0;
    transform: scale(0.98);
  }
}
.field {
  display: block;
  width: 100%;
  min-height: var(--cell-h);
  margin: 0;
  padding: 7px 10px;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body);
  resize: none;
}
/* A description grows with its text, as the text box does, up to a height it then scrolls in. */
.field.rich {
  max-height: 320px;
  overflow-y: auto;
}
.field.still {
  min-height: 0;
  padding: 6px 10px 5px;
  font: var(--type-ui-caption);
  color: var(--ink-faint);
}
.choice .field,
.shift .field {
  border-bottom: 1px solid var(--line);
}
.options {
  max-height: 260px;
  margin: 0;
  padding: 4px;
  overflow: auto;
  list-style: none;
}
.text .options {
  border-top: 1px solid var(--line);
}
.option {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 30px;
  padding: 0 8px;
  border-radius: 6px;
  color: var(--ink);
  font: var(--type-ui-body);
  cursor: pointer;
}
.option.active {
  background: var(--hover);
}
.option .name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dot {
  width: 8px;
  height: 8px;
  flex: none;
  border-radius: 50%;
}
.keys {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  margin: 0;
  padding: 5px 10px 6px;
  border-top: 1px solid var(--line);
  font: var(--type-ui-caption);
  color: var(--ink-faint);
}
.keys kbd {
  margin-right: 4px;
  font: inherit;
  font-weight: 600;
  color: var(--ink-muted);
}
.many {
  font-weight: 600;
  color: var(--ai);
}
@media (prefers-reduced-motion: reduce) {
  .list-editor {
    animation: none;
  }
}
</style>
