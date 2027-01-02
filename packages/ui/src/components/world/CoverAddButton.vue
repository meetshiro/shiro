<script setup lang="ts">
import { PanelTop } from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { useI18n } from 'vue-i18n'
import CoverMenuItems from './CoverMenuItems.vue'

// Add a cover (docs/world/pictures.md, "Cover"): quiet, in the row under an entry's name, shown
// while the page's head is pointed at (MediaStrip), or always on a touch screen. Its menu is the
// cover's own.
defineProps<{ images: { path: string; url?: string }[] }>()
const emit = defineEmits<{ upload: []; make: []; pick: [path: string] }>()
const { t } = useI18n()
</script>

<template>
  <DropdownMenuRoot>
    <DropdownMenuTrigger class="add-cover tap-tall" data-testid="cover-add">
      <PanelTop :size="14" :stroke-width="1.8" aria-hidden="true" />{{ t('world.media.addCover') }}
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent class="shiro-menu" align="start" :side-offset="4">
        <CoverMenuItems
          :images="images"
          @upload="emit('upload')"
          @make="emit('make')"
          @pick="(p) => emit('pick', p)"
        />
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>

<style scoped>
.add-cover {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 26px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--ink-muted);
  font: var(--type-ui-small);
  white-space: nowrap;
  cursor: pointer;
  opacity: var(--add-cover-shown, 0);
  transition: opacity 0.12s;
}
.add-cover:focus-visible,
.add-cover[data-state='open'] {
  opacity: 1;
}
.add-cover:hover,
.add-cover[data-state='open'] {
  background: var(--hover);
  color: var(--ink);
}
@media (hover: none) {
  .add-cover {
    opacity: 1;
  }
}
</style>
