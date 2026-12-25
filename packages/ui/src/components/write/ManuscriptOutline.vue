<script setup lang="ts">
import type { AvailableTemplate, ChapterTemplate } from '@shiro/core'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { PANEL_WIDTHS, useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'
import ResizeGrip from '../base/ResizeGrip.vue'
import OutlineTicks, { type OutlineChapter, type OutlineMark } from './OutlineTicks.vue'
import OutlineTree from './OutlineTree.vue'

// The chapter outline beside the text in Write, in the view the writer chose: a line per scene
// (OutlineTicks) or a tree of chapters and scenes (OutlineTree). Settings › Editor › Outline and the
// switch at the top of the outline change it. Its right edge is a grip; each view keeps its width.
// Both views head the outline with the book's name, set like the World's BOOKMARKS heading.
defineProps<{
  chapters: OutlineChapter[]
  current: string | null
  titleOn?: boolean
  /** The page before or after the story in view (a page's id, or `cover`). */
  pageOn?: string | null
  /** The current scene's moments and headings (moments.ts). */
  marks?: OutlineMark[]
  /** The mark the writer is at, by its place in `marks`; -1 or none: before the first. */
  markOn?: number
  /** The chapter whose page shows: its row is the current one. */
  chapter?: string | null
}>()
const emit = defineEmits<{
  open: [id: string]
  tab: [id: string]
  title: []
  /** A chapter's page; `newTab` with Cmd or Ctrl, or a middle click. */
  chapter: [id: string, newTab: boolean]
  mark: [index: number]
  /** Move a moment with its text: `from` and `to` count the scene's moments only. */
  moveMoment: [from: number, to: number]
  /** The tree's New: a scene where the writer is, a chapter or a part after the current one. */
  newScene: [into?: string]
  newChapter: [template?: AvailableTemplate<ChapterTemplate>]
  newPart: []
}>()
const ui = useUiStore()
const workspace = useWorkspaceStore()
/** The book's name, as its title page sets it. */
const book = computed(() => {
  void workspace.version
  return workspace.vault?.project.title ?? ''
})
const { t } = useI18n()
const panel = computed(() => (ui.editor.outline === 'tree' ? 'outlineTree' : 'outline'))
const range = computed(() => PANEL_WIDTHS[panel.value])
const width = computed(() => ui.panelWidth(panel.value))
// Write's styles size the outline by these: the lines view by --outline-width, the tree by --nav-width.
const vars = computed(() =>
  panel.value === 'outlineTree'
    ? { '--nav-width': `${width.value}px` }
    : { '--outline-width': `${width.value}px` },
)
</script>

<template>
  <div class="manuscript-outline" :class="{ lines: panel === 'outline' }" :style="vars">
    <OutlineTree
      v-if="ui.editor.outline === 'tree'"
      :book="book"
      :chapters="chapters"
      :current="current"
      :title-on="titleOn"
      :page-on="pageOn"
      :chapter="chapter"
      :marks="marks"
      :mark-on="markOn"
      @mark="emit('mark', $event)"
      @open="emit('open', $event)"
      @tab="emit('tab', $event)"
      @title="emit('title')"
      @chapter="(id: string, tab: boolean) => emit('chapter', id, tab)"
      @move-moment="(from: number, to: number) => emit('moveMoment', from, to)"
      @new-scene="(into?: string) => emit('newScene', into)"
      @new-chapter="(x?: AvailableTemplate<ChapterTemplate>) => emit('newChapter', x)"
      @new-part="emit('newPart')"
    />
    <OutlineTicks
      v-else
      :book="book"
      :chapters="chapters"
      :current="current"
      :title-on="titleOn"
      :page-on="pageOn"
      :chapter="chapter"
      :marks="marks"
      :mark-on="markOn"
      @mark="emit('mark', $event)"
      @open="emit('open', $event)"
      @tab="emit('tab', $event)"
      @title="emit('title')"
      @chapter="(id: string, tab: boolean) => emit('chapter', id, tab)"
      @new-scene="(into?: string) => emit('newScene', into)"
      @new-chapter="(x?: AvailableTemplate<ChapterTemplate>) => emit('newChapter', x)"
      @new-part="emit('newPart')"
    />
    <ResizeGrip
      side="end"
      :width="width"
      :min="range.min"
      :max="range.max"
      :initial="range.default"
      :label="t('panels.resizeOutline')"
      quiet
      data-testid="outline-grip"
      @update:width="ui.setPanelWidth(panel, $event)"
    />
  </div>
</template>

<style scoped>
/* The view fills the outline's column and scrolls inside it; the grip stays on the column's edge. */
.manuscript-outline {
  position: relative;
  display: flex;
  min-width: 0;
  min-height: 0;
}
.manuscript-outline > nav {
  flex: 1 1 auto;
  align-self: stretch;
  min-width: 0;
  max-height: none;
}
</style>
