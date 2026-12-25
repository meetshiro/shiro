<script setup lang="ts">
import ShiroSelect from '../base/ShiroSelect.vue'
import {
  bookFonts,
  dataUrl,
  editionBook,
  inLanguage,
  fontDataUrl,
  editionSources,
  estimatePages,
  fontBytes,
  READER_DEVICES,
  READER_SIZES,
  READER_THEMES,
  READERS,
  readerCss,
  readBookImages,
  toEpub,
  toHtml,
  toMarkdown,
  toPlainText,
  toScriptTypst,
  toTypst,
  typstFiles,
  SCRIPT_FONT,
  type Book,
  type ElementId,
  type FontFiles,
  type ReaderId,
  type BookImages,
} from '@shiro/core'
import { strFromU8, unzipSync } from 'fflate'
import { ChevronLeft, ChevronRight } from 'lucide-vue-next'
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { preferredTexts } from '@shiro/core'
import { libraryFonts, previewBook, typstPages } from '../../compile'
import { usePublishStore } from '../../stores/publish'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'
import { pageWindow } from '../../uiZoom'

// The live preview: print pages laid out by Typst, ebooks paged on a Kindle, a phone, a tablet or
// Apple Books in a light or dark reading theme, other formats as one page. A change re-renders
// the first chapters within a second.
const { t } = useI18n()
const pub = usePublishStore()
const workspace = useWorkspaceStore()
const ui = useUiStore()

const pages = shallowRef<{ svg: string; width: number; height: number }[]>([])
const doc = ref('')
const kind = computed(() =>
  pub.settings.format === 'pdf' ? 'print' : pub.settings.format === 'epub' ? 'ebook' : 'page',
)
const busy = ref(false)
const error = ref<string | null>(null)
const page = ref(0)
const frame = ref<HTMLIFrameElement>()
const pageCount = ref(1)
/** The ebook's text and the book's stylesheet; the reading app's own goes after it. */
const ebook = shallowRef<{
  lang: string
  title: string
  css: string
  body: string
  /** The style's body face, which the reading app keeps, as Apple Books and Kobo do. */
  font: string | null
  japanese?: 'horizontal' | 'vertical'
} | null>(null)
/** How far through the ebook the reader is, kept when the device, theme or book changes. */
let at = 0
let timer: ReturnType<typeof setTimeout> | null = null
let run = 0
/** The edition last laid out: a new one opens on chapter one. */
let edition = ''

/** Paper and ink for pages in the frames, read from the tokens (frames do not inherit them). */
function printColors() {
  const s = getComputedStyle(document.documentElement)
  return {
    paper: s.getPropertyValue('--print-paper').trim(),
    ink: s.getPropertyValue('--print-ink').trim(),
  }
}

/** The ebook's spine as one document's body, one section per file, with the book's CSS. */
function ebookParts(book: Book, images: BookImages, fonts: Map<string, FontFiles>) {
  const files = unzipSync(toEpub(book, pub.settings, { images, fonts }))
  // The frame cannot reach files inside the package: images come in as data.
  const urls = new Map([...images.values()].map((img) => [img.name, dataUrl(img)]))
  const opf = strFromU8(files['OEBPS/content.opf']!)
  const hrefs = new Map(
    [...opf.matchAll(/<item id="([^"]+)" href="([^"]+)"/g)].map((m) => [m[1]!, m[2]!]),
  )
  const spine = [...opf.matchAll(/<itemref idref="([^"]+)"(?! linear="no")/g)].map((m) =>
    hrefs.get(m[1]!)!,
  )
  // The style's fonts, as data, for the frame.
  const fontUrl = (name: string) => {
    const f = files[`OEBPS/fonts/${name}`]
    return fontDataUrl(f ? { data: f, format: /\.otf$/i.test(name) ? 'otf' : 'ttf' } : undefined)
  }
  /** The section a file holds, from its name ("text/004-chapter.xhtml"), for chapter one. */
  const sectionOf = (h: string) => book.sections[Number(/(\d+)-/.exec(h)?.[1] ?? 0) - 1]
  const firstBody = spine.findIndex((h) => sectionOf(h)?.role === 'body')
  const bodies = spine
    .map((h) => strFromU8(files[`OEBPS/${h}`]!))
    .map((x) => /<body[^>]*>([\s\S]*)<\/body>/.exec(x)?.[1] ?? '')
    .map((b) =>
      b
        .replace(/<nav epub:type="landmarks"[\s\S]*?<\/nav>/, '')
        .replace(/ epub:type="[^"]*"/g, '')
        .replace(/src="\.\.\/images\/([^"]+)"/g, (m, name: string) =>
          urls.has(name) ? `src="${urls.get(name)}"` : m,
        ),
    )
  const ja = book.meta.language.startsWith('ja')
  return {
    lang: book.meta.language,
    title: book.meta.title,
    css: strFromU8(files['OEBPS/style.css']!).replace(
      /url\(fonts\/([^)]+)\)/g,
      (_m, name: string) => `url(${fontUrl(name)})`,
    ),
    body: bodies
      .map(
        (b, i) =>
          `<section data-kind="${sectionOf(spine[i]!)?.kind ?? ''}"${i === firstBody ? ' id="chapter-one"' : ''}>${b}</section>`,
      )
      .join(''),
    // A Japanese book's faces are in its own style, already.
    font: book.design && !ja ? book.design.fonts.body : null,
    japanese: ja ? (book.vertical ? ('vertical' as const) : ('horizontal' as const)) : undefined,
  }
}

const device = computed(() => READER_DEVICES[ui.reader.device])
const screen = computed(() => device.value.themes[ui.reader.theme])
const ebookDoc = computed(() => {
  const e = ebook.value
  if (!e) return ''
  const r = ui.reader
  const own = e.font ? `\nbody { font-family: '${e.font.replace(/'/g, '')}', serif; }` : ''
  // Clicking a heading, a first line or the text picks it in the Design tab (4C).
  const pick = `\n[data-el] { cursor: pointer; } [data-el]:hover { outline: 1px dashed currentColor; outline-offset: 2px; }`
  return `<!doctype html><html lang="${e.lang}"><head><meta charset="utf-8"><style>${e.css}\n${readerCss(r.device, r.theme, r.size, e.japanese)}${own}${pub.tab === 'design' ? pick : ''}</style></head><body>${e.body}</body></html>`
})

/** Each device's case around the screen: bezels, the case's corners and the screen's. */
const CASES: Record<
  ReaderId,
  { side: number; top: number; bottom: number; radius: number; screen: number }
> = {
  'kindle-paperwhite': { side: 24, top: 24, bottom: 40, radius: 20, screen: 2 },
  'kindle-fire': { side: 26, top: 34, bottom: 34, radius: 26, screen: 4 },
  phone: { side: 11, top: 11, bottom: 11, radius: 48, screen: 38 },
  tablet: { side: 26, top: 26, bottom: 26, radius: 40, screen: 18 },
  'apple-books': { side: 11, top: 11, bottom: 11, radius: 54, screen: 44 },
}
/** The width and height the device can take beside the settings. */
const stage = ref<HTMLElement>()
const room = ref({ w: 340, h: 520 })
function measure() {
  const el = stage.value
  if (!el) return
  room.value = { w: el.clientWidth, h: Math.max(360, pageWindow().height - 250) }
}
const sizer = new ResizeObserver(measure)
watch(stage, (el, old) => {
  if (old) sizer.unobserve(old)
  if (el) {
    sizer.observe(el)
    measure()
  }
})
window.addEventListener('resize', measure)
/** The device drawn at its own size, then scaled down to fit. */
const fit = computed(() => {
  const d = device.value.screen
  const c = CASES[ui.reader.device]
  const w = d.width + c.side * 2
  const h = d.height + c.top + c.bottom
  return { w, h, k: Math.min(1, room.value.w / w, room.value.h / h), c }
})

async function render() {
  const v = workspace.vault
  if (!v) return
  const mine = ++run
  busy.value = true
  error.value = null
  try {
    // An alternate edition: the alternatives the settings prefer, as the export takes them.
    const prefer = pub.settings.alternatives?.trim()
    const texts = prefer ? await preferredTexts(v, prefer) : undefined
    if (mine !== run) return
    const input = await inLanguage({ ...pub.editionInput(), ...(texts ? { texts } : {}) })
    if (mine !== run) return
    const book = previewBook(editionBook(input))
    const where = editionSources(input)
    const f = pub.settings.format
    const images =
      f === 'md' || f === 'txt' ? new Map() : await readBookImages(book, where.fs, where.others)
    const fonts =
      f === 'epub' || f === 'pdf' || f === 'html'
        ? await bookFonts(book, where.fs, f, libraryFonts)
        : new Map<string, FontFiles>()
    if (mine !== run) return
    const opening = edition !== pub.editionId
    edition = pub.editionId
    if (f === 'pdf' && pub.settings.script) {
      // Industry pages, as the export lays them out: Courier Prime from the library.
      const courier = await libraryFonts(SCRIPT_FONT).catch(() => null)
      const out = await typstPages(
        toScriptTypst(book, { titlePage: pub.settings.front.title }),
        {},
        courier ? Object.values(courier).map((x) => x!.data) : [],
      )
      if (mine !== run) return
      pages.value = out
      page.value = Math.min(opening ? 0 : page.value, Math.max(0, out.length - 1))
    } else if (f === 'pdf') {
      const s = pub.settings
      const out = await typstPages(
        toTypst(book, s, estimatePages(v.words, s), images),
        typstFiles(images, book),
        fontBytes(fonts),
      )
      if (mine !== run) return
      pages.value = out
      // A new edition opens on chapter one, past the front matter (X3).
      if (opening) {
        const front = { ...book, sections: book.sections.filter((x) => x.role === 'front') }
        const n = front.sections.length
          ? (
              await typstPages(
                toTypst(front, s, 1, images),
                typstFiles(images, book),
                fontBytes(fonts),
              )
            ).length
          : 0
        if (mine !== run) return
        page.value = Math.min(n, Math.max(0, out.length - 1))
      } else page.value = Math.min(page.value, Math.max(0, out.length - 1))
    } else if (f === 'epub') {
      if (opening) at = -1
      ebook.value = ebookParts(book, images, fonts)
    } else if (f === 'md' || f === 'txt') {
      const text = f === 'md' ? toMarkdown(book, pub.settings) : toPlainText(book, pub.settings)
      const esc = text.replace(/&/g, '&amp;').replace(/</g, '&lt;')
      const c = printColors()
      doc.value = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:24px;font:13px/1.6 ui-monospace,monospace;white-space:pre-wrap;color:${c.ink};background:${c.paper}}</style></head><body>${esc}</body></html>`
    } else {
      const c = printColors()
      doc.value = toHtml(book, pub.settings, images, fonts).replace(
        '</style>',
        `body{color:${c.ink};background:${c.paper}}</style>`,
      )
      if (f === 'docx' && pub.settings.manuscript && !book.meta.language.startsWith('ja'))
        doc.value = doc.value.replace(
          '</style>',
          'body{font:16px/2 "Times New Roman",Times,serif;max-width:40em} p{text-indent:2.5em} p.first{text-indent:2.5em}</style>',
        )
    }
  } catch (e) {
    if (mine === run) error.value = String((e as Error).message ?? e)
  } finally {
    if (mine === run) busy.value = false
  }
}

watch(
  () => [pub.version, workspace.version, pub.settings.format, pub.editionId, pub.styles],
  () => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => void render(), 250)
  },
  { immediate: true },
)
onBeforeUnmount(() => {
  if (timer) clearTimeout(timer)
  run++
  sizer.disconnect()
  window.removeEventListener('resize', measure)
})

async function onFrameLoad() {
  const d = frame.value?.contentDocument
  if (!d || kind.value !== 'ebook') return
  await d.fonts?.ready
  // Vertical pages follow each other downwards in the frame.
  const down = ebook.value?.japanese === 'vertical'
  const w = down ? d.documentElement.clientHeight : d.documentElement.clientWidth
  pageCount.value = Math.max(
    1,
    Math.round((down ? d.body.scrollHeight : d.body.scrollWidth) / (w || 1)),
  )
  if (at < 0) {
    // A new edition opens on chapter one (X3).
    const one = d.getElementById('chapter-one')
    page.value = one
      ? Math.min(
          pageCount.value - 1,
          Math.floor((down ? one.offsetTop : one.offsetLeft) / (w || 1)),
        )
      : 0
  } else page.value = Math.min(pageCount.value - 1, Math.round(at * pageCount.value))
  turn(0)
  markElements(d)
}

/** What a click in the ebook picks in the Design tab (4C): headings, first lines, body, breaks. */
function markElements(d: Document) {
  const mark = (sel: string, el: ElementId) =>
    d.querySelectorAll(sel).forEach((n) => n.setAttribute('data-el', el))
  mark('section[data-kind="chapter"] p', 'body')
  mark('section[data-kind="chapter"] h1 .label', 'label')
  mark('section[data-kind="chapter"] h1 .title', 'title')
  mark('section[data-kind="part"] h1, section[data-kind="part"] h1 span', 'part')
  mark('p .sc, p .dropcap', 'opening')
  mark('.break', 'break')
  mark('blockquote, blockquote p', 'quote')
  mark('section[data-kind="chapter"] h2, section[data-kind="chapter"] h3', 'subhead')
  d.addEventListener('click', (ev) => {
    if (pub.tab !== 'design') return
    const hit = (ev.target as Element | null)?.closest?.('[data-el]')
    const el = hit?.getAttribute('data-el') as ElementId | null
    if (el) pub.element = el
  })
}
function turn(delta: number) {
  if (kind.value === 'print') {
    page.value = Math.max(0, Math.min(pages.value.length - 1, page.value + delta))
    return
  }
  const d = frame.value?.contentDocument
  if (!d) return
  page.value = Math.max(0, Math.min(pageCount.value - 1, page.value + delta))
  at = page.value / pageCount.value
  if (ebook.value?.japanese === 'vertical')
    d.body.scrollTop = page.value * d.documentElement.clientHeight
  else d.body.scrollLeft = page.value * d.documentElement.clientWidth
}
const total = computed(() => (kind.value === 'print' ? pages.value.length : pageCount.value))
/** Print shows two facing pages: a left page beside the right page that follows it. */
const spread = computed(() => {
  const i = page.value
  if (i === 0) return [null, pages.value[0] ?? null]
  const left = i % 2 === 1 ? i : i - 1
  return [pages.value[left] ?? null, pages.value[left + 1] ?? null]
})
</script>

<template>
  <section
    class="preview"
    :aria-label="t('publish.export.preview')"
    :aria-busy="busy"
    data-testid="preview"
  >
    <div class="bar">
      <span class="label">{{ t('publish.export.preview') }}</span>
      <span class="note">{{ t('publish.export.previewNote') }}</span>
      <span class="spacer" />
      <template v-if="kind !== 'page'">
        <button
          type="button"
          class="nav"
          :aria-label="t('publish.export.previous')"
          :disabled="page === 0"
          @click="turn(kind === 'print' ? -2 : -1)"
        >
          <ChevronLeft :size="16" aria-hidden="true" />
        </button>
        <span class="count mono-count" data-testid="preview-pages">{{
          t('publish.export.pageOf', { n: Math.min(page + 1, total), total })
        }}</span>
        <button
          type="button"
          class="nav"
          :aria-label="t('publish.export.next')"
          :disabled="page >= total - 1"
          @click="turn(kind === 'print' ? 2 : 1)"
        >
          <ChevronRight :size="16" aria-hidden="true" />
        </button>
      </template>
    </div>
    <p v-if="error" class="error" role="alert">{{ t('publish.export.previewError', { error }) }}</p>
    <div
      v-if="kind === 'print'"
      class="spread"
      :class="{ loading: busy && !pages.length, rtl: pub.settings.vertical }"
    >
      <!-- The SVG is Typst's own output for the writer's book, laid out in a worker. -->
      <!-- eslint-disable vue/no-v-html -->
      <div
        v-for="(p, i) in spread"
        :key="i"
        class="paper"
        :class="{ blank: !p }"
        :style="
          p
            ? { aspectRatio: `${p.width} / ${p.height}` }
            : { aspectRatio: `${pages[0]?.width ?? 2} / ${pages[0]?.height ?? 3}` }
        "
        v-html="p?.svg ?? ''"
      />
      <!-- eslint-enable vue/no-v-html -->
    </div>
    <template v-else-if="kind === 'ebook'">
      <div class="reader-bar">
        <ShiroSelect
          class="inline"
          :value="ui.reader.device"
          :aria-label="t('publish.export.device')"
          data-testid="reader-device"
          @change="ui.setReader({ device: $event as ReaderId })"
        >
          <option v-for="id in READERS" :key="id" :value="id">
            {{ t(`publish.export.devices.${id}`) }}
          </option>
        </ShiroSelect>
        <div
          class="shiro-segmented"
          role="radiogroup"
          :aria-label="t('publish.export.readingTheme')"
        >
          <button
            v-for="th in READER_THEMES"
            :key="th"
            type="button"
            role="radio"
            :aria-checked="ui.reader.theme === th"
            :class="{ on: ui.reader.theme === th }"
            @click="ui.setReader({ theme: th })"
          >
            {{ t(`publish.export.readingThemes.${th}`) }}
          </button>
        </div>
        <div class="shiro-segmented" role="radiogroup" :aria-label="t('publish.export.fontSize')">
          <button
            v-for="z in READER_SIZES"
            :key="z"
            type="button"
            role="radio"
            :aria-checked="ui.reader.size === z"
            :class="{ on: ui.reader.size === z }"
            @click="ui.setReader({ size: z })"
          >
            {{ t(`publish.export.readerSizes.${z}`) }}
          </button>
        </div>
      </div>
      <div ref="stage" class="stage">
        <div class="holder" :style="{ width: `${fit.w * fit.k}px`, height: `${fit.h * fit.k}px` }">
          <div
            class="device"
            :class="ui.reader.device"
            role="group"
            tabindex="0"
            :aria-label="t(`publish.export.devices.${ui.reader.device}`)"
            :title="t('publish.export.readerKeys')"
            :data-device="ui.reader.device"
            :style="{
              width: `${fit.w}px`,
              height: `${fit.h}px`,
              padding: `${fit.c.top}px ${fit.c.side}px ${fit.c.bottom}px`,
              borderRadius: `${fit.c.radius}px`,
              transform: `scale(${fit.k})`,
            }"
            @keydown.left.prevent="turn(-1)"
            @keydown.right.prevent="turn(1)"
          >
            <!-- The screen's colours are the device's reading theme, not Shiro's. -->
            <div
              class="screen"
              data-testid="reader-screen"
              :data-theme="ui.reader.theme"
              :style="{
                borderRadius: `${fit.c.screen}px`,
                background: screen.paper,
                color: screen.muted,
              }"
            >
              <!-- The camera island is black glass, as dark as the dark theme's screen. -->
              <span
                v-if="ui.reader.device === 'apple-books'"
                class="island"
                :style="{ background: device.themes.dark.paper }"
              />
              <div class="top" :style="{ height: `${device.bars.top}px` }">
                <span v-if="device.title && ebook" class="book">{{ ebook.title }}</span>
              </div>
              <iframe
                ref="frame"
                :srcdoc="ebookDoc"
                sandbox="allow-same-origin"
                :title="t('publish.export.preview')"
                :style="{ background: screen.paper }"
                @load="onFrameLoad"
              />
              <div
                class="bottom"
                :class="device.progress"
                :style="{ height: `${device.bars.bottom}px` }"
              >
                {{
                  t(
                    device.progress === 'page'
                      ? 'publish.export.pageOf'
                      : 'publish.export.readerPage',
                    { n: Math.min(page + 1, total), total },
                  )
                }}
              </div>
            </div>
          </div>
        </div>
      </div>
    </template>
    <div v-else class="page-frame">
      <iframe :srcdoc="doc" sandbox="allow-same-origin" :title="t('publish.export.preview')" />
    </div>
  </section>
</template>

<style scoped>
.preview {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
  height: 100%;
}
.bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 8px;
  font: var(--type-ui-body);
}
.bar > * {
  white-space: nowrap;
}
.label {
  font-weight: 500;
}
.note {
  color: var(--ink-muted);
}
.spacer {
  flex: 1;
}
.nav {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--ink);
}
.nav:hover:not(:disabled) {
  background: var(--hover);
}
.nav:disabled {
  opacity: 0.4;
}
.count {
  color: var(--ink-muted);
}
.error {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--danger);
}
.spread.rtl {
  /* Bound on the right: the page read first is the right one. */
  flex-direction: row-reverse;
}
.spread {
  flex: 1;
  display: flex;
  justify-content: center;
  align-items: flex-start;
  gap: 2px;
  padding: 16px;
  border-radius: var(--radius-lg);
  background: var(--desk);
  min-height: 300px;
}
.paper {
  flex: 0 1 300px;
  background: var(--print-paper);
  box-shadow: var(--shadow-card);
}
.paper.blank {
  background: transparent;
  box-shadow: none;
}
.paper :deep(svg) {
  display: block;
  width: 100%;
  height: auto;
}
.reader-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.stage {
  display: flex;
  justify-content: center;
  min-width: 0;
}
.holder {
  flex: none;
}
.device {
  box-sizing: border-box;
  transform-origin: top left;
  background: var(--ink);
  box-shadow: var(--shadow-card);
}
.device:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 4px;
}
.screen {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
  font: var(--type-ui-meta);
}
.top,
.bottom {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 24px;
  overflow: hidden;
  white-space: nowrap;
}
.top {
  align-items: flex-end;
}
.bottom.page {
  justify-content: flex-start;
}
.book {
  overflow: hidden;
  text-overflow: ellipsis;
}
.device.apple-books .top,
.device.phone .top {
  padding-bottom: 6px;
}
.island {
  position: absolute;
  top: 22px;
  left: 50%;
  width: 120px;
  height: 34px;
  margin-left: -60px;
  border-radius: var(--radius-pill);
}
.device.apple-books .screen {
  position: relative;
  font-weight: 500;
}
.device iframe {
  flex: 1;
  min-height: 0;
  width: 100%;
  border: 0;
}
.page-frame iframe {
  width: 100%;
  height: 100%;
  border: 0;
  border-radius: 8px;
  background: var(--print-paper);
}
.page-frame {
  flex: 1;
  min-height: 420px;
  border-radius: var(--radius-lg);
  overflow: hidden;
  box-shadow: var(--shadow-card);
}
</style>
