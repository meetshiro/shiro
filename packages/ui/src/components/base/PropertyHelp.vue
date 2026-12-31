<script setup lang="ts">
import { CircleQuestionMark } from 'lucide-vue-next'
import { onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTooltip } from '../../composables/useTooltip'
import Tooltip from './Tooltip.vue'

/**
 * The question mark beside a property's name that says what the property is for: Shiro's words
 * for Shiro's own properties, the writer's for theirs (Properties › Help). It shows on the row the
 * pointer is on, or that holds the focus (a parent with `help-row`), and always on touch screens,
 * where a tap opens its card. A screen reader hears the help with the button.
 */
const props = defineProps<{
  /** The property's name, as the row shows it. */
  name: string
  /** What it is for; nothing renders without it. */
  help?: string
}>()

const { t } = useI18n()
const tip = useTooltip()

/** Opened by a click or a tap: it stays when the pointer leaves, until a click elsewhere. */
const pinned = ref(false)
/** A click or a tap pins the card open, or closes it; it never reaches the row's control. */
function toggle(e: MouseEvent) {
  e.preventDefault()
  e.stopPropagation()
  if (pinned.value) return close()
  pinned.value = true
  tip.show(e.currentTarget as HTMLElement, true)
}
function close() {
  pinned.value = false
  tip.dismiss()
}
function leave() {
  if (!pinned.value) tip.hide()
}
// A tap anywhere else closes a card a tap opened.
function away(e: PointerEvent) {
  if (!tip.anchor.value?.contains(e.target as Node | null)) close()
}
watch(tip.anchor, (a) => {
  if (!a) pinned.value = false
  if (a) addEventListener('pointerdown', away, true)
  else removeEventListener('pointerdown', away, true)
})
onBeforeUnmount(() => removeEventListener('pointerdown', away, true))
function enter(e: PointerEvent) {
  if (e.pointerType === 'mouse' || e.pointerType === 'pen') tip.show(e.currentTarget as HTMLElement)
}
function focus(e: FocusEvent) {
  const el = e.currentTarget as HTMLElement
  if (el.matches(':focus-visible')) tip.show(el, true)
}
</script>

<template>
  <button
    v-if="props.help"
    type="button"
    class="help-dot tap"
    :class="{ open: !!tip.anchor.value }"
    :aria-label="t('fields.helpAbout', { name: props.name })"
    :aria-description="props.help"
    data-testid="property-help"
    @click="toggle"
    @pointerenter="enter"
    @pointerleave="leave"
    @focus="focus"
    @blur="leave"
  >
    <CircleQuestionMark :size="14" :stroke-width="1.8" aria-hidden="true" />
  </button>
  <Tooltip :id="tip.id" :anchor="tip.anchor.value" :label="props.name" :hint="props.help" />
</template>

<style>
/* Unscoped: a row with `help-row` brings its question mark out while pointed at or focused. */
.help-dot {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  margin-left: 2px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: none;
  color: var(--ink-faint);
  cursor: help;
  opacity: 0;
  transition:
    opacity 120ms var(--ease),
    color 120ms var(--ease);
}
.help-row:hover .help-dot,
.help-row:focus-within .help-dot,
.help-dot:focus-visible,
.help-dot.open {
  opacity: 1;
}
.help-dot:hover,
.help-dot.open {
  color: var(--ink);
}
@media (hover: none) {
  .help-dot {
    opacity: 1;
  }
}
@media (prefers-reduced-motion: reduce) {
  .help-dot {
    transition: none;
  }
}
</style>
