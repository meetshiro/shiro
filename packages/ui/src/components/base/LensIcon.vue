<script setup lang="ts">
// Lens icons from the app screens canvas (1.6px stroke, 18px). Stand-ins until Shiro has its own set.
import type { Lens } from '@shiro/core'

defineProps<{ name: Lens; size?: number }>()
</script>

<template>
  <svg
    :width="size ?? 18"
    :height="size ?? 18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.6"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <template v-if="name === 'board'">
      <rect x="4" y="4" width="7" height="7" rx="1.5" />
      <rect x="13" y="4" width="7" height="7" rx="1.5" />
      <rect x="4" y="13" width="7" height="7" rx="1.5" />
      <rect x="13" y="13" width="7" height="7" rx="1.5" />
    </template>
    <path v-else-if="name === 'write'" d="M4 20h4L19 9l-4-4L4 16z" />
    <template v-else-if="name === 'world'">
      <circle cx="12" cy="12" r="8.5" />
      <path
        d="M3.5 12h17M12 3.5c2.5 2.6 3.6 5.4 3.6 8.5s-1.1 5.9-3.6 8.5c-2.5-2.6-3.6-5.4-3.6-8.5s1.1-5.9 3.6-8.5z"
      />
    </template>
    <template v-else-if="name === 'research'">
      <path d="M5 4h10l4 4v12H5z" />
      <path d="M15 4v4h4M8 12h8M8 16h5" />
    </template>
    <template v-else>
      <path d="M6 3.5h9.5a2 2 0 0 1 2 2V20.5H8a2 2 0 0 1-2-2z" />
      <path d="M6 18.5a2 2 0 0 1 2-2h9.5M10 8h4" />
    </template>
  </svg>
</template>
