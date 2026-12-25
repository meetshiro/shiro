<script setup lang="ts">
import { Search } from 'lucide-vue-next'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { say } from '../../focus/collection'
import { useFocusStore } from '../../stores/focus'
import { useBackend } from '../../backend/types'
import { useNookFilter } from '../../composables/useNookFilter'
import { useOpenExtras } from '../../extras/open'
import FocusControls from './FocusControls.vue'
import FocusGallery from './FocusGallery.vue'
import FocusThumb from './FocusThumb.vue'

// The ensō's Nook (docs/focus/README.md): a column up the window's right edge, from the ring to
// the top. It holds the nook's backdrops and its own settings, then every nook with a search and
// the moods. Pointing at a nook shows it behind, the page faded so it reads; a click stays in it
// and the column stays open, so the next one is a click away.

const emit = defineEmits<{ close: [] }>()
const { t, locale } = useI18n()
const focus = useFocusStore()
const name = (l: { en: string; fr?: string } | undefined) => say(l, locale.value)

const { dark, query, filter, moods, shown, plainShown, sceneOf } = useNookFilter()
const collection = computed(() => focus.collection)
const current = computed(() => focus.prefs.collection)
/** Sharing the writer's own nook, in place of the column's contents. */
const more = ref(false)
const canShare = !!useBackend().cloud
const openExtras = useOpenExtras()
function findMore() {
  emit('close')
  void openExtras('retreats')
}

function look(id: string) {
  focus.preview = id
}
function pick(id: string) {
  focus.pickCollection(id)
  focus.preview = null
}
/** The keyboard leaving the list ends the preview, as the pointer leaving it does. */
function onFocusOut(e: FocusEvent) {
  const list = e.currentTarget as HTMLElement
  if (!(e.relatedTarget instanceof Node) || !list.contains(e.relatedTarget)) focus.preview = null
}
/** Up and down walk the nooks, each shown behind as it takes the focus. */
function onListKey(e: KeyboardEvent) {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
  const rows = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('.row')]
  const next = rows[rows.indexOf(e.target as HTMLElement) + (e.key === 'ArrowDown' ? 1 : -1)]
  if (!next) return
  e.preventDefault()
  next.focus()
}
/** Esc steps back from sharing first; the ensō closes the column when there is nothing to. */
function back() {
  if (!more.value) return false
  more.value = false
  return true
}
defineExpose({ back })

onMounted(() => {
  void focus.loadInstalled()
  void focus.loadMine()
})
onBeforeUnmount(() => {
  focus.preview = null
})
</script>

<template>
  <section
    class="focus-nook"
    role="region"
    :aria-label="t('focusPanel.nook')"
    data-testid="focus-enso-panel"
    data-name="nook"
  >
    <FocusGallery v-if="more" @back="more = false" />
    <template v-else>
      <header class="head">
        <small class="kicker">{{ t('focusPanel.nook') }}</small>
        <h2 class="name" data-testid="focus-nook-name">
          {{ collection ? name(collection.name) : t('focusPanel.chooser.none') }}
        </h2>
        <p class="about">
          {{ collection ? name(collection.description) : t('focusPanel.chooser.noneHint') }}
        </p>
      </header>

      <!-- The nook's backdrops and its own settings, as the tab's Backdrop menu has them. -->
      <template v-if="collection">
        <small class="kicker">
          {{ t('focus.scenes') }}
          <span v-if="focus.scene" class="now">{{ name(focus.scene.name) }}</span>
        </small>
        <FocusControls :sections="['scenes']" part="nook" testid="focus-nook-controls" />
      </template>

      <div class="every">
        <small class="kicker">{{ t('focusPanel.everyNook') }}</small>
        <label class="search">
          <Search :size="14" :stroke-width="1.8" aria-hidden="true" />
          <input
            v-model="query"
            type="search"
            :placeholder="t('focusPanel.chooser.search', { n: focus.collections.length })"
            :aria-label="t('focusPanel.chooser.search', { n: focus.collections.length })"
            data-testid="focus-nook-search"
          />
        </label>
      </div>
      <div class="chips" role="radiogroup" :aria-label="t('focusPanel.moodsLabel')">
        <button
          v-for="f in ['all', 'recent', ...moods]"
          :key="f"
          type="button"
          role="radio"
          class="chip"
          :aria-checked="filter === f"
          :data-testid="`focus-mood-${f}`"
          @click="filter = f as typeof filter"
        >
          {{
            f === 'all'
              ? t('focusPanel.chooser.all')
              : f === 'recent'
                ? t('focusPanel.chooser.recent')
                : t(`focusPanel.moods.${f}`)
          }}
        </button>
      </div>

      <div
        class="list"
        data-testid="focus-nook-list"
        @mouseleave="focus.preview = null"
        @focusout="onFocusOut"
        @keydown="onListKey"
      >
        <button
          v-for="c in shown"
          :key="c.id"
          type="button"
          class="row"
          :class="{ on: current === c.id }"
          :aria-current="current === c.id ? 'true' : undefined"
          :data-testid="`focus-nook-${c.id}`"
          @mouseenter="look(c.id)"
          @focus="look(c.id)"
          @click="pick(c.id)"
        >
          <span class="cover">
            <img v-if="c.cover" :src="c.cover" alt="" />
            <FocusThumb v-else-if="sceneOf(c)" :scene="sceneOf(c)!" :dark="dark" />
          </span>
          <span class="text">
            <span class="title">
              {{ name(c.name) }}
              <span v-if="current === c.id" class="here">{{
                t('focusPanel.chooser.current')
              }}</span>
            </span>
            <span class="desc">{{ name(c.description) }}</span>
            <span class="meta">{{
              t('focusPanel.backdrops', { n: c.scenes.length }, c.scenes.length)
            }}</span>
          </span>
        </button>
        <button
          v-if="plainShown"
          type="button"
          class="row"
          :class="{ on: current === 'plain' }"
          :aria-current="current === 'plain' ? 'true' : undefined"
          data-testid="focus-nook-plain"
          @mouseenter="look('plain')"
          @focus="look('plain')"
          @click="pick('plain')"
        >
          <span class="cover plain" />
          <span class="text">
            <span class="title">
              {{ t('focusPanel.chooser.none') }}
              <span v-if="current === 'plain'" class="here">{{
                t('focusPanel.chooser.current')
              }}</span>
            </span>
            <span class="desc">{{ t('focusPanel.chooser.noneHint') }}</span>
          </span>
        </button>
        <p v-if="!shown.length && query.trim()" class="none">
          {{ t('focusPanel.chooser.noMatch', { q: query.trim() }) }}
        </p>
        <p class="foot">
          <span>{{ t('focusPanel.chooser.hint') }}</span>
          <span class="links">
            <button
              v-if="canShare"
              type="button"
              class="shiro-link"
              data-testid="focus-share-open"
              @click="more = true"
            >
              {{ t('focus.gallery.share.title') }}
            </button>
            <button
              type="button"
              class="shiro-link"
              data-testid="focus-nook-more"
              @click="findMore"
            >
              {{ t('focusPanel.chooser.findMore') }}
            </button>
          </span>
        </p>
      </div>
    </template>
  </section>
</template>

<style scoped>
/* Up the right edge: under the corner's Leave, over the ensō's leaves. */
.focus-nook {
  position: fixed;
  z-index: 22;
  top: calc(60px + env(safe-area-inset-top, 0px));
  right: calc(16px + env(safe-area-inset-right, 0px));
  bottom: calc(206px + env(safe-area-inset-bottom, 0px));
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  width: 344px;
  max-width: calc(100 * var(--vw) - 32px);
  padding: var(--space-3) var(--space-4) var(--space-4);
  border-radius: var(--radius-lg);
  overflow-y: auto;
  background: color-mix(in srgb, var(--sheet) 90%, transparent);
  backdrop-filter: blur(20px) saturate(1.1);
  -webkit-backdrop-filter: blur(20px) saturate(1.1);
  box-shadow: var(--shadow-float);
  color: var(--ink);
  font: var(--type-ui-body);
}
.kicker {
  flex: none;
  font: var(--type-ui-meta);
  font-weight: 500;
  color: var(--ink-faint);
  text-transform: uppercase;
  letter-spacing: 0.06em;
}
.kicker .now {
  margin-left: 6px;
  color: var(--ink);
  text-transform: none;
  letter-spacing: 0;
}
.head {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.name {
  margin: 0;
  font: var(--type-card-title);
}
.about {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
/* The backdrops and the nook's settings are the tab's own, laid in the column: no panel of their
   own, and backdrops large enough to tell apart. */
.focus-nook :deep(.focus-panel) {
  flex: none;
  z-index: auto;
  width: auto;
  max-width: none;
  max-height: none;
  padding: 0;
  border-radius: 0;
  overflow: visible;
  background: none;
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
  box-shadow: none;
}
.focus-nook :deep(.focus-panel .scenes) {
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
}
.every {
  flex: none;
  display: flex;
  align-items: center;
  gap: var(--space-3);
}
.search {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 6px;
  width: 176px;
  height: 28px;
  padding: 0 var(--space-2);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--ink) 6%, transparent);
  color: var(--ink-muted);
}
.search input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-meta);
  outline: none;
}
.search:focus-within {
  box-shadow: 0 0 0 2px var(--focus);
}
/* The moods on one line, scrolling sideways, so the nooks keep the height. */
.chips {
  flex: none;
  display: flex;
  gap: 6px;
  margin: 0 calc(-1 * var(--space-4));
  padding: 2px var(--space-4);
  overflow-x: auto;
  scrollbar-width: none;
}
.chip {
  flex: none;
  height: 24px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--ink) 6%, transparent);
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  white-space: nowrap;
  cursor: pointer;
}
.chip:hover {
  color: var(--ink);
}
.chip[aria-checked='true'] {
  background: var(--ink);
  color: var(--on-ink, var(--sheet));
}
.chip:focus-visible,
.row:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
}
/* Every nook: the list takes what height is left, and scrolls on its own. */
.list {
  flex: 1 0 168px;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0 calc(-1 * var(--space-2));
  padding: 0 var(--space-2);
  overflow-y: auto;
}
.row {
  flex: none;
  display: grid;
  grid-template-columns: 80px minmax(0, 1fr);
  align-items: center;
  gap: var(--space-3);
  padding: 6px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}
.row:hover,
.row:focus-visible {
  background: color-mix(in srgb, var(--ink) 6%, transparent);
}
.row.on {
  background: color-mix(in srgb, var(--ink) 10%, transparent);
}
.cover {
  position: relative;
  display: block;
  aspect-ratio: 16 / 10;
  border-radius: var(--radius-sm);
  overflow: hidden;
  background: var(--sheet-sunken);
}
.cover img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.cover :deep(.thumb) {
  position: absolute;
  inset: 0;
  height: 100%;
  border-radius: 0;
}
.cover.plain {
  background: var(--sheet);
  box-shadow: inset 0 0 0 1px var(--line);
}
.text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.title {
  font: var(--type-ui-body-strong);
}
.here {
  margin-left: 4px;
  padding: 1px 7px;
  border-radius: var(--radius-pill);
  background: var(--ink);
  color: var(--on-ink, var(--sheet));
  font: var(--type-ui-meta);
}
.desc {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.meta {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.none {
  margin: var(--space-4) 0;
  text-align: center;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.foot {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 4px var(--space-3);
  margin: var(--space-2) 6px 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.links {
  display: inline-flex;
  gap: var(--space-3);
}
</style>
