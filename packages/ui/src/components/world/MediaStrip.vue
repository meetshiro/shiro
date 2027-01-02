<script setup lang="ts">
import {
  coverAt,
  coverImage,
  fileExtension,
  isDocument,
  mainImage,
  mediaType,
  type Entry,
} from '@shiro/core'
import {
  AudioLines,
  FileText,
  ImagePlus,
  ImageUp,
  LoaderCircle,
  Maximize2,
  Minimize2,
  Move,
  PanelTop,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useMediaUrls } from '../../composables/useMediaUrl'
import { dragTakes, fileDrag, takesImage } from '../../drop/fileDrag'
import { useWorld } from '../../composables/useWorld'
import { useAiStore } from '../../stores/ai'
import { useWorkspaceStore } from '../../stores/workspace'
import AiButton from '../base/AiButton.vue'
import AiMark from '../base/AiMark.vue'
import DropSpot from '../base/DropSpot.vue'
import MenuRow from '../menu/MenuRow.vue'
import ClipCreate from './ClipCreate.vue'
import CoverAddButton from './CoverAddButton.vue'
import CoverMenuItems from './CoverMenuItems.vue'
import DocumentViewer from './DocumentViewer.vue'
import ImageCreate from './ImageCreate.vue'
import ImageViewer from './ImageViewer.vue'

// An entry's media. With no main image, a small round slot beside the name whose menu uploads a file
// or creates an image with Shiro. Once there is an image, it is the main one: a 128 × 160 portrait
// beside the name, or the whole image above it, uncropped, as wide as the page (short enough for
// the name to show under it). An entry made from an image file (named after it) shows it whole; a
// button on the image switches, kept as `image_view` in the entry's file. Every other file is a 52px tile: a
// picture, the first frame of a clip, or the type of a recording, a PDF or a document. A document
// Shiro reads (Word, OpenDocument, RTF, Markdown, text) opens in the document viewer, a file it
// does not is saved, and the rest open in their own tab. Files dragged onto the page are taken by
// the entry page, as its files; an image dropped on the slot or the main image becomes the main one
// (`portrait`), the one before staying among the files. Images dropped on the page of an entry with
// no main image stay files (`image_view: none`): an image tile's button makes one the main image.
// Remove (on the main image, and on each tile) takes the file off the entry only:
// the file stays in the project, and a line offers Undo. While files picked with Upload are coming
// in, the slot turns and each one waits as a turning tile, so the writer sees it start.
//
// A cover (docs/world/pictures.md, "Cover"), as on a profile: a wide picture across the top, the
// portrait under its lower edge, round for a character, the name beside it. One of the entry's
// files (`cover_image`), shown from the part the writer moved it to (`cover_y`, Reposition); an
// image dropped on it becomes the cover. Add a cover, under the name, shows while the page's head
// is pointed at, and on a touch screen.
const props = defineProps<{
  entry: Entry
  /** A locked entry: its files are shown, none added. */
  locked?: boolean
  /** Files picked with Upload still on their way into the entry. */
  adding?: number
}>()
/**
 * `add`: files picked with Upload, `portrait` when picked on the slot, `cover` for the cover.
 * `portrait` and `cover`: a drop on one of them.
 */
const emit = defineEmits<{
  add: [files: File[], as?: 'portrait' | 'cover']
  portrait: [e: DragEvent]
  cover: [e: DragEvent]
}>()
const { t } = useI18n()
const workspace = useWorkspaceStore()
const paths = computed(() => props.entry.media)
const urls = useMediaUrls(() => workspace.world?.fs, paths)
const picker = ref<HTMLInputElement>()
const creating = ref(false)
const clipping = ref(false)
const still = computed(() => mainImage(props.entry))
const cover = computed(() => coverImage(props.entry))
const others = computed(() =>
  props.entry.media.filter((p) => p !== still.value && p !== cover.value),
)
/** A character's portrait is round, as a face on a profile. */
const round = computed(() => props.entry.kind === 'character')
/** No main image: the round slot stands in for it. */
const empty = computed(() => !still.value)
const hasFiles = computed(() => !!props.entry.media.length)
/** Make a portrait, a place picture or a picture, by what the entry is. */
const makeLabel = computed(() =>
  props.entry.kind === 'character'
    ? t('ideas.portrait.ask')
    : props.entry.kind === 'place'
      ? t('ideas.portrait.place')
      : t('ideas.portrait.other'),
)
/** Kinds that are text, or pictures already, offer no picture to make. */
const shelf = computed(() =>
  ['source', 'claim', 'picture', 'language', 'calendar'].includes(props.entry.kind as string),
)
const ai = useAiStore()
const fileName = (p: string) => p.slice(p.lastIndexOf('/') + 1)
const w = useWorld()
/** The image whole: as the writer set it, or by default when the entry is named after the file. */
const full = computed(() => {
  if (!still.value) return false
  const view = props.entry.data.image_view
  if (view === 'full' || view === 'portrait') return view === 'full'
  // A second file of the same name is kept as "IMG_0798 2.jpeg".
  const stem = fileName(still.value)
    .replace(/\.[^.]+$/, '')
    .replace(/ \d+$/, '')
  return stem.toLowerCase() === props.entry.name.trim().toLowerCase()
})
const toggleFull = () =>
  void w.update(props.entry.id, { image_view: full.value ? 'portrait' : 'full' })

// A file dragged on the slot or the main image: an image becomes the main one. Anything else is
// refused there, the page around it taking it instead.
const portraitLabel = computed(() =>
  t(props.entry.kind === 'character' ? 'world.drop.portrait' : 'world.drop.picture', {
    name: props.entry.name,
  }),
)
const portraitRefused = computed(() =>
  fileDrag.active && !dragTakes(takesImage) ? t('world.drop.onlyImage') : null,
)
const carriesFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files')
function portraitOver(e: DragEvent) {
  if (props.locked || !carriesFiles(e) || portraitRefused.value) return
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
}
function portraitDrop(e: DragEvent) {
  if (props.locked || !carriesFiles(e) || portraitRefused.value) return
  e.preventDefault()
  emit('portrait', e)
}
const makeMainLabel = computed(() =>
  t(props.entry.kind === 'character' ? 'world.media.makePortrait' : 'world.media.makeMain'),
)

// A click on an image opens the viewer (docs/world/pictures.md), stepping through the entry's images.
const images = computed(() =>
  props.entry.media
    .filter((p) => mediaType(p) === 'image')
    .map((p) => ({ path: p, name: props.entry.name })),
)
const viewing = ref(false)
const viewIndex = ref(0)
function view(p: string) {
  viewIndex.value = Math.max(
    0,
    images.value.findIndex((i) => i.path === p),
  )
  viewing.value = true
}
// A document (Word, OpenDocument, RTF, Markdown, text) opens in the document viewer.
const reading = ref<string | null>(null)
const readingOpen = computed({
  get: () => reading.value !== null,
  set: (v: boolean) => {
    if (!v) reading.value = null
  },
})
function openFile(p: string, e: MouseEvent) {
  if (mediaType(p) === 'image') view(p)
  else if (isDocument(p)) reading.value = p
  else return
  e.preventDefault()
}

// What was just taken off the entry, and where it sat, for Undo. Never deleted from disk here.
// The cover keeps where it was moved to, for Undo to show it as it was.
const removed = ref<{ path: string; at: number; cover?: { y: unknown } } | null>(null)
async function remove(p: string) {
  const at = props.entry.media.indexOf(p)
  if (at < 0 || props.locked) return
  const wasCover = p === cover.value
  await w.update(props.entry.id, {
    media: props.entry.media.filter((m) => m !== p),
    ...(wasCover ? { cover_image: undefined, cover_y: undefined } : {}),
  })
  removed.value = { path: p, at, ...(wasCover ? { cover: { y: props.entry.data.cover_y } } : {}) }
}
async function undoRemove() {
  const r = removed.value
  if (!r) return
  removed.value = null
  if (props.entry.media.includes(r.path)) return
  const media = [...props.entry.media]
  media.splice(Math.min(r.at, media.length), 0, r.path)
  await w.update(props.entry.id, {
    media,
    ...(r.cover ? { cover_image: r.path, cover_y: r.cover.y } : {}),
  })
}
// Another entry on the same page forgets what was removed from the last one.
watch(
  () => props.entry.id,
  () => {
    removed.value = null
    moving.value = null
  },
)

// Upload on the slot picks the main image, on the cover's menu the cover; on the gallery's +, more
// files.
const pickingAs = ref<'portrait' | 'cover' | undefined>()
function pick(as?: 'portrait' | 'cover') {
  pickingAs.value = as
  picker.value?.click()
}
function onPick(e: Event) {
  const input = e.target as HTMLInputElement
  const files = [...(input.files ?? [])]
  input.value = ''
  emit('add', files, pickingAs.value)
}

// ---------------------------------------------------------------- cover

/** Make a cover with Shiro: the picture dialog, wide. */
const makingCover = ref(false)
/** The entry's images that can become its cover: not the cover itself, nor its portrait. */
const coverChoices = computed(() =>
  props.entry.media
    .filter((p) => mediaType(p) === 'image' && p !== cover.value && p !== still.value)
    .map((p) => ({ path: p, url: urls.value[p] })),
)
/** Make a portrait, under the name of an entry with none yet. */
const makeRow = computed(() => empty.value && !props.locked && !shelf.value && !props.adding)
/** Kinds that offer a cover: those that offer a picture. */
const offersCover = computed(() => !props.locked && !shelf.value)
const coverLabel = computed(() => t('world.drop.cover', { name: props.entry.name }))
function coverOver(e: DragEvent) {
  if (moving.value !== null) return
  portraitOver(e)
}
function coverDrop(e: DragEvent) {
  if (props.locked || moving.value !== null || !carriesFiles(e) || portraitRefused.value) return
  e.preventDefault()
  emit('cover', e)
}

// Reposition: the cover is dragged up or down (or moved with the arrow keys) until the part that
// should show does, then Done keeps it and Cancel, or Escape, puts it back.
const coverEl = ref<HTMLElement>()
const coverImg = ref<HTMLImageElement>()
const y = computed(() => moving.value ?? coverAt(props.entry))
const moving = ref<number | null>(null)
let drag: { from: number; y: number; span: number } | null = null
async function startMove() {
  moving.value = coverAt(props.entry)
  await nextTick()
  coverEl.value?.focus()
}
function endMove(keep: boolean) {
  const at = moving.value
  moving.value = null
  drag = null
  if (keep && at !== null && at !== coverAt(props.entry)) void w.moveCover(props.entry.id, at)
}
/** How far the picture can travel, in pixels: what the frame hides of its height. */
function travel() {
  const img = coverImg.value
  const box = coverEl.value
  if (!img?.naturalWidth || !box) return 0
  const shown = (box.clientWidth / img.naturalWidth) * img.naturalHeight
  return Math.max(0, shown - box.clientHeight)
}
function moveDown(e: PointerEvent) {
  if (moving.value === null || e.button !== 0) return
  e.preventDefault()
  ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
  drag = { from: e.clientY, y: moving.value, span: travel() }
}
function moveDrag(e: PointerEvent) {
  if (!drag || moving.value === null) return
  // Dragging the picture down shows more of its top: the part shown moves up.
  const dy = e.clientY - drag.from
  const step = drag.span ? (dy / drag.span) * 100 : 0
  moving.value = Math.min(100, Math.max(0, Math.round(drag.y - step)))
}
function moveUp() {
  drag = null
}
function moveKey(e: KeyboardEvent) {
  if (moving.value === null) return
  // The keys move the picture as a drag does: up shows more of its foot.
  const by = e.shiftKey ? 10 : 2
  const to: Record<string, number> = {
    ArrowUp: moving.value + by,
    ArrowDown: moving.value - by,
    Home: 0,
    End: 100,
  }
  if (e.key in to) {
    e.preventDefault()
    moving.value = Math.min(100, Math.max(0, to[e.key]!))
  } else if (e.key === 'Enter') {
    e.preventDefault()
    endMove(true)
  } else if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    endMove(false)
  }
}
</script>

<template>
  <div
    class="strip"
    :class="{
      empty,
      full,
      round,
      covered: !!cover,
      bare: empty && locked,
      dragging: fileDrag.active,
    }"
  >
    <div
      v-if="cover"
      ref="coverEl"
      class="cover"
      :class="{ moving: moving !== null }"
      data-cover
      data-testid="entry-cover"
      :tabindex="moving !== null ? 0 : undefined"
      :role="moving !== null ? 'slider' : undefined"
      :aria-label="moving !== null ? t('world.media.reposition') : undefined"
      :aria-orientation="moving !== null ? 'vertical' : undefined"
      :aria-valuemin="moving !== null ? 0 : undefined"
      :aria-valuemax="moving !== null ? 100 : undefined"
      :aria-valuenow="moving ?? undefined"
      @dragover="coverOver"
      @drop="coverDrop"
      @pointerdown="moveDown"
      @pointermove="moveDrag"
      @pointerup="moveUp"
      @pointercancel="moveUp"
      @keydown="moveKey"
    >
      <DropSpot
        v-if="!locked && moving === null"
        tip="below"
        tip-always
        :label="coverLabel"
        :refuse="portraitRefused"
        data-testid="cover-drop"
      />
      <img
        v-if="urls[cover]"
        ref="coverImg"
        :src="urls[cover]"
        :alt="t('world.media.cover', { name: entry.name })"
        :class="{ zoomable: moving === null }"
        :style="{ objectPosition: `50% ${y}%` }"
        draggable="false"
        :data-file="cover"
        data-testid="entry-cover-image"
        @click="moving === null && view(cover)"
      />
      <p v-if="moving !== null" class="cover-hint" aria-hidden="true">
        <Move :size="14" :stroke-width="1.8" />{{ t('world.media.repositionHint') }}
      </p>
      <div v-if="!locked" class="cover-tools" @pointerdown.stop>
        <template v-if="moving !== null">
          <button type="button" class="chip" data-testid="cover-cancel" @click="endMove(false)">
            {{ t('scene.cancel') }}
          </button>
          <button type="button" class="chip strong" data-testid="cover-done" @click="endMove(true)">
            {{ t('world.media.repositionDone') }}
          </button>
        </template>
        <template v-else>
          <DropdownMenuRoot>
            <DropdownMenuTrigger class="chip" data-testid="cover-change">
              <PanelTop :size="14" :stroke-width="1.8" aria-hidden="true" />{{
                t('world.media.changeCover')
              }}
            </DropdownMenuTrigger>
            <DropdownMenuPortal>
              <DropdownMenuContent class="shiro-menu" align="end" :side-offset="4">
                <CoverMenuItems
                  :images="coverChoices"
                  @upload="pick('cover')"
                  @make="makingCover = true"
                  @pick="(p) => w.makeCover(entry.id, p)"
                />
              </DropdownMenuContent>
            </DropdownMenuPortal>
          </DropdownMenuRoot>
          <button type="button" class="chip" data-testid="cover-reposition" @click="startMove">
            <Move :size="14" :stroke-width="1.8" aria-hidden="true" />{{
              t('world.media.reposition')
            }}
          </button>
          <button
            type="button"
            class="chip icon"
            :aria-label="t('world.media.removeCover')"
            :title="t('world.media.removeCover')"
            data-testid="cover-remove"
            @click="remove(cover)"
          >
            <Trash2 :size="14" :stroke-width="1.8" aria-hidden="true" />
          </button>
        </template>
      </div>
    </div>
    <DropdownMenuRoot v-if="empty && !locked">
      <DropdownMenuTrigger
        class="slot shiro-image-slot shiro-image-empty round"
        data-portrait
        :aria-label="adding ? t('world.media.adding', { n: adding }, adding) : t('world.media.add')"
        :title="adding ? t('world.media.adding', { n: adding }, adding) : t('world.media.add')"
        :aria-busy="adding ? true : undefined"
        :disabled="!!adding"
        data-testid="media-slot"
        @dragover="portraitOver"
        @drop="portraitDrop"
      >
        <LoaderCircle
          v-if="adding"
          class="mark turning"
          :size="20"
          :stroke-width="1.5"
          aria-hidden="true"
          data-testid="media-adding"
        />
        <ImagePlus v-else class="mark" :size="20" :stroke-width="1.5" aria-hidden="true" />
        <DropSpot
          compact
          round
          tip="below"
          tip-always
          :label="portraitLabel"
          :refuse="portraitRefused"
          data-testid="portrait-drop"
        />
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent class="shiro-menu" align="start" :side-offset="4">
          <MenuRow :icon="Upload" :label="t('world.media.upload')" @select="pick('portrait')" />
          <MenuRow
            v-if="!ai.toolsOff"
            :icon="AiMark"
            :label="t('world.media.create')"
            @select="creating = true"
          />
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </DropdownMenuRoot>
    <div
      v-else-if="still"
      class="main"
      data-testid="media-main"
      :data-portrait="locked ? undefined : ''"
      @dragover="portraitOver"
      @drop="portraitDrop"
    >
      <DropSpot
        v-if="!locked"
        :compact="!full"
        tip="below"
        tip-always
        :label="portraitLabel"
        :refuse="portraitRefused"
        data-testid="portrait-drop"
      />
      <img
        v-if="urls[still]"
        :src="urls[still]"
        :alt="t('world.media.main', { name: entry.name })"
        class="zoomable"
        data-testid="media-main-image"
        @click="view(still)"
      />
      <span class="tools">
        <button
          type="button"
          class="view tap-tall"
          :aria-label="full ? t('world.media.portrait') : t('world.media.full')"
          :title="full ? t('world.media.portrait') : t('world.media.full')"
          data-testid="media-view"
          @click="toggleFull"
        >
          <Minimize2 v-if="full" :size="14" :stroke-width="1.8" aria-hidden="true" />
          <Maximize2 v-else :size="14" :stroke-width="1.8" aria-hidden="true" />
        </button>
        <button
          v-if="!locked"
          type="button"
          class="view remove tap-tall"
          :aria-label="t('world.media.removeMain')"
          :title="t('world.media.removeMain')"
          data-testid="media-remove"
          @click="remove(still)"
        >
          <Trash2 :size="14" :stroke-width="1.8" aria-hidden="true" />
        </button>
      </span>
    </div>
    <slot />
    <!-- The one thing a new entry most often lacks, offered in words under its name, and beside it
         Add a cover while the page's head is pointed at. With a picture, Add a cover follows the
         files instead, so it takes no row of its own. -->
    <div v-if="makeRow" class="make">
      <AiButton small variant="quiet" data-testid="make-picture" @click="creating = true">
        {{ makeLabel }}
      </AiButton>
      <CoverAddButton
        v-if="offersCover && !cover"
        :images="coverChoices"
        @upload="pick('cover')"
        @make="makingCover = true"
        @pick="(p) => w.makeCover(entry.id, p)"
      />
    </div>
    <div v-if="hasFiles" class="gallery">
      <DropdownMenuRoot v-if="!locked">
        <DropdownMenuTrigger
          class="thumb add"
          :aria-label="t('world.media.add')"
          :title="t('world.media.add')"
        >
          <Plus :size="16" :stroke-width="1.8" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent class="shiro-menu" align="start" :side-offset="4">
            <MenuRow :icon="Upload" :label="t('world.media.upload')" @select="pick()" />
            <MenuRow
              v-if="!ai.toolsOff"
              :icon="AiMark"
              :label="t('world.media.create')"
              @select="creating = true"
            />
            <MenuRow
              v-if="!ai.toolsOff && still"
              :icon="AiMark"
              :label="t('clips.title')"
              @select="clipping = true"
            />
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </DropdownMenuRoot>
      <span v-for="p in others" :key="p" class="tile">
        <a
          :href="urls[p]"
          target="_blank"
          rel="noopener"
          class="thumb"
          :title="fileName(p)"
          :aria-label="fileName(p)"
          :download="mediaType(p) === 'file' && !isDocument(p) ? fileName(p) : undefined"
          data-testid="media-file"
          @click="openFile(p, $event)"
        >
          <img v-if="mediaType(p) === 'image'" :src="urls[p]" alt="" />
          <video
            v-else-if="mediaType(p) === 'video'"
            :src="urls[p]"
            muted
            preload="metadata"
            aria-hidden="true"
          />
          <span v-else class="file">
            <AudioLines v-if="mediaType(p) === 'audio'" :size="16" aria-hidden="true" />
            <FileText v-else :size="16" aria-hidden="true" />
            <small>{{ fileExtension(p).toUpperCase().slice(0, 4) }}</small>
          </span>
        </a>
        <button
          v-if="!locked && mediaType(p) === 'image'"
          type="button"
          class="make-main"
          :aria-label="makeMainLabel"
          :title="makeMainLabel"
          data-testid="media-make-main"
          @click="w.makeMain(entry.id, p)"
        >
          <ImageUp :size="12" :stroke-width="2" aria-hidden="true" />
        </button>
        <button
          v-if="!locked"
          type="button"
          class="unlink"
          :aria-label="t('world.media.remove', { caption: fileName(p) })"
          :title="t('world.media.remove', { caption: fileName(p) })"
          data-testid="media-file-remove"
          @click="remove(p)"
        >
          <X :size="12" :stroke-width="2" aria-hidden="true" />
        </button>
      </span>
      <span
        v-for="i in adding ?? 0"
        :key="`adding-${i}`"
        class="thumb pending"
        :role="i === 1 ? 'status' : undefined"
        :aria-label="i === 1 ? t('world.media.adding', { n: adding }, adding ?? 0) : undefined"
        :aria-hidden="i === 1 ? undefined : 'true'"
        data-testid="media-adding"
      >
        <LoaderCircle class="turning" :size="16" :stroke-width="1.8" aria-hidden="true" />
      </span>
      <CoverAddButton
        v-if="offersCover && !cover && !makeRow"
        :images="coverChoices"
        @upload="pick('cover')"
        @make="makingCover = true"
        @pick="(p) => w.makeCover(entry.id, p)"
      />
    </div>
    <p v-if="removed" class="removed" role="status" data-testid="media-removed">
      {{ t('world.media.removed', { name: fileName(removed.path) }) }}
      <button type="button" class="link" data-testid="media-undo" @click="undoRemove">
        {{ t('world.media.undo') }}
      </button>
    </p>
    <input
      ref="picker"
      type="file"
      multiple
      hidden
      data-testid="media-file-input"
      @change="onPick"
    />
    <ImageCreate v-model:open="creating" :entry="entry" />
    <ImageCreate v-model:open="makingCover" :entry="entry" cover />
    <ImageViewer v-model:open="viewing" v-model:index="viewIndex" :items="images" />
    <DocumentViewer v-model:open="readingOpen" :path="reading" />
    <ClipCreate v-model:open="clipping" :image="still" :entry-id="entry.id" />
  </div>
</template>

<style scoped>
.strip {
  display: grid;
  grid-template-columns: 128px 1fr;
  grid-template-rows: auto auto auto auto 1fr;
  column-gap: 24px;
}
/* With no image yet, a small round slot beside the name. */
.strip.empty {
  grid-template-columns: 56px 1fr;
  grid-template-rows: auto;
  align-items: center;
  column-gap: 20px;
}
/* Under the name, in the second column. Hidden while a file is dragged: the portrait's drop label
   takes its place under the slot. */
.make {
  grid-column: 2;
  justify-self: start;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  margin-top: 6px;
}
/* Add a cover (CoverAddButton) shows while the page's head is pointed at. */
.strip:hover {
  --add-cover-shown: 1;
}
.dragging > .make {
  visibility: hidden;
}
/* Locked with nothing yet: no slot to add to, the name alone. */
.strip.bare {
  grid-template-columns: 1fr;
}
/* Files but no main image: the slot beside the name, the files under it. */
.strip.empty > .gallery,
.strip.empty > .removed {
  grid-column: 2;
}
.strip.bare > .gallery,
.strip.bare > .removed {
  grid-column: 1;
}
/* Drawn as every image with a placeholder is (.shiro-image-slot), round. */
.slot {
  width: 56px;
  height: 56px;
  padding: 0;
  --image-slot-inset: 4px;
}
.slot .mark {
  margin: 0;
}
.main {
  position: relative;
  grid-row: 1 / span 5;
  width: 128px;
  height: 160px;
  border-radius: var(--radius-lg);
  overflow: hidden;
  background: var(--paper-sunken);
}
/* A character's portrait: round, as the face on a profile. */
.round:not(.full) .main {
  height: 128px;
  border-radius: 50%;
}
/* On a round portrait the buttons sit side by side at its foot, inside the circle. */
.round:not(.full) .tools {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 10px;
  display: flex;
  justify-content: center;
  gap: 4px;
}
.round:not(.full) .tools .view {
  position: static;
}

/* The cover: across the page, the portrait over its lower edge, the name beside the portrait. */
.cover {
  position: relative;
  grid-column: 1 / -1;
  grid-row: 1;
  aspect-ratio: 3 / 1;
  min-height: 140px;
  max-height: 240px;
  width: 100%;
  margin-bottom: 14px;
  border-radius: var(--radius-lg);
  overflow: hidden;
  background: var(--paper-sunken);
}
.cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
  user-select: none;
  -webkit-user-drag: none;
}
.cover img.zoomable {
  cursor: zoom-in;
}
.cover.moving {
  cursor: grab;
  touch-action: none;
}
.cover.moving:active {
  cursor: grabbing;
}
.cover.moving:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.covered .main {
  grid-row: 2 / span 5;
  /* Half over the cover, ringed in the page's colour so it stands apart from it. */
  margin-top: -78px;
  box-shadow: 0 0 0 4px var(--sheet);
}
.covered:not(.round) .main {
  margin-top: -92px;
}
/* With no portrait yet, its slot over the cover, larger, and ringed the same way. */
.strip.empty.covered {
  grid-template-columns: 88px 1fr;
  grid-template-rows: auto auto auto auto 1fr;
  align-items: start;
}
.covered .slot {
  grid-row: 2 / span 2;
  width: 88px;
  height: 88px;
  margin-top: -58px;
  background-color: var(--sheet);
  box-shadow: 0 0 0 4px var(--sheet);
}
.strip.bare.covered {
  grid-template-columns: 1fr;
}
/* The cover's buttons: at its foot, on the right, shown while it is pointed at. */
.cover-tools {
  position: absolute;
  right: 10px;
  bottom: 10px;
  display: flex;
  gap: 6px;
  opacity: 0;
  transition: opacity 0.12s;
}
.cover:hover .cover-tools,
.cover:focus-within .cover-tools,
.cover.moving .cover-tools,
.cover-tools:has([data-state='open']) {
  opacity: 1;
}
@media (hover: none) {
  .cover-tools {
    opacity: 1;
  }
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--radius-pill);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-small);
  box-shadow: 0 1px 2px rgb(0 0 0 / 0.16);
  cursor: pointer;
}
.chip:hover {
  background: var(--sheet-sunken);
}
.chip.icon {
  width: 28px;
  padding: 0;
  justify-content: center;
}
.chip.strong {
  background: var(--ink);
  color: var(--sheet);
}
.chip.strong:hover {
  background: var(--ink-muted);
}
.chip:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
/* While it is moved: what to do, at the middle of the cover. */
.cover-hint {
  position: absolute;
  top: 50%;
  left: 50%;
  translate: -50% -50%;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  padding: 6px 12px;
  border-radius: var(--radius-pill);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-small);
  box-shadow: 0 1px 2px rgb(0 0 0 / 0.16);
  pointer-events: none;
  white-space: nowrap;
}
.main img.zoomable {
  cursor: zoom-in;
}
.main img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
/* The whole image, above the name: never cropped, as wide as the page, short enough for the name
   to show below it. */
.strip.full {
  grid-template-columns: 1fr;
}
.strip.full .main {
  grid-row: auto;
  margin-top: 0;
  box-shadow: none;
  justify-self: start;
  width: auto;
  height: auto;
  max-width: 100%;
  margin-bottom: 24px;
  background: none;
}
.strip.full .main img {
  width: auto;
  height: auto;
  max-width: 100%;
  max-height: max(320px, calc(100 * var(--vh) - 340px));
  object-fit: contain;
}
/* Switches between the whole image and the portrait; shown while the image is pointed at. */
.view {
  position: absolute;
  top: 8px;
  right: 8px;
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: var(--radius-sm, 4px);
  background: var(--sheet);
  color: var(--ink);
  display: grid;
  place-items: center;
  opacity: 0;
  box-shadow: 0 1px 2px rgb(0 0 0 / 0.16);
}
.main:hover .view,
.view:focus-visible {
  opacity: 1;
}
/* Remove sits left of the switch, shown the same way. */
.view.remove {
  right: 40px;
}
@media (hover: none) {
  .view {
    opacity: 1;
  }
}
.tile {
  position: relative;
}
/* A tile's Remove: a small round mark on its corner while the tile is pointed at. */
.unlink {
  position: absolute;
  top: -6px;
  right: -6px;
  width: 20px;
  height: 20px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: var(--sheet);
  color: var(--ink);
  display: grid;
  place-items: center;
  opacity: 0;
  box-shadow: 0 1px 2px rgb(0 0 0 / 0.2);
  cursor: pointer;
}
.tile:hover .unlink,
.unlink:focus-visible {
  opacity: 1;
}
@media (hover: none) {
  .unlink {
    opacity: 1;
  }
}
/* Make it the main image: the same mark on the other corner, on an image's tile. */
.make-main {
  position: absolute;
  top: -6px;
  left: -6px;
  width: 20px;
  height: 20px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: var(--sheet);
  color: var(--ink);
  display: grid;
  place-items: center;
  opacity: 0;
  box-shadow: 0 1px 2px rgb(0 0 0 / 0.2);
  cursor: pointer;
}
.tile:hover .make-main,
.make-main:focus-visible {
  opacity: 1;
}
@media (hover: none) {
  .make-main {
    opacity: 1;
  }
}
/* Under the files (or under the name, once the last one is gone): what went, and Undo. */
.removed {
  grid-column: 1 / -1;
  margin: 10px 0 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.strip:has(.main) .removed {
  grid-column: 2;
}
.strip.full .removed {
  grid-column: 1;
}
.link {
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  color: var(--ink-muted);
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}
.link:hover {
  color: var(--ink);
}
.gallery {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
}
.thumb {
  width: 52px;
  height: 52px;
  border-radius: var(--radius-md);
  overflow: hidden;
  background: var(--paper-sunken);
  display: grid;
  place-items: center;
  color: var(--ink-muted);
  text-decoration: none;
}
.thumb img,
.thumb video {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.file {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
}
.file small {
  font: 500 9px/1 var(--font-sans);
  letter-spacing: 0.04em;
}
.add {
  border: 0;
  background: transparent;
}
/* A file on its way in, and the empty slot while the first one comes. */
.turning {
  animation: turn 0.9s linear infinite;
}
@keyframes turn {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .turning {
    animation: none;
  }
}
.slot:disabled {
  cursor: progress;
}
.add:hover {
  background: var(--hover);
  color: var(--ink);
}
/* On an entry page as narrow as a phone (EntryPage's container): one column. The portrait or its
   slot on top, the name under it across the whole width, then Make a portrait. */
@container entry (max-width: 520px) {
  .strip,
  .strip.empty {
    grid-template-columns: minmax(0, 1fr);
    align-items: start;
  }
  .main {
    grid-row: auto;
  }
  .covered .main,
  .covered .slot {
    grid-row: auto;
    margin-bottom: 8px;
  }
  .strip.empty.covered {
    grid-template-columns: minmax(0, 1fr);
  }
  .make,
  .strip:has(.main) .removed {
    grid-column: 1;
  }
  .make {
    margin-top: 10px;
  }
}
</style>
