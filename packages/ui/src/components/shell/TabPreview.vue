<script setup lang="ts">
import { previewHtml } from '@shiro/editor'
import { Maximize2 } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { parseTab } from '../../composables/useDeskTabs'
import { useWorkspaceStore } from '../../stores/workspace'
import { pageWindow } from '../../uiZoom'

// What a tab holds, shown under it while the pointer rests on it (DeskTabs), as in Obsidian: a
// scene or note with its text, a chapter or the whole book scene by scene, an entry with its notes.
// The card can be pointed at and scrolled; its corner button opens the tab.
const props = defineProps<{
  tabKey: string
  title: string
  detail: string | null
  /** The keys that show this tab, such as "⌘ 2". */
  keys?: string
  /** The tab's box, to stand under it, in the page's own pixels (DeskTabs reads it through uiZoom). */
  anchor: { left: number; bottom: number }
}>()
defineEmits<{ open: []; enter: []; leave: [] }>()
const { t } = useI18n()
const workspace = useWorkspaceStore()

/** The most the card renders: it shows the start of a thing, and clips the rest. */
const MAX = 3000

interface Section {
  title: string | null
  html: string
}

const content = computed<{ over: string | null; sections: Section[] }>(() => {
  void workspace.version
  void workspace.worldVersion
  const v = workspace.vault
  const target = parseTab(props.tabKey)
  if (target.kind === 'doc' && v) {
    const parent = v.parentOf(target.id)
    const over =
      parent && parent.id !== v.manuscript.id && parent.id !== v.notes.id ? parent.title : null
    return {
      over,
      sections: [{ title: null, html: previewHtml(v.bodyOf(target.id).slice(0, MAX)) }],
    }
  }
  if (target.kind === 'text' && v && !target.scope.startsWith('collection:')) {
    const root =
      target.scope === 'book' ? v.manuscript : v.node(target.scope.slice('chapter:'.length))
    const sections: Section[] = []
    let left = MAX
    for (const s of root ? v.scenes(root) : []) {
      if (left <= 0) break
      const body = v.bodyOf(s.id).slice(0, left)
      left -= body.length + 1
      sections.push({ title: s.title || t('write.untitled'), html: previewHtml(body) })
    }
    return { over: props.detail, sections }
  }
  if (target.kind === 'entry') {
    const e = workspace.world?.get(target.id)
    return {
      over: props.detail,
      sections: e?.body.trim() ? [{ title: null, html: previewHtml(e.body.slice(0, MAX)) }] : [],
    }
  }
  return { over: props.detail, sections: [] }
})

const style = computed(() => {
  const width = 440
  const left = Math.max(8, Math.min(props.anchor.left, pageWindow().width - width - 8))
  return { left: `${left}px`, top: `${props.anchor.bottom + 6}px`, width: `${width}px` }
})
</script>

<template>
  <Teleport to="body">
    <div
      class="tab-preview"
      :style="style"
      role="tooltip"
      data-testid="tab-preview"
      @mouseenter="$emit('enter')"
      @mouseleave="$emit('leave')"
    >
      <button
        type="button"
        class="expand"
        :aria-label="t('tabs.expand', { title })"
        :title="t('tabs.expand', { title })"
        tabindex="-1"
        @click="$emit('open')"
      >
        <Maximize2 :size="14" :stroke-width="1.8" aria-hidden="true" />
      </button>
      <div class="scroll">
        <p v-if="content.over || keys" class="over">
          <span>{{ content.over }}</span>
          <kbd v-if="keys" class="keys-hint">{{ keys }}</kbd>
        </p>
        <h2 class="title">{{ title }}</h2>
        <section v-for="(s, i) in content.sections" :key="i">
          <h3 v-if="s.title" class="scene">{{ s.title }}</h3>
          <!-- eslint-disable-next-line vue/no-v-html -- previewHtml shows HTML as text -->
          <div class="md" v-html="s.html" />
        </section>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.tab-preview {
  position: fixed;
  z-index: 45;
  max-height: min(400px, calc(100 * var(--vh) - 120px));
  display: flex;
  border-radius: var(--radius-lg);
  background: var(--sheet);
  color: var(--ink);
  box-shadow:
    0 0 0 1px var(--edge),
    var(--shadow-float);
  overflow: hidden;
}
.scroll {
  flex: 1;
  min-width: 0;
  overflow-y: auto;
  padding: 28px 32px 24px;
  /* The text fades out where the card cuts it. */
  mask-image: linear-gradient(to bottom, black calc(100% - 32px), transparent);
}
.expand {
  position: absolute;
  top: 10px;
  right: 10px;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border: 0;
  border-radius: var(--radius-sm);
  background: var(--sheet);
  color: var(--ink-faint);
  cursor: pointer;
}
.expand:hover {
  background: var(--hover);
  color: var(--ink);
}
.over {
  display: flex;
  gap: 8px;
  align-items: baseline;
  padding-right: 24px;
  margin: 0 0 4px;
  font: var(--type-ui-body);
  color: var(--ink-faint);
}
.over kbd {
  margin-left: auto;
}
.title {
  margin: 0 0 14px;
  padding-right: 20px;
  font: var(--type-book-title);
}
.scene {
  margin: 16px 0 6px;
  font: var(--type-ui-heading);
}
.md {
  font: normal 400 16px/26px var(--font-serif);
  overflow-wrap: anywhere;
}
.md :deep(p),
.md :deep(ul),
.md :deep(ol),
.md :deep(blockquote),
.md :deep(pre) {
  margin: 0 0 12px;
}
.md :deep(ul),
.md :deep(ol) {
  padding-left: 20px;
  list-style: disc;
}
.md :deep(ol) {
  list-style: decimal;
}
.md :deep(h1),
.md :deep(h2),
.md :deep(h3),
.md :deep(h4),
.md :deep(h5),
.md :deep(h6) {
  margin: 14px 0 6px;
  font: var(--type-ui-heading);
}
.md :deep(blockquote) {
  padding-left: 12px;
  border-left: 2px solid var(--line-strong);
  color: var(--ink-muted);
}
.md :deep(code) {
  font: var(--type-mono-count);
}
.md :deep(a) {
  color: inherit;
}
.md :deep(img) {
  display: none;
}
</style>
