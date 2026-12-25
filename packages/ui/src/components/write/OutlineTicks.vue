<script lang="ts">
export interface OutlineChapter {
  /** Its own among the outline's groups: a folder can hold several runs of loose scenes. */
  key: string
  id: string
  title: string
  scenes: { id: string; title: string; words: number }[]
  /** The part of the book the chapter is in (Vault.outline), if any. */
  part?: { id: string; title: string }
  /**
   * Scenes loose in the book or in a part, with no chapter of their own, where they sit among its
   * chapters: `id` is the folder that holds them. An empty part is one with no scenes, so its name
   * still shows.
   */
  loose?: boolean
}

/** A moment or a heading in the open scene, listed under it (moments.ts). */
export interface OutlineMark {
  kind: 'moment' | 'heading'
  title: string
  level: number
}

/** Whether the chapter at `i` starts a part in the outline: its part's name shows above it. */
export const startsPart = (chapters: OutlineChapter[], i: number) =>
  !!chapters[i]?.part && chapters[i - 1]?.part?.id !== chapters[i]!.part!.id

// An Inbox item let go on a scene's tick (inbox pick 5B) becomes a new scene just before or after
// it, by the half of the tick it is over.
const inboxStore = useInboxStore()
const workspaceStore = useWorkspaceStore()
const capOver = ref<{ id: string; after: boolean } | null>(null)
function capDragOver(e: DragEvent, id: string) {
  const item = captureOf(e)
  if (!item || !canFile(item, 'scene')) return
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
  capOver.value = { id, after: e.clientY > r.top + r.height / 2 }
}
async function capDrop(e: DragEvent, id: string) {
  const item = captureOf(e)
  const o = capOver.value
  capOver.value = null
  const v = workspaceStore.vault
  if (!item || !o || !v) return
  e.preventDefault()
  const node = v.node(id)
  const parent = v.parentOf(id)
  if (!node || !parent) return
  const index = parent.children.indexOf(node) + (o.after ? 1 : 0)
  await inboxStore.file(item, { to: 'scene', parent: parent.id, index })
}
</script>

<script setup lang="ts">
import type { AvailableTemplate, ChapterTemplate } from '@shiro/core'
import ChapterMenuItems from '../menu/ChapterMenuItems.vue'
import HomeCrumb from '../shell/HomeCrumb.vue'
import ItemMenu from '../menu/ItemMenu.vue'
import SceneMenuItems from '../menu/SceneMenuItems.vue'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRovingList } from '../../composables/useRovingList'
import { useI18n } from 'vue-i18n'
import { useOutlineMarks } from '../../composables/useOutlineMarks'
import { useSceneMenu } from '../../composables/useSceneMenu'
import { useScrollEdges } from '../../composables/useScrollEdges'
import OutlineNew from './OutlineNew.vue'
import OutlineViewSwitch from './OutlineViewSwitch.vue'
import { canFile } from '@shiro/core'
import { captureOf } from '../../drop/captureDrag'
import { useInboxStore } from '../../stores/inbox'
import { useWorkspaceStore } from '../../stores/workspace'
import { hereOf, useOutlineFileDrops } from '../../composables/useWriteUpload'

import { pageRect } from '../../uiZoom'

// The chapter outline at the left edge of the sheet (handoff, section 6, Write). One tick per
// scene: its length follows the scene's length, empty scenes are dotted. At rest only the current
// scene shows its name; hovering or focusing the outline opens it into the same rows as the World's
// outline, with every name and chapter. A click with Cmd or Ctrl, or a middle click, opens the scene
// in a new tab. The switch at the end of the first chapter's name shows the outline as a tree
// instead (OutlineTree.vue), and Settings › Editor keeps the choice. What a part holds, its chapters'
// names and its scenes' ticks, sits a step in under the part's name, as in the tree: the first tick
// back at the edge is out of the part.
const props = defineProps<{
  /** The book's name, the heading at the top: shown with the chapters' names. */
  book?: string
  chapters: OutlineChapter[]
  current: string | null
  /** The whole book's title page is in view: its row is the current one. */
  titleOn?: boolean
  /** The page before or after the story in view (a page's id, or `cover`), for New. */
  pageOn?: string | null
  /** The current scene's moments and headings, shown under it. */
  marks?: OutlineMark[]
  /** The one the writer is at, by its place in `marks`, lit as they read or scroll. */
  markOn?: number
  /** The chapter whose page shows: its name is the current one. */
  chapter?: string | null
}>()
// A double-click on a chapter's name, or F2 on it, asks for its new name.
const sceneMenu = useSceneMenu()
function nameChapter(id: string) {
  if (sceneMenu.mayRename(id)) sceneMenu.askRename(id)
}
const emit = defineEmits<{
  open: [id: string]
  tab: [id: string]
  title: []
  /** A chapter's page; `newTab` with Cmd or Ctrl, or a middle click. */
  chapter: [id: string, newTab: boolean]
  /** Go to the current scene's moment or heading, by its place in `marks`. */
  mark: [index: number]
  newScene: [into?: string]
  newChapter: [template?: AvailableTemplate<ChapterTemplate>]
  newPart: []
}>()
const { t } = useI18n()
const { peersIn, draft, writing, beatsOf, label, news } = useOutlineMarks()

const maxWords = computed(() =>
  Math.max(1, ...props.chapters.flatMap((c) => c.scenes.map((s) => s.words))),
)
const TICK = 20

// At rest, only the scenes near the writer's show: NEAR either side, the last few fading out, so a
// long book is not a tall line beside the text. Hovering or focusing the outline shows them all.
// Near what: the current scene, else the first scene of the chapter whose page shows, else the
// title page (before the first scene). With none of those, every tick shows.
const NEAR = 8
const FADE = 3
/** Each scene's place in the book, counting from 0. */
const order = computed(() => {
  const at: Record<string, number> = {}
  let i = 0
  for (const c of props.chapters) for (const s of c.scenes) at[s.id] = i++
  return at
})
const centre = computed<number | null>(() => {
  if (props.current && props.current in order.value) return order.value[props.current]!
  if (props.chapter) {
    const c = props.chapters.find((c) => c.id === props.chapter || c.part?.id === props.chapter)
    const first = c?.scenes[0]
    if (first) return order.value[first.id]!
  }
  return props.titleOn ? -1 : null
})
/** How far a row at `i` is from the writer's place, in scenes. */
const away = (i: number) => (centre.value === null ? 0 : Math.abs(i - centre.value))
/** A row far from the writer's place: hidden at rest. Its fade, near the end of what shows. */
const far = (i: number) => away(i) > NEAR
const near = (i: number) => {
  const d = away(i)
  return d > NEAR - FADE ? { '--near': ((NEAR + 1 - d) / (FADE + 1)).toFixed(2) } : undefined
}
/** The space before chapter `ci` shows only when the scenes on both sides of it do. */
function gapFar(ci: number) {
  const before = props.chapters
    .slice(0, ci)
    .flatMap((c) => c.scenes)
    .at(-1)
  const after = props.chapters.slice(ci).flatMap((c) => c.scenes)[0]
  return (
    (before ? far(order.value[before.id]!) : far(-1)) ||
    (after ? far(order.value[after.id]!) : true)
  )
}
const width = (words: number) =>
  words ? Math.round(6 + ((TICK - 6) * Math.min(words, maxWords.value)) / maxWords.value) : 6

// Plain, not reactive: setting a ref while rendering would schedule another render.
const links: Record<string, HTMLElement> = {}
function setRef(id: string, el: unknown) {
  if (el instanceof HTMLElement) links[id] = el
}

// The list sits in the middle of the sheet's height; a long book fills it and scrolls. Keep the
// current scene in view, also as the rows open and close.
const toc = ref<HTMLElement>()
// Files from the computer dropped on the outline come into the book where New would put them.
const files = useOutlineFileDrops(
  toc,
  () => hereOf(workspaceStore.vault, props.current, props.chapter, props.pageOn),
  false,
)
useRovingList(toc, '.tk')
/** A long book's ticks fade out at the edge they run past, rather than stop on a line. */
const edges = useScrollEdges(toc)
function reveal() {
  const box = toc.value
  const el = props.current ? links[props.current] : undefined
  if (!box || !el) return
  const b = pageRect(box)
  const r = pageRect(el)
  // Past the edges' fades (base.css .edge-fade), so the current scene never sits in one.
  if (r.top < b.top + 40) box.scrollTop -= b.top + 40 - r.top + 24
  else if (r.bottom > b.bottom - 56) box.scrollTop += r.bottom - (b.bottom - 56) + 24
}
watch(
  () => props.current,
  () => void nextTick(reveal),
)
let settle: ReturnType<typeof setTimeout> | undefined
/** Opening and closing move the rows, so look again once they have stopped. */
function moved() {
  clearTimeout(settle)
  settle = setTimeout(reveal, 200)
}
onMounted(reveal)
onBeforeUnmount(() => clearTimeout(settle))
</script>

<template>
  <nav
    ref="toc"
    class="toc nav-dense edge-fade"
    :class="{ 'more-above': edges.above, 'more-below': edges.below }"
    :aria-label="t('write.outline')"
    @mouseenter="moved"
    @mouseleave="moved"
    @dragover.capture="files.over"
    @dragleave.capture="files.leave"
    @drop.capture="files.drop"
  >
    <div v-if="book" class="ch book">
      <HomeCrumb />
      <h3 class="t-section-title" data-testid="outline-book">{{ book }}</h3>
      <OutlineViewSwitch class="view-switch" />
    </div>
    <!-- New, as in the tree, its chapter templates with it
         (docs/templates/README.md, “Template menus”). -->
    <OutlineNew
      class="new"
      :current="current"
      :chapter="chapter"
      :page-on="pageOn"
      @scene="(into?: string) => emit('newScene', into)"
      @chapter="(x?: AvailableTemplate<ChapterTemplate>) => emit('newChapter', x)"
      @part="emit('newPart')"
    />
    <!-- The book's first page, before its chapters: its tick is the title page's double rule. -->
    <a
      href="#"
      class="tk title-tk"
      :class="{ on: titleOn, far: far(-1) }"
      :style="near(-1)"
      :aria-current="titleOn ? 'page' : undefined"
      data-testid="outline-title-page"
      @click.prevent="emit('title')"
    >
      <span class="ln rule" :style="{ width: `${TICK}px` }" />
      <span class="lb">{{ t('continuous.titlePage') }}</span>
    </a>
    <span class="gap" :class="{ far: gapFar(0) }" aria-hidden="true" />
    <template v-for="(ch, ci) in chapters" :key="ch.key">
      <span v-if="ci > 0" class="gap" :class="{ far: gapFar(ci) }" aria-hidden="true" />
      <!-- A part's name, above its first chapter: it opens the part's page, as a chapter's does. -->
      <ItemMenu v-if="startsPart(chapters, ci)" testid="part-menu">
        <span class="ch part"
          ><a
            href="#"
            class="t-ui-heading ch-link"
            :class="{ on: ch.part!.id === chapter }"
            :aria-current="ch.part!.id === chapter ? 'page' : undefined"
            data-testid="outline-part"
            @click.prevent="(e: MouseEvent) => emit('chapter', ch.part!.id, e.metaKey || e.ctrlKey)"
            @auxclick.prevent="
              (e: MouseEvent) => e.button === 1 && emit('chapter', ch.part!.id, true)
            "
            @dblclick.prevent="nameChapter(ch.part!.id)"
            @keydown.f2.exact.prevent="nameChapter(ch.part!.id)"
            >{{ ch.part!.title }}</a
          ><OutlineViewSwitch v-if="ci === 0 && !book" class="view-switch"
        /></span>
        <template #items><ChapterMenuItems :id="ch.part!.id" /></template>
      </ItemMenu>
      <!-- Scenes outside any chapter have no name over them: their ticks sit where they are. -->
      <ItemMenu v-if="!ch.loose" testid="chapter-menu">
        <span class="ch" :class="{ 'in-part': !!ch.part }"
          ><a
            href="#"
            class="t-section-title ch-link"
            :class="{ on: ch.id === chapter }"
            :aria-current="ch.id === chapter ? 'page' : undefined"
            data-testid="outline-chapter"
            @click.prevent="(e: MouseEvent) => emit('chapter', ch.id, e.metaKey || e.ctrlKey)"
            @auxclick.prevent="(e: MouseEvent) => e.button === 1 && emit('chapter', ch.id, true)"
            @dblclick.prevent="nameChapter(ch.id)"
            @keydown.f2.exact.prevent="nameChapter(ch.id)"
            >{{ ch.title }}</a
          ><OutlineViewSwitch v-if="ci === 0 && !book && !ch.part" class="view-switch"
        /></span>
        <template #items><ChapterMenuItems :id="ch.id" /></template>
      </ItemMenu>
      <template v-for="s in ch.scenes" :key="s.id">
        <ItemMenu testid="scene-menu">
          <a
            :ref="(el) => setRef(s.id, el)"
            href="#"
            class="tk"
            :class="{
              on: s.id === current,
              empty: !s.words,
              draft: draft(s.id),
              writing: writing(s.id),
              far: far(order[s.id]!),
              'in-part': !!ch.part,
            }"
            :style="near(order[s.id]!)"
            :aria-current="s.id === current ? 'page' : undefined"
            :aria-label="label(s, ch.part && ch.loose ? ch.part.title : ch.title)"
            :data-scene="s.id"
            :data-drop="capOver?.id === s.id ? (capOver.after ? 'after' : 'before') : undefined"
            @dragover="capDragOver($event, s.id)"
            @dragleave="capOver?.id === s.id && (capOver = null)"
            @drop="capDrop($event, s.id)"
            @click.prevent="
              (e: MouseEvent) => (e.metaKey || e.ctrlKey ? emit('tab', s.id) : emit('open', s.id))
            "
            @auxclick.prevent="(e: MouseEvent) => e.button === 1 && emit('tab', s.id)"
          >
            <span v-if="beatsOf(s.id)" class="bm" data-testid="beat-mark" aria-hidden="true" />
            <!-- Every tick takes the same room, so the names line up however long it is. -->
            <span
              class="ln"
              :style="{
                width: `${s.id === current ? TICK : width(s.words)}px`,
                marginRight: `${s.id === current ? 0 : TICK - width(s.words)}px`,
              }"
            />
            <span
              v-if="peersIn(s.id).length"
              class="pr"
              :style="{ '--peer': peersIn(s.id)[0]!.colour }"
              data-testid="presence-dot"
              aria-hidden="true"
            />
            <span
              v-if="news(s.id)"
              class="an"
              :title="news(s.id)"
              data-testid="agent-news-dot"
              aria-hidden="true"
            />
            <span class="lb"
              >{{ s.title
              }}<template v-if="beatsOf(s.id)">
                · <i class="beat">{{ beatsOf(s.id) }}</i></template
              ></span
            >
          </a>
          <template #items><SceneMenuItems :id="s.id" :here="s.id === current" /></template>
        </ItemMenu>
        <!-- The open scene's moments and headings: shorter ticks under its own, a moment's dotted. -->
        <template v-if="s.id === current">
          <a
            v-for="(m, i) in marks ?? []"
            :key="`${i}:${m.title}`"
            href="#"
            class="tk sub"
            :class="[m.kind, { on: i === markOn, 'in-part': !!ch.part }]"
            :aria-current="i === markOn ? 'location' : undefined"
            :title="m.kind === 'moment' ? t('moments.hint') : undefined"
            :aria-label="
              m.kind === 'moment'
                ? t('moments.label', { title: m.title || t('moments.unnamed') })
                : m.title
            "
            data-testid="outline-mark"
            @click.prevent="emit('mark', i)"
          >
            <span class="ln" aria-hidden="true" />
            <span class="lb">{{ m.title || t('moments.unnamed') }}</span>
          </a>
        </template>
      </template>
    </template>
  </nav>
</template>

<style scoped>
/* New and Upload belong to the open outline: at rest, when only the lines show, they take no room
   and come in with the chapter names on hover or focus, or while their menu shows. */
.new {
  flex: none;
  max-height: 0;
  margin: 0;
  overflow: hidden;
  opacity: 0;
  transition:
    max-height var(--dur-outline) var(--ease),
    margin var(--dur-outline) var(--ease),
    opacity var(--dur-outline) var(--ease);
}
.toc:hover .new,
.toc:focus-within .new,
.toc:has([data-menu-open]) .new,
.toc:has(.new [data-state='open']) .new {
  max-height: 64px;
  margin: 2px 0 8px;
  overflow: visible;
  opacity: 1;
}
/* A moment or heading of the open scene: a short tick set in, its name shown with the others'. */
.tk.sub .ln {
  width: 10px;
  margin-left: 10px;
}
.tk.sub.moment .ln {
  height: 0;
  background: none;
  border-top: 2px dotted var(--line-strong);
}
.tk.sub .lb {
  font: var(--type-ui-meta);
}
.tk.sub.moment .lb {
  color: var(--ink-faint);
}
/* The one the writer is at: its tick dark as the scene's, the row no taller, its name in ink. */
.tk.sub.on {
  height: 11px;
}
.tk.sub.on .ln {
  background: var(--ink);
}
.tk.sub.on.moment .ln {
  background: none;
  border-top-color: var(--ink);
}
.tk.sub.on .lb {
  opacity: 0;
  color: var(--ink);
}
.toc:hover .tk.sub.on,
.toc:focus-within .tk.sub.on,
.toc:has([data-menu-open]) .tk.sub.on {
  height: var(--nav-row-dense);
}
/* The scene's row is the selected one; its moment or heading only stands out in ink. */
.toc:hover .tk.sub.on:not(:hover),
.toc:focus-within .tk.sub.on:not(:hover),
.toc:has([data-menu-open]) .tk.sub.on:not(:hover) {
  background: none;
}
.toc:hover .tk.sub.on .lb,
.toc:focus-within .tk.sub.on .lb,
.toc:has([data-menu-open]) .tk.sub.on .lb {
  opacity: 1;
}
.pr {
  flex: none;
  width: 6px;
  height: 6px;
  margin-right: -6px;
  border-radius: 50%;
  background: var(--peer);
}
/* Something an outside agent made or changed here, not looked at yet (as in the tree). */
.an {
  flex: none;
  width: 6px;
  height: 6px;
  margin-right: -6px;
  border-radius: 50%;
  box-shadow: inset 0 0 0 1.5px var(--ai);
  background: color-mix(in srgb, var(--ai) 35%, transparent);
}
.bm {
  flex: none;
  width: 4px;
  height: 7px;
  margin-right: -8px;
  border-radius: 1px;
  background: var(--vermilion);
}
.beat {
  font-style: normal;
  color: var(--vermilion-text);
}
.toc {
  flex: 0 0 var(--outline-width);
  align-self: flex-start;
  display: flex;
  flex-direction: column;
  padding-left: var(--nav-inset);
  max-height: 100%;
  overflow: hidden auto;
  scrollbar-width: none;
}
.ch {
  flex: none;
  display: flex;
  align-items: center;
  height: 0;
  padding-inline: 10px;
  overflow: hidden;
  opacity: 0;
  text-align: left;
  color: var(--ink);
  white-space: nowrap;
  transition:
    height var(--dur-outline) var(--ease),
    opacity var(--dur-outline) var(--ease);
}
.ch .t-section-title {
  margin: 0;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
/* What a part holds sits a step in under its name, at rest and open. */
.ch.in-part,
.tk.in-part {
  padding-left: calc(10px + var(--part-indent, 12px));
}
/* A part's name: the book's own heading type, above its chapters' small capitals. */
.ch.part .ch-link {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ch-link {
  color: inherit;
  text-decoration: none;
  border-radius: var(--radius-sm);
}
.ch-link:hover,
.ch[data-menu-open] .ch-link {
  text-decoration: underline;
}
.view-switch {
  margin-left: auto;
  margin-right: -8px;
}
.gap {
  height: 10px;
  flex: none;
}
.tk[data-drop='before'] {
  box-shadow: inset 0 2px 0 var(--ai);
}
.tk[data-drop='after'] {
  box-shadow: inset 0 -2px 0 var(--ai);
}
.tk {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 11px;
  padding-inline: 10px;
  flex: none;
  /* At rest the row is shorter than its hidden name, which must not cover the next tick. */
  overflow: hidden;
  text-decoration: none;
  color: var(--ink-muted);
  border-radius: var(--radius-md);
  opacity: var(--near, 1);
  transition:
    height var(--dur-outline) var(--ease),
    opacity var(--dur-outline) var(--ease);
}
/* Far from the writer's place: no room and no tick at rest (NEAR in the script). */
.tk.far,
.gap.far {
  height: 0;
  opacity: 0;
}
.gap {
  transition: height var(--dur-outline) var(--ease);
}
.toc:hover .tk,
.toc:focus-within .tk,
.toc:has([data-menu-open]) .tk {
  opacity: 1;
}
.toc:hover .gap,
.toc:focus-within .gap,
.toc:has([data-menu-open]) .gap {
  height: 10px;
}
.ln {
  height: 2px;
  border-radius: 1px;
  background: var(--line-strong);
  flex: none;
}
.lb {
  font: var(--type-ui-body);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  opacity: 0;
  transition: opacity var(--dur-outline) var(--ease);
}
.tk.on {
  height: 30px;
  color: var(--ink);
}
.tk.on .ln {
  background: var(--ink);
}
.tk.on .lb {
  opacity: 1;
}
.tk.draft .ln,
.tk.empty.draft .ln,
.tk.empty.writing .ln,
.tk.writing .ln {
  border-top-color: var(--ai);
  background: var(--ai);
}
.tk.writing .ln {
  animation: tick-pulse 1.2s ease-in-out infinite;
}
@keyframes tick-pulse {
  50% {
    opacity: 0.3;
  }
}
@media (prefers-reduced-motion: reduce) {
  .tk.writing .ln {
    animation: none;
  }
}
.tk.empty .ln {
  height: 0;
  background: transparent;
  border-top: 2px dotted var(--line-strong);
}
/* A row's menu keeps the outline open while it shows, the row lit as under the pointer. */
.toc:hover .ch,
.toc:focus-within .ch,
.toc:has([data-menu-open]) .ch {
  height: 26px;
  opacity: 1;
}
.toc:hover .tk,
.toc:focus-within .tk,
.toc:has([data-menu-open]) .tk {
  height: var(--nav-row-dense);
}
.toc:hover .tk:hover,
.toc:focus-within .tk:hover,
.tk[data-menu-open] {
  background: var(--nav-hover);
}
.toc:hover .tk.on,
.toc:focus-within .tk.on,
.toc:has([data-menu-open]) .tk.on {
  background: var(--nav-selected);
}
.toc:hover .tk .lb,
.toc:focus-within .tk .lb,
.toc:has([data-menu-open]) .tk .lb {
  opacity: 1;
}
.tk:hover .ln,
.tk[data-menu-open] .ln {
  background: var(--ink-muted);
}
.tk .ln.rule,
.tk:hover .ln.rule,
.tk.on .ln.rule {
  height: 5px;
  border-top: 1px solid var(--line-strong);
  border-bottom: 1px solid var(--line-strong);
  border-radius: 0;
  background: none;
}
.tk.on .ln.rule {
  border-color: var(--ink);
}
</style>
