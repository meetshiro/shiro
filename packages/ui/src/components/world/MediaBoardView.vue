<script setup lang="ts">
import { useBesideAllowed } from '../../composables/phoneNav'
import DropSpot from '../base/DropSpot.vue'
import { fileExtension, isDocument, newMap, type MediaBoard, type MediaItem } from '@shiro/core'
import {
  AudioLines,
  BookPlus,
  Clapperboard,
  FileText,
  Map as MapIcon,
  Pin,
  Play,
  Star,
  Upload,
  X,
} from 'lucide-vue-next'
import { pdfDetails } from '../../pdf'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'
import { useMediaUrls } from '../../composables/useMediaUrl'
import { scanDrop, scanFiles, type DropScan } from '../../drop/scan'
import { useFileDrops } from '../../drop/useFileDrops'
import { useAiStore } from '../../stores/ai'
import { useBookmarksStore } from '../../stores/bookmarks'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'
import AutoText from './AutoText.vue'
import ClipCreate from './ClipCreate.vue'
import DocumentViewer from './DocumentViewer.vue'
import MapView from './MapView.vue'

// A Media board (board AppMedia): a 4-column grid with 168px rows; tiles span 1 or 2 cells, radius
// 12px, caption on a dark gradient; clips show a play badge and duration. Grid lays every tile out
// the same size.
const props = defineProps<{ board: MediaBoard }>()
const { t } = useI18n()
const workspace = useWorkspaceStore()
const backend = useBackend()
// A board that is a map opens as one (docs/analysis 19).
const layout = ref<'board' | 'grid' | 'map'>(props.board.map ? 'map' : 'board')
const layouts = computed(() =>
  props.board.map ? (['map', 'board', 'grid'] as const) : (['board', 'grid'] as const),
)
const paths = computed(() => props.board.items.map((i) => i.file))
const urls = useMediaUrls(() => workspace.world?.fs, paths)
const picker = ref<HTMLInputElement>()
const playing = ref<string | null>(null)
const ai = useAiStore()
const ui = useUiStore()
const status = ref('')
const drops = useFileDrops()
const bookmarks = useBookmarksStore()
const starred = computed(() => bookmarks.has({ kind: 'board', id: props.board.id }))
/** Keeps a file beside the text in Write: a PDF to quote from, a picture to describe. */
/** No pane beside the text on a phone. */
const paneOk = useBesideAllowed()
function pin(item: { id: string; caption: string }) {
  if (!workspace.currentId) return
  ui.pin(workspace.currentId, { kind: 'media', board: props.board.id, item: item.id })
  status.value = t('beside.pinned', { title: item.caption })
}
/**
 * A PDF or a document on the board becomes a Source that owns a copy of it; a PDF's details are
 * read from the file.
 */
async function makeSource(item: { file: string; caption: string; type: MediaItem['type'] }) {
  const w = workspace.world
  if (!w) return
  const data = await w.fs.readBytes(item.file)
  const d =
    item.type === 'pdf'
      ? await pdfDetails(data).catch(() => ({ pages: 0 }) as Awaited<ReturnType<typeof pdfDetails>>)
      : ({ pages: 0 } as Awaited<ReturnType<typeof pdfDetails>>)
  const csl = {
    ...(d.title ? { title: d.title } : {}),
    ...(d.author ? { author: [{ literal: d.author }] } : {}),
    ...(d.doi ? { DOI: d.doi } : {}),
  }
  const name = d.title ?? item.caption
  const e = await w.create('source', name, Object.keys(csl).length ? { csl } : {})
  await w.addMedia(e.id, item.file.slice(item.file.lastIndexOf('/') + 1), data)
  workspace.worldVersion++
  status.value = t('research.pdf.made', { name })
}
/** A document on the board, open in the document viewer. */
const reading = ref<string | null>(null)
const readingOpen = computed({
  get: () => reading.value !== null,
  set: (v: boolean) => {
    if (!v) reading.value = null
  },
})
/** A tile's file opens: a document to read, any other file in its own tab, or saved. */
async function openFile(item: MediaItem) {
  if (isDocument(item.file)) {
    reading.value = item.file
    return
  }
  const name = item.file.slice(item.file.lastIndexOf('/') + 1)
  // A phone's webview has no tabs and saves no download: the file goes to the share sheet.
  const fs = workspace.world?.fs
  if (backend.store && backend.saveFile && fs) {
    await backend.saveFile(name, await fs.readBytes(item.file))
    return
  }
  const url = urls.value[item.file]
  if (!url) return
  const a = document.createElement('a')
  a.href = url
  if (item.type === 'file') a.download = name
  else {
    a.target = '_blank'
    a.rel = 'noopener'
  }
  a.click()
}
/** The image a clip is being made from. */
const clipFrom = ref<string | null>(null)
const clipping = computed({
  get: () => clipFrom.value !== null,
  set: (v: boolean) => {
    if (!v) clipFrom.value = null
  },
})

const linked = computed(() =>
  props.board.links.length
    ? t('world.media.linked', { names: props.board.links.join(', ') })
    : t('world.media.notLinked'),
)
const duration = (s?: number) =>
  s === undefined ? '' : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`

/** Files dropped or picked: each a tile, a dropped folder's files too, after the limits. */
async function add(scan: DropScan) {
  const w = workspace.world
  if (!w) return
  const ok = await drops.admit(scan, props.board.name)
  if (!ok) return
  let b = props.board
  let unreadable = 0
  await drops.progress(props.board.name, ok.take.length, async (step, signal) => {
    for (const f of ok.take) {
      if (signal.aborted) break
      try {
        b = await w.addToBoard(b.id, f.name, await f.read())
      } catch {
        unreadable++
      }
      step()
    }
  })
  workspace.touchWorld()
  status.value = drops.leftOut({ scan, tooLarge: ok.tooLarge, unreadable })
}
function onDrop(e: DragEvent) {
  // Read now, in the drop itself: the browser forgets the files once the event is over.
  void scanDrop(e.dataTransfer).then(add)
}
function onPick(e: Event) {
  const input = e.target as HTMLInputElement
  const scan = scanFiles(input.files ?? [])
  input.value = ''
  void add(scan)
}
/** Use as a map: the image becomes the map's, its shape kept so distances read true. */
async function useAsMap(item: { file: string }) {
  const url = urls.value[item.file]
  let aspect: number | undefined
  if (url)
    aspect = await new Promise<number | undefined>((done) => {
      const img = new Image()
      img.onload = () =>
        done(
          img.naturalWidth && img.naturalHeight ? img.naturalHeight / img.naturalWidth : undefined,
        )
      img.onerror = () => done(undefined)
      img.src = url
    })
  const old = props.board.map
  const map = old
    ? { ...old, image: item.file, ...(aspect ? { aspect } : {}) }
    : newMap(item.file, aspect)
  await workspace.world?.saveBoard({ ...props.board, map })
  workspace.touchWorld()
  layout.value = 'map'
  status.value = t('world.maps.made', { caption: (item as { caption?: string }).caption ?? '' })
}
async function remove(id: string) {
  await workspace.world?.saveBoard({
    ...props.board,
    items: props.board.items.filter((i) => i.id !== id),
  })
  workspace.touchWorld()
}
async function rename(name: string) {
  if (!name.trim()) return
  await workspace.world?.saveBoard({ ...props.board, name: name.trim() })
  workspace.touchWorld()
}
async function setLinks(text: string) {
  const links = text
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  await workspace.world?.saveBoard({ ...props.board, links })
  workspace.touchWorld()
}
</script>

<template>
  <section class="board" :aria-label="board.name" @dragover.prevent @drop.prevent="onDrop">
    <DropSpot :label="t('world.drop.onEntry', { name: board.name })" class="board-drop" />
    <AutoText class="name" :model-value="board.name" :label="t('world.name')" @commit="rename" />
    <div class="bar">
      <p class="line">
        {{ t('world.media.items', { n: board.items.length }, board.items.length) }} · {{ linked }}
      </p>
      <button
        type="button"
        class="star"
        :class="{ on: starred }"
        :aria-label="t('bookmarks.add')"
        :aria-pressed="starred"
        :title="starred ? t('bookmarks.remove') : t('bookmarks.add')"
        data-testid="bookmark"
        @click="bookmarks.toggle({ kind: 'board', id: board.id })"
      >
        <Star
          :size="16"
          :stroke-width="1.8"
          :fill="starred ? 'currentColor' : 'none'"
          aria-hidden="true"
        />
      </button>
      <button type="button" class="upload" @click="picker?.click()">
        <Upload :size="14" :stroke-width="1.8" aria-hidden="true" />{{ t('world.media.upload') }}
      </button>
      <div class="shiro-segmented" role="radiogroup" :aria-label="t('world.media.layout')">
        <button
          v-for="l in layouts"
          :key="l"
          type="button"
          role="radio"
          :aria-checked="layout === l"
          :class="{ on: layout === l }"
          :data-testid="`media-layout-${l}`"
          @click="layout = l"
        >
          {{ t(`world.media.${l}`) }}
        </button>
      </div>
    </div>
    <MapView v-if="layout === 'map' && board.map" :board="board" />
    <p v-else-if="!board.items.length" class="empty">{{ t('world.media.empty') }}</p>
    <ul v-else class="grid" :class="layout">
      <li
        v-for="item in board.items"
        :key="item.id"
        class="tile"
        :style="
          layout === 'board'
            ? { gridColumn: `span ${item.w ?? 1}`, gridRow: `span ${item.h ?? 1}` }
            : {}
        "
      >
        <video
          v-if="item.type === 'video' && playing === item.id && !item.file.endsWith('.svg')"
          :src="urls[item.file]"
          controls
          autoplay
        />
        <img
          v-else-if="urls[item.file] && (item.type === 'image' || item.type === 'video')"
          :src="urls[item.file]"
          alt=""
        />
        <button
          v-else-if="item.type !== 'image' && item.type !== 'video'"
          type="button"
          class="open"
          :aria-label="t('world.media.open', { caption: item.caption })"
          data-testid="media-open-file"
          @click="openFile(item)"
        >
          <AudioLines
            v-if="item.type === 'audio'"
            :size="28"
            :stroke-width="1.4"
            aria-hidden="true"
          />
          <FileText v-else :size="28" :stroke-width="1.4" aria-hidden="true" />
          <small>{{ fileExtension(item.file).toUpperCase() }}</small>
        </button>
        <span v-if="item.type === 'video'" class="badge">
          <button
            type="button"
            class="play"
            :aria-label="t('world.media.play', { caption: item.caption })"
            @click="playing = item.id"
          >
            <Play :size="14" :stroke-width="1.8" aria-hidden="true" />
          </button>
          <span class="mono-count">{{ duration(item.duration) }}</span>
        </span>
        <span class="cap">{{ item.caption }}</span>
        <button
          v-if="item.type === 'image'"
          type="button"
          class="x as-map"
          :aria-label="t('world.maps.use', { caption: item.caption })"
          :title="t('world.maps.useShort')"
          @click="useAsMap(item)"
        >
          <MapIcon :size="14" :stroke-width="1.8" aria-hidden="true" />
        </button>
        <button
          v-if="item.type === 'image' && !ai.toolsOff"
          type="button"
          class="x clip"
          :aria-label="t('world.media.clip', { caption: item.caption })"
          :title="t('clips.title')"
          @click="clipFrom = item.file"
        >
          <Clapperboard :size="14" :stroke-width="1.8" aria-hidden="true" />
        </button>
        <button
          v-if="
            (item.type === 'pdf' || isDocument(item.file)) && workspace.world?.root === 'Research'
          "
          type="button"
          class="x make"
          :aria-label="`${t('research.pdf.makeSource')}: ${item.caption}`"
          :title="t('research.pdf.makeSource')"
          data-testid="media-make-source"
          @click="makeSource(item)"
        >
          <BookPlus :size="14" :stroke-width="1.8" aria-hidden="true" />
        </button>
        <button
          v-if="paneOk"
          type="button"
          class="x pin"
          :aria-label="t('beside.pinItem', { caption: item.caption })"
          :title="t('beside.pinInWrite')"
          @click="pin(item)"
        >
          <Pin :size="14" :stroke-width="1.8" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="x"
          :aria-label="t('world.media.remove', { caption: item.caption })"
          @click="remove(item.id)"
        >
          <X :size="14" :stroke-width="1.8" aria-hidden="true" />
        </button>
      </li>
    </ul>
    <p v-if="status" class="status" role="status">{{ status }}</p>
    <label class="links">
      <span>{{ t('world.media.links') }}</span>
      <AutoText
        :model-value="board.links.join(', ')"
        :label="t('world.media.links')"
        :placeholder="t('world.aliasesHint')"
        @commit="setLinks"
      />
    </label>
    <input
      ref="picker"
      type="file"
      multiple
      hidden
      data-testid="media-board-file"
      @change="onPick"
    />
    <ClipCreate v-model:open="clipping" :image="clipFrom ?? undefined" :board-id="board.id" />
    <DocumentViewer v-model:open="readingOpen" :path="reading" />
  </section>
</template>

<style scoped>
.board-drop {
  inset: -12px;
  border-radius: var(--radius-lg);
}
.board {
  width: 100%;
  max-width: 668px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.name {
  font: var(--type-display);
}
.bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.line {
  flex: 1;
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink);
}
.upload {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-right: 12px;
  border: 0;
  padding: 4px 10px;
  border-radius: var(--radius-md);
  background: transparent;
  font: var(--type-ui-body);
  font-weight: 500;
  color: var(--ink);
}
.upload:hover {
  background: var(--hover);
}
.star {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  margin-right: 4px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
}
.star:hover {
  background: var(--hover);
  color: var(--ink);
}
.star.on {
  color: var(--vermilion);
}
.empty {
  padding: 40px 0;
  color: var(--ink-muted);
}
.grid {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  grid-auto-rows: 168px;
  grid-auto-flow: dense;
  gap: 12px;
}
.tile {
  position: relative;
  border-radius: 12px;
  overflow: hidden;
  background: var(--paper-sunken);
}
.tile img,
.tile video {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
/* A file with no picture to show (a document, a PDF, a recording): its type, opening it. */
.open {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 0 0 32px;
  border: 0;
  background: transparent;
  color: var(--ink-muted);
}
.open:hover {
  background: var(--hover);
  color: var(--ink);
}
.open small {
  font: 500 10px/1 var(--font-sans);
  letter-spacing: 0.04em;
}
.cap {
  position: absolute;
  inset: auto 0 0;
  padding: 24px 12px 10px;
  background: linear-gradient(to top, color-mix(in srgb, var(--ink) 70%, transparent), transparent);
  font: var(--type-ui-body);
  font-weight: 500;
  color: var(--on-ink);
}
.badge {
  position: absolute;
  top: 10px;
  left: 10px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px 3px 4px;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--ink) 70%, transparent);
  color: var(--on-ink);
}
.play {
  display: inline-flex;
  border: 0;
  padding: 2px;
  background: transparent;
  color: inherit;
}
.x {
  position: absolute;
  top: 8px;
  right: 8px;
  display: inline-flex;
  opacity: 0;
  padding: 4px;
  border: 0;
  border-radius: 50%;
  background: color-mix(in srgb, var(--ink) 60%, transparent);
  color: var(--on-ink);
}
.x.clip,
.x.make {
  right: 36px;
}
.x.as-map {
  right: 64px;
}
.x.pin {
  left: 8px;
  right: auto;
}
.status {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.tile:hover .x,
.tile:focus-within .x {
  opacity: 1;
}
.links {
  display: grid;
  grid-template-columns: 144px 1fr;
  gap: 16px;
  align-items: baseline;
  font: var(--type-ui-body);
}
.links span {
  color: var(--ink-muted);
}
</style>
