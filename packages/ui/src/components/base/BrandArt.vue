<script lang="ts">
import ensoSmall from '../../assets/brand/shiro-enso-small.svg?raw'
import thinking from '../../assets/brand/shiro-thinking.svg?raw'
import mark from '../../assets/brand/heron-mark.svg?raw'
import offlineStill from '../../assets/brand/heron-offline-static.svg?raw'

/**
 * The brand art: the ensō, the lockup and the heron. Every piece draws in currentColor, so the
 * place that shows it picks the token (vermilion for the mark, ai for Shiro, ink for the heron).
 */
export type BrandArtName =
  | 'mark'
  | 'seal'
  | 'enso'
  | 'enso-small'
  | 'enso-draw'
  | 'thinking'
  | 'lockup'
  | 'heron-empty'
  | 'heron-still'
  | 'heron-launch'
  | 'heron-offline'
  | 'heron-waiting'
  | 'heron-milestone'
  | 'heron-takeoff'
  | 'heron-land'

const FILES: Record<BrandArtName, string> = {
  mark: 'heron-mark',
  seal: 'shiro-seal',
  enso: 'shiro-enso',
  'enso-small': 'shiro-enso-small',
  'enso-draw': 'shiro-enso-draw',
  thinking: 'shiro-thinking',
  lockup: 'shiro-lockup',
  'heron-empty': 'heron-empty',
  'heron-still': 'heron-empty-static',
  'heron-launch': 'heron-launch',
  'heron-offline': 'heron-offline',
  'heron-waiting': 'heron-waiting',
  'heron-milestone': 'heron-milestone',
  'heron-takeoff': 'heron-takeoff',
  'heron-land': 'heron-land',
}
/** With reduced motion each animated piece shows its resting frame instead. */
const STILL: Partial<Record<BrandArtName, string>> = {
  'enso-draw': 'shiro-enso',
  thinking: 'shiro-enso-small',
  'heron-empty': 'heron-empty-static',
  'heron-launch': 'heron-launch-static',
  'heron-offline': 'heron-offline-static',
  'heron-waiting': 'heron-empty-static',
  'heron-milestone': 'heron-milestone-static',
  'heron-land': 'heron-empty-static',
}

// The small pieces and the mark ship with the shell; the large ones load when first shown. The
// heron at rest ships too (the corner cards draw it already): a page left open across a release
// can no longer fetch the old pieces, and that is when Shiro asks for a refresh (UpdateCard).
const EAGER: Record<string, string> = {
  'shiro-enso-small': ensoSmall,
  'shiro-thinking': thinking,
  'heron-mark': mark,
  'heron-offline-static': offlineStill,
}
const LAZY = import.meta.glob<string>('../../assets/brand/*.svg', {
  query: '?raw',
  import: 'default',
})
const loaded = new Map<string, string>(Object.entries(EAGER))

async function load(file: string): Promise<string> {
  const hit = loaded.get(file)
  if (hit) return hit
  const svg = await LAZY[`../../assets/brand/${file}.svg`]!()
  loaded.set(file, svg)
  return svg
}
</script>

<script setup lang="ts">
import { usePreferredReducedMotion } from '@vueuse/core'
import { computed, nextTick, onBeforeUnmount, ref, useId, watch, watchEffect } from 'vue'
import { watchArt } from './artMotion'

const props = defineProps<{ name: BrandArtName }>()

const motion = usePreferredReducedMotion()
const file = computed(() =>
  motion.value === 'reduce' ? (STILL[props.name] ?? FILES[props.name]) : FILES[props.name],
)

// Filter and mask ids are made unique, so two pieces on one screen never share a definition.
const uid = useId()
const unique = (svg: string) => svg.replace(/\b(id="|url\(#)([\w-]+)/g, `$1${uid}-$2`)

const markup = ref(loaded.has(file.value) ? unique(loaded.get(file.value)!) : '')
// A piece that cannot be fetched shows its resting frame when that shipped with the shell, else
// nothing.
watchEffect(async () => {
  const f = file.value
  const svg = await load(f).catch(() => loaded.get(STILL[props.name] ?? '') ?? '')
  if (f === file.value) markup.value = unique(svg)
})

// Its animation runs only while it is seen, and rests through a still opening (artMotion.ts).
const host = ref<HTMLElement | null>(null)
let unwatch = () => {}
watch(
  [host, markup],
  async () => {
    unwatch()
    await nextTick()
    unwatch = host.value ? watchArt(host.value) : () => {}
  },
  { immediate: true, flush: 'post' },
)
onBeforeUnmount(() => unwatch())
</script>

<template>
  <!-- eslint-disable-next-line vue/no-v-html -- bundled brand files, no outside input -->
  <span ref="host" class="art" :class="name" aria-hidden="true" v-html="markup" />
</template>

<style scoped>
.art {
  display: inline-block;
  flex: none;
  line-height: 0;
}
.art :deep(svg) {
  display: block;
  width: 100%;
  height: 100%;
}
</style>
