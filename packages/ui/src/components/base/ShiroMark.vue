<script setup lang="ts">
import BrandArt from './BrandArt.vue'

// The Shiro mark: the heron's head and neck inside a light ensō, in ink.
withDefaults(defineProps<{ size?: number }>(), { size: 36 })
</script>

<template>
  <BrandArt name="mark" class="mark" :style="{ width: `${size}px`, height: `${size}px` }" />
</template>

<style scoped>
.mark {
  color: var(--ink);
}
</style>
