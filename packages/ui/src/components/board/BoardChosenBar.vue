<script setup lang="ts">
import { actionTitle } from '@shiro/ai'
import { langOf, statusesFor } from '@shiro/core'
import {
  ChevronDown,
  CircleDot,
  Combine,
  FolderInput,
  FolderPlus,
  MoreHorizontal,
  Plus,
  Star,
  StarOff,
  Tag,
  Trash2,
  X,
} from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import type { BoardColumn } from '../../composables/useBoard'
import { useBoardUndo } from '../../composables/useBoardUndo'
import { useSceneMenu } from '../../composables/useSceneMenu'
import { useScenePatch } from '../../composables/useScenePatch'
import { statusTone } from '../../composables/statusSteps'
import { useActionsStore } from '../../stores/actions'
import { useAiStore } from '../../stores/ai'
import { useBookmarksStore } from '../../stores/bookmarks'
import { useNoticesStore } from '../../stores/notices'
import { useWorkspaceStore } from '../../stores/workspace'
import AiMark from '../base/AiMark.vue'
import MenuRow from '../menu/MenuRow.vue'
import MenuSubRow from '../menu/MenuSubRow.vue'

// The bar of scenes picked together on the Board (docs/board, "Several cards"), shaped like the bar
// over selected text: the count with its ×, then Move to, Status, Label, Merge, Analyze (Shiro's,
// so the ensō and the AI tint), Trash and More. Every change to several scenes is one entry of the
// history, so one Undo takes it back; Escape clears the picks and Delete moves them to the trash.
const props = defineProps<{ ids: string[]; columns: BoardColumn[] }>()
const emit = defineEmits<{ done: []; merged: [id: string] }>()
const { t, n, locale } = useI18n()
const workspace = useWorkspaceStore()
const m = useSceneMenu()
const { patchScenes, mayEdit } = useScenePatch()
const boardUndo = useBoardUndo()
const notices = useNoticesStore()
const actions = useActionsStore()
const ai = useAiStore()
const bookmarks = useBookmarksStore()
const rights = m.rights

/** The picked scenes in the book's order. */
const ordered = computed(() => {
  void workspace.version
  const at = new Map((workspace.vault?.scenes() ?? []).map((s, i) => [s.id, i]))
  return [...props.ids].sort((a, b) => (at.get(a) ?? 0) - (at.get(b) ?? 0))
})
const metaOf = (id: string) => workspace.vault?.node(id)?.meta ?? {}
/** The value every picked scene shares, or '' when they differ. */
function shared(key: string): string {
  const vals = new Set(props.ids.map((id) => String(metaOf(id)[key] ?? '')))
  return vals.size === 1 ? [...vals][0]! : ''
}
const undo = () => ({ label: t('board.undo.undo'), run: () => void boardUndo.undo() })
function say(text: string) {
  notices.say({ text, key: 'board-chosen', action: undo() })
}

// ---------------------------------------------------------------- move

const folderOf = (id: string) => workspace.vault?.parentOf(id)?.path ?? ''
const chapters = computed(() => props.columns.filter((c) => !c.loose))
const mayMoveTo = (c: BoardColumn) =>
  props.ids.every((id) => rights.value.move(folderOf(id), c.folder.path))
/** Sends the scenes to the end of a chapter, in the book's order, as one change. */
async function moveTo(c: BoardColumn) {
  const v = workspace.vault
  if (!v || !mayMoveTo(c)) return
  const ids = ordered.value
  await v.history.batch({}, async () => {
    for (const id of ids) {
      const kids = v.node(c.folder.id)?.children ?? []
      await v.move(id, c.folder.id, kids.filter((k) => k.id !== id).length)
    }
  })
  workspace.touch()
  say(t('board.drag.movedMany', { n: ids.length, chapter: c.title }))
  emit('done')
}

// ---------------------------------------------------------------- status and label

const editable = computed(() => props.ids.filter(mayEdit))
const statuses = computed(() => {
  void workspace.version
  const list = workspace.vault ? statusesFor(workspace.vault.project) : []
  return list.map((name, i) => ({ name, tone: statusTone(i, list.length) }))
})
const labels = computed(() => workspace.labels)
const status = computed(() => {
  void workspace.version
  return shared('status')
})
const label = computed(() => {
  void workspace.version
  return shared('label')
})
async function setStatus(value: string) {
  await patchScenes(editable.value, { status: value || undefined })
  say(
    t(
      'board.chosenBar.statusSet',
      { n: editable.value.length, status: value },
      editable.value.length,
    ),
  )
}
async function setLabel(value: string) {
  await patchScenes(editable.value, { label: value || undefined })
  say(
    value
      ? t(
          'board.chosenBar.labelSet',
          { n: editable.value.length, label: value },
          editable.value.length,
        )
      : t('board.chosenBar.labelCleared', { n: editable.value.length }, editable.value.length),
  )
}

// ---------------------------------------------------------------- merge, Shiro, trash, more

async function merge() {
  const id = await m.merge(ordered.value)
  if (id) emit('merged', id)
}
const analyze = computed(() =>
  ai.toolsOff
    ? []
    : actions.on('analyze', 'analyze').filter((a) => a.input.scopes.includes('scene')),
)
function analyzeAll(a: (typeof analyze.value)[number]) {
  const ids = ordered.value
  emit('done')
  void actions.start(a, { scene: ids[0] }, 'scene', ids)
}
const trashable = computed(() => props.ids.filter(m.mayTrash))
/** Moves the scenes to the book's trash as one change, with Undo in the notice; never asks. */
async function trash() {
  const v = workspace.vault
  const ids = trashable.value
  if (!v || !ids.length) return
  await v.history.batch({}, async () => {
    for (const id of ids) await v.trash(id)
  })
  workspace.touch()
  say(t('itemMenu.trashed', { n: n(ids.length, 'count') }, ids.length))
  emit('done')
}
const starred = computed(() => props.ids.every((id) => bookmarks.has({ kind: 'doc', id })))
const inAll = (c: { ids: string[] }) => props.ids.every((id) => c.ids.includes(id))

// Escape clears the picks and Delete or Backspace trashes them, from a card, the bar or nowhere in
// particular: never while typing, from a List cell (where Delete empties the cell) or with a menu
// open (its own Escape closes it first).
function onKey(e: KeyboardEvent) {
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return
  const el = e.target as HTMLElement | null
  const fromCard =
    !el || el === document.body || !!el.closest('.slot, [data-testid="board-chosen"]')
  if (!fromCard || document.querySelector('[role="menu"]')) return
  if (e.key === 'Escape') emit('done')
  else if ((e.key === 'Delete' || e.key === 'Backspace') && trashable.value.length) void trash()
  else return
  e.preventDefault()
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <div
    class="chosen-bar"
    role="toolbar"
    :aria-label="t('board.chosen', { n: ids.length })"
    data-testid="board-chosen"
  >
    <span class="count"
      >{{ t('board.chosenBar.count', { n: n(ids.length, 'count') }, ids.length)
      }}<button
        type="button"
        class="clear"
        :aria-label="t('board.chosenBar.clear')"
        :title="`${t('board.chosenBar.clear')} (Esc)`"
        data-testid="chosen-clear"
        @click="emit('done')"
      >
        <X :size="14" :stroke-width="1.8" aria-hidden="true" /></button
    ></span>
    <span class="sep" aria-hidden="true" />

    <DropdownMenuRoot v-if="chapters.length">
      <DropdownMenuTrigger class="act" data-testid="chosen-move">
        <FolderInput :size="16" :stroke-width="1.8" aria-hidden="true" />{{
          t('board.chosenBar.moveTo')
        }}<ChevronDown class="chev" :size="12" :stroke-width="2" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent class="shiro-menu chosen-menu" side="top" :side-offset="8">
          <DropdownMenuItem
            v-for="c in chapters"
            :key="c.key"
            class="shiro-menu-item"
            :disabled="!mayMoveTo(c)"
            data-testid="chosen-move-to"
            @select="moveTo(c)"
          >
            <span v-if="c.number" class="num">{{ c.number }}</span
            ><span class="shiro-menu-text">{{ c.title }}</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </DropdownMenuRoot>

    <DropdownMenuRoot v-if="editable.length && statuses.length">
      <DropdownMenuTrigger class="act" data-testid="chosen-status">
        <CircleDot :size="16" :stroke-width="1.8" aria-hidden="true" />{{ t('scene.status')
        }}<ChevronDown class="chev" :size="12" :stroke-width="2" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent class="shiro-menu chosen-menu" side="top" :side-offset="8">
          <DropdownMenuRadioGroup
            :model-value="status"
            @update:model-value="(v) => setStatus(String(v))"
          >
            <DropdownMenuRadioItem
              v-for="s in statuses"
              :key="s.name"
              :value="s.name"
              class="shiro-menu-item with-icon"
              data-testid="chosen-status-option"
            >
              <span class="dot" :style="{ background: s.tone }" aria-hidden="true" />
              <span class="shiro-menu-text">{{ s.name }}</span>
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </DropdownMenuRoot>

    <DropdownMenuRoot v-if="editable.length && labels.length">
      <DropdownMenuTrigger class="act" data-testid="chosen-label">
        <Tag :size="16" :stroke-width="1.8" aria-hidden="true" />{{ t('scene.label')
        }}<ChevronDown class="chev" :size="12" :stroke-width="2" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent class="shiro-menu chosen-menu" side="top" :side-offset="8">
          <DropdownMenuRadioGroup
            :model-value="label"
            @update:model-value="(v) => setLabel(String(v))"
          >
            <DropdownMenuRadioItem
              v-for="l in labels"
              :key="l.name"
              :value="l.name"
              class="shiro-menu-item with-icon"
              data-testid="chosen-label-option"
            >
              <span
                class="dot"
                :style="{ background: `var(--label-${l.color})` }"
                aria-hidden="true"
              />
              <span class="shiro-menu-text">{{ l.name }}</span>
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator class="shiro-menu-sep" />
          <DropdownMenuItem class="shiro-menu-item with-icon" @select="setLabel('')">
            <span class="dot none" aria-hidden="true" />
            <span class="shiro-menu-text">{{ t('scene.noLabel') }}</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </DropdownMenuRoot>

    <template v-if="m.mayMerge(ids)">
      <span class="sep" aria-hidden="true" />
      <button type="button" class="act" data-testid="chosen-merge" @click="merge">
        <Combine :size="16" :stroke-width="1.8" aria-hidden="true" />{{ t('board.merge') }}
      </button>
    </template>

    <template v-if="analyze.length">
      <span class="sep" aria-hidden="true" />
      <DropdownMenuRoot>
        <DropdownMenuTrigger class="act ask" data-ai-action data-testid="chosen-analyze">
          <AiMark :size="16" />{{ t('inline.analyze')
          }}<ChevronDown class="chev" :size="12" :stroke-width="2" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent class="shiro-menu chosen-menu" side="top" :side-offset="8">
            <DropdownMenuItem
              v-for="a in analyze"
              :key="a.key"
              class="shiro-menu-item"
              @select="analyzeAll(a)"
              >{{ actionTitle(a, langOf(locale)) }}</DropdownMenuItem
            >
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </DropdownMenuRoot>
    </template>

    <span class="sep" aria-hidden="true" />
    <button
      v-if="trashable.length"
      type="button"
      class="act icon danger"
      :aria-label="t('itemMenu.trashScenes', { n: n(trashable.length, 'count') }, trashable.length)"
      :title="`${t('itemMenu.trashScenes', { n: n(trashable.length, 'count') }, trashable.length)} (Delete)`"
      data-testid="chosen-trash"
      @click="trash"
    >
      <Trash2 :size="16" :stroke-width="1.8" aria-hidden="true" />
    </button>
    <DropdownMenuRoot>
      <DropdownMenuTrigger
        class="act icon"
        :aria-label="t('board.chosenBar.more')"
        :title="t('board.chosenBar.more')"
        data-testid="chosen-more"
      >
        <MoreHorizontal :size="16" :stroke-width="1.8" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent class="shiro-menu chosen-menu" side="top" align="end" :side-offset="8">
          <MenuSubRow v-if="rights.book" :icon="FolderPlus" :label="t('board.addTo')" side="left">
            <DropdownMenuItem
              v-for="c in m.manual.value"
              :key="c.id"
              class="shiro-menu-item"
              @select="m.toggleInCollection(c, ids)"
            >
              {{ inAll(c) ? t('board.removeFrom', { name: c.name }) : c.name }}
            </DropdownMenuItem>
            <DropdownMenuItem class="shiro-menu-item with-icon" @select="m.newCollection([...ids])">
              <Plus :size="16" :stroke-width="1.8" aria-hidden="true" />{{
                t('board.newCollection')
              }}
            </DropdownMenuItem>
          </MenuSubRow>
          <MenuRow
            :icon="starred ? StarOff : Star"
            :label="starred ? t('bookmarks.remove') : t('bookmarks.add')"
            @select="m.toggleBookmarks(ids)"
          />
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </DropdownMenuRoot>
  </div>
</template>

<style scoped>
/* The text toolbar's shape (SceneEditor .shiro-bar): a lifted sheet with a hairline, radius-md, its
   buttons concentric inside it, thin separators between groups. It sits at the foot of the Board's
   sheet, centred on it, so an open chat or panel beside the Board never covers it. */
.chosen-bar {
  position: absolute;
  left: 50%;
  bottom: 24px;
  z-index: 40;
  display: flex;
  align-items: center;
  gap: 2px;
  max-width: calc(100% - 32px);
  padding: 4px;
  transform: translateX(-50%);
  border-radius: var(--radius-md);
  background: var(--lift);
  box-shadow:
    0 0 0 1px var(--edge),
    var(--shadow-float);
  font: var(--type-ui-body-strong);
  color: var(--ink);
  white-space: nowrap;
}
.count {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0 2px 0 10px;
  line-height: 30px;
}
.clear {
  display: inline-grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border: 0;
  border-radius: calc(var(--radius-md) - 4px);
  background: transparent;
  color: var(--ink-muted);
}
.clear:hover {
  background: var(--hover);
  color: var(--ink);
}
.act {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 10px;
  border: 0;
  border-radius: calc(var(--radius-md) - 4px);
  background: transparent;
  font: var(--type-ui-body-strong);
  line-height: 30px;
  color: var(--ink);
}
.act:hover,
.act[data-state='open'] {
  background: var(--hover);
}
.act.icon {
  width: 30px;
  padding: 0;
  justify-content: center;
}
.act.danger:hover {
  color: var(--danger);
}
.act .chev {
  margin-left: -2px;
  opacity: 0.6;
}
/* Shiro's button, as Ask Shiro on the text toolbar: the AI tint, the ensō in the AI colour. */
.act.ask {
  background: var(--ai-soft);
}
.act.ask:hover,
.act.ask[data-state='open'] {
  box-shadow: inset 0 0 0 1.5px var(--ai);
}
.sep {
  flex: none;
  width: 1px;
  height: 18px;
  margin: 0 4px;
  background: var(--line);
}
.chosen-menu .dot {
  flex: none;
  width: 8px;
  height: 8px;
  margin: 0 3px;
  border-radius: 50%;
}
.chosen-menu .dot.none {
  box-shadow: inset 0 0 0 1.5px var(--ink-faint, var(--ink-muted));
}
.chosen-menu .num {
  min-width: 18px;
  margin-right: 6px;
  color: var(--ink-muted);
  font-variant-numeric: tabular-nums;
}
@media (max-width: 599px) {
  .chosen-bar {
    bottom: calc(12px + env(safe-area-inset-bottom, 0px));
    overflow-x: auto;
    scrollbar-width: none;
  }
}
</style>
