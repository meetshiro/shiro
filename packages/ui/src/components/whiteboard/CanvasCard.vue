<script setup lang="ts">
import {
  fieldsOf,
  keywordsFor,
  mainImage,
  markdownSection,
  type CanvasItem,
  type CanvasNode,
} from '@shiro/core'
import { previewHtml } from '@shiro/editor'
import { FileQuestion, FileText, Link } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { boardScene, type BoardScene } from '../../composables/useBoard'
import { useWorkspaceStore } from '../../stores/workspace'
import BoardCard from '../board/BoardCard.vue'

// What one card on the canvas shows: a scene as on the Board, a note from the binder, a World
// entry with its main image, an image, a link, a written note in Markdown, a Markdown file from
// elsewhere in the folder (a heading of it, when the card names one), or a file that is not there.
// Markdown shows as formatted text; HTML in it is shown as text, never run.
const props = defineProps<{
  node: CanvasNode
  item: CanvasItem
  /** Object URLs for images, by `root:path`, root being `vault` or `world`. */
  urls: Record<string, string>
  entryUrls: Record<string, string>
}>()
const { t } = useI18n()
const workspace = useWorkspaceStore()

const scene = computed<BoardScene | null>(() => {
  const it = props.item
  if (it.kind !== 'doc' || it.node.kind !== 'scene') return null
  void workspace.version
  const p = workspace.vault?.project
  return boardScene(
    it.node,
    workspace.labels,
    p ? keywordsFor(p) : [],
    workspace.vault ? fieldsOf(workspace.vault) : [],
  )
})
/** The most a card renders: longer texts are cut, the card itself clips what overflows. */
const MAX = 4000
const noteHtml = computed(() => {
  const it = props.item
  if (it.kind !== 'doc') return ''
  void workspace.version
  const body = workspace.vault?.bodyOf(it.node.id) ?? ''
  return previewHtml(markdownSection(body, it.subpath).slice(0, MAX))
})
const textHtml = computed(() =>
  props.node.type === 'text' ? previewHtml(props.node.text.slice(0, MAX)) : '',
)
/** A Markdown file outside the binder, read when the card shows; null when it cannot be read. */
const fileHtml = ref<string | null | undefined>(undefined)
watch(
  () => [props.item, workspace.externalChange] as const,
  async ([it]) => {
    if (it.kind !== 'markdown') return
    const fs = it.root === 'world' ? workspace.world?.fs : workspace.vault?.fs
    try {
      const text = await fs!.read(it.path)
      fileHtml.value = previewHtml(markdownSection(text, it.subpath).slice(0, MAX))
    } catch {
      fileHtml.value = null
    }
  },
  { immediate: true },
)
const entryImage = computed(() => {
  const it = props.item
  if (it.kind !== 'entry') return null
  const p = mainImage(it.entry)
  return p ? (props.entryUrls[p] ?? null) : null
})
function kindName(kind: string) {
  const key = `world.kind.${kind}`
  const s = t(key)
  return s === key ? kind : s
}
const fileName = (p: string) => p.slice(p.lastIndexOf('/') + 1)
</script>

<template>
  <BoardCard v-if="scene" :scene="scene" :untitled="t('write.untitled')" />
  <div v-else-if="item.kind === 'doc'" class="sheet doc">
    <b class="title">{{ item.node.title || t('write.untitled') }}</b>
    <!-- eslint-disable-next-line vue/no-v-html -- previewHtml shows HTML as text -->
    <div class="body md" v-html="noteHtml" />
  </div>
  <div v-else-if="item.kind === 'markdown' && fileHtml !== null" class="sheet doc">
    <b class="title"
      ><FileText :size="14" :stroke-width="1.8" aria-hidden="true" />{{
        fileName(item.path).replace(/\.md$/i, '')
      }}<span v-if="item.subpath" class="sub">{{ item.subpath.replace(/^#/, ' › ') }}</span></b
    >
    <!-- eslint-disable-next-line vue/no-v-html -- previewHtml shows HTML as text -->
    <div class="body md" v-html="fileHtml ?? ''" />
  </div>
  <div v-else-if="item.kind === 'entry'" class="sheet entry">
    <img v-if="entryImage" class="thumb" :src="entryImage" alt="" />
    <span class="text">
      <span class="kind">{{ kindName(item.entry.kind) }}</span>
      <b class="title">{{ item.entry.name }}</b>
      <span class="body">{{ item.entry.body.trim().slice(0, 300) }}</span>
    </span>
  </div>
  <div v-else-if="item.kind === 'image'" class="sheet image">
    <img
      v-if="urls[`${item.root}:${item.path}`]"
      :src="urls[`${item.root}:${item.path}`]"
      :alt="fileName(item.path)"
    />
  </div>
  <div v-else-if="item.kind === 'missing' || item.kind === 'markdown'" class="sheet missing">
    <FileQuestion :size="16" :stroke-width="1.8" aria-hidden="true" />
    <span class="body">{{ t('whiteboard.missing') }}</span>
    <span class="path">{{
      item.kind === 'missing' ? item.path : node.type === 'file' ? node.file : ''
    }}</span>
  </div>
  <div v-else-if="node.type === 'link'" class="sheet link">
    <Link :size="14" :stroke-width="1.8" aria-hidden="true" />
    <a :href="node.url" target="_blank" rel="noopener" @pointerdown.stop>{{ node.url }}</a>
  </div>
  <div v-else-if="node.type === 'text'" class="sheet text">
    <!-- eslint-disable-next-line vue/no-v-html -- previewHtml shows HTML as text -->
    <div v-if="node.text.trim()" class="body md" v-html="textHtml" />
    <span v-else class="body faint">{{ t('whiteboard.emptyNote') }}</span>
  </div>
</template>

<style scoped>
:deep(.card) {
  height: 100%;
  overflow: hidden;
}
.sheet {
  display: flex;
  flex-direction: column;
  gap: 6px;
  height: 100%;
  overflow: hidden;
  padding: 12px 14px;
  border-radius: var(--radius-card);
  background: var(--sheet);
  box-shadow: var(--shadow-card);
  color: var(--ink);
}
.title {
  font: var(--type-card-title);
}
.body {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.text .body {
  color: var(--ink);
}
.md {
  white-space: normal;
}
.md :deep(p),
.md :deep(ul),
.md :deep(ol),
.md :deep(blockquote),
.md :deep(pre) {
  margin: 0 0 6px;
}
.md :deep(ul),
.md :deep(ol) {
  padding-left: 18px;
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
  margin: 0 0 4px;
  font: var(--type-ui-heading);
  color: var(--ink);
}
.md :deep(blockquote) {
  padding-left: 10px;
  border-left: 2px solid var(--line-strong);
}
.md :deep(code) {
  font: var(--type-mono-count);
}
.md :deep(a) {
  color: var(--ai);
}
.md :deep(img) {
  display: none;
}
.title {
  display: flex;
  align-items: center;
  gap: 6px;
}
.sub {
  color: var(--ink-faint);
  font: var(--type-ui-meta);
}
.faint {
  color: var(--ink-faint);
  font-style: italic;
}
.doc {
  background: var(--paper);
}
.entry {
  flex-direction: row;
  gap: 12px;
}
.entry .text {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.kind {
  font: var(--type-overline);
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--ink-faint);
}
.thumb {
  flex: none;
  width: 64px;
  height: 80px;
  object-fit: cover;
  border-radius: var(--radius-sm);
}
.image {
  padding: 0;
  background: var(--sheet-sunken);
}
.image img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  pointer-events: none;
}
.missing {
  background: var(--sheet-sunken);
  color: var(--ink-faint);
}
.path {
  font: var(--type-mono-count);
  overflow-wrap: anywhere;
  color: var(--ink-faint);
}
.link {
  flex-direction: row;
  align-items: flex-start;
  color: var(--ink-muted);
}
.link a {
  overflow-wrap: anywhere;
  color: var(--ai);
  font: var(--type-ui-body);
}
</style>
