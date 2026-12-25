<script setup lang="ts">
import { onClickOutside, usePreferredReducedMotion } from '@vueuse/core'
import { Feather, Image, Music, Type } from 'lucide-vue-next'
import { PopoverAnchor, PopoverContent, PopoverPortal, PopoverRoot } from 'reka-ui'
import { computed, onBeforeUnmount, onMounted, ref, type Component } from 'vue'
import { useI18n } from 'vue-i18n'
import type { FocusSection } from '../../focus/page'
import BrandArt from '../base/BrandArt.vue'
import FocusChooser from './FocusChooser.vue'
import FocusControls from './FocusControls.vue'
import FocusNook from './FocusNook.vue'

// Focus's master settings (docs/focus/README.md): an ensō in the corner. A click turns the ensō and
// grows it into a large ring round the corner, with four leaves of the page's glass against it,
// each an icon and a name: the nook, the sound, the page and the writing. Each opens everything
// about it: the nook as a column up the window's right edge, the others in a panel beside the
// ring. Closing shrinks the ring back onto the button.
// The tab on the page's edge holds shortcuts to some of the same.
defineProps<{ quiet: boolean }>()
const { t } = useI18n()

type Part = 'nook' | 'sound' | 'page' | 'writing'
/** The ensō's centre from the window's right and bottom, as its CSS places it. */
const CENTRE = { right: 20 + 22, bottom: 16 + 22 }
/**
 * The leaves, bottom to top, one row each (34px, 6px apart). `right` and `bottom` are the leaf's
 * near corner from the window's: on each row it sits 12px outside the large ensō's ink, which
 * reaches about 126px from its centre, so the leaves' edge follows the ring.
 */
const PARTS: {
  name: Part
  sections: FocusSection[]
  icon: Component
  right: number
  bottom: number
}[] = [
  { name: 'writing', sections: ['sprint', 'writing'], icon: Feather, right: 180, bottom: 44 },
  { name: 'sound', sections: ['sound', 'keys'], icon: Music, right: 172, bottom: 84 },
  { name: 'page', sections: ['font', 'size', 'look'], icon: Type, right: 150, bottom: 124 },
  { name: 'nook', sections: ['backdrop'], icon: Image, right: 98, bottom: 164 },
]
const leaves = computed(() =>
  PARTS.map((p, i) => ({
    ...p,
    style: {
      '--right': `${p.right}px`,
      '--bottom': `${p.bottom}px`,
      // Each comes out of the ring: it starts a little toward the ensō's centre.
      '--from-x': `${((p.right - CENTRE.right) * 0.14).toFixed(1)}px`,
      '--from-y': `${((p.bottom - CENTRE.bottom) * 0.14).toFixed(1)}px`,
      '--i': i,
    },
  })),
)

const ring = ref(false)
/** While the ring shrinks away the button stays bare, so the small ensō only comes back once the
 *  large one has landed on it. */
const leaving = ref(false)
const motion = usePreferredReducedMotion()
const durations = computed(() => (motion.value === 'reduce' ? 150 : { enter: 1000, leave: 720 }))
const part = ref<Part | null>(null)
/** The nook opens as a column of its own; the other parts in the panel beside the ring. */
const inPanel = computed(() => (part.value && part.value !== 'nook' ? part.value : null))
const sections = computed(() => PARTS.find((p) => p.name === inPanel.value)?.sections ?? [])
const nook = ref<InstanceType<typeof FocusNook> | null>(null)
/** A click on the open leaf closes it: the panel's own dismissal comes first, so it is noted. */
let closed: { name: Part; at: number } | null = null
function setOpen(v: boolean) {
  if (v || !inPanel.value) return
  closed = { name: inPanel.value, at: Date.now() }
  part.value = null
}
function pick(name: Part) {
  if (closed?.name === name && Date.now() - closed.at < 400) return
  // The nook's column has no dismissal of its own: its leaf closes it.
  part.value = part.value === name ? null : name
}
function close() {
  ring.value = false
  part.value = null
}
function toggle() {
  ring.value = !ring.value
  if (!ring.value) part.value = null
}

const wrap = ref<HTMLElement | null>(null)
onClickOutside(wrap, close, {
  ignore: ['.focus-pop-shell', '[data-reka-popper-content-wrapper]', '.focus-chooser'],
})
/** Esc closes the open part first, then the ring; only after that does it leave focus. */
function onKey(e: KeyboardEvent) {
  if (e.key !== 'Escape' || !ring.value) return
  // A part on its way out (its close animation) no longer takes the key.
  if (document.querySelector('.focus-enso-shell:not([data-state="closed"]), [role="listbox"]'))
    return
  // Caught first, so the key that folds the ring does not also leave focus.
  e.preventDefault()
  e.stopPropagation()
  // The nook's column steps back from sharing, then closes; the ring folds after it.
  if (part.value === 'nook') {
    if (!nook.value?.back()) part.value = null
    return
  }
  ring.value = false
}
onMounted(() => globalThis.addEventListener('keydown', onKey, true))
onBeforeUnmount(() => globalThis.removeEventListener('keydown', onKey, true))

const choosing = ref(false)
function choose() {
  part.value = null
  ring.value = false
  choosing.value = true
}
defineExpose({ ring, part })
</script>

<template>
  <div ref="wrap" class="enso-wrap">
    <PopoverRoot :open="!!inPanel" @update:open="setOpen">
      <PopoverAnchor as-child>
        <div class="enso-anchor" aria-hidden="true" />
      </PopoverAnchor>
      <button
        type="button"
        class="focus-enso"
        :class="{ quiet: quiet && !ring && !leaving, open: ring || leaving }"
        :aria-label="t('focusPanel.settings')"
        :title="t('focusPanel.settings')"
        :aria-expanded="ring"
        aria-haspopup="menu"
        data-testid="focus-enso"
        @click="toggle"
      >
        <BrandArt name="enso-small" />
      </button>
      <Transition
        name="enso-ring"
        :duration="durations"
        @before-leave="leaving = true"
        @after-leave="leaving = false"
        @enter-cancelled="leaving = false"
      >
        <div
          v-if="ring"
          class="enso-ring"
          role="menu"
          :aria-label="t('focusPanel.settings')"
          data-testid="focus-enso-ring"
        >
          <span class="enso-big" aria-hidden="true"><BrandArt name="enso-small" /></span>
          <button
            v-for="l in leaves"
            :key="l.name"
            type="button"
            role="menuitem"
            class="enso-leaf"
            :class="{ on: part === l.name }"
            :style="l.style"
            :aria-expanded="part === l.name"
            :data-testid="`focus-enso-${l.name}`"
            @click="pick(l.name)"
          >
            <component :is="l.icon" :size="15" :stroke-width="1.8" aria-hidden="true" />
            <span>{{ t(`focusPanel.${l.name}`) }}</span>
          </button>
        </div>
      </Transition>
      <PopoverPortal>
        <PopoverContent
          class="focus-pop-shell focus-enso-shell"
          side="left"
          align="end"
          :side-offset="8"
          :collision-padding="16"
          :aria-label="inPanel ? t(`focusPanel.${inPanel}`) : undefined"
          data-testid="focus-panel"
          @open-auto-focus.prevent
        >
          <FocusControls
            v-if="inPanel"
            :sections="sections"
            :part="inPanel"
            :testid="`focus-enso-panel`"
            @choose="choose"
          />
        </PopoverContent>
      </PopoverPortal>
    </PopoverRoot>
    <Transition name="enso-nook">
      <FocusNook v-if="ring && part === 'nook'" ref="nook" @close="close" />
    </Transition>
  </div>
  <FocusChooser v-if="choosing" @close="choosing = false" />
</template>

<style scoped>
/* The box the ring and its leaves spread over: the parts' panel opens beside it, to its left. */
.enso-anchor {
  position: fixed;
  right: calc(12px + env(safe-area-inset-right, 0px));
  bottom: calc(12px + env(safe-area-inset-bottom, 0px));
  width: 280px;
  height: 206px;
  pointer-events: none;
}
.focus-enso {
  position: fixed;
  right: calc(20px + env(safe-area-inset-right, 0px));
  bottom: calc(16px + env(safe-area-inset-bottom, 0px));
  z-index: 20;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--sheet) 72%, transparent);
  box-shadow:
    0 0 0 1px color-mix(in srgb, var(--focus-glass) 30%, transparent),
    var(--shadow-float);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  color: var(--ink);
  cursor: pointer;
  transition:
    opacity 0.8s var(--ease),
    background 0.3s var(--ease),
    box-shadow 0.3s var(--ease);
}
.focus-enso:hover {
  background: color-mix(in srgb, var(--sheet) 92%, transparent);
}
/* Open, the button's own ensō has become the large one: the button is left bare under it. */
.focus-enso.open {
  background: transparent;
  box-shadow: none;
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
}
.focus-enso:focus-visible {
  outline: none;
  box-shadow: 0 0 0 2px var(--focus);
}
/* While the writer types it goes, and comes back with the mouse. */
.focus-enso.quiet {
  opacity: 0;
}
.focus-enso :deep(svg) {
  width: 26px;
  height: 26px;
  transition: opacity 0.3s var(--ease);
}
.focus-enso.open :deep(svg) {
  opacity: 0;
}
/* The large ensō, centred on the button: it turns and grows out of it, the ink reaching about
   125px. Under the button, so a click in its middle still closes it. */
.enso-big {
  position: fixed;
  z-index: 19;
  right: calc(20px + 22px - 132px + env(safe-area-inset-right, 0px));
  bottom: calc(16px + 22px - 132px + env(safe-area-inset-bottom, 0px));
  width: 264px;
  height: 264px;
  color: var(--ink);
  opacity: 0.86;
  pointer-events: none;
}
.enso-big :deep(svg) {
  display: block;
  width: 100%;
  height: 100%;
  /* The stroke's thick body round the visible quarter, its tail lifting near Nook. */
  transform: rotate(50deg);
}
/* The leaves: pills of the page's glass against the ring, an icon and a name each, so they read
   on any nook. */
.enso-leaf {
  position: fixed;
  z-index: 21;
  right: calc(var(--right) + env(safe-area-inset-right, 0px));
  bottom: calc(var(--bottom) + env(safe-area-inset-bottom, 0px));
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 34px;
  padding: 0 14px 0 11px;
  border: 0;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--sheet) 78%, transparent);
  box-shadow:
    0 0 0 1px color-mix(in srgb, var(--focus-glass) 30%, transparent),
    var(--shadow-float);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  color: var(--ink);
  font: var(--type-ui-body-strong);
  white-space: nowrap;
  cursor: pointer;
  transition:
    transform 0.18s var(--ease),
    background 0.18s var(--ease),
    color 0.18s var(--ease);
}
.enso-leaf :deep(svg) {
  flex: none;
  opacity: 0.78;
}
/* It leans out of the ring on hover, and takes the ink once its part is open. */
.enso-leaf:hover {
  transform: translateX(-3px);
  background: color-mix(in srgb, var(--sheet) 94%, transparent);
}
.enso-leaf.on {
  background: var(--ink);
  color: var(--on-ink, var(--sheet));
}
.enso-leaf.on :deep(svg) {
  opacity: 1;
}
.enso-leaf:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
/* Opening: the ensō turns and grows, then the leaves come out of it one after another. */
.enso-ring-enter-active .enso-big {
  animation: big-in 0.98s cubic-bezier(0.2, 0.65, 0.15, 1) both;
}
.enso-ring-enter-active .enso-leaf {
  animation: leaf-in 0.42s var(--ease) both;
  animation-delay: calc(260ms + var(--i) * 70ms);
}
/* Closing: the leaves go first, last one first, and the ring shrinks back onto the button. */
.enso-ring-leave-active .enso-leaf {
  animation: leaf-in 0.25s cubic-bezier(0.4, 0, 1, 1) reverse both;
  animation-delay: calc((3 - var(--i)) * 38ms);
}
/* The nook's column rises out of its leaf, and goes back the same way. */
.enso-nook-enter-active {
  transition:
    opacity 0.24s var(--ease),
    transform 0.24s var(--ease);
}
.enso-nook-leave-active {
  transition:
    opacity 0.16s var(--ease),
    transform 0.16s var(--ease);
}
.enso-nook-enter-from,
.enso-nook-leave-to {
  opacity: 0;
  transform: translateY(10px);
}
.enso-ring-leave-active .enso-big {
  animation: big-out 0.7s cubic-bezier(0.55, 0, 0.7, 0.3) both;
  animation-delay: 0.14s;
}
@keyframes big-in {
  from {
    opacity: 0;
    transform: scale(0.1) rotate(80deg);
  }
  75% {
    opacity: 0.86;
    transform: scale(1.03) rotate(-3deg);
  }
  to {
    opacity: 0.86;
    transform: none;
  }
}
@keyframes big-out {
  from {
    opacity: 0.86;
    transform: none;
  }
  to {
    opacity: 0.8;
    transform: scale(0.12) rotate(80deg);
  }
}
@keyframes leaf-in {
  from {
    opacity: 0;
    transform: translate(var(--from-x), var(--from-y));
  }
}
/* Reduced motion: no turning, no growing, no travel; the ring fades in and out. */
@keyframes fade {
  from {
    opacity: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .focus-enso,
  .focus-enso :deep(svg),
  .enso-leaf {
    transition: none;
  }
  .enso-ring-enter-active .enso-big,
  .enso-ring-enter-active .enso-leaf {
    animation: fade 0.15s linear both;
  }
  .enso-ring-leave-active .enso-big,
  .enso-ring-leave-active .enso-leaf {
    animation: fade 0.15s linear reverse both;
  }
  .enso-nook-enter-active,
  .enso-nook-leave-active {
    transition: opacity 0.15s linear;
  }
  .enso-nook-enter-from,
  .enso-nook-leave-to {
    transform: none;
  }
}
</style>

<style>
.focus-enso-shell > .focus-pop {
  width: 360px;
}
</style>
