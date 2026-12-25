<script setup lang="ts" generic="T extends ItemTemplate">
import type { AvailableTemplate, ItemTemplate, TemplateGroups } from '@shiro/core'
import { ChevronDown, ChevronRight } from 'lucide-vue-next'
import { DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator } from 'reka-ui'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

// The templates a menu offers, in its two groups (docs/templates/README.md, “Template menus”): This
// book, the book's own with the default first and marked Default, then More templates, the plugins'
// and Shiro's own, folded under a row that unfolds them in place (the menu stays open), and open
// from the start while This book is empty. The groups come from the templates store (`sceneGroups`,
// `noteGroups`), so every menu shows the same; one picked from More templates is the caller's to
// take into the book (`take`).
const props = defineProps<{ groups: TemplateGroups<T> }>()
const emit = defineEmits<{ pick: [t: AvailableTemplate<T>] }>()
const { t } = useI18n()
const unfolded = ref(false)
const showMore = computed(() => props.groups.open || unfolded.value)
function toggle(e: Event) {
  // Unfolding keeps the menu open, the focus on the row.
  e.preventDefault()
  unfolded.value = !unfolded.value
}
</script>

<template>
  <template v-if="groups.book.length">
    <DropdownMenuLabel class="shiro-menu-label">{{ t('templates.menu.book') }}</DropdownMenuLabel>
    <DropdownMenuItem
      v-for="x in groups.book"
      :key="x.id"
      class="shiro-menu-item"
      :data-template="x.id"
      data-group="book"
      :data-default="x.id === groups.defaultId || undefined"
      @select="emit('pick', x)"
    >
      {{ x.name }}
      <span v-if="x.id === groups.defaultId" class="mono-count">{{
        t('templates.menu.default')
      }}</span>
    </DropdownMenuItem>
  </template>
  <template v-if="groups.more.length">
    <DropdownMenuSeparator v-if="groups.book.length" class="shiro-menu-sep" />
    <DropdownMenuLabel v-if="groups.open" class="shiro-menu-label">{{
      t('templates.menu.more')
    }}</DropdownMenuLabel>
    <DropdownMenuItem
      v-else
      class="shiro-menu-item with-icon"
      :aria-expanded="unfolded"
      data-testid="more-templates"
      @select="toggle"
    >
      <component
        :is="unfolded ? ChevronDown : ChevronRight"
        :size="16"
        :stroke-width="1.8"
        aria-hidden="true"
      />
      <span class="shiro-menu-text">{{ t('templates.menu.more') }}</span>
    </DropdownMenuItem>
    <template v-if="showMore">
      <DropdownMenuItem
        v-for="x in groups.more"
        :key="x.id"
        class="shiro-menu-item"
        :data-template="x.id"
        data-group="more"
        @select="emit('pick', x)"
      >
        {{ x.name }}
        <span v-if="x.plugin" class="mono-count">{{ x.plugin.name }}</span>
      </DropdownMenuItem>
    </template>
  </template>
</template>
