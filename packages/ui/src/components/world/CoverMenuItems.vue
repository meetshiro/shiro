<script setup lang="ts">
import { Images, Upload } from 'lucide-vue-next'
import { DropdownMenuItem } from 'reka-ui'
import { useI18n } from 'vue-i18n'
import { useAiStore } from '../../stores/ai'
import AiMark from '../base/AiMark.vue'
import MenuRow from '../menu/MenuRow.vue'
import MenuSubRow from '../menu/MenuSubRow.vue'

// The choices for an entry's cover (docs/world/pictures.md, "Cover"), from Add a cover and from
// Change on the cover itself: a file from the computer, a picture made with Shiro, or one of the
// images the entry already holds.
defineProps<{
  /** The entry's images that can become its cover, with their addresses for the thumbnails. */
  images: { path: string; url?: string }[]
}>()
const emit = defineEmits<{ upload: []; make: []; pick: [path: string] }>()
const { t } = useI18n()
const ai = useAiStore()
const fileName = (p: string) => p.slice(p.lastIndexOf('/') + 1)
</script>

<template>
  <MenuRow
    :icon="Upload"
    :label="t('world.media.upload')"
    data-testid="cover-upload"
    @select="emit('upload')"
  />
  <MenuRow
    v-if="!ai.toolsOff"
    :icon="AiMark"
    :label="t('world.media.makeCover')"
    data-testid="cover-make"
    @select="emit('make')"
  />
  <MenuSubRow
    v-if="images.length"
    :icon="Images"
    :label="t('world.media.coverFromFiles')"
    testid="cover-from-files"
  >
    <DropdownMenuItem
      v-for="i in images"
      :key="i.path"
      class="shiro-menu-item with-icon"
      data-testid="cover-pick"
      @select="emit('pick', i.path)"
    >
      <img v-if="i.url" :src="i.url" alt="" class="thumb" />
      <span v-else class="thumb" aria-hidden="true" />
      <span class="shiro-menu-text">{{ fileName(i.path) }}</span>
    </DropdownMenuItem>
  </MenuSubRow>
</template>

<style scoped>
/* A small wide thumbnail in place of the row's icon: the cover it would be. */
.thumb {
  flex: none;
  width: 32px;
  height: 20px;
  border-radius: var(--radius-sm, 4px);
  object-fit: cover;
  background: var(--paper-sunken);
}
.shiro-menu-text {
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
