<script setup lang="ts">
import { useElementSize } from '@vueuse/core'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import DropSpot from '../../components/base/DropSpot.vue'
import ResizeGrip from '../../components/base/ResizeGrip.vue'
import OutlineSheet from '../../components/shell/OutlineSheet.vue'
import PlaceButton from '../../components/shell/PlaceButton.vue'
import CastCard from '../../components/world/CastCard.vue'
import EntryPage from '../../components/world/EntryPage.vue'
import MediaBoardView from '../../components/world/MediaBoardView.vue'
import MediaDraftPage from '../../components/world/create/MediaDraftPage.vue'
import StyleSheetView from '../../components/world/StyleSheetView.vue'
import WorldContinuity from '../../components/world/WorldContinuity.vue'
import WorldTrackers from '../../components/world/WorldTrackers.vue'
import WorldThreads from '../../components/world/WorldThreads.vue'
import WorldMap from '../../components/world/WorldMap.vue'
import WorldOutline from '../../components/world/WorldOutline.vue'
import WorldQueue from '../../components/world/WorldQueue.vue'
import WorldFolder from '../../components/world/WorldFolder.vue'
import WorldHome from '../../components/world/WorldHome.vue'
import { useNotebookName } from '../../composables/useNotebookName'
import { useWorld, worldPlace, type OutlineGroup } from '../../composables/useWorld'
import { usePresenceStore } from '../../stores/presence'
import { PANEL_WIDTHS, useUiStore } from '../../stores/ui'
import { useBackend } from '../../backend/types'
import { useWorkspaceStore } from '../../stores/workspace'

// World (fiction) and Research (non-fiction, memoir) share one engine; the project type sets the
// label and the default kinds (board AppWorld, AppResearch, AppMedia). The outline sits at the left,
// where Write keeps its chapter outline; short of room (a phone, a narrow window) it gives way, as
// Write's does, to the page's place at the header's left end ("Characters › Nadia"), which opens it
// as a sheet over the page (PlaceButton, OutlineSheet).
defineProps<{ kind: 'world' | 'research' }>()
const { t } = useI18n()
const workspace = useWorkspaceStore()
const cloud = useBackend().cloud ?? null
const ui = useUiStore()
const w = useWorld()
const root = ref<HTMLElement>()
const { width } = useElementSize(root)
const compact = computed(() => width.value > 0 && width.value < 640)
const showOutline = ref(false)
// Picking something in the sheet closes it, and so does the outline finding room beside the page.
watch(
  () => w.selection.value,
  () => (showOutline.value = false),
)
watch(compact, (on) => {
  if (!on) showOutline.value = false
})
const notebookName = useNotebookName()

// A Carnet keeps what Home shows of it (its pages, the page last open) in its summary, written a
// moment after the World changes (docs/specs/2026-12-06-carnet.md).
// Home's "last changed" follows a page changing, not the Carnet being opened or read: `edited` is
// true once the World changed after this Carnet was first seen here.
let summaryTimer: ReturnType<typeof setTimeout> | null = null
let seen: { vault: unknown; version: number } | null = null
let edited = false
watch(
  () => [workspace.worldVersion, w.selection.value] as const,
  () => {
    const v = workspace.vault
    const world = w.world.value
    if (!v?.isCarnet || !world) return
    if (seen?.vault !== v) edited = false
    else if (seen.version !== workspace.worldVersion) edited = true
    seen = { vault: v, version: workspace.worldVersion }
    if (summaryTimer) clearTimeout(summaryTimer)
    summaryTimer = setTimeout(() => {
      const e = w.entry.value
      const changed = edited
      edited = false
      const pages = world.list(undefined, { pages: true }).length
      const last = e ? { id: e.id, name: e.name } : undefined
      void v.writeCarnetSummary(pages, last, { edited: changed }).catch(() => undefined)
      // A cloud Carnet's card on Home reads both from this device (cloud.noteCarnet).
      const id = workspace.currentId
      if (id && cloud?.isCloud(id) && workspace.vault === v) cloud.noteCarnet(id, pages, last)
    }, 1500)
  },
  { immediate: true },
)
onBeforeUnmount(() => summaryTimer && clearTimeout(summaryTimer))
const groupName = (g: OutlineGroup) => g.own ?? t(`world.kinds.${g.kind}`)
/** What the page shows, for its place in the header: the folder that holds it, and its name. */
const place = computed((): { parent?: string; name: string } => {
  const s = w.selection.value
  if (s.type === 'entry') {
    const e = w.entry.value
    const g = e ? w.outline.value.find((x) => x.folder === e.folder) : undefined
    return { parent: g ? groupName(g) : undefined, name: e?.name ?? '' }
  }
  if (s.type === 'board') return { parent: t('world.kinds.media'), name: board.value?.name ?? '' }
  if (s.type === 'folder') return { name: folder.value ? groupName(folder.value) : '' }
  if (s.type === 'style') return { name: t('world.kinds.style') }
  if (s.type === 'map') return { name: t('world.map.title') }
  if (s.type === 'continuity') return { name: t('world.continuity.title') }
  if (s.type === 'trackers') return { name: t('world.trackers.title') }
  if (s.type === 'threads') return { name: t('world.threadsPage.title') }
  if (s.type === 'queue') return { name: t('world.scan.queue') }
  return { name: notebookName.value }
})
// The entries and boards opened here make the home's Recent list.
watch(
  () => [workspace.currentId, w.selection.value] as const,
  ([project, s]) => {
    if (project && (s.type === 'entry' || s.type === 'board'))
      ui.visitWorld(project, `${s.type}:${s.id}`)
  },
  { immediate: true },
)
// The page open here, shared with the others in a cloud book, so whoever follows comes along.
const presence = usePresenceStore()
watch(
  () => [presence.project, worldPlace(w.selection.value)] as const,
  ([, place]) => presence.inWorld(place),
  { immediate: true },
)
onBeforeUnmount(() => presence.inWorld(null))
const folder = computed(() => {
  const s = w.selection.value
  return s.type === 'folder' ? w.outline.value.find((g) => g.key === s.key) : undefined
})
// The sheet's header floats over the lens, as in Write, so the outline starts at the top. The page
// keeps the header's height clear only while the header holds something ("Facts as of" in a series,
// the "Claims need a source" chip in Research); otherwise it rises level with the outline.
const headerFull = computed(
  () =>
    w.research.value ||
    (workspace.series?.members.filter((m) => m.kind === 'book').length ?? 0) > 1,
)
const board = computed(() => {
  const s = w.selection.value
  return s.type === 'board' ? w.boards.value.find((b) => b.id === s.id) : undefined
})
</script>

<template>
  <div ref="root" class="world" :class="{ compact, 'header-full': headerFull }">
    <Teleport to="#lens-place" defer>
      <PlaceButton
        :shown="compact"
        :open="showOutline"
        :parent="place.parent"
        :name="place.name"
        :label="`${t('world.outline.show')}: ${place.parent ? `${place.parent}, ` : ''}${place.name}`"
        testid="world-place"
        @toggle="showOutline = !showOutline"
      />
    </Teleport>
    <OutlineSheet v-model:open="showOutline" :title="notebookName" testid="world-outline-sheet">
      <WorldOutline />
    </OutlineSheet>
    <div
      v-if="!compact"
      class="outline-col pane-edge-end"
      :style="{ '--nav-width': `${ui.panelWidth('worldNav')}px` }"
    >
      <WorldOutline class="outline-fill" />
      <!-- Files dropped on a folder land in it; anywhere else in the outline, at the root. The
           rows show where, so the spot keeps no veil. -->
      <DropSpot
        :label="
          t('world.drop.root', { name: t(w.research.value ? 'lens.research' : 'lens.world') })
        "
        :items="() => true"
        item-label=""
        quiet
      />
      <ResizeGrip
        side="end"
        :width="ui.panelWidth('worldNav')"
        :min="PANEL_WIDTHS.worldNav.min"
        :max="PANEL_WIDTHS.worldNav.max"
        :initial="PANEL_WIDTHS.worldNav.default"
        :label="t('panels.resizeOutline')"
        quiet
        data-testid="world-outline-grip"
        @update:width="ui.setPanelWidth('worldNav', $event)"
      />
    </div>
    <div class="page">
      <CastCard
        v-if="
          workspace.series &&
          workspace.bookIndex &&
          !w.research.value &&
          w.selection.value.type === 'entry'
        "
      />
      <EntryPage v-if="w.entry.value" :key="w.entry.value.id" :entry="w.entry.value" />
      <MediaBoardView v-else-if="board" :key="board.id" :board="board" />
      <MediaDraftPage
        v-else-if="w.selection.value.type === 'create'"
        :id="w.selection.value.id"
        :key="w.selection.value.id"
      />
      <StyleSheetView v-else-if="w.selection.value.type === 'style'" />
      <WorldMap v-else-if="w.selection.value.type === 'map'" />
      <WorldContinuity v-else-if="w.selection.value.type === 'continuity'" />
      <WorldTrackers v-else-if="w.selection.value.type === 'trackers'" />
      <WorldThreads v-else-if="w.selection.value.type === 'threads'" />
      <WorldQueue v-else-if="w.selection.value.type === 'queue'" />
      <WorldFolder v-else-if="folder" :key="folder.key" :group="folder" />
      <WorldHome v-else-if="w.selection.value.type === 'home'" />
    </div>
  </div>
</template>

<style scoped>
.world {
  position: relative;
  flex: 1;
  /* As wide as the sheet, never as a page's widest row: that width is what says whether the outline
     has room, and a long row of the Checks used to push a phone into the two column layout. */
  min-width: 0;
  min-height: 0;
  display: flex;
  gap: 28px;
  padding: 12px 16px 0 var(--nav-inset);
}
.outline-col {
  flex: 0 0 var(--nav-width);
  width: var(--nav-width);
}
/* Beside the page the outline is a column with a grip on its right edge; the list scrolls inside. */
div.outline-col {
  position: relative;
  display: flex;
  min-height: 0;
}
/* The outline's list is the element that takes the class: it fills the column, as wide as the grip
   leaves it. */
div.outline-col > :deep(.outline-fill) {
  flex: 1;
  min-width: 0;
  min-height: 0;
}
.world > .outline-col.pane-edge-end {
  padding-right: 12px;
}
.page {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 36px;
  overflow-y: auto;
  /* Never sideways: on a phone a wide note or a drop veil made the whole page pan, labels cut off
     on the left. What is wider (a table) scrolls in itself. */
  overflow-x: hidden;
  /* Clear on the right of the drawer's button in the sheet's corner, which floats beside the
     entry's star and menu now that the header no longer pushes the page down. */
  padding: 8px 36px 80px 8px;
}
.header-full .page {
  padding-top: calc(var(--sheet-header-h) - 4px);
}
/* Short of room the outline is in a sheet: the page takes the whole width. On a phone it keeps the
   sheet's own margins, so cards and entries are not squeezed. */
.compact {
  padding-left: 16px;
}
@media (max-width: 640px) {
  .compact {
    padding: 12px var(--space-4) 0;
  }
  .compact .page {
    padding: 8px 0 80px;
  }
}
</style>
