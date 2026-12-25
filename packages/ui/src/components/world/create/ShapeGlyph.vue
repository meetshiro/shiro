<script setup lang="ts">
import { ratioOf } from '@shiro/ai'
import { computed } from 'vue'

// A ratio drawn as its own outline, fitted in a 14 px square: 9:16 tall, 16:9 wide.
const props = defineProps<{ ratio: string }>()
const box = computed(() => {
  const r = ratioOf(props.ratio)
  if (r === null) return null
  return r >= 1
    ? { w: 14, h: Math.max(4, Math.round(14 / r)) }
    : { w: Math.max(4, Math.round(14 * r)), h: 14 }
})
</script>

<template>
  <span class="glyph" aria-hidden="true">
    <span v-if="box" class="shape" :style="{ width: `${box.w}px`, height: `${box.h}px` }" />
    <span v-else class="auto">✦</span>
  </span>
</template>

<style scoped>
.glyph {
  display: inline-grid;
  place-items: center;
  width: 16px;
  height: 16px;
  flex: none;
}
.shape {
  box-sizing: border-box;
  border: 1.6px solid currentColor;
  border-radius: 3px;
}
.auto {
  font-size: 11px;
  line-height: 1;
}
</style>
