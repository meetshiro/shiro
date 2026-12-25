<script setup lang="ts">
import type { BookResult, BookUnfinished, LibraryHit, LibraryKind, Skipped } from '@shiro/core'
import { DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import ShiroSelect from '../base/ShiroSelect.vue'
import { UNSORTED, useLibraryStore } from '../../stores/library'
import { useInboxStore } from '../../stores/inbox'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'

// Search across projects (docs/search/projects.md 4.2): every book by words, or by meaning where a
// book already has its index, and what is left in each. Reached from Cmd+K on Home. No model
// writes anything here: the only call a model may get is the query's vector, for By meaning.
const { t } = useI18n()
const router = useRouter()
const ui = useUiStore()
const library = useLibraryStore()
const workspace = useWorkspaceStore()
const inbox = useInboxStore()

const open = computed({
  get: () => !!ui.library,
  set: (v) => {
    if (!v) ui.library = null
  },
})
const tab = ref<'search' | 'unfinished'>('search')
const query = ref('')
const mode = ref<'text' | 'meaning'>('text')
const books = ref('')
const kind = ref<'' | LibraryKind>('')
const status = ref('')
const field = ref<HTMLInputElement>()

// The search's state comes before the watcher below, which runs at once and may stop a search.
const results = ref<BookResult[]>([])
const skipped = ref<Skipped[]>([])
const progress = ref<{ done: number; total: number } | null>(null)
const searchedFor = ref('')
let ctl: AbortController | null = null
let timer: ReturnType<typeof setTimeout> | undefined

watch(
  () => ui.library,
  (l) => {
    if (!l) return stop()
    tab.value = l.tab
    if (l.query) query.value = l.query
    void library.loadStatuses()
    if (l.tab === 'unfinished') void countLeft()
    else {
      void nextTick(() => field.value?.focus())
      if (query.value.trim()) void run()
    }
  },
  { immediate: true },
)

const seriesNames = computed(() => [
  ...new Set(workspace.projects.flatMap((p) => (p.series ? [p.series.name] : []))),
])

// ---------------------------------------------------------------- search

function stop() {
  ctl?.abort()
  ctl = null
  clearTimeout(timer)
  progress.value = null
}

async function run() {
  stop()
  const q = query.value.trim()
  if (!q) {
    results.value = []
    skipped.value = []
    searchedFor.value = ''
    return
  }
  const c = new AbortController()
  ctl = c
  results.value = []
  skipped.value = []
  progress.value = { done: 0, total: 0 }
  const r = await library.search(
    {
      query: q,
      mode: mode.value,
      ...(kind.value ? { kinds: [kind.value] } : {}),
      ...(status.value ? { status: [status.value] } : {}),
      ...(books.value ? { projects: [books.value] } : {}),
    },
    {
      signal: c.signal,
      unsorted: t('library.unsorted'),
      progress: (done, total) => {
        if (ctl === c) progress.value = { done, total }
      },
      onBook: (b) => {
        if (ctl === c) results.value = [...results.value, b]
      },
    },
  )
  if (ctl !== c) return
  results.value = r.books
  skipped.value = r.skipped.filter((s) => s.why !== 'cancelled')
  searchedFor.value = q
  progress.value = null
  ctl = null
}

watch([query, mode, books, kind, status], () => {
  clearTimeout(timer)
  timer = setTimeout(() => void run(), 250)
})
onBeforeUnmount(stop)

const found = computed(() => results.value.filter((b) => b.hits.length))
const empty = computed(() => results.value.filter((b) => !b.hits.length))

function titleOf(id: string, fallback: string) {
  if (id === UNSORTED) return t('library.unsorted')
  return workspace.projects.find((p) => p.id === id)?.title ?? fallback
}

function how(b: BookResult): string {
  if (b.searched === 'meaning') return t('library.byMeaning')
  if (b.searched === 'words')
    return t('library.byWords', { why: t(`library.why.${b.why ?? 'no-index'}`) })
  return ''
}

/** The snippet in three parts, the match lit. */
function parts(h: LibraryHit) {
  if (h.at < 0 || !h.length) return { pre: h.snippet, mark: '', post: '' }
  return {
    pre: h.snippet.slice(0, h.at),
    mark: h.snippet.slice(h.at, h.at + h.length),
    post: h.snippet.slice(h.at + h.length),
  }
}

/** A project to open for a series' World: one of its books on this device. */
function projectFor(id: string): string | null {
  if (!id.startsWith('series:')) return id
  const name = id.slice(7)
  return (
    workspace.projects.find((p) => p.series?.name === name || p.series?.universe === name)?.id ??
    null
  )
}

/** Opens the book at the place the row shows (docs/search/projects.md 4.2). */
async function openHit(b: BookResult, h: LibraryHit) {
  ui.library = null
  if (b.id === UNSORTED) {
    inbox.open = true
    return
  }
  const projectId = projectFor(b.id)
  if (!projectId) return
  const at = (lens: string, q: Record<string, string> = {}) =>
    router.push({ name: 'lens', params: { projectId, lens }, query: q })
  if (h.kind === 'entry') return at(h.root === 'Research' ? 'research' : 'world', { entry: h.id })
  if (h.kind === 'inbox') {
    await at('write')
    inbox.open = true
    return
  }
  if (h.match === 'text')
    return at('write', {
      scene: h.id,
      find: searchedFor.value,
      ...(h.nth ? { fi: String(h.nth) } : {}),
    })
  if (h.match === 'passage') {
    const first = h.snippet
      .replace(/[*_#>`~[\]…]/g, '')
      .split(/\s+/)
      .slice(0, 8)
      .join(' ')
    return at('write', { scene: h.id, ...(first ? { q: first } : {}) })
  }
  return at('write', { scene: h.id })
}

// ---------------------------------------------------------------- unfinished

const left = ref<BookUnfinished[] | null>(null)
const leftSkipped = ref<Skipped[]>([])
async function countLeft() {
  left.value = null
  const r = await library.unfinished({ unsorted: t('library.unsorted') })
  left.value = r.books
  leftSkipped.value = r.skipped
}
watch(tab, (v) => {
  if (v === 'unfinished' && !left.value) void countLeft()
})

function counts(b: BookUnfinished): string[] {
  const out: string[] = []
  // The scenes not final are the row's own list, folded under it.
  for (const k of ['tk', 'highlights', 'suggestions', 'comments', 'inbox'] as const)
    if (b[k]) out.push(t(`library.left.${k}`, { n: b[k] }, b[k]))
  return out
}

function openBook(b: BookUnfinished, scene?: string) {
  ui.library = null
  if (b.id === UNSORTED) {
    inbox.open = true
    return
  }
  void router.push({
    name: 'lens',
    params: { projectId: b.id, lens: scene ? 'write' : 'board' },
    query: scene ? { scene } : {},
  })
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent
        class="shiro-dialog library"
        :aria-describedby="undefined"
        data-testid="library"
      >
        <DialogTitle class="shiro-dialog-title">{{ t('library.title') }}</DialogTitle>
        <div class="tabs" role="tablist">
          <button
            v-for="k in ['search', 'unfinished'] as const"
            :key="k"
            type="button"
            role="tab"
            class="tab"
            :aria-selected="tab === k"
            :data-testid="`library-tab-${k}`"
            @click="tab = k"
          >
            {{ t(`library.tabs.${k}`) }}
          </button>
        </div>

        <section v-if="tab === 'search'" role="tabpanel" class="panel">
          <label class="shiro-field">
            <span class="sr-only">{{ t('library.field') }}</span>
            <input
              ref="field"
              v-model="query"
              class="shiro-input"
              type="search"
              name="library-query"
              :placeholder="t('library.placeholder')"
              :aria-label="t('library.field')"
              spellcheck="false"
              data-testid="library-query"
              @keydown.enter.prevent="run"
            />
          </label>
          <div class="filters">
            <div
              v-if="library.meaningOffered"
              class="modes"
              role="radiogroup"
              :aria-label="t('library.mode')"
            >
              <button
                v-for="m in ['text', 'meaning'] as const"
                :key="m"
                type="button"
                role="radio"
                class="shiro-button small"
                :class="{ on: mode === m }"
                :aria-checked="mode === m"
                @click="mode = m"
              >
                {{ t(`library.modes.${m}`) }}
              </button>
            </div>
            <label class="filter">
              <span class="sr-only">{{ t('library.books') }}</span>
              <ShiroSelect v-model="books" name="library-books" :aria-label="t('library.books')">
                <option value="">{{ t('library.allBooks') }}</option>
                <option v-for="s in seriesNames" :key="`s-${s}`" :value="`series:${s}`">
                  {{ t('library.seriesOption', { name: s }) }}
                </option>
                <option v-for="p in workspace.projects" :key="p.id" :value="p.id">
                  {{ p.title }}
                </option>
              </ShiroSelect>
            </label>
            <label class="filter">
              <span class="sr-only">{{ t('library.kind') }}</span>
              <ShiroSelect v-model="kind" name="library-kind" :aria-label="t('library.kind')">
                <option value="">{{ t('library.kinds.all') }}</option>
                <option
                  v-for="k in ['scene', 'note', 'entry', 'inbox'] as const"
                  :key="k"
                  :value="k"
                >
                  {{ t(`library.kinds.${k}`) }}
                </option>
              </ShiroSelect>
            </label>
            <label v-if="library.statuses.length" class="filter">
              <span class="sr-only">{{ t('library.status') }}</span>
              <ShiroSelect v-model="status" name="library-status" :aria-label="t('library.status')">
                <option value="">{{ t('library.anyStatus') }}</option>
                <option v-for="s in library.statuses" :key="s" :value="s">{{ s }}</option>
              </ShiroSelect>
            </label>
          </div>

          <p v-if="!query.trim()" class="shiro-dialog-empty">{{ t('library.empty') }}</p>
          <div v-else class="results" data-testid="library-results">
            <section
              v-for="b in found"
              :key="b.id"
              class="book"
              :data-testid="`library-book-${b.id}`"
            >
              <h3 class="book-title">
                <span>{{ titleOf(b.id, b.title) }}</span>
                <span class="count">{{ t('library.found', { n: b.total }) }}</span>
                <span v-if="how(b)" class="how">{{ how(b) }}</span>
              </h3>
              <ul>
                <li v-for="h in b.hits" :key="`${h.kind}:${h.id}:${h.from ?? 0}`">
                  <button
                    type="button"
                    class="hit"
                    data-testid="library-hit"
                    @click="openHit(b, h)"
                  >
                    <span class="hit-head">
                      <span class="hit-title">{{ h.title }}</span>
                      <span class="hit-where">
                        {{ t(`library.kindOf.${h.kind}`)
                        }}<template v-if="h.where">, {{ h.where }}</template
                        ><template v-if="h.from"
                          >, {{ t('library.paragraphs', { from: h.from, to: h.to }) }}</template
                        >
                      </span>
                    </span>
                    <span class="snippet"
                      >{{ parts(h).pre }}<mark v-if="parts(h).mark">{{ parts(h).mark }}</mark
                      >{{ parts(h).post }}</span
                    >
                  </button>
                </li>
              </ul>
            </section>
            <p v-if="!progress && searchedFor && !found.length" class="shiro-dialog-empty">
              {{ t('library.none', { q: searchedFor }) }}
            </p>
            <p v-if="empty.length && found.length" class="quiet">
              {{ t('library.nothingIn', { n: empty.length }, empty.length) }}
            </p>
          </div>
          <p class="foot" role="status" data-testid="library-status">
            <template v-if="progress">
              {{ t('library.searching', progress) }}
              <button type="button" class="shiro-button small" @click="stop">
                {{ t('library.stop') }}
              </button>
            </template>
            <template v-else-if="searchedFor">
              {{ t('library.searched', { n: results.length }, results.length) }}
              <template v-if="skipped.length">
                {{ t('library.skipped', { n: skipped.length }, skipped.length) }}
                {{ skipped.map((s) => t(`library.skip.${s.why}`, { title: s.title })).join(', ') }}.
              </template>
            </template>
          </p>
        </section>

        <section v-else role="tabpanel" class="panel" data-testid="library-unfinished">
          <p v-if="!left" class="shiro-dialog-empty" role="status">
            {{ t('library.left.counting') }}
          </p>
          <p v-else-if="!left.length" class="shiro-dialog-empty">{{ t('library.left.none') }}</p>
          <ul v-else class="left">
            <li v-for="b in left" :key="b.id" :data-testid="`library-left-${b.id}`">
              <button
                type="button"
                class="book-title link"
                :aria-label="t('library.left.open', { title: titleOf(b.id, b.title) })"
                @click="openBook(b)"
              >
                {{ titleOf(b.id, b.title) }}
              </button>
              <span v-if="counts(b).length" class="counts">{{ counts(b).join(', ') }}</span>
              <details v-if="b.scenes.length">
                <summary>
                  {{ t('library.left.scenes', { n: b.scenes.length }, b.scenes.length) }}
                </summary>
                <ul>
                  <li v-for="s in b.scenes" :key="s.id">
                    <button type="button" class="hit" @click="openBook(b, s.id)">
                      <span class="hit-title">{{ s.title }}</span>
                      <span class="hit-where"
                        >{{ s.status }}<template v-if="s.where">, {{ s.where }}</template></span
                      >
                    </button>
                  </li>
                </ul>
              </details>
            </li>
          </ul>
          <p v-if="leftSkipped.length" class="foot">
            {{ t('library.skipped', { n: leftSkipped.length }, leftSkipped.length) }}
            {{ leftSkipped.map((s) => t(`library.skip.${s.why}`, { title: s.title })).join(', ') }}.
          </p>
        </section>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.library {
  width: min(680px, calc(100 * var(--vw) - 32px));
  max-height: calc(100 * var(--vh) - 64px);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.panel {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
}
.panel > .left {
  overflow-y: auto;
}
.tabs {
  display: flex;
  gap: var(--space-2);
  border-bottom: 1px solid var(--edge);
}
.tab {
  padding: var(--space-2) var(--space-3);
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--ink-muted);
  font: var(--type-ui-body);
}
.tab[aria-selected='true'] {
  color: var(--ink);
  border-bottom-color: var(--vermilion);
}
.tab:focus-visible,
.hit:focus-visible,
.link:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  margin-top: var(--space-2);
}
.modes {
  display: flex;
  gap: var(--space-1);
}
.modes .on {
  background: var(--vermilion-soft);
  color: var(--ink);
}
.results {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  margin-top: var(--space-3);
}
.book + .book {
  margin-top: var(--space-4);
}
.book-title {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  margin: 0 0 var(--space-1);
  font: var(--type-ui-heading);
}
.count,
.how,
.hit-where,
.quiet,
.counts,
.foot {
  color: var(--ink-muted);
  font: var(--type-ui-small);
}
ul {
  margin: 0;
  padding: 0;
  list-style: none;
}
.hit {
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: 100%;
  padding: var(--space-2);
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink);
  text-align: left;
}
.hit:hover {
  background: var(--hover);
}
.hit-head {
  display: flex;
  gap: var(--space-2);
  align-items: baseline;
}
.hit-title {
  font: var(--type-ui-body);
  font-weight: 600;
}
.snippet {
  font: var(--type-ui-small);
  color: var(--ink-muted);
}
mark {
  background: var(--vermilion-soft);
  border-radius: 2px;
  color: var(--ink);
}
.left > li {
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--edge);
}
.link {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--ink);
  text-align: left;
}
.link:hover {
  text-decoration: underline;
}
.foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  margin: 0;
}
</style>
