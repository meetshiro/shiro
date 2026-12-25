<script setup lang="ts">
import { usePreferredReducedMotion } from '@vueuse/core'
import { KeyRound } from 'lucide-vue-next'
import {
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { answerSecretAccess, secretGate } from '../../secrets/gate'
import BrandArt from '../base/BrandArt.vue'
import { flyOff, heronPaths, heronPose, settleHeron } from '../home/heronTakeoff'

// Before macOS asks for the Mac's password to open Shiro's keychain item, Shiro says so in its own
// words (secrets/gate.ts). Only a writer's action opens this; Continue lets macOS ask, Not now
// (or Esc) leaves the keys locked and nothing asks again on its own.
//
// The heron stands on the dialog's top edge. It is asleep when the dialog opens, like the locked
// keys, and wakes; it watches the water while the writer reads; on Continue it flies off to fetch
// the keys, and on Not now it tucks its head back in. The answer always goes to the gate at once,
// so macOS is never kept waiting for the heron: only the dialog's exit plays out.
const { t } = useI18n()
const router = useRouter()
const motion = usePreferredReducedMotion()
const go = ref<HTMLButtonElement | null>(null)

/** The dialog on screen; it stays a moment after the answer, while the heron leaves. */
const shown = ref(false)
/** What the heron does: asleep then waking, watching, flying off, or settling to rest. */
const phase = ref<'still' | 'wake' | 'watch' | 'fly' | 'rest'>('still')
const leaving = ref(false)
const fading = ref(false)
const sleeper = ref<HTMLElement>()
const watcher = ref<HTMLElement>()
const flyer = ref<HTMLElement>()

// The sleeping and standing poses, loaded once the app starts so the first dialog has them.
const uid = useId()
const sleepMarkup = ref('')
let sleep: string[] = []
let stand: string[] = []
onMounted(async () => {
  const [s, w] = await Promise.all([
    import('../../assets/brand/heron-offline-static.svg?raw'),
    import('../../assets/brand/heron-empty-static.svg?raw'),
  ])
  sleep = heronPaths(s.default)
  stand = heronPaths(w.default)
  sleepMarkup.value = s.default.replace(/\b(id="|url\(#)([\w-]+)/g, `$1${uid}-$2`)
})

let timers: number[] = []
let stop: (() => void) | undefined
function later(ms: number, fn: () => void) {
  timers.push(window.setTimeout(fn, ms))
}
function reset() {
  timers.forEach((x) => clearTimeout(x))
  timers = []
  stop?.()
  stop = undefined
}
const svgIn = (el?: HTMLElement) => el?.querySelector('svg') ?? undefined
const calm = () => motion.value === 'reduce' || !sleep.length

watch(
  () => secretGate.open,
  async (open) => {
    // Closed from elsewhere (not by an answer here): no exit to play.
    if (!open) return void (leaving.value || close())
    reset()
    leaving.value = false
    fading.value = false
    shown.value = true
    if (calm()) {
      phase.value = 'still'
      return
    }
    // Asleep on one leg as the dialog comes in, then the head comes up.
    phase.value = 'wake'
    await nextTick()
    later(320, () => {
      const svg = svgIn(sleeper.value)
      if (svg) stop = settleHeron(svg, 0.9, stand)
      later(950, () => (phase.value = 'watch'))
    })
  },
  { immediate: true },
)

function close() {
  reset()
  shown.value = false
  leaving.value = false
  fading.value = false
}
/** Fades the dialog after `ms`, then takes it off screen. */
function leave(ms: number) {
  later(ms, () => {
    fading.value = true
    later(320, close)
  })
}

async function onContinue() {
  if (leaving.value) return
  leaving.value = true
  answerSecretAccess(true)
  const from = svgIn(phase.value === 'wake' ? sleeper.value : watcher.value)
  if (calm() || !from) return close()
  stop?.()
  const pose = heronPose(from)
  phase.value = 'fly'
  await nextTick()
  const fly = flyer.value
  const svg = svgIn(fly)
  if (fly && svg) {
    // Off the dialog's edge, up and away towards the top right of the window.
    fly.style.transform = 'none'
    const l = fly.getBoundingClientRect()
    void flyOff(svg, fly, pose, {
      to: {
        x: Math.max(120, Math.min(320, window.innerWidth - l.left - 40)),
        y: -Math.max(120, Math.min(300, l.bottom - 20)),
      },
    })
  }
  // The heron leaves the edge at about 460 ms (heronTakeoff.ts, flyOff); the dialog fades once
  // it is well in the air.
  leave(1150)
}

function onNotNow() {
  if (leaving.value) return
  leaving.value = true
  answerSecretAccess(false)
  const svg = svgIn(phase.value === 'wake' ? sleeper.value : watcher.value)
  if (calm() || !svg) return close()
  stop?.()
  if (phase.value === 'watch') phase.value = 'rest'
  stop = settleHeron(svg, 0.8, sleep)
  leave(700)
}

function setOpen(open: boolean) {
  if (!open && shown.value) onNotNow()
}
function focusContinue(e: Event) {
  e.preventDefault()
  go.value?.focus()
}
/** "Keep keys in a file instead": Not now, then You › Keys, where the choice is. */
function toFile() {
  if (leaving.value) return
  answerSecretAccess(false)
  secretGate.toFile = true
  close()
  void router.push({ name: 'settings', params: { section: 'keys' } })
}
onBeforeUnmount(reset)
</script>

<template>
  <DialogRoot :open="shown" @update:open="setOpen">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent
        class="shiro-dialog secret-access"
        :class="{ fading }"
        data-testid="secret-access"
        @open-auto-focus="focusContinue"
      >
        <span
          class="heron"
          aria-hidden="true"
          data-testid="secret-access-heron"
          :data-phase="phase"
        >
          <BrandArt v-if="phase === 'still'" name="heron-still" />
          <!-- eslint-disable-next-line vue/no-v-html -- bundled brand file, no outside input -->
          <span v-if="phase === 'wake'" ref="sleeper" class="layer" v-html="sleepMarkup" />
          <!-- Mounted while the heron wakes, hidden, so the watching drawing is loaded in time. -->
          <span v-if="phase === 'wake'" class="layer preload"
            ><BrandArt name="heron-waiting"
          /></span>
          <span v-if="phase === 'watch' || phase === 'rest'" ref="watcher" class="layer">
            <BrandArt name="heron-waiting" />
          </span>
          <span ref="flyer" class="layer flyer" :class="{ on: phase === 'fly' }">
            <BrandArt name="heron-takeoff" />
          </span>
        </span>
        <KeyRound class="icon" :size="20" :stroke-width="1.8" aria-hidden="true" />
        <DialogTitle class="shiro-dialog-title">{{ t('secrets.dialog.title') }}</DialogTitle>
        <DialogDescription class="shiro-dialog-text">
          {{ t('secrets.dialog.body') }}
        </DialogDescription>
        <p class="shiro-dialog-text second">{{ t('secrets.dialog.body2') }}</p>
        <div class="shiro-dialog-actions">
          <button type="button" class="file" @click="toFile">
            {{ t('secrets.dialog.toFile') }}
          </button>
          <button type="button" class="shiro-button" @click="onNotNow">
            {{ t('secrets.notNow') }}
          </button>
          <button
            ref="go"
            type="button"
            class="shiro-button primary"
            data-testid="secret-access-continue"
            @click="onContinue"
          >
            {{ t('secrets.continue') }}
          </button>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
/* The heron stands on the top edge, so the dialog lets it show above itself. */
.secret-access {
  overflow: visible;
  transition: opacity 0.3s ease;
}
.secret-access.fading {
  opacity: 0;
}
.heron {
  position: absolute;
  right: 28px;
  /* The drawing leaves a little room under its feet: at this size they rest on the edge. */
  top: -81px;
  width: 92px;
  height: 88px;
  color: var(--ink);
  pointer-events: none;
}
.layer {
  position: absolute;
  inset: 0;
  line-height: 0;
}
.heron :deep(.art),
.layer :deep(svg) {
  display: block;
  width: 100%;
  height: 100%;
}
.preload,
.flyer {
  visibility: hidden;
}
.flyer :deep(svg) {
  overflow: visible;
}
.flyer {
  /* flyOff carries it from its feet. */
  transform-origin: 50% 100%;
}
.flyer.on {
  visibility: visible;
}
.icon {
  display: block;
  margin-bottom: var(--space-3);
  color: var(--ink-muted);
}
.second {
  margin-top: var(--space-3);
}
.file {
  margin-right: auto;
  padding: 0;
  border: 0;
  background: none;
  font: var(--type-ui-body);
  color: var(--ink-muted);
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}
.file:hover {
  color: var(--ink);
}
.file:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
  border-radius: var(--radius-sm);
}
@media (prefers-reduced-motion: reduce) {
  .secret-access {
    transition: none;
  }
}
</style>
