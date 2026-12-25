<script setup lang="ts">
import type { ProjectSummary } from '@shiro/core'
import { Lock } from 'lucide-vue-next'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useBackend } from '../../backend/types'
import { useShelfStore } from '../../stores/shelf'

// The cover image set in Publish, else a placeholder: plain cloth in a label colour (picked on
// Home, else given by the book's id) with a printed rule. The title is shown under it, never on it.
//
// It is drawn as a closed book: the cover is a lid hinged on the spine, over a block of pages whose
// first is the title page. In a button, the book lifts and opens a crack when the pointer comes near
// (or `near` from a bigger card around it), sinks when pressed, swings fully open with a few pages
// riffling past while `opening`, and swings shut while `closing` (back on Home after Write). With
// reduced motion it never moves: near only brightens the cloth.
const props = withDefaults(
  defineProps<{
    project: ProjectSummary
    width?: number
    near?: boolean
    opening?: boolean
    closing?: boolean
  }>(),
  { width: 104 },
)
const backend = useBackend()
// The cloth: the label colour the writer picked on Home (the shelf), else the one the book's id gives.
const shelf = useShelfStore()
const tone = computed(() => `var(--label-${shelf.toneOf(props.project.id)})`)

const url = ref<string | null>(null)
function release() {
  if (url.value) URL.revokeObjectURL(url.value)
  url.value = null
}
// Read again on each mount: a replaced cover keeps its path (`assets/cover.jpg`). A cloud book's
// comes by its file's hash, without opening the book.
watch(
  () => [props.project.id, props.project.cover, props.project.coverFile] as const,
  async ([id, path, hash]) => {
    release()
    if (!path && !(hash && backend.cloud)) return
    try {
      const data = path
        ? await (await backend.fs(id)).readBytes(path)
        : await backend.cloud!.coverBytes(id, hash!)
      if (id !== props.project.id || path !== props.project.cover) return
      if (hash !== props.project.coverFile) return
      url.value = URL.createObjectURL(
        new Blob([new Uint8Array(data)], {
          type: (path ? /\.png$/i.test(path) : isPng(data)) ? 'image/png' : 'image/jpeg',
        }),
      )
    } catch {
      // Missing or unreadable: the placeholder stays.
    }
  },
  { immediate: true },
)
onBeforeUnmount(release)

/** PNG by its first bytes; anything else is taken as JPEG, the other kind a cover can be. */
const isPng = (d: Uint8Array) => d[0] === 0x89 && d[1] === 0x50 && d[2] === 0x4e && d[3] === 0x47
</script>

<template>
  <div
    class="cover"
    :class="{ image: url, near, opening, closing, carnet: project.type === 'carnet' }"
    :style="{
      width: `${width}px`,
      height: `${Math.round(width * 1.46)}px`,
      '--tone': tone,
      '--title-size': `${Math.max(9, Math.round(width / 11))}px`,
    }"
    aria-hidden="true"
  >
    <span class="shadow" />
    <span class="body">
      <span class="pages" data-cover-page>
        <span class="title-page">
          <i />
          <span class="title">{{ project.title }}</span>
        </span>
      </span>
      <span class="leaf" />
      <span class="leaf" />
      <span class="leaf" />
      <span class="lid">
        <span class="front">
          <img v-if="url" :src="url" alt="" @error="release" />
          <!-- A Carnet (docs/specs/2026-12-06-carnet.md): a soft cover held shut by its band. -->
          <span v-if="project.type === 'carnet' && !url" class="band" />
          <!-- An encrypted book this device has not unlocked: its cover comes with the key. -->
          <Lock
            v-else-if="project.locked"
            class="lock"
            :size="Math.round(width / 5)"
            :stroke-width="1.6"
          />
        </span>
        <span class="back" />
      </span>
    </span>
  </div>
</template>

<style scoped>
/* A Carnet: rounder, softer corners, and an elastic band down its front near the edge. */
.cover.carnet {
  border-radius: 8px;
}
.band {
  position: absolute;
  top: 0;
  bottom: 0;
  right: 14%;
  width: 4%;
  min-width: 3px;
  background: color-mix(in srgb, var(--ink) 55%, var(--tone));
  opacity: 0.85;
}
.lock {
  position: absolute;
  inset: 0;
  margin: auto;
  color: color-mix(in srgb, var(--on-ink) 70%, transparent);
}
.cover {
  position: relative;
  flex: none;
  border-radius: 4px 7px 7px 4px;
  perspective: 900px;
  --lift: 0px;
  --sink: 1;
}
.shadow,
.body,
.front,
.back {
  position: absolute;
  inset: 0;
  border-radius: inherit;
}
.shadow {
  box-shadow: var(--shadow-card);
  transition:
    box-shadow 0.32s,
    transform 0.32s cubic-bezier(0.2, 0.8, 0.2, 1);
}
.body {
  transform-style: preserve-3d;
  transform: translateY(var(--lift)) scale(var(--sink));
  transition: transform 0.32s cubic-bezier(0.2, 0.8, 0.2, 1);
}
/* The block of pages under the lid: their edges show on the right, the title page on top. Shut,
   the lid lies in the pages' plane, and two layers in one plane of a 3D scene have no set order:
   as a swing shut ended, the engine sometimes drew the pages over the lid for a frame, a white
   flash with the cloth peeking out around it. So the pages sit 2px back, the leaves 1px back, and
   the lid is always in front. */
.pages {
  position: absolute;
  inset: 2px -2px 2px 3px;
  overflow: hidden;
  transform: translateZ(-2px);
  border-radius: 2px 5px 5px 2px;
  background:
    repeating-linear-gradient(
        90deg,
        var(--sheet) 0 2px,
        color-mix(in srgb, var(--line-strong) 60%, var(--sheet)) 2px 3px
      )
      right / 4px 100% no-repeat,
    var(--sheet);
}
.title-page {
  position: absolute;
  inset: 0 4px 0 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 30% 10px 0;
}
.title-page i {
  width: 58%;
  height: 3px;
  border-top: 1px solid var(--line-strong);
  border-bottom: 1px solid var(--line-strong);
}
.title {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  color: var(--ink);
  /* Leading the serif's descenders fit in: the clamp crops the last line at its line box. */
  font: 500 var(--title-size) / 1.3 var(--font-serif);
  text-align: center;
  overflow-wrap: anywhere;
}
.leaf {
  position: absolute;
  inset: 2px -1px 2px 3px;
  border-radius: 2px 5px 5px 2px;
  background: var(--sheet);
  box-shadow: inset 1px 0 0 var(--line);
  opacity: 0;
  transform: translateZ(-1px);
  transform-origin: left center;
  backface-visibility: hidden;
}
.lid {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  transform-origin: left center;
  transform-style: preserve-3d;
  transition: transform 0.38s cubic-bezier(0.3, 0.7, 0.2, 1);
}
.front,
.back {
  overflow: hidden;
  backface-visibility: hidden;
}
.front {
  background: linear-gradient(160deg, var(--tone), color-mix(in srgb, var(--tone) 55%, var(--ink)));
  box-shadow: inset 4px 0 0 color-mix(in srgb, var(--on-ink) 14%, transparent);
  transition: filter 0.2s;
}
.back {
  border-radius: 7px 4px 4px 7px;
  background: color-mix(in srgb, var(--label-ochre) 10%, var(--sheet));
  transform: rotateY(180deg);
}
/* Two printed lines near the head, like a cloth binding. */
.cover:not(.image) .front::after {
  content: '';
  position: absolute;
  top: 14%;
  left: 14%;
  right: 11%;
  height: 1px;
  background: color-mix(in srgb, var(--on-ink) 35%, transparent);
  box-shadow: 0 4px 0 color-mix(in srgb, var(--on-ink) 20%, transparent);
}
.front img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

/* Near: it rises and opens a crack on its spine. Leaving eases it back from wherever it is. */
:hover > .cover,
:focus-visible > .cover,
.cover.near {
  --lift: -4px;
}
:hover > .cover .lid,
:focus-visible > .cover .lid,
.cover.near .lid {
  transform: rotateY(-34deg);
}
:hover > .cover .shadow,
:focus-visible > .cover .shadow,
.cover.near .shadow {
  box-shadow: var(--shadow-lift);
  transform: translateY(-2px);
}
/* Pressed: it sinks, so the click is felt before anything moves. */
:active > .cover {
  --sink: 0.965;
}
:active > .cover .body,
:active > .cover .shadow {
  transition-duration: 0.09s;
}
:active > .cover .shadow {
  box-shadow: var(--shadow-card);
  transform: none;
}
/* The right-click menu opens with the book at rest. */
[data-state='open'] > .cover {
  --lift: 0px;
}
[data-state='open'] > .cover .lid {
  transform: none;
}
[data-state='open'] > .cover .shadow {
  box-shadow: var(--shadow-card);
  transform: none;
}

/* Opening: the lid swings right over, the book rises, and three pages riffle past. */
.cover.opening {
  --lift: -6px;
  --sink: 1.04;
}
.cover.opening .lid {
  transform: rotateY(-168deg);
  transition: transform 0.46s cubic-bezier(0.45, 0, 0.2, 1);
}
.cover.opening .leaf {
  animation: cover-riffle 0.3s cubic-bezier(0.4, 0, 0.3, 1) 0.24s both;
}
.cover.opening .leaf:nth-of-type(2) {
  animation-delay: 0.3s;
}
.cover.opening .leaf:nth-of-type(3) {
  animation-delay: 0.36s;
}
/* Back from Write: the book shuts on the shelf. */
.cover.closing .lid {
  animation: cover-shut 0.42s cubic-bezier(0.3, 0.7, 0.2, 1) both;
}
@keyframes cover-riffle {
  0% {
    opacity: 1;
    transform: translateZ(-1px) rotateY(0);
  }
  99% {
    opacity: 1;
    transform: translateZ(-1px) rotateY(-170deg);
  }
  100% {
    opacity: 0;
    transform: translateZ(-1px) rotateY(-170deg);
  }
}
@keyframes cover-shut {
  from {
    transform: rotateY(-150deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .cover,
  .cover.opening {
    --lift: 0px !important;
    --sink: 1 !important;
  }
  .lid,
  .cover.opening .lid {
    transform: none !important;
    animation: none !important;
  }
  .leaf {
    animation: none !important;
  }
  .shadow {
    transform: none !important;
  }
  :hover > .cover .front,
  :focus-visible > .cover .front,
  .cover.near .front {
    filter: brightness(1.08);
  }
}
</style>
