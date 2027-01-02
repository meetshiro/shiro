<script setup lang="ts">
import { mainImage, type Entry } from '@shiro/core'
import {
  Folder,
  Images,
  Inbox,
  ListChecks,
  Network,
  Plus,
  SpellCheck,
  TrendingUp,
  Waypoints,
} from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { tabKey, useDeskTabs, type TabTarget } from '../../composables/useDeskTabs'
import { useMediaUrls } from '../../composables/useMediaUrl'
import { useWorld, type OutlineGroup } from '../../composables/useWorld'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'
import { useWorldScanStore } from '../../stores/worldScan'
import EntryFace from './EntryFace.vue'
import { customKindIcon, KIND_ICONS } from './kindIcons'
import { entriesIn, openedWhen } from './worldHome'
import { useNotebookName } from '../../composables/useNotebookName'

// World's home, its first page, as a drive opens on its folders (docs/world/README.md, "Home"):
// World's own pages as chips, a tile per folder with the faces of its first entries and its own New
// (an empty folder's tile offers "New character"; a started one shows + in its corner on hover), and
// the entries and boards opened last. World opens here the first time, and when World is named again
// while it is shown.
const { t, locale } = useI18n()
const notebookName = useNotebookName()
const w = useWorld()
const ui = useUiStore()
const workspace = useWorkspaceStore()
const scan = useWorldScanStore()
const desk = useDeskTabs()

/** Cmd or Ctrl, or the middle button, opens in a new tab; a plain click opens here. */
function pick(e: MouseEvent, target: TabTarget, here: () => void) {
  if (e.metaKey || e.ctrlKey || e.button === 1) void desk.open(tabKey(target), { newTab: true })
  else here()
}
const middle = (e: MouseEvent, target: TabTarget) => e.button === 1 && pick(e, target, () => {})

const groups = computed(() => w.outline.value)
const label = (g: OutlineGroup) => g.own ?? t(`world.kinds.${g.kind}`)
const icon = (g: OutlineGroup) =>
  g.custom ? customKindIcon(g.custom) : g.own ? Folder : KIND_ICONS[g.kind]
const faces = (g: OutlineGroup) => entriesIn(g.nodes).slice(0, 4)
const boards = computed(() => w.boards.value)

/** What a folder's shortcut makes: "New character" for a kind, "New in Factions" for a folder of one's own. */
const newLabel = (g: OutlineGroup) =>
  g.own ? t('world.home.newOf', { name: g.own }) : t(`world.newName.${g.kind}`)
const make = (g: OutlineGroup) => w.create(g.kind, { folder: g.own ?? undefined })

/** World's own pages, as the outline lists them; Research keeps only its style sheet. */
const pages = computed(() => {
  void workspace.worldVersion
  const all = [
    { view: 'map', label: t('world.map.title'), icon: Network, open: w.openMap, count: 0 },
    {
      view: 'continuity',
      label: t('world.continuity.title'),
      icon: ListChecks,
      open: w.openContinuity,
      count: 0,
    },
    {
      view: 'trackers',
      label: t('world.trackers.title'),
      icon: TrendingUp,
      open: w.openTrackers,
      count: 0,
    },
    {
      view: 'threads',
      label: t('world.threadsPage.title'),
      icon: Waypoints,
      open: w.openThreads,
      count: 0,
    },
    {
      view: 'queue',
      label: t('world.scan.queue'),
      icon: Inbox,
      open: w.openQueue,
      count: scan.waiting.length,
    },
    {
      view: 'style',
      label: t('world.kinds.style'),
      icon: SpellCheck,
      open: w.openStyle,
      count: w.world.value?.style.length ?? 0,
    },
  ] as const
  // A Carnet keeps only its relationship map, once it has characters: checks, trackers, the review
  // queue and the style sheet are a book's (docs/specs/2026-12-06-carnet.md).
  if (w.carnet.value)
    return all.filter((p) => p.view === 'map' && !!w.world.value?.list('character').length)
  return all.filter(
    (p) =>
      p.view === 'style' || (!w.research.value && (p.view !== 'threads' || !!workspace.series)),
  )
})

/** What was opened last in World, still there: entries and media boards, the latest first. */
const recent = computed(() => {
  void workspace.worldVersion
  const id = workspace.currentId
  const world = w.world.value
  if (!id || !world) return []
  const out: {
    key: string
    at: number
    name: string
    entry?: Entry
    where: string
    open: () => void
    target: TabTarget
  }[] = []
  for (const v of ui.worldRecent[id] ?? []) {
    if (v.key.startsWith('entry:')) {
      const e = world.get(v.key.slice('entry:'.length))
      if (!e) continue
      const g = groups.value.find((x) => entriesIn(x.nodes).includes(e))
      const where = [g ? label(g) : t(`world.kind.${e.kind}`), e.shelf].filter(Boolean).join(' › ')
      out.push({
        key: v.key,
        at: v.at,
        name: e.name,
        entry: e,
        where,
        open: () => w.openEntry(e.id),
        target: { kind: 'entry', id: e.id },
      })
    } else if (v.key.startsWith('board:')) {
      const b = world.boards.find((x) => x.id === v.key.slice('board:'.length))
      if (!b) continue
      out.push({
        key: v.key,
        at: v.at,
        name: b.name,
        where: t('world.home.board'),
        open: () => w.openBoard(b.id),
        target: { kind: 'board', id: b.id },
      })
    }
    if (out.length === 8) break
  }
  return out
})

const pictures = computed(() =>
  [...groups.value.flatMap(faces), ...recent.value.flatMap((r) => (r.entry ? [r.entry] : []))]
    .map(mainImage)
    .filter((p): p is string => !!p),
)
const urls = useMediaUrls(() => workspace.world?.fs, pictures)
const pic = (e: Entry) => {
  const p = mainImage(e)
  return p ? urls.value[p] : undefined
}
const title = computed(() => notebookName.value)
</script>

<template>
  <div class="world-home" data-testid="world-home">
    <header class="intro">
      <h1>{{ title }}</h1>
    </header>

    <nav class="chips" :aria-label="t('world.home.pages')">
      <a
        v-for="p in pages"
        :key="p.view"
        href="#"
        class="chip tap-tall"
        @click.prevent="pick($event, { kind: 'view', view: p.view }, p.open)"
        @auxclick.prevent="middle($event, { kind: 'view', view: p.view })"
      >
        <component :is="p.icon" :size="16" :stroke-width="1.8" aria-hidden="true" />
        <span>{{ p.label }}</span>
        <span v-if="p.count" class="count">{{ p.count }}</span>
      </a>
    </nav>

    <section class="section" :aria-labelledby="'home-folders'">
      <h2 id="home-folders" class="kicker">{{ t('world.home.folders') }}</h2>
      <div class="tiles">
        <!-- A tile's name is its link, stretched over the whole tile; its New button sits beside the
             link, never inside it, so each keeps its own target and focus. -->
        <div
          v-for="g in groups"
          :key="g.key"
          class="tile"
          :class="{ empty: !g.count }"
          data-testid="world-home-folder"
        >
          <span class="tile-head">
            <span class="tile-icon"
              ><component :is="icon(g)" :size="20" :stroke-width="1.8" aria-hidden="true"
            /></span>
            <span v-if="g.count" class="tile-corner">
              <span class="tile-count">{{ g.count }}</span>
              <button
                type="button"
                class="tile-add tap"
                :aria-label="newLabel(g)"
                :title="newLabel(g)"
                @click="make(g)"
              >
                <Plus :size="16" :stroke-width="1.8" aria-hidden="true" />
              </button>
            </span>
          </span>
          <a
            href="#"
            class="tile-name tile-link"
            :aria-label="`${label(g)}, ${t('world.folderPage.count', { n: g.count }, g.count)}`"
            @click.prevent="pick($event, { kind: 'folder', id: g.key }, () => w.openFolder(g.key))"
            @auxclick.prevent="middle($event, { kind: 'folder', id: g.key })"
            >{{ label(g) }}</a
          >
          <span v-if="g.count" class="faces">
            <EntryFace v-for="e in faces(g)" :key="e.id" :entry="e" :url="pic(e)" />
          </span>
          <button v-else type="button" class="tile-new" @click="make(g)">
            <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />{{ newLabel(g) }}
          </button>
        </div>
        <div v-for="b in boards" :key="b.id" class="tile">
          <span class="tile-head">
            <span class="tile-icon"
              ><Images :size="20" :stroke-width="1.8" aria-hidden="true"
            /></span>
            <span v-if="b.items.length" class="tile-count">{{ b.items.length }}</span>
          </span>
          <a
            href="#"
            class="tile-name tile-link"
            @click.prevent="pick($event, { kind: 'board', id: b.id }, () => w.openBoard(b.id))"
            @auxclick.prevent="middle($event, { kind: 'board', id: b.id })"
            >{{ b.name }}</a
          >
          <span class="faces"
            ><span class="hint">{{ t('world.home.board') }}</span></span
          >
        </div>
      </div>
    </section>

    <section class="section" aria-labelledby="home-recent">
      <h2 id="home-recent" class="kicker">{{ t('world.home.recent') }}</h2>
      <p v-if="!recent.length" class="hint">{{ t('world.home.recentEmpty') }}</p>
      <table v-else class="table" data-testid="world-home-recent">
        <thead>
          <tr>
            <th scope="col">{{ t('world.home.name') }}</th>
            <th scope="col" class="where">{{ t('world.home.folder') }}</th>
            <th scope="col" class="when">{{ t('world.home.opened') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in recent" :key="r.key">
            <td>
              <a
                href="#"
                class="row-name"
                @click.prevent="pick($event, r.target, r.open)"
                @auxclick.prevent="middle($event, r.target)"
              >
                <EntryFace v-if="r.entry" :entry="r.entry" :url="pic(r.entry)" />
                <span v-else class="board-face" aria-hidden="true"
                  ><Images :size="14" :stroke-width="1.6"
                /></span>
                <span class="ell">{{ r.name }}</span>
              </a>
            </td>
            <td class="muted where">{{ r.where }}</td>
            <td class="muted when">{{ openedWhen(r.at, locale) }}</td>
          </tr>
        </tbody>
      </table>
    </section>
  </div>
</template>

<style scoped>
.world-home {
  width: 100%;
  max-width: 660px;
  display: flex;
  flex-direction: column;
  gap: 28px;
  font: var(--type-ui-body);
  color: var(--ink);
}
h1 {
  margin: 0;
  font: var(--type-display);
}
.kicker {
  margin: 0 0 12px;
  font: var(--type-ui-body);
  font-weight: 500;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--ink-muted);
}
.muted {
  color: var(--ink-muted);
}
.hint {
  color: var(--ink-faint);
}
.count {
  color: var(--ink-faint);
  font-variant-numeric: tabular-nums;
}
.ell {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
a {
  color: inherit;
  text-decoration: none;
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 7px 12px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
}
.chip svg {
  color: var(--ink-muted);
}
.chip:hover,
.tile:hover {
  background: var(--hover);
}
.tile:has(.tile-link:focus-visible) {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.tiles {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(168px, 1fr));
  gap: 12px;
}
.tile {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  padding: 14px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
}
.tile-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.tile-icon {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: var(--radius-md);
  background: var(--sheet);
}
.tile-count {
  font: var(--type-ui-heading);
  color: var(--ink-muted);
  font-variant-numeric: tabular-nums;
}
.tile-name {
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* The name's link covers the tile; the New buttons sit above it. */
.tile-link::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
}
.tile-link:focus-visible {
  outline: none;
}
/* A started folder's corner: its count, and + in the same place on hover or focus. */
.tile-corner {
  display: grid;
  place-items: center end;
}
.tile-corner > * {
  grid-area: 1 / 1;
  transition: opacity 120ms ease;
}
.tile-add {
  position: relative;
  z-index: 1;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: var(--radius-md);
  background: var(--sheet);
  color: var(--ink);
  box-shadow: 0 0 0 1px var(--line);
  opacity: 0;
}
.tile:hover .tile-add,
.tile:focus-within .tile-add {
  opacity: 1;
}
.tile:hover .tile-corner .tile-count,
.tile:focus-within .tile-corner .tile-count {
  opacity: 0;
}
.tile-add:hover {
  box-shadow: 0 0 0 1px var(--ink-muted);
}
/* Without hover (touch), the + stays shown beside the count. */
@media (hover: none) {
  .tile-corner {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .tile-add {
    opacity: 1;
  }
  .tile .tile-corner .tile-count {
    opacity: 1;
  }
}
/* An empty folder's own first step. */
.tile-new {
  position: relative;
  z-index: 1;
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  min-height: 28px;
  padding: 3px 10px;
  border: 1px dashed var(--line-strong);
  border-radius: var(--radius-md);
  background: transparent;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.tile-new:hover {
  border-color: var(--ink);
  color: var(--ink);
}
.faces {
  display: flex;
  align-items: center;
  min-height: 28px;
}
.faces .face {
  margin-right: -4px;
  background: var(--sheet);
  box-shadow: 0 0 0 2px var(--sheet-sunken);
}
.tile:hover .faces .face {
  box-shadow: 0 0 0 2px var(--hover);
}
.faces .hint {
  font: var(--type-ui-meta);
}
.table {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
}
.table th {
  padding: 0 8px 8px;
  border-bottom: 1px solid var(--line);
  text-align: left;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.table td {
  padding: 6px 8px;
  border-bottom: 1px solid var(--line);
}
.where {
  width: 32%;
}
.when {
  width: 20%;
}
.row-name {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  padding: 2px 0;
}
.row-name:hover .ell {
  text-decoration: underline;
}
.board-face {
  flex: none;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: var(--radius-sm);
  background: var(--sheet-sunken);
  color: var(--ink-faint);
}
a:focus-visible,
button:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
@media (max-width: 640px) {
  .where {
    display: none;
  }
}
</style>
