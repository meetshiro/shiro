<script setup lang="ts">
import { computed } from 'vue'

// Cast faces: initials in circles, the POV ringed in ink, mentioned characters as faint outlines.
const props = withDefaults(
  defineProps<{ cast: string[]; pov?: string | null; mentioned?: string[]; size?: number }>(),
  {
    pov: null,
    mentioned: () => [],
    size: 20,
  },
)

const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('')
const faces = computed(() => [
  ...props.cast.map((name) => ({ name, kind: name === props.pov ? 'pov' : 'in' })),
  ...props.mentioned.filter((m) => !props.cast.includes(m)).map((name) => ({ name, kind: 'ment' })),
])
</script>

<template>
  <span class="faces">
    <span
      v-for="f in faces"
      :key="f.name"
      class="face"
      :class="f.kind"
      :title="f.name"
      :style="{ width: `${size}px`, height: `${size}px`, fontSize: `${Math.round(size * 0.45)}px` }"
      >{{ initials(f.name) }}</span
    >
  </span>
</template>

<style scoped>
.faces {
  display: inline-flex;
  align-items: center;
}
.face {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  font-family: var(--font-sans);
  font-weight: 600;
  line-height: 1;
  color: var(--ink);
  /* On a card the faces take the card's quiet fill and its ground (BoardCard sets both). */
  background: var(--face-fill, var(--sheet-sunken));
  box-shadow: 0 0 0 1.5px var(--face-ground, var(--sheet));
}
.face + .face {
  margin-left: -2px;
}
.face.pov {
  box-shadow:
    0 0 0 1.5px var(--face-ground, var(--sheet)),
    0 0 0 2.5px var(--ink);
  margin-right: 2px;
}
.face.ment {
  background: transparent;
  color: var(--ink-faint);
  box-shadow:
    inset 0 0 0 1.5px var(--line-strong),
    0 0 0 1.5px var(--face-ground, var(--sheet));
}
</style>
