<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { dropSpots, fileDrag } from '../../drop/fileDrag'
import { itemDrag, itemSpots } from '../../drop/itemDrag'

/**
 * The paper mist over the app while a file is dragged (pick 1D): the window goes soft and pale,
 * and every drop spot on screen stays clear, a window cut in the mist. Without a spot on screen
 * there is no mist: nothing here would take the file, and the cursor already says so.
 *
 * A scene, chapter or passage dragged out of Write does the same with the spots that take it
 * (`itemSpots`), and what is under the mist also blurs a little, so the eye goes to the clear ones.
 */
interface Hole {
  x: number
  y: number
  w: number
  h: number
  r: number
}
const holes = ref<Hole[]>([])
const size = ref({ w: 0, h: 0 })
let frame = 0

function measure() {
  const out: Hole[] = []
  for (const el of fileDrag.active ? dropSpots : itemSpots) {
    const b = el.getBoundingClientRect()
    if (b.width < 2 || b.height < 2) continue
    if (b.bottom < 0 || b.right < 0 || b.top > innerHeight || b.left > innerWidth) continue
    const r = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 8
    out.push({
      x: b.left,
      y: b.top,
      w: b.width,
      h: b.height,
      r: Math.min(r, b.width / 2, b.height / 2),
    })
  }
  holes.value = out
  size.value = { w: innerWidth, h: innerHeight }
  // Panels open, lists scroll and spots come and go while the file is held.
  frame = requestAnimationFrame(measure)
}
const on = computed(() => fileDrag.active || itemDrag.active)
watch(on, (on) => {
  cancelAnimationFrame(frame)
  if (on) measure()
  else holes.value = []
})
onBeforeUnmount(() => cancelAnimationFrame(frame))

/** One path: the window, then each spot drawn inside it; even-odd filling leaves the spots out. */
function path(): string {
  const { w, h } = size.value
  let d = `M0 0H${w}V${h}H0Z`
  for (const { x, y, w: hw, h: hh, r } of holes.value)
    d +=
      `M${x + r} ${y}H${x + hw - r}A${r} ${r} 0 0 1 ${x + hw} ${y + r}V${y + hh - r}` +
      `A${r} ${r} 0 0 1 ${x + hw - r} ${y + hh}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + hh - r}` +
      `V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`
  return d
}
</script>

<template>
  <Transition name="mist">
    <div
      v-if="itemDrag.active && !fileDrag.active && holes.length"
      class="drop-blur"
      :style="{ clipPath: `path(evenodd, '${path()}')` }"
      aria-hidden="true"
    />
  </Transition>
  <Transition name="mist">
    <svg
      v-if="on && holes.length"
      class="drop-mist"
      :viewBox="`0 0 ${size.w} ${size.h}`"
      aria-hidden="true"
      data-testid="drop-mist"
    >
      <path :d="path()" fill-rule="evenodd" />
    </svg>
  </Transition>
</template>

<style scoped>
.drop-mist {
  position: fixed;
  inset: 0;
  z-index: 1000;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
.drop-blur {
  position: fixed;
  inset: 0;
  z-index: 999;
  pointer-events: none;
  backdrop-filter: blur(1.5px);
  -webkit-backdrop-filter: blur(1.5px);
}
.drop-mist path {
  fill: color-mix(in srgb, var(--desk) 68%, transparent);
}
.mist-enter-active,
.mist-leave-active {
  transition: opacity 280ms ease;
}
.mist-enter-from,
.mist-leave-to {
  opacity: 0;
}
</style>
