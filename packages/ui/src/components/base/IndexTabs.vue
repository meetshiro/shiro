<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, useId, useTemplateRef, watch } from 'vue'

/** One tab. `dot` marks a tab with something in it (a connected tool, a filled section). */
export interface IndexTab {
  id: string
  label: string
  dot?: boolean
  /** What the dot means, for its tooltip and screen readers. */
  dotLabel?: string
  testid?: string
}

// Tabs like a binder's dividers: the lit tab is cut from the same sheet as the page under it,
// with soft inward corners where they meet, so a tab and its content read as one object. The lit
// sheet glides to the tab you pick. Use it where tabs switch a whole panel sitting right under
// them (on an island, the page is the sheet); a bare switch in a toolbar stays .shiro-segmented.
// The default slot is the page; the `icon` slot puts a mark before each label, and `end` holds
// buttons after the tabs (a "+" that adds one, a menu for the lit one).
const props = defineProps<{ tabs: IndexTab[]; active: string; label: string }>()
const emit = defineEmits<{ select: [id: string] }>()

const uid = useId()
const row = useTemplateRef<HTMLDivElement>('row')
const lit = ref({ left: 0, width: 0, first: true, ready: false })

function measure() {
  const el = row.value?.querySelector<HTMLElement>(`[data-tab="${CSS.escape(props.active)}"]`)
  if (!el) return
  lit.value = {
    left: el.offsetLeft,
    width: el.offsetWidth,
    first: el.offsetLeft === 0,
    ready: lit.value.ready,
  }
}

function pick(id: string) {
  if (id !== props.active) emit('select', id)
}

/** Arrows, Home and End move between tabs and pick them, as a tab list does. */
function onKey(e: KeyboardEvent) {
  const i = props.tabs.findIndex((x) => x.id === props.active)
  const n = props.tabs.length
  const to =
    e.key === 'ArrowRight'
      ? (i + 1) % n
      : e.key === 'ArrowLeft'
        ? (i - 1 + n) % n
        : e.key === 'Home'
          ? 0
          : e.key === 'End'
            ? n - 1
            : -1
  if (to < 0) return
  e.preventDefault()
  const id = props.tabs[to]!.id
  pick(id)
  void nextTick(() =>
    row.value?.querySelector<HTMLElement>(`[data-tab="${CSS.escape(id)}"]`)?.focus(),
  )
}

watch(
  () => [props.active, props.tabs.map((x) => `${x.id}:${x.label}:${x.dot}`).join()],
  () => void nextTick(measure),
)
let observer: ResizeObserver | undefined
onMounted(() => {
  measure()
  // The first placement does not glide in from the left edge.
  requestAnimationFrame(() => (lit.value = { ...lit.value, ready: true }))
  if (typeof ResizeObserver !== 'undefined' && row.value) {
    observer = new ResizeObserver(measure)
    observer.observe(row.value)
  }
  void document.fonts?.ready.then(measure)
})
onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <div class="index-tabs" :class="{ 'first-lit': lit.first, ready: lit.ready }">
    <div class="index-head">
      <div ref="row" class="index-row" role="tablist" :aria-label="label" @keydown="onKey">
        <span
          class="index-lit"
          :class="{ first: lit.first }"
          :style="{ left: `${lit.left}px`, width: `${lit.width}px` }"
          aria-hidden="true"
        />
        <button
          v-for="x in tabs"
          :id="`${uid}-tab-${x.id}`"
          :key="x.id"
          type="button"
          role="tab"
          class="index-tab"
          :aria-selected="active === x.id"
          :aria-controls="`${uid}-page`"
          :tabindex="active === x.id ? 0 : -1"
          :data-tab="x.id"
          :data-testid="x.testid"
          @click="pick(x.id)"
        >
          <slot name="icon" :tab="x" />
          {{ x.label }}
          <i
            v-if="x.dot"
            class="index-dot"
            :title="x.dotLabel"
            :aria-label="x.dotLabel"
            role="img"
          />
        </button>
      </div>
      <!-- After the tabs, outside the tab list: buttons that add or act on tabs. -->
      <div v-if="$slots.end" class="index-end"><slot name="end" /></div>
    </div>
    <div
      :id="`${uid}-page`"
      class="index-page"
      role="tabpanel"
      :aria-labelledby="`${uid}-tab-${active}`"
    >
      <div :key="active" class="index-content">
        <slot />
      </div>
    </div>
  </div>
</template>

<style scoped>
.index-tabs {
  --index-page: var(--sheet);
  --index-radius: 14px;
  --index-foot: 12px;
  min-width: 0;
}
.index-head {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}
.index-end {
  flex: none;
  display: flex;
  align-items: center;
  gap: 2px;
}
.index-row {
  position: relative;
  flex: 0 1 auto;
  min-width: 0;
  display: flex;
  gap: 2px;
  /* Room for the outer foot of a tab at either end. */
  padding-right: var(--index-foot);
  overflow-x: auto;
  scrollbar-width: none;
}
.index-row::-webkit-scrollbar {
  display: none;
}

/* The lit sheet: one shape that glides under the tabs, joined to the page by inward corners.
   It glides on left, not transform: a transform animation gets its own GPU layer in WebKit, and
   the labels it crosses were painted under that layer, so they vanished mid-glide. The width
   lays out every frame anyway. */
.index-lit {
  position: absolute;
  top: 0;
  bottom: 0;
  border-radius: 12px 12px 0 0;
  background: var(--index-page);
  pointer-events: none;
}
.ready .index-lit {
  transition:
    left 0.28s cubic-bezier(0.3, 1.25, 0.5, 1),
    width 0.28s cubic-bezier(0.3, 1.25, 0.5, 1);
}
.index-lit::before,
.index-lit::after {
  content: '';
  position: absolute;
  bottom: 0;
  width: var(--index-foot);
  height: var(--index-foot);
}
.index-lit::before {
  left: calc(-1 * var(--index-foot));
  background: radial-gradient(
    circle at 0 0,
    transparent calc(var(--index-foot) - 0.5px),
    var(--index-page) var(--index-foot)
  );
}
.index-lit::after {
  right: calc(-1 * var(--index-foot));
  background: radial-gradient(
    circle at 100% 0,
    transparent calc(var(--index-foot) - 0.5px),
    var(--index-page) var(--index-foot)
  );
}
.index-lit.first::before {
  display: none;
}

.index-tab {
  position: relative;
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 36px;
  padding: 0 14px 0 12px;
  border: 0;
  border-radius: 12px 12px 0 0;
  background: transparent;
  color: var(--ink-muted);
  font: var(--type-ui-body-strong);
  white-space: nowrap;
  cursor: pointer;
}
@media (pointer: coarse) {
  .index-tab {
    height: var(--touch-target);
  }
}
.index-tab:hover:not([aria-selected='true']) {
  color: var(--ink);
  background: var(--hover);
}
.index-tab[aria-selected='true'] {
  color: var(--ink);
}
.index-tab:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
}
.index-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--success);
}

.index-page {
  min-width: 0;
  padding: var(--space-4);
  border-radius: var(--index-radius);
  background: var(--index-page);
}
.ready .index-page {
  transition: border-top-left-radius 0.2s;
}
.first-lit .index-page {
  border-top-left-radius: 0;
}
.ready .index-content {
  animation: index-in 0.2s ease-out;
}
@keyframes index-in {
  from {
    opacity: 0;
    transform: translateY(2px);
  }
}

@media (prefers-reduced-motion: reduce) {
  .ready .index-lit,
  .ready .index-page {
    transition: none;
  }
  .ready .index-content {
    animation: none;
  }
}
[data-contrast='high'] .index-tab[aria-selected='true'] {
  text-decoration: underline;
  text-underline-offset: 6px;
}
</style>
