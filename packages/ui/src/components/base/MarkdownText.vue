<script setup lang="ts">
import { previewHtml } from '@shiro/editor'
import { computed } from 'vue'
import { useLinks } from '../../composables/useLinks'

// Markdown a writer typed in a RichField (a comment, a summary, a thought in the Inbox) shown as
// formatted text, the way RichField shows it while it is written: bold, italics, lists, quotes,
// headings at the text's own size when `compact`. A [[link]] opens what it names; other links open
// outside. HTML in the text is shown as text, never run.
const props = defineProps<{
  text: string
  /** Inside a card or a row: headings at the text's size, paragraphs close together. */
  compact?: boolean
  /** Links read as links but do not open (inside something that opens on a click itself). */
  inert?: boolean
}>()
const links = useLinks()

/** @Shiro, the tag that asked Shiro in, reads as the chip it was while written (RichField). */
const tagShiro = (html: string) =>
  html.replace(/>([^<]*)</g, (all, text: string) =>
    /@shiro\b/i.test(text)
      ? `>${text.replace(/(^|\s)(@shiro)\b/gi, '$1<span class="tag-shiro">$2</span>')}<`
      : all,
  )
const html = computed(() =>
  tagShiro(previewHtml(props.text, { link: (t) => links.index.value.resolve(t)?.id ?? null })),
)

function onClick(e: MouseEvent) {
  if (props.inert) return
  const a = (e.target as HTMLElement).closest('a')
  if (!a) return
  const id = a.getAttribute('data-link')
  if (id) {
    e.preventDefault()
    e.stopPropagation()
    links.open(id)
  }
}
</script>

<template>
  <!-- eslint-disable vue/no-v-html -- previewHtml shows HTML as text, never runs it -->
  <div class="md-text" :class="{ compact, inert }" @click="onClick" v-html="html" />
  <!-- eslint-enable vue/no-v-html -->
</template>

<style scoped>
.md-text :deep(.tag-shiro) {
  padding: 0 4px;
  border-radius: var(--radius-sm, 4px);
  background: var(--ai-soft);
  color: var(--ai);
  font-weight: 500;
}
.md-text {
  min-width: 0;
  overflow-wrap: anywhere;
  /* The HTML's own newlines are not lines, inside a box that keeps them for plain text. */
  white-space: normal;
}
.md-text :deep(> :first-child) {
  margin-top: 0;
}
.md-text :deep(> :last-child) {
  margin-bottom: 0;
}
.md-text :deep(p),
.md-text :deep(ul),
.md-text :deep(ol),
.md-text :deep(blockquote),
.md-text :deep(pre),
.md-text :deep(table) {
  margin: 0 0 0.6em;
}
.md-text.compact :deep(p),
.md-text.compact :deep(ul),
.md-text.compact :deep(ol),
.md-text.compact :deep(blockquote),
.md-text.compact :deep(pre) {
  margin-bottom: 0.35em;
}
.md-text :deep(ul),
.md-text :deep(ol) {
  padding-left: 1.4em;
  list-style: disc;
}
.md-text :deep(ol) {
  list-style: decimal;
}
.md-text :deep(li::marker) {
  color: var(--ink-muted);
}
.md-text :deep(li > p),
.md-text :deep(li > ul),
.md-text :deep(li > ol) {
  margin: 0;
}
.md-text :deep(h1),
.md-text :deep(h2),
.md-text :deep(h3),
.md-text :deep(h4),
.md-text :deep(h5),
.md-text :deep(h6) {
  margin: 0.9em 0 0.35em;
  font-family: inherit;
  font-size: 1em;
  font-weight: 600;
  line-height: 1.3;
  color: inherit;
}
.md-text:not(.compact) :deep(h1) {
  font-size: 1.3em;
}
.md-text:not(.compact) :deep(h2) {
  font-size: 1.15em;
}
.md-text.compact :deep(h1),
.md-text.compact :deep(h2),
.md-text.compact :deep(h3),
.md-text.compact :deep(h4),
.md-text.compact :deep(h5),
.md-text.compact :deep(h6) {
  margin: 0 0 0.2em;
}
.md-text :deep(strong) {
  font-weight: 600;
}
.md-text :deep(blockquote) {
  padding-left: 0.9em;
  border-left: 2px solid var(--line-strong);
  color: var(--ink-muted);
}
.md-text :deep(hr) {
  margin: 0.9em 0;
  border: 0;
  border-top: 1px solid var(--line);
}
.md-text :deep(code) {
  padding: 0 3px;
  border-radius: var(--radius-sm);
  background: var(--sheet-sunken);
  font-family: var(--font-mono);
  font-size: 0.9em;
}
.md-text :deep(pre) {
  white-space: pre-wrap;
}
.md-text :deep(mark) {
  background: var(--ai-soft);
  color: inherit;
}
.md-text :deep(a) {
  color: inherit;
  text-decoration: underline solid var(--ink-muted);
  text-underline-offset: 3px;
  text-decoration-thickness: 1px;
}
.md-text:not(.inert) :deep(a:hover) {
  text-decoration-color: var(--ink);
}
.md-text.inert :deep(a) {
  pointer-events: none;
}
.md-text :deep(.wikilink.missing) {
  text-decoration: underline dashed var(--ink-muted);
  text-underline-offset: 3px;
  text-decoration-thickness: 1px;
  color: var(--ink-muted);
}
.md-text :deep(img) {
  display: none;
}
.md-text :deep(table) {
  border-collapse: collapse;
  font: var(--type-ui-body);
}
.md-text :deep(th),
.md-text :deep(td) {
  padding: 4px 8px;
  border: 1px solid var(--line);
  text-align: left;
  vertical-align: top;
}
</style>
