<script setup lang="ts">
import { stillMotion } from '../../motion'
import { ChevronRight, Search } from 'lucide-vue-next'
import {
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useExtrasActions } from '../../extras/actions'
import {
  KIND_COLOR,
  bentoOf,
  discover,
  filterItems,
  linkOf,
  parseLink,
  tabsWith,
  windowOf,
  type ExtraItem,
  type ExtrasTab,
} from '../../extras/catalogue'
import glide from '../../assets/brand/heron-milestone-static.svg?raw'
import { useBackend } from '../../backend/types'
import { useCheckoutStore } from '../../stores/checkout'
import { useExtrasStore } from '../../stores/extras'
import BrandArt from '../base/BrandArt.vue'
import ShiroSelect from '../base/ShiroSelect.vue'
import ExtrasCard from './ExtrasCard.vue'
import ExtrasCover from './ExtrasCover.vue'
import ExtrasDetail from './ExtrasDetail.vue'
import ExtrasTrial from './ExtrasTrial.vue'
import ExtrasWindow from './ExtrasWindow.vue'

// Extras (docs/extras.md): everything a writer can add to Shiro, in one modal opened from the
// rail, Cmd+K, a deep link (?extras=<tab> or ?extras=<tab>/<id> on any route) and each gallery's
// old "browse" button. The query parameter is the modal's state: closing removes it, Back goes
// back. It reads as a calm shop: the week's window and a row per shelf on Discover, tall cards
// coloured by kind, a page to try a nook on, and the heron, who keeps the shop, carries what the
// writer adds to Yours, fishes for a search that finds nothing and rests while offline.
const { t, locale, d } = useI18n()
const route = useRoute()
const router = useRouter()
const extras = useExtrasStore()
const backend = useBackend()
const cloud = backend.cloud ?? null

const link = computed(() => parseLink(route.query.extras))
const open = computed({
  get: () => !!link.value,
  set: (v: boolean) => {
    if (!v) close()
  },
})
function close() {
  const query = { ...route.query }
  delete query.extras
  void router.replace({ query })
}
function go(tab: ExtrasTab, id?: string | null) {
  void router.replace({ query: { ...route.query, extras: linkOf(tab, id) } })
}

watch(
  () => locale.value,
  (l) => {
    extras.locale = l
    extras.dictionaryName = (id: string) => t(`settings.editor.dictionaryNames.${id}`)
  },
  { immediate: true },
)
watch(open, (o) => o && extras.opened(), { immediate: true })

const tabs = computed(() => tabsWith(extras.items, extras.context))
const tab = computed<ExtrasTab>(() => {
  const want = link.value?.tab ?? 'discover'
  return tabs.value.includes(want) ? want : 'discover'
})
const query = computed(() => ({ ...extras.query, tab: tab.value }))
const shown = computed(() => filterItems(extras.items, query.value, extras.context))
const searching = computed(() => !!extras.query.text.trim())
/** Nooks are pictures first: their shelf is a bento of mixed tiles, the others a plain grid. */
const bento = computed(() => (tab.value === 'retreats' ? bentoOf(shown.value.length) : null))
const sections = computed(() =>
  tab.value === 'discover' && !searching.value ? discover(extras.items, extras.context) : null,
)
/** The week's window, read when Extras opens; it changes on Monday. */
const now = ref(new Date())
watch(open, (o) => o && (now.value = new Date()))
const slides = computed(() =>
  tab.value === 'discover' && !searching.value
    ? windowOf(extras.items, extras.context, now.value)
    : [],
)

/** The item a deep link or a card opened: by its key, its listing or its own id. */
const opened = computed<ExtraItem | null>(() => {
  const id = link.value?.id
  if (!id) return null
  const all = extras.items
  return (
    all.find((x) => x.key === id) ??
    all.find((x) => x.listing?.id === id) ??
    all.find((x) => x.id === id && (tab.value === 'discover' || x.tab === tab.value)) ??
    null
  )
})
const linkId = (x: ExtraItem) => x.listing?.id ?? x.key
function show(x: ExtraItem) {
  go(tab.value, linkId(x))
}
function back() {
  go(tab.value)
  void nextTick(() => grid.value?.querySelector<HTMLElement>('.hit')?.focus())
}
function clearSearch() {
  extras.query.text = ''
}
function seeNooks() {
  extras.query.text = ''
  go('retreats')
}

const { actionsFor, busy, failed, scope, scoped, signedIn, wantBuy } = useExtrasActions(close)
/** The price filter shows only once something is for sale, never in a store's phone app. */
const anyPaid = computed(() => !backend.store && extras.items.some((x) => !!x.offer))

// ---------------------------------------------------------------- keyboard

const tablist = ref<HTMLElement>()
const grid = ref<HTMLElement>()
function onTabKey(e: KeyboardEvent) {
  const i = tabs.value.indexOf(tab.value)
  const step =
    e.key === 'ArrowRight' || e.key === 'ArrowDown'
      ? 1
      : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
        ? -1
        : 0
  if (!step && e.key !== 'Home' && e.key !== 'End') return
  e.preventDefault()
  const n = tabs.value.length
  const next = e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : (i + step + n) % n
  go(tabs.value[next]!)
  void nextTick(() => tablist.value?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus())
}
/** Escape leaves a trial, then goes back from an item's page; from the shelf it closes. */
/**
 * The sheet that waits for a payment and the thank you after it show over Extras, outside its
 * window: a press on one of them (its Close) is not a press outside Extras, which closed with it.
 */
const checkout = useCheckoutStore()
function heldByPayment(e: Event) {
  if (checkout.waiting || checkout.paid) e.preventDefault()
}
function onEscape(e: KeyboardEvent) {
  if (trying.value) {
    e.preventDefault()
    trying.value = null
    return
  }
  if (opened.value) {
    e.preventDefault()
    back()
  }
}

// ---------------------------------------------------------------- the quiet rows

const signedOutRow = computed(() => !!cloud && !extras.allowed)
const asOf = computed(() =>
  extras.asOf ? t('extras.asOf', { date: d(new Date(extras.asOf), 'dayMonth') }) : null,
)
const filtersOpen = ref(false)

// ---------------------------------------------------------------- try it on a page (7A)

const tryable = (x: ExtraItem) => extras.tryable(x)
const trying = ref<ExtraItem | null>(null)
function tryOn(x: ExtraItem) {
  trying.value = x
}
watch(open, (o) => !o && (trying.value = null))
// Try it now from outside (Home): Extras opens on the item and goes straight to its trial.
watch(
  [open, opened],
  ([o, x]) => {
    const want = extras.pendingTry
    if (!o || !want) return
    extras.pendingTry = null
    if (x && (x.key === want || x.aliases.includes(want)) && tryable(x)) tryOn(x)
  },
  { immediate: true },
)
/** The item being tried, as the shelf has it now (it may have been added meanwhile). */
const tried = computed(() => {
  const x = trying.value
  if (!x) return null
  return extras.items.find((i) => i.key === x.key || i.aliases.includes(x.key)) ?? x
})

// ---------------------------------------------------------------- the heron carries it (6b)

/** Items that were not the writer's when an action started on them. */
const pending = new Set<string>()
const find = (key: string) =>
  extras.items.find((x) => x.key === key || x.aliases.includes(key)) ?? null
const theirs = (x: ExtraItem | null) => !!x && (x.installed || x.owned)
watch(busy, (b) => {
  for (const key of Object.keys(b)) if (!theirs(find(key))) pending.add(key)
  for (const key of [...pending]) {
    if (b[key]) continue
    pending.delete(key)
    void nextTick(() => {
      const x = find(key)
      if (theirs(x)) deliver(key, x!)
    })
  }
})

const content = ref<{ $el: HTMLElement } | null>(null)
const flyer = ref<HTMLElement>()
const flight = ref<ExtraItem | null>(null)
const lit = ref(false)
const said = ref('')
const still = stillMotion()
let litTimer = 0
/** The heron's gliding pose, cropped to the bird. */
const glider = glide.replace(/viewBox="[^"]*"/, 'viewBox="325 118 230 92"')

function light() {
  lit.value = true
  clearTimeout(litTimer)
  litTimer = window.setTimeout(() => (lit.value = false), 1800)
}
/** Flies a small copy of what was added from where it was to the Yours tab, then lights it. */
async function deliver(key: string, x: ExtraItem) {
  said.value = t('extras.delivered', { title: x.title })
  const root = content.value?.$el
  const to = root?.querySelector<HTMLElement>('[data-testid="extras-tab-yours"]')
  const from =
    root?.querySelector<HTMLElement>('[data-testid="extras-trial"] .bar') ??
    root?.querySelector<HTMLElement>('[data-testid="extras-detail"] .preview') ??
    root?.querySelector<HTMLElement>(`[data-testid="extras-card-${CSS.escape(key)}"]`)
  if (still || !root || !to || !from || !root.animate) return light()
  flight.value = x
  await nextTick()
  const el = flyer.value
  if (!el) return light()
  const box = root.getBoundingClientRect()
  const a = from.getBoundingClientRect()
  const b = to.getBoundingClientRect()
  const x0 = a.left + a.width / 2 - box.left
  const y0 = a.top + a.height / 3 - box.top
  const x1 = b.left + b.width / 2 - box.left
  const y1 = b.top + b.height / 2 - box.top
  // One curve up and over, the heron a little larger at the top of its arc.
  const cx = (x0 + x1) / 2
  const cy = Math.min(y0, y1) - 140
  const frames = Array.from({ length: 13 }, (_, i) => {
    const u = i / 12
    const px = (1 - u) ** 2 * x0 + 2 * (1 - u) * u * cx + u ** 2 * x1
    const py = (1 - u) ** 2 * y0 + 2 * (1 - u) * u * cy + u ** 2 * y1
    const s = 0.7 + 0.5 * Math.sin(Math.PI * u) - 0.3 * u
    const flip = x1 < x0 ? -1 : 1
    return {
      transform: `translate(${px}px, ${py}px) translate(-50%, -50%) scale(${flip * s}, ${s})`,
      opacity: u > 0.92 ? 0 : 1,
    }
  })
  await el.animate(frames, { duration: 1150, easing: 'cubic-bezier(0.3, 0, 0.4, 1)' }).finished
  flight.value = null
  light()
}
onBeforeUnmount(() => clearTimeout(litTimer))
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay extras-overlay" />
      <DialogContent
        ref="content"
        class="shiro-dialog extras"
        data-testid="extras"
        :aria-describedby="undefined"
        @escape-key-down="onEscape"
        @pointer-down-outside="heldByPayment"
        @interact-outside="heldByPayment"
      >
        <header class="top">
          <DialogTitle class="shiro-dialog-title name">{{ t('extras.title') }}</DialogTitle>
          <DialogDescription class="sr-only">{{ t('extras.intro') }}</DialogDescription>
          <nav
            ref="tablist"
            class="tabs"
            role="tablist"
            aria-orientation="horizontal"
            :aria-label="t('extras.title')"
            @keydown="onTabKey"
          >
            <button
              v-for="x in tabs"
              :key="x"
              type="button"
              role="tab"
              class="tab tap-tall"
              :class="{ ai: x === 'ai', lit: x === 'yours' && lit }"
              :aria-selected="x === tab"
              :tabindex="x === tab ? 0 : -1"
              :data-testid="`extras-tab-${x}`"
              @click="go(x)"
            >
              <i
                v-if="x !== 'discover' && x !== 'yours'"
                class="kind-dot"
                :style="{ background: KIND_COLOR[x] }"
                aria-hidden="true"
              />{{ t(`extras.tabs.${x}`) }}
            </button>
          </nav>
          <button
            type="button"
            class="shiro-button quiet close"
            data-testid="extras-close"
            @click="close"
          >
            {{ t('extras.close') }}
          </button>
        </header>

        <div class="main">
          <ExtrasDetail
            v-if="opened"
            v-model:scope="scope"
            :item="opened"
            :actions="actionsFor(opened)"
            :busy="busy[opened.key]"
            :failed="failed[opened.key]"
            :scoped="scoped(opened)"
            :sign-in="!signedIn && wantBuy?.key === opened.key"
            :tryable="tryable(opened)"
            @back="back"
            @try="tryOn(opened)"
          />
          <template v-else>
            <div class="tools" role="search">
              <label class="search">
                <Search :size="16" :stroke-width="1.8" aria-hidden="true" />
                <input
                  v-model="extras.query.text"
                  type="search"
                  class="shiro-input"
                  :aria-label="t('extras.search')"
                  :placeholder="t('extras.search')"
                  data-testid="extras-search"
                />
              </label>
              <button
                type="button"
                class="shiro-button quiet filters-toggle"
                :aria-expanded="filtersOpen"
                data-testid="extras-filters"
                @click="filtersOpen = !filtersOpen"
              >
                {{ t('extras.filters.title') }}
              </button>
            </div>
            <div v-if="filtersOpen" class="filters" data-testid="extras-filter-row">
              <ShiroSelect
                v-model="extras.query.maker"
                :aria-label="t('extras.filters.maker')"
                data-testid="extras-filter-maker"
              >
                <option value="">{{ t('extras.filters.anyone') }}</option>
                <option value="shiro">{{ t('extras.byShiro') }}</option>
                <option value="community">{{ t('extras.community') }}</option>
              </ShiroSelect>
              <ShiroSelect
                v-if="anyPaid"
                v-model="extras.query.price"
                :aria-label="t('extras.filters.price')"
                data-testid="extras-filter-price"
              >
                <option value="">{{ t('extras.filters.anyPrice') }}</option>
                <option v-for="o in ['free', 'cloud', 'paid'] as const" :key="o" :value="o">
                  {{ t(`extras.filters.prices.${o}`) }}
                </option>
              </ShiroSelect>
              <ShiroSelect
                v-model="extras.query.language"
                :aria-label="t('extras.filters.language')"
              >
                <option value="">{{ t('extras.filters.anyLanguage') }}</option>
                <option value="en">EN</option>
                <option value="fr">FR</option>
                <option value="de">DE</option>
                <option value="es">ES</option>
              </ShiroSelect>
              <ShiroSelect v-model="extras.query.sort" :aria-label="t('extras.filters.sort')">
                <option v-for="o in ['popular', 'new', 'updated'] as const" :key="o" :value="o">
                  {{ t(`extras.filters.sorts.${o}`) }}
                </option>
              </ShiroSelect>
              <label class="check">
                <input
                  v-model="extras.query.installed"
                  type="checkbox"
                  data-testid="extras-filter-installed"
                />
                {{ t('extras.installed') }}
              </label>
              <label v-if="!extras.context.aiOff" class="check">
                <input v-model="extras.query.noAi" type="checkbox" />
                {{ t('extras.filters.noAi') }}
              </label>
            </div>

            <div v-if="signedOutRow" class="quiet-row" data-testid="extras-online-row">
              <p>{{ t('extras.oneClick') }}</p>
              <button
                type="button"
                class="shiro-button small"
                data-testid="extras-see-online"
                @click="extras.seeOnline()"
              >
                {{ t('extras.seeOnline') }}
              </button>
            </div>
            <!-- Offline (6d): the heron rests on one leg; what is on this device is below. -->
            <div
              v-else-if="extras.state === 'offline'"
              class="quiet-row resting"
              role="status"
              data-testid="extras-offline"
            >
              <BrandArt name="heron-offline" class="rest-heron" />
              <div class="rest-words">
                <p class="rest-title">{{ t('extras.resting') }}</p>
                <p>
                  {{ t('extras.offline') }}<template v-if="asOf"> {{ asOf }}</template>
                </p>
              </div>
              <button type="button" class="shiro-button small" @click="extras.load(true)">
                {{ t('focus.retry') }}
              </button>
            </div>
            <p v-else-if="extras.state === 'loading'" class="quiet-row" role="status">
              {{ t('extras.loading') }}
            </p>

            <p
              v-if="backend.store && tab === 'tools'"
              class="quiet-row"
              data-testid="extras-built-in-only"
            >
              {{ t('extras.builtInOnly') }}
            </p>

            <div ref="grid" class="shelf" role="tabpanel" :aria-label="t(`extras.tabs.${tab}`)">
              <template v-if="sections">
                <ExtrasWindow
                  v-if="slides.length"
                  :slides="slides"
                  :tryable="tryable"
                  @open="show"
                  @try="tryOn"
                />
                <section
                  v-for="s in sections"
                  :key="s.id"
                  class="row"
                  :data-testid="`extras-row-${s.id}`"
                >
                  <div class="row-head">
                    <h3 class="row-title">{{ t(`extras.tabs.${s.id}`) }}</h3>
                    <span class="row-note">{{ t(`extras.rows.${s.id}`) }}</span>
                    <button
                      v-if="s.total > s.items.length || s.total > 3"
                      type="button"
                      class="see-all"
                      :data-testid="`extras-see-all-${s.id}`"
                      @click="go(s.id)"
                    >
                      {{ t('extras.seeAll', { n: s.total }) }}
                      <ChevronRight :size="14" :stroke-width="1.8" aria-hidden="true" />
                    </button>
                  </div>
                  <ul class="strip">
                    <ExtrasCard
                      v-for="x in s.items"
                      :key="x.key"
                      :item="x"
                      :busy="busy[x.key]"
                      @open="show(x)"
                    />
                  </ul>
                </section>
              </template>
              <template v-else>
                <!-- A search that finds nothing (6c): the heron fishes in the reeds. -->
                <div
                  v-if="!shown.length && searching"
                  class="still-water"
                  data-testid="extras-no-match"
                >
                  <span class="pond">
                    <BrandArt name="heron-waiting" class="pond-heron" />
                    <span class="ring one" aria-hidden="true" />
                    <span class="ring two" aria-hidden="true" />
                  </span>
                  <p class="still-title">
                    {{ t('extras.noMatch.title', { q: extras.query.text.trim() }) }}
                  </p>
                  <p class="still-hint">{{ t('extras.noMatch.hint') }}</p>
                  <div class="still-acts">
                    <button type="button" class="shiro-button" @click="clearSearch">
                      {{ t('extras.noMatch.clear') }}
                    </button>
                    <button
                      v-if="tabs.includes('retreats')"
                      type="button"
                      class="shiro-button"
                      @click="seeNooks"
                    >
                      {{ t('extras.noMatch.nooks') }}
                    </button>
                  </div>
                </div>
                <!-- An empty Yours (6e): the heron waits for what will land here. -->
                <div
                  v-else-if="!shown.length && tab === 'yours'"
                  class="still-water"
                  data-testid="extras-yours-empty"
                >
                  <span class="pond">
                    <BrandArt name="heron-still" class="pond-heron" />
                    <span class="ring one" aria-hidden="true" />
                  </span>
                  <p class="still-title">{{ t('extras.yoursEmpty.title') }}</p>
                  <p class="still-hint">{{ t('extras.yoursEmpty.hint') }}</p>
                  <div class="still-acts">
                    <button type="button" class="shiro-button" @click="go('discover')">
                      {{ t('extras.yoursEmpty.browse') }}
                    </button>
                  </div>
                </div>
                <p v-else-if="!shown.length" class="empty">{{ t('extras.empty') }}</p>
                <ul
                  v-else
                  class="grid"
                  :class="{ bento }"
                  :data-testid="bento ? 'extras-bento' : undefined"
                >
                  <ExtrasCard
                    v-for="(x, i) in shown"
                    :key="x.key"
                    :item="x"
                    :busy="busy[x.key]"
                    :size="bento?.[i]"
                    @open="show(x)"
                  />
                </ul>
              </template>
            </div>
          </template>
        </div>

        <ExtrasTrial
          v-if="tried"
          :item="tried"
          :actions="actionsFor(tried)"
          :busy="busy[tried.key]"
          @back="trying = null"
        />

        <!-- The heron carries what was added to Yours (6b). -->
        <div v-if="flight" ref="flyer" class="flyer" aria-hidden="true">
          <!-- eslint-disable-next-line vue/no-v-html -- Shiro's own brand drawing, bundled -->
          <span class="glider" v-html="glider" />
          <ExtrasCover :item="flight" class="parcel" />
        </div>
        <p class="sr-only" role="status" aria-live="polite">{{ said }}</p>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
/* Above Settings and You, which Extras can open over (the plugins page, a sign-in). */
.extras-overlay {
  z-index: 42;
}
.extras {
  z-index: 43;
}
.shiro-dialog.extras {
  display: flex;
  flex-direction: column;
  width: min(1200px, calc(100 * var(--vw) - 32px));
  height: min(88 * var(--vh), 820px);
  max-height: calc(100 * var(--vh) - 32px);
  padding: 0;
  overflow: hidden;
}
/* One line on top (1A): the name, the shelves as tabs, Done. Cards get the full width. */
.top {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  padding: var(--space-4) var(--space-5) var(--space-2);
  min-width: 0;
}
.top .name {
  margin: 0;
  font: 500 22px/28px var(--font-serif);
  flex: none;
}
.tabs {
  flex: 1;
  min-width: 0;
  display: flex;
  gap: 2px;
  overflow-x: auto;
  scrollbar-width: none;
}
/* Room for a finger above and below the row, which clips as it scrolls sideways. */
@media (pointer: coarse) {
  .tabs {
    margin-block: -6px;
    padding-block: 6px;
  }
}
.tab {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 32px;
  padding: 0 var(--space-3);
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
  font: var(--type-ui-body);
  white-space: nowrap;
  transition:
    background var(--dur-slide) var(--ease),
    color var(--dur-slide) var(--ease);
}
.tab:hover {
  color: var(--ink);
}
.tab[aria-selected='true'] {
  background: var(--nav-selected);
  color: var(--ink);
  font: var(--type-ui-body-strong);
}
.tab.ai[aria-selected='true'] {
  background: var(--ai-soft);
  color: var(--ai);
}
/* Yours lights once when the heron lands with something. */
.tab.lit {
  background: var(--vermilion-soft);
  color: var(--vermilion-text);
}
.tab:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
}
.kind-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex: none;
}
.close {
  flex: none;
}
.main {
  position: relative;
  flex: 1;
  min-height: 0;
  min-width: 0;
  overflow-y: auto;
  padding: var(--space-2) var(--space-5) var(--space-5);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.tools {
  display: flex;
  gap: var(--space-2);
  align-items: center;
}
.search {
  position: relative;
  flex: 1;
  min-width: 0;
}
.search svg {
  position: absolute;
  left: 10px;
  top: 50%;
  translate: 0 -50%;
  color: var(--ink-faint);
}
.search input {
  width: 100%;
  padding-left: 32px;
}
.filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2) var(--space-3);
}
.check {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font: var(--type-ui-body);
  color: var(--ink);
}
.quiet-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2) var(--space-3);
  margin: 0;
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.quiet-row p {
  margin: 0;
}
.resting {
  flex-wrap: nowrap;
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-lg);
}
.rest-heron {
  flex: none;
  width: 72px;
  height: 64px;
  color: var(--ink);
}
.rest-words {
  flex: 1;
  min-width: 0;
}
.rest-title {
  font: 400 19px/24px var(--font-serif);
  color: var(--ink);
}
.shelf {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
  container-type: inline-size;
}
.row-head {
  display: flex;
  align-items: baseline;
  gap: var(--space-3);
  margin-bottom: var(--space-2);
}
.row-title {
  margin: 0;
  font: var(--type-section-title);
}
.row-note {
  min-width: 0;
  font: var(--type-ui-body);
  color: var(--ink-faint);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.see-all {
  margin-left: auto;
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px 4px;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  color: var(--ink-muted);
  font: var(--type-ui-body);
  cursor: pointer;
}
.see-all:hover {
  color: var(--ink);
}
.see-all:focus-visible {
  outline: 2px solid var(--focus);
}
/* A shelf's row: tall cards side by side, scrolling sideways when there are more. */
.strip {
  list-style: none;
  margin: 0;
  padding: 0 0 var(--space-1);
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: 172px;
  gap: var(--space-3);
  overflow-x: auto;
  scrollbar-width: thin;
}
.grid {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(176px, 1fr));
  gap: var(--space-3);
}
/*
 * The Nooks bento: four columns of square-ish cells, tiles spanning one to four of them in a
 * pattern that always closes (bentoOf). Two columns when the shelf is narrow.
 */
.grid.bento {
  grid-template-columns: repeat(4, minmax(0, 1fr));
  grid-auto-rows: clamp(140px, 15cqi, 200px);
  grid-auto-flow: row dense;
}
.bento > :deep(.big) {
  grid-column: span 2;
  grid-row: span 2;
}
.bento > :deep(.wide) {
  grid-column: span 2;
}
.bento > :deep(.band) {
  grid-column: span 4;
}
@container (max-width: 620px) {
  .grid.bento {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-auto-rows: clamp(150px, 42cqi, 230px);
  }
  .bento > :deep(.band) {
    grid-column: span 2;
  }
}
.empty {
  margin: var(--space-5) 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
/* The heron's still water: an empty search, an empty Yours. */
.still-water {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: var(--space-2);
  padding: var(--space-7) var(--space-4);
}
.still-water p {
  margin: 0;
}
.pond {
  position: relative;
  width: 180px;
  height: 170px;
}
.pond-heron {
  position: absolute;
  inset: 0 0 8px;
  color: var(--ink);
}
.ring {
  position: absolute;
  border: 1px solid var(--line-strong);
  border-radius: 50%;
}
.ring.one {
  left: 34px;
  bottom: 0;
  width: 120px;
  height: 16px;
}
.ring.two {
  left: 96px;
  bottom: 3px;
  width: 60px;
  height: 9px;
  opacity: 0.6;
}
.still-title {
  margin-top: var(--space-3) !important;
  font: 400 24px/30px var(--font-serif);
  color: var(--ink);
  text-wrap: balance;
}
.still-hint {
  max-width: 440px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.still-acts {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--space-2);
  margin-top: var(--space-2);
}
.flyer {
  position: absolute;
  left: 0;
  top: 0;
  z-index: 8;
  width: 96px;
  pointer-events: none;
  color: var(--ink);
}
.glider {
  display: block;
  width: 96px;
}
.glider :deep(svg) {
  display: block;
  width: 100%;
  height: auto;
}
.parcel {
  position: absolute;
  left: 40px;
  top: 30px;
  width: 26px;
  height: 34px;
  border-radius: 3px;
  box-shadow: var(--shadow-lift);
  rotate: -8deg;
}

/* Phone and narrow web: a full-screen sheet; the tabs scroll sideways under the name. */
@media (max-width: 639px) {
  .shiro-dialog.extras {
    inset: 0;
    transform: none;
    width: calc(100 * var(--vw));
    height: calc(100 * var(--dvh));
    max-height: none;
    border-radius: 0;
  }
  .top {
    flex-wrap: wrap;
    padding: var(--space-4) var(--space-4) var(--space-2);
  }
  .tabs {
    order: 3;
    flex-basis: 100%;
    gap: var(--space-2);
  }
  .tab {
    height: 30px;
    border-radius: var(--radius-pill);
    background: var(--sheet-sunken);
  }
  .close {
    margin-left: auto;
  }
  .main {
    padding: var(--space-2) var(--space-4) var(--space-5);
  }
  .grid {
    grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
  }
  .strip {
    grid-auto-columns: 148px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .tab {
    transition: none;
  }
}
</style>
