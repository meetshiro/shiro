<script setup lang="ts">
import { DropdownMenuItem } from 'reka-ui'
import type { Component } from 'vue'

// One row of a thing's menu (docs/design, "Menus"): its icon, its label, and at the right end a hint
// when the same thing has a faster way (⌘ click, a shortcut). Built on reka's menu item, so it works
// in a ⋯ dropdown and in a right-click menu (ItemMenu) alike.
defineProps<{
  icon: Component
  label: string
  hint?: string | null
  danger?: boolean
  disabled?: boolean
}>()
const emit = defineEmits<{ select: [e: Event] }>()
</script>

<template>
  <DropdownMenuItem
    class="shiro-menu-item with-icon"
    :class="{ danger }"
    :disabled="disabled"
    @select="(e: Event) => emit('select', e)"
  >
    <component :is="icon" :size="16" :stroke-width="1.8" aria-hidden="true" />
    <span class="shiro-menu-text">{{ label }}</span>
    <span v-if="hint" class="shiro-menu-hint" aria-hidden="true">{{ hint }}</span>
  </DropdownMenuItem>
</template>
