<script setup lang="ts">
// A cloud with a lock: end-to-end encrypted Shiro Cloud (docs/sync/e2e.md). Lucide has no such
// glyph, so this one is drawn on its grid: the open cloud of Lucide's cloud-check with a lock
// where the check sits. Takes the same size and stroke-width props as a Lucide icon, so it can
// stand in a map of Lucide components.
withDefaults(defineProps<{ size?: number | string; strokeWidth?: number | string }>(), {
  size: 24,
  strokeWidth: 2,
})
</script>

<template>
  <svg
    xmlns="http://www.w3.org/2000/svg"
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    :stroke-width="strokeWidth"
    stroke-linecap="round"
    stroke-linejoin="round"
    class="lucide lucide-cloud-lock"
  >
    <path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242" />
    <rect x="8" y="15" width="8" height="6" rx="1.5" />
    <path class="shackle" d="M10 15v-2a2 2 0 0 1 4 0v2" />
  </svg>
</template>
