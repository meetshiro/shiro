<script setup lang="ts">
import { langOf } from '@shiro/core'
import { gregorian, mainImage, sceneInfo, storyTimes, type Entry } from '@shiro/core'
import { ChevronRight, Folder, LayoutGrid, List, Plus } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { tabKey, useDeskTabs } from '../../composables/useDeskTabs'
import { useMediaUrls } from '../../composables/useMediaUrl'
import { useWorld, type OutlineGroup } from '../../composables/useWorld'
import { useWorkspaceStore } from '../../stores/workspace'
import EntryFace from './EntryFace.vue'
import { shelvesOf, subtitleOf } from './worldHome'
import { useNotebookName } from '../../composables/useNotebookName'
import { useRouter } from 'vue-router'
import CalendarMonths from './CalendarMonths.vue'
import WhoKnowsWhat from './WhoKnowsWhat.vue'
import PageFaces from '../shell/PageFaces.vue'

// One folder of the World as a page, as a drive opens a folder: the way back to World's home, the
// folder's entries as picture cards (or a list), grouped by shelf, and New for one more. The folder's
// row in the outline and its tile on the home open it; its arrow in the outline still folds it.
const props = defineProps<{ group: OutlineGroup }>()
const { t, locale } = useI18n()
const notebookName = useNotebookName()
const w = useWorld()
const workspace = useWorkspaceStore()
const desk = useDeskTabs()

const name = computed(() => props.group.own ?? t(`world.kinds.${props.group.kind}`))
/** Research's Claims folder can show only the claims that need a source; the switch stays while on. */
const claims = computed(() => w.research.value && !props.group.own && props.group.kind === 'claim')
const flagged = computed(() => new Set(w.needSource.value))
const showSwitch = computed(() => claims.value && (flagged.value.size > 0 || w.claimsOnly.value))
const shelves = computed(() => {
  const all = shelvesOf(props.group)
  if (!claims.value || !w.claimsOnly.value) return all
  return all
    .map((s) => ({ ...s, entries: s.entries.filter((e) => flagged.value.has(e)) }))
    .filter((s) => s.entries.length)
})
const all = computed(() => shelves.value.flatMap((s) => s.entries))
const paths = computed(() => all.value.map(mainImage).filter((p): p is string => !!p))
const urls = useMediaUrls(() => workspace.world?.fs, paths)
const pic = (e: Entry) => {
  const p = mainImage(e)
  return p ? urls.value[p] : undefined
}
const subtitle = (e: Entry) => subtitleOf(e, workspace.asOfBook) || t(`world.kind.${e.kind}`)

/** Grid or list, the same for every folder, kept in this browser. */
const VIEW_KEY = 'shiro.world.folderView'
function savedView(): 'grid' | 'list' {
  try {
    return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'grid'
  } catch {
    return 'grid'
  }
}
const view = ref(savedView())
watch(view, (v) => {
  try {
    localStorage.setItem(VIEW_KEY, v)
  } catch {
    // The choice lasts for this visit.
  }
})

function open(e: MouseEvent, entry: Entry) {
  if (e.metaKey || e.ctrlKey || e.button === 1)
    void desk.open(tabKey({ kind: 'entry', id: entry.id }), { newTab: true })
  else w.openEntry(entry.id)
}
/**
 * A book dated in ISO dates with no calendar of its own: its Calendars folder shows the scenes on
 * the Gregorian calendar, as the calendar entry's page shows a calendar's.
 */
const router = useRouter()
const isoMonths = computed(() => {
  void workspace.version
  const v = workspace.vault
  if (props.group.own || props.group.kind !== 'calendar' || !v || workspace.calendar) return null
  const dated = storyTimes(v.scenes().map((s) => sceneInfo(s).storyTime)).some(
    (x) => x?.kind === 'date',
  )
  return dated ? gregorian(langOf(locale.value)) : null
})
function openScene(id: string) {
  void router.push({
    name: 'lens',
    params: { projectId: workspace.currentId, lens: 'write' },
    query: { scene: id },
  })
}
const create = (shelf = '') =>
  void w.create(props.group.kind, { folder: props.group.own ?? undefined, shelf })
</script>

<template>
  <div class="world-folder" data-testid="world-folder">
    <header class="top">
      <nav class="crumb" :aria-label="t('lens.world')">
        <a href="#" class="back tap-tall" @click.prevent="w.openHome">{{ notebookName }}</a>
        <ChevronRight :size="16" :stroke-width="1.8" aria-hidden="true" />
        <span aria-current="page">{{ name }}</span>
      </nav>
      <div class="tools">
        <!-- Who is here first, then the folder's own tools, as in Write's header. -->
        <PageFaces />
        <div
          v-if="showSwitch"
          class="seg text"
          role="radiogroup"
          :aria-label="t('research.whichClaims')"
          data-testid="claims-filter"
        >
          <button
            type="button"
            role="radio"
            :aria-checked="!w.claimsOnly.value"
            @click="w.filterClaims(false)"
          >
            {{ t('research.allClaims') }}
          </button>
          <button
            type="button"
            role="radio"
            :aria-checked="w.claimsOnly.value"
            @click="w.filterClaims(true)"
          >
            {{ t('research.needSourceShort', { n: flagged.size }) }}
          </button>
        </div>
        <div class="seg" role="radiogroup" :aria-label="t('world.folderPage.view')">
          <button
            type="button"
            role="radio"
            class="tap-tall"
            :aria-checked="view === 'grid'"
            :aria-label="t('world.folderPage.grid')"
            :title="t('world.folderPage.grid')"
            data-testid="folder-view-grid"
            @click="view = 'grid'"
          >
            <LayoutGrid :size="16" :stroke-width="1.8" aria-hidden="true" />
          </button>
          <button
            type="button"
            role="radio"
            class="tap-tall"
            :aria-checked="view === 'list'"
            :aria-label="t('world.folderPage.list')"
            :title="t('world.folderPage.list')"
            data-testid="folder-view-list"
            @click="view = 'list'"
          >
            <List :size="16" :stroke-width="1.8" aria-hidden="true" />
          </button>
        </div>
        <button type="button" class="new tap-tall" data-testid="folder-new" @click="create()">
          <Plus :size="16" :stroke-width="1.8" aria-hidden="true" />{{
            group.own ? t('world.folderPage.new') : t(`world.kind.${group.kind}`)
          }}
        </button>
      </div>
    </header>

    <div class="intro">
      <h1>{{ name }}</h1>
      <p class="lede">{{ t('world.folderPage.count', { n: group.count }, group.count) }}</p>
    </div>

    <WhoKnowsWhat v-if="group.kind === 'secret' && !group.own" />

    <section v-if="isoMonths" class="iso" data-testid="iso-months">
      <p class="hint">{{ t('world.calendarMonths.iso') }}</p>
      <CalendarMonths :calendar="isoMonths" iso @open="openScene" />
    </section>

    <p v-if="!all.length" class="hint">
      {{
        claims && w.claimsOnly.value
          ? t('research.allSourced')
          : t('world.folderPage.empty', { name })
      }}
    </p>

    <section v-for="s in shelves" :key="s.shelf" class="shelf" :aria-label="s.name || name">
      <h2 v-if="s.shelf" class="kicker">
        <Folder :size="14" :stroke-width="1.8" aria-hidden="true" />{{ s.name }}
      </h2>
      <div v-if="view === 'grid'" class="cards">
        <button
          type="button"
          class="card add"
          :aria-label="t('world.home.newOf', { name: s.name || name })"
          @click="create(s.shelf)"
        >
          <Plus :size="20" :stroke-width="1.8" aria-hidden="true" />
          <span>{{ t('world.folderPage.new') }}</span>
        </button>
        <a
          v-for="e in s.entries"
          :key="e.id"
          href="#"
          class="card"
          data-testid="folder-entry"
          @click.prevent="open($event, e)"
          @auxclick.prevent="$event.button === 1 && open($event, e)"
        >
          <EntryFace :entry="e" :url="pic(e)" card />
          <span class="card-name">{{ e.name }}</span>
          <span class="card-meta">{{ subtitle(e) }}</span>
        </a>
      </div>
      <ul v-else class="rows">
        <li v-for="e in s.entries" :key="e.id">
          <a
            href="#"
            class="row"
            data-testid="folder-entry"
            @click.prevent="open($event, e)"
            @auxclick.prevent="$event.button === 1 && open($event, e)"
          >
            <EntryFace :entry="e" :url="pic(e)" />
            <span class="row-name">{{ e.name }}</span>
            <span class="row-meta">{{ subtitle(e) }}</span>
          </a>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.world-folder {
  width: 100%;
  max-width: 960px;
  display: flex;
  flex-direction: column;
  gap: 24px;
  font: var(--type-ui-body);
  color: var(--ink);
}
a {
  color: inherit;
  text-decoration: none;
}
.top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.crumb {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  color: var(--ink-muted);
}
.back:hover {
  color: var(--ink);
  text-decoration: underline;
}
.crumb [aria-current] {
  color: var(--ink);
}
.tools {
  display: flex;
  align-items: center;
  gap: 8px;
}
.seg {
  display: inline-flex;
  padding: 2px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
}
.seg button {
  display: grid;
  place-items: center;
  width: 30px;
  height: 26px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--ink-muted);
}
.seg.text button {
  width: auto;
  padding: 0 10px;
  font: var(--type-ui-body);
}
.seg button[aria-checked='true'] {
  background: var(--sheet);
  color: var(--ink);
}
.new {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 12px;
  border: 0;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  font: var(--type-ui-body);
  color: var(--ink);
}
.new:hover,
.add:hover {
  background: var(--hover);
}
h1 {
  margin: 0;
  font: var(--type-display);
}
.lede {
  margin: 4px 0 0;
  color: var(--ink-muted);
}
.hint {
  margin: 0;
  color: var(--ink-faint);
}
.iso {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.shelf {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.kicker {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font: var(--type-ui-body);
  font-weight: 500;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--ink-muted);
}
.cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 16px;
}
.card {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.card .face {
  margin-bottom: 8px;
}
.card:hover .face {
  filter: brightness(0.97);
}
.card-name {
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.card-meta {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.add {
  align-items: center;
  justify-content: center;
  gap: 6px;
  aspect-ratio: 4 / 5;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  box-shadow: inset 0 0 0 1.5px var(--line);
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.rows {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.row {
  display: grid;
  grid-template-columns: 28px minmax(120px, 240px) 1fr;
  align-items: center;
  gap: 12px;
  padding: 6px 8px;
  border-radius: var(--radius-sm);
}
.row:hover {
  background: var(--hover);
}
.row-name {
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.row-meta {
  color: var(--ink-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
a:focus-visible,
button:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
</style>
