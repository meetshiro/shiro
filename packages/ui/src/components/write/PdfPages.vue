<script setup lang="ts">
import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { openPdf, pdfjs } from '../../pdf'

// A PDF as a column of pages, fitted to the pane's width. Pages are drawn as they come into view
// and let go once far from it, so a long book costs no more than the few pages near the reader.
// Each page has a text layer: a quote can be selected and copied.
export interface PdfMark {
  id: number
  page: number
  rects: [number, number, number, number][]
  color: string
  /** Lit for a moment: the passage the writer came to. */
  flash?: boolean
}
export interface PdfSelection {
  page: number
  text: string
  rects: [number, number, number, number][]
  /** Where the selection ends on screen, for a toolbar beside it. */
  box: { x: number; y: number; bottom: number }
}
const props = defineProps<{ data: Uint8Array; title: string; marks?: PdfMark[] }>()
const emit = defineEmits<{
  select: [s: PdfSelection | null]
  mark: [id: number, box: DOMRect]
  dragmark: [id: number, e: DragEvent]
  loaded: [pages: number, labels: string[] | null]
}>()
const { t } = useI18n()

const doc = shallowRef<PDFDocumentProxy | null>(null)
let task: { destroy(): Promise<void> } | null = null
const failed = ref(false)
/** Width over height of each page, the first page's until a page is read. */
const ratios = ref<number[]>([])
const root = ref<HTMLElement>()
const pageEls: HTMLElement[] = []
/** Pages drawn now, by index, with the width they were drawn at. */
const drawn = new Map<number, { width: number; cancel(): void }>()
let observer: IntersectionObserver | null = null
let resize: ResizeObserver | null = null
let width = 0

async function load() {
  failed.value = false
  try {
    const loading = await openPdf(props.data)
    task = loading
    const d = await loading.promise
    const first = (await d.getPage(1)).getViewport({ scale: 1 })
    doc.value = d
    emit('loaded', d.numPages, await d.getPageLabels().catch(() => null))
    ratios.value = Array.from({ length: d.numPages }, () => first.width / first.height)
    await nextTick()
    observe()
  } catch {
    failed.value = true
  }
}

function observe() {
  observer?.disconnect()
  observer = new IntersectionObserver(
    (seen) => {
      for (const e of seen) {
        const i = pageEls.indexOf(e.target as HTMLElement)
        if (i < 0) continue
        if (e.isIntersecting) void draw(i)
        else release(i)
      }
    },
    { root: root.value, rootMargin: '150% 0px' },
  )
  pageEls.forEach((el) => observer!.observe(el))
}

async function draw(i: number) {
  const d = doc.value
  const el = pageEls[i]
  if (!d || !el || !width || drawn.get(i)?.width === width) return
  release(i)
  let cancelled = false
  const tasks: { cancel(): void }[] = []
  drawn.set(i, {
    width,
    cancel() {
      cancelled = true
      tasks.forEach((x) => x.cancel())
    },
  })
  const m = await pdfjs()
  const page = await d.getPage(i + 1)
  if (cancelled) return
  const base = page.getViewport({ scale: 1 })
  ratios.value[i] = base.width / base.height
  const scale = width / base.width
  const viewport = page.getViewport({ scale })
  const dpr = window.devicePixelRatio || 1
  const canvas = document.createElement('canvas')
  canvas.width = Math.floor(viewport.width * dpr)
  canvas.height = Math.floor(viewport.height * dpr)
  canvas.setAttribute('aria-hidden', 'true')
  const text = document.createElement('div')
  text.className = 'textLayer'
  const render = page.render({
    canvas,
    viewport,
    transform: dpr === 1 ? undefined : [dpr, 0, 0, dpr, 0, 0],
  })
  const layer = new m.TextLayer({
    textContentSource: page.streamTextContent(),
    container: text,
    viewport,
  })
  tasks.push(render, layer)
  try {
    await Promise.all([render.promise, layer.render()])
  } catch {
    return
  }
  if (cancelled) return
  el.style.setProperty('--scale-factor', String(scale))
  el.replaceChildren(canvas, text)
}

function release(i: number) {
  drawn.get(i)?.cancel()
  drawn.delete(i)
  const el = pageEls[i]
  if (el) el.replaceChildren()
}

/** Redraws the pages in view at the pane's new width. */
function measure() {
  const w = Math.floor(root.value?.querySelector('.pages')?.clientWidth ?? 0)
  if (!w || w === width) return
  width = w
  for (const i of [...drawn.keys()]) void draw(i)
  // Pages already in view get no new event from the observer: look again.
  observe()
}

onMounted(() => {
  resize = new ResizeObserver(() => measure())
  if (root.value) resize.observe(root.value)
  measure()
  void load()
})
watch(
  () => props.data,
  () => {
    for (const i of [...drawn.keys()]) release(i)
    pageEls.length = 0
    void task?.destroy()
    doc.value = null
    void load()
  },
)
onBeforeUnmount(() => {
  observer?.disconnect()
  resize?.disconnect()
  for (const i of [...drawn.keys()]) release(i)
  void task?.destroy()
})

function setPage(i: number, el: unknown) {
  if (el instanceof HTMLElement) pageEls[i] = el
}

const marksOn = (i: number) => (props.marks ?? []).filter((m) => m.page === i + 1)

/** The selection in the text layer, as fractions of its page: what a highlight keeps. */
function onPointerUp() {
  // The selection settles after the pointer is up.
  setTimeout(() => {
    const sel = window.getSelection()
    if (!sel || sel.isCollapsed || !sel.rangeCount) return emit('select', null)
    const range = sel.getRangeAt(0)
    const start =
      range.startContainer instanceof Element
        ? range.startContainer
        : range.startContainer.parentElement
    const page = start?.closest('.page') as HTMLElement | null
    if (!page || !root.value?.contains(page)) return emit('select', null)
    const i = [...(root.value.querySelectorAll('.page') ?? [])].indexOf(page)
    const p = page.getBoundingClientRect()
    const rects: [number, number, number, number][] = []
    for (const r of range.getClientRects()) {
      if (r.width < 1 || r.height < 1 || r.bottom < p.top || r.top > p.bottom) continue
      rects.push([
        (r.left - p.left) / p.width,
        (r.top - p.top) / p.height,
        r.width / p.width,
        r.height / p.height,
      ])
    }
    const text = sel.toString().replace(/\s+/g, ' ').trim()
    if (!text || !rects.length || i < 0) return emit('select', null)
    const end = range.getClientRects()
    const last = end[end.length - 1] ?? range.getBoundingClientRect()
    emit('select', {
      page: i + 1,
      text,
      rects: merge(rects),
      box: { x: last.right, y: last.top, bottom: last.bottom },
    })
  })
}

/** Boxes on the same line, joined: a line is one box, not a box per run of text. */
function merge(list: [number, number, number, number][]) {
  const out: [number, number, number, number][] = []
  for (const r of [...list].sort((a, b) => a[1] - b[1] || a[0] - b[0])) {
    const prev = out[out.length - 1]
    if (prev && Math.abs(prev[1] - r[1]) < r[3] / 2 && r[0] <= prev[0] + prev[2] + 0.02) {
      const right = Math.max(prev[0] + prev[2], r[0] + r[2])
      prev[1] = Math.min(prev[1], r[1])
      prev[3] = Math.max(prev[3], r[3])
      prev[2] = right - prev[0]
    } else out.push([...r])
  }
  return out
}

/** Brings a page into view, its top at the top of the pane. */
function scrollToPage(n: number) {
  const el = root.value?.querySelectorAll('.page')[n - 1] as HTMLElement | undefined
  el?.scrollIntoView({ block: 'start' })
}
defineExpose({ scrollToPage })
</script>

<template>
  <div ref="root" class="pdf" role="document" :aria-label="title" data-testid="pdf">
    <p v-if="failed" class="note" role="status">{{ t('beside.pdfFailed') }}</p>
    <p v-else-if="!doc" class="note" role="status">{{ t('states.loading') }}</p>
    <div class="pages">
      <div
        v-for="(r, i) in ratios"
        :key="i"
        class="page"
        :style="{ aspectRatio: String(r) }"
        :aria-label="t('beside.page', { n: i + 1, total: ratios.length })"
        role="region"
        @pointerup="onPointerUp"
      >
        <div :ref="(el) => setPage(i, el)" class="drawn" />
        <div class="marks">
          <template v-for="m in marksOn(i)" :key="m.id">
            <button
              v-for="(b, j) in m.rects"
              :key="j"
              type="button"
              class="mark"
              :class="[`hl-${m.color}`, { flash: m.flash }]"
              :style="{
                left: `${b[0] * 100}%`,
                top: `${b[1] * 100}%`,
                width: `${b[2] * 100}%`,
                height: `${b[3] * 100}%`,
              }"
              :aria-label="t('research.pdf.highlightAt', { n: i + 1 })"
              draggable="true"
              data-testid="pdf-mark"
              @click="
                emit('mark', m.id, ($event.currentTarget as HTMLElement).getBoundingClientRect())
              "
              @dragstart="emit('dragmark', m.id, $event)"
            />
          </template>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pdf {
  height: 100%;
  overflow-y: auto;
}
.pages {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 0 0 80px;
}
.page {
  position: relative;
  width: 100%;
  /* Pages are paper whatever the theme: a PDF draws its own colours. */
  background: var(--print-paper);
  box-shadow: 0 0 0 1px var(--line);
  --user-unit: 1;
  --total-scale-factor: calc(var(--scale-factor, 1) * var(--user-unit));
}
.drawn {
  position: absolute;
  inset: 0;
}
/* Highlights sit under the text layer's selection, over the drawn page, multiplied like ink. */
.marks {
  position: absolute;
  inset: 0;
  pointer-events: none;
  mix-blend-mode: multiply;
}
.mark {
  position: absolute;
  padding: 0;
  border: 0;
  border-radius: 2px;
  pointer-events: auto;
  cursor: pointer;
  background: var(--hl);
}
.mark:focus-visible {
  outline: 2px solid var(--focus);
}
.mark.flash {
  animation: flash 1.2s var(--ease) 2;
}
@keyframes flash {
  50% {
    filter: brightness(0.85);
  }
}
@media (prefers-reduced-motion: reduce) {
  .mark.flash {
    animation: none;
  }
}
.hl-quote {
  --hl: var(--highlight-quote);
}
.hl-evidence {
  --hl: var(--highlight-evidence);
}
.hl-check {
  --hl: var(--highlight-check);
}
.hl-idea {
  --hl: var(--highlight-idea);
}
.page :deep(canvas) {
  display: block;
  width: 100%;
  height: 100%;
}
.note {
  margin: 0 0 12px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
/* PDF.js's text layer, as its viewer styles it: transparent text over the drawn page. */
.page :deep(.textLayer) {
  position: absolute;
  inset: 0;
  overflow: clip;
  line-height: 1;
  text-align: initial;
  letter-spacing: normal;
  word-spacing: normal;
  text-size-adjust: none;
  forced-color-adjust: none;
  transform-origin: 0 0;
  --min-font-size: 1;
  --text-scale-factor: calc(var(--total-scale-factor) * var(--min-font-size));
  --min-font-size-inv: calc(1 / var(--min-font-size));
}
.page :deep(.textLayer :is(span, br)) {
  position: absolute;
  color: transparent;
  white-space: pre;
  cursor: text;
  transform-origin: 0% 0%;
  user-select: text;
}
.page :deep(.textLayer > :not(.markedContent)),
.page :deep(.textLayer .markedContent span:not(.markedContent)) {
  --font-height: 0;
  --scale-x: 1;
  --rotate: 0deg;
  font-size: calc(var(--text-scale-factor) * var(--font-height));
  transform: rotate(var(--rotate)) scaleX(var(--scale-x)) scale(var(--min-font-size-inv));
}
.page :deep(.textLayer .markedContent) {
  display: contents;
}
.page :deep(.textLayer ::selection) {
  background: color-mix(in srgb, var(--focus) 30%, transparent);
}
</style>
