<script setup lang="ts">
import { useMediaQuery } from '@vueuse/core'
import { ChevronDown, ChevronRight } from 'lucide-vue-next'
import {
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuSub,
  DropdownMenuSubContent,
} from 'reka-ui'
import { ref, type Component } from 'vue'
import SubmenuTrigger from './SubmenuTrigger.vue'

// A row of a thing's menu that opens more choices (Add to collection, Move to…): icon, label and a
// chevron, then the choices in a menu of their own, beside the row: reka's `right` unless a side is
// asked. An unset `side` passed on would override it and open them below the row, flipped over the
// menu near the window's foot, where the pointer could not reach them across its rows.
//
// On a phone there is no room beside the menu, and a menu of its own would cover this one: the row
// opens its choices under it, in this menu, a step in (docs/templates/README.md, “Template menus”).
defineProps<{
  icon: Component
  label: string
  testid?: string
  /** Where the choices open: `left` in a menu that opens near the window's right edge. */
  side?: 'left' | 'right'
}>()
const phone = useMediaQuery('(max-width: 599px)')
const open = ref(false)
function toggle(e: Event) {
  // The menu stays open: the row only shows or hides its choices.
  e.preventDefault()
  open.value = !open.value
}
</script>

<template>
  <template v-if="phone">
    <DropdownMenuItem
      class="shiro-menu-item with-icon"
      :data-testid="testid"
      :aria-expanded="open"
      @select="toggle"
    >
      <component :is="icon" :size="16" :stroke-width="1.8" aria-hidden="true" />
      <span class="shiro-menu-text">{{ label }}</span>
      <ChevronDown v-if="open" :size="14" :stroke-width="1.8" aria-hidden="true" />
      <ChevronRight v-else :size="14" :stroke-width="1.8" aria-hidden="true" />
    </DropdownMenuItem>
    <div v-if="open" class="inline" role="group" :aria-label="label">
      <slot />
    </div>
  </template>
  <DropdownMenuSub v-else>
    <SubmenuTrigger class="shiro-menu-item with-icon" :data-testid="testid">
      <component :is="icon" :size="16" :stroke-width="1.8" aria-hidden="true" />
      <span class="shiro-menu-text">{{ label }}</span>
      <ChevronRight :size="14" :stroke-width="1.8" aria-hidden="true" />
    </SubmenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuSubContent class="shiro-menu" v-bind="side ? { side } : {}" :side-offset="4">
        <slot />
      </DropdownMenuSubContent>
    </DropdownMenuPortal>
  </DropdownMenuSub>
</template>

<style scoped>
/* Its choices, a step in under the row they belong to. */
.inline {
  margin-left: 14px;
  padding-left: 6px;
  border-left: 1px solid var(--line);
}
</style>
