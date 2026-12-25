<script setup lang="ts">
import AiMark from '../base/AiMark.vue'
import {
  SOURCE_HIGHLIGHT_COLORS,
  highlightCitation,
  highlightData,
  highlightQuote,
  highlights,
  pageLocator,
  pageOffset,
  articleHtml,
  decodePage,
  documentMarkdown,
  documentText,
  sourceArticle,
  sourceDocument,
  sourceKey,
  sourcePage,
  sourcePageDay,
  sourcePdf,
  type Entry,
  type Highlight,
  type SourceHighlightColor,
} from '@shiro/core'
import { STASH_MIME } from '@shiro/editor'
import { ExternalLink, Highlighter, MessageSquareText, Quote, Trash2 } from 'lucide-vue-next'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWorld } from '../../composables/useWorld'
import { useAiStore } from '../../stores/ai'
import { useShiroStore } from '../../stores/shiro'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'
import { readArticle } from '../../clip'
import { fromRect, pageRect } from '../../uiZoom'
import ClipArticle, { type ClipMark, type ClipSelection } from './ClipArticle.vue'
import PdfPages, { type PdfMark, type PdfSelection } from './PdfPages.vue'

// A Source's PDF beside the text, with its highlights. Selecting text shows a toolbar (Highlight in
// one of four colours, Note, Cite, Ask Shiro); with the highlighter on, a selection becomes a
// highlight at once. A highlight cites in a click, or quotes with its citation when dragged into
// the text. Highlights are the Source's own (front matter); the PDF file is never changed.
// The same pane reads a clipped web page (doc 'clip'): its article, with the same highlights and
// toolbar, and the copy of the page as it looked, shown with nothing in it allowed to run. A
// Source with neither but a document (Word, OpenDocument, RTF, text) reads that as its article.
const props = defineProps<{
  entry: Entry
  page?: number
  at?: number
  doc?: 'pdf' | 'clip'
}>()
const isClip = computed(() => props.doc === 'clip')
const emit = defineEmits<{ insert: [markdown: string, done: (ok: boolean) => void] }>()
const { t, locale } = useI18n()
const w = useWorld()
const workspace = useWorkspaceStore()
const ui = useUiStore()
const ai = useAiStore()
const shiro = useShiroStore()

const path = computed(() => (isClip.value ? null : sourcePdf(props.entry)))
const bytes = ref<Uint8Array | null>(null)
const missing = ref(false)
watch(
  path,
  async (p) => {
    bytes.value = null
    missing.value = !p
    if (!p) return
    try {
      bytes.value = (await workspace.world?.fs.readBytes(p)) ?? null
    } catch {
      missing.value = true
    }
  },
  { immediate: true },
)

// ------------------------------------------------------------------ a clip's files

const articleMd = ref<string | null>(null)
const pageHtml = ref<string | null>(null)
const pictures = new Map<string, string>()
const view = ref<'article' | 'page'>('article')
/** The article is the Source's document, not a clipped page's. */
const fromDocument = ref(false)
function forgetPictures() {
  for (const u of pictures.values()) URL.revokeObjectURL(u)
  pictures.clear()
}
onBeforeUnmount(forgetPictures)
watch(
  // A string, so saving a highlight (a new entry object) does not read the files again.
  () =>
    isClip.value
      ? JSON.stringify([sourceArticle(props.entry), sourcePage(props.entry), props.entry.media])
      : null,
  async (key) => {
    if (!key) return
    const fs = workspace.world?.fs
    const article = sourceArticle(props.entry)
    const page = sourcePage(props.entry)
    const doc = article || page ? null : sourceDocument(props.entry)
    fromDocument.value = !!doc
    articleMd.value = null
    pageHtml.value = null
    forgetPictures()
    missing.value = !article && !page && !doc
    if (!fs) return
    try {
      if (page) pageHtml.value = decodePage(await fs.readBytes(page))
      if (article) {
        const md = new TextDecoder().decode(await fs.readBytes(article))
        // Pictures saved beside the article, by name.
        for (const m of props.entry.media) {
          if (!/\.(jpe?g|png|gif|webp|avif|svg)$/i.test(m)) continue
          const type = m.toLowerCase().endsWith('.svg') ? 'image/svg+xml' : ''
          const data = await fs.readBytes(m)
          pictures.set(
            m.split('/').pop()!,
            URL.createObjectURL(new Blob([data.slice()], type ? { type } : {})),
          )
        }
        articleMd.value = md
      } else if (pageHtml.value) {
        // A page kept with no article (a Scrivener web archive): read it out now, not saved.
        const url = (props.entry.data.csl as { URL?: string } | undefined)?.URL ?? 'about:blank'
        articleMd.value = readArticle(pageHtml.value, url).markdown
      } else if (doc) {
        // A document (Word, OpenDocument, RTF, text) reads as an article, read out now.
        const d = await documentText(doc, await fs.readBytes(doc))
        if (!d) missing.value = true
        else articleMd.value = documentMarkdown(d) || null
      }
      if (!articleMd.value) view.value = 'page'
    } catch {
      missing.value = true
    }
  },
  { immediate: true },
)
const article = computed(() =>
  articleMd.value ? articleHtml(articleMd.value, (name) => pictures.get(name) ?? null) : '',
)
const pageDay = computed(() => {
  const d = sourcePageDay(props.entry)
  if (!d) return ''
  const [y, m, day] = d.split('-').map(Number) as [number, number, number]
  return new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }).format(
    new Date(y, m - 1, day),
  )
})
const liveUrl = computed(() => {
  const u = (props.entry.data.csl as { URL?: string } | undefined)?.URL
  return u && /^https?:/i.test(u) ? u : null
})

const list = computed(() => highlights(props.entry))
const clipMarks = computed<ClipMark[]>(() =>
  list.value.flatMap((h, id) =>
    h.page ? [] : [{ id, text: h.text, color: h.color ?? 'quote', flash: flash.value === id }],
  ),
)
const flash = ref<number | null>(null)
const marks = computed<PdfMark[]>(() =>
  list.value.flatMap((h, id) =>
    h.page && h.rects?.length
      ? [{ id, page: h.page, rects: h.rects, color: h.color ?? 'quote', flash: flash.value === id }]
      : [],
  ),
)

const labels = ref<string[] | null>(null)
const pages = ref<PdfPagesApi | null>(null)
type PdfPagesApi = { scrollToPage(n: number): void }
function onLoaded(_n: number, l: string[] | null) {
  labels.value = l
  void nextTick(() => goTo(props.page))
}
/** Opens at a page, and lights the highlight there when one was asked for. */
function goTo(page?: number) {
  if (!page) return
  pages.value?.scrollToPage(page)
  const i = list.value.findIndex((h) => h.page === page)
  if (i >= 0) {
    flash.value = i
    setTimeout(() => (flash.value = null), 2600)
  }
}
watch(
  () => [props.page, props.at],
  () => goTo(props.page),
)

// ------------------------------------------------------------------ making highlights

const pen = ref(false)
const color = ref<SourceHighlightColor>('quote')
const said = ref('')
const selection = ref<PdfSelection | null>(null)
const root = ref<HTMLElement>()
const bar = ref<HTMLElement>()
/** The toolbar's own width, so it stays inside the pane in either language. */
const barWidth = ref(300)
watch(selection, async () => {
  await nextTick()
  if (bar.value) barWidth.value = Math.max(300, bar.value.offsetWidth)
})
// A box comes from the pages or the article as getBoundingClientRect gave it: this is where it
// is turned into the page's own pixels, with the pane's.
const placeAt = (box: { x: number; y: number; bottom: number }) => {
  const r = root.value ? pageRect(root.value) : null
  if (!r) return {}
  const x = fromRect(box.x)
  return {
    left: `${Math.max(8, Math.min(x - r.left - 120, r.width - barWidth.value - 8))}px`,
    top: `${fromRect(box.bottom) - r.top + 6}px`,
  }
}

function locatorOf(page: number) {
  if (!page) return ''
  return pageLocator(page, labels.value?.[page - 1] ?? null, pageOffset(props.entry))
}

async function save(next: Highlight[]) {
  await w.update(props.entry.id, { highlights: next.map(highlightData) })
}

async function add(c: SourceHighlightColor = color.value, note?: string): Promise<number> {
  const s = selection.value
  if (!s) return -1
  const h: Highlight = {
    text: s.text,
    locator: locatorOf(s.page),
    color: c,
    ...(s.page ? { page: s.page, rects: s.rects } : {}),
    ...(note ? { note } : {}),
  }
  await save([...list.value, h])
  window.getSelection()?.removeAllRanges()
  selection.value = null
  return list.value.length - 1
}

function onSelect(s: PdfSelection | null) {
  selection.value = s
  if (s && pen.value) void add()
}
// A selection or an open highlight does not follow the writer to the copy of the page.
watch(view, () => {
  selection.value = null
  open.value = null
})
function onClipSelect(s: ClipSelection | null) {
  onSelect(s ? { page: 0, text: s.text, rects: [], box: s.box } : null)
}

// ------------------------------------------------------------------ one highlight

const open = ref<{ id: number; box: { x: number; y: number; bottom: number } } | null>(null)
const opened = computed(() => (open.value ? (list.value[open.value.id] ?? null) : null))
const note = ref('')
function onMark(id: number, box: DOMRect) {
  selection.value = null
  open.value = { id, box: { x: box.right, y: box.top, bottom: box.bottom } }
  note.value = list.value[id]?.note ?? ''
}
async function patch(id: number, p: Partial<Highlight>) {
  const next = list.value.map((h, i) => (i === id ? { ...h, ...p } : h))
  await save(next)
}
async function remove(id: number) {
  await save(list.value.filter((_, i) => i !== id))
  open.value = null
}
async function keepNote() {
  if (!open.value) return
  const v = note.value.trim()
  if (v !== (opened.value?.note ?? '')) await patch(open.value.id, { note: v || undefined })
}

/** Selected text, noted at once: the highlight opens with its note field. */
async function addWithNote() {
  const box = selection.value?.box
  const id = await add()
  if (id >= 0 && box) {
    open.value = { id, box }
    note.value = ''
  }
}

// ------------------------------------------------------------------ citing

const key = computed(() => sourceKey(props.entry))
function usedHere(id: number) {
  const scene = shiro.focus.view === 'write' ? shiro.focus.scene : null
  const title = scene ? workspace.vault?.node(scene)?.title : undefined
  if (title && list.value[id]?.usedIn !== title) void patch(id, { usedIn: title })
}
function cite(id: number) {
  const h = list.value[id]
  if (!h) return
  if (!key.value) return void (said.value = t('research.pdf.noKey'))
  emit('insert', highlightCitation(key.value, h), (ok) => {
    said.value = ok ? t('research.pdf.cited') : t('research.pdf.noCaret')
    if (ok) usedHere(id)
  })
  open.value = null
}
async function citeSelection() {
  const id = await add()
  if (id >= 0) cite(id)
}
function onDragMark(id: number, e: DragEvent) {
  const h = list.value[id]
  if (!h || !e.dataTransfer) return
  if (!key.value) {
    e.preventDefault()
    said.value = t('research.pdf.noKey')
    return
  }
  e.dataTransfer.setData(STASH_MIME, highlightQuote(key.value, h))
  e.dataTransfer.setData('text/plain', highlightQuote(key.value, h))
  e.dataTransfer.effectAllowed = 'copy'
  usedHere(id)
}

function ask(text: string, page: number) {
  const label = page ? `${props.entry.name}, ${locatorOf(page)}` : props.entry.name
  shiro.quotes = [...shiro.quotes, { text, label }]
  ui.shiroOpen = true
  selection.value = null
}
</script>

<template>
  <div
    ref="root"
    class="source-pdf"
    data-testid="source-pdf"
    @keydown.esc="((selection = null), (open = null))"
  >
    <div class="tools">
      <button
        v-if="!isClip || view === 'article'"
        type="button"
        class="shiro-button small"
        :class="{ primary: pen }"
        :aria-pressed="pen"
        :title="t('research.pdf.penHint')"
        data-testid="pdf-pen"
        @click="pen = !pen"
      >
        <Highlighter :size="14" :stroke-width="1.8" aria-hidden="true" />
        {{ t('research.pdf.pen') }}
      </button>
      <div
        v-if="!isClip || view === 'article'"
        class="colors"
        role="radiogroup"
        :aria-label="t('research.pdf.colorLabel')"
      >
        <button
          v-for="c in SOURCE_HIGHLIGHT_COLORS"
          :key="c"
          type="button"
          role="radio"
          class="swatch"
          :class="[`sw-${c}`, { on: color === c }]"
          :aria-checked="color === c"
          :title="t(`research.pdf.colors.${c}`)"
          :aria-label="t(`research.pdf.colors.${c}`)"
          @click="color = c"
        />
      </div>
      <p class="said" role="status">{{ said }}</p>
    </div>
    <p v-if="missing" class="note" role="status">
      {{
        fromDocument
          ? t('beside.missingFile')
          : isClip
            ? t('research.clip.missing')
            : t('research.pdf.missing')
      }}
    </p>
    <template v-else-if="isClip">
      <div class="views">
        <div class="tabs" role="tablist" :aria-label="entry.name">
          <button
            v-if="articleMd"
            type="button"
            role="tab"
            class="tab"
            :aria-selected="view === 'article'"
            data-testid="clip-view-article"
            @click="view = 'article'"
          >
            {{ fromDocument ? t('research.pdf.document') : t('research.clip.article') }}
          </button>
          <button
            v-if="pageHtml"
            type="button"
            role="tab"
            class="tab"
            :aria-selected="view === 'page'"
            data-testid="clip-view-page"
            @click="view = 'page'"
          >
            {{ pageDay ? t('research.clip.pageOn', { date: pageDay }) : t('research.clip.page') }}
          </button>
        </div>
        <a
          v-if="liveUrl"
          class="live"
          :href="liveUrl"
          target="_blank"
          rel="noopener noreferrer"
          :title="liveUrl"
        >
          <ExternalLink :size="13" :stroke-width="1.8" aria-hidden="true" />
          {{ t('research.clip.live') }}
        </a>
      </div>
      <ClipArticle
        v-if="view === 'article' && articleMd"
        class="pages"
        :html="article"
        :marks="clipMarks"
        :title="entry.name"
        data-testid="clip-article"
        @select="onClipSelect"
        @mark="onMark"
        @dragmark="onDragMark"
      />
      <iframe
        v-else-if="pageHtml"
        class="pages copy"
        sandbox=""
        referrerpolicy="no-referrer"
        :title="t('research.clip.pageOn', { date: pageDay })"
        :srcdoc="pageHtml"
        data-testid="clip-page"
      />
    </template>
    <PdfPages
      v-else-if="bytes"
      ref="pages"
      class="pages"
      :data="bytes"
      :title="entry.name"
      :marks="marks"
      @loaded="onLoaded"
      @select="onSelect"
      @mark="onMark"
      @dragmark="onDragMark"
    />

    <div
      v-if="selection && !pen"
      ref="bar"
      class="bar"
      role="toolbar"
      :aria-label="t('research.pdf.highlight')"
      :style="placeAt(selection.box)"
      data-testid="pdf-toolbar"
      @pointerdown.prevent
    >
      <button
        v-for="c in SOURCE_HIGHLIGHT_COLORS"
        :key="c"
        type="button"
        class="swatch"
        :class="`sw-${c}`"
        :title="`${t('research.pdf.highlight')}: ${t(`research.pdf.colors.${c}`)}`"
        :aria-label="`${t('research.pdf.highlight')}: ${t(`research.pdf.colors.${c}`)}`"
        :data-testid="`pdf-highlight-${c}`"
        @click="add(c)"
      />
      <span class="sep" aria-hidden="true" />
      <button type="button" class="act" data-testid="pdf-note" @click="addWithNote">
        <MessageSquareText :size="14" :stroke-width="1.8" aria-hidden="true" />{{
          t('research.pdf.note')
        }}
      </button>
      <button type="button" class="act" data-testid="pdf-cite" @click="citeSelection">
        <Quote :size="14" :stroke-width="1.8" aria-hidden="true" />{{ t('research.pdf.cite') }}
      </button>
      <button
        v-if="!ai.toolsOff"
        type="button"
        class="act"
        :aria-label="t('research.pdf.ask')"
        :title="t('research.pdf.ask')"
        @click="ask(selection.text, selection.page)"
      >
        <AiMark :size="14" :stroke-width="1.8" aria-hidden="true" />
      </button>
    </div>

    <div
      v-if="open && opened"
      class="bar card"
      role="dialog"
      :aria-label="
        opened.page
          ? t('research.pdf.highlightAt', { n: opened.page })
          : t('research.pdf.highlight')
      "
      :style="placeAt(open.box)"
      data-testid="pdf-mark-card"
      @keydown.esc="open = null"
    >
      <div class="row">
        <button
          v-for="c in SOURCE_HIGHLIGHT_COLORS"
          :key="c"
          type="button"
          class="swatch"
          :class="[`sw-${c}`, { on: (opened.color ?? 'quote') === c }]"
          :aria-pressed="(opened.color ?? 'quote') === c"
          :title="t(`research.pdf.colors.${c}`)"
          :aria-label="t(`research.pdf.colors.${c}`)"
          @click="patch(open.id, { color: c })"
        />
        <span class="loc">{{ opened.locator }}</span>
        <button
          type="button"
          class="act"
          data-testid="pdf-mark-cite"
          :title="t('research.pdf.dragHint')"
          @click="cite(open.id)"
        >
          <Quote :size="14" :stroke-width="1.8" aria-hidden="true" />{{ t('research.pdf.cite') }}
        </button>
        <button
          type="button"
          class="act icon"
          :aria-label="t('research.pdf.remove')"
          :title="t('research.pdf.remove')"
          @click="remove(open.id)"
        >
          <Trash2 :size="14" :stroke-width="1.8" aria-hidden="true" />
        </button>
      </div>
      <textarea
        v-model="note"
        class="field"
        rows="2"
        :placeholder="t('research.pdf.notePlaceholder')"
        :aria-label="t('research.pdf.notePlaceholder')"
        data-testid="pdf-mark-note"
        @blur="keepNote"
      />
      <button
        type="button"
        class="shiro-button quiet small close"
        @click="keepNote().then(() => (open = null))"
      >
        {{ t('inbox.close') }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.source-pdf {
  position: relative;
  height: 100%;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.tools {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
}
.colors {
  display: flex;
  gap: 4px;
}
.said {
  margin: 0;
  flex: 1;
  min-width: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.pages {
  flex: 1;
  min-height: 0;
}
.copy {
  width: 100%;
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  background: var(--print-paper);
}
.views {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}
.tabs {
  display: flex;
  min-width: 0;
  gap: 2px;
}
.tab {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 4px 10px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink-muted);
  font: var(--type-ui-body);
  cursor: pointer;
}
.tab:first-child {
  flex-shrink: 0;
}
.tab[aria-selected='true'] {
  background: var(--sheet-sunken);
  color: var(--ink);
}
.tab:focus-visible,
.live:focus-visible {
  outline: 2px solid var(--focus);
}
.live {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  text-decoration: none;
  white-space: nowrap;
}
.live:hover {
  color: var(--ink);
}
.note {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.swatch {
  width: 18px;
  height: 18px;
  flex-shrink: 0;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: var(--sw);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--print-ink) 12%, transparent);
  cursor: pointer;
}
.swatch.on {
  box-shadow:
    0 0 0 2px var(--sheet),
    0 0 0 3px var(--ink);
}
.swatch:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.sw-quote {
  --sw: var(--highlight-quote);
}
.sw-evidence {
  --sw: var(--highlight-evidence);
}
.sw-check {
  --sw: var(--highlight-check);
}
.sw-idea {
  --sw: var(--highlight-idea);
}
.bar {
  position: absolute;
  max-width: calc(100% - 16px);
  z-index: 3;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 8px;
  border-radius: var(--radius-md);
  background: var(--lift);
  color: var(--ink);
  box-shadow: var(--shadow-float);
}
.bar.card {
  flex-direction: column;
  align-items: stretch;
  width: 300px;
}
.row {
  display: flex;
  align-items: center;
  gap: 6px;
}
.loc {
  flex: 1;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.sep {
  width: 1px;
  align-self: stretch;
  background: var(--line);
}
.act {
  display: inline-flex;
  white-space: nowrap;
  align-items: center;
  gap: 4px;
  padding: 4px 6px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body);
  cursor: pointer;
}
.act:hover {
  background: var(--hover);
}
.act:focus-visible {
  outline: 2px solid var(--focus);
}
.field {
  width: 100%;
  resize: vertical;
  padding: var(--space-2);
  border: 0;
  border-radius: var(--radius-sm);
  background: var(--sheet-sunken);
  color: var(--ink);
  font: var(--type-ui-body);
}
.close {
  align-self: flex-end;
}
</style>
