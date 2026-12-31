<script setup lang="ts">
import { langOf } from '@shiro/core'
import {
  FileInput,
  FolderOpen,
  LayoutTemplate,
  Library,
  Plus,
  RefreshCw,
  UserRound,
} from 'lucide-vue-next'
import { useMediaQuery } from '@vueuse/core'
import { defaultSpelling } from '@shiro/core'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import BrandArt from '../components/base/BrandArt.vue'
import NewMenu, { type NewItem } from '../components/base/NewMenu.vue'
import ShiroMark from '../components/base/ShiroMark.vue'
import AccountMenu from '../components/shell/AccountMenu.vue'
import SearchButton from '../components/shell/SearchButton.vue'
import ExtrasButton from '../components/shell/ExtrasButton.vue'
import InboxButton from '../components/inbox/InboxButton.vue'
import InboxSheet from '../components/inbox/InboxSheet.vue'
import HomeCourses from '../components/courses/HomeCourses.vue'
import HomeDecks from '../components/decks/HomeDecks.vue'
import HomeDeleted from '../components/home/HomeDeleted.vue'
import HomeExtras from '../components/home/HomeExtras.vue'
import HomeInvites from '../components/home/HomeInvites.vue'
import HomeProjects from '../components/home/HomeProjects.vue'
import HomeToday from '../components/home/HomeToday.vue'
import HomeWelcome from '../components/home/HomeWelcome.vue'
import OfflineChip from '../components/home/OfflineChip.vue'
import LibrarySearch from '../components/home/LibrarySearch.vue'
import { useChecklist } from '../onboarding/checklist'
import ImportDialog from '../components/home/ImportDialog.vue'
import ConfirmDialog from '../components/base/ConfirmDialog.vue'
import NewProjectDialog from '../components/home/NewProjectDialog.vue'
import NewProjectPage, { type NewProjectDraft } from '../components/home/NewProjectPage.vue'
import { useHome } from '../composables/useHome'
import { useBackend } from '../backend/types'
import { useShortcuts } from '../composables/useShortcuts'
import { useSlowly } from '../composables/useSlowly'
import { usePlatform } from '../platform'
import { useAccountStore } from '../stores/account'
import { useOnboardingStore } from '../stores/onboarding'
import { useShortcutsStore } from '../stores/shortcuts'
import { useUiStore } from '../stores/ui'
import { useWorkspaceStore } from '../stores/workspace'
import { useOfflineStore } from '../stores/offline'
import { PULL_AT, pullEase, usePullRefresh } from '../composables/usePullRefresh'
import { importHandoff } from '../composables/importHandoff'

// Home sits on the grey desk. No rail, no sheet and no AI here. Progress is in You, which the
// avatar opens. With no book yet the desk is the same, empty: the blank book first on the shelf (it
// leads to a template or an import too) and Today at zero, saying what fills it.
const { t, locale } = useI18n()
const router = useRouter()
const platform = usePlatform()
const workspace = useWorkspaceStore()
const home = useHome()
// The welcome checklist at the top of the right column, for a registered writer's first two weeks.
const { shown: welcoming, firstWords } = useChecklist(() => home.items.value)
/** The checklist made small: Today comes right up under it. */
const onboarding = useOnboardingStore()

const now = new Date()
const greeting = computed(() => {
  const h = now.getHours()
  return t(`home.greeting.${h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening'}`)
})
const today = computed(() =>
  new Intl.DateTimeFormat(locale.value, { weekday: 'long', day: 'numeric', month: 'long' }).format(
    now,
  ),
)

const phone = useMediaQuery('(max-width: 699px)')

// The pond's arch rises beside the greeting, from the top of the date (HomePond): as tall as the
// greeting's row and the gap under it, and a little more into the header.
const helloEl = ref<HTMLElement | null>(null)
const helloH = ref(64)
let helloSeen: ResizeObserver | undefined
onMounted(() => {
  if (!helloEl.value || typeof ResizeObserver === 'undefined') return
  helloSeen = new ResizeObserver(() => (helloH.value = helloEl.value?.offsetHeight ?? 64))
  helloSeen.observe(helloEl.value)
})
onBeforeUnmount(() => helloSeen?.disconnect())
/** The desk's right column, and how far the pond's column runs on below its band. */
const COLUMN = 420
const TAIL = 250
const rise = computed(() => helloH.value + 22 + 36)
// On a phone the pond fills the top of the screen (2026-12-03, "A"): it reaches up behind
// the header and the greeting to the top edge, by as much as the desk sits below Home's top.
const homeEl = ref<HTMLElement | null>(null)
// Pull down from the top of Home to refresh on a touch screen: the book list, whether Shiro
// Cloud answers, and today's words.
const offline = useOfflineStore()
const { pulled, busy: refreshing } = usePullRefresh(homeEl, () =>
  Promise.all([workspace.refresh(), offline.retry(), workspace.refreshToday()]),
)
const pullTurn = computed(() => Math.min(1, pulled.value / pullEase(PULL_AT)))
const deskEl = ref<HTMLElement | null>(null)
const heroRise = ref(0)
function measureHero() {
  const home = homeEl.value?.getBoundingClientRect()
  const desk = deskEl.value?.getBoundingClientRect()
  heroRise.value = home && desk ? Math.round(desk.top - home.top) : 0
}
let heroSeen: ResizeObserver | undefined
onMounted(() => {
  if (typeof ResizeObserver === 'undefined') return
  heroSeen = new ResizeObserver(measureHero)
  heroSeen.observe(homeEl.value!)
})
watch(deskEl, measureHero, { flush: 'post' })
onBeforeUnmount(() => heroSeen?.disconnect())
const you = computed(() => ({
  name: 'settings',
  params: phone.value ? {} : { section: 'progress' },
}))
function open(id: string, lens: 'write' | 'board' | 'world' = 'write') {
  router.push({ name: 'lens', params: { projectId: id, lens } })
}

const backend = useBackend()
// New project: the title page, grown from the blank book on the shelf when it is there. A template
// goes on in the New project dialog with what the page already has.
const creating = ref(false)
/** The shelf, where the page's heron lands when the page closes without a new book. */
const shelf = ref<InstanceType<typeof HomeProjects>>()
const growFrom = ref<DOMRect | null>(null)
const templating = ref(false)
const draft = ref<NewProjectDraft | null>(null)
/** How the title page opens: as book 1 of a new series, or on the shelf of templates. */
const asSeries = ref(false)
const atShelf = ref(false)
function startNew(from?: DOMRect, how: { series?: boolean; shelf?: boolean } = {}) {
  growFrom.value =
    from ??
    document.querySelector('[data-testid="new-project-card"] .blank')?.getBoundingClientRect() ??
    null
  draft.value = null
  asSeries.value = !!how.series
  atShelf.value = !!how.shelf
  creating.value = true
}
/** Back from the templates: the title page again, with what it had. */
function fromTemplate() {
  growFrom.value = null
  creating.value = true
}
function toTemplate(d: NewProjectDraft) {
  draft.value = d
  creating.value = false
  templating.value = true
}
const importing = ref(false)
/** From a file or folder, from the title page: the import dialog takes its place. */
function toImport() {
  creating.value = false
  importing.value = true
}
onMounted(() => {
  void workspace.refresh()
  // A whole book Write was handed, to make a new book of.
  if (importHandoff.value) importing.value = true
})
const empty = computed(() => workspace.loaded && !workspace.projects.length)
// The project list can take a moment on web and phone: the ensō draws itself meanwhile.
const loading = useSlowly(() => !workspace.loaded)
async function openFolder() {
  const id = await workspace.openFolder()
  if (id)
    open(id, workspace.projects.find((p) => p.id === id)?.type === 'carnet' ? 'world' : 'write')
}
/**
 * Open folder on a folder that is not a Shiro project yet asks once what it is, the guess first
 * (docs/specs/2026-12-06-carnet.md, "Opening a folder").
 */
const openingAs = computed(() => workspace.openingAs)
const openKinds = computed(() =>
  openingAs.value?.guess === 'book' ? (['book', 'carnet'] as const) : (['carnet', 'book'] as const),
)
function answerOpen(k: 'carnet' | 'book' | null) {
  const q = workspace.openingAs
  if (!q) return
  workspace.openingAs = null
  q.answer(k)
}
// New: what is made here, then, past the rule, what is brought in.
const shortcuts = useShortcutsStore()
const newItems = computed<(NewItem | null)[]>(() => [
  {
    id: 'project',
    label: t('home.newProject'),
    icon: Plus,
    keys: shortcuts.show('new-project', platform.mac),
    testid: 'new-project',
    run: () => startNew(),
  },
  // Series live in folders on this device (docs/series).
  ...(backend.startSeries
    ? [
        {
          id: 'series',
          label: t('home.newSeries'),
          icon: Library,
          testid: 'new-series',
          run: () => startNew(undefined, { series: true }),
        },
      ]
    : []),
  {
    id: 'template',
    label: t('home.fromTemplate'),
    icon: LayoutTemplate,
    testid: 'new-from-template',
    run: () => startNew(undefined, { shelf: true }),
  },
  null,
  {
    id: 'import',
    label: t('home.import'),
    hint: t('home.importHint'),
    icon: FileInput,
    testid: 'import',
    run: () => (importing.value = true),
  },
  ...(backend.openFolder
    ? [
        {
          id: 'open',
          label: t('home.openProject'),
          icon: FolderOpen,
          testid: 'open-folder',
          run: () => void openFolder(),
        },
      ]
    : []),
])
useShortcuts(() => ({ 'new-project': () => startNew() }), platform.mac)
const ui = useUiStore()
const account = useAccountStore()
watch(
  () => ui.command,
  (c) => {
    if (c?.name === 'new-project') startNew()
    else if (c?.name === 'new-series') startNew(undefined, { series: true })
    else if (c?.name === 'import') importing.value = true
  },
)
// Cmd+K inside a book comes Home with ?do=new-project, ?do=new-series or ?do=import, and the
// dialog opens here.
const route = useRoute()
watch(
  () => route.query.do,
  (d) => {
    if (d === 'library-search' || d === 'library-unfinished') {
      ui.openLibrary(d === 'library-search' ? 'search' : 'unfinished')
      void router.replace({ query: {} })
      return
    }
    if (d !== 'new-project' && d !== 'new-series' && d !== 'import') return
    const given = (k: string) => {
      const v = route.query[k]
      return typeof v === 'string' && v ? v : null
    }
    const structure = given('structure')
    // A structure without a template (a structure's page on meetshiro.com) starts a novel on it.
    const template = given('template') ?? (structure ? 'novel' : null)
    // From Extras: "Start a new project with it" goes straight to the template sheet.
    if (d === 'new-project' && template) {
      const lang = langOf(locale.value)
      draft.value = {
        title: '',
        type: 'novel',
        language: lang,
        spelling: defaultSpelling(lang),
        template,
        ...(structure ? { structure } : {}),
      }
      templating.value = true
    } else if (d === 'new-project') startNew()
    else if (d === 'new-series') startNew(undefined, { series: true })
    else importing.value = true
    void router.replace({ query: {} })
  },
  { immediate: true },
)
</script>

<template>
  <div ref="homeEl" class="home">
    <div
      v-if="pulled > 0 || refreshing"
      class="pull-mark"
      :class="{ spinning: refreshing }"
      role="status"
      :aria-label="refreshing ? t('home.refreshing') : undefined"
      data-testid="home-pull"
      :style="{ transform: `translate(-50%, ${pulled}px)`, opacity: refreshing ? 1 : pullTurn }"
    >
      <RefreshCw
        :size="18"
        :stroke-width="1.8"
        aria-hidden="true"
        :style="{ transform: refreshing ? undefined : `rotate(${pullTurn * 270}deg)` }"
      />
    </div>
    <header>
      <!-- Laid out like the top of the rail, so the mark stays put between Home and a project. -->
      <div class="mark-slot">
        <ShiroMark class="mark" />
      </div>
      <!-- The wordmark: "shiro" in lower-case sans, locked up 12px after the heron (as in
           shiro-lockup.svg), so it never reads as a book's title. -->
      <h1 class="wordmark">{{ t('app.name') }}</h1>
      <span class="spacer" />
      <OfflineChip />
      <InboxButton v-if="phone && account.account" class="phone-search" />
      <SearchButton v-if="phone" home class="phone-search" />
      <RouterLink :to="you" class="avatar tap" :aria-label="t('shell.account')">
        <template v-if="account.initials">{{ account.initials }}</template>
        <UserRound v-else :size="16" :stroke-width="1.8" aria-hidden="true" />
      </RouterLink>
    </header>
    <!-- Laid out like the foot of the rail, so the search and the account stay put between Home and
         a project. -->
    <div class="account-foot rail-foot">
      <template v-if="!phone">
        <InboxButton v-if="account.account" />
        <SearchButton home />
        <span class="rail-rule" aria-hidden="true" />
        <ExtrasButton />
      </template>
      <AccountMenu :initials="account.initials" :active="false" sync="local" />
    </div>

    <InboxSheet v-if="account.account" />
    <LibrarySearch />
    <main>
      <div ref="helloEl" class="hello">
        <div>
          <!-- On a phone, today's words follow the date (HomeToday). -->
          <span class="date"
            >{{ today }}<span v-if="phone" id="home-today-slot" class="phone-today"
          /></span>
          <h1 class="greeting">{{ greeting }}</h1>
        </div>
      </div>
      <HomeInvites class="home-invites" @open="open" />
      <div v-if="loading" class="loading" role="status" :aria-label="t('states.loading')">
        <BrandArt name="enso-draw" class="enso" />
      </div>
      <!-- Two columns (docs/extras.md, "On Home"): Continue writing over the projects on the
           left; Today over the Extras column on the right. HomeToday's two cards place themselves
           in the grid. -->
      <div
        v-else-if="home.items.value.length || empty"
        ref="deskEl"
        class="desk"
        :class="{ empty, welcoming, small: welcoming && onboarding.checklistCompact }"
        :style="{ '--pond-tail': `${TAIL}px`, '--hero-rise': `${heroRise}px` }"
      >
        <HomeWelcome
          v-if="welcoming"
          :items="home.items.value"
          @new="startNew()"
          @import="importing = true"
        />
        <HomeToday
          :items="home.items.value"
          :today="home.today.value"
          :run="home.run.value"
          :days="home.days.value"
          :hints="empty"
          :first-words="firstWords"
          :rise="rise"
          :column="COLUMN"
          :tail="TAIL"
        />
        <HomeProjects
          ref="shelf"
          class="desk-projects"
          :items="home.items.value"
          :away="creating || templating"
          @new="startNew"
        >
          <!-- New sits with the shelf it adds to, beside the filters (2026-12-02). -->
          <template #actions>
            <NewMenu :items="newItems" data-testid="new" />
          </template>
        </HomeProjects>
        <HomeDecks class="desk-decks" />
        <HomeCourses class="desk-courses" />
        <HomeExtras class="desk-extras" />
      </div>
      <HomeDeleted />
    </main>
    <NewProjectPage
      v-model:open="creating"
      :from="growFrom"
      :restore="draft"
      :series="asSeries"
      :start="atShelf ? 'shelf' : undefined"
      @created="open"
      @template="toTemplate"
      @import="toImport"
      @home="(h) => shelf?.land(h)"
    />
    <NewProjectDialog
      v-model:open="templating"
      :initial="draft"
      @created="open"
      @back="fromTemplate"
    />
    <ImportDialog v-model:open="importing" @created="open" />
    <ConfirmDialog
      :open="!!openingAs"
      :title="t('home.openAs.title')"
      :message="t('home.openAs.message')"
      @update:open="(o: boolean) => !o && answerOpen(null)"
    >
      <div class="open-as">
        <button
          v-for="k in openKinds"
          :key="k"
          type="button"
          class="shiro-button"
          :class="{ primary: k === openingAs?.guess }"
          :data-testid="`open-as-${k}`"
          @click="answerOpen(k)"
        >
          {{ t(`home.openAs.${k}`) }}
        </button>
      </div>
    </ConfirmDialog>
  </div>
</template>

<style scoped>
.open-as {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-top: var(--space-3);
}
.loading {
  display: flex;
  justify-content: center;
  padding: var(--space-7) 0;
}
.loading .enso {
  width: 72px;
  height: 72px;
  color: var(--ink-faint);
}
.pull-mark {
  position: fixed;
  top: calc(env(safe-area-inset-top, 0px) + 4px);
  left: 50%;
  z-index: 30;
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: var(--sheet);
  color: var(--ink-soft);
  box-shadow: var(--shadow-sm, 0 1px 3px rgb(0 0 0 / 0.12));
  pointer-events: none;
}
.pull-mark.spinning svg {
  animation: pull-spin 0.9s linear infinite;
}
@keyframes pull-spin {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .pull-mark.spinning svg {
    animation-duration: 2.4s;
  }
}
.home {
  min-height: 100%;
  background: var(--desk);
  color: var(--ink);
  /* The phone apps draw under the status bar and the home indicator: keep clear of both (0 on
     desktop and the web). */
  box-sizing: border-box;
  padding: env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px)
    env(safe-area-inset-bottom, 0px) env(safe-area-inset-left, 0px);
}
header {
  position: relative;
  display: flex;
  align-items: center;
  gap: 14px;
  height: 78px;
  padding: 0 40px;
}
.mark-slot {
  position: absolute;
  top: calc(var(--desk-gap) + 10px);
  left: 6px;
  width: var(--rail-width);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}
.mark {
  margin-left: 6px;
}
.wordmark {
  position: absolute;
  /* Centred on the 36px heron, 12px after its right edge (rail 6px in, mark centred + 6px). */
  top: calc(var(--desk-gap) + 10px);
  left: calc(6px + var(--rail-width) / 2 + 3px + 18px + 12px);
  display: flex;
  align-items: center;
  height: 36px;
  margin: 0;
  padding-bottom: 3px;
  font: 600 25px/1 var(--font-sans);
  letter-spacing: -0.035em;
  text-transform: lowercase;
  color: var(--ink);
  white-space: nowrap;
}
.spacer {
  flex: 1;
}
.account-foot {
  position: fixed;
  left: 6px;
  bottom: calc(var(--desk-gap) + var(--radius-sheet) + 14px);
  width: var(--rail-width);
  display: flex;
  flex-direction: column;
  /* Over the avatar's face, which keeps to the rail's right edge (34px in) however wide it is. */
  align-items: flex-end;
  gap: 8px;
}
.rail-foot > :deep(.search-button),
.rail-foot > :deep(.inbox-button),
.rail-foot > :deep(.extras-button) {
  margin-right: 18px;
}
.rail-rule {
  display: block;
  width: 28px;
  height: 1px;
  margin-right: 20px;
  background: var(--line-strong);
}
.avatar {
  display: none;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-meta);
  font-weight: 500;
  line-height: 1;
  text-decoration: none;
}
main {
  /* No narrow column: Home takes the window, up to a width where lines still read. */
  max-width: 1760px;
  margin: 0 auto;
  /* Clear of the rail's foot on the left, so the account button never covers a card. */
  padding: 4px 32px 40px calc(6px + var(--rail-width) + 26px);
  display: flex;
  flex-direction: column;
  gap: 22px;
  /* The desk's columns follow the room Home has, not the window's: the rail's foot and the
     paddings take their share first. */
  container: home-desk / inline-size;
}
/* The pond across the top (HomePond, from HomeToday): its band holds the book to continue, its
   right column rises beside the greeting and runs on down, Today at its foot. The shelf comes up
   beside that column; the right column goes on under it: the checklist, deadlines, Extras. No row
   gap: each card keeps its own space under it, so a card that is not there costs nothing. */
.desk {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 420px;
  grid-template-areas:
    'pond pond'
    'projects welcome'
    'projects today'
    'projects extras'
    'decks extras'
    'courses extras';
  /* The shelf is usually far taller than the cards beside it. The row it ends on, beside Extras,
     takes up that height (1fr): left to the browser, it went to the first row with no card in
     it, so with no deadlines a wide gap opened under the checklist (2026-12-04). */
  grid-template-rows: auto auto auto 1fr auto auto;
  gap: 0 20px;
  align-items: start;
}
.desk > * {
  margin-bottom: 28px;
}
.desk-projects {
  grid-area: projects;
  /* Up beside the pond's column, just under its band. */
  margin-top: calc(-1 * var(--pond-tail));
}
/* The decks the writer holds (docs/decks.md): under the projects, only once there is one. */
.desk-decks {
  grid-area: decks;
}
/* The courses the writer holds (docs/courses.md): under the decks, only once there is one. */
.desk-courses {
  grid-area: courses;
}
.desk-extras {
  grid-area: extras;
}
.hello {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-4);
  transition: padding-top var(--dur-press) var(--ease);
}
.hello-actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.date {
  display: block;
  font: var(--type-ui-meta);
  font-weight: 500;
  color: var(--ink-faint);
}
.greeting {
  margin: 0;
  /* Pulled up under the date: the serif's line box leaves a tall gap above the caps. */
  margin-top: -8px;
  font: 500 40px/46px var(--font-serif);
  letter-spacing: -0.015em;
}
/* Too narrow for Continue writing beside the 420px column (2026-12-01: the book's title
   went one word a line and the button hid under Today): one column, the book first, as on a
   phone, with the rail kept. */
/* Beside the pond's arch, which rises over the right column and would cover their buttons. */
@container home-desk (min-width: 940px) {
  .home-invites {
    margin-right: 440px;
  }
}
@container home-desk (max-width: 939px) {
  .desk {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: none;
    grid-template-areas: 'pond' 'welcome' 'today' 'projects' 'decks' 'courses' 'extras';
  }
  .desk-projects {
    margin-top: 0;
  }
}
@media (max-width: 699px) {
  header {
    padding: 0 var(--space-4);
    /* One line, with the Offline chip too: the touch targets sit close together. */
    gap: 4px;
    height: auto;
    padding-top: 12px;
  }
  .mark-slot {
    position: static;
    width: auto;
  }
  .mark {
    margin-left: 0;
  }
  .wordmark {
    position: static;
    margin-left: 6px;
  }
  .account-foot {
    display: none;
  }
  .phone-today {
    display: contents;
  }
  header .phone-search {
    width: var(--touch-target);
    height: var(--touch-target);
  }
  .avatar {
    display: inline-flex;
  }
  main {
    padding: 16px var(--space-4) 40px;
  }
  /* The shelf straight after Today, the deadlines and Extras under it ("A"). */
  .desk {
    grid-template-areas: 'pond' 'welcome' 'projects' 'today' 'decks' 'courses' 'extras';
  }
  /* Over the pond, which reaches up behind them (HomePond). */
  header,
  main > :not(.desk) {
    position: relative;
    z-index: 1;
  }
}

/* The rail on the right (Settings › Appearance; Auto inside Claude): its foot goes to the right
   edge, mirrored, and the desk keeps clear of it there. */
@media (min-width: 700px) {
  :root[data-rail='right'] .account-foot {
    left: auto;
    right: 6px;
    align-items: flex-start;
  }
  :root[data-rail='right'] .rail-foot > :deep(.search-button),
  :root[data-rail='right'] .rail-foot > :deep(.inbox-button),
  :root[data-rail='right'] .rail-foot > :deep(.extras-button) {
    margin-right: 0;
    margin-left: 18px;
  }
  :root[data-rail='right'] .rail-rule {
    margin-right: 0;
    margin-left: 20px;
  }
  :root[data-rail='right'] main {
    padding-left: 32px;
    padding-right: calc(6px + var(--rail-width) + 26px);
  }
}
</style>
