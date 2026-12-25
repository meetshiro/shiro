<script setup lang="ts">
import { Search, X } from 'lucide-vue-next'
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { say } from '../../focus/collection'
import { useFocusStore } from '../../stores/focus'
import { useBackend } from '../../backend/types'
import { useNookFilter } from '../../composables/useNookFilter'
import { useOpenExtras } from '../../extras/open'
import FocusGallery from './FocusGallery.vue'
import FocusThumb from './FocusThumb.vue'

// Every nook at once, over the whole screen (docs/focus/README.md): search, moods, and big covers.
// Pointing at a cover shows that nook behind, full size, without changing the music; a click stays
// in it. Finding new nooks opens Extras on its Nooks shelf (docs/extras.md); sharing one's own
// nook opens here.

const emit = defineEmits<{ close: [] }>()
const { t, locale } = useI18n()
const focus = useFocusStore()
const name = (l: { en: string; fr?: string } | undefined) => say(l, locale.value)

const { dark, query, filter, moods, shown, plainShown, sceneOf } = useNookFilter()
/** Sharing the writer's own nook, in place of the covers. */
const more = ref(false)
const backend = useBackend()
const canShare = !!backend.cloud
/** A nook narrowed to its free part says it is in Shiro Cloud; a phone store build never does. */
const inCloud = (id: string) => focus.narrowed.has(id) && !backend.store
const openExtras = useOpenExtras()
function findMore() {
  close()
  void openExtras('retreats')
}
const searchEl = ref<HTMLInputElement | null>(null)

const current = computed(() => focus.prefs.collection)

function look(id: string) {
  focus.preview = id
}
function pick(id: string) {
  focus.pickCollection(id)
  close()
}
function close() {
  focus.preview = null
  emit('close')
}
function onKey(e: KeyboardEvent) {
  if (e.key !== 'Escape') return
  e.preventDefault()
  e.stopPropagation()
  if (more.value) more.value = false
  else close()
}
onMounted(() => {
  void focus.loadInstalled()
  void focus.loadMine()
  focus.choosing = true
  globalThis.addEventListener('keydown', onKey, true)
  void nextTick(() => searchEl.value?.focus())
})
onBeforeUnmount(() => {
  globalThis.removeEventListener('keydown', onKey, true)
  focus.preview = null
  focus.choosing = false
})
</script>

<template>
  <Teleport to="body">
    <div
      class="focus-chooser"
      role="dialog"
      aria-modal="true"
      :aria-label="t('focusPanel.chooser.title')"
      data-testid="focus-chooser"
    >
      <div v-if="more" class="gallery-wrap">
        <FocusGallery class="gallery" @back="more = false" />
      </div>
      <template v-else>
        <header class="top">
          <h2 class="title">{{ t('focusPanel.chooser.title') }}</h2>
          <label class="search">
            <Search :size="16" :stroke-width="1.8" aria-hidden="true" />
            <input
              ref="searchEl"
              v-model="query"
              type="search"
              :placeholder="t('focusPanel.chooser.search', { n: focus.collections.length })"
              :aria-label="t('focusPanel.chooser.search', { n: focus.collections.length })"
              data-testid="focus-chooser-search"
            />
          </label>
          <button
            type="button"
            class="close"
            :aria-label="t('focusPanel.chooser.close')"
            :title="t('focusPanel.chooser.close')"
            data-testid="focus-chooser-close"
            @click="close"
          >
            <X :size="18" :stroke-width="1.8" />
          </button>
        </header>
        <div class="chips" role="radiogroup" :aria-label="t('focusPanel.chooser.title')">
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
        <div class="grid" @mouseleave="focus.preview = null">
          <button
            v-for="c in shown"
            :key="c.id"
            type="button"
            class="card"
            :class="{ on: current === c.id }"
            :data-testid="`focus-nook-${c.id}`"
            @mouseenter="look(c.id)"
            @focus="look(c.id)"
            @click="pick(c.id)"
          >
            <span class="cover">
              <img v-if="c.cover" :src="c.cover" alt="" />
              <FocusThumb v-else-if="sceneOf(c)" :scene="sceneOf(c)!" :dark="dark" />
              <span v-if="current === c.id" class="now">{{ t('focusPanel.chooser.current') }}</span>
            </span>
            <span class="name">{{ name(c.name) }}</span>
            <span v-if="inCloud(c.id)" class="meta" :data-testid="`focus-nook-cloud-${c.id}`">{{
              t('focusPanel.inCloud')
            }}</span>
            <span v-else class="meta">{{
              t('focusPanel.backdrops', { n: c.scenes.length }, c.scenes.length)
            }}</span>
          </button>
          <button
            v-if="plainShown"
            type="button"
            class="card"
            :class="{ on: current === 'plain' }"
            data-testid="focus-nook-plain"
            @mouseenter="look('plain')"
            @focus="look('plain')"
            @click="pick('plain')"
          >
            <span class="cover plain" />
            <span class="name">{{ t('focusPanel.chooser.none') }}</span>
            <span class="meta">{{ t('focusPanel.chooser.noneHint') }}</span>
          </button>
          <p v-if="!shown.length && query.trim()" class="none">
            {{ t('focusPanel.chooser.noMatch', { q: query.trim() }) }}
          </p>
        </div>
        <footer class="foot">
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
              data-testid="focus-chooser-more"
              @click="findMore"
            >
              {{ t('focusPanel.chooser.findMore') }}
            </button>
          </span>
        </footer>
      </template>
    </div>
  </Teleport>
</template>

<style scoped>
.links {
  display: inline-flex;
  gap: var(--space-4);
}
/* Over the whole screen, light enough that the nook behind shows through between the covers. */
.focus-chooser {
  position: fixed;
  inset: 0;
  z-index: 25;
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  padding: calc(40px + env(safe-area-inset-top, 0px)) max(40px, env(safe-area-inset-right, 0px))
    calc(28px + env(safe-area-inset-bottom, 0px)) max(40px, env(safe-area-inset-left, 0px));
  background: linear-gradient(
    color-mix(in srgb, var(--sheet) 72%, transparent),
    color-mix(in srgb, var(--sheet) 20%, transparent) 46%,
    color-mix(in srgb, var(--sheet) 64%, transparent)
  );
  color: var(--ink);
  animation: chooser-in 0.35s var(--ease) both;
}
.top {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  width: 100%;
  max-width: 1200px;
  margin: 0 auto;
}
.title {
  margin: 0;
  font: var(--type-page-title);
}
.search {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  width: min(320px, 40 * var(--vw));
  height: 36px;
  padding: 0 var(--space-3);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--sheet) 80%, transparent);
  box-shadow: inset 0 0 0 1px var(--field-edge, var(--line));
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  color: var(--ink-muted);
}
.search input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body);
  outline: none;
}
.search:focus-within {
  box-shadow: 0 0 0 2px var(--focus);
}
.close {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border: 0;
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--sheet) 80%, transparent);
  color: var(--ink);
}
.close:hover {
  background: var(--sheet);
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  width: 100%;
  max-width: 1200px;
  margin: 0 auto;
}
.chip {
  height: 30px;
  padding: 0 var(--space-3);
  border: 0;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--sheet) 70%, transparent);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  color: var(--ink-muted);
  font: var(--type-ui-body);
}
.chip:hover {
  color: var(--ink);
}
.chip[aria-checked='true'] {
  background: var(--ink);
  color: var(--on-ink, var(--sheet));
}
.grid {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  align-content: start;
  gap: var(--space-4);
  width: 100%;
  max-width: 1200px;
  margin: 0 auto;
  padding: 4px;
}
.card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px 8px 10px;
  border: 0;
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--sheet) 76%, transparent);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  color: var(--ink);
  text-align: left;
  transition:
    transform 0.18s var(--ease),
    box-shadow 0.18s var(--ease);
}
.card:hover,
.card:focus-visible {
  transform: translateY(-2px);
  box-shadow: var(--shadow-float);
  outline: none;
}
.card:focus-visible {
  box-shadow: 0 0 0 2px var(--focus);
}
.card.on {
  box-shadow: 0 0 0 2px var(--ink);
}
.cover {
  position: relative;
  display: block;
  aspect-ratio: 16 / 10;
  border-radius: var(--radius-md);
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
.now {
  position: absolute;
  left: 6px;
  top: 6px;
  padding: 1px 8px;
  border-radius: var(--radius-pill);
  background: var(--ink);
  color: var(--on-ink, var(--sheet));
  font: var(--type-ui-meta);
}
.name {
  padding: 4px 4px 0;
  font: var(--type-ui-body-strong);
}
.meta {
  padding: 0 4px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.none {
  grid-column: 1 / -1;
  margin: var(--space-6) 0;
  text-align: center;
  color: var(--ink-muted);
  font: var(--type-ui-body);
}
.foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  width: 100%;
  max-width: 1200px;
  margin: 0 auto;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.gallery-wrap {
  flex: 1;
  min-height: 0;
  display: flex;
  justify-content: center;
}
.gallery {
  width: min(520px, 100%);
  max-height: 100%;
  overflow-y: auto;
  padding: var(--space-4);
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--sheet) 90%, transparent);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  box-shadow: var(--shadow-float);
}
@keyframes chooser-in {
  from {
    opacity: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .focus-chooser,
  .card {
    animation: none;
    transition: none;
  }
}
@media (max-width: 640px) {
  .focus-chooser {
    padding-left: max(16px, env(safe-area-inset-left, 0px));
    padding-right: max(16px, env(safe-area-inset-right, 0px));
  }
  .grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
