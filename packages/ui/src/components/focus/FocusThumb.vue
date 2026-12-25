<script setup lang="ts">
import { Code } from 'lucide-vue-next'
import { computed, onMounted, ref } from 'vue'
import type { CollectionScene } from '../../focus/collection'
import { PaperPainter } from '../../focus/paper'
import { PondPainter } from '../../focus/pond'
import { STILL_WATER } from '../../focus/stillWater'
import { TerminalPainter } from '../../focus/terminal'
import { HACKER } from '../../focus/hacker'
import { DrivePainter } from '../../focus/drive'
import { SYNTHWAVE } from '../../focus/synthwave'
import { MistPainter } from '../../focus/mistPainter'
import { MIST } from '../../focus/mist'
import { AfterHoursPainter } from '../../focus/afterHoursPainter'
import { BlueHourPainter } from '../../focus/blueHourPainter'
import { BLUE_HOUR } from '../../focus/blueHour'
import { MidnightTrainPainter } from '../../focus/midnightTrainPainter'
import { MONET } from '../../focus/monet'
import { watersThumb } from '../../focus/farWatersThumbs'

// A scene's picture in the focus panel: painted scenes are painted once, small; pictures and
// videos show themselves; an animated page shows a sign for one (it only runs as the background).
const props = defineProps<{ scene: CollectionScene; dark: boolean }>()
const canvas = ref<HTMLCanvasElement | null>(null)
// Monet's painter moves the painting itself in WebGL; still, the painting is its own picture.
const painting = computed(() => {
  const s = props.scene.source
  const m = s.kind === 'painted' && s.painter === 'monet' ? MONET.find((x) => x.id === s.id) : null
  const file = m?.works[0]?.file
  return m && file ? { file, at: `${m.focus[0] * 100}% ${m.focus[1] * 100}%` } : null
})

// Far waters is 3D: its thumbnails are pictures of the scene, made ahead (farWatersThumbs.ts).
const waters = computed(() => {
  const s = props.scene.source
  return s.kind === 'painted' && s.painter === 'waters' ? watersThumb(s.id, props.dark) : null
})

onMounted(() => {
  const s = props.scene.source
  const el = canvas.value
  if (s.kind !== 'painted' || !el || painting.value || waters.value) return
  const pond = s.painter === 'pond' ? STILL_WATER.find((p) => p.id === s.id) : undefined
  const term = s.painter === 'terminal' ? HACKER.find((p) => p.id === s.id) : undefined
  const road = s.painter === 'drive' ? SYNTHWAVE.find((p) => p.id === s.id) : undefined
  const mist = s.painter === 'mist' ? MIST.find((p) => p.id === s.id) : undefined
  const dusk = s.painter === 'dusk' ? BLUE_HOUR.find((p) => p.id === s.id) : undefined
  const painter = pond
    ? new PondPainter(el, pond)
    : term
      ? new TerminalPainter(el, term)
      : road
        ? new DrivePainter(el, road)
        : mist
          ? new MistPainter(el, mist)
          : s.painter === 'lofi'
            ? new AfterHoursPainter(el, s.id)
            : s.painter === 'train'
              ? new MidnightTrainPainter(el, s.id, s.files)
              : dusk
                ? new BlueHourPainter(el, dusk, s.files)
                : new PaperPainter(el)
  painter.resize(Math.min(2, globalThis.devicePixelRatio || 1))
  // A few frames in, so the ripples and the drift have started.
  const paint = () => {
    for (let k = 0; k < 4; k++)
      painter.frame(36 + k * 0.2, { dark: props.dark, still: false, drift: 0 })
  }
  paint()
  // Its pictures come in a moment later.
  if (painter instanceof MidnightTrainPainter) void painter.ready.then(paint)
  // So do Blue hour's; once painted, the thumb has no more use for them.
  if (painter instanceof BlueHourPainter)
    void painter.ready.then(() => {
      paint()
      painter.dispose()
    })
})
</script>

<template>
  <span class="thumb">
    <img v-if="painting" :src="painting.file" :style="{ objectPosition: painting.at }" alt="" />
    <img v-else-if="waters" :src="waters" alt="" />
    <canvas v-else-if="scene.source.kind === 'painted'" ref="canvas" />
    <img v-else-if="scene.source.kind === 'image'" :src="scene.source.file" alt="" />
    <video
      v-else-if="scene.source.kind === 'video'"
      :src="scene.source.file"
      muted
      preload="metadata"
    />
    <span v-else class="page"><Code :size="16" :stroke-width="1.8" /></span>
  </span>
</template>

<style scoped>
.thumb {
  position: relative;
  display: block;
  width: 100%;
  aspect-ratio: 16 / 10;
  border-radius: var(--radius-sm);
  overflow: hidden;
  background: var(--sheet-sunken);
}
canvas,
img,
video {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.page {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  color: var(--ink-muted);
}
</style>
