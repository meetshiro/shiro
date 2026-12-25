<script setup lang="ts">
import { useMediaQuery } from '@vueuse/core'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import SnowPond from '../base/SnowPond.vue'
import { useBookOpen } from '../../composables/useBookOpen'
import { useOnboardingStore } from '../../stores/onboarding'

// Home's pond (2026-12-02, "E4 + T5"): one shape of live water at the top of the desk. A
// band across the desk holds the book to continue on a pane of glass; the right column rises out
// of it as an arched window beside the greeting and runs on down beside the shelf, where the heron
// stands, with Today on a slim line of glass at its foot. The scene is the season's, the same pond
// as the sign-in page (SnowPond's own default). Too narrow for two columns, it is a card: the water on top, the glass below.
const props = defineProps<{
  /** How far the arch rises above the band: the greeting's height and the gap under it. */
  rise: number
  /** The right column's width (HomeView's desk). */
  column: number
  /** How far the column runs on below the band. */
  tail: number
}>()

/**
 * The water holds still while something else moves over Home: a lens tour pointing at its parts,
 * a book opening into Write.
 */
const onboarding = useOnboardingStore()
const { opening } = useBookOpen()
/** Out of sight: scrolled away, or under a page, a sheet or a dialog (the first run, New project). */
const hidden = ref(false)
function look() {
  const box = el.value?.getBoundingClientRect()
  if (!box) return
  const vw = globalThis.innerWidth
  const vh = globalThis.innerHeight
  // A few points of the water, where the glass is not: any one seen is enough.
  const points: [number, number][] = [
    [box.right - 24, box.top + 24 + (wide.value ? props.rise : 0)],
    [box.right - 24, box.bottom - 48],
    [box.left + box.width / 2, box.top + 24 + (wide.value ? props.rise : 0)],
  ]
  hidden.value = !points.some(([x, y]) => {
    if (x < 0 || y < 0 || x >= vw || y >= vh) return false
    const at = document.elementFromPoint(x, y)
    return !!at && !!el.value?.contains(at)
  })
}
let looking: ReturnType<typeof setInterval> | undefined
const held = computed(() => hidden.value || !!onboarding.touring || !!opening.value)

const el = ref<HTMLElement | null>(null)
const band = ref<HTMLElement | null>(null)
const tailEl = ref<HTMLElement | null>(null)
const size = ref({ w: 0, band: 0, tail: 0, glass: 0 })
let ro: ResizeObserver | null = null
function measure() {
  if (!el.value || !band.value) return
  size.value = {
    w: el.value.clientWidth,
    band: band.value.offsetHeight,
    tail: tailEl.value?.offsetHeight ?? 0,
    glass: band.value.offsetTop,
  }
}
const phone = useMediaQuery('(max-width: 699px)')
onMounted(() => {
  measure()
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(measure)
    if (el.value) ro.observe(el.value)
    if (band.value) ro.observe(band.value)
    if (tailEl.value) ro.observe(tailEl.value)
  }
  looking = setInterval(look, 400)
  globalThis.addEventListener('scroll', look, { passive: true, capture: true })
})
onBeforeUnmount(() => {
  ro?.disconnect()
  clearInterval(looking)
  globalThis.removeEventListener('scroll', look, { capture: true })
})

/** Wide enough for the column beside the band (HomeView's two columns, 940px). */
const wide = computed(() => size.value.w >= 940)
const R = 20
const F = 24
/** The outline: band, arch above it on the right, column on below it (SVG path data). */
const outline = computed(() => {
  const { w: W, band: B } = size.value
  if (!wide.value || !B) return undefined
  const top = props.rise
  const bottom = top + B
  const H = bottom + props.tail
  const x = W - props.column
  // The arch: half an ellipse as wide as the column, as tall as the rise leaves room for.
  const ry = Math.max(24, Math.min(props.column / 2, top - F - 2))
  const d = [
    `M${R},${top}`,
    `H${x - F}`,
    `A${F},${F} 0 0 0 ${x},${top - F}`,
    `V${ry}`,
    `A${props.column / 2},${ry} 0 0 1 ${W},${ry}`,
    `V${H - R}`,
    `A${R},${R} 0 0 1 ${W - R},${H}`,
    `H${x + R}`,
    `A${R},${R} 0 0 1 ${x},${H - R}`,
    `V${bottom + F}`,
    `A${F},${F} 0 0 0 ${x - F},${bottom}`,
    `H${R}`,
    `A${R},${R} 0 0 1 0,${bottom - R}`,
    `V${top + R}`,
    `A${R},${R} 0 0 1 ${R},${top}`,
    'Z',
  ].join(' ')
  return d
})
const clip = computed(() => (outline.value ? `path('${outline.value}')` : undefined))
/** The outline's two boxes, the band across and the column down, for the painter to keep to. */
const view = computed(() => {
  const { w: W, band: B } = size.value
  if (!wide.value || !B) return undefined
  const H = props.rise + B + props.tail
  return [
    { x: 0, y: props.rise, w: W, h: B },
    { x: W - props.column, y: 0, w: props.column, h: H },
  ]
})
const hero = computed(() => phone.value && !wide.value)
/**
 * The painter stands the heron's feet about 73% down its picture (focus/pond.ts, quiet). On a phone
 * the picture is made as tall as it takes for them to fall just inside the glass's top edge, so the
 * bird stands clear above it at any height; the sheet's edge cuts the rest.
 */
const scene = computed(() =>
  hero.value && size.value.glass ? `${Math.round((size.value.glass + 44) / 0.734)}px` : undefined,
)
const style = computed(() =>
  wide.value
    ? {
        '--pond-rise': `${props.rise}px`,
        '--pond-tail': `${props.tail}px`,
        '--pond-column': `${props.column}px`,
        clipPath: clip.value,
      }
    : hero.value
      ? { '--pond-scene': scene.value }
      : undefined,
)
</script>

<template>
  <div ref="el" class="home-pond" :class="{ wide, hero }" :style="style" data-testid="home-pond">
    <div class="water">
      <!-- Lighter than the sign-in page's (fewer frames): it stays on screen for as long as Home is
           open. Painted at the screen's full sharpness, though: at one device pixel per CSS pixel a
           Retina screen stretches it to twice its size and the heron goes soft. -->
      <div class="scene">
        <SnowPond
          detail="quiet"
          side="right"
          :fps="20"
          :max-scale="2"
          :paused="held"
          :clip="outline"
          :view="view"
        />
      </div>
    </div>
    <div ref="band" class="band">
      <slot />
    </div>
    <div v-if="!hero || $slots.foot" ref="tailEl" class="tail">
      <div class="foot">
        <slot name="foot" />
      </div>
    </div>
    <!-- The page's sheet, its rounded edge come up over the water. -->
    <div v-if="hero" class="lip" aria-hidden="true"><i /></div>
  </div>
</template>

<style scoped>
/* Narrow first: a card with the water on top and the glass under it. */
.home-pond {
  position: relative;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-radius: var(--radius-lg);
  background: var(--sheet-sunken);
}
.water {
  position: relative;
  height: 150px;
}
.band,
.tail {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 0 12px 12px;
}
.band {
  padding-top: 12px;
}
.home-pond:not(.wide) .band:empty {
  display: none;
}
/* Wide: the shape. The water fills it; the arch rises over the greeting's row (pulled up by its
   rise), the band spans the desk, and the column runs on below. */
.home-pond.wide {
  margin-top: calc(-1 * var(--pond-rise));
  padding-top: var(--pond-rise);
  border-radius: 0;
  background: transparent;
}
.wide .water {
  position: absolute;
  inset: 0;
  height: auto;
}
.wide .band {
  flex-direction: row;
  align-items: stretch;
  min-height: 200px;
  padding: 14px calc(var(--pond-column) + 14px) 14px 14px;
}
.wide .tail {
  height: var(--pond-tail);
  padding: 0;
}
.wide .foot {
  position: absolute;
  right: 14px;
  bottom: 14px;
  width: calc(var(--pond-column) - 28px);
}
/* The picture fills the water, or (a phone) stands taller than it, cut by the sheet. */
.scene {
  position: absolute;
  inset: 0;
}
/* Phone: the top of the screen. The water runs from the screen's top edge (pulled up behind the
   header and the greeting); the glass rests near the foot of the first screen, the heron above it;
   under the glass the page's sheet comes up over the water, rounded, with a handle. */
.home-pond.hero {
  margin-top: calc(-1 * var(--hero-rise, 0px));
  margin-inline: calc(-1 * var(--space-4));
  margin-bottom: 0;
  padding-top: max(calc(var(--hero-rise, 0px) + 190px), calc(88svh - 186px));
  padding-bottom: 40px;
  border-radius: 0;
  background: transparent;
}
.hero .water {
  position: absolute;
  inset: 0;
  height: auto;
  overflow: hidden;
}
.hero .scene {
  bottom: auto;
  height: max(100%, var(--pond-scene, 100%));
}
.hero .band {
  padding: 0 var(--space-4);
}
.hero .tail {
  padding: var(--space-3) var(--space-4) 0;
}
.lip {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 28px;
  display: flex;
  justify-content: center;
  padding-top: 10px;
  border-radius: 28px 28px 0 0;
  background: var(--desk);
  box-shadow: 0 -8px 24px rgb(0 0 0 / 0.08);
}
.lip i {
  width: 36px;
  height: 5px;
  border-radius: 3px;
  background: var(--line-strong);
}
</style>
