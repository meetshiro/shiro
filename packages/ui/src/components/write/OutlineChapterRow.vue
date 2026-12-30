<script setup lang="ts">
import { ChevronRight } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'
import { useWorkspaceStore } from '../../stores/workspace'
import ChapterMenuItems from '../menu/ChapterMenuItems.vue'
import ItemMenu from '../menu/ItemMenu.vue'
import OutlineViewSwitch from './OutlineViewSwitch.vue'

// A chapter's or a part's row in the outline tree (OutlineTree.vue): its fold arrow, its name,
// which opens its page, and the field that names it in place. A component of its own for the same
// reason as a scene's row (OutlineSceneRow.vue, typing audit O-5): it takes plain values only, so
// the new list the tree gets after a save draws no chapter's row again unless what it shows
// changed. The tree keeps the folding, the moves, the drag and the name being typed; the row says
// what the writer did on it.
defineProps<{
  id: string
  title: string
  /** A part's row: its name on a rule, and how many chapters it holds while it is folded. */
  part?: boolean
  /** Not folded. */
  open: boolean
  /** Its page is the one showing. */
  on: boolean
  /** A drag would land in it, at its end. */
  into: boolean
  /** It is being named in place: the field shows where the name was. */
  naming: boolean
  draggable: boolean
  /** A folded chapter holds something new from an agent. */
  news?: boolean
  /** A folded part's chapters, counted at the end of its rule. */
  count?: number
  /** The first row when the outline has no book's name over it: the way back to lines is here. */
  viewSwitch?: boolean
}>()
/** The name as it is typed, while the row is named in place; the tree keeps it. */
const draft = defineModel<string>('draft', { default: '' })
// Declared, so the handlers the tree gives, new at each of its draws, never draw the row again.
const emit = defineEmits<{
  drag: [e: DragEvent]
  dragEnd: []
  toggle: []
  /** A key on the fold arrow: Alt+Up and Alt+Down move the chapter. */
  moveKey: [e: KeyboardEvent]
  /** A key on the row: the same moves, and F2 to name it. */
  key: [e: KeyboardEvent]
  /** A click, or a middle click, on the row: its page. */
  pick: [e: MouseEvent]
  /** A double-click on the name. */
  rename: []
  nameKey: [e: KeyboardEvent]
  /** The field lost the focus: the name is kept. */
  nameEnd: []
}>()
const { t } = useI18n()
const workspace = useWorkspaceStore()
</script>

<template>
  <ItemMenu :testid="part ? 'part-menu' : 'chapter-menu'">
    <div
      class="head"
      :class="{ 'drop-into': into }"
      :draggable="draggable"
      @dragstart="emit('drag', $event)"
      @dragend="emit('dragEnd')"
    >
      <button
        type="button"
        class="twist"
        :aria-expanded="open"
        aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
        :aria-label="t('chapterPage.fold', { name: title })"
        :data-testid="part ? 'outline-part-fold' : 'outline-fold'"
        @click="emit('toggle')"
        @keydown="emit('moveKey', $event)"
      >
        <ChevronRight
          :size="14"
          :stroke-width="1.8"
          class="chev"
          :class="{ down: open }"
          aria-hidden="true"
        />
      </button>
      <input
        v-if="naming"
        v-model="draft"
        class="fold name-input"
        :aria-label="t(part ? 'itemMenu.renamePart' : 'itemMenu.renameChapter')"
        :lang="workspace.vault?.project.language"
        :data-testid="part ? 'outline-part-name' : 'outline-chapter-name'"
        @keydown="emit('nameKey', $event)"
        @blur="emit('nameEnd')"
      />
      <a
        v-else
        href="#"
        class="fold"
        :class="{ on }"
        :aria-current="on ? 'page' : undefined"
        aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
        :data-testid="part ? 'outline-part' : 'outline-chapter'"
        @click.prevent="emit('pick', $event)"
        @dblclick.prevent="emit('rename')"
        @auxclick.prevent="(e: MouseEvent) => e.button === 1 && emit('pick', e)"
        @keydown="emit('key', $event)"
      >
        <span class="label">{{ title }}</span>
        <template v-if="part">
          <span class="rule" aria-hidden="true" />
          <span v-if="count !== undefined" class="count" data-testid="outline-part-count">{{
            t('partPage.chapters', { n: count }, count)
          }}</span>
        </template>
        <span v-else-if="news" class="an" data-testid="agent-news-dot" aria-hidden="true" />
      </a>
      <OutlineViewSwitch v-if="viewSwitch" class="view-switch" />
    </div>
    <template #items><ChapterMenuItems :id="id" /></template>
  </ItemMenu>
</template>

<style scoped>
/* The tree's classes around the row still reach it: .part on a part's group, .takes while a drag
   would land in the part, and --inset, how far in the group's rows start. */
.head {
  position: relative;
  display: flex;
  align-items: center;
  border-radius: var(--radius-md);
}
/* The arrow sits where it always did, over the row's start; the row itself opens the page. */
.twist {
  position: absolute;
  left: calc(6px + var(--inset));
  z-index: 1;
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
}
.twist {
  transition: opacity var(--dur-fast, 120ms) var(--ease);
}
.twist:hover .chev {
  color: var(--ink);
}
/* By touch the arrow takes the row's whole height and everything left of the name, out to the
   sheet's edge, so a thumb that lands near it folds rather than opening the chapter's page. */
@media (pointer: coarse) {
  .twist::after {
    content: '';
    position: absolute;
    top: calc((22px - var(--nav-row-dense)) / 2);
    bottom: calc((22px - var(--nav-row-dense)) / 2);
    left: calc(-6px - var(--inset) - 8px);
    right: -8px;
  }
}
.fold {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: calc((var(--nav-row-dense) - 20px) / 2) 10px calc((var(--nav-row-dense) - 20px) / 2)
    calc(28px + var(--inset));
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  font: var(--type-ui-body);
  color: var(--ink);
  text-align: left;
  text-decoration: none;
}
.fold:hover,
.head[data-menu-open] .fold {
  background: var(--nav-hover);
}
/* Named in place: the row's own text, on a field's ground, where the name was. */
.name-input {
  width: 100%;
  margin: 0;
  outline: none;
  background: var(--lift);
  box-shadow: inset 0 0 0 1px var(--focus);
}
.name-input:hover {
  background: var(--lift);
}
.fold.on {
  background: var(--nav-selected);
}
.label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.chev {
  flex: none;
  color: var(--ink-faint);
  transition: transform var(--dur-fast) var(--ease);
}
.chev.down {
  transform: rotate(90deg);
}
/* The way back to lines stays at the end of the first chapter's row. */
.view-switch {
  position: absolute;
  right: 4px;
}
/* Something an outside agent made or changed in a folded chapter, not looked at yet: a ring in the
   AI colour, as on a scene's row. */
.an {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  box-shadow: inset 0 0 0 1.5px var(--ai);
  background: color-mix(in srgb, var(--ai) 35%, transparent);
}
.fold .an {
  margin-left: auto;
}
/* A part is a folder drawn as a divider (docs/design, "Reordering", parts): its name in small
   capitals, quieter than a chapter's, on a hairline that runs to the edge, and its arrow always
   there, as a chapter's is. The current part's name and rule are in ink rather than on the lit
   ground, as they are while a drag would land in the part. */
.part .fold {
  gap: var(--space-2);
}
.part .label {
  flex: none;
  max-width: 70%;
  font: var(--type-ui-label);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ink-muted);
}
.part .rule {
  flex: 1;
  min-width: var(--space-4);
  height: 1px;
  background: var(--line);
}
.part .count {
  flex: none;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.part .fold.on {
  background: transparent;
}
.part .fold.on .label,
.part.takes .label {
  color: var(--ink);
}
.part .fold.on .rule,
.part.takes .rule {
  background: var(--ink-muted);
}
.part .fold:hover,
.part .head[data-menu-open] .fold {
  background: transparent;
}
.part .fold:hover .label {
  color: var(--ink);
}
.part .fold:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
}
/* The way back to lines sits at the end of the first row: the rule stops short of it. */
.part .view-switch ~ .fold,
.part .fold:has(~ .view-switch) {
  padding-right: 36px;
}
/* A chapter or part that takes what is dragged at its end fills as a lit row. */
.head.drop-into {
  background: var(--nav-selected);
}
@media (prefers-reduced-motion: reduce) {
  .chev,
  .twist {
    transition: none;
  }
}
</style>
