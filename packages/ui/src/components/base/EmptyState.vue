<script setup lang="ts">
import BrandArt, { type BrandArtName } from './BrandArt.vue'

// Empty states say what to do next in one line, under the heron when the whole sheet is empty.
defineProps<{ text: string; art?: BrandArtName }>()
</script>

<template>
  <div class="empty" role="status">
    <BrandArt v-if="art" :name="art" class="heron" />
    <p>{{ text }}</p>
    <slot />
  </div>
</template>

<style scoped>
.empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-4);
  padding: var(--space-7) var(--space-5);
}
.heron {
  width: 160px;
  height: 153px;
  color: var(--ink);
}
.heron.heron-launch {
  height: 160px;
}
.empty p {
  margin: 0;
  max-width: 420px;
  text-align: center;
  font: var(--type-ui-body);
  color: var(--ink-faint);
}
</style>
