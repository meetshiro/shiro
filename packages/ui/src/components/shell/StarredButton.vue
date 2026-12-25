<script setup lang="ts">
import type { BookmarkItem } from '@shiro/core'
import { Star } from 'lucide-vue-next'
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBookmarks } from '../../composables/useBookmarks'
import { useUiStore } from '../../stores/ui'
import BookmarkList from '../base/BookmarkList.vue'

// What the writer starred in the project (scenes, notes, chapters, entries, boards), one button in
// the rail under Inbox and Search, from every lens. Each row opens its item; its star unstars it.
const { t } = useI18n()
const { store: bookmarks, open: openItem } = useBookmarks()
const ui = useUiStore()
const open = ref(false)
watch(open, (o) => o && void bookmarks.load())
function go(b: BookmarkItem) {
  open.value = false
  openItem(b)
}
</script>

<template>
  <PopoverRoot v-model:open="open">
    <PopoverTrigger
      class="starred-button"
      :aria-label="t('bookmarks.title')"
      :title="t('bookmarks.title')"
      data-testid="rail-starred"
    >
      <Star :size="16" :stroke-width="1.8" aria-hidden="true" />
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent
        class="starred-pop rail-pop"
        :side="ui.railRight ? 'left' : 'right'"
        align="end"
        :side-offset="12"
        :collision-padding="12"
        data-testid="starred-list"
      >
        <div class="starred-scroll">
          <BookmarkList v-if="bookmarks.items.length" @open="go" />
          <template v-else>
            <h3 class="t-section-title">{{ t('bookmarks.title') }}</h3>
            <p class="empty">{{ t('bookmarks.empty') }}</p>
          </template>
        </div>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>

<style scoped>
.starred-button {
  flex: none;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--rail-fg);
  transition:
    background var(--dur-press) var(--ease),
    color var(--dur-press) var(--ease);
}
.starred-button:hover,
.starred-button[data-state='open'] {
  background: var(--hover);
  color: var(--ink);
}
.starred-button:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
</style>

<style>
/* The Inbox's look (rail-pop in base.css): beside the rail, level with the star, a pointer at it,
   growing upward with the list up to the top of the window. */
.starred-pop {
  position: relative;
  z-index: 60;
  display: flex;
  flex-direction: column;
  width: min(300px, calc(100 * var(--vw) - 24px));
  max-height: var(--reka-popover-content-available-height, calc(100 * var(--vh) - 24px));
}
.starred-scroll {
  min-height: 0;
  overflow-y: auto;
  padding: 10px 8px;
}
.starred-pop .t-section-title {
  margin: 4px 8px 6px;
}
.starred-pop .empty {
  margin: 0 8px 4px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
</style>
