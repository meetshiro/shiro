<script setup lang="ts">
import { useBesideAllowed } from '../../composables/phoneNav'
import AiMark from '../base/AiMark.vue'
import {
  pictureFile,
  pictureUsers,
  photoTaken,
  stopUsingPicture,
  usePicture,
  type Entry,
  type EntryKind,
  type PictureUse,
} from '@shiro/core'
import {
  Clipboard,
  Download,
  Expand,
  FolderOpen,
  Image as ImageIcon,
  Lock,
  LockOpen,
  MapPin,
  MoreHorizontal,
  PanelRight,
  PanelTop,
  Plus,
  Repeat2,
  Replace,
  Star,
  Trash2,
  UserRound,
  X,
} from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed, inject, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePlatform } from '../../platform'
import { useRouter } from 'vue-router'
import { useBackend } from '../../backend/types'
import { fileBytes, mimeOf, useMediaUrls } from '../../composables/useMediaUrl'
import { scanDrop } from '../../drop/scan'
import { useFileDrops } from '../../drop/useFileDrops'
import { OPEN_ENTRY, useWorld } from '../../composables/useWorld'
import { useAiStore } from '../../stores/ai'
import { useBookmarksStore } from '../../stores/bookmarks'
import { filledBy, usePicturesStore } from '../../stores/pictures'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'
import ConfirmDialog from '../base/ConfirmDialog.vue'
import MenuRow from '../menu/MenuRow.vue'
import MenuSubRow from '../menu/MenuSubRow.vue'
import AutoText from './AutoText.vue'
import EntryPickDialog from './EntryPickDialog.vue'
import ImageViewer from './ImageViewer.vue'
import { KIND_ICONS } from './kindIcons'
import NotesText from './NotesText.vue'
import PageFaces from '../shell/PageFaces.vue'

// A picture's page (docs/world/pictures.md, picks 1A 3A 4A 5A 6C 7A 8A): the picture whole on a
// soft mat, a caption under it like a figure in a book, then its name, what it shows (Shiro's
// description, the text models and checks read), the writer's notes, where it is used, and a quiet
// file line. A click on the picture opens the viewer. Turning it into a character or a place, and
// the file's own actions, live in the ⋯ menu.
const props = defineProps<{ entry: Entry }>()
const { t, d, locale } = useI18n()
/** Where the file is shown: the Finder on a Mac, the system's file manager elsewhere. */
const finder = usePlatform().mac
const workspace = useWorkspaceStore()
const w = useWorld()
const drops = useFileDrops()
const ui = useUiStore()
const ai = useAiStore()
const bookmarks = useBookmarksStore()
const pictures = usePicturesStore()
const backend = useBackend()

const inPane = inject(OPEN_ENTRY, null) !== null
const inDrawer = computed(() => !inPane && ui.scenePage && !ui.focus)
const starred = computed(() => bookmarks.has({ kind: 'entry', id: props.entry.id }))
const locked = computed(() => props.entry.data.locked === true)
const status = ref('')
function toggleLock() {
  const on = !locked.value
  void w.update(props.entry.id, { locked: on ? true : undefined })
  // The note under the name says what the lock means; the status only says it took.
  status.value = on ? t('world.lock.mark') : t('world.lock.unlocked')
}

const file = computed(() => pictureFile(props.entry))
const paths = computed(() => (file.value ? [file.value] : []))
const urls = useMediaUrls(() => workspace.world?.fs, paths)
const url = computed(() => (file.value ? urls.value[file.value] : undefined))
const caption = computed(() => String(props.entry.data.caption ?? ''))
const description = computed(() => String(props.entry.data.description ?? ''))
const filled = computed(() => filledBy(props.entry))
const seeing = computed(() => pictures.seeing.has(props.entry.id))
const missed = computed(() => pictures.missed.get(props.entry.id))

// ---------------------------------------------------------------- text

async function setCaption(v: string) {
  await w.update(props.entry.id, { caption: v.trim() || undefined })
}
async function setDescription(v: string) {
  if (v.trim() === description.value.trim()) return
  await w.update(props.entry.id, {
    description: v.trim() || undefined,
    ai_filled: filled.value.filter((f) => f !== 'description').length
      ? filled.value.filter((f) => f !== 'description')
      : undefined,
  })
}
async function setName(v: string) {
  const to = v.trim()
  if (!to || to === props.entry.name) return
  await pictures.own(props.entry.id, 'name')
  await w.rename(props.entry.id, to)
}
const router = useRouter()
const blindSettings = () =>
  void router.push({
    name: 'settings',
    params: { section: 'tasks' },
    query: workspace.currentId ? { from: workspace.currentId } : {},
  })

// ---------------------------------------------------------------- where it is used

const users = computed(() => {
  void workspace.worldVersion
  return pictureUsers(props.entry, w.world.value?.list(undefined, { pages: true }) ?? [])
})
const useLabel = (as: PictureUse, name: string) => t(`world.picture.as.${as}`, { name })
const picking = ref<null | { as: 'portrait' | 'look' | 'cover' | 'entry' }>(null)
const pickOpen = computed({
  get: () => !!picking.value,
  set: (o) => {
    if (!o) picking.value = null
  },
})
const pickKinds = computed<EntryKind[] | undefined>(() => {
  const as = picking.value?.as
  if (as === 'portrait') return ['character']
  if (as === 'look') return ['place']
  return undefined
})
const pickTitle = computed(() =>
  picking.value ? t(`world.picture.useAs.${picking.value.as}Title`) : '',
)
async function usePicked(target: Entry) {
  const f = file.value
  const as = picking.value?.as
  if (!f || !as) return
  // A cover goes across the top of the entry's page. A portrait or a look is the entry's main
  // image; any other entry takes it as its main image when it has none, in its gallery otherwise.
  if (as === 'cover')
    await w.update(target.id, { media: usePicture(target.media, f, false), cover_image: f })
  else {
    const main = as !== 'entry' || !target.media.length
    const cover = target.data.cover_image === f ? { cover_image: undefined } : {}
    await w.update(target.id, { media: usePicture(target.media, f, main), ...cover })
  }
  status.value = t('world.picture.used', { name: target.name })
}
async function stopUsing(target: Entry) {
  const f = file.value
  if (!f) return
  const cover = target.data.cover_image === f ? { cover_image: undefined, cover_y: undefined } : {}
  await w.update(target.id, { media: stopUsingPicture(target.media, f), ...cover })
}

// ---------------------------------------------------------------- file

const bytes = ref<Uint8Array | null>(null)
watch(
  file,
  async (f) => {
    bytes.value = null
    if (!f) return
    try {
      bytes.value = (await workspace.world?.fs.readBytes(f)) ?? null
    } catch {
      bytes.value = null
    }
  },
  { immediate: true },
)
const size = ref({ w: 0, h: 0 })
function onLoad(e: Event) {
  const img = e.target as HTMLImageElement
  size.value = { w: img.naturalWidth, h: img.naturalHeight }
}
function readableSize(n: number) {
  const fmt = (v: number) =>
    new Intl.NumberFormat(locale.value, { maximumFractionDigits: v < 10 ? 1 : 0 }).format(v)
  if (n < 1024 * 1024) return t('world.picture.kb', { n: fmt(n / 1024) })
  return t('world.picture.mb', { n: fmt(n / (1024 * 1024)) })
}
const facts = computed(() => {
  const f = file.value
  if (!f) return []
  const out = [f.slice(f.lastIndexOf('.') + 1).toUpperCase()]
  if (size.value.w) out.push(`${size.value.w} × ${size.value.h}`)
  if (bytes.value) out.push(readableSize(bytes.value.length))
  const taken = bytes.value ? photoTaken(bytes.value) : null
  if (taken) out.push(t('world.picture.taken', { date: d(new Date(taken), 'long') }))
  return out
})
const fileName = computed(() => file.value?.slice(file.value.lastIndexOf('/') + 1) ?? '')

const picker = ref<HTMLInputElement>()
async function onPick(e: Event) {
  const input = e.target as HTMLInputElement
  const f = input.files?.[0]
  input.value = ''
  if (f) await replaceWith({ name: f.name, data: await fileBytes(f) })
}
/** The picture takes another file: entries that showed the old one show the new one. */
async function replaceWith(f: { name: string; data: Uint8Array }) {
  const ww = workspace.world
  const old = file.value
  if (!ww || locked.value) return
  const path = await ww.addFile(props.entry.folder, f.name, f.data)
  for (const u of users.value)
    await ww.update(u.entry.id, { media: u.entry.media.map((m) => (m === old ? path : m)) })
  const had = filled.value
  await ww.update(props.entry.id, {
    media: [path, ...props.entry.media.filter((m) => m !== old)],
    ...(had.includes('description') ? { description: undefined } : {}),
    ai_filled: had.filter((x) => x !== 'description').length
      ? had.filter((x) => x !== 'description')
      : undefined,
  })
  workspace.touchWorld()
  status.value = t('world.picture.replaced')
  void pictures.see(props.entry.id)
}
async function saveOriginal() {
  const data = bytes.value
  if (!data) return
  if (backend.saveFile) {
    await backend.saveFile(fileName.value, data)
    return
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([data.slice().buffer], { type: mimeOf(fileName.value) }))
  a.download = fileName.value
  a.click()
  URL.revokeObjectURL(a.href)
}
const canReveal = computed(
  () => !!backend.reveal && !!workspace.currentId && !!backend.location?.(workspace.currentId),
)
function reveal() {
  const id = workspace.currentId
  if (id && file.value) void backend.reveal?.(id, file.value)
}
/** Copies the picture as PNG, the one image type every clipboard takes. */
async function copyPicture() {
  const data = bytes.value
  if (!data) return
  try {
    const bitmap = await createImageBitmap(
      new Blob([data.slice().buffer], { type: mimeOf(fileName.value) }),
    )
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0)
    const png = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'))
    if (!png) throw new Error('no png')
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
    status.value = t('world.picture.copied')
  } catch {
    status.value = t('world.picture.copyFailed')
  }
}

// ---------------------------------------------------------------- menu

const kinds = computed(() =>
  w.kinds.value.filter((k): k is EntryKind => k !== 'picture' && k !== 'source'),
)
/** No pane beside the text on a phone. */
const paneOk = useBesideAllowed()
function pinInWrite() {
  if (!workspace.currentId) return
  ui.pin(workspace.currentId, { kind: 'entry', id: props.entry.id })
  status.value = t('beside.pinned', { title: props.entry.name })
}

// ---------------------------------------------------------------- viewer

const viewing = ref(false)
const viewIndex = ref(0)
/** The pictures beside this one (same folder), in the outline's order by name. */
const near = computed(() => {
  void workspace.worldVersion
  return (w.world.value?.list('picture') ?? [])
    .filter(
      (p) => p.folder === props.entry.folder && p.shelf === props.entry.shelf && p.media.length,
    )
    .map((p) => ({ path: p.media[0]!, name: p.name, caption: String(p.data.caption ?? '') }))
})
const whereLabel = computed(() => props.entry.shelf.split('/').pop() || t('world.kinds.picture'))
function view() {
  viewIndex.value = Math.max(
    0,
    near.value.findIndex((p) => p.path === file.value),
  )
  viewing.value = true
}

// ---------------------------------------------------------------- drop

const dropping = ref(false)
const dropped = ref<{ name: string; data: Uint8Array } | null>(null)
const askOpen = computed({
  get: () => !!dropped.value,
  set: (o) => {
    if (!o) dropped.value = null
  },
})
const carriesFiles = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes('Files')
function dragOver(e: DragEvent) {
  if (!carriesFiles(e)) return
  e.preventDefault()
  dropping.value = true
}
async function drop(e: DragEvent) {
  if (!carriesFiles(e)) return
  e.preventDefault()
  dropping.value = false
  // Read now, in the drop itself: the browser forgets the files once the event is over.
  const scanning = scanDrop(e.dataTransfer)
  const scan = await scanning
  const ok = await drops.admit(scan, whereLabel.value)
  if (!ok) return
  const image = ok.take.find((f) => /\.(png|jpe?g|gif|webp|avif|svg)$/i.test(f.name))
  if (image && ok.take.length === 1 && !scan.folders.length && !locked.value) {
    dropped.value = { name: image.name, data: await image.read() }
    return
  }
  const folders = scan.folders.filter((f) => ok.take.some((x) => x.path.startsWith(`${f}/`)))
  const r = await drops.progress(whereLabel.value, ok.take.length, (step, signal) =>
    w.dropTree(
      ok.take,
      folders,
      { kind: 'picture', folder: props.entry.folder, shelf: props.entry.shelf },
      { step, signal },
    ),
  )
  status.value = [
    r.made
      ? t('world.drop.many', { n: r.made, where: whereLabel.value }, r.made)
      : t('world.drop.nothing'),
    drops.leftOut({ scan, tooLarge: ok.tooLarge, unreadable: r.unreadable, longText: r.longText }),
  ]
    .filter(Boolean)
    .join(' ')
}
async function replaceDropped() {
  const f = dropped.value
  dropped.value = null
  if (f) await replaceWith(f)
}
async function keepBoth() {
  const f = dropped.value
  dropped.value = null
  if (!f) return
  const r = await w.dropFiles([f], {
    kind: 'picture',
    folder: props.entry.folder,
    shelf: props.entry.shelf,
  })
  if (r.last) status.value = t('world.drop.one', { name: r.last.name, where: whereLabel.value })
}
</script>

<template>
  <article
    class="picture"
    :class="{ dropping }"
    :aria-label="entry.name"
    data-testid="picture-page"
    @dragover="dragOver"
    @dragleave="dropping = false"
    @drop="drop"
  >
    <div class="head">
      <p class="kind-line">
        <ImageIcon :size="14" :stroke-width="1.8" aria-hidden="true" />
        <span>{{ t('world.kind.picture') }}</span>
        <template v-if="entry.shelf">
          <span aria-hidden="true">·</span><span>{{ entry.shelf.split('/').pop() }}</span>
        </template>
        <span
          v-if="locked"
          class="locked-mark"
          :title="t('world.lock.mark')"
          data-testid="picture-locked-mark"
          ><Lock :size="14" :stroke-width="1.8" aria-hidden="true" /><span class="sr-only">{{
            t('world.lock.mark')
          }}</span></span
        >
      </p>
      <div class="topline">
        <!-- Who is here first, then the page's own tools, as in Write's header. -->
        <PageFaces v-if="!inPane" />
        <button
          v-if="!inDrawer"
          type="button"
          class="more star"
          :class="{ on: starred }"
          :aria-label="t('bookmarks.add')"
          :aria-pressed="starred"
          :title="starred ? t('bookmarks.remove') : t('bookmarks.add')"
          @click="bookmarks.toggle({ kind: 'entry', id: entry.id })"
        >
          <Star
            :size="16"
            :stroke-width="1.8"
            :fill="starred ? 'currentColor' : 'none'"
            aria-hidden="true"
          />
        </button>
        <DropdownMenuRoot>
          <DropdownMenuTrigger
            class="more"
            :aria-label="t('world.menu', { name: entry.name })"
            data-testid="picture-menu"
          >
            <MoreHorizontal :size="16" :stroke-width="1.8" aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuPortal>
            <DropdownMenuContent class="shiro-menu" align="end" :side-offset="4">
              <MenuRow
                v-if="!locked"
                :icon="Replace"
                :label="t('world.picture.replace')"
                data-testid="picture-replace"
                @select="picker?.click()"
              />
              <MenuRow
                :icon="Download"
                :label="t('world.picture.save')"
                :disabled="!bytes"
                @select="saveOriginal"
              />
              <MenuRow
                v-if="canReveal"
                :icon="FolderOpen"
                :label="t(finder ? 'world.reveal' : 'world.revealFolder')"
                @select="reveal"
              />
              <MenuRow
                :icon="Clipboard"
                :label="t('world.picture.copy')"
                :disabled="!bytes"
                @select="copyPicture"
              />
              <template v-if="!ai.toolsOff">
                <DropdownMenuSeparator class="shiro-menu-sep" />
                <MenuRow
                  :icon="AiMark"
                  :label="t('world.picture.seeAgain')"
                  :disabled="seeing || locked"
                  data-testid="picture-see"
                  @select="pictures.see(entry.id, { force: true })"
                />
              </template>
              <DropdownMenuSeparator class="shiro-menu-sep" />
              <MenuSubRow :icon="Repeat2" :label="t('world.turnInto')" testid="picture-turn-into">
                <MenuRow
                  v-for="k in kinds"
                  :key="k"
                  :icon="KIND_ICONS[k]"
                  :label="t(`world.kind.${k}`)"
                  :data-testid="`turn-${k}`"
                  @select="w.turnInto(entry.id, k)"
                />
              </MenuSubRow>
              <MenuRow
                v-if="!inPane && !inDrawer && paneOk"
                :icon="PanelRight"
                :label="t('beside.pinInWrite')"
                @select="pinInWrite"
              />
              <MenuRow
                :icon="locked ? LockOpen : Lock"
                :label="locked ? t('shiro.lock.unlock') : t('shiro.lock.lock')"
                @select="toggleLock"
              />
              <DropdownMenuSeparator class="shiro-menu-sep" />
              <MenuRow
                :icon="Trash2"
                :label="t('world.trash')"
                danger
                :disabled="locked"
                @select="w.trash(entry.id)"
              />
            </DropdownMenuContent>
          </DropdownMenuPortal>
        </DropdownMenuRoot>
      </div>
    </div>

    <figure class="figure">
      <button
        type="button"
        class="mat"
        :aria-label="t('world.viewer.open', { name: entry.name })"
        data-testid="picture-image"
        @click="view"
      >
        <img v-if="url" :src="url" :alt="description || caption || entry.name" @load="onLoad" />
        <span class="expand" aria-hidden="true"><Expand :size="14" :stroke-width="1.8" /></span>
      </button>
      <figcaption v-if="!locked || caption.trim()" class="caption">
        <AutoText
          :model-value="caption"
          :label="t('world.picture.caption')"
          :placeholder="t('world.picture.captionPlaceholder')"
          :readonly="locked"
          data-testid="picture-caption"
          @commit="setCaption"
        />
      </figcaption>
    </figure>

    <div class="title">
      <AutoText
        :model-value="entry.name"
        :label="t('world.name')"
        :readonly="locked"
        class="name"
        data-testid="picture-name"
        @commit="setName"
      />
      <p v-if="seeing" class="by busy" role="status">
        <span class="dot" aria-hidden="true" />{{ t('world.picture.seeing') }}
      </p>
      <p v-else-if="filled.includes('name')" class="by" data-testid="picture-named">
        <span class="dot" aria-hidden="true" />{{ t('world.picture.namedByShiro') }}
        <template v-if="!locked">
          <span aria-hidden="true">·</span>
          <button type="button" class="link" @click="pictures.undo(entry.id)">
            {{ t('world.picture.undo') }}
          </button>
        </template>
      </p>
      <p v-else-if="missed === 'blind' && !locked" class="by">
        {{ t('world.picture.blind') }}
        <button type="button" class="link" @click="blindSettings">
          {{ t('world.picture.chooseModel') }}
        </button>
      </p>
    </div>

    <p v-if="locked" class="lock-note" role="note" data-testid="picture-lock-note">
      <Lock :size="14" :stroke-width="1.8" aria-hidden="true" />
      <span>{{ t('world.lock.note') }}</span>
      <button type="button" class="link" data-testid="picture-unlock" @click="toggleLock">
        {{ t('shiro.lock.unlock') }}
      </button>
    </p>

    <section v-if="!locked || description.trim()" class="sec" data-testid="picture-description">
      <h2 class="kicker">
        {{ t('world.picture.whatsIn') }}
        <span
          v-if="filled.includes('description')"
          class="dot"
          :title="t('world.picture.describedByShiro')"
          :aria-label="t('world.picture.describedByShiro')"
        />
      </h2>
      <AutoText
        :model-value="description"
        :label="t('world.picture.whatsIn')"
        multiline
        :placeholder="seeing ? t('world.picture.seeing') : t('world.picture.whatsInPlaceholder')"
        :readonly="locked"
        @commit="setDescription"
      />
      <p v-if="!locked" class="note">{{ t('world.picture.whatsInNote') }}</p>
    </section>

    <section v-if="!locked || entry.body.trim()" class="sec">
      <h2 class="kicker">{{ t('world.picture.notes') }}</h2>
      <NotesText
        :model-value="entry.body"
        :label="t('world.picture.notes')"
        :placeholder="t('world.picture.notesPlaceholder')"
        :readonly="locked"
        @commit="(v) => w.update(entry.id, {}, v)"
      />
    </section>

    <section class="sec" data-testid="picture-uses">
      <h2 v-if="users.length" class="kicker">{{ t('world.picture.usedAs') }}</h2>
      <ul v-if="users.length" class="uses">
        <li v-for="u in users" :key="u.entry.id" class="use">
          <button type="button" class="use-open" @click="w.openEntry(u.entry.id)">
            <component
              :is="KIND_ICONS[u.entry.kind]"
              :size="16"
              :stroke-width="1.8"
              aria-hidden="true"
            />
            <span class="use-name">{{ useLabel(u.as, u.entry.name) }}</span>
            <span class="use-kind">{{ t(`world.kind.${u.entry.kind}`) }}</span>
          </button>
          <button
            type="button"
            class="use-x"
            :aria-label="t('world.picture.stopUsing', { name: u.entry.name })"
            :title="t('world.picture.stopUsing', { name: u.entry.name })"
            @click="stopUsing(u.entry)"
          >
            <X :size="14" :stroke-width="1.8" aria-hidden="true" />
          </button>
        </li>
      </ul>
      <DropdownMenuRoot>
        <DropdownMenuTrigger class="shiro-button use-as" data-testid="picture-use-as">
          <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />{{
            t('world.picture.useAs.button')
          }}
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent class="shiro-menu" align="start" :side-offset="4">
            <MenuRow
              :icon="UserRound"
              :label="t('world.picture.useAs.portrait')"
              data-testid="use-portrait"
              @select="picking = { as: 'portrait' }"
            />
            <MenuRow
              :icon="MapPin"
              :label="t('world.picture.useAs.look')"
              data-testid="use-look"
              @select="picking = { as: 'look' }"
            />
            <MenuRow
              :icon="PanelTop"
              :label="t('world.picture.useAs.cover')"
              data-testid="use-cover"
              @select="picking = { as: 'cover' }"
            />
            <MenuRow
              :icon="ImageIcon"
              :label="t('world.picture.useAs.entry')"
              data-testid="use-entry"
              @select="picking = { as: 'entry' }"
            />
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </DropdownMenuRoot>
    </section>

    <p class="foot" data-testid="picture-file">
      <span>{{ fileName }}</span>
      <template v-for="f in facts" :key="f"
        ><span aria-hidden="true">·</span><span>{{ f }}</span></template
      >
    </p>
    <p v-if="status" class="status" role="status">{{ status }}</p>

    <input
      ref="picker"
      type="file"
      accept="image/*"
      class="picker"
      tabindex="-1"
      aria-hidden="true"
      @change="onPick"
    />
    <EntryPickDialog
      v-model:open="pickOpen"
      :title="pickTitle"
      :kinds="pickKinds"
      :off="
        users.filter((u) => u.as !== 'gallery' || picking?.as === 'entry').map((u) => u.entry.id)
      "
      @pick="usePicked"
    />
    <ImageViewer
      v-model:open="viewing"
      v-model:index="viewIndex"
      :items="near"
      :where="whereLabel"
    />
    <ConfirmDialog
      v-model:open="askOpen"
      :title="t('world.picture.dropTitle', { name: dropped?.name ?? '' })"
      :message="t('world.picture.dropMessage')"
      :action="t('world.picture.replaceAction')"
      @confirm="replaceDropped"
    >
      <button type="button" class="link both" data-testid="picture-keep-both" @click="keepBoth">
        {{ t('world.picture.keepBoth', { name: dropped?.name ?? '' }) }}
      </button>
    </ConfirmDialog>
  </article>
</template>

<style scoped>
.picture {
  position: relative;
  width: 100%;
  max-width: 660px;
  display: flex;
  flex-direction: column;
  gap: 28px;
}
.picture.dropping .mat {
  box-shadow: inset 0 0 0 2px var(--focus);
}
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 0 0 -12px;
}
.kind-line {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.topline {
  display: flex;
}
.more {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
}
.more:hover,
.more[data-state='open'] {
  background: var(--hover);
  color: var(--ink);
}
.star.on {
  color: var(--vermilion);
}
.lock.on {
  color: var(--ink);
}
.locked-mark {
  display: inline-flex;
  align-items: center;
}
/* What the lock means, and the one way out of it (as on an entry's page). */
.lock-note {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  margin: 0;
  padding: 8px 12px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.lock-note svg {
  flex: none;
}
.lock-note .link {
  margin-left: auto;
}
.figure {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 0;
}
.mat {
  position: relative;
  display: grid;
  place-items: center;
  min-height: 160px;
  padding: 24px;
  border: 0;
  border-radius: var(--radius-lg, 14px);
  background: var(--paper-sunken);
  cursor: zoom-in;
}
.mat img {
  display: block;
  max-width: 100%;
  max-height: calc(62 * var(--vh));
  border-radius: 6px;
  box-shadow: 0 8px 24px rgb(0 0 0 / 0.14);
}
.expand {
  position: absolute;
  top: 12px;
  right: 12px;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--focus-dusk) 55%, transparent);
  color: var(--focus-dusk-ink);
  opacity: 0;
  transition: opacity 0.15s;
}
.mat:hover .expand,
.mat:focus-visible .expand {
  opacity: 1;
}
.mat:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.caption {
  text-align: center;
}
.caption :deep(textarea),
.caption :deep(input) {
  font: var(--type-synopsis);
  font-size: 17px;
  line-height: 24px;
  color: var(--ink-muted);
  text-align: center;
}
.title {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.name {
  font: var(--type-display);
  color: var(--ink);
}
.by {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.dot {
  display: inline-block;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ai);
  flex: none;
}
.by.busy .dot {
  animation: breathe 1.6s ease-in-out infinite;
}
@keyframes breathe {
  50% {
    opacity: 0.3;
  }
}
@media (prefers-reduced-motion: reduce) {
  .by.busy .dot {
    animation: none;
  }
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
.sec {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.kicker {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font: var(--type-section-title);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
.note {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.uses {
  display: flex;
  flex-direction: column;
  margin: 0 -8px;
  padding: 0;
  list-style: none;
}
.use {
  display: flex;
  align-items: center;
  border-radius: var(--radius-md);
}
.use:hover {
  background: var(--hover);
}
.use-open {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  height: 34px;
  padding: 0 8px;
  border: 0;
  background: none;
  font: var(--type-ui-body);
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}
.use-open svg {
  flex: none;
  color: var(--ink-muted);
}
.use-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.use-kind {
  margin-left: auto;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.use-x {
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  margin-right: 4px;
  border: 0;
  border-radius: var(--radius-sm, 4px);
  background: none;
  color: var(--ink-muted);
  opacity: 0;
}
.use:hover .use-x,
.use-x:focus-visible {
  opacity: 1;
}
.use-x:hover {
  background: var(--hover);
  color: var(--ink);
}
.use-as {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.foot {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
  font-variant-numeric: tabular-nums;
}
.status {
  margin: -16px 0 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.picker {
  display: none;
}
.both {
  margin: 0 0 16px;
  font: var(--type-ui-body);
}
</style>
