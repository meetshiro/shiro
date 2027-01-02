<script setup lang="ts">
import {
  CAPTURE_FILTERS,
  captureIs,
  captureMatches,
  pinnedFirst,
  type CaptureDestination,
  type CaptureFilter,
  type InboxItem,
  plainMarkdown,
} from '@shiro/core'
import { onKeyStroke, useMediaQuery } from '@vueuse/core'
import { ArrowLeft, Globe, Pin, PinOff, Search, Trash2, X } from 'lucide-vue-next'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import MarkdownText from '../components/base/MarkdownText.vue'
import RichField from '../components/base/RichField.vue'
import ForYouList from '../components/inbox/ForYouList.vue'
import InboxCatch from '../components/inbox/InboxCatch.vue'
import InboxMoveMenu from '../components/inbox/InboxMoveMenu.vue'
import InboxPreview from '../components/inbox/InboxPreview.vue'
import InboxSortPass from '../components/inbox/InboxSortPass.vue'
import { clipPage, pageGetter } from '../clip'
import { useExactTime, useRelativeTime } from '../composables/useRelativeTime'
import { captureOf, startCaptureDrag, stopCaptureDrag } from '../drop/captureDrag'
import { useForYouStore } from '../stores/forYou'
import { useInboxStore } from '../stores/inbox'
import { useWorkspaceStore } from '../stores/workspace'

// The Inbox page (inbox picks 1B 2A 3B): everything caught, outside any book. Opened from the rail
// card's foot or Cmd+K over whatever the writer was on, which Back and Esc return to. Three
// columns: the places (Unsorted, each book's Inbox, For you), one place's list, the item open.
// One place at a time: a book's Inbox shows once that book is open, so its items can be filed in it.
const { t } = useI18n()
const inbox = useInboxStore()
const forYou = useForYouStore()
const workspace = useWorkspaceStore()
const router = useRouter()
const route = useRoute()
const relative = useRelativeTime()
const exact = useExactTime()
const phone = useMediaQuery('(max-width: 699px)')

// ---------------------------------------------------------------- where the writer came from

const from = computed(() => (typeof route.query.from === 'string' ? route.query.from : ''))
const backLabel = computed(() => {
  const id = /^\/p\/([^/?]+)/.exec(from.value)?.[1]
  const book = id ? workspace.projects.find((p) => p.id === id) : null
  return book ? t('inbox.page.back', { title: book.title }) : t('inbox.page.home')
})
function back() {
  void router.push(from.value && !from.value.startsWith('/inbox') ? from.value : { name: 'home' })
}

// ---------------------------------------------------------------- places

type Place = string // 'unsorted', 'you' or a book's id
const place = ref<Place>(
  typeof route.query.place === 'string'
    ? route.query.place
    : inbox.personalFs
      ? 'unsorted'
      : (workspace.current?.id ?? 'unsorted'),
)
const books = computed(() => workspace.projects.filter((p) => !p.e2e))
const opening = ref<string | null>(null)
const unopened = ref<string | null>(null)

async function go(p: Place) {
  place.value = p
  void router.replace({ query: { ...route.query, place: p } })
  unopened.value = null
  if (p === 'unsorted' || p === 'you' || p === workspace.current?.id) return
  opening.value = p
  try {
    if (!(await workspace.open(p))) unopened.value = p
  } finally {
    if (opening.value === p) opening.value = null
  }
}
onMounted(() => {
  void inbox.load()
  void inbox.countBooks()
  if (place.value !== 'unsorted' && place.value !== 'you' && place.value !== workspace.current?.id)
    void go(place.value)
})

const placeTitle = computed(() =>
  place.value === 'unsorted'
    ? t('inbox.unsorted')
    : place.value === 'you'
      ? t('forYou.tab')
      : (workspace.projects.find((p) => p.id === place.value)?.title ?? ''),
)
/** The open place's items, as they stand: Unsorted, or the open book's Inbox. */
const all = computed<InboxItem[]>(() =>
  place.value === 'unsorted'
    ? inbox.unsorted
    : place.value === workspace.current?.id && !opening.value
      ? inbox.items
      : [],
)
const countOf = (id: string) =>
  id === workspace.current?.id ? inbox.items.length : inbox.bookCounts[id]
/** Where a capture typed here goes: the place shown, when it can take one. */
const canCatch = computed(
  () =>
    (place.value === 'unsorted' && !!inbox.personalFs) ||
    (place.value === workspace.current?.id && !!workspace.vault),
)
const addHere = (input: Parameters<typeof inbox.add>[0]) =>
  inbox.add(input, place.value === 'unsorted' ? 'unsorted' : 'project')

// ---------------------------------------------------------------- search, kinds, tags (8B)

const query = ref('')
const kind = ref<CaptureFilter | null>(null)
const tag = ref<string | null>(null)
const kinds = computed(() => CAPTURE_FILTERS.filter((k) => all.value.some((i) => captureIs(i, k))))
const tags = computed(() => {
  const out: string[] = []
  for (const i of all.value)
    for (const g of i.tags) if (!out.some((x) => x.toLowerCase() === g.toLowerCase())) out.push(g)
  return out.sort((a, b) => a.localeCompare(b))
})
watch(place, () => {
  kind.value = null
  tag.value = null
  checked.value = []
})
const shown = computed(() =>
  pinnedFirst(
    all.value.filter(
      (i) =>
        (!kind.value || captureIs(i, kind.value)) &&
        (!tag.value || i.tags.some((g) => g.toLowerCase() === tag.value!.toLowerCase())) &&
        captureMatches(i, query.value),
    ),
  ),
)

// ---------------------------------------------------------------- the open item

const openPath = ref<string | null>(null)
const reading = ref(false)
const current = computed(
  () => shown.value.find((i) => i.path === openPath.value) ?? (phone.value ? null : shown.value[0]),
)
// The open item goes (filed, moved, discarded): the next one in the list opens in its place.
let lastIndex = 0
watch(shown, (list, was) => {
  if (openPath.value && !list.some((i) => i.path === openPath.value)) {
    const at = was?.findIndex((i) => i.path === openPath.value) ?? lastIndex
    openPath.value = list[Math.min(Math.max(at, 0), list.length - 1)]?.path ?? null
    if (!openPath.value) reading.value = false
  }
})
function show(item: InboxItem) {
  openPath.value = item.path
  lastIndex = shown.value.indexOf(item)
  reading.value = true
  editing.value = false
}

const said = ref('')
const editing = ref(false)
const editText = ref('')
const editField = ref<InstanceType<typeof RichField>>()
function startEdit() {
  if (!current.value) return
  editText.value = current.value.body
  editing.value = true
  void nextTick(() => editField.value?.focus())
}
/** A click on the text edits it, but not one on a link in it, which opens what it names. */
function onBodyClick(e: MouseEvent) {
  if ((e.target as Element | null)?.closest?.('a')) return
  startEdit()
}
async function endEdit() {
  const item = current.value
  if (!editing.value || !item) return
  editing.value = false
  if (editText.value.trim() && editText.value.trim() !== item.body.trim())
    await inbox.edit(item, editText.value)
}

const senderName = (f: string) =>
  f
    .replace(/<[^>]*>\s*$/, '')
    .replace(/^"|"$/g, '')
    .trim() || f.replace(/^.*<|>.*$/g, '')
/** A text as it reads, its Markdown's marks left out: a row shows a few lines of it. */
const firstLine = (text: string) => plainMarkdown(text).split('\n')[0] ?? ''
/** A row's words: an email's or a clip's title over its first line, else the text itself. */
const headline = (i: InboxItem) =>
  i.source === 'email' || i.kind === 'clip' || (i.kind === 'link' && i.preview?.title)
    ? i.preview?.title || i.title
    : ''
const rowText = (i: InboxItem) =>
  headline(i)
    ? firstLine(i.body)
    : plainMarkdown(i.body) || (i.kind === 'link' ? (i.url ?? '') : i.title)

// ---------------------------------------------------------------- acting on items

async function file(items: InboxItem[], dest: CaptureDestination) {
  let done = 0
  let what = ''
  for (const i of items)
    try {
      const f = await inbox.file(i, dest)
      if (f) {
        done++
        what = t(`inbox.filed.${f.kind}`, { title: f.title })
      }
    } catch (e) {
      said.value = (e as Error).message
      return
    }
  said.value = done > 1 ? t('inbox.page.filedMany', done) : what
  checked.value = []
}
async function move(items: InboxItem[], to: string) {
  let n = 0
  for (const i of items) if (await inbox.moveToInbox(i, to).catch(() => false)) n++
  const where =
    to === 'unsorted'
      ? t('inbox.unsorted')
      : (workspace.projects.find((p) => p.id === to)?.title ?? '')
  said.value = n ? t('inbox.page.movedMany', { n, where }, n) : t('inbox.notMoved')
  checked.value = []
}
async function discard(items: InboxItem[]) {
  for (const i of items) await inbox.discard(i)
  said.value =
    items.length === 1
      ? t('inbox.discarded', { title: items[0]!.title })
      : t('inbox.page.discardedMany', items.length)
  checked.value = []
}

const getPage = pageGetter()
const clipping = ref(false)
async function clip(item: InboxItem) {
  if (!item.url || clipping.value) return
  clipping.value = true
  said.value = t('research.clip.reading')
  try {
    const c = await clipPage(item.url, getPage)
    await inbox.clip(item, { csl: { ...c.csl }, files: c.files, day: c.day })
    said.value = t('inbox.clipped', { title: c.title })
  } catch {
    said.value = t('research.clip.failed')
  } finally {
    clipping.value = false
  }
}

// Tags (8B): typed into the text as #word, or added here.
const newTag = ref('')
async function addTag(item: InboxItem) {
  const g = newTag.value.trim().replace(/^#/, '').replace(/\s+/g, '-')
  newTag.value = ''
  if (g && !item.tags.some((x) => x.toLowerCase() === g.toLowerCase()))
    await inbox.tag(item, [...item.tags, g])
}
const dropTag = (item: InboxItem, g: string) =>
  inbox.tag(
    item,
    item.tags.filter((x) => x !== g),
  )

// ---------------------------------------------------------------- select many (6C)

const checked = ref<string[]>([])
let anchor: string | null = null
const chosen = computed(() => shown.value.filter((i) => checked.value.includes(i.path)))
function check(item: InboxItem, e: MouseEvent) {
  const on = !checked.value.includes(item.path)
  if (e.shiftKey && anchor) {
    const a = shown.value.findIndex((i) => i.path === anchor)
    const b = shown.value.indexOf(item)
    const run = shown.value.slice(Math.min(a, b), Math.max(a, b) + 1).map((i) => i.path)
    checked.value = [...new Set([...checked.value, ...run])]
  } else
    checked.value = on
      ? [...checked.value, item.path]
      : checked.value.filter((p) => p !== item.path)
  anchor = item.path
}

// ---------------------------------------------------------------- the sorting pass (6C)

const sorting = ref(false)

// ---------------------------------------------------------------- dragging onto a place (5B)

const over = ref<string | null>(null)
function dragOver(e: DragEvent, p: Place) {
  const item = captureOf(e)
  if (!item || p === 'you' || p === place.value) return
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
  over.value = p
}
async function drop(e: DragEvent, p: Place) {
  const item = captureOf(e)
  over.value = null
  if (!item || p === place.value) return
  e.preventDefault()
  const items = checked.value.includes(item.path) ? chosen.value : [item]
  await move(items, p)
}

// ---------------------------------------------------------------- keys

const typing = (e: KeyboardEvent) => {
  const el = e.target as HTMLElement | null
  return !!el?.closest?.(
    'input, textarea, [contenteditable="true"], [role="menu"], [role="dialog"]',
  )
}
onKeyStroke('Escape', (e) => {
  if (sorting.value || typing(e) || document.querySelector('.shiro-menu')) return
  if (checked.value.length) checked.value = []
  else if (phone.value && reading.value) reading.value = false
  else back()
})
onKeyStroke(['ArrowDown', 'ArrowUp'], (e) => {
  if (sorting.value || typing(e) || !shown.value.length) return
  e.preventDefault()
  const at = current.value ? shown.value.indexOf(current.value) : -1
  const next =
    shown.value[
      Math.min(Math.max(at + (e.key === 'ArrowDown' ? 1 : -1), 0), shown.value.length - 1)
    ]
  if (next) {
    show(next)
    void nextTick(() =>
      document
        .querySelector(`[data-path="${CSS.escape(next.path)}"]`)
        ?.scrollIntoView({ block: 'nearest' }),
    )
  }
})
onKeyStroke(['Backspace', 'Delete'], (e) => {
  if (sorting.value || typing(e)) return
  const items = chosen.value.length ? chosen.value : current.value ? [current.value] : []
  if (!items.length) return
  e.preventDefault()
  void discard(items)
})
</script>

<template>
  <div class="inbox-view" :class="{ reading: phone && reading }" data-testid="inbox-view">
    <header class="top">
      <button type="button" class="back tap-tall" data-testid="inbox-back" @click="back">
        <ArrowLeft :size="16" :stroke-width="1.8" aria-hidden="true" />
        {{ backLabel }}
      </button>
      <span class="grow" />
      <kbd class="esc" aria-hidden="true">Esc</kbd>
    </header>

    <div class="columns">
      <!-- Places: Unsorted, each book's Inbox, For you. A dragged item lands in the one it's let go on. -->
      <nav class="places" :aria-label="t('inbox.page.places')">
        <h1 class="page-title">{{ t('inbox.title') }}</h1>
        <button
          v-if="inbox.personalFs"
          type="button"
          class="place"
          :class="{ on: place === 'unsorted', over: over === 'unsorted' }"
          data-testid="inbox-place-unsorted"
          @click="go('unsorted')"
          @dragover="dragOver($event, 'unsorted')"
          @dragleave="over = null"
          @drop="drop($event, 'unsorted')"
        >
          <span class="dot unsorted" aria-hidden="true" />
          <span class="name">{{ t('inbox.unsorted') }}</span>
          <span v-if="inbox.unsorted.length" class="n">{{ inbox.unsorted.length }}</span>
        </button>
        <h2 v-if="books.length" class="kicker t-section-title">{{ t('inbox.page.books') }}</h2>
        <button
          v-for="b in books"
          :key="b.id"
          type="button"
          class="place"
          :class="{ on: place === b.id, over: over === b.id }"
          :data-testid="`inbox-place-${b.id}`"
          @click="go(b.id)"
          @dragover="dragOver($event, b.id)"
          @dragleave="over = null"
          @drop="drop($event, b.id)"
        >
          <span class="dot" aria-hidden="true" />
          <span class="name">{{ b.title || t('inbox.untitled') }}</span>
          <span v-if="countOf(b.id)" class="n">{{ countOf(b.id) }}</span>
        </button>
        <template v-if="workspace.vault">
          <h2 class="kicker t-section-title">{{ t('inbox.page.people') }}</h2>
          <button
            type="button"
            class="place"
            :class="{ on: place === 'you' }"
            data-testid="inbox-place-you"
            @click="go('you')"
          >
            <span class="dot you" aria-hidden="true" />
            <span class="name">{{ t('forYou.tab') }}</span>
            <span v-if="forYou.count" class="n you">{{ forYou.count }}</span>
          </button>
        </template>
      </nav>

      <!-- One place's list. -->
      <section class="list-col" :aria-label="placeTitle">
        <ForYouList v-if="place === 'you'" class="you-list" />
        <template v-else>
          <div class="list-head">
            <h2 class="place-title">{{ placeTitle }}</h2>
            <span class="grow" />
            <button
              v-if="all.length > 1"
              type="button"
              class="shiro-button small"
              data-testid="inbox-sort"
              @click="sorting = true"
            >
              {{ t('inbox.page.sort', { n: all.length }) }}
            </button>
          </div>
          <InboxCatch
            v-if="canCatch"
            :add="addHere"
            :rows="2"
            @kept="said = t('inbox.kept', { title: $event.title })"
          />
          <label v-if="all.length" class="search">
            <Search :size="14" :stroke-width="1.8" aria-hidden="true" />
            <input
              v-model="query"
              type="search"
              :placeholder="t('inbox.page.search')"
              data-testid="inbox-search"
            />
          </label>
          <div v-if="kinds.length > 1 || tags.length" class="pills" role="group">
            <button
              v-for="k in kinds"
              :key="k"
              type="button"
              class="pill"
              :aria-pressed="kind === k"
              :data-testid="`inbox-kind-${k}`"
              @click="kind = kind === k ? null : k"
            >
              {{ t(`inbox.kinds.${k}`) }}
            </button>
            <button
              v-for="g in tags"
              :key="`#${g}`"
              type="button"
              class="pill tag"
              :aria-pressed="tag === g"
              :data-testid="`inbox-tag-${g}`"
              @click="tag = tag === g ? null : g"
            >
              #{{ g }}
            </button>
          </div>

          <div v-if="chosen.length" class="bulk" data-testid="inbox-bulk">
            <span>{{ t('inbox.page.selected', chosen.length) }}</span>
            <span class="grow" />
            <InboxMoveMenu
              :item="chosen[0]!"
              trigger-class="shiro-button small"
              @file="file(chosen, $event)"
              @move="move(chosen, $event)"
            />
            <button type="button" class="shiro-button small" @click="discard(chosen)">
              {{ t('inbox.discard') }}
            </button>
            <button
              type="button"
              class="icon"
              :aria-label="t('inbox.page.clear')"
              :title="t('inbox.page.clear')"
              @click="checked = []"
            >
              <X :size="14" :stroke-width="1.8" aria-hidden="true" />
            </button>
          </div>
          <p class="said" role="status">{{ said }}</p>

          <p v-if="opening === place" class="quiet">{{ t('inbox.page.opening') }}</p>
          <p v-else-if="unopened === place" class="quiet">{{ t('inbox.page.cantOpen') }}</p>
          <p v-else-if="!all.length" class="quiet" data-testid="inbox-page-empty">
            {{ t('inbox.page.empty') }}
          </p>
          <p v-else-if="!shown.length" class="quiet">{{ t('inbox.page.noMatch') }}</p>

          <ul class="rows" data-testid="inbox-rows">
            <li
              v-for="item in shown"
              :key="item.path"
              class="row"
              :class="{ on: current?.path === item.path, checked: checked.includes(item.path) }"
              :data-path="item.path"
              draggable="true"
              data-testid="inbox-row"
              @click="show(item)"
              @dragstart="startCaptureDrag($event, item)"
              @dragend="stopCaptureDrag"
            >
              <button
                type="button"
                role="checkbox"
                class="check"
                :aria-checked="checked.includes(item.path)"
                :aria-label="t('inbox.page.select', { title: item.title })"
                data-testid="inbox-check"
                @click.stop="check(item, $event)"
              />
              <div class="row-body">
                <span v-if="headline(item)" class="headline">{{ headline(item) }}</span>
                <span class="words">{{ rowText(item) }}</span>
                <InboxPreview :item="item" />
                <span class="meta">
                  <Pin
                    v-if="item.pinned"
                    :size="12"
                    :stroke-width="2"
                    class="pin"
                    aria-hidden="true"
                  />
                  <span :title="exact(item.at)">{{ relative(item.at) }}</span>
                  · {{ t(`inbox.source.${item.source}`) }}
                  <template v-if="item.from"> · {{ senderName(item.from) }}</template>
                  <span v-for="g in item.tags" :key="g" class="tag-chip">#{{ g }}</span>
                </span>
              </div>
            </li>
          </ul>
        </template>
      </section>

      <!-- The open item. -->
      <article
        v-if="place !== 'you' && current"
        class="reader"
        data-testid="inbox-reader"
        :aria-label="current.title"
      >
        <button v-if="phone" type="button" class="back small tap-tall" @click="reading = false">
          <ArrowLeft :size="16" :stroke-width="1.8" aria-hidden="true" />
          {{ placeTitle }}
        </button>
        <h2 class="reader-title">{{ current.preview?.title || current.title }}</h2>
        <p class="reader-meta">
          <span :title="exact(current.at)">{{ relative(current.at) }}</span>
          · {{ t(`inbox.source.${current.source}`) }}
          <template v-if="current.from"> · {{ senderName(current.from) }}</template>
        </p>
        <InboxPreview :item="current" size="reader" />
        <!-- Cmd+Enter is taken before the field, where it would break the line. -->
        <RichField
          v-if="editing"
          ref="editField"
          v-model="editText"
          class="edit"
          :label="t('inbox.edit')"
          testid="inbox-reader-edit"
          @blur="endEdit"
          @keydown.esc.stop.prevent="editing = false"
          @keydown.meta.enter.capture.prevent.stop="endEdit"
          @keydown.ctrl.enter.capture.prevent.stop="endEdit"
        />
        <!-- The text as it reads, formatted; a click on it (not on a link) edits it. -->
        <div
          v-else-if="current.body.trim()"
          class="body"
          role="button"
          tabindex="0"
          :title="t('inbox.edit')"
          data-testid="inbox-reader-body"
          @click="onBodyClick"
          @keydown.enter.self.prevent="startEdit"
          @keydown.space.self.prevent="startEdit"
        >
          <MarkdownText :text="current.body" />
        </div>
        <button
          v-else
          type="button"
          class="body"
          :title="t('inbox.edit')"
          data-testid="inbox-reader-body"
          @click="startEdit"
        >
          <span class="faint">{{ t('inbox.page.addWords') }}</span>
        </button>
        <a
          v-if="current.url"
          class="url"
          :href="current.url"
          target="_blank"
          rel="noopener noreferrer"
          >{{ current.url }}</a
        >

        <div class="tags">
          <span v-for="g in current.tags" :key="g" class="tag-chip big">
            #{{ g }}
            <button
              type="button"
              :aria-label="t('inbox.page.untag', { tag: g })"
              @click="dropTag(current, g)"
            >
              <X :size="12" :stroke-width="2" aria-hidden="true" />
            </button>
          </span>
          <input
            v-model="newTag"
            class="tag-field"
            :placeholder="t('inbox.page.addTag')"
            data-testid="inbox-add-tag"
            @keydown.enter.prevent="addTag(current)"
            @blur="newTag.trim() && addTag(current)"
          />
        </div>

        <div class="reader-actions">
          <InboxMoveMenu
            :item="current"
            trigger-class="shiro-button primary small"
            @file="file([current], $event)"
            @move="move([current], $event)"
          />
          <button
            type="button"
            class="shiro-button small"
            :aria-pressed="!!current.pinned"
            data-testid="inbox-pin"
            @click="inbox.pin(current, !current.pinned)"
          >
            <component
              :is="current.pinned ? PinOff : Pin"
              :size="14"
              :stroke-width="1.8"
              aria-hidden="true"
            />
            {{ current.pinned ? t('inbox.page.unpin') : t('inbox.page.pin') }}
          </button>
          <button
            v-if="current.kind === 'link' && current.url"
            type="button"
            class="shiro-button small"
            :disabled="clipping"
            :title="t('inbox.clipHint')"
            @click="clip(current)"
          >
            <Globe :size="14" :stroke-width="1.8" aria-hidden="true" />
            {{ t('inbox.clip') }}
          </button>
          <button
            type="button"
            class="shiro-button small quiet-button"
            data-testid="inbox-reader-discard"
            @click="discard([current])"
          >
            <Trash2 :size="14" :stroke-width="1.8" aria-hidden="true" />
            {{ t('inbox.discard') }}
          </button>
        </div>
      </article>
    </div>

    <InboxSortPass
      v-if="sorting"
      :items="chosen.length > 1 ? chosen : shown"
      @close="sorting = false"
      @said="said = $event"
    />
  </div>
</template>

<style scoped>
.inbox-view {
  height: calc(100 * var(--vh));
  height: calc(100 * var(--dvh));
  overflow: hidden;
  display: flex;
  flex-direction: column;
  background: var(--desk);
  color: var(--ink);
}
.top {
  display: flex;
  align-items: center;
  padding: 14px 24px 6px;
}
.grow {
  flex: 1;
}
.back {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: none;
  color: var(--ink-muted);
  font: var(--type-ui-body);
  cursor: pointer;
}
.back:hover {
  background: var(--hover);
  color: var(--ink);
}
.back.small {
  margin: -6px 0 0 -10px;
  align-self: flex-start;
}
.esc {
  padding: 1px 6px;
  border-radius: var(--radius-sm);
  box-shadow: inset 0 0 0 1px var(--line);
  color: var(--ink-faint);
  font: var(--type-ui-caption);
}
.columns {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 220px minmax(320px, 440px) minmax(0, 1fr);
  gap: var(--desk-gap);
  padding: 0 var(--desk-gap) var(--desk-gap);
}
.places {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 4px 6px;
  overflow-y: auto;
}
.page-title {
  margin: 0 0 var(--space-3) 8px;
  font: var(--type-page-title);
  font-size: 30px;
  line-height: 36px;
  text-wrap: balance;
}
.kicker {
  margin: var(--space-4) 0 var(--space-1) 10px;
  color: var(--ink-faint);
}
.place {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: var(--nav-row);
  padding: 0 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: none;
  color: var(--ink-muted);
  font: var(--type-ui-body);
  text-align: left;
  cursor: pointer;
}
.place:hover {
  background: var(--hover);
  color: var(--ink);
}
.place.on {
  background: var(--nav-selected);
  color: var(--ink);
}
.place.over {
  background: var(--ai-soft);
  color: var(--ai);
  box-shadow: inset 0 0 0 1.5px var(--ai);
}
.place .name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.place .n {
  color: var(--ink-faint);
  font: var(--type-ui-meta);
  font-variant-numeric: tabular-nums;
}
.place .n.you {
  color: var(--vermilion-text);
  font-weight: 600;
}
.dot {
  width: 7px;
  height: 7px;
  flex: none;
  border-radius: 2px;
  background: var(--ink-faint);
}
.dot.unsorted {
  border-radius: 50%;
  background: var(--ink-muted);
}
.dot.you {
  border-radius: 50%;
  background: var(--vermilion);
}
.list-col,
.reader {
  min-height: 0;
  overflow-y: auto;
  border-radius: var(--radius-card);
  background: var(--sheet);
  padding: var(--space-4);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.list-head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.place-title {
  margin: 0;
  font: var(--type-ui-heading);
}
.search {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  color: var(--ink-faint);
}
.search input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: none;
  color: var(--ink);
  font: var(--type-ui-body);
  outline: none;
}
.pills {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.pill {
  padding: 2px 10px;
  border: 0;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  cursor: pointer;
}
.pill[aria-pressed='true'] {
  background: var(--ink);
  color: var(--on-ink);
}
.bulk {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 6px 6px 12px;
  border-radius: var(--radius-md);
  background: var(--ink);
  color: var(--on-ink);
  font: var(--type-ui-body);
}
.icon {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: var(--radius-md);
  background: none;
  color: inherit;
  cursor: pointer;
}
.said {
  margin: 0;
  color: var(--ink-muted);
  font: var(--type-ui-meta);
}
.said:empty {
  display: none;
}
.quiet {
  margin: var(--space-4) 0;
  color: var(--ink-muted);
  font: var(--type-ui-body);
}
.rows {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.row {
  position: relative;
  display: grid;
  grid-template-columns: 18px minmax(0, 1fr);
  gap: 8px;
  padding: 10px 12px 10px 8px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  cursor: pointer;
}
.row:hover {
  background: color-mix(in srgb, var(--sheet-sunken) 80%, var(--ink) 4%);
}
.row.on {
  background: var(--ai-soft);
  box-shadow: inset 0 0 0 1.5px var(--ai);
}
.row.checked {
  background: var(--ai-soft);
}
.check {
  width: 14px;
  height: 14px;
  margin-top: 3px;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: none;
  box-shadow: inset 0 0 0 1.4px var(--ink-faint);
  opacity: 0;
  cursor: pointer;
}
.row:hover .check,
.check:focus-visible,
.check[aria-checked='true'],
.rows:has(.check[aria-checked='true']) .check {
  opacity: 1;
}
.check[aria-checked='true'] {
  background: var(--ai);
  box-shadow: none;
}
.check[aria-checked='true']::after {
  content: '';
  display: block;
  width: 4px;
  height: 7px;
  margin: 2px auto 0;
  border: solid var(--on-ai);
  border-width: 0 2px 2px 0;
  transform: rotate(45deg);
}
.row-body {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.headline {
  font: var(--type-ui-body-strong);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.words {
  font: 400 15px/22px var(--font-serif);
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow-wrap: anywhere;
}
.words:empty {
  display: none;
}
.meta,
.reader-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  margin: 0;
  color: var(--ink-faint);
  font: var(--type-ui-meta);
}
.pin {
  color: var(--ink-muted);
}
.tag-chip {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 0 6px;
  border-radius: var(--radius-sm);
  background: var(--hover);
  color: var(--ink-muted);
  font: var(--type-ui-meta);
}
.tag-chip.big {
  padding: 2px 4px 2px 8px;
}
.tag-chip button {
  display: grid;
  place-items: center;
  padding: 2px;
  border: 0;
  background: none;
  color: inherit;
  cursor: pointer;
}
.reader {
  gap: var(--space-3);
  padding: var(--space-5);
}
.reader-title {
  margin: 0;
  font: var(--type-book-title);
}
.body {
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink);
  font: var(--type-manuscript-body);
  font-size: 17px;
  line-height: 27px;
  text-align: left;
  overflow-wrap: anywhere;
  cursor: text;
}
.faint {
  color: var(--ink-faint);
  font: var(--type-ui-body);
}
.edit {
  width: 100%;
  min-height: 140px;
  padding: var(--space-2);
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  color: var(--ink);
  font: 400 17px/27px var(--font-serif);
}
.url {
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  overflow-wrap: anywhere;
}
.tags {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}
.tag-field {
  width: 120px;
  padding: 2px 6px;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  color: var(--ink);
  font: var(--type-ui-meta);
  outline: none;
}
.tag-field:focus {
  background: var(--sheet-sunken);
}
.reader-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding-top: var(--space-2);
}
.reader-actions .shiro-button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.quiet-button {
  color: var(--ink-muted);
}
@media (max-width: 1080px) {
  .columns {
    grid-template-columns: 180px minmax(280px, 1fr) minmax(0, 1fr);
  }
}
@media (max-width: 699px) {
  .top {
    padding: calc(10px + env(safe-area-inset-top, 0px)) 12px 4px;
  }
  .esc {
    display: none;
  }
  .columns {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr);
    padding: 0 8px calc(8px + env(safe-area-inset-bottom, 0px));
  }
  .places {
    flex-direction: row;
    flex-wrap: nowrap;
    overflow-x: auto;
    align-items: center;
    padding: 0 0 6px;
  }
  .page-title,
  .places .kicker {
    display: none;
  }
  .place {
    flex: none;
  }
  .reader {
    display: none;
  }
  .reading .reader {
    display: flex;
    grid-row: 1 / -1;
    grid-column: 1;
  }
  .reading .list-col,
  .reading .places {
    display: none;
  }
}
</style>
