<script setup lang="ts">
import ShiroSelect from '../base/ShiroSelect.vue'
import { Check, ChevronRight, MoreHorizontal } from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import {
  FORMATS,
  PRESETS,
  STORE_NAMES,
  STORES,
  JAPANESE_TRIMS,
  TRIMS,
  type PresetId,
  type StoreId,
  leftOut,
  type BinderNode,
  type BookPage,
  type CompileSettings,
  type Format,
  type Numbering,
  type TrimId,
} from '@shiro/core'
import {
  screenKindsIn,
  alternativeNames,
  bookLanguages,
  isBookLanguage,
  translatedVault,
  type BookLanguage,
} from '@shiro/core'
import { computed, ref, useId, watch } from 'vue'
import { useEventListener } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { useBookPages } from '../../composables/useBookPages'
import { usePluginsStore } from '../../stores/plugins'
import { usePublishStore } from '../../stores/publish'
import { useWorkspaceStore } from '../../stores/workspace'
import { useRoute, useRouter } from 'vue-router'
import ConfirmDialog from '../base/ConfirmDialog.vue'
import NameDialog from '../base/NameDialog.vue'
import ExportCopy from './ExportCopy.vue'
import ExportDesign from './ExportDesign.vue'
import ExportEditions from './ExportEditions.vue'
import ExportGallery from './ExportGallery.vue'
import ExportSeriesEdition from './ExportSeriesEdition.vue'
import ExportSwitch from './ExportSwitch.vue'
import MarkersLeft from './MarkersLeft.vue'
import PublishPreview from './PublishPreview.vue'

// Publish › Export (spec 6.18, docs/export-styles): the editions and the copies of the project on
// the left; the edition's name, format and stores, then its content, design, and front and back
// matter in the middle; the live preview on the right. A copy shows what it holds instead.
const { t, locale } = useI18n()
const plugins = usePluginsStore()
const pub = usePublishStore()
const workspace = useWorkspaceStore()
const s = computed(() => pub.settings)
const print = computed(() => s.value.format === 'pdf')
const japanese = computed(() => workspace.vault?.project.language === 'ja')
/** The Japanese sizes come first for a Japanese book, and stay out of the others. */
const trims = computed(() => {
  const rest = (Object.keys(TRIMS) as TrimId[]).filter((id) => !JAPANESE_TRIMS.includes(id))
  return japanese.value ? [...JAPANESE_TRIMS, ...rest] : rest
})
const set = (patch: Partial<CompileSettings>) => pub.update(patch)
const route = useRoute()
const router = useRouter()
const e = computed(() => pub.edition)
const shipped = computed(() => PRESETS.includes(e.value.id as PresetId))
const editionName = computed(() => e.value.name ?? t(`publish.presets.${key(e.value.from)}`))
const renaming = ref(false)
const deleting = ref(false)
const gallery = ref(false)
/** Box sets and books come out once per store; a bible is the writer's own document. */
// A book edition can come out in one of the book's translations (docs/translations.md).
const bookLangs = computed(() => {
  void workspace.version
  return bookLanguages(workspace.vault?.project)
})
const untranslated = ref(0)
watch(
  () => [e.value.language, workspace.version] as const,
  async ([lang]) => {
    const v = workspace.vault
    untranslated.value =
      v && lang && isBookLanguage(lang) && e.value.kind === 'book'
        ? (await translatedVault(v, lang)).untranslated
        : 0
  },
  { immediate: true },
)
const storesShown = computed(() => s.value.format === 'epub' && e.value.kind !== 'bible')
function toggleStore(id: StoreId) {
  const cur = e.value.stores ?? []
  const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]
  void pub.updateEdition({ stores: STORES.filter((x) => next.includes(x)) })
}
function details() {
  void router.replace({ query: { ...route.query, section: 'details' } })
}

/** Where each back-matter page's text comes from (docs/pen-names). */
function backFrom(k: keyof CompileSettings['back']): string {
  const a = pub.author
  const language = t(`publish.details.bioLanguages.${pub.lang}`)
  switch (k) {
    case 'alsoBy':
      if (!a.name) return t('publish.export.from.needsPen')
      return t('publish.export.from.alsoBy', { n: a.alsoBy.length, name: a.name }, a.alsoBy.length)
    case 'about':
      if (!a.name) return t('publish.export.from.needsPen')
      if (a.bioFrom === 'own') return t('publish.export.from.ownBio')
      if (a.bio) return t('publish.export.from.penBio', { name: a.name, language })
      return a.photo ? t('publish.export.from.photoOnly') : t('publish.export.from.noBio')
    case 'newsletter':
      if (!a.name) return t('publish.export.from.needsPen')
      if (a.newsletterFrom === 'own') return t('publish.export.from.ownLink')
      return a.newsletter
        ? t('publish.export.from.penLink', { name: a.name })
        : t('publish.export.from.noLink')
    case 'teaser': {
      const books = pub.series?.books ?? []
      const next = books[books.findIndex((b) => b.current) + 1]
      return next && books.some((b) => b.current)
        ? t('publish.export.from.teaser', { title: next.title })
        : t('publish.export.from.noNext')
    }
    default:
      return ''
  }
}

/** Message keys cannot hold dots ("print-5.5x8.5"). */
const key = (id: string) => id.replace(/\./g, '_')
const NUMBERING: Numbering[] = ['word', 'number', 'roman', 'none']

/**
 * Parts and chapters, for "what to include": each top-level part, chapter or scene, with what is
 * directly inside it. A group's box is ticked when all of it goes in, half-ticked when some of it
 * is left out, and empty when the group itself is left out (and with it, everything inside).
 */
interface Group {
  node: BinderNode
  children: BinderNode[]
}
const groups = computed<Group[]>(() => {
  void workspace.version
  const v = workspace.vault
  if (!v) return []
  const keep = (ns: BinderNode[]) => ns.filter((n) => n.kind !== 'note')
  return keep(v.manuscript.children).map((node) => ({
    node,
    children: node.kind === 'folder' ? keep(node.children) : [],
  }))
})
const excluded = computed(() => new Set(s.value.exclude))
const out = (n: BinderNode) => leftOut(excluded.value, n)
/** A scene the writer left out of the book in Write: this edition cannot put it back. */
const sceneOff = (n: BinderNode) => n.kind === 'scene' && n.meta.compile === false
function childIn(g: Group, c: BinderNode) {
  return !out(g.node) && !out(c) && !sceneOff(c)
}
type State = 'on' | 'off' | 'mixed'
function stateOf(g: Group): State {
  if (out(g.node) || sceneOff(g.node)) return 'off'
  return g.children.some((c) => out(c)) ? 'mixed' : 'on'
}
function wordsIn(g: Group): number {
  if (stateOf(g) === 'off') return 0
  if (!g.children.length) return g.node.words
  return g.children.reduce((sum, c) => sum + (childIn(g, c) ? c.words : 0), 0)
}
const counted = (g: Group) => g.children.filter((c) => !sceneOff(c))
const inCount = (g: Group) => counted(g).filter((c) => childIn(g, c)).length
/** What this edition leaves out, counted as the writer ticked it: a group counts once. */
const leftOutCount = computed(() =>
  groups.value.reduce(
    (sum, g) => sum + (out(g.node) ? 1 : g.children.filter((c) => out(c) && !sceneOff(c)).length),
    0,
  ),
)
const wordsFormat = computed(() => new Intl.NumberFormat(locale.value))
/** A count of words for the column on the right; nothing for none. */
const words = (n: number) => (n ? wordsFormat.value.format(n) : '')
const includeSummary = computed(() => {
  const w = wordsFormat.value.format(groups.value.reduce((sum, g) => sum + wordsIn(g), 0))
  const n = leftOutCount.value
  return n
    ? t('publish.export.includeSome', { words: w, n }, n)
    : t('publish.export.includeAll', { words: w })
})

// A book with a short outline shows it whole; a longer one folds what goes in whole, so what the
// writer left out stands out. Folding a group by hand is remembered while the page is open.
const unfolded = ref<Record<string, boolean>>({})
const rows = computed(() => groups.value.reduce((sum, g) => sum + 1 + g.children.length, 0))
function isOpen(g: Group) {
  return unfolded.value[g.node.id] ?? (rows.value <= 10 || stateOf(g) === 'mixed')
}
function fold(g: Group) {
  unfolded.value = { ...unfolded.value, [g.node.id]: !isOpen(g) }
}
const treeId = useId()

/**
 * The key a chapter or scene is left out by. A chapter is named by its stable id: its path
 * changes when another chapter is added, moved or renamed, and a chapter named by its path would
 * come back into the book then. A writer who cannot write the folder's id (a viewer) names it by
 * its path, as before.
 */
async function keyOf(n: BinderNode): Promise<string> {
  const v = workspace.vault
  return n.kind === 'folder' && v ? await v.folderId(n.id).catch(() => n.id) : n.id
}
const without = (list: string[], ns: BinderNode[]) =>
  list.filter((x) => !ns.some((n) => x === n.id || x === n.folderId))

/** Ticked, a group is left out whole; half-ticked or empty, all of it goes back in. */
async function toggleGroup(g: Group) {
  const rest = without(s.value.exclude, [g.node, ...g.children])
  set({ exclude: stateOf(g) === 'on' ? [...rest, await keyOf(g.node)] : rest })
}
/** Ticking one thing inside a group that is left out brings the group back with only it. */
async function toggleChild(g: Group, c: BinderNode) {
  if (out(g.node)) {
    const others = g.children.filter((x) => x !== c && !sceneOff(x))
    const keys = await Promise.all(others.map(keyOf))
    set({ exclude: [...without(s.value.exclude, [g.node, ...g.children]), ...keys] })
    return
  }
  if (out(c)) set({ exclude: without(s.value.exclude, [c]) })
  else set({ exclude: [...s.value.exclude, await keyOf(c)] })
}
function putAllBack() {
  set({
    exclude: without(
      s.value.exclude,
      groups.value.flatMap((g) => [g.node, ...g.children]),
    ),
  })
}

/** The tabs, as a tab list: the arrow keys, Home and End move between them. */
const TABS = ['content', 'design', 'matter'] as const
const tabsId = useId()
/**
 * Whether the tabs are held at the top of the page: only then do they cover what scrolls past
 * above them and fade it out below. The mark just before them stays behind as the page scrolls.
 */
const tabsBar = ref<HTMLElement>()
const tabsMark = ref<HTMLElement>()
const stuck = ref(false)
let frame = 0
useEventListener(
  document,
  'scroll',
  () => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => {
      const bar = tabsBar.value?.getBoundingClientRect()
      const mark = tabsMark.value?.getBoundingClientRect()
      stuck.value = !!bar && !!mark && mark.top < bar.top - 1
    })
  },
  { capture: true, passive: true },
)
function tabKey(ev: KeyboardEvent) {
  const i = TABS.indexOf(pub.tab)
  const to =
    ev.key === 'ArrowRight'
      ? (i + 1) % TABS.length
      : ev.key === 'ArrowLeft'
        ? (i + TABS.length - 1) % TABS.length
        : ev.key === 'Home'
          ? 0
          : ev.key === 'End'
            ? TABS.length - 1
            : -1
  if (to < 0) return
  ev.preventDefault()
  pub.tab = TABS[to]!
  document.getElementById(`${tabsId}-${TABS[to]}`)?.focus()
}
/** The names the project's alternatives go by, for an alternate edition. */
const names = ref<{ name: string; scenes: number }[]>([])
watch(
  () => [workspace.vault, workspace.version] as const,
  async ([v]) => {
    names.value = v ? (await alternativeNames(v)).filter((x) => x.scenes > 0) : []
  },
  { immediate: true },
)
/**
 * Story screens (a post, a dating profile…) are drawn differently by each format: said plainly
 * under the format, so the writer knows what the Kindle copy or the manuscript will show.
 */
const screenKinds = ref(0)
watch(
  () => [workspace.vault, workspace.version] as const,
  async ([v]) => {
    screenKinds.value = v ? (await screenKindsIn(v)).length : 0
  },
  { immediate: true },
)
const screensNote = computed(() => {
  if (!screenKinds.value || e.value.kind === 'bible') return ''
  const f = s.value.format
  if (f === 'docx' && s.value.manuscript) return t('publish.export.screens.manuscript')
  const known = ['epub', 'pdf', 'docx', 'md', 'txt', 'html'] as const
  return t(`publish.export.screens.${(known as readonly string[]).includes(f) ? f : 'other'}`)
})
// The book's pages (core pages.ts), as the outline lists them: an edition prints them in that
// order, and leaves out the ones it unticks. A page Shiro makes keeps its own switch (`front`,
// `back`); one the writer writes, or one with no switch, is left out by id (`skipPages`).
const bookPages = useBookPages()
const listed = computed(() => [...bookPages.pages.value.front, ...bookPages.pages.value.back])
type Flag =
  | { at: 'front'; key: keyof CompileSettings['front'] }
  | { at: 'back'; key: keyof CompileSettings['back'] }
const FLAGS: Partial<Record<string, Flag>> = {
  copyright: { at: 'front', key: 'copyright' },
  contents: { at: 'front', key: 'toc' },
  dedication: { at: 'front', key: 'dedication' },
  epigraph: { at: 'front', key: 'epigraph' },
  'also-by': { at: 'back', key: 'alsoBy' },
  'reading-order': { at: 'back', key: 'readingOrder' },
  teaser: { at: 'back', key: 'teaser' },
  about: { at: 'back', key: 'about' },
  newsletter: { at: 'back', key: 'newsletter' },
}
function printed(p: BookPage): boolean {
  if (p.off) return false
  const f = FLAGS[p.kind]
  if (f)
    return f.at === 'front'
      ? !!s.value.front[f.key as keyof CompileSettings['front']]
      : !!s.value.back[f.key as keyof CompileSettings['back']]
  return !(s.value.skipPages ?? []).includes(p.node.id)
}
function flip(p: BookPage) {
  const f = FLAGS[p.kind]
  if (f?.at === 'front') return front(f.key as keyof CompileSettings['front'])
  if (f?.at === 'back') return back(f.key as keyof CompileSettings['back'])
  const skip = new Set(s.value.skipPages ?? [])
  if (skip.has(p.node.id)) skip.delete(p.node.id)
  else skip.add(p.node.id)
  set({ skipPages: [...skip] })
}
/** The old switches for the pages Shiro makes that the book doesn't list. */
const unlistedFront = computed(() =>
  (['copyright', 'dedication', 'epigraph', 'toc'] as const).filter(
    (k) => !listed.value.some((p) => FLAGS[p.kind]?.key === k),
  ),
)
const unlistedBack = computed(() =>
  (['alsoBy', 'readingOrder', 'teaser', 'about', 'newsletter'] as const).filter(
    (k) => !listed.value.some((p) => FLAGS[p.kind]?.key === k),
  ),
)
function front(key: keyof CompileSettings['front']) {
  set({ front: { ...s.value.front, [key]: !s.value.front[key] } })
}
function back(key: keyof CompileSettings['back']) {
  set({ back: { ...s.value.back, [key]: !s.value.back[key] } })
}
</script>

<template>
  <div class="export-room">
    <section class="export" :aria-label="t('publish.sections.export')">
      <MarkersLeft :list="pub.markersLeft" />
      <div
        v-if="plugins.contributions.some((c) => c.kind === 'exporter') || plugins.importers.length"
        class="from-plugins"
        data-testid="plugin-formats"
      >
        <h3 class="t-section-title">{{ t('publish.export.fromPlugins') }}</h3>
        <button
          v-for="c in plugins.contributions.filter((x) => x.kind === 'exporter')"
          :key="`${c.plugin.id}/${c.id}`"
          type="button"
          class="shiro-button"
          :title="c.plugin.name"
          @click="c.run()"
        >
          {{ t('palette.pluginExport', { title: (locale === 'fr' && c.titleFr) || c.title }) }}
        </button>
        <button
          v-for="x in plugins.importers"
          :key="`${x.plugin.id}/${x.id}`"
          type="button"
          class="shiro-button"
          :title="x.plugin.name"
          @click="plugins.importWith(x)"
        >
          {{ t('palette.pluginImport', { title: (locale === 'fr' && x.titleFr) || x.title }) }}
        </button>
      </div>
      <ExportEditions class="left" />
      <ExportCopy v-if="pub.copy" :copy="pub.copy" />
      <div v-else class="options">
        <header class="edition" data-testid="edition">
          <div class="title-row">
            <h2 class="edition-name">{{ editionName }}</h2>
            <DropdownMenuRoot>
              <DropdownMenuTrigger
                class="more"
                :aria-label="t('publish.export.more')"
                data-testid="edition-more"
              >
                <MoreHorizontal :size="16" aria-hidden="true" />
              </DropdownMenuTrigger>
              <DropdownMenuPortal>
                <DropdownMenuContent class="shiro-menu" align="end" :side-offset="6">
                  <DropdownMenuItem class="shiro-menu-item" @select="renaming = true">
                    {{ t('publish.export.rename') }}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    v-if="e.kind === 'book'"
                    class="shiro-menu-item"
                    @select="pub.duplicateEdition()"
                  >
                    {{ t('publish.export.duplicate') }}
                  </DropdownMenuItem>
                  <DropdownMenuItem class="shiro-menu-item" @select="pub.reset()">
                    {{ t('publish.export.reset') }}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    class="shiro-menu-item"
                    data-testid="edition-delete"
                    @select="shipped ? pub.deleteEdition() : (deleting = true)"
                  >
                    {{
                      shipped ? t('publish.export.hideEdition') : t('publish.export.deleteEdition')
                    }}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenuPortal>
            </DropdownMenuRoot>
          </div>
          <p v-if="e.name || e.kind !== 'book'" class="hint">
            {{
              e.kind === 'book'
                ? t('publish.export.fromTemplate', {
                    template: t(`publish.presets.${key(e.from)}`),
                  })
                : t(`publish.export.kinds.${e.kind}`)
            }}
          </p>
          <div class="opt">
            <span>{{ t('publish.export.format') }}</span>
            <ShiroSelect
              :value="s.format"
              :aria-label="t('publish.export.format')"
              data-testid="format"
              @change="set({ format: $event as Format })"
            >
              <option v-for="f in FORMATS" :key="f" :value="f">
                {{ t(`publish.formats.${f}`) }}
              </option>
            </ShiroSelect>
          </div>
          <div v-if="e.kind === 'book' && bookLangs.length" class="opt">
            <span>{{ t('publish.translate.edition.label') }}</span>
            <ShiroSelect
              :value="e.language ?? ''"
              :aria-label="t('publish.translate.edition.label')"
              data-testid="edition-language"
              @change="
                pub.updateEdition({ language: ($event || undefined) as BookLanguage | undefined })
              "
            >
              <option value="">
                {{
                  t('publish.translate.edition.original', {
                    language: t(
                      `publish.translate.names.${workspace.vault?.project.language ?? 'en'}`,
                    ),
                  })
                }}
              </option>
              <option v-for="l in bookLangs" :key="l.code" :value="l.code">
                {{ t(`publish.translate.names.${l.code}`) }}
              </option>
            </ShiroSelect>
          </div>
          <p v-if="untranslated" class="hint" role="status">
            {{ t('publish.translate.edition.partial', { n: untranslated }) }}
          </p>
          <div v-if="storesShown" class="stores" data-testid="stores">
            <p class="kicker">{{ t('publish.export.stores') }}</p>
            <div class="store-list">
              <label
                v-for="id in STORES"
                :key="id"
                class="chip"
                :class="{ on: (e.stores ?? []).includes(id) }"
              >
                <input
                  type="checkbox"
                  :checked="(e.stores ?? []).includes(id)"
                  :data-store="id"
                  @change="toggleStore(id)"
                />
                <Check
                  v-if="(e.stores ?? []).includes(id)"
                  :size="14"
                  :stroke-width="2.2"
                  aria-hidden="true"
                />
                {{ STORE_NAMES[id] || t('publish.export.storeNames.other') }}
              </label>
            </div>
            <p class="hint">
              {{ t('publish.export.storesHint') }}
              <button type="button" class="link" @click="details">
                {{ t('publish.export.storeLinks') }}
              </button>
            </p>
          </div>
          <p v-if="screensNote" class="hint" data-testid="screens-note">{{ screensNote }}</p>
        </header>
        <div ref="tabsMark" aria-hidden="true" />
        <div ref="tabsBar" class="tabs-bar" :class="{ stuck }">
          <div
            class="shiro-segmented tabs"
            role="tablist"
            :aria-label="t('publish.export.editions')"
            @keydown="tabKey"
          >
            <button
              v-for="k in TABS"
              :id="`${tabsId}-${k}`"
              :key="k"
              type="button"
              role="tab"
              :aria-selected="pub.tab === k"
              :aria-controls="`${tabsId}-panel`"
              :tabindex="pub.tab === k ? 0 : -1"
              :class="{ on: pub.tab === k }"
              :data-tab="k"
              @click="pub.tab = k"
            >
              {{ t(`publish.export.tabs.${k}`) }}
            </button>
          </div>
        </div>
        <div
          :id="`${tabsId}-panel`"
          class="panel shiro-islands"
          role="tabpanel"
          :aria-labelledby="`${tabsId}-${pub.tab}`"
        >
          <ExportDesign v-if="pub.tab === 'design'" @gallery="gallery = true" />
          <template v-else-if="pub.tab === 'content'">
            <ExportSeriesEdition v-if="e.kind !== 'book'" />
            <section v-if="e.kind === 'book'" class="shiro-island include" data-testid="include">
              <div class="island-head">
                <h3 class="t-section-title">{{ t('publish.export.include') }}</h3>
                <button
                  v-if="leftOutCount"
                  type="button"
                  class="link"
                  data-testid="include-all"
                  @click="putAllBack"
                >
                  {{ t('publish.export.putAllBack') }}
                </button>
              </div>
              <p class="shiro-island-hint" role="status" data-testid="include-summary">
                {{ includeSummary }}
              </p>
              <ul class="tree">
                <li
                  v-for="(g, gi) in groups"
                  :key="g.node.id"
                  class="group"
                  :class="stateOf(g)"
                  :data-include="g.node.id"
                >
                  <div class="row">
                    <button
                      v-if="g.children.length"
                      type="button"
                      class="fold"
                      :class="{ open: isOpen(g) }"
                      :aria-expanded="isOpen(g)"
                      :aria-controls="`${treeId}-${gi}`"
                      :aria-label="
                        t('publish.export.inside', { title: g.node.title || t('write.untitled') })
                      "
                      @click="fold(g)"
                    >
                      <ChevronRight :size="14" :stroke-width="2" aria-hidden="true" />
                    </button>
                    <span v-else class="fold" aria-hidden="true" />
                    <label class="item" :title="sceneOff(g.node) ? t('scene.leftOut') : undefined">
                      <input
                        type="checkbox"
                        :checked="stateOf(g) === 'on'"
                        :indeterminate="stateOf(g) === 'mixed'"
                        :disabled="sceneOff(g.node)"
                        @change="toggleGroup(g)"
                      />
                      <span class="name">{{ g.node.title || t('write.untitled') }}</span>
                      <small v-if="stateOf(g) === 'mixed'" class="part">
                        {{
                          t('publish.export.someIn', { n: inCount(g), total: counted(g).length })
                        }}
                      </small>
                      <small v-else-if="sceneOff(g.node)" class="part">{{
                        t('scene.leftOut')
                      }}</small>
                      <span class="words" aria-hidden="true">{{ words(wordsIn(g)) }}</span>
                    </label>
                  </div>
                  <ul v-if="g.children.length && isOpen(g)" :id="`${treeId}-${gi}`" class="kids">
                    <li v-for="c in g.children" :key="c.id" :class="{ off: !childIn(g, c) }">
                      <label class="item" :title="sceneOff(c) ? t('scene.leftOut') : undefined">
                        <input
                          type="checkbox"
                          :checked="childIn(g, c)"
                          :disabled="sceneOff(c)"
                          @change="toggleChild(g, c)"
                        />
                        <span class="name">{{ c.title || t('write.untitled') }}</span>
                        <small v-if="sceneOff(c)" class="part">{{ t('scene.leftOut') }}</small>
                        <span class="words" aria-hidden="true">{{
                          words(childIn(g, c) ? c.words : 0)
                        }}</span>
                      </label>
                    </li>
                  </ul>
                </li>
              </ul>
            </section>
            <template v-if="e.kind === 'book' && (names.length || s.alternatives)">
              <section class="shiro-island">
                <h3 class="t-section-title">{{ t('alternatives.compile.label') }}</h3>
                <div class="opt stack">
                  <span>{{ t('alternatives.compile.prefer') }}</span>
                  <ShiroSelect
                    :value="s.alternatives"
                    :aria-label="t('alternatives.compile.prefer')"
                    data-testid="compile-alternatives"
                    @change="set({ alternatives: $event })"
                  >
                    <option value="">{{ t('alternatives.compile.inBook') }}</option>
                    <option v-for="x in names" :key="x.name" :value="x.name">
                      {{
                        t('alternatives.compile.option', { name: x.name, n: x.scenes }, x.scenes)
                      }}
                    </option>
                  </ShiroSelect>
                </div>
                <p class="hint">{{ t('alternatives.compile.hint') }}</p>
              </section>
            </template>

            <section v-if="e.kind !== 'bible'" class="shiro-island">
              <h3 class="t-section-title">{{ t('publish.export.chapters') }}</h3>
              <div class="opt">
                <span>{{ t('publish.export.numbering') }}</span>
                <ShiroSelect
                  class="inline"
                  :value="s.numbering"
                  @change="set({ numbering: $event as Numbering })"
                >
                  <option v-for="n in NUMBERING" :key="n" :value="n">
                    {{ t(`publish.numbering.${n}`) }}
                  </option>
                </ShiroSelect>
              </div>
              <ExportSwitch
                :label="t('publish.export.chapterTitles')"
                :checked="s.chapterTitles"
                @toggle="set({ chapterTitles: !s.chapterTitles })"
              />
            </section>
            <template v-if="print">
              <section class="shiro-island">
                <h3 class="t-section-title">{{ t('publish.export.print') }}</h3>
                <div class="opt">
                  <span>{{ t('publish.export.trim') }}</span>
                  <ShiroSelect
                    class="inline"
                    :value="s.trim"
                    data-testid="trim"
                    @change="set({ trim: $event as TrimId })"
                  >
                    <option v-for="id in trims" :key="id" :value="id">
                      {{ t(`publish.trims.${key(id)}`, TRIMS[id]) }}
                    </option>
                  </ShiroSelect>
                </div>
                <div class="opt">
                  <span>{{ t('publish.export.fontSize') }}</span>
                  <ShiroSelect
                    class="inline"
                    :value="s.fontSize"
                    @change="set({ fontSize: Number($event) })"
                  >
                    <option
                      v-for="n in [
                        ...(japanese ? [8, 8.5, 9, 9.5] : []),
                        10,
                        10.5,
                        11,
                        11.5,
                        12,
                        13,
                        14,
                        16,
                        18,
                      ]"
                      :key="n"
                      :value="n"
                    >
                      {{ t('publish.export.points', { n }) }}
                    </option>
                  </ShiroSelect>
                </div>
                <ExportSwitch
                  :label="t('publish.export.recto')"
                  :checked="s.recto"
                  @toggle="set({ recto: !s.recto })"
                />
                <ExportSwitch
                  :label="t('publish.export.headers')"
                  :checked="s.headers"
                  @toggle="set({ headers: !s.headers })"
                />
                <ExportSwitch
                  :label="t('publish.export.bleed')"
                  :checked="s.bleed"
                  @toggle="set({ bleed: !s.bleed })"
                />
              </section>
            </template>

            <section class="shiro-island">
              <h3 class="t-section-title">{{ t('publish.export.notes') }}</h3>
              <div class="opt">
                <span>{{ t('publish.export.notePlacement') }}</span>
                <ShiroSelect
                  class="inline"
                  :value="s.notes"
                  @change="set({ notes: $event as CompileSettings['notes'] })"
                >
                  <option
                    v-for="n in ['footnotes', 'chapter', 'book'] as const"
                    :key="n"
                    :value="n"
                  >
                    {{ t(`publish.notes.${n}`) }}
                  </option>
                </ShiroSelect>
              </div>
              <ExportSwitch
                :label="t('publish.export.bibliography')"
                :checked="s.bibliography"
                @toggle="set({ bibliography: !s.bibliography })"
              />
              <template v-if="s.format === 'pdf'">
                <ExportSwitch
                  data-testid="print-index"
                  :label="t('publish.export.index')"
                  :checked="s.index"
                  @toggle="set({ index: !s.index })"
                />
                <ExportSwitch
                  :label="t('publish.export.indexEntries')"
                  :checked="s.indexEntries"
                  :disabled="!s.index"
                  @toggle="set({ indexEntries: !s.indexEntries })"
                />
              </template>
            </section>
          </template>
          <template v-else>
            <section class="shiro-island">
              <h3 class="t-section-title">{{ t('publish.export.front') }}</h3>
              <ExportSwitch
                :label="t('publish.front.title')"
                :checked="s.front.title"
                @toggle="front('title')"
              />
              <ExportSwitch
                v-for="p in bookPages.pages.value.front"
                :key="p.node.id"
                :label="p.node.title"
                :hint="p.off ? t('pages.offHint') : undefined"
                :checked="printed(p)"
                :disabled="p.off"
                data-testid="export-page"
                @toggle="flip(p)"
              />
              <ExportSwitch
                v-for="k in unlistedFront"
                :key="k"
                :label="t(`publish.front.${k}`)"
                :checked="s.front[k]"
                @toggle="front(k)"
              />
              <ExportSwitch
                :label="t('publish.export.tocAtEnd')"
                :checked="s.tocAtEnd"
                :disabled="!s.front.toc"
                @toggle="set({ tocAtEnd: !s.tocAtEnd })"
              />
              <ExportSwitch
                :label="t('publish.export.aiDisclosure')"
                :checked="s.aiDisclosure"
                @toggle="set({ aiDisclosure: !s.aiDisclosure })"
              />
              <ExportSwitch
                v-if="s.format === 'docx'"
                :label="t('publish.export.trackChanges')"
                :checked="!!s.trackChanges"
                data-testid="track-changes"
                @toggle="set({ trackChanges: !s.trackChanges })"
              />
            </section>
            <section class="shiro-island">
              <h3 class="t-section-title">{{ t('publish.export.back') }}</h3>
              <ExportSwitch
                v-for="p in bookPages.pages.value.back"
                :key="p.node.id"
                :label="p.node.title"
                :hint="p.off ? t('pages.offHint') : undefined"
                :checked="printed(p)"
                :disabled="p.off"
                data-testid="export-page"
                @toggle="flip(p)"
              />
              <ExportSwitch
                v-for="k in unlistedBack"
                :key="k"
                :label="t(`publish.back.${k}`)"
                :hint="backFrom(k) || undefined"
                :checked="!!s.back[k]"
                @toggle="back(k)"
              />
            </section>
          </template>
        </div>
      </div>

      <PublishPreview v-if="!pub.copy" class="right" />
      <NameDialog
        v-model:open="renaming"
        :title="t('publish.export.rename')"
        :label="t('publish.export.editionName')"
        :initial="editionName"
        @submit="pub.updateEdition({ name: $event })"
      />
      <ConfirmDialog
        v-model:open="deleting"
        :title="t('publish.export.deleteConfirm', { name: editionName })"
        :action="t('publish.export.deleteEdition')"
        @confirm="pub.deleteEdition()"
      />
      <ExportGallery v-model:open="gallery" />
    </section>
  </div>
</template>

<style scoped>
.from-plugins {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 16px;
}
.from-plugins h3 {
  flex-basis: 100%;
  margin: 0;
}
/* The room the page has, which the columns below are counted from. Not the window's width: at a
   larger interface size the window is as wide as ever while the page holds less, and the preview
   was left an 84 px column beside the settings. */
.export-room {
  container-type: inline-size;
  display: grid;
  min-height: 100%;
}
.export {
  display: grid;
  grid-template-columns: 216px 360px minmax(0, 1fr);
  gap: 32px;
  align-items: start;
  min-height: 100%;
}
.shiro-select.inline {
  max-width: 100%;
}
.edition {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.edition-name {
  margin: 0;
  font: var(--type-ui-heading);
}
.more {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
  cursor: pointer;
}
.more:hover {
  background: var(--hover);
  color: var(--ink);
}
.kicker {
  margin: 8px 0 6px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
/* Stores are chips: a ticked one wears the ink's edge. */
.store-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 4px;
}
.chip {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 13px;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
  font: var(--type-ui-body);
  color: var(--ink-muted);
  cursor: pointer;
  transition:
    background-color var(--dur-press) var(--ease),
    color var(--dur-press) var(--ease),
    box-shadow var(--dur-press) var(--ease);
}
.chip:hover {
  color: var(--ink);
  background: var(--hover);
}
.chip.on {
  padding-left: 10px;
  background: var(--lift);
  color: var(--ink);
  box-shadow: inset 0 0 0 1px var(--ink);
}
.chip:has(:focus-visible) {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
/* The box itself covers the chip, unseen: the chip is what the writer clicks and sees. */
.chip input {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  border-radius: inherit;
  opacity: 0;
  cursor: pointer;
}
.chip input:focus-visible {
  outline: none;
}
.link {
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  color: inherit;
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
}
/* The settings scroll with the page, one scroll for the whole of Export; the tabs stay at the top
   of it, so the writer can move between them from anywhere down the list. */
.options {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.tabs-bar {
  position: sticky;
  top: 0;
  /* Under the sheet's floating header (2), so Export stays on top of it. */
  z-index: 1;
  padding: 10px 0 2px;
  background: var(--sheet);
}
/* Held at the top, the bar covers the strip above it and what passes under it fades into the page
   rather than being cut. */
.tabs-bar.stuck {
  box-shadow: 0 -24px 0 var(--sheet);
}
.tabs-bar.stuck::after {
  content: '';
  position: absolute;
  inset: 100% 0 auto;
  height: 12px;
  background: linear-gradient(var(--sheet), transparent);
  pointer-events: none;
}
.tabs {
  align-self: flex-start;
}
.panel {
  margin-top: 10px;
}
.island-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
}
.island-head .t-section-title {
  margin: 0;
}
.island-head .link {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.island-head .link:hover {
  color: var(--ink);
}
/* What to include: each part or chapter on a row, folding what is inside it; the words that go
   into the book on the right, in a column of their own. */
.tree,
.kids {
  margin: 0;
  padding: 0;
  list-style: none;
  font: var(--type-ui-body);
}
.group + .group {
  margin-top: 2px;
}
.row {
  display: flex;
  align-items: center;
  gap: 2px;
}
.fold {
  display: grid;
  flex: none;
  place-items: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  color: var(--ink-muted);
}
button.fold:hover {
  background: var(--hover);
  color: var(--ink);
}
.fold svg {
  transition: transform var(--dur-slide) var(--ease-out);
}
.fold.open svg {
  transform: rotate(90deg);
}
.item {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 9px;
  min-width: 0;
  min-height: 32px;
  padding: 0 8px 0 4px;
  border-radius: var(--radius-sm);
  cursor: pointer;
}
.item:hover {
  background: var(--hover);
}
.item input {
  flex: none;
  margin: 0;
}
.item input:disabled + .name {
  color: var(--ink-faint);
}
.name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.group > .row .name {
  font-weight: 500;
}
.part {
  flex: none;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.words {
  flex: none;
  margin-left: auto;
  padding-left: 8px;
  font: var(--type-ui-meta);
  font-variant-numeric: tabular-nums;
  color: var(--ink-faint);
}
.kids {
  position: relative;
  margin: 0 0 4px 34px;
}
/* A thread from the part down through what is in it. */
.kids::before {
  content: '';
  position: absolute;
  top: 2px;
  bottom: 6px;
  left: -21px;
  width: 1px;
  background: var(--line);
}
.group.off > .row .name,
.kids li.off .name {
  color: var(--ink-muted);
}
.group.off > .row .words,
.kids li.off .words {
  opacity: 0;
}
.opt {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 5px 0;
  font: var(--type-ui-body);
}
.opt > span:first-child {
  flex: 1;
  min-width: 0;
}
.opt .shiro-select {
  flex: none;
  max-width: 58%;
}
/* A choice whose values are sentences: its name above, the select the island's width. */
.opt.stack {
  flex-direction: column;
  align-items: stretch;
  gap: 8px;
}
.opt.stack .shiro-select {
  max-width: none;
}
@media (prefers-reduced-motion: reduce) {
  .fold svg,
  .chip {
    transition: none;
  }
}
.hint {
  margin: 4px 0 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
/* Publish's header floats over the page's top right corner (Export EPUB): the preview starts
   below it. */
.right {
  position: sticky;
  top: 20px;
  padding-top: calc(var(--sheet-header-h) - 20px);
}
/* 755 px of room is a 1199 px window at the usual interface size, and 455 px an 899 px one. */
@container (max-width: 755px) {
  /* With the preview under the settings, the settings column reaches the corner instead. */
  .export {
    grid-template-columns: 160px minmax(0, 1fr);
    padding-top: calc(var(--sheet-header-h) - 20px);
  }
  .right {
    grid-column: 1 / -1;
    position: static;
    padding-top: 0;
  }
}
@container (max-width: 455px) {
  .export {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
