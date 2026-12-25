<script setup lang="ts">
import { extensionsOn } from '@shiro/core'
import { Check } from 'lucide-vue-next'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { matches } from '../../composables/useShortcuts'
import {
  TOURS,
  TOUR_SCENES,
  boundsOf,
  targetOf,
  targetsOf,
  textKey,
  type TourId,
  type TourStep,
} from '../../onboarding/tours'
import { usePlatform } from '../../platform'
import { useAiStore } from '../../stores/ai'
import { useOnboardingStore } from '../../stores/onboarding'
import { useShortcutsStore } from '../../stores/shortcuts'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'
import { pageRect, pageWindow } from '../../uiZoom'
import TipArt from '../shell/TipArt.vue'
import { lightAt } from '../shell/tipLight'

/**
 * The lens tour (docs/onboarding): the first time Home or a lens opens, three to five steps, each
 * lighting one part of the screen under a soft ink wash, with a painted card beside it (the scene
 * of the corner tips about the same place). Its sun (or moon) climbs across the picture as the
 * steps go on, which says where you are; a step that names a key or a button asks to try it, and
 * doing it ticks the step and goes on. Next, Back, Skip; Escape skips. Each tour shows once; Settings › Getting started shows them again. Waits while the first
 * run, a dialog, You or the palette is open.
 */
const props = defineProps<{ blocked?: boolean }>()
const { t } = useI18n()
const route = useRoute()
const onboarding = useOnboardingStore()
const ai = useAiStore()
const ui = useUiStore()
const shortcuts = useShortcutsStore()
const platform = usePlatform()
const workspace = useWorkspaceStore()

/** The extensions on in the open book: a step's words name only kinds the book has. */
const extensions = computed(() => {
  void workspace.version
  const v = workspace.vault
  return v ? extensionsOn(v.project, v.series) : []
})

const tourId = computed<TourId | null>(() => {
  if (route.name === 'home') return 'home'
  if (route.name !== 'lens') return null
  const l = String(route.params.lens)
  return l in TOURS ? (l as TourId) : null
})

const steps = ref<TourStep[]>([])
const at = ref(0)
const running = ref<TourId | null>(null)
const rect = ref<DOMRect | null>(null)
const bubble = ref<HTMLElement | null>(null)
const bubbleSize = ref({ w: 320, h: 200 })
/** The step's "Try it" was done: ticked, and the next step comes a beat later. */
const tried = ref(false)
let lit: HTMLElement[] = []

let timer: ReturnType<typeof setTimeout> | undefined
let after: ReturnType<typeof setTimeout> | undefined
watch(
  () =>
    [
      tourId.value,
      onboarding.guided,
      onboarding.toured.length,
      props.blocked,
      ui.paletteOpen,
    ] as const,
  ([id, guided, , blocked, palette]) => {
    clearTimeout(timer)
    if (running.value) {
      // Leaving the lens mid-tour: it counts as seen, as a skip would.
      if (id !== running.value) stop()
      return
    }
    if (!id || !guided || blocked || palette || onboarding.toured.includes(id)) return
    // Let the lens lay itself out (and the book load) before anything is lit.
    timer = setTimeout(() => start(id), 900)
  },
  { immediate: true },
)

function start(id: TourId) {
  // Things changed while waiting: the watch above starts it again when it should.
  if (
    tourId.value !== id ||
    !onboarding.guided ||
    props.blocked ||
    ui.paletteOpen ||
    onboarding.toured.includes(id)
  )
    return
  // A dialog is open (an import begun from Home, the first run's veil lifting): the tour waits for
  // it to close rather than giving up until the next visit.
  if (document.querySelector('[role="dialog"][data-state="open"], .first-run')) {
    timer = setTimeout(() => start(id), 600)
    return
  }
  const list = TOURS[id].filter((s) => (!s.ai || !ai.toolsOff) && targetOf(s))
  if (!list.length) return onboarding.markToured(id)
  steps.value = list
  at.value = 0
  running.value = id
  onboarding.touring = id
  void place()
}

function stop() {
  if (running.value) onboarding.markToured(running.value)
  running.value = null
  onboarding.touring = null
  steps.value = []
  rect.value = null
  lit = []
  clearTimeout(after)
  cancelAnimationFrame(raf)
}
function skipAll() {
  for (const id of Object.keys(TOURS)) onboarding.markToured(id)
  stop()
}
function go(i: number) {
  clearTimeout(after)
  tried.value = false
  at.value = i
  void place()
}
function next() {
  if (at.value < steps.value.length - 1) go(at.value + 1)
  else stop()
}
function back() {
  if (at.value > 0) go(at.value - 1)
}
/** The step's "Try it" was done: tick it, then on to the next step. */
function done() {
  if (tried.value) return
  tried.value = true
  const was = at.value
  after = setTimeout(() => {
    if (running.value && at.value === was) next()
  }, 900)
}

// The light follows its target while the window moves under it (resizes, panels sliding in).
let raf = 0
async function place() {
  cancelAnimationFrame(raf)
  await nextTick()
  const step = steps.value[at.value]
  const els = step ? targetsOf(step) : []
  if (!els.length) {
    // The part went away meanwhile: on to the next step, or done.
    if (running.value) next()
    return
  }
  lit = els
  if (boundsOf(els).bottom > pageWindow().height) els[0]!.scrollIntoView({ block: 'center' })
  const follow = () => {
    rect.value = boundsOf(els)
    const b = bubble.value && pageRect(bubble.value)
    if (b) bubbleSize.value = { w: b.width, h: b.height }
    raf = requestAnimationFrame(follow)
  }
  follow()
}

const PAD = 6
const GAP = 14
const box = computed(() => {
  const r = rect.value
  if (!r) return null
  return {
    left: r.left - PAD,
    top: r.top - PAD,
    width: r.width + PAD * 2,
    height: r.height + PAD * 2,
  }
})
const hole = computed(() => {
  const b = box.value
  if (!b) return null
  return { left: `${b.left}px`, top: `${b.top}px`, width: `${b.width}px`, height: `${b.height}px` }
})
/**
 * The wash: an ellipse clear over the lit part (its corners too) that fades into ink around it.
 * The clear part ends at 62% of the gradient's radii.
 */
const wash = computed(() => {
  const b = box.value
  if (!b) return {}
  return {
    '--cx': `${b.left + b.width / 2}px`,
    '--cy': `${b.top + b.height / 2}px`,
    '--rw': `${((b.width / 2) * 1.42 + 12) / 0.62}px`,
    '--rh': `${((b.height / 2) * 1.42 + 12) / 0.62}px`,
  }
})
/** Clicks reach the lit part only when the step asks to click it; the rest of the app waits. */
const blocker = computed(() => {
  const b = box.value
  if (!b || !step.value || !('click' in (step.value.try ?? {}))) return {}
  const [l, tp, r, bt] = [b.left, b.top, b.left + b.width, b.top + b.height]
  return {
    clipPath: `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${l}px ${tp}px, ${l}px ${bt}px, ${r}px ${bt}px, ${r}px ${tp}px, ${l}px ${tp}px)`,
  }
})
/** Under the lit part when it fits, else above it, else beside it; always inside the window. */
const spot = computed(() => {
  const r = rect.value
  if (!r) return {}
  const { w, h } = bubbleSize.value
  const { width: vw, height: vh } = pageWindow()
  const clampX = (x: number) => Math.max(12, Math.min(vw - w - 12, x))
  const clampY = (y: number) => Math.max(12, Math.min(vh - h - 12, y))
  if (r.bottom + PAD + GAP + h < vh && r.height < vh * 0.6)
    return { left: `${clampX(r.left)}px`, top: `${r.bottom + PAD + GAP}px` }
  if (r.top - PAD - GAP - h > 0 && r.height < vh * 0.6)
    return { left: `${clampX(r.left)}px`, top: `${r.top - PAD - GAP - h}px` }
  if (r.right + PAD + GAP + w < vw)
    return { left: `${r.right + PAD + GAP}px`, top: `${clampY(r.top)}px` }
  return { left: `${clampX(r.left - PAD - GAP - w)}px`, top: `${clampY(r.top)}px` }
})

const step = computed(() => steps.value[at.value] ?? null)
const tourName = computed(() => (running.value ? t(`tour.${running.value}.name`) : ''))
const scene = computed(() => (running.value ? TOUR_SCENES[running.value] : 'day'))
/** How far along the tour is: the scene's light climbs with it, in place of step dots. */
const progress = computed(() => (steps.value.length > 1 ? at.value / (steps.value.length - 1) : 1))
/**
 * The card's glow follows the light: its place in the picture (viewBox 344 × 88, drawn 64px tall
 * from the bottom across the card's width) turned into the card's own coordinates.
 */
const glow = computed(() => {
  const l = lightAt(scene.value, progress.value)
  if (!l) return {}
  const w = Math.min(320, pageWindow().width - 24)
  return {
    '--glow-x': `${((l.x / 344) * 100).toFixed(1)}%`,
    '--glow-y': `${(64 - (88 - l.y) * (w / 344) + 14).toFixed(1)}px`,
    '--glow-at': 'var(--glow-x) var(--glow-y)',
  }
})
/** The keys a "Try it" names, one cap per key. */
const tryKeys = computed(() => {
  const k = step.value?.try
  if (!k || !('keys' in k)) return null
  return shortcuts.show(k.keys, platform.mac).split(' ').filter(Boolean)
})
const tryClick = computed(() => !!step.value?.try && 'click' in step.value.try)

function key(e: KeyboardEvent) {
  // The palette (opened by a "Try it") keeps its own keys.
  if (ui.paletteOpen) return
  const k = step.value?.try
  if (k && 'keys' in k && shortcuts.all(k.keys).some((s) => matches(e, s, platform.mac))) {
    // Let the shortcut do its work: that is the try.
    done()
    return
  }
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    stop()
  } else if (e.key === 'ArrowRight' || e.key === 'Enter') {
    e.preventDefault()
    next()
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault()
    back()
  }
}
function click(e: MouseEvent) {
  if (!tryClick.value || tried.value) return
  if (lit.some((el) => el.contains(e.target as Node))) done()
}
const primary = ref<HTMLButtonElement | null>(null)
// Focus goes to Next once the step is lit, and the keys work wherever focus is meanwhile.
watch(primary, (b) => b?.focus())
watch(at, () => void nextTick(() => primary.value?.focus()))
watch(running, (on) => {
  if (on) {
    window.addEventListener('keydown', key, true)
    document.addEventListener('click', click, true)
  } else {
    window.removeEventListener('keydown', key, true)
    document.removeEventListener('click', click, true)
  }
})
onBeforeUnmount(() => {
  clearTimeout(timer)
  clearTimeout(after)
  cancelAnimationFrame(raf)
  onboarding.touring = null
  window.removeEventListener('keydown', key, true)
  document.removeEventListener('click', click, true)
})
</script>

<template>
  <Teleport to="body">
    <Transition name="tour-lift">
      <div
        v-if="running && step && hole"
        v-show="!ui.paletteOpen"
        class="lens-tour"
        data-testid="lens-tour"
        :data-tour-id="running"
      >
        <div class="wash" :style="wash" aria-hidden="true" />
        <div class="blocker" :style="blocker" aria-hidden="true" />
        <div class="hole" :style="hole" aria-hidden="true" />
        <section
          ref="bubble"
          class="bubble tip-paint"
          :data-scene="scene"
          role="dialog"
          aria-modal="true"
          :aria-label="tourName"
          :style="[spot, glow]"
        >
          <TipArt class="art" :scene="scene" :progress="progress" />
          <div class="body">
            <div class="meta">
              <span>{{ tourName }}</span>
              <span class="sr-only">{{
                t('tour.count', { lens: tourName, n: at + 1, of: steps.length })
              }}</span>
            </div>
            <h2 class="title">{{ t(`tour.${running}.${step.id}.title`) }}</h2>
            <p class="text">{{ t(textKey(running, step, extensions)) }}</p>
            <p
              v-if="tryKeys || tryClick"
              class="try"
              :class="{ tried }"
              data-testid="tour-try"
              aria-live="polite"
            >
              <template v-if="tried">
                <Check :size="14" :stroke-width="2.4" aria-hidden="true" />
                {{ t('tour.tried') }}
              </template>
              <template v-else-if="tryKeys">
                {{ t('tour.tryKeys') }}
                <span class="caps"
                  ><kbd v-for="(k, i) in tryKeys" :key="i">{{ k }}</kbd></span
                >
              </template>
              <template v-else>{{ t('tour.tryClick') }}</template>
            </p>
            <div class="acts">
              <button
                v-if="at === 0"
                type="button"
                class="ghost"
                data-testid="tour-skip-all"
                @click="skipAll"
              >
                {{ t('tour.skipAll') }}
              </button>
              <button v-else type="button" class="ghost" @click="back">{{ t('tour.back') }}</button>
              <button ref="primary" type="button" class="go" data-testid="tour-next" @click="next">
                {{ at === steps.length - 1 ? t('tour.done') : t('tour.next') }}
              </button>
            </div>
            <p class="hints" aria-hidden="true">
              <span><kbd>→</kbd>{{ t('tour.keyNext') }}</span>
              <span><kbd>←</kbd>{{ t('tour.keyBack') }}</span>
              <span
                ><kbd>{{ t('tour.esc') }}</kbd
                >{{ t('tour.keySkip') }}</span
              >
            </p>
          </div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
@property --cx {
  syntax: '<length>';
  inherits: false;
  initial-value: 50vw;
}
@property --cy {
  syntax: '<length>';
  inherits: false;
  initial-value: 50vh;
}
@property --rw {
  syntax: '<length>';
  inherits: false;
  initial-value: 100px;
}
@property --glow-x {
  syntax: '<length-percentage>';
  inherits: false;
  initial-value: 78%;
}
@property --glow-y {
  syntax: '<length>';
  inherits: false;
  initial-value: 34px;
}
@property --rh {
  syntax: '<length>';
  inherits: false;
  initial-value: 100px;
}
.lens-tour {
  position: fixed;
  inset: 0;
  z-index: 55;
  pointer-events: none;
}
/* The light: a soft ink wash that thins to nothing over the lit part, sliding with it. */
.wash {
  position: fixed;
  inset: 0;
  background: radial-gradient(
    var(--rw) var(--rh) at var(--cx) var(--cy),
    transparent 62%,
    var(--tour-wash) 100%
  );
  transition:
    --cx var(--dur-slide) var(--ease),
    --cy var(--dur-slide) var(--ease),
    --rw var(--dur-slide) var(--ease),
    --rh var(--dur-slide) var(--ease);
}
/* Holds the app's clicks while the tour runs, except on a part the step asks to click. */
.blocker {
  position: fixed;
  inset: 0;
  pointer-events: auto;
}
/* The lit box itself: nothing to see, it marks where the light is. */
.hole {
  position: fixed;
  pointer-events: none;
}
.bubble {
  position: fixed;
  width: min(320px, calc(100 * var(--vw) - 24px));
  box-sizing: border-box;
  overflow: hidden;
  border-radius: var(--radius-card);
  pointer-events: auto;
  transition:
    left var(--dur-slide) var(--ease),
    top var(--dur-slide) var(--ease),
    --glow-x 900ms var(--ease),
    --glow-y 900ms var(--ease);
}
.art {
  height: 64px;
}
.body {
  display: grid;
  gap: 6px;
  padding: 2px 16px 12px;
}
.meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font: var(--type-ui-caption);
  font-size: 11px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--muted);
}
.title {
  margin: 0;
  font: 500 21px/25px var(--font-serif);
  text-wrap: balance;
}
.text {
  margin: 0;
  font: var(--type-ui-body);
  line-height: 21px;
  color: var(--muted);
}
/* Try it: a quiet line in the card's own colours, never an alarm. */
.try {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 4px 0 0;
  padding: 7px 10px;
  border-radius: var(--radius-md);
  border: 1px dashed color-mix(in srgb, var(--on) 28%, transparent);
  background: color-mix(in srgb, var(--on) 6%, transparent);
  color: var(--on);
  font: var(--type-ui-body);
}
.try.tried {
  border-style: solid;
  border-color: transparent;
  color: var(--muted);
}
.caps {
  white-space: nowrap;
}
kbd {
  display: inline-block;
  min-width: 20px;
  margin: 0 1px;
  padding: 3px 5px;
  border-radius: 5px;
  background: color-mix(in srgb, var(--on) 10%, transparent);
  box-shadow:
    inset 0 0 0 1px color-mix(in srgb, var(--on) 26%, transparent),
    inset 0 -2px 0 color-mix(in srgb, var(--on) 18%, transparent);
  color: var(--on);
  font: 600 12px/1 var(--font-sans);
  text-align: center;
  vertical-align: 1px;
}
.acts {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 8px;
}
.go {
  height: 32px;
  padding: 0 14px;
  border: 0;
  border-radius: var(--radius-md);
  background: var(--btn);
  box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.3);
  color: var(--btn-ink);
  font: var(--type-ui-body-strong);
  white-space: nowrap;
  cursor: pointer;
}
.go:hover {
  background: color-mix(in srgb, var(--btn) 80%, white);
}
.bubble[data-scene='day'] .go:hover {
  background: color-mix(in srgb, var(--btn) 88%, black);
}
.ghost {
  height: 32px;
  margin-left: -8px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--muted);
  font: var(--type-ui-body-strong);
  white-space: nowrap;
  cursor: pointer;
}
.ghost:hover {
  background: color-mix(in srgb, var(--on) 9%, transparent);
  color: var(--on);
}
.hints {
  display: flex;
  gap: 12px;
  margin: 6px 0 0;
  padding-top: 8px;
  border-top: 1px solid var(--rule);
  font-size: 11px;
  color: var(--faint);
}
.hints kbd {
  min-width: 16px;
  margin: 0 4px 0 0;
  padding: 2px 4px;
  font-size: 10px;
  color: var(--muted);
}
.go:focus-visible,
.ghost:focus-visible {
  outline: 2px solid var(--on);
  outline-offset: 2px;
}
/* The end: the wash and card simply lift. */
.tour-lift-leave-active {
  transition: opacity 320ms var(--ease);
}
.tour-lift-enter-active {
  transition: opacity 240ms var(--ease);
}
.tour-lift-enter-from,
.tour-lift-leave-to {
  opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
  .wash,
  .bubble {
    transition: none;
  }
}
</style>
