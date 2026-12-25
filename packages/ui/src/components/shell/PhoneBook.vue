<script setup lang="ts">
import type { BookmarkItem, Lens, ProjectSummary } from '@shiro/core'
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Inbox,
  Search,
  Shapes,
  Star,
} from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useBookmarks } from '../../composables/useBookmarks'
import { useAccountStore } from '../../stores/account'
import { useForYouStore } from '../../stores/forYou'
import { useInboxStore } from '../../stores/inbox'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'
import BookmarkList from '../base/BookmarkList.vue'
import LensIcon from '../base/LensIcon.vue'
import AccountMenu from './AccountMenu.vue'

// The book's page on a phone, behind the ‹ at the start of every lens's line: the book's name and
// the desk's rail laid out as rows, in the rail's order and groups. First the lenses as the rail's
// pill has them (Board, Write, World or Research, Publish), then what sits at the rail's foot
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
const emit = defineEmits<{ go: [lens: Lens]; extras: [] }>()
const { t, n } = useI18n()
const router = useRouter()
const ui = useUiStore()
const workspace = useWorkspaceStore()
const inbox = useInboxStore()
const forYou = useForYouStore()
const account = useAccountStore()
const { store: bookmarks, open: openBookmark } = useBookmarks()

const words = computed(() => {
  void workspace.version
  return workspace.vault?.words ?? 0
})
const kind = computed(() => t(`home.types.${props.project.type}`))
const lastScene = computed(() => {
  void workspace.version
  const id = workspace.lastScene
  const node = id ? workspace.vault?.node(id) : undefined
  return node?.kind === 'scene' ? node.title || t('write.untitled') : ''
})
const waiting = computed(() => forYou.count || inbox.count)
/** With the tabs, the lenses they hold are not here twice. */
const places = computed(() =>
  props.tabs ? props.lenses.filter((l) => l === 'write' || l === 'publish') : props.lenses,
)
const nameOf = (l: Lens) =>
  l === 'world' || l === 'research'
    ? props.notebook
    : l === 'write' && props.tabs
      ? t('shell.phoneNav.continue')
      : t(`lens.${l}`)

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
        <p class="kicker">
          <template v-if="project.type === 'carnet'">{{ kind }}</template>
          <template v-else>
            {{ kind }} · {{ t('shell.bookMenu.words', { words: n(words, 'count') }) }}
          </template>
        </p>
        <h1 class="title">{{ project.title }}</h1>
      </header>
      <nav class="rows" :aria-label="t('lens.label')">
        <button
          v-for="l in places"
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
          <span class="aside">{{ l === 'write' ? lastScene : '' }}</span>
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
        <template v-if="!tabs">
          <button type="button" class="place" data-lens="inbox" @click="inbox.open = true">
            <Inbox :size="18" :stroke-width="1.6" aria-hidden="true" />
            <span class="name">{{ t('inbox.title') }}</span>
            <span class="aside" :class="{ waiting }">{{ waiting ? n(waiting) : '' }}</span>
            <ChevronRight :size="16" :stroke-width="1.8" aria-hidden="true" />
          </button>
          <button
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
        </template>
      </div>
      <div class="rows">
        <button type="button" class="place" data-testid="phone-book-extras" @click="emit('extras')">
          <Shapes :size="18" :stroke-width="1.6" aria-hidden="true" />
          <span class="name">{{ t('extras.title') }}</span>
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
  flex-direction: column;
  gap: 4px;
}
.kicker {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.title {
  margin: 0;
  font: 400 32px/1.15 var(--font-serif);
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
.place:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
}
</style>
