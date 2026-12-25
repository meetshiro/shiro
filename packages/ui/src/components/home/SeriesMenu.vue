<script setup lang="ts">
import { BookOpen, ChevronDown, Ellipsis, SquareCheck } from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { createReusableTemplate } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import ItemMenu from '../menu/ItemMenu.vue'

// The "…" on a folded series' card, as ProjectMenu is a book's: show its books (unfold it), carry on
// with the book last written in, and select all its books (Home's bar then acts on the series, Export
// first). With `context`, the same menu on a right-click on what it wraps (the stack).
defineProps<{ name: string; latest: string; context?: boolean }>()
const emit = defineEmits<{ unfold: []; open: []; select: [] }>()
const [DefineItems, ReuseItems] = createReusableTemplate()
const { t } = useI18n()
</script>

<template>
  <DefineItems>
    <DropdownMenuItem class="shiro-menu-item item" @select="emit('unfold')">
      <ChevronDown :size="16" :stroke-width="1.8" aria-hidden="true" />{{
        t('home.series.menu.unfold')
      }}
    </DropdownMenuItem>
    <DropdownMenuItem class="shiro-menu-item item" @select="emit('open')">
      <BookOpen :size="16" :stroke-width="1.8" aria-hidden="true" />{{
        t('home.series.menu.continue', { title: latest })
      }}
    </DropdownMenuItem>
    <DropdownMenuItem class="shiro-menu-item item" @select="emit('select')">
      <SquareCheck :size="16" :stroke-width="1.8" aria-hidden="true" />{{ t('home.menu.select') }}
    </DropdownMenuItem>
  </DefineItems>
  <ItemMenu v-if="context" testid="series-context">
    <slot />
    <template #items><ReuseItems /></template>
  </ItemMenu>
  <DropdownMenuRoot v-else>
    <DropdownMenuTrigger
      class="more"
      :aria-label="t('home.menu.label', { title: name })"
      data-testid="series-menu"
    >
      <Ellipsis :size="16" :stroke-width="1.8" aria-hidden="true" />
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent class="shiro-menu" align="end" :side-offset="4">
        <ReuseItems />
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>

<style scoped>
.more {
  display: grid;
  place-items: center;
  flex: none;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
  cursor: pointer;
}
.more:hover,
.more[data-state='open'] {
  background: var(--hover);
  color: var(--ink);
}
.item {
  justify-content: flex-start;
  gap: 10px;
}
</style>
