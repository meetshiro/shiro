<script setup lang="ts">
import { ChevronRight, Folder, MoreHorizontal } from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { mainImage, type Entry } from '@shiro/core'
import { computed, inject } from 'vue'
import { useI18n } from 'vue-i18n'
import { rowKey, type OutlineGroup, type OutlineNode } from '../../composables/useWorld'
import EntryMenuItems from '../menu/EntryMenuItems.vue'
import ItemMenu from '../menu/ItemMenu.vue'
import FolderMenuItems from './FolderMenuItems.vue'
import OutlineAvatar from './OutlineAvatar.vue'
import PictureThumb from './PictureThumb.vue'
import AgentFace from '../write/AgentFace.vue'
import { agentBrand } from '../write/agentBrand'
import { useAgentNewsStore } from '../../stores/agentNews'
import { OUTLINE, type DropRow } from './outline'

// The rows of one folder of the World's outline, at one depth: folders (a folder icon that turns
// into the fold arrow while pointed at, their menu on ⋯ and right-click) and entries (links; a
// place holding other places folds too). Every row drags: a line between rows puts it there, a
// folder row lit as a whole takes it inside (docs/design, "Reordering by drag and drop"). Files
// dropped on a folder become entries in it; dropped on an entry, they are added to it.
const props = defineProps<{
  group: OutlineGroup
  nodes: OutlineNode[]
  depth: number
  dir: string
}>()
const { t } = useI18n()
const agentNews = useAgentNewsStore()
const o = inject(OUTLINE)!

/**
 * What an outside agent changed in a page that the writer has not looked at yet: a dot in its
 * colour on the row (as Write's outline dots a scene), kept until the page has been seen, however
 * long ago the agent moved on. Its face stands there instead while it works on that page.
 */
function newsOf(e: Entry) {
  const it = agentNews.entryOf(e.id)
  if (!it || agentNews.inEntry(e.id).length) return null
  const by = it.by || t('alternatives.anAgent')
  return {
    tone: agentBrand(by).tone,
    title: t(it.page === 'added' ? 'agentNews.entry.added' : 'agentNews.entry.changed', { by }),
  }
}

const keyOf = (n: OutlineNode) => (n.type === 'shelf' ? n.dir : `e:${n.entry.id}`)
const open = (n: OutlineNode) =>
  o.isOpen(n.type === 'shelf' ? `${props.group.key}/${n.path}` : keyOf(n))
const toggle = (n: OutlineNode) =>
  o.toggle(n.type === 'shelf' ? `${props.group.key}/${n.path}` : keyOf(n))
/** An entry's name sits a little past its folder's, so the two never read as one level. */
const indent = computed(() => ({ paddingLeft: `${24 + props.depth * 14}px` }))
/** A folder's icon sits where an entry's name starts; its name follows the icon. */
const leadAt = computed(() => `${14 + props.depth * 14}px`)
const folderIndent = computed(() => ({ paddingLeft: `${24 + props.depth * 14 + 26}px` }))

/** A character's picture, its main image. */
const portrait = (e: Entry) => (e.kind === 'character' ? mainImage(e) : undefined)
/** Characters get an avatar once one of them in this folder has a picture, so names stay aligned. */
const faces = computed(() =>
  props.nodes.some((n) => n.type === 'entry' && portrait(n.entry) !== undefined),
)

function spot(n: OutlineNode): DropRow {
  return n.type === 'shelf'
    ? { uid: n.dir, dir: props.dir, key: rowKey(n), folder: n.dir, open: open(n) }
    : { uid: `e:${n.entry.id}`, dir: props.dir, key: rowKey(n), entry: n.entry.id }
}
const where = (n: OutlineNode) => (o.over.value?.uid === spot(n).uid ? o.over.value.where : null)
const faded = (n: OutlineNode) => {
  const d = o.dragging.value
  return n.type === 'shelf'
    ? d?.kind === 'folder' && d.dir === n.dir
    : d?.kind === 'entry' && d.id === n.entry.id
}
</script>

<template>
  <template v-for="n in nodes" :key="keyOf(n)">
    <template v-if="n.type === 'shelf'">
      <ItemMenu testid="folder-menu">
        <div
          class="row folder"
          :class="[where(n) ? `drop-${where(n)}` : '', { faded: faded(n) }]"
          :data-dir="n.dir"
          data-testid="outline-shelf"
          @dragover="o.dragOver($event, spot(n))"
          @dragleave="o.dragLeave(spot(n).uid)"
          @drop="o.drop($event, spot(n))"
        >
          <button
            type="button"
            class="lead"
            :style="{ left: leadAt }"
            :aria-expanded="open(n)"
            :aria-label="t('world.folder.fold', { name: n.name })"
            tabindex="-1"
            @click="toggle(n)"
          >
            <Folder :size="16" :stroke-width="1.8" class="kind-icon" aria-hidden="true" />
            <ChevronRight
              :size="14"
              :stroke-width="1.8"
              class="chev"
              :class="{ down: open(n) }"
              aria-hidden="true"
            />
          </button>
          <a
            href="#"
            class="nav-row name-link"
            :style="folderIndent"
            draggable="true"
            :aria-expanded="open(n)"
            aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
            @click.prevent="toggle(n)"
            @keydown.right.prevent="!open(n) && toggle(n)"
            @keydown.left.prevent="open(n) && toggle(n)"
            @keydown="o.step($event, dir, spot(n).key)"
            @dragstart="o.dragStart($event, { kind: 'folder', dir: n.dir }, n.name)"
            @dragend="o.dragEnd"
            >{{ n.name }}</a
          >
          <DropdownMenuRoot>
            <DropdownMenuTrigger class="more" :aria-label="t('world.shelf.menu', { name: n.name })">
              <MoreHorizontal :size="14" :stroke-width="1.8" aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuPortal>
              <DropdownMenuContent class="shiro-menu" align="start" :side-offset="4">
                <FolderMenuItems :dir="n.dir" :name="n.name" />
              </DropdownMenuContent>
            </DropdownMenuPortal>
          </DropdownMenuRoot>
        </div>
        <template #items><FolderMenuItems :dir="n.dir" :name="n.name" /></template>
      </ItemMenu>
      <WorldOutlineRows
        v-if="open(n)"
        :group="group"
        :nodes="n.children"
        :depth="depth + 1"
        :dir="n.dir"
      />
    </template>
    <template v-else>
      <ItemMenu testid="entry-menu">
        <div
          class="row entry"
          :class="[
            where(n) ? `drop-${where(n)}` : '',
            { faded: faded(n), fresh: o.fresh.value === n.entry.id },
          ]"
          @dragover="o.dragOver($event, spot(n))"
          @dragleave="o.dragLeave(spot(n).uid)"
          @drop="o.drop($event, spot(n))"
        >
          <button
            v-if="n.children.length"
            type="button"
            class="twist"
            :style="{ left: `${8 + props.depth * 14}px` }"
            :aria-expanded="open(n)"
            :aria-label="t('world.outline.inside', { name: n.entry.name })"
            @click="toggle(n)"
          >
            <ChevronRight
              :size="14"
              :stroke-width="1.8"
              class="chev"
              :class="{ down: open(n) }"
              aria-hidden="true"
            />
          </button>
          <a
            href="#"
            draggable="true"
            class="nav-row"
            :style="indent"
            :class="{ on: o.current.value === n.entry.id }"
            :aria-current="o.current.value === n.entry.id ? 'page' : undefined"
            aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
            :data-entry="n.entry.id"
            @dragstart="o.dragStart($event, { kind: 'entry', id: n.entry.id }, n.entry.name)"
            @dragend="o.dragEnd"
            @keydown="o.step($event, dir, spot(n).key)"
            @click.prevent="
              o.pick($event, { kind: 'entry', id: n.entry.id }, () => o.openEntry(n.entry.id))
            "
            @auxclick.prevent="o.middle($event, { kind: 'entry', id: n.entry.id })"
            ><PictureThumb
              v-if="n.entry.kind === 'picture' && n.entry.media[0]"
              :path="n.entry.media[0]"
            /><OutlineAvatar
              v-else-if="faces && n.entry.kind === 'character'"
              :name="n.entry.name"
              :path="portrait(n.entry)"
            />{{ n.entry.name
            }}<AgentFace
              v-for="(a, i) in agentNews.inEntry(n.entry.id)"
              :key="a.key"
              :name="a.name"
              :size="15"
              class="row-agent"
              :class="{ first: i === 0 }"
              data-testid="outline-agent"
            /><span
              v-if="newsOf(n.entry)"
              class="an"
              :data-agent="newsOf(n.entry)!.tone"
              :title="newsOf(n.entry)!.title"
              data-testid="entry-news-dot"
              ><span class="sr-only">{{ newsOf(n.entry)!.title }}</span></span
            ></a
          >
          <DropdownMenuRoot>
            <DropdownMenuTrigger
              class="more"
              :aria-label="t('world.menu', { name: n.entry.name })"
              data-testid="entry-more"
            >
              <MoreHorizontal :size="14" :stroke-width="1.8" aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuPortal>
              <DropdownMenuContent class="shiro-menu" align="start" :side-offset="4">
                <EntryMenuItems :id="n.entry.id" :open="() => o.openEntry(n.entry.id)" />
              </DropdownMenuContent>
            </DropdownMenuPortal>
          </DropdownMenuRoot>
        </div>
        <template #items>
          <EntryMenuItems :id="n.entry.id" :open="() => o.openEntry(n.entry.id)" />
        </template>
      </ItemMenu>
      <WorldOutlineRows
        v-if="n.children.length && open(n)"
        :group="group"
        :nodes="n.children"
        :depth="depth + 1"
        :dir="dir"
      />
    </template>
  </template>
</template>

<style scoped>
.row {
  position: relative;
  display: flex;
  align-items: center;
  border-radius: var(--radius-md);
}
a {
  flex: 1;
  min-width: 0;
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.lead {
  position: absolute;
  z-index: 1;
  top: 50%;
  translate: 0 -50%;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm, 4px);
  background: transparent;
  display: grid;
  place-items: center;
}
.lead > * {
  grid-area: 1 / 1;
}
.lead:hover {
  background: var(--sheet);
}
.kind-icon {
  color: var(--ink-muted);
}
.chev {
  flex: none;
  color: var(--ink-muted);
  transition: transform var(--dur-fast) var(--ease);
}
.folder .chev {
  opacity: 0;
}
.folder:hover .chev,
.folder:focus-within .chev,
.folder.drop-into .chev {
  opacity: 1;
}
.folder:hover .kind-icon,
.folder:focus-within .kind-icon,
.folder.drop-into .kind-icon {
  opacity: 0;
}
.chev.down {
  transform: rotate(90deg);
}
.twist {
  position: absolute;
  top: 50%;
  translate: 0 -50%;
  width: 14px;
  height: 20px;
  padding: 0;
  border: 0;
  background: transparent;
  display: grid;
  place-items: center;
  z-index: 1;
}
.more {
  position: absolute;
  right: 2px;
  width: 24px;
  height: 24px;
  border: 0;
  border-radius: var(--radius-sm, 4px);
  background: transparent;
  color: var(--ink-muted);
  display: grid;
  place-items: center;
  opacity: 0;
}
.row:hover .more,
.more:focus-visible,
.more[data-state='open'] {
  opacity: 1;
  background: var(--sheet);
}
/* The button sits at the row's edge, and the outline scrolls, so it clips: the ring is drawn inside. */
.more:focus-visible {
  outline-offset: -2px;
}
/* Dragging (docs/design, "Reordering by drag and drop"): the row moving fades to half; a line
   from where names start marks a place between rows; a folder taking the row inside fills. */
.faded {
  opacity: 0.5;
}
.drop-into {
  background: var(--nav-selected);
}
/* What was just added lights at once, so the eye finds it, holds, then fades (the class is held
   1600ms, WorldOutline.vue). */
/* An outside agent reading or changing this page now: its face after the name (3B). */
.row-agent {
  flex: none;
}
/* An agent's change not looked at yet: a dot in its colour after the name. */
.an {
  display: inline-block;
  width: 6px;
  height: 6px;
  margin: 0 0 1px 7px;
  border-radius: 50%;
  vertical-align: middle;
  background: var(--agent);
}
.row-agent.first {
  margin-left: 6px;
}
.fresh .nav-row {
  animation: fresh-light 1600ms var(--ease) both;
}
@keyframes fresh-light {
  0%,
  55% {
    background: color-mix(in srgb, var(--focus) 14%, transparent);
  }
}
@media (prefers-reduced-motion: reduce) {
  .fresh .nav-row {
    animation: none;
    background: color-mix(in srgb, var(--focus) 14%, transparent);
  }
}
.drop-before::before,
.drop-after::after {
  content: '';
  position: absolute;
  left: var(--drop-from, 24px);
  right: 4px;
  height: 2px;
  border-radius: 2px;
  background: var(--focus);
  pointer-events: none;
  z-index: 2;
}
.drop-before::before {
  top: -1px;
}
.drop-after::after {
  bottom: -1px;
}
.entry {
  --drop-from: v-bind('indent.paddingLeft');
}
.folder {
  --drop-from: v-bind(leadAt);
}
@media (prefers-reduced-motion: reduce) {
  .chev {
    transition: none;
  }
}
</style>
