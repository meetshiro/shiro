<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { stillMotion } from '../../motion'
import { PondPainter, type PondDetail } from '../../focus/pond'
import { STILL_WATER, seasonScene } from '../../focus/stillWater'
import { useUiStore } from '../../stores/ui'

// The heron's pond in the season's scene (first snow in winter), painted live behind the ways into
// an account: the sign-in page and the signed-out Profile. It fills the box it is given, follows the theme (a night pond in
// Ink), runs at thirty frames a second while the tab shows and the window is in front, and holds still
// with Reduce motion.
// Home paints the same pond with it (HomePond), framed quietly round the heron.
const props = withDefaults(
  defineProps<{
    /** One of Still Water's scenes (focus/stillWater.ts); the season's when left out. */
    scene?: string
    detail?: PondDetail
    /** Quiet only: the side the heron stands on. */
    side?: 'left' | 'right'
    /** Frames a second while it moves. */
    fps?: number
    /** The most device pixels a CSS pixel gets: less is lighter for a scene kept on screen. */
    maxScale?: number
    /** Hold the scene on its frame (something stands over it). */
    paused?: boolean
    /**
     * The part of the box that shows (an SVG path in CSS pixels, from the box's top left), when
     * the rest is cut away: only that part is painted.
     */
    clip?: string
    /** The boxes that show inside `clip`, in CSS pixels: what lies wholly outside them is not drawn. */
    view?: { x: number; y: number; w: number; h: number }[]
  }>(),
  {
    scene: () => seasonScene(),
    detail: 'full',
    side: 'right',
    fps: 30,
    maxScale: 1.25,
    clip: undefined,
    view: undefined,
  },
)
const sceneOf = (id: string) =>
  STILL_WATER.find((s) => s.id === id) ?? STILL_WATER.find((s) => s.id === 'first-snow')!

const ui = useUiStore()
const canvas = ref<HTMLCanvasElement | null>(null)
const still = stillMotion()
const systemDark = ref(globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false)
const dark = computed(() => ui.theme === 'ink' || (ui.theme === 'system' && systemDark.value))
const onScheme = (e: MediaQueryListEvent) => (systemDark.value = e.matches)
let painter: PondPainter | null = null
let ro: ResizeObserver | null = null
let raf = 0
let timer: ReturnType<typeof setTimeout> | undefined
let last = 0
const started = performance.now()
const scale = () => Math.min(props.maxScale, globalThis.devicePixelRatio || 1)
/** The window is the one in front: in another app's shadow the pond holds its frame. */
const focused = ref(globalThis.document?.hasFocus?.() ?? true)
const onFocus = () => (focused.value = true)
const onBlur = () => (focused.value = false)
const clipPath = computed(() => (props.clip ? new Path2D(props.clip) : null))
function paint() {
  const el = canvas.value
  if (!painter || !el) return
  const clip = clipPath.value
  const ctx = clip ? el.getContext('2d') : null
  if (ctx && clip) {
    // Only the part that shows: the rest of the box is cut away, and painting it costs as much.
    const k = el.width / (el.clientWidth || el.width)
    ctx.save()
    ctx.setTransform(k, 0, 0, k, 0, 0)
    ctx.clip(clip)
    ctx.setTransform(1, 0, 0, 1, 0, 0)
  }
  // The snow starts already falling, a minute into the scene.
  const s = el.width / (el.clientWidth || el.width)
  painter.frame(60 + (performance.now() - started) / 1000, {
    dark: dark.value,
    still,
    drift: 0,
    view: props.view?.map((r) => ({ x: r.x * s, y: r.y * s, w: r.w * s, h: r.h * s })),
  })
  ctx?.restore()
}
/**
 * Thirty frames a second (or what it is given), and nothing while the tab is hidden, the window is
 * behind another or the scene is held. The next frame is asked for only when it is due: a frame
 * asked for at every refresh of the screen (sixty or a hundred and twenty a second) keeps the
 * browser working even on the ones it skips.
 */
const held = () => document.hidden || props.paused || !focused.value
function schedule(wait: number) {
  clearTimeout(timer)
  timer = setTimeout(() => {
    timer = undefined
    // Held: look again in a moment, without asking the browser for a frame.
    if (held() && last) schedule(250)
    else raf = requestAnimationFrame(loop)
  }, wait)
}
function loop(now: number) {
  raf = 0
  if (held()) {
    // Held from the start: its first frame all the same, never an empty box.
    if (!last) {
      last = now
      paint()
    }
    return schedule(250)
  }
  const gap = 1000 / props.fps
  const early = gap - (now - last)
  // A frame that came in early (by more than half a refresh) waits for its time.
  if (early > 8) return schedule(early - 4)
  last = now
  paint()
  schedule(Math.max(0, gap - (performance.now() - now) - 6))
}
function start() {
  const el = canvas.value
  if (!el) return
  painter = new PondPainter(el, sceneOf(props.scene), props.detail, props.side)
  painter.resize(scale())
}
onMounted(() => {
  const el = canvas.value
  if (el) {
    start()
    ro = new ResizeObserver(() => {
      painter?.resize(scale())
      // A new size clears the canvas: held, it is painted again at once.
      if (still || held()) paint()
    })
    ro.observe(el)
    if (still) paint()
    else raf = requestAnimationFrame(loop)
  }
  globalThis.addEventListener('focus', onFocus)
  globalThis.addEventListener('blur', onBlur)
  globalThis.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', onScheme)
})
watch(dark, () => still && paint())
watch(clipPath, () => still && paint())
// Another scene (Home's turns with the hour): a new painter on the same canvas.
watch(
  () => [props.scene, props.detail, props.side],
  () => {
    start()
    paint()
  },
)
onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  clearTimeout(timer)
  ro?.disconnect()
  globalThis.removeEventListener('focus', onFocus)
  globalThis.removeEventListener('blur', onBlur)
  globalThis.matchMedia?.('(prefers-color-scheme: dark)').removeEventListener?.('change', onScheme)
})
</script>

<template>
  <canvas ref="canvas" class="snow-pond" aria-hidden="true" />
</template>

<style scoped>
.snow-pond {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
}
</style>
