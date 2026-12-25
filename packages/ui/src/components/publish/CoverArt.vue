<script setup lang="ts">
import { ref, watch } from 'vue'
import {
  COVER_W,
  coverInk,
  coverTone,
  coverVeil,
  layoutCover,
  type CoverBlock,
  type CoverLayout,
  type CoverText,
  type CoverTone,
} from './coverType'

// A cover as it will be kept (docs/start-with-ai, "The cover"): the art, and over it the title, the
// subtitle and the pen name in HTML and CSS, laid out by `layoutCover`, the same layout
// `setCoverType` draws into the file. Sizes are in the cover's own pixels (1600 wide) scaled to
// the box by a container unit, so a thumbnail and a large preview are the same cover.
const props = defineProps<{
  /** The art: its address to show, and its bytes to read its tone from. */
  url: string
  art?: Blob | null
  text: CoverText
}>()

const layout = ref<CoverLayout | null>(null)
const tone = ref<CoverTone>({ top: false, foot: false })

watch(
  () => [props.text.title, props.text.subtitle, props.text.author, props.text.face] as const,
  async () => {
    const want = props.text
    const l = await layoutCover(want).catch(() => null)
    if (want === props.text) layout.value = l
  },
  { immediate: true },
)
watch(
  () => props.art,
  async (a) => {
    if (!a) return
    const t = await coverTone(a).catch(() => null)
    if (t && a === props.art) tone.value = t
  },
  { immediate: true },
)

/** A pixel of the 1600-wide cover, in CSS. */
const u = (px: number) => `calc(${px} * 100cqw / ${COVER_W})`
function blockStyle(b: CoverBlock, light: boolean) {
  return {
    top: u(b.top),
    fontSize: u(b.size),
    lineHeight: u(b.line),
    fontWeight: String(b.weight),
    letterSpacing: u(b.track),
    color: coverInk(light),
    textShadow: `0 0 ${u(18)} ${light ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.45)'}`,
  }
}
</script>

<template>
  <div class="cover-art" data-testid="cover-art">
    <img :src="url" alt="" draggable="false" />
    <div
      class="veil top"
      :style="{
        background: `linear-gradient(rgba(${coverVeil(tone.top)},0.42), rgba(${coverVeil(tone.top)},0))`,
      }"
    />
    <div
      class="veil foot"
      :style="{
        background: `linear-gradient(rgba(${coverVeil(tone.foot)},0), rgba(${coverVeil(tone.foot)},0.42))`,
      }"
    />
    <template v-if="layout">
      <p
        class="block"
        :style="{ ...blockStyle(layout.title, tone.top), fontFamily: layout.family }"
        data-testid="cover-art-title"
      >
        <span v-for="(l, i) in layout.title.lines" :key="i">{{ i ? ` ${l}` : l }}</span>
      </p>
      <p
        v-if="layout.subtitle"
        class="block"
        :style="{ ...blockStyle(layout.subtitle, tone.top), fontFamily: layout.family }"
      >
        <span v-for="(l, i) in layout.subtitle.lines" :key="i">{{ i ? ` ${l}` : l }}</span>
      </p>
      <p
        v-if="layout.author"
        class="block"
        :style="{ ...blockStyle(layout.author, tone.foot), fontFamily: layout.family }"
        data-testid="cover-art-author"
      >
        <span v-for="(l, i) in layout.author.lines" :key="i">{{ i ? ` ${l}` : l }}</span>
      </p>
    </template>
  </div>
</template>

<style scoped>
.cover-art {
  position: relative;
  container-type: inline-size;
  aspect-ratio: 1600 / 2560;
  overflow: hidden;
  background: var(--lift);
}
img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.veil {
  position: absolute;
  left: 0;
  right: 0;
  pointer-events: none;
}
.veil.top {
  top: 0;
  height: 45%;
}
.veil.foot {
  bottom: 0;
  height: 22%;
}
.block {
  position: absolute;
  left: calc(130 * 100cqw / 1600);
  right: calc(130 * 100cqw / 1600);
  margin: 0;
  text-align: center;
  white-space: nowrap;
  pointer-events: none;
}
.block span {
  display: block;
}
</style>
