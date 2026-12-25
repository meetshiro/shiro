<script setup lang="ts">
import { langOf } from '@shiro/core'
import { stillMotion } from '../../motion'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useFocusStore } from '../../stores/focus'
import { useUiStore } from '../../stores/ui'
import { setSprintChime } from '../../stores/sprint'
import { useWorkspaceStore } from '../../stores/workspace'
import { useWriterStore } from '../../stores/writer'
import { focusAudio, sessionClock } from '../../focus/runtime'
import {
  HACKER_AMBIENCE,
  MONET_AMBIENCE,
  MIST_AMBIENCE,
  AFTER_HOURS_AMBIENCE,
  FAR_WATERS_AMBIENCE,
  POND_AMBIENCE,
  SYNTHWAVE_AMBIENCE,
} from '../../focus/builtIn'
import { PondPainter, wantsLightText } from '../../focus/pond'
import { PaperPainter } from '../../focus/paper'
import { TerminalPainter } from '../../focus/terminal'
import { HACKER } from '../../focus/hacker'
import { DrivePainter, type DriveOptions } from '../../focus/drive'
import { SYNTHWAVE } from '../../focus/synthwave'
import { MONET, MUSEUM_NAME, painterLine, type Artwork } from '../../focus/monet'
import { MonetPainter } from '../../focus/monetPainter'
import { MistPainter } from '../../focus/mistPainter'
import { MIST } from '../../focus/mist'
import { AfterHoursPainter } from '../../focus/afterHoursPainter'
import { AFTER_HOURS } from '../../focus/afterHours'
import { BlueHourPainter } from '../../focus/blueHourPainter'
import { BLUE_HOUR, BLUE_HOUR_AMBIENCE } from '../../focus/blueHour'
import { MidnightTrainPainter } from '../../focus/midnightTrainPainter'
import { MIDNIGHT_TRAIN, MIDNIGHT_TRAIN_AMBIENCE, RAILS } from '../../focus/midnightTrain'
import { STILL_WATER } from '../../focus/stillWater'
import { FarWatersPainter } from '../../focus/farWatersPainter'
import { watersThumb } from '../../focus/farWatersThumbs'
import BrandArt from '../base/BrandArt.vue'
import {
  FAR_WATERS_SCENES,
  watersLightText,
  watersWorldAt,
  worldOf,
  type WatersWorldId,
} from '../../focus/farWaters'
import { sandboxed } from '../../focus/myspace'
import { isKept, isPublished } from '../../focus/music'
import type { CollectionScene } from '../../focus/collection'
import type { KeyKind } from '../../focus/audio'

// Focus's scene and sound, behind the sheet: a painted scene, a picture, a video loop or an
// animated page (Write lays a veil of glass behind the text), and the collection's music, ambience
// and key sounds. Mounted while focus is on; leaving focus pauses the sound where it was.

const emit = defineEmits<{ tone: [light: boolean] }>()
/**
 * Quiet: Extras' "Try it now" (7A). The scene only, behind a scratch page that marks itself
 * data-focus-keys: no sound, no sprint chime, and the writer's own focus is left as it was.
 */
const props = defineProps<{ quiet?: boolean }>()
const focus = useFocusStore()
const ui = useUiStore()
const writer = useWriterStore()
const workspace = useWorkspaceStore()
const { t, locale } = useI18n()
const canvas = ref<HTMLCanvasElement | null>(null)
const painter = shallowRef<
  | PondPainter
  | PaperPainter
  | TerminalPainter
  | DrivePainter
  | MonetPainter
  | MistPainter
  | AfterHoursPainter
  | BlueHourPainter
  | MidnightTrainPainter
  | FarWatersPainter
  | null
>(null)
const still = stillMotion()
const systemDark = ref(globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false)
const dark = computed(() => ui.theme === 'ink' || (ui.theme === 'system' && systemDark.value))

// The scene the chooser previews, while it does; else the nook's.
const scene = computed<CollectionScene | null>(() => focus.shownScene)
const source = computed(() => scene.value?.source ?? null)
const pond = computed(() => {
  const s = source.value
  return s?.kind === 'painted' && s.painter === 'pond'
    ? (STILL_WATER.find((p) => p.id === s.id) ?? null)
    : null
})
const terminal = computed(() => {
  const s = source.value
  return s?.kind === 'painted' && s.painter === 'terminal'
    ? (HACKER.find((p) => p.id === s.id) ?? null)
    : null
})
const drive = computed(() => {
  const s = source.value
  return s?.kind === 'painted' && s.painter === 'drive'
    ? (SYNTHWAVE.find((p) => p.id === s.id) ?? null)
    : null
})
const monet = computed(() => {
  const s = source.value
  return s?.kind === 'painted' && s.painter === 'monet'
    ? (MONET.find((p) => p.id === s.id) ?? null)
    : null
})
// The painting's label, as on a museum wall: its title, its year and where it hangs. It shows once
// the painting has come through, and again when a series turns; it goes after a moment, or at the
// first key.
const plate = ref<Artwork | null>(null)
const plateText = computed(() => {
  const w = plate.value
  if (!w) return null
  const lang = langOf(locale.value)
  return {
    title: w.title[lang],
    painter: painterLine(w.date, lang),
    museum: MUSEUM_NAME[w.museum][lang],
  }
})
let plateTimer: ReturnType<typeof setTimeout> | undefined
function showPlate(w: Artwork, wait: number) {
  clearTimeout(plateTimer)
  plate.value = null
  plateTimer = setTimeout(() => {
    plate.value = w
    plateTimer = setTimeout(() => (plate.value = null), 9000)
  }, wait)
}
function hidePlate() {
  clearTimeout(plateTimer)
  plate.value = null
}
// A letter lands as a dab of the painting's own colour (the typing effect 'dab').
watch(
  monet,
  (m) => {
    const root = document.documentElement
    if (m) root.style.setProperty('--focus-dab', m.dab)
    else root.style.removeProperty('--focus-dab')
  },
  { immediate: true },
)
const mist = computed(() => {
  const s = source.value
  return s?.kind === 'painted' && s.painter === 'mist'
    ? (MIST.find((p) => p.id === s.id) ?? null)
    : null
})
const lofi = computed(() => {
  const s = source.value
  return s?.kind === 'painted' && s.painter === 'lofi'
    ? (AFTER_HOURS.find((p) => p.id === s.id) ?? null)
    : null
})
const dusk = computed(() => {
  const s = source.value
  return s?.kind === 'painted' && s.painter === 'dusk'
    ? (BLUE_HOUR.find((p) => p.id === s.id) ?? null)
    : null
})
const train = computed(() => {
  const s = source.value
  return s?.kind === 'painted' && s.painter === 'train'
    ? (MIDNIGHT_TRAIN.find((p) => p.id === s.id) ?? null)
    : null
})
// Far waters: the backdrop's id (the crossing, or one of its six places), and the place the boat
// is in now, which the painter says as it changes.
const waters = computed(() => {
  const s = source.value
  return s?.kind === 'painted' && s.painter === 'waters'
    ? (FAR_WATERS_SCENES.find((id) => id === s.id) ?? null)
    : null
})
const watersPlace = ref<WatersWorldId | null>(null)
const watersDay = () => workspace.today / (workspace.dailyGoal || 1000)
// The scene is 3D: its code is fetched and its shaders built when the nook opens, which takes a
// moment. Until its first frame is on the canvas the place shows as its own picture, out of
// focus, with a line that says the boat is on its way, so the wall is never blank.
const watersShown = ref(false)
const waiting = computed(() => {
  if (!waters.value || watersShown.value) return null
  const place = watersPlace.value ?? watersWorldAt(waters.value, watersDay(), 0)
  return {
    picture: watersThumb(place, dark.value) ?? undefined,
    tone: worldOf(place)[dark.value ? 'night' : 'day'].fog,
  }
})
/** A picture's or video's own brightness, measured once it loads. */
const measured = ref<boolean | null>(null)
const light = computed(() => {
  const s = source.value
  if (!s) return dark.value
  if (pond.value) return wantsLightText(pond.value, dark.value)
  // The terminal's screens, the night drive and the halt at dusk are dark in every theme.
  if (terminal.value || drive.value || lofi.value || train.value || dusk.value) return true
  // Far waters turns the text light in its night places, in any theme.
  if (waters.value)
    return watersLightText(
      watersPlace.value ?? watersWorldAt(waters.value, watersDay(), 0),
      dark.value,
    )
  if (s.kind === 'painted') return dark.value
  if (scene.value?.light) return true
  return measured.value ?? dark.value
})
watch(light, (l) => emit('tone', l), { immediate: true })

// ------------------------------------------------------------------ painting
let raf = 0
let last = 0
function loop(now: number) {
  raf = requestAnimationFrame(loop)
  // Thirty frames a second is plenty for water; nothing at all while the window is hidden.
  if (document.hidden || now - last < 33) return
  last = now
  painter.value?.frame(sessionClock.seconds(), {
    dark: dark.value,
    still,
    drift: sessionClock.seconds() / (40 * 60),
    drive: drive.value ? driveOptions.value : undefined,
    lit: lofi.value || train.value || dusk.value ? litShare() : undefined,
    day: monet.value || waters.value ? watersDay() : undefined,
    words: train.value ? workspace.today : undefined,
    train: train.value
      ? {
          speed: focus.prefs.trainSpeed,
          follows: focus.prefs.trainFollows,
          sway: focus.prefs.trainSway,
        }
      : undefined,
  })
  if (!props.quiet && painter.value instanceof MidnightTrainPainter)
    audio.setTrainSpeed(painter.value.speedNow)
}
/** What the drive shows besides the road: the writer's choices, the day's words, the HUD's words. */
const driveOptions = computed<DriveOptions>(() => ({
  driver: focus.prefs.driver,
  hold: focus.prefs.sky,
  goal: workspace.dailyGoal,
  today: workspace.today,
  labels: {
    wpm: t('focus.drive.wpm'),
    today: t('focus.drive.today'),
    words: t('focus.drive.words'),
    play: t('focus.drive.play'),
  },
}))
/**
 * After hours and Midnight train light a town with the day's words, Blue hour its stars: all of
 * them at the goal (1,000 words without one).
 */
function litShare() {
  return Math.min(1, workspace.today / (workspace.dailyGoal || 1000))
}
/** A painter that holds pictures or a GL context lets go of them. */
function letGo() {
  const p = painter.value
  if (p instanceof MonetPainter || p instanceof BlueHourPainter || p instanceof FarWatersPainter)
    p.dispose()
}
function makePainter() {
  letGo()
  const el = canvas.value
  if (!el || source.value?.kind !== 'painted') {
    painter.value = null
    return
  }
  hidePlate()
  if (monet.value) {
    const m = monet.value
    const p = new MonetPainter(el, m)
    // The first painting is named once it has been painted in; the next of a series as it comes.
    let first = true
    p.onWork = (i) => {
      const w = m.works[i]
      if (w) showPlate(w, first ? 5200 : 2500)
      first = false
    }
    painter.value = p
  } else if (drive.value) {
    const d = new DrivePainter(el, drive.value)
    // A gate passed whooshes by; a mile marker too, a little softer.
    d.onEvent = (e) => !props.quiet && audio.whoosh(e === 'gate' ? 1 : 0.6)
    painter.value = d
  } else if (waters.value) {
    const p = new FarWatersPainter(el, waters.value)
    watersPlace.value = null
    watersShown.value = false
    p.onWorld = (w) => (watersPlace.value = w)
    p.onShown = () => {
      if (painter.value === p) watersShown.value = true
    }
    painter.value = p
  } else if (mist.value) painter.value = new MistPainter(el, mist.value)
  else if (lofi.value) {
    const p = new AfterHoursPainter(el, lofi.value.id)
    // A tram passing rings its bell down the street.
    p.onEvent = () => !props.quiet && audio.tramBell()
    painter.value = p
  } else if (dusk.value) {
    const s = source.value
    const p = new BlueHourPainter(el, dusk.value, s?.kind === 'painted' ? s.files : {})
    // The railcar sounds its horn as it leaves; the next one rings as it comes in.
    p.onEvent = (e) => {
      if (props.quiet) return
      if (e === 'horn') audio.trainWhistle()
      else audio.tramBell()
    }
    painter.value = p
  } else if (train.value) {
    const s = source.value
    const p = new MidnightTrainPainter(el, train.value.id, s?.kind === 'painted' ? s.files : {})
    p.onEvent = (e) => {
      if (props.quiet) return
      if (e === 'clink') audio.spoonClink()
      else if (e === 'whistle') audio.trainWhistle()
      else audio.whoosh(0.8)
    }
    painter.value = p
  } else
    painter.value = pond.value
      ? new PondPainter(el, pond.value)
      : terminal.value
        ? new TerminalPainter(el, terminal.value)
        : new PaperPainter(el)
  painter.value.resize(scale())
}
const scale = () => Math.min(1.25, globalThis.devicePixelRatio || 1)
let ro: ResizeObserver | null = null
onMounted(() => {
  makePainter()
  ro = new ResizeObserver(() => painter.value?.resize(scale()))
  if (canvas.value) ro.observe(canvas.value)
  raf = requestAnimationFrame(loop)
  globalThis.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', onScheme)
  globalThis.addEventListener('keydown', onKey, true)
  globalThis.addEventListener('pointermove', onPointer, { passive: true })
  document.documentElement.addEventListener('pointerleave', onPointerGone)
  void focus.loadMine()
  void focus.loadInstalled()
  if (props.quiet) return
  void startSound()
  // A sprint's end rings the bowl and sends the heron up for a turn of the sky. Over Monet's
  // Thames the bowl is the great bell across the river.
  setSprintChime(() => {
    if (monet.value?.cheer === 'toll') audio.toll(3, true)
    else audio.bowl()
    painter.value?.celebrate(sessionClock.seconds())
    cheer(true)
  })
})
// So does what the heron flies for (the day's goal, the week held, the book's target), reached while
// focus is on.
watch(
  () => writer.heron?.at,
  () => {
    painter.value?.celebrate(sessionClock.seconds())
    cheer(false)
  },
)
/** A Monet answers a goal in its own voice: the garden's birds, the far bell, the engine. */
function cheer(sprint: boolean) {
  if (props.quiet) return
  const c = monet.value?.cheer
  if (c === 'birds') audio.birdsong()
  else if (c === 'toll' && !sprint) audio.toll(2)
  else if (c === 'whistle') {
    audio.trainWhistle()
    audio.steamBurst()
  }
}
// The pointer moves the eye across a Monet a little (not a finger: that is scrolling).
function onPointer(e: PointerEvent) {
  const p = painter.value
  if (!(p instanceof MonetPainter) || e.pointerType === 'touch') return
  p.pointer(
    (e.clientX / globalThis.innerWidth) * 2 - 1,
    (e.clientY / globalThis.innerHeight) * 2 - 1,
  )
}
function onPointerGone() {
  if (painter.value instanceof MonetPainter) painter.value.pointer(0, 0)
}
function onScheme(e: MediaQueryListEvent) {
  systemDark.value = e.matches
}
watch(
  () => [
    source.value?.kind,
    pond.value?.id,
    terminal.value?.id,
    drive.value?.id,
    monet.value?.id,
    mist.value?.id,
    lofi.value?.id,
    dusk.value?.id,
    train.value?.id,
    waters.value,
    (source.value as { id?: string })?.id,
  ],
  () => {
    measured.value = null
    // A new backdrop of Far waters waits for its own first frame.
    watersShown.value = false
    // The canvas may only now be in the page.
    requestAnimationFrame(() => {
      makePainter()
      if (canvas.value && ro) ro.observe(canvas.value)
    })
  },
)
onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  letGo()
  hidePlate()
  document.documentElement.style.removeProperty('--focus-dab')
  ro?.disconnect()
  globalThis.removeEventListener('keydown', onKey, true)
  globalThis.removeEventListener('pointermove', onPointer)
  document.documentElement.removeEventListener('pointerleave', onPointerGone)
  globalThis.matchMedia?.('(prefers-color-scheme: dark)').removeEventListener?.('change', onScheme)
  if (props.quiet) return
  setSprintChime(null)
  void focusAudio().pause()
})

// ------------------------------------------------------------------ pictures, videos, pages
function measure(el: HTMLImageElement | HTMLVideoElement) {
  try {
    const c = document.createElement('canvas')
    c.width = 24
    c.height = 16
    const x = c.getContext('2d', { willReadFrequently: true })!
    x.drawImage(el, 0, 0, 24, 16)
    const d = x.getImageData(4, 2, 16, 12).data
    let sum = 0
    for (let i = 0; i < d.length; i += 4)
      sum += 0.2126 * d[i]! + 0.7152 * d[i + 1]! + 0.0722 * d[i + 2]!
    measured.value = sum / (d.length / 4) / 255 < 0.5
  } catch {
    measured.value = null
  }
}
const html = ref<string | null>(null)
watch(
  () => (source.value?.kind === 'html' ? source.value.file : null),
  async (file) => {
    html.value = null
    if (!file) return
    try {
      html.value = sandboxed(await (await fetch(file)).text())
    } catch {
      html.value = null
    }
  },
  { immediate: true },
)
const fileOf = computed(() => {
  const s = source.value
  return s && s.kind !== 'painted' ? s.file : null
})

// ------------------------------------------------------------------ sound
const audio = focusAudio()
async function startSound() {
  await audio.resume()
  applySound()
}
function applySound() {
  if (props.quiet) return
  const s = source.value
  if (train.value && s?.kind === 'painted' && s.files)
    audio.setRails(s.files[RAILS.slow.file], s.files[RAILS.fast.file])
  const p = focus.prefs
  audio.setLevels({ music: p.music, keys: p.keys, ambience: p.ambience })
  audio.setMusicOn(p.musicOn)
  audio.setHushed(p.hushed)
  audio.keySet = focus.keySet
  void playTrack()
  audio.setAmbience(
    pond.value
      ? (POND_AMBIENCE[pond.value.id] ?? 'none')
      : terminal.value
        ? (HACKER_AMBIENCE[terminal.value.id] ?? 'none')
        : drive.value
          ? (SYNTHWAVE_AMBIENCE[drive.value.id] ?? 'none')
          : monet.value
            ? (MONET_AMBIENCE[monet.value.id] ?? 'none')
            : mist.value
              ? (MIST_AMBIENCE[mist.value.id] ?? 'none')
              : lofi.value
                ? (AFTER_HOURS_AMBIENCE[lofi.value.id] ?? 'none')
                : train.value
                  ? (MIDNIGHT_TRAIN_AMBIENCE[train.value.id] ?? 'none')
                  : dusk.value
                    ? (BLUE_HOUR_AMBIENCE[dusk.value.id] ?? 'none')
                    : waters.value
                      ? FAR_WATERS_AMBIENCE[
                          watersPlace.value ?? watersWorldAt(waters.value, watersDay(), 0)
                        ]
                      : 'none',
  )
}
watch(
  () => [
    focus.prefs.music,
    focus.prefs.keys,
    focus.prefs.ambience,
    focus.prefs.musicOn,
    focus.prefs.hushed,
    focus.keySet,
    focus.playing?.id,
    pond.value?.id,
    terminal.value?.id,
    drive.value?.id,
    monet.value?.id,
    mist.value?.id,
    lofi.value?.id,
    dusk.value?.id,
    train.value?.id,
    waters.value,
    watersPlace.value,
  ],
  applySound,
)

/** Plays the track, saying while one of Shiro's tracks downloads, and when it cannot. */
async function playTrack() {
  const t = focus.playing
  audio.root = rootOf(t?.scale)
  if (!t) return void audio.play(null)
  const remote = isPublished(t.file) && !(await isKept(t.file))
  if (remote) focus.downloadState(t.id, 'loading')
  const ok = await audio.play({ url: t.file, loop: t.loop, lufs: t.lufs, chords: t.chords })
  // A later choice may have replaced this one while it loaded.
  if (remote || !ok) focus.downloadState(t.id, ok ? null : 'failed')
}

const ROOTS: Record<string, number> = {
  C: 261.63,
  D: 293.66,
  E: 329.63,
  F: 349.23,
  G: 392,
  A: 440,
  B: 493.88,
}
function rootOf(scale?: string): number {
  const m = /^([A-G])([#b]?)/.exec(scale ?? '')
  if (!m) return ROOTS.D!
  const f = ROOTS[m[1]!]!
  return m[2] === '#' ? f * 1.0595 : m[2] === 'b' ? f / 1.0595 : f
}

function onKey(e: KeyboardEvent) {
  if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return
  const t = e.target as HTMLElement | null
  if (!t?.closest?.(props.quiet ? '[data-focus-keys]' : '.ProseMirror')) return
  let kind: KeyKind | null = null
  if (e.key === 'Enter') kind = 'enter'
  else if (e.key === 'Backspace' || e.key === 'Delete') kind = 'delete'
  else if (e.key === ' ') kind = 'space'
  else if (e.key.length === 1) kind = 'letter'
  if (!kind) return
  if (!props.quiet) audio.key(kind)
  // The pond answers the end of a sentence, not each key; the heron notices the writing. The
  // terminal's screens show the letter itself.
  const now = sessionClock.seconds()
  hidePlate()
  // A new paragraph changes the drive's lane, and sends a gust across a Monet or the far waters.
  const p = painter.value
  if (
    e.key === 'Enter' &&
    (p instanceof DrivePainter || p instanceof MonetPainter || p instanceof FarWatersPainter)
  )
    p.paragraph(now)
  if (/^[.!?…]$/.test(e.key)) painter.value?.ripple(now)
  else painter.value?.typed(now, e.key.length === 1 ? e.key : '')
}
</script>

<template>
  <div
    class="focus-ambience"
    :class="{ light, still }"
    aria-hidden="true"
    data-testid="focus-ambience"
  >
    <Transition name="scene">
      <div :key="scene?.id ?? 'none'" class="layer">
        <canvas v-if="source?.kind === 'painted'" ref="canvas" class="paint" />
        <img
          v-else-if="source?.kind === 'image' && fileOf"
          :src="fileOf"
          alt=""
          class="media drift"
          @load="measure($event.target as HTMLImageElement)"
        />
        <video
          v-else-if="source?.kind === 'video' && fileOf"
          :src="fileOf"
          class="media"
          autoplay
          muted
          loop
          playsinline
          @loadeddata="measure($event.target as HTMLVideoElement)"
        />
        <iframe
          v-else-if="source?.kind === 'html' && html"
          :srcdoc="html"
          sandbox="allow-scripts"
          class="media page"
          tabindex="-1"
          title=""
        />
        <Transition name="wait">
          <div
            v-if="waiting"
            class="wait"
            :style="{ background: waiting.tone }"
            data-testid="focus-waiting"
          >
            <img v-if="waiting.picture" :src="waiting.picture" alt="" class="wait-picture" />
            <p class="wait-card">
              <span class="wait-enso"><BrandArt name="enso-small" /></span>
              {{ t('focus.waters.loading') }}
            </p>
          </div>
        </Transition>
      </div>
    </Transition>
    <Transition name="plate">
      <p v-if="plateText" class="plate" data-testid="focus-plate">
        <span class="plate-title">{{ plateText.title }}</span>
        <span class="plate-meta">{{ plateText.painter }}</span>
        <span class="plate-meta">{{ plateText.museum }}</span>
      </p>
    </Transition>
  </div>
</template>

<style scoped>
.focus-ambience {
  position: absolute;
  inset: 0;
  z-index: 0;
  overflow: hidden;
  pointer-events: none;
  background: var(--sheet);
}
.layer {
  position: absolute;
  inset: 0;
}
.paint,
.media {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
  border: 0;
  object-fit: cover;
}
/* A picture drifts very slowly, so it lives without moving. */
.drift {
  animation: drift 140s ease-in-out infinite alternate;
  transform-origin: 60% 50%;
}
@keyframes drift {
  from {
    transform: scale(1.04) translateX(0);
  }
  to {
    transform: scale(1.1) translateX(-1.5%);
  }
}
.still .drift {
  animation: none;
}
/* The painting's label: a small card of the page's glass at the foot of the wall. */
.plate {
  position: absolute;
  left: calc(28px + env(safe-area-inset-left, 0px));
  bottom: calc(26px + env(safe-area-inset-bottom, 0px));
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
  /* Narrow enough to hang in the margin beside the page. */
  max-width: 226px;
  margin: 0;
  padding: 10px 14px 11px;
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--sheet) 78%, transparent);
  box-shadow:
    0 0 0 1px color-mix(in srgb, var(--focus-glass) 30%, transparent),
    var(--shadow-float);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  color: var(--ink);
}
.plate-title {
  margin-bottom: 2px;
  font: var(--type-synopsis);
  font-size: 17px;
  text-wrap: balance;
}
.plate-meta {
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  letter-spacing: 0.02em;
}
/* Far waters, until its first frame: the place's own picture out of focus, and a small card of
   the page's glass where the boat will be, with the ensō turning. */
.wait {
  position: absolute;
  inset: 0;
  overflow: hidden;
}
.wait-picture {
  position: absolute;
  inset: -5%;
  width: 110%;
  height: 110%;
  object-fit: cover;
  filter: blur(22px);
}
.wait-card {
  position: absolute;
  left: 72%;
  top: 50%;
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0;
  padding: 9px 16px 9px 12px;
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--sheet) 78%, transparent);
  box-shadow:
    0 0 0 1px color-mix(in srgb, var(--focus-glass) 30%, transparent),
    var(--shadow-float);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  color: var(--ink);
  font: var(--type-ui-body);
  white-space: nowrap;
  transform: translate(-50%, -50%);
  /* A scene that comes at once never shows its card. */
  animation: wait-in 0.5s var(--ease) 0.35s both;
}
.wait-enso {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  animation: wait-turn 2.6s linear infinite;
}
.wait-enso :deep(svg) {
  width: 22px;
  height: 22px;
}
@keyframes wait-in {
  from {
    opacity: 0;
  }
}
@keyframes wait-turn {
  to {
    transform: rotate(360deg);
  }
}
.still .wait-enso {
  animation: none;
}
.wait-leave-active {
  transition: opacity 1.1s var(--ease);
}
.wait-leave-to {
  opacity: 0;
}
/* On a narrow screen the page takes the whole wall. */
@media (max-width: 760px) {
  .plate,
  .wait-card {
    display: none;
  }
}
.plate-enter-active {
  transition:
    opacity 1.6s var(--ease),
    transform 1.6s var(--ease);
}
.plate-leave-active {
  transition: opacity 0.9s var(--ease);
}
.plate-enter-from {
  opacity: 0;
  transform: translateY(6px);
}
.plate-leave-to {
  opacity: 0;
}
.scene-enter-active,
.scene-leave-active {
  transition: opacity 1.4s ease;
}
.scene-enter-from,
.scene-leave-to {
  opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
  .scene-enter-active,
  .scene-leave-active,
  .plate-enter-active,
  .plate-leave-active,
  .wait-leave-active {
    transition: none;
  }
  .wait-card,
  .wait-enso {
    animation: none;
  }
}
</style>
