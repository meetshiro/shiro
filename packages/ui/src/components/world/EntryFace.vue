<script setup lang="ts">
import type { Entry } from '@shiro/core'
import { computed } from 'vue'
import { KIND_ICONS } from './kindIcons'

// An entry's face where many are listed (World's home, a folder's page): its main picture, else
// the initials of its name for people, else its kind's icon. `card` fills a picture tile.
const props = defineProps<{ entry: Entry; url?: string; card?: boolean }>()
const PEOPLE = new Set(['character'])
const initials = computed(() =>
  props.entry.name
    .split(/\s+/)
    .filter((p) => /^\p{L}/u.test(p))
    .slice(0, 2)
    .map((p) => p[0]!.toLocaleUpperCase())
    .join(''),
)
</script>

<template>
  <span class="face" :class="{ big: card }" aria-hidden="true">
    <img v-if="url" :src="url" alt="" />
    <span v-else-if="PEOPLE.has(entry.kind) && initials" class="ini">{{ initials }}</span>
    <component :is="KIND_ICONS[entry.kind]" v-else :size="card ? 28 : 14" :stroke-width="1.6" />
  </span>
</template>

<style scoped>
.face {
  flex: none;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  overflow: hidden;
  background: var(--sheet-sunken);
  color: var(--ink-faint);
  font: var(--type-ui-caption);
}
.face img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.ini {
  color: var(--ink-muted);
}
.big {
  position: relative;
  align-content: center;
  width: 100%;
  height: auto;
  aspect-ratio: 4 / 5;
  border-radius: var(--radius-md);
}
.big img {
  position: absolute;
  inset: 0;
}
.big .ini {
  font: var(--type-display);
  color: var(--ink-faint);
}
</style>
