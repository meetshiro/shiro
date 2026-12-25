<script setup lang="ts">
import { DropdownMenuSeparator } from 'reka-ui'
import type { NewItem } from '../base/NewMenu.vue'
import { Plus } from 'lucide-vue-next'
import TemplateMenuItems from '../templates/TemplateMenuItems.vue'
import MenuRow from './MenuRow.vue'
import MenuSubRow from './MenuSubRow.vue'

// What the New button there makes, as the right-click menu of a list's empty space (docs/design,
// "Menus"): the same rows with their icons; a null is a separator.
defineProps<{ items: (NewItem | null)[] }>()
</script>

<template>
  <template v-for="(x, i) in items" :key="x?.id ?? `sep-${i}`">
    <DropdownMenuSeparator v-if="!x" class="shiro-menu-sep" />
    <MenuSubRow
      v-else-if="x.templates"
      :icon="x.icon ?? Plus"
      :label="x.label"
      :testid="x.testid ? `menu-${x.testid}` : undefined"
    >
      <TemplateMenuItems :groups="x.templates.groups" @pick="x.templates.pick" />
    </MenuSubRow>
    <MenuRow
      v-else
      :icon="x.icon!"
      :label="x.label"
      :data-testid="x.testid ? `menu-${x.testid}` : undefined"
      @select="x.run()"
    />
  </template>
</template>
