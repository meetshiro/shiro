<script setup lang="ts">
import { pinsOf, type Entry } from '@shiro/core'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useMediaUrls } from '../../composables/useMediaUrl'
import { useWorld } from '../../composables/useWorld'
import { useWorkspaceStore } from '../../stores/workspace'

// On map (docs/analysis 19.2): the maps a place is pinned on, each a thumbnail with the pin, that
// opens the map at it.
const props = defineProps<{ entry: Entry }>()
const { t } = useI18n()
const workspace = useWorkspaceStore()
const w = useWorld()

const pins = computed(() => {
  void workspace.worldVersion
  return pinsOf(workspace.world?.boards ?? [], props.entry.id)
})
const urls = useMediaUrls(
  () => workspace.world?.fs,
  computed(() => pins.value.map((p) => p.board.map!.image)),
)
</script>

<template>
  <section
    v-if="pins.length"
    class="on-map"
    :aria-label="t('world.maps.onMap')"
    data-testid="on-map"
  >
    <h2 class="title">{{ t('world.maps.onMap') }}</h2>
    <ul class="maps">
      <li v-for="p in pins" :key="`${p.board.id}/${p.pin.id}`">
        <button
          type="button"
          class="thumb"
          :aria-label="t('world.maps.onMapOpen', { name: p.board.name, place: entry.name })"
          :style="{ aspectRatio: `1 / ${p.board.map!.aspect ?? 1}` }"
          @click="w.openBoard(p.board.id, p.pin.id)"
        >
          <img v-if="urls[p.board.map!.image]" :src="urls[p.board.map!.image]" alt="" />
          <span class="dot" :style="{ left: `${p.pin.x * 100}%`, top: `${p.pin.y * 100}%` }" />
        </button>
        <span class="name">{{ p.board.name }}</span>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.on-map {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.title {
  margin: 0;
  font: var(--type-section-title);
  color: var(--ink);
}
.maps {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}
.maps li {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 160px;
}
.thumb {
  position: relative;
  width: 160px;
  padding: 0;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  overflow: hidden;
  background: var(--paper-sunken);
  cursor: pointer;
}
.thumb:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.thumb img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: fill;
}
.dot {
  position: absolute;
  width: 10px;
  height: 10px;
  margin: -5px 0 0 -5px;
  border-radius: 50%;
  background: var(--vermilion);
  box-shadow: 0 0 0 2px var(--sheet);
}
.name {
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
</style>
