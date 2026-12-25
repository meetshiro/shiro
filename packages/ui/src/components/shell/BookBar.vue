<script setup lang="ts">
import type { SeriesPosition } from '@shiro/core'
import { ChevronDown } from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { usePlatform } from '../../platform'
import { useShortcutsStore } from '../../stores/shortcuts'
import { useAiStore } from '../../stores/ai'
import { useMakeSkillStore } from '../../stores/makeSkill'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'
import SaveProjectTemplateDialog from '../templates/SaveProjectTemplateDialog.vue'
import HomeCrumb from './HomeCrumb.vue'

// The project's name: above the sheet on the phone, and opening the sheet's breadcrumb on the
// desktop (compact). In a series, "Series · Book 2 of 3" follows in small grey sans, or heads the
// menu when compact. Its menu shows whole-book progress (D8), switches projects, opens search (D9)
// and Home. Clips are made from an entry's media or a board's image, not from here.
const props = defineProps<{
  title: string
  series?: SeriesPosition
  context?: string
  switchable?: boolean
  /** In the breadcrumb: the name set as a crumb, not as a title. */
  compact?: boolean
  /** With compact, on the Board: set and placed like the book name heading Write's outline. */
  heading?: boolean
}>()
const { t, n } = useI18n()
const router = useRouter()
const ui = useUiStore()
const platform = usePlatform()
const shortcuts = useShortcutsStore()
const workspace = useWorkspaceStore()
const ai = useAiStore()
const makeSkill = useMakeSkillStore()
/** Save project as template (docs/templates), and what it said once saved. */
const savingTemplate = ref(false)
const saved = ref('')
function onSaved(name: string) {
  saved.value = t('templates.project.saved', { name })
  setTimeout(() => (saved.value = ''), 6000)
}

const others = computed(() =>
  workspace.projects.filter((p) => p.id !== workspace.currentId).slice(0, 6),
)
/** The series line: in the breadcrumb (compact) it waits in the menu, to leave the scene room. */
const where = computed(() => {
  if (props.context) return props.context
  const s = props.series
  if (!s) return ''
  const line = t('shell.inSeries', { series: s.name, n: s.index, total: s.total })
  return s.universe ? `${s.universe} · ${line}` : line
})
const progress = computed(() => {
  const words = n(workspace.vault?.words ?? 0, 'count')
  const target = workspace.goals.target
  return target
    ? t('shell.bookMenu.wordsOf', { words, target: n(target, 'count') })
    : t('shell.bookMenu.words', { words })
})
</script>

<template>
  <div class="book-bar" :class="{ compact, heading, long: title.length > 6 }">
    <!-- As a crumb or heading the Board, Home comes first, as in Write's outline (HomeCrumb). -->
    <HomeCrumb v-if="compact" class="home" />
    <DropdownMenuRoot v-if="switchable">
      <DropdownMenuTrigger class="book-id" :title="t('shell.switchProject')">
        <h1 :class="heading ? 't-section-title' : 't-book-title'" data-testid="book-title">
          {{ title }}
        </h1>
        <span v-if="where && !compact" class="context">{{ where }}</span>
        <ChevronDown class="chev" :size="14" :stroke-width="1.8" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent class="shiro-menu book-menu" align="start" :side-offset="4">
          <DropdownMenuLabel v-if="where && compact" class="book-where">{{
            where
          }}</DropdownMenuLabel>
          <DropdownMenuLabel class="book-progress">{{ progress }}</DropdownMenuLabel>
          <DropdownMenuSeparator class="shiro-menu-sep" />
          <DropdownMenuItem class="shiro-menu-item" @select="ui.paletteOpen = true">
            {{ t('shell.bookMenu.search')
            }}<span class="mono-count">{{ shortcuts.show('palette', platform.mac) }}</span>
          </DropdownMenuItem>
          <DropdownMenuItem
            class="shiro-menu-item"
            data-testid="save-project-template-open"
            @select="savingTemplate = true"
          >
            {{ t('templates.project.menu') }}
          </DropdownMenuItem>
          <DropdownMenuItem
            v-if="!ai.toolsOff"
            class="shiro-menu-item"
            data-testid="menu-make-skill-book"
            @select="makeSkill.open({ kind: 'book', title })"
          >
            {{ t('makeSkill.menuBook') }}
          </DropdownMenuItem>
          <template v-if="others.length">
            <DropdownMenuSeparator class="shiro-menu-sep" />
            <DropdownMenuLabel class="book-label">{{
              t('shell.bookMenu.projects')
            }}</DropdownMenuLabel>
            <DropdownMenuItem
              v-for="p in others"
              :key="p.id"
              class="shiro-menu-item"
              @select="router.push({ name: 'lens', params: { projectId: p.id, lens: 'write' } })"
              >{{ p.title }}</DropdownMenuItem
            >
          </template>
          <DropdownMenuSeparator class="shiro-menu-sep" />
          <DropdownMenuItem class="shiro-menu-item" @select="router.push('/')">{{
            t('shell.bookMenu.home')
          }}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </DropdownMenuRoot>
    <div v-else class="book-id">
      <h1 :class="heading ? 't-section-title' : 't-book-title'" data-testid="book-title">
        {{ title }}
      </h1>
    </div>
    <SaveProjectTemplateDialog v-if="switchable" v-model:open="savingTemplate" @saved="onSaved" />
    <p v-if="saved" class="saved" role="status">{{ saved }}</p>
  </div>
</template>

<style scoped>
.book-bar.compact {
  height: auto;
  padding: 0;
  margin-left: -8px;
  /* Gives way before the scene's name does. */
  flex: 0 4 auto;
}
/* A crowded header (Board's filters) squeezes a long name to a few letters, never to nothing. */
.book-bar.compact.long {
  min-width: 64px;
}
/* As a crumb, its hover is enough to show it opens a menu. */
.compact .chev {
  display: none;
}
.compact .book-id {
  padding: 3px 8px;
  border-radius: var(--radius-md);
}
.compact:not(.heading) h1 {
  font: var(--type-ui-body-strong);
  color: var(--ink-muted);
}
/* With the bar's 4px and the margin's -8px, the house sits at the sheet header's inset, the cards'
   left edge, as in Write's outline; the name follows past its hover pill's 8px. */
.compact .home {
  margin-left: 8px;
}
/* On the Board the name heads the sheet in the type of Write's outline heading (OutlineTree's book
   row), and sits 2px above the band's middle as that row does (8px down, 24px tall, in the same
   44px band). Its text starts at the sheet header's inset, the cards' left edge: the bar's 4px and
   the hover pill's padding take up the 8px the margin pulls back. */
.book-bar.compact.heading {
  margin: 0 0 4px -8px;
}
.heading h1 {
  margin: 0;
  color: var(--ink);
}
.book-bar {
  display: flex;
  align-items: center;
  height: var(--book-bar-height);
  padding: 0 0 4px 4px;
  /* Shrinks on a narrow screen: the series line gives way first, then the title. */
  flex: 0 1 auto;
  min-width: 0;
}
.book-id {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
  padding: 4px 10px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--ink);
  text-align: left;
}
button.book-id:hover,
button.book-id[data-state='open'] {
  background: var(--hover);
}
h1 {
  flex: 0 1 auto;
  min-width: 0;
  margin: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.context {
  flex: 0 100 auto;
  min-width: 0;
  margin-left: 6px;
  font: var(--type-ui-body);
  color: var(--ink-faint);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.chev {
  align-self: center;
  color: var(--ink-faint);
  opacity: 0;
  transition: opacity var(--dur-outline) var(--ease);
  flex: none;
}
.book-id:hover .chev,
.book-id:focus-visible .chev,
.book-id[data-state='open'] .chev {
  opacity: 1;
}
</style>

<style>
.book-menu {
  min-width: 260px;
}
.book-where {
  padding: 8px 10px 0;
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.book-progress {
  padding: 8px 10px 6px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.book-label {
  padding: 6px 10px 2px;
  font: var(--type-overline);
  color: var(--ink-faint);
}
.saved {
  margin: 0 0 0 var(--space-3);
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
</style>
