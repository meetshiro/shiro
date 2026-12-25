<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from 'vue'

// A clipped article, read beside the text: the Source's highlights lit in it, a selection
// reported so the pane can offer its toolbar. The HTML comes from articleHtml, which lets none of
// the page's own markup through.
export interface ClipMark {
  id: number
  text: string
  color: string
  flash?: boolean
}
export interface ClipSelection {
  text: string
  box: { x: number; y: number; bottom: number }
}

const props = defineProps<{ html: string; marks: ClipMark[]; title: string }>()
const emit = defineEmits<{
  select: [s: ClipSelection | null]
  mark: [id: number, box: DOMRect]
  dragmark: [id: number, e: DragEvent]
}>()

const body = ref<HTMLElement>()

/** The article's text nodes, and where each non-space character sits in them. */
function textIndex(root: HTMLElement) {
  const chars: { node: Text; at: number }[] = []
  let flat = ''
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) {
    const s = n.data
    for (let i = 0; i < s.length; i++) {
      if (/\s/.test(s[i]!)) continue
      flat += s[i]
      chars.push({ node: n, at: i })
    }
  }
  return { flat, chars }
}

/** Wraps each highlight's text in a mark, across paragraphs if it runs over. */
function paint() {
  const root = body.value
  if (!root) return
  root.innerHTML = props.html
  for (const m of props.marks) {
    const { flat, chars } = textIndex(root)
    const want = m.text.replace(/\s+/g, '')
    if (!want) continue
    const start = flat.indexOf(want)
    if (start < 0) continue
    const end = start + want.length - 1
    // Pieces per text node, wrapped from the last so earlier offsets stay right.
    const pieces: { node: Text; from: number; to: number }[] = []
    for (let i = start; i <= end; i++) {
      const c = chars[i]!
      const last = pieces.at(-1)
      if (last && last.node === c.node) last.to = c.at + 1
      else pieces.push({ node: c.node, from: c.at, to: c.at + 1 })
    }
    for (const p of pieces.reverse()) {
      const range = document.createRange()
      range.setStart(p.node, p.from)
      range.setEnd(p.node, p.to)
      const el = document.createElement('mark')
      el.className = `hl hl-${m.color}${m.flash ? ' flash' : ''}`
      el.dataset.id = String(m.id)
      el.draggable = true
      el.tabIndex = 0
      el.setAttribute('role', 'button')
      el.setAttribute('data-testid', 'clip-mark')
      range.surroundContents(el)
    }
  }
}

onMounted(paint)
watch(
  () => [props.html, props.marks],
  () => void nextTick(paint),
  { deep: true },
)

function markOf(e: Event): HTMLElement | null {
  return (e.target as HTMLElement | null)?.closest?.('mark.hl') ?? null
}

function onPointerUp(e: PointerEvent) {
  if (markOf(e) && window.getSelection()?.isCollapsed) return
  // Let the selection settle first.
  setTimeout(() => {
    const sel = window.getSelection()
    if (!sel || sel.isCollapsed || !body.value?.contains(sel.anchorNode))
      return emit('select', null)
    const text = sel.toString().replace(/\s+/g, ' ').trim()
    if (!text) return emit('select', null)
    const r = sel.getRangeAt(0).getBoundingClientRect()
    emit('select', { text, box: { x: r.left + r.width / 2, y: r.top, bottom: r.bottom } })
  })
}

function onClick(e: MouseEvent) {
  const m = markOf(e)
  if (!m || !window.getSelection()?.isCollapsed) return
  const id = Number(m.dataset.id)
  const all = [...(body.value?.querySelectorAll(`mark[data-id="${id}"]`) ?? [])]
  emit('mark', id, (all.at(-1) ?? m).getBoundingClientRect())
}

function onKey(e: KeyboardEvent) {
  if (e.key !== 'Enter' && e.key !== ' ') return
  const m = markOf(e)
  if (!m) return
  e.preventDefault()
  emit('mark', Number(m.dataset.id), m.getBoundingClientRect())
}

function onDragStart(e: DragEvent) {
  const m = markOf(e)
  if (m) emit('dragmark', Number(m.dataset.id), e)
}
</script>

<template>
  <article class="clip-article" :aria-label="title">
    <!-- eslint-disable-next-line vue/no-v-html -- articleHtml escapes the page's own markup -->
    <div
      ref="body"
      class="prose"
      @pointerup="onPointerUp"
      @click="onClick"
      @keydown="onKey"
      @dragstart="onDragStart"
    />
  </article>
</template>

<style scoped>
.clip-article {
  overflow: auto;
  padding: var(--space-2) var(--space-1) var(--space-6);
}
.prose {
  max-width: 62ch;
  margin: 0 auto;
  font: var(--type-manuscript-body);
  color: var(--ink);
}
.prose :deep(h1) {
  font: var(--type-card-title);
  margin: 0 0 var(--space-2);
}
.prose :deep(h2),
.prose :deep(h3),
.prose :deep(h4) {
  font: var(--type-ui-heading);
  margin: var(--space-4) 0 var(--space-2);
}
.prose :deep(p),
.prose :deep(ul),
.prose :deep(ol),
.prose :deep(table) {
  margin: 0 0 var(--space-3);
}
.prose :deep(blockquote) {
  margin: 0 0 var(--space-3);
  padding-left: var(--space-3);
  border-left: 2px solid var(--line);
  color: var(--ink-muted);
}
.prose :deep(img) {
  display: block;
  max-width: 100%;
  height: auto;
  border-radius: var(--radius-sm);
}
.prose :deep(a) {
  color: inherit;
  text-decoration-color: var(--ink-muted);
}
.prose :deep(mark.hl) {
  color: var(--print-ink);
  background: var(--sw);
  border-radius: 2px;
  cursor: pointer;
}
.prose :deep(mark.hl:focus-visible) {
  outline: 2px solid var(--focus);
}
.prose :deep(mark.flash) {
  animation: flash 1.2s ease-in-out 2;
}
@keyframes flash {
  50% {
    filter: brightness(0.85);
  }
}
@media (prefers-reduced-motion: reduce) {
  .prose :deep(mark.flash) {
    animation: none;
    outline: 2px solid var(--focus);
  }
}
.prose :deep(.hl-quote) {
  --sw: var(--highlight-quote);
}
.prose :deep(.hl-evidence) {
  --sw: var(--highlight-evidence);
}
.prose :deep(.hl-check) {
  --sw: var(--highlight-check);
}
.prose :deep(.hl-idea) {
  --sw: var(--highlight-idea);
}
</style>
