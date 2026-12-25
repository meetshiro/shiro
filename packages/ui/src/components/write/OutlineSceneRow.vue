<script setup lang="ts">
import { BookX } from 'lucide-vue-next'
import { computed } from 'vue'
import { useOutlineMarks } from '../../composables/useOutlineMarks'
import type { PeerView } from '../../stores/presence'
import PeerFaces from '../base/PeerFaces.vue'
import AgentFace from './AgentFace.vue'
import { agentBrand } from './agentBrand'
import ItemMenu from '../menu/ItemMenu.vue'
import SceneMenuItems from '../menu/SceneMenuItems.vue'

// A scene's row in the outline tree (OutlineTree.vue), a component of its own so that it is drawn
// again only when what it shows changes. The tree gets a new list after every save that changed a
// word count, and drew every row of the book again for it (typing audit, O-5). So the row takes
// plain values, never the list's objects, which are new each time, and it works out its marks
// itself, each as a value that stays the same from one save to the next. The tree keeps what is
// about the whole list: where a drag lands, the moves, folding, and the moments under the row.
const props = defineProps<{
  id: string
  title: string
  /** Said in the row's name for a screen reader; the row does not show it. */
  words: number
  /** The name of the chapter or part it is in, for the same name. */
  chapter: string
  /** The scene being written. */
  on: boolean
  /** It is the one dragged. */
  dragging: boolean
  /** The drop line of a drag that would land before or after it. */
  line?: string
  /** An upload just made it: lit a moment. */
  flash: boolean
  draggable: boolean
}>()
// Declared, so the handlers the tree gives, new at each of its draws, never draw the row again.
const emit = defineEmits<{
  drag: [e: DragEvent]
  dragEnd: []
  key: [e: KeyboardEvent]
  pick: [e: MouseEvent]
  /** A middle click: the scene in a new tab. */
  tab: []
}>()
const marks = useOutlineMarks()

// Each mark reads the project's version, which ticks at every save: worked out here, the row is
// drawn again only when one of them comes out different.
const out = computed(() => marks.leftOut(props.id))
const beats = computed(() => marks.beatsOf(props.id))
const draft = computed(() => marks.draft(props.id))
const writing = computed(() => marks.writing(props.id))
const news = computed(() => marks.news(props.id))
const agentsHere = computed(() => marks.agentsIn(props.id))
const newsTone = computed(() => (news.value ? agentBrand(marks.newsBy(props.id)).tone : undefined))
const label = computed(() => marks.label(props, props.chapter))
/** One empty list for every row with nobody in it, so someone moving elsewhere leaves it alone. */
const nobody: PeerView[] = []
const peers = computed(() => {
  const here = marks.peersIn(props.id)
  return here.length ? here : nobody
})
</script>

<template>
  <ItemMenu testid="scene-menu">
    <a
      href="#"
      class="nav-row scene"
      :class="[{ on, dragging, out, flash }, line]"
      :data-scene="id"
      :draggable="draggable"
      :aria-current="on ? 'page' : undefined"
      :aria-label="label"
      aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
      @dragstart="emit('drag', $event)"
      @dragend="emit('dragEnd')"
      @keydown="emit('key', $event)"
      @click.prevent="emit('pick', $event)"
      @auxclick.prevent="(e: MouseEvent) => e.button === 1 && emit('tab')"
    >
      <span class="name">{{ title }}</span>
      <BookX
        v-if="out"
        :size="12"
        :stroke-width="1.8"
        class="out-mark"
        data-testid="left-out-mark"
        aria-hidden="true"
      />
      <span v-if="beats" class="bm" :title="beats" data-testid="beat-mark" aria-hidden="true" />
      <span v-if="draft || writing" class="ai" :class="{ writing }" aria-hidden="true" />
      <AgentFace
        v-for="a in agentsHere"
        :key="a.key"
        :name="a.name"
        :size="15"
        class="row-agent"
        data-testid="outline-agent"
      />
      <PeerFaces :peers="peers" :size="15" />
      <span
        v-if="news && !agentsHere.length"
        class="an"
        :data-agent="newsTone"
        :title="news"
        data-testid="agent-news-dot"
        aria-hidden="true"
      />
    </a>
    <template #items><SceneMenuItems :id="id" :here="on" /></template>
  </ItemMenu>
</template>

<style scoped>
/* The tree's own classes around the row (.loose, and --inset and --drop-inset, set on the group
   and the tree) still reach it: only the row's own elements are styled here. */
/* Level with the chapter's name, a little past its chevron, as World's entries are. */
.scene {
  position: relative;
  gap: 6px;
  padding-left: calc(38px + var(--inset, 0px));
  min-width: 0;
}
/* A scene outside any chapter sits where a chapter's name would, as the title page does. */
.loose .scene {
  padding-left: calc(var(--outline-text-inset) + var(--inset));
}
.name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* A scene left out of the book stays in its place, set back. */
.scene.out .name {
  color: var(--ink-faint);
}
.out-mark {
  flex: none;
  color: var(--ink-faint);
}
.bm {
  flex: none;
  width: 4px;
  height: 10px;
  border-radius: 1px;
  background: var(--vermilion);
}
.ai,
.an {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 50%;
}
.ai {
  background: var(--ai);
}
/* Something an outside agent made or changed here, not looked at yet: a ring in the AI colour, so
   it reads apart from a draft Shiro left (a filled dot). */
.an {
  box-shadow: inset 0 0 0 1.5px var(--ai);
  background: color-mix(in srgb, var(--ai) 35%, transparent);
}
/* An agent's (or co-author's) change not read yet: a dot in its maker's colour. */
.an[data-agent] {
  box-shadow: none;
  background: var(--agent);
}
.row-agent {
  flex: none;
}
.ai.writing {
  animation: row-pulse 1.2s ease-in-out infinite;
}
@keyframes row-pulse {
  50% {
    opacity: 0.3;
  }
}
/* A file dragged from the computer over the row: it comes in there (useOutlineFileDrops). */
.file-over {
  border-radius: var(--radius-sm);
  box-shadow: inset 0 0 0 2px var(--focus);
}
/* A row an upload just made, lit a moment. */
.flash {
  animation: row-flash 1.6s var(--ease-out, ease-out);
}
@keyframes row-flash {
  from {
    background: color-mix(in srgb, var(--focus) 18%, transparent);
  }
}
/* Reordering (docs/design, "Reordering"), as the tree does it for its chapters: the row that moves
   fades to half, and a 2px line shows where what moves would land, before or after this row. */
.dragging {
  opacity: 0.5;
}
.drop-before::after,
.drop-after::after {
  content: '';
  position: absolute;
  left: var(--drop-inset);
  right: 6px;
  height: 2px;
  border-radius: 1px;
  background: var(--focus);
  pointer-events: none;
  z-index: 1;
}
.drop-before::after {
  top: -1px;
}
.drop-after::after {
  bottom: -1px;
}
@media (prefers-reduced-motion: reduce) {
  .flash,
  .ai.writing {
    animation: none;
  }
}
</style>
