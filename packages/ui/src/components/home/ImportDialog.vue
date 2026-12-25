<script setup lang="ts">
import { carnetFiles, importCarnet, langOf } from '@shiro/core'
import BrandArt from '../base/BrandArt.vue'
import DialogHeron from '../base/DialogHeron.vue'
import ShiroSelect from '../base/ShiroSelect.vue'
import {
  applyImport,
  countNodes,
  importNotes,
  genreDef,
  GENRES,
  planImport,
  SHAPES,
  statusesFor,
  typeOf,
  type ImportNode,
  type ImportPlan,
  type ImportSource,
  type ProjectType,
  type ReportItem,
  type Shape,
} from '@shiro/core'
import {
  DialogClose,
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'
import { sourceFromFiles } from '../../compile/source'
import { importHandoff } from '../../composables/importHandoff'
import { usePluginsStore } from '../../stores/plugins'
import { useWorkspaceStore } from '../../stores/workspace'
import { useOnboardingStore } from '../../stores/onboarding'
import { easeHeight, ghostOf, rise, riseAll, useMarks, useStepTurns } from '../../stepMotion'
import { carnetOn } from '../../flags'

// Import (spec 6.19): pick a source, preview the binder it makes, map Scrivener statuses to the
// project's (labels come in as they are: a new project has none of its own), choose whether to scan for World entries, import, then read what was not
// carried over. Once a source is picked the dialog moves on to a loader of its own (`reading`), and
// again while the project is written (`importing`). Past the first step a click outside no longer
// closes it, so a stray click cannot throw away a read or a half-set preview; while the project is
// written nothing closes it.
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ created: [id: string] }>()
const { t, n, locale } = useI18n()
const backend = useBackend()
const workspace = useWorkspaceStore()
const plugins = usePluginsStore()

/** A new project from a file through a plugin's importer (plugins spec section 11.2). */
function importWith(x: (typeof plugins.libraryImporters)[number]) {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = x.extensions.map((e) => `.${e}`).join(',')
  input.onchange = async () => {
    const f = input.files?.[0]
    if (!f) return
    busy.value = true
    error.value = null
    sourceName.value = f.name
    title.value = f.name.replace(/\.[^.]+$/, '')
    step.value = 'importing'
    try {
      const id = await plugins.importAsProject(
        x.plugin.id,
        x.id,
        { name: f.name, text: await f.text() },
        { title: f.name.replace(/\.[^.]+$/, ''), language: langOf(locale.value) },
      )
      if (id) {
        open.value = false
        useOnboardingStore().check('imported')
        emit('created', id)
      }
    } catch (e) {
      error.value = String((e as Error).message ?? e)
      step.value = 'pick'
    } finally {
      busy.value = false
    }
  }
  input.click()
}

type Step = 'pick' | 'reading' | 'preview' | 'importing' | 'done'
const step = ref<Step>('pick')

/**
 * From one step to the next (stepMotion.ts): the dialog eases to its new height, the step left
 * sinks away and the new one comes up part by part. Once the book is in, the heron that watched
 * the water flies up to the corner and lands there.
 */
const bodyEl = ref<HTMLElement>()
const dialogEl = () => bodyEl.value?.parentElement
const heron = useMarks(
  { heron: { el: () => dialogEl()?.querySelector('.loader-heron, [data-testid=dialog-heron]') } },
  dialogEl,
)
useStepTurns(
  () => step.value,
  (from, to) => {
    const box = dialogEl()
    if (!box || !bodyEl.value) return null
    const height = box.getBoundingClientRect().height
    const flies = from === 'importing' && to === 'done'
    const m = heron.read()
    // The wrapper has no box of its own (display: contents): its parts leave one by one.
    const away = ghostOf(box, [...bodyEl.value.children], flies ? '.loader-heron' : '')
    return () => {
      away()
      easeHeight(box, height)
      if (flies) heron.carry(m, { duration: 560 })
      riseAll([...(bodyEl.value?.children ?? [])], { delay: 90, gap: 40, max: 6, duration: 300 })
      // The buttons change with the step too; they come last, once the dialog has its height.
      rise(box.querySelector('.shiro-dialog-actions'), 260, 280)
    }
  },
)
/** What is being read, for the loader: the file's or the folder's name. */
const sourceName = ref('')
/** Each read gets a number; a read that was cancelled (or overtaken) finds a newer one and lets go. */
let reads = 0
/** A loader step: the source is read, or the project written. */
const loading = computed(() => step.value === 'reading' || step.value === 'importing')
/** The project is being written: there is nothing safe to stop, so nothing closes the dialog. */
const locked = computed(() => step.value === 'importing')
/** A click outside closes the dialog only on the first step, where there is nothing to lose. */
function outside(e: Event) {
  if (step.value !== 'pick') e.preventDefault()
}
function escape(e: KeyboardEvent) {
  if (locked.value) e.preventDefault()
}
const busy = ref(false)
const error = ref<string | null>(null)
const plan = shallowRef<ImportPlan | null>(null)
let source: (ImportSource & { done?(): void }) | null = null
const title = ref('')
/**
 * What the book is, as New project and Settings › Book say it: its genre (or fiction and
 * non-fiction for none) and whether its chapters follow on. The source's own guess sets both;
 * an import never applies a genre template, since the draft brings its own chapters.
 */
const genre = ref('fiction')
const shape = ref<Shape>('book')
const fictionGenres = GENRES.filter((g) => g.fiction)
const trueGenres = GENRES.filter((g) => !g.fiction)
const book = computed(() => {
  const g = genreDef(genre.value)
  return {
    fiction: g ? g.fiction : genre.value !== 'non-fiction',
    genre: g ? g.id : null,
    shape: shape.value,
  }
})
/** The source's guess, the short way, as the two choices. */
function fromType(type: ProjectType) {
  genre.value = type === 'memoir' ? 'memoir' : type === 'non-fiction' ? 'non-fiction' : 'fiction'
  shape.value = type === 'short-stories' ? 'collection' : 'book'
}
const language = ref<'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'>('en')
const split = ref<'headings' | 'pagebreaks' | 'marker'>('headings')
/** Which project of a source holding several Shiro projects (a zip of several, a series). */
const project = ref<string | undefined>(undefined)
/** A Shiro project comes with its own settings: only its name is asked. */
const isShiro = computed(() => plan.value?.kind === 'shiro')
const scanWorld = ref(true)
/**
 * A folder of Markdown goes in as a book or as a Carnet, copied as it is
 * (docs/specs/2026-12-06-carnet.md, "Importing"). An Obsidian vault starts as a Carnet.
 */
const sourceFiles = shallowRef<string[]>([])
const asWhat = ref<'book' | 'carnet'>('book')
const canCarnet = computed(
  () =>
    carnetOn &&
    (plan.value?.kind === 'markdown' || plan.value?.kind === 'text') &&
    (sourceFiles.value.length > 1 || sourceFiles.value.some((f) => f.includes('/'))),
)
const carnet = computed(() => canCarnet.value && asWhat.value === 'carnet')
/** The pages a Carnet import brings: its Markdown files. */
const carnetPages = computed(
  () =>
    carnetFiles({ name: '', files: sourceFiles.value, read: async () => new Uint8Array() }).filter(
      (f) => /\.(md|markdown)$/i.test(f),
    ).length,
)
const statusMap = ref<Record<string, string>>({})
const created = ref<string | null>(null)
const fileInput = ref<HTMLInputElement>()
const folderInput = ref<HTMLInputElement>()

function reset() {
  reads++
  source?.done?.()
  source = null
  step.value = 'pick'
  plan.value = null
  project.value = undefined
  error.value = null
  created.value = null
  busy.value = false
}
watch(open, (o) => {
  if (o) {
    reset()
    // A file Write handed over (a whole book uploaded into another): read as if just picked.
    const handed = importHandoff.value
    importHandoff.value = null
    if (handed) void read(handed)
  } else {
    // Closed with the project made (Escape on the last step): it is in, even if not opened.
    if (created.value) useOnboardingStore().check('imported')
    reads++
    source?.done?.()
  }
})

async function read(s: ImportSource) {
  const id = ++reads
  source = s
  busy.value = true
  error.value = null
  // A first read gets the loader; a re-read from the preview (another split, another project)
  // keeps the preview and the heron in the corner.
  const first = step.value === 'pick'
  if (first) {
    sourceName.value = s.name
    step.value = 'reading'
  }
  try {
    const p = await planImport(s, {
      split: split.value,
      project: project.value,
      series: workspace.canMakeSeries,
    })
    if (id !== reads) return
    if (first) {
      sourceFiles.value = s.files
      asWhat.value = s.files.some((f) => f.startsWith('.obsidian/')) ? 'carnet' : 'book'
    }
    plan.value = p
    project.value = p.shiro?.root
    title.value = p.title
    fromType(p.type)
    language.value = p.language
    statusMap.value = {}
    scanWorld.value = p.entries.length > 0
    step.value = 'preview'
  } catch (e) {
    if (id !== reads) return
    error.value = String((e as Error).message ?? e)
    if (first) {
      source?.done?.()
      source = null
      step.value = 'pick'
    }
  } finally {
    if (id === reads) busy.value = false
  }
}
async function pick(kind: 'file' | 'folder') {
  if (backend.pickImport) {
    const s = await backend.pickImport(kind)
    if (s) await read(s)
  } else (kind === 'file' ? fileInput : folderInput).value?.click()
}
function picked(e: Event) {
  const input = e.target as HTMLInputElement
  const s = input.files ? sourceFromFiles(input.files) : null
  input.value = ''
  if (s) void read(s)
}
watch(split, () => source && plan.value?.kind === 'docx' && void read(source))
watch(project, (r) => source && isShiro.value && r !== plan.value?.shiro?.root && void read(source))

/** A whole series: its books, each a folder around its chapters in the preview. */
const books = computed(() => plan.value?.shiro?.series?.books.length ?? 0)
const counts = computed(() =>
  plan.value
    ? countNodes(
        books.value ? plan.value.manuscript.flatMap((b) => b.children) : plan.value.manuscript,
      )
    : { folders: 0, scenes: 0, words: 0 },
)
/** The notes the import makes: not the sheets that become World entries when that is ticked. */
const noteCount = computed(() =>
  plan.value ? countNodes(importNotes(plan.value, { scanWorld: scanWorld.value })).scenes : 0,
)
/** The binder, two levels deep, for the preview. */
const tree = computed(() => {
  const out: { title: string; kind: ImportNode['kind']; depth: number; more?: number }[] = []
  for (const top of plan.value?.manuscript ?? []) {
    out.push({ title: top.title, kind: top.kind, depth: 0 })
    const kids = top.children.slice(0, 6)
    for (const c of kids) out.push({ title: c.title, kind: c.kind, depth: 1 })
    if (top.children.length > kids.length)
      out.push({ title: '', kind: 'scene', depth: 1, more: top.children.length - kids.length })
  }
  return out.slice(0, 80)
})
const shiroStatuses = computed(() => statusesFor({ language: language.value }))

async function run() {
  const p = plan.value
  const name = title.value.trim()
  if (!p || !name || busy.value) return
  busy.value = true
  error.value = null
  step.value = 'importing'
  try {
    const opts = {
      title: name,
      book: book.value,
      language: language.value,
      scanWorld: scanWorld.value,
      statusMap: Object.fromEntries(Object.entries(statusMap.value).filter(([, v]) => v)),
    }
    const from = source
    const id =
      carnet.value && from
        ? await workspace.create({
            title: name,
            type: 'carnet',
            language: language.value,
            origin: 'import',
            fill: (fs) => importCarnet(from, fs, { title: name, language: language.value }),
          })
        : p.shiro?.series
          ? await workspace.importSeries(p, name)
          : await workspace.create(
              p.shiro
                ? // A Shiro project keeps the settings it comes with.
                  {
                    title: name,
                    type: p.type,
                    language: p.language,
                    origin: 'import',
                    fill: (fs) => applyImport(p, fs, opts),
                  }
                : {
                    title: name,
                    // A script (Fountain, Final Draft, Scrivener's script mode) makes a screenplay.
                    type: typeOf({ format: p.format ?? 'prose', ...book.value }),
                    book: { format: p.format ?? 'prose', ...book.value },
                    language: language.value,
                    origin: 'import',
                    fill: (fs) => applyImport(p, fs, opts),
                  },
            )
    if (id) {
      created.value = id
      step.value = 'done'
      source?.done?.()
      source = null
    } else step.value = 'preview'
  } catch (e) {
    error.value = String((e as Error).message ?? e)
    step.value = 'preview'
  } finally {
    busy.value = false
  }
}
function finish() {
  const id = created.value
  created.value = null
  open.value = false
  if (id) {
    useOnboardingStore().check('imported')
    emit('created', id)
  }
}
const report = computed<ReportItem[]>(() => plan.value?.report ?? [])
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent
        class="shiro-dialog import"
        data-testid="import-dialog"
        :data-step="step"
        @pointer-down-outside="outside"
        @interact-outside="outside"
        @escape-key-down="escape"
      >
        <!-- While the book comes in, the heron watches the water; when it is in, it lands. On a
             loader step it is the loader itself, so the corner stays empty. -->
        <DialogHeron v-if="step === 'done'" name="heron-land" place="corner" />
        <DialogHeron v-else-if="busy && !loading" name="heron-waiting" place="corner" />
        <DialogTitle class="shiro-dialog-title">{{ t('import.title') }}</DialogTitle>

        <!-- The step, in one place: it eases from one to the next (stepMotion.ts). -->
        <div ref="bodyEl" class="step-body">
          <template v-if="step === 'pick'">
            <p class="lede">{{ t('import.lede') }}</p>
            <div class="sources">
              <button
                type="button"
                class="source"
                :disabled="busy"
                data-testid="import-file"
                @click="pick('file')"
              >
                <b>{{ t('import.file') }}</b>
                <small>{{ t('import.fileHint') }}</small>
              </button>
              <button
                type="button"
                class="source"
                :disabled="busy"
                data-testid="import-folder"
                @click="pick('folder')"
              >
                <b>{{ t('import.folder') }}</b>
                <small>{{ t('import.folderHint') }}</small>
              </button>
              <button
                v-for="x in plugins.libraryImporters"
                :key="`${x.plugin.id}/${x.id}`"
                type="button"
                class="source"
                :disabled="busy"
                data-testid="import-plugin"
                @click="importWith(x)"
              >
                <b>{{ (locale === 'fr' && x.titleFr) || x.title }}</b>
                <small>{{
                  t('import.pluginHint', {
                    plugin: (locale === 'fr' && x.plugin.nameFr) || x.plugin.name,
                    extensions: x.extensions.map((e) => `.${e}`).join(', '),
                  })
                }}</small>
              </button>
            </div>
            <input
              ref="fileInput"
              type="file"
              hidden
              accept=".docx,.txt,.text,.md,.markdown,.zip,.fountain,.spmd,.fdx"
              data-testid="import-file-input"
              @change="picked"
            />
            <input
              ref="folderInput"
              type="file"
              hidden
              webkitdirectory
              multiple
              data-testid="import-folder-input"
              @change="picked"
            />
          </template>

          <div
            v-else-if="loading"
            class="loader"
            role="status"
            aria-live="polite"
            data-testid="import-loader"
          >
            <BrandArt name="heron-waiting" class="loader-heron" />
            <p class="loader-title">
              {{
                step === 'reading'
                  ? t('import.readingName', { name: sourceName })
                  : t('import.importingName', { title: title.trim() || sourceName })
              }}
            </p>
            <span class="water" aria-hidden="true" />
            <p class="muted loader-hint">
              {{ step === 'reading' ? t('import.readingHint') : t('import.importingHint') }}
            </p>
          </div>

          <template v-else-if="step === 'preview' && plan">
            <p class="muted">{{ t(`import.kinds.${plan.kind}`) }}</p>
            <div class="cols">
              <div class="settings shiro-islands">
                <div class="fields" :class="{ 'shiro-island compact': plan.statuses.length }">
                  <label class="shiro-field">
                    {{ t('home.create.name') }}
                    <input v-model="title" class="shiro-input" data-testid="import-title" />
                  </label>
                  <label v-if="plan.shiro && plan.shiro.projects.length > 1" class="shiro-field">
                    {{ t('import.project') }}
                    <ShiroSelect v-model="project" data-testid="import-project">
                      <option v-for="x in plan.shiro.projects" :key="x.root" :value="x.root">
                        {{
                          x.books
                            ? t('import.wholeSeries', { title: x.title, n: x.books }, x.books)
                            : x.series
                              ? t('import.inSeries', { title: x.title, series: x.series })
                              : x.title
                        }}
                      </option>
                    </ShiroSelect>
                  </label>
                  <label v-if="canCarnet" class="shiro-field">
                    {{ t('import.as') }}
                    <ShiroSelect v-model="asWhat" data-testid="import-as">
                      <option value="book">{{ t('import.asBook') }}</option>
                      <option value="carnet">{{ t('import.asCarnet') }}</option>
                    </ShiroSelect>
                  </label>
                  <label v-if="!isShiro && !carnet" class="shiro-field">
                    {{ t('book.genre') }}
                    <ShiroSelect v-model="genre" data-testid="import-genre">
                      <optgroup :label="t('book.fiction')">
                        <option value="fiction">{{ t('home.create.fictionNoGenre') }}</option>
                        <option v-for="g in fictionGenres" :key="g.id" :value="g.id">
                          {{ t(`book.genres.${g.id}`) }}
                        </option>
                      </optgroup>
                      <optgroup :label="t('book.nonFiction')">
                        <option value="non-fiction">
                          {{ t('home.create.nonFictionNoGenre') }}
                        </option>
                        <option v-for="g in trueGenres" :key="g.id" :value="g.id">
                          {{ t(`book.genres.${g.id}`) }}
                        </option>
                      </optgroup>
                    </ShiroSelect>
                  </label>
                  <label v-if="!isShiro && !carnet" class="shiro-field">
                    {{ t('book.shape') }}
                    <ShiroSelect v-model="shape" data-testid="import-shape">
                      <option v-for="x in SHAPES" :key="x" :value="x">
                        {{ t(`book.shapes.${x}`) }}
                      </option>
                    </ShiroSelect>
                  </label>
                  <label v-if="!isShiro" class="shiro-field">
                    {{ t('home.create.language') }}
                    <ShiroSelect v-model="language">
                      <option value="en">{{ t('languages.en') }}</option>
                      <option value="fr">{{ t('languages.fr') }}</option>
                      <option value="de">{{ t('languages.de') }}</option>
                      <option value="es">{{ t('languages.es') }}</option>
                    </ShiroSelect>
                  </label>
                  <label v-if="plan.kind === 'docx'" class="shiro-field">
                    {{ t('import.split') }}
                    <ShiroSelect v-model="split">
                      <option
                        v-for="s in ['headings', 'pagebreaks', 'marker'] as const"
                        :key="s"
                        :value="s"
                      >
                        {{ t(`import.splits.${s}`) }}
                      </option>
                    </ShiroSelect>
                  </label>
                </div>

                <section v-if="plan.statuses.length && !carnet" class="shiro-island compact">
                  <h3 class="t-section-title">{{ t('import.statuses') }}</h3>
                  <label v-for="l in plan.statuses" :key="l" class="map">
                    <span>{{ l }}</span>
                    <ShiroSelect v-model="statusMap[l]">
                      <option :value="undefined">{{ t('import.keep') }}</option>
                      <option v-for="s in shiroStatuses" :key="s" :value="s">{{ s }}</option>
                    </ShiroSelect>
                  </label>
                </section>
                <label v-if="plan.entries.length && !carnet" class="check">
                  <input v-model="scanWorld" type="checkbox" data-testid="import-scan" />
                  {{ t('import.scan', { n: plan.entries.length }, plan.entries.length) }}
                </label>
              </div>

              <div v-if="carnet" class="binder">
                <p class="counts" data-testid="import-counts">
                  {{ t('home.pagesN', { n: n(carnetPages, 'count') }, carnetPages) }}
                </p>
                <p class="muted">{{ t('import.carnetHint') }}</p>
              </div>
              <div v-else class="binder">
                <p class="counts" data-testid="import-counts">
                  <template v-if="books">{{ t('import.books', { n: books }, books) }}, </template>
                  {{
                    t('import.counts', {
                      chapters: t('board.chapters', { n: counts.folders }, counts.folders),
                      scenes: t('board.scenes', { n: counts.scenes }, counts.scenes),
                      words: n(counts.words, 'count'),
                    })
                  }}
                </p>
                <ul class="tree" :aria-label="t('import.binder')">
                  <li v-for="(r, i) in tree" :key="i" :class="[r.kind, { sub: r.depth > 0 }]">
                    {{ r.more ? t('import.more', { n: r.more }) : r.title || t('write.untitled') }}
                  </li>
                </ul>
                <p v-if="plan.shiro" class="muted" data-testid="import-shiro-whole">
                  {{ t('import.shiroWhole', { n: plan.shiro.entries }, plan.shiro.entries) }}
                </p>
                <p v-else-if="noteCount || plan.files.length" class="muted">
                  {{ t('import.notes', { notes: noteCount, files: plan.files.length }) }}
                </p>
              </div>
            </div>
          </template>

          <template v-else-if="step === 'done'">
            <p class="lede" role="status" data-testid="import-done">
              {{ t('import.done', { title }) }}
            </p>
            <section v-if="report.length" class="shiro-island compact">
              <h3 class="t-section-title">{{ t('import.report') }}</h3>
              <ul class="report" data-testid="import-report">
                <li v-for="r in report" :key="r.key">
                  <b>{{
                    t(
                      `import.reportItems.${r.key}`,
                      { n: r.count ?? r.items?.length ?? 0 },
                      r.count ?? r.items?.length ?? 0,
                    )
                  }}</b>
                  <small v-if="r.items?.length"
                    >{{ r.items.slice(0, 8).join(', ')
                    }}{{ r.items.length > 8 ? ', …' : '' }}</small
                  >
                </li>
              </ul>
            </section>
            <p v-else class="muted">{{ t('import.complete') }}</p>
          </template>
        </div>

        <p v-if="error" class="err" role="alert">{{ t('import.failed', { error }) }}</p>
        <div class="shiro-dialog-actions">
          <template v-if="step === 'done'">
            <button
              type="button"
              class="shiro-button primary"
              data-testid="import-open"
              @click="finish"
            >
              {{ t('import.open') }}
            </button>
          </template>
          <template v-else-if="!locked">
            <DialogClose class="shiro-button" type="button" data-testid="import-cancel">{{
              t('home.create.cancel')
            }}</DialogClose>
            <button
              v-if="step === 'preview'"
              type="button"
              class="shiro-button"
              :disabled="busy"
              @click="reset"
            >
              {{ t('import.back') }}
            </button>
            <button
              v-if="step === 'preview'"
              type="button"
              class="shiro-button primary"
              data-testid="import-run"
              :disabled="busy || !title.trim()"
              @click="run"
            >
              {{ busy ? t('import.importing') : t('import.run') }}
            </button>
          </template>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.import {
  width: min(760px, calc(100 * var(--vw) - 32px));
  max-height: calc(100 * var(--vh) - 64px);
  overflow: auto;
}
.step-body {
  display: contents;
}
.lede,
.muted {
  margin: 0 0 16px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.muted {
  font: var(--type-ui-meta);
}
.sources {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
.source {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 16px;
  border: 1px solid var(--line-control);
  border-radius: var(--radius-lg);
  background: var(--sheet);
  text-align: left;
  color: var(--ink);
}
.source:hover:not(:disabled) {
  background: var(--hover);
}
.source b {
  font: var(--type-ui-body-strong);
}
.source small {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.cols {
  display: grid;
  grid-template-columns: 260px minmax(0, 1fr);
  gap: 24px;
}
.map {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 140px;
  gap: 8px;
  align-items: center;
  margin-bottom: 6px;
  font: var(--type-ui-body);
}
.map .shiro-input {
  height: 30px;
  padding: 0 6px;
}
.fields .shiro-field:last-child {
  margin-bottom: 4px;
}
.check {
  display: flex;
  gap: 8px;
  align-items: center;
  margin-top: 4px;
  font: var(--type-ui-body);
}
.binder {
  padding: 14px 16px;
  border-radius: var(--radius-lg);
  background: var(--sheet-sunken);
  min-width: 0;
}
.counts {
  margin: 0 0 10px;
  font: var(--type-ui-body-strong);
}
.tree {
  margin: 0 0 10px;
  padding: 0;
  max-height: 320px;
  overflow: auto;
  list-style: none;
  font: var(--type-ui-body);
}
.tree li {
  padding: 3px 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tree li.folder {
  font-weight: 500;
}
.tree li.sub {
  padding-left: 16px;
  color: var(--ink-muted);
}
.report {
  margin: 0;
  padding: 0;
  list-style: none;
}
.report li {
  padding: 0 0 8px;
}
.report b {
  display: block;
  font: var(--type-ui-body);
}
.report small {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.err {
  color: var(--danger);
  font: var(--type-ui-body);
}
/* The loader: the heron watching the water, and the water moving slowly under it. */
.loader {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 24px 0 8px;
  text-align: center;
  animation: shiro-page-in var(--dur-page) var(--ease-out);
}
.loader-heron {
  width: 96px;
  height: 92px;
  color: var(--ink);
}
.loader-title {
  margin: 8px 0 0;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.loader-hint {
  margin: 0;
}
.water {
  position: relative;
  display: block;
  width: min(240px, 60%);
  height: 1px;
  margin: 6px 0 4px;
  overflow: hidden;
  background: var(--line);
}
.water::after {
  content: '';
  position: absolute;
  inset: 0;
  width: 40%;
  background: linear-gradient(90deg, transparent, var(--ink-muted), transparent);
  animation: import-water calc(var(--dur-moment) * 2) var(--ease) infinite;
}
@keyframes import-water {
  from {
    translate: -100% 0;
  }
  to {
    translate: 250% 0;
  }
}
/* Under reduced motion the water is still: the heron's resting frame and the words say it. */
@media (prefers-reduced-motion: reduce) {
  .water::after {
    animation: none;
    width: 100%;
    opacity: 0.4;
  }
}
@media (max-width: 899px) {
  .sources,
  .cols {
    grid-template-columns: 1fr;
  }
}
</style>
