<script setup lang="ts">
import type { Lens } from '@shiro/core'
import { nextTick, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePlatform } from '../../platform'
import { useShortcutsStore } from '../../stores/shortcuts'
import LensIcon from '../base/LensIcon.vue'
import ItemMenu from '../menu/ItemMenu.vue'
import LensMenuItems from '../menu/LensMenuItems.vue'
import { useNotebookName } from '../../composables/useNotebookName'
import { folderMenu } from '../../drop/itemDrag'
import { vItemSpring, type SpringOptions } from '../../drop/itemSpring'

// The lens pill: the active lens is a sheet-coloured tab that grows into the sheet with concave
// corners. Switching lens slides the tab (180ms); the sheet stays put. A right-click on a lens
// offers to open it here or in a new tab (docs/design, "Menus").
const props = defineProps<{
  lenses: Lens[]
  active: Lens | null
  /** Shortcut number per lens, when the pill shows fewer lenses than the lens keys (Control or Alt and 1 to 4) cover. */
  numbers?: Partial<Record<Lens, number>>
}>()
/** With Cmd or Ctrl, or the middle button, the lens opens in a new tab. */
const emit = defineEmits<{ select: [lens: Lens, newTab?: boolean] }>()
const { t } = useI18n()
const notebookName = useNotebookName()
/** A lens's name; the Notebook's is the book's own word for it. */
const lensLabel = (l: string) =>
  l === 'world' || l === 'research' ? notebookName.value : t(`lens.${l}`)
const platform = usePlatform()
const shortcuts = useShortcutsStore()

const buttons = ref<Record<string, HTMLElement>>({})
const tabTop = ref(0)
const ready = ref(false)

function place() {
  const el = props.active ? buttons.value[props.active] : undefined
  if (el) tabTop.value = el.offsetTop
}

onMounted(() => {
  place()
  // Let the first position land before transitions start, so the tab does not slide in on load.
  requestAnimationFrame(() => (ready.value = true))
})
watch(
  () => [props.active, props.lenses],
  () => nextTick(place),
)

/** "Write (⌘2)", or the lens alone once the writer took its keys away. */
function title(lens: Lens, i: number): string {
  const keys = shortcuts.show(`lens-${props.numbers?.[lens] ?? i + 1}`, platform.mac)
  return keys ? t('lens.shortcut', { lens: lensLabel(lens), keys }) : lensLabel(lens)
}

function setRef(lens: Lens, el: unknown) {
  if (el instanceof HTMLElement) buttons.value[lens] = el
}

const isNotebook = (l: Lens) => l === 'world' || l === 'research'
/**
 * While an item of the book's is dragged: resting on the Notebook opens it, letting go there asks
 * for a folder (NotebookFolderMenu); resting on Write brings Write back.
 */
function spring(lens: Lens): SpringOptions {
  const open = lens === props.active ? null : () => emit('select', lens)
  if (isNotebook(lens))
    return {
      open,
      hint: t(open ? 'drag.hold.notebook' : 'drag.chooseFolder', { notebook: notebookName.value }),
      drop: (item, copy, at) => (folderMenu.value = { item, copy, at }),
    }
  if (lens === 'write') return { open, hint: t('drag.hold.write') }
  return { hint: '' }
}

function onKeydown(e: KeyboardEvent, index: number) {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
  e.preventDefault()
  const next =
    (index + (e.key === 'ArrowDown' ? 1 : -1) + props.lenses.length) % props.lenses.length
  buttons.value[props.lenses[next]!]?.focus()
}
</script>

<template>
  <nav class="pill" :aria-label="t('lens.label')">
    <span
      class="tab"
      :class="{ ready, hidden: !active }"
      :style="{ transform: `translateY(${tabTop}px)` }"
      aria-hidden="true"
    />
    <template v-for="(lens, i) in lenses" :key="lens">
      <span v-if="lens === 'publish'" class="divider" aria-hidden="true" />
      <ItemMenu testid="lens-menu">
        <button
          :ref="(el) => setRef(lens, el)"
          v-item-spring="spring(lens)"
          type="button"
          class="lens"
          :class="{ on: lens === active }"
          :aria-current="lens === active ? 'page' : undefined"
          :title="title(lens, i)"
          :data-lens="lens"
          @click="emit('select', lens, $event.metaKey || $event.ctrlKey)"
          @auxclick="$event.button === 1 && emit('select', lens, true)"
          @keydown="onKeydown($event, i)"
        >
          <LensIcon :name="lens" />
          <span>{{ lensLabel(lens) }}</span>
        </button>
        <template #items>
          <LensMenuItems :name="lensLabel(lens)" @open="(tab) => emit('select', lens, tab)" />
        </template>
      </ItemMenu>
    </template>
  </nav>
</template>

<style scoped>
.pill {
  position: relative;
  align-self: stretch;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 16px 0 16px 6px;
  border-radius: 20px 0 0 20px;
  background: var(--rail);
}

.lens {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  width: var(--lens-size);
  height: var(--lens-size);
  padding: 0;
  border: 0;
  border-radius: 14px;
  background: transparent;
  color: var(--rail-fg);
  font: var(--type-lens-label);
  transition:
    background var(--dur-press) var(--ease),
    color var(--dur-press) var(--ease);
}
.lens:hover,
.lens[data-menu-open] {
  background: var(--hover);
  color: var(--ink);
}
.lens.on,
.lens.on:hover,
.lens.on[data-menu-open] {
  background: transparent;
  color: var(--ink);
}

/* The tab: 62px wide so it reaches the sheet, rounded on the left, concave corners above and below. */
.tab {
  position: absolute;
  top: 0;
  left: 6px;
  width: 62px;
  height: var(--lens-size);
  border-radius: 14px 0 0 14px;
  background: var(--sheet);
  pointer-events: none;
}
.tab.ready {
  transition:
    transform var(--dur-slide) var(--ease),
    opacity var(--dur-slide) var(--ease);
}
.tab.hidden {
  opacity: 0;
}
.tab::before,
.tab::after {
  content: '';
  position: absolute;
  right: 0;
  width: 14px;
  height: 14px;
}
.tab::before {
  top: -14px;
  background: radial-gradient(circle at 0 0, transparent 13.5px, var(--sheet) 14px);
}
.tab::after {
  bottom: -14px;
  background: radial-gradient(circle at 0 100%, transparent 13.5px, var(--sheet) 14px);
}

.divider {
  display: block;
  width: 28px;
  height: 1px;
  margin: 6px 20px 6px 14px;
  background: var(--line-strong);
}

@media (prefers-reduced-motion: reduce) {
  .tab.ready {
    transition: opacity var(--dur-slide) var(--ease);
  }
}

/* The rail on the right (App.vue sets data-rail): the pill and its tab mirrored, reaching left. */
:root[data-rail='right'] .pill {
  padding: 16px 6px 16px 0;
  border-radius: 0 20px 20px 0;
}
:root[data-rail='right'] .tab {
  left: auto;
  right: 6px;
  border-radius: 0 14px 14px 0;
}
:root[data-rail='right'] .tab::before,
:root[data-rail='right'] .tab::after {
  right: auto;
  left: 0;
}
:root[data-rail='right'] .tab::before {
  background: radial-gradient(circle at 100% 0, transparent 13.5px, var(--sheet) 14px);
}
:root[data-rail='right'] .tab::after {
  background: radial-gradient(circle at 100% 100%, transparent 13.5px, var(--sheet) 14px);
}
:root[data-rail='right'] .divider {
  margin: 6px 14px 6px 20px;
}
</style>
