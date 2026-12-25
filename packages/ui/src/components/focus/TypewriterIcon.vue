<script setup lang="ts">
// A manual typewriter, drawn like the app's other line icons (24 grid, round caps): the sheet in
// the roller, the carriage, the body and three rows of keys.
withDefaults(defineProps<{ size?: number; strokeWidth?: number }>(), { size: 24, strokeWidth: 2 })
</script>

<template>
  <svg
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    :stroke-width="strokeWidth"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d="M8 8V3h8v5" />
    <rect x="3" y="8" width="18" height="3" rx="1.5" />
    <path d="M5 11l-1.5 9h17L19 11" />
    <path d="M8 14.5h.01M12 14.5h.01M16 14.5h.01M9 17.5h6" />
  </svg>
</template>
