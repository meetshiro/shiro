<script setup lang="ts">
import type { BookmarkItem, Lens, ProjectSummary } from '@shiro/core'
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Headphones,
  Inbox,
  Layers,
  Search,
  Settings,
  Shapes,
  Star,
} from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useBookmarks } from '../../composables/useBookmarks'
import { useWaitingReview } from '../../composables/useWaitingReview'
import { useBackend } from '../../backend/types'
import { useAccountStore } from '../../stores/account'
import { useForYouStore } from '../../stores/forYou'
import { useInboxStore } from '../../stores/inbox'
import { usePlaceStore } from '../../stores/place'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'
import { useWriterStore } from '../../stores/writer'
import BookmarkList from '../base/BookmarkList.vue'
import LensIcon from '../base/LensIcon.vue'
import ProjectCover from '../base/ProjectCover.vue'
import AccountMenu from './AccountMenu.vue'

// The book's page on a phone, behind the ‹ at the start of every lens's line: the book as it stands
// (its cover, its words, today's toward the goal), the scene to go back to, then the desk's rail laid
// out as rows, in the rail's order and groups. First the other lenses, then what sits at the rail's foot
// (Starred, Inbox, Search), then Extras under the rule. Where the row of tabs is at the foot of the
// screen (the installed app), the tabs lead to the lenses, the Inbox and the search, and this page
// keeps what they do not: the scene to go back to, Publish, Starred, Extras.
const props = defineProps<{
  project: ProjectSummary
  /** The book's lenses, in the rail's order. */
  lenses: Lens[]
  /** Board, Write, the World or Research lens, the Inbox and the search are in the tabs. */
  tabs: boolean
  /** The book's word for its World or Research. */
  notebook: string
  /** The lens a tap is opening: its row shows it while the lens loads. */
  going?: Lens | null
}>()
const emit = defineEmits<{
  go: [lens: Lens]
  extras: []
  /** Read aloud, from Write: the open scene, its chapter or the book. */
  listen: [what: 'read-scene' | 'read-chapter' | 'read-book']
  /** What waits, one card at a time. */
  review: []
}>()
const { t, n } = useI18n()
const router = useRouter()
const ui = useUiStore()
const workspace = useWorkspaceStore()
const inbox = useInboxStore()
const forYou = useForYouStore()
const account = useAccountStore()
const place = usePlaceStore()
const native = useBackend().native
const { store: bookmarks, open: openBookmark } = useBookmarks()

const words = computed(() => {
  void workspace.version
  return workspace.vault?.words ?? 0
})
const kind = computed(() => t(`home.types.${props.project.type}`))
const lastScene = computed(() => {
  void workspace.version
  const id = workspace.lastScene ?? place.place?.scene
  const node = id ? workspace.vault?.node(id) : undefined
  return node?.kind === 'scene' ? node.title || t('write.untitled') : ''
})
const waiting = computed(() => forYou.count || inbox.count)
/** With the tabs, the lenses they hold are not here twice. */
const places = computed(() =>
  props.tabs ? props.lenses.filter((l) => l === 'write' || l === 'publish') : props.lenses,
)
/** Continue is the button at the top: Write is not a row too. */
const rows = computed(() => places.value.filter((l) => l !== 'write'))
const canWrite = computed(() => props.lenses.includes('write'))

// Today, in this book, toward its goal; the run is the writer's, across their books, as on Home.
const writer = useWriterStore()
const goal = computed(() => workspace.dailyGoal)
const share = computed(() => (goal.value ? Math.min(1, workspace.today / goal.value) : 0))
const todayLine = computed(() => {
  const done = n(Math.max(0, workspace.today), 'count')
  if (goal.value) return t('home.line.wordsOf', { done, target: n(goal.value, 'count') })
  return workspace.today > 0 ? t('home.line.words', { n: done }, workspace.today) : ''
})
const streakLine = computed(() => {
  const r = writer.run
  return r.mode === 'daily' && r.days.days > 1
    ? t('goals.streak', { n: r.days.days }, r.days.days)
    : ''
})
const nameOf = (l: Lens) => (l === 'world' || l === 'research' ? props.notebook : t(`lens.${l}`))

// What asks for a yes or a no: counted as the review would show it.
const { cards: waitingCards } = useWaitingReview()

const listenOpen = ref(false)
const LISTEN = [
  ['read-scene', 'read.readScene'],
  ['read-chapter', 'read.readChapter'],
  ['read-book', 'read.readBook'],
] as const

/** Continue opens the scene to write in it, its caret in and the keyboard up. */
function goOn() {
  place.writing = true
  native?.keyboard?.()
  emit('go', 'write')
}

/** Starred opens in place under its row, as the rail's star opens its list beside it. */
const starredOpen = ref(false)
watch(starredOpen, (o) => o && void bookmarks.load())
function openStarred(b: BookmarkItem) {
  starredOpen.value = false
  openBookmark(b)
}
</script>

<template>
  <div class="phone-book" data-testid="phone-book">
    <div class="line">
      <button type="button" class="back" data-testid="phone-books" @click="router.push('/')">
        <ChevronLeft :size="20" :stroke-width="1.8" aria-hidden="true" />
        <span>{{ t('shell.allBooks') }}</span>
      </button>
      <AccountMenu
        phone
        :initials="account.initials"
        :active="false"
        :sync="account.syncOf(project).status"
        :waiting="account.syncOf(project).waiting"
      />
    </div>
    <div class="body">
      <header class="head">
        <ProjectCover :project="project" :width="84" />
        <div class="about">
          <p class="kicker">
            <template v-if="project.type === 'carnet'">{{ kind }}</template>
            <template v-else>
              {{ kind }} · {{ t('shell.bookMenu.words', { words: n(words, 'count') }) }}
            </template>
          </p>
          <h1 class="title">{{ project.title }}</h1>
          <p v-if="todayLine || streakLine" class="today" data-testid="phone-book-today">
            {{ [todayLine, streakLine].filter(Boolean).join(' · ') }}
          </p>
          <span v-if="goal" class="goal" aria-hidden="true"
            ><i :style="{ width: `${share * 100}%` }"
          /></span>
        </div>
      </header>
      <button
        v-if="canWrite"
        type="button"
        class="continue"
        data-lens="write"
        :aria-busy="going === 'write' || undefined"
        @click="goOn"
      >
        <LensIcon name="write" />
        <span class="name">{{ t('shell.phoneNav.continue') }}</span>
        <span class="aside">{{ lastScene }}</span>
        <span v-if="going === 'write'" class="spinner" aria-hidden="true" />
      </button>
      <div v-if="waitingCards.length || lastScene" class="rows">
        <button
          v-if="waitingCards.length"
          type="button"
          class="place"
          data-testid="phone-book-review"
          @click="emit('review')"
        >
          <Layers :size="18" :stroke-width="1.6" aria-hidden="true" />
          <span class="name">{{ t('waitingReview.title') }}</span>
          <span class="aside waiting">{{ n(waitingCards.length) }}</span>
          <ChevronRight :size="16" :stroke-width="1.8" aria-hidden="true" />
        </button>
        <template v-if="canWrite && lastScene">
          <button
            type="button"
            class="place"
            data-testid="phone-book-listen"
            :aria-expanded="listenOpen"
            @click="listenOpen = !listenOpen"
          >
            <Headphones :size="18" :stroke-width="1.6" aria-hidden="true" />
            <span class="name">{{ t('read.listen') }}</span>
            <span class="aside" />
            <ChevronDown
              class="turn"
              :class="{ open: listenOpen }"
              :size="16"
              :stroke-width="1.8"
              aria-hidden="true"
            />
          </button>
          <button
            v-for="[what, label] in listenOpen ? LISTEN : []"
            :key="what"
            type="button"
            class="place under"
            @click="emit('listen', what)"
          >
            <span class="name">{{ t(label) }}</span>
          </button>
        </template>
      </div>
      <nav v-if="rows.length" class="rows" :aria-label="t('lens.label')">
        <button
          v-for="l in rows"
          :key="l"
          type="button"
          class="place"
          :data-lens="l"
          :class="{ going: going === l }"
          :aria-busy="going === l || undefined"
          @click="emit('go', l)"
        >
          <LensIcon :name="l" />
          <span class="name">{{ nameOf(l) }}</span>
          <span class="aside" />
          <span v-if="going === l" class="spinner" aria-hidden="true" />
          <ChevronRight v-else :size="16" :stroke-width="1.8" aria-hidden="true" />
        </button>
      </nav>
      <div class="rows">
        <button
          type="button"
          class="place"
          data-testid="phone-book-starred"
          :aria-expanded="starredOpen"
          @click="starredOpen = !starredOpen"
        >
          <Star :size="18" :stroke-width="1.6" aria-hidden="true" />
          <span class="name">{{ t('bookmarks.title') }}</span>
          <span class="aside" />
          <ChevronDown
            class="turn"
            :class="{ open: starredOpen }"
            :size="16"
            :stroke-width="1.8"
            aria-hidden="true"
          />
        </button>
        <div v-if="starredOpen" class="starred" data-testid="phone-book-starred-list">
          <BookmarkList v-if="bookmarks.items.length" @open="openStarred" />
          <p v-else class="empty">{{ t('bookmarks.empty') }}</p>
        </div>
        <button
          v-if="!tabs || waiting"
          type="button"
          class="place"
          data-lens="inbox"
          @click="inbox.open = true"
        >
          <Inbox :size="18" :stroke-width="1.6" aria-hidden="true" />
          <span class="name">{{ t('inbox.title') }}</span>
          <span class="aside" :class="{ waiting }">{{ waiting ? n(waiting) : '' }}</span>
          <ChevronRight :size="16" :stroke-width="1.8" aria-hidden="true" />
        </button>
        <button
          v-if="!tabs"
          type="button"
          class="place"
          data-testid="phone-book-search"
          @click="ui.paletteOpen = true"
        >
          <Search :size="18" :stroke-width="1.6" aria-hidden="true" />
          <span class="name">{{ t('shell.bookMenu.search') }}</span>
          <span class="aside" />
          <ChevronRight :size="16" :stroke-width="1.8" aria-hidden="true" />
        </button>
      </div>
      <div class="rows">
        <button type="button" class="place" data-testid="phone-book-extras" @click="emit('extras')">
          <Shapes :size="18" :stroke-width="1.6" aria-hidden="true" />
          <span class="name">{{ t('extras.title') }}</span>
          <span class="aside" />
          <ChevronRight :size="16" :stroke-width="1.8" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="place"
          data-testid="phone-book-settings"
          @click="router.push({ name: 'settings' })"
        >
          <Settings :size="18" :stroke-width="1.6" aria-hidden="true" />
          <span class="name">{{ t('shell.phoneNav.settings') }}</span>
          <span class="aside" />
          <ChevronRight :size="16" :stroke-width="1.8" aria-hidden="true" />
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.phone-book {
  position: absolute;
  inset: 0;
  z-index: 7;
  display: flex;
  flex-direction: column;
  background: var(--sheet);
  overflow: auto;
}
.line {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 52px;
  padding: 0 var(--space-2) 0 var(--space-1);
}
.back {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  height: var(--touch-target);
  padding: 0 10px 0 4px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
  font: var(--type-ui-body);
}
.body {
  display: flex;
  flex-direction: column;
  gap: 18px;
  padding: 4px 20px 32px;
}
.head {
  display: flex;
  align-items: center;
  gap: 18px;
}
.about {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.today {
  margin: 4px 0 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.goal {
  height: 3px;
  margin-top: 4px;
  border-radius: 2px;
  background: var(--line);
  overflow: hidden;
}
.goal i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--ink);
}
/* The one thing most visits are for. */
.continue {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 52px;
  padding: 0 16px;
  border: 0;
  border-radius: var(--radius-lg, 14px);
  background: var(--ink);
  color: var(--on-ink);
  font: var(--type-ui-body-strong);
  text-align: left;
  -webkit-tap-highlight-color: transparent;
}
.continue:active {
  opacity: 0.85;
}
.continue .aside {
  color: inherit;
  opacity: 0.7;
}
.continue > svg {
  flex: none;
}
.place.under {
  padding-left: 42px;
  color: var(--ink-muted);
}
.kicker {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.title {
  margin: 0;
  font: 400 28px/1.15 var(--font-serif);
  overflow-wrap: anywhere;
  color: var(--ink);
  text-wrap: balance;
}
.rows {
  display: flex;
  flex-direction: column;
}
.place {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 52px;
  padding: 0 2px;
  border: 0;
  border-bottom: 1px solid var(--line);
  border-radius: 0;
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body-strong);
  text-align: left;
  position: relative;
  isolation: isolate;
  -webkit-tap-highlight-color: transparent;
}
/* Touched, or opening its lens: the row answers at once (a wash a little wider than the row, as
   iOS lists draw it), and the chevron turns until the lens is up. */
.place::before {
  content: '';
  position: absolute;
  inset: 3px -10px;
  z-index: -1;
  border-radius: var(--radius-md);
  background: transparent;
  transition: background-color 0.25s;
}
.place:active::before,
.place.going::before {
  background: var(--sheet-sunken);
  transition: none;
}
.spinner {
  flex: none;
  width: 16px;
  height: 16px;
  border: 1.8px solid var(--line);
  border-top-color: var(--ink-muted);
  border-radius: 50%;
  animation: phone-book-turn 0.7s linear infinite;
}
@keyframes phone-book-turn {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .spinner {
    animation-duration: 2s;
  }
}
.place > svg:first-child {
  flex: none;
  color: var(--ink-muted);
}
.name {
  flex: none;
}
.aside {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: right;
  font: var(--type-ui-body);
  color: var(--ink-faint);
}
.turn {
  transition: transform var(--dur-fast) ease;
}
.turn.open {
  transform: rotate(180deg);
}
.starred {
  padding: 6px 0 10px 30px;
  border-bottom: 1px solid var(--line);
}
.empty {
  margin: 0;
  padding: 6px 0;
  font: var(--type-ui-body);
  color: var(--ink-faint);
}
.aside.waiting {
  color: var(--vermilion);
}
.place > svg:last-child {
  flex: none;
  color: var(--ink-faint);
}
.back:focus-visible,
.continue:focus-visible,
.place:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
}
</style>
