<script setup lang="ts">
import { ACCENTS, langOf } from '@shiro/core'
import ShiroSelect from '../base/ShiroSelect.vue'
import {
  applyBookTemplate,
  answerList,
  defaultExtensions,
  EXTENSION_IDS,
  genreDef,
  previewBookTemplate,
  templateBook,
  templateExtensions,
  Vault,
  type AvailableTemplate,
  type BookStructure,
  type ExtensionId,
  type SkillListing,
  type BookTemplate,
  type TemplatePreview,
  type TemplateStart,
  type VaultFs,
} from '@shiro/core'
import {
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { Search } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { wordsIn } from '../../i18n/messages'
import { useBackend } from '../../backend/types'
import { storeTakes } from '../../extras/catalogue'
import { useRovingList } from '../../composables/useRovingList'
import { regroup, skipSeparator } from '../../composables/groupedDigits'
import { useAiStore } from '../../stores/ai'
import { useExtrasStore } from '../../stores/extras'
import { usePluginsStore } from '../../stores/plugins'
import { useTemplatesStore } from '../../stores/templates'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'
import TemplatePreviewPane from '../templates/TemplatePreviewPane.vue'
import { TEMPLATE_ICON_COMPONENTS } from '../templates/templateIcons'
import StructurePicker from '../structures/StructurePicker.vue'
import { useEncryptionStore } from '../../stores/encryption'
import type { NewProjectDraft } from './NewProjectPage.vue'

/**
 * The template sheet (docs/templates): the title page's "Start from a template". The writer's own
 * templates and the Extras' in one list with a search (Shiro's own are its genre templates, set up
 * from the title page), and a series' next book; for the one picked,
 * the questions it asks, the length and how far the outline goes, its structures under More
 * settings, and on the right the book as it will be: the structure's arc with its parts' share of
 * the length, then the outline, the World and the notes, made in memory from the same code that
 * makes the book. Nothing it shows is text: a template writes shape and prompts only.
 */
const open = defineModel<boolean>('open', { required: true })
/** What the title page already has: title, type, language, spelling, place. */
const props = defineProps<{
  initial?: NewProjectDraft | null
  /**
   * A series' next book (8A): the templates made from the open book, listed first as This series,
   * and the book is added to the series instead of standing alone.
   */
  series?: AvailableTemplate<BookTemplate>[]
}>()
const emit = defineEmits<{
  /** The new book, and the lens it opens on: a template's book on its Board. */
  created: [id: string, lens: 'write' | 'board']
  back: []
}>()
const { t, n, locale } = useI18n()
const templateList = ref<HTMLElement>()
useRovingList(templateList)
const workspace = useWorkspaceStore()
const ai = useAiStore()
const templates = useTemplatesStore()
const ui = useUiStore()

const title = computed(() => props.initial?.title.trim() || t('home.create.untitled'))
const language = computed<'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'>(
  () => props.initial?.language ?? langOf(locale.value),
)
const busy = ref(false)
const error = ref<string | null>(null)

// ---------------------------------------------------------------- the list

/**
 * Whether the sheet has been opened: Home and the series rail hold it from the start, closed, and
 * Shiro's templates (some 120 files to read) are not read for a sheet nobody is looking at.
 */
const wanted = ref(open.value)
watch(open, (o) => {
  if (o) wanted.value = true
})
const nothing: ReturnType<typeof templates.forNewProject> = { projects: [], items: [] }
const offer = computed(() => (wanted.value ? templates.forNewProject(language.value) : nothing))
const structures = computed(() => templates.structuresForNewProject(language.value))
const chosenId = ref('')
/**
 * Shiro's own book templates are its genre templates now (docs/book, "Genres"): the title
 * page sets them up. The sheet holds the series' next book, the writer's own and the Extras'.
 */
const others = computed(() =>
  offer.value.projects.filter(
    (x) =>
      x.where !== 'builtin' ||
      // Customize everything, from the title page: the genre template it was on.
      x.id === props.initial?.template,
  ),
)
const projects = computed(() => [...(props.series ?? []), ...others.value])
const chosen = computed<AvailableTemplate<BookTemplate> | null>(
  () => projects.value.find((x) => x.id === chosenId.value) ?? null,
)
const query = ref('')
const fold = (s: string) => s.normalize('NFD').replace(ACCENTS, '').toLowerCase()
const matches = (x: AvailableTemplate<BookTemplate>) => {
  const q = fold(query.value.trim())
  return !q || fold(`${x.name} ${x.description}`).includes(q)
}
/** The series' next book, then the writer's own, then other plugins'. */
const groups = computed(() => {
  const mine = (x: AvailableTemplate) => x.plugin?.id.startsWith('my.templates.') ?? false
  const all = others.value.filter(matches)
  const genres = all.filter((x) => x.where === 'builtin')
  return [
    { id: 'series', items: (props.series ?? []).filter(matches) },
    { id: 'fiction', items: genres.filter((x) => x.fiction) },
    { id: 'nonFiction', items: genres.filter((x) => !x.fiction) },
    {
      id: 'library',
      items: all.filter((x) => x.where !== 'builtin' && (x.where !== 'plugin' || mine(x))),
    },
    { id: 'plugins', items: all.filter((x) => x.where === 'plugin' && !mine(x)) },
  ].filter((g) => g.items.length)
})

// ---------------------------------------------------------------- the choices

/** The choices on the sheet, all defaults: set from the template, changed by the writer. */
const book = ref<BookStructure | null>(null)
const sceneId = ref('')
const target = ref<number | null>(null)
const start = ref<TemplateStart>('chapters')
const answers = ref<Record<string, string>>({})
/** What the book keeps track of (its Notebook's extensions), the template's or its genre's. */
const extensions = ref<ExtensionId[]>([])
const more = ref(false)
const picking = ref(false)
const scene = computed(() => structures.value.scenes.find((s) => s.id === sceneId.value) ?? null)

function choose(id: string) {
  chosenId.value = id
  const tpl = chosen.value
  if (!tpl) return
  book.value = structures.value.books.find((s) => s.id === tpl.structure) ?? null
  sceneId.value = structures.value.scenes.some((s) => s.id === tpl.sceneStructure)
    ? tpl.sceneStructure!
    : ''
  answers.value = Object.fromEntries(tpl.ask.map((q) => [q.id, q.default]))
  target.value = tpl.target
  start.value = tpl.start
  extensions.value = templateExtensions(
    tpl,
    answers.value,
    defaultExtensions({ fiction: tpl.fiction, genre: tpl.genre }),
  )
}

// ---------------------------------------------------------------- plugins for the genre

/**
 * Shiro's own plugins that suit the template's genre (`GenreDef.plugins`), read from the gallery
 * as Extras reads it: signed in, at once; signed out, only after "See what's online" (decision
 * D11). The ones the writer adds are installed into their library once the book is made. An app from
 * a phone store takes no plugin that is not built into it, so it offers none.
 */
const backend = useBackend()
const cloud = backend.cloud ?? null
const extras = useExtrasStore()
const plugins = usePluginsStore()
const suggested = computed(() => genreDef(chosen.value?.genre)?.plugins ?? [])
const have = computed(
  () => new Set([...plugins.builtins, ...plugins.installed].map((p) => p.manifest.id)),
)
const offered = computed(() =>
  suggested.value.flatMap((id) => {
    const l = extras.listings.find(
      (x) =>
        x.type === 'plugin' &&
        x.pluginId === id &&
        (x.status === 'official' || x.status === 'community') &&
        (!backend.store || storeTakes(x)),
    )
    return l ? [l] : []
  }),
)
const adding = ref<string[]>([])
function toggleAdd(l: SkillListing) {
  adding.value = adding.value.includes(l.id)
    ? adding.value.filter((x) => x !== l.id)
    : [...adding.value, l.id]
}
const listingTitle = (l: SkillListing) => (locale.value === 'fr' && l.titleFr) || l.title
const listingText = (l: SkillListing) => (locale.value === 'fr' && l.descriptionFr) || l.description
/** Installs what the writer added, one after another; a failure shows in Settings › Plugins. */
async function installAdded() {
  for (const l of offered.value.filter((x) => adding.value.includes(x.id)))
    if (l.pluginId && !have.value.has(l.pluginId)) await plugins.installListing(l)
}

function toggleExtension(x: ExtensionId) {
  extensions.value = extensions.value.includes(x)
    ? extensions.value.filter((e) => e !== x)
    : EXTENSION_IDS.filter((e) => e === x || extensions.value.includes(e))
}

/** An answer that suggests a length sets it; the writer's own number wins afterwards. */
function answer(q: string, c: string) {
  answers.value = { ...answers.value, [q]: c }
  const tpl = chosen.value
  const question = tpl?.ask.find((x) => x.id === q)
  const suggested = question?.choices.find((x) => x.id === c)?.target
  if (suggested) target.value = suggested
  // An answer that turns an extension on sets its switch; another answer to the same question
  // turns it back off, unless the template has it on anyway. The writer's switches win after.
  if (!tpl || !question) return
  const base = tpl.extensions ?? defaultExtensions({ fiction: tpl.fiction, genre: tpl.genre })
  const picked = question.choices.find((x) => x.id === c)?.extensions ?? []
  const others = question.choices.flatMap((x) => (x.id === c ? [] : (x.extensions ?? [])))
  extensions.value = EXTENSION_IDS.filter(
    (x) =>
      picked.includes(x) ||
      (extensions.value.includes(x) && !(others.includes(x) && !base.includes(x))),
  )
}

/** Three lengths around the template's own, rounded to 5,000 words. */
const lengths = computed(() => {
  const base = chosen.value?.target
  if (!base) return []
  const round = (x: number) => Math.max(5000, Math.round(x / 5000) * 5000)
  return [
    { id: 'short', words: round(base * 0.6) },
    { id: 'standard', words: base },
    { id: 'long', words: round(base * 1.4) },
  ]
})

/**
 * How far the outline goes; only a template with a book structure or beat cards has a choice.
 * Beat cards come from the template's own `outline.yaml`, so they are offered only when it has some.
 */
const starts = computed<TemplateStart[]>(() => [
  ...(book.value ? (['structure'] as const) : []),
  ...(chosen.value?.beats.length ? (['beats'] as const) : []),
  ...(book.value ? (['chapters', 'scenes'] as const) : []),
])
const hasDepth = computed(() => starts.value.length > 1)

/** The parts of the structure with their share of the target length (the arc's cards). */
const parts = computed(() => {
  const b = book.value
  if (!b) return []
  let from = 0
  return b.parts.map((p) => {
    const share = (p.to - from) / 100
    from = p.to
    return {
      name: p.name,
      beats: b.beats.filter((x) => x.at <= p.to && x.at >= p.to - share * 100).length,
      words: target.value ? Math.round((share * target.value) / 1000) * 1000 : null,
    }
  })
})

// ---------------------------------------------------------------- the preview

const preview = ref<TemplatePreview | null>(null)
let asked = 0
let timer: ReturnType<typeof setTimeout> | undefined
function refreshPreview() {
  clearTimeout(timer)
  const tpl = chosen.value
  if (!tpl || !open.value) return
  const n = ++asked
  timer = setTimeout(async () => {
    try {
      const p = await previewBookTemplate({
        template: tpl,
        book: book.value,
        scene: scene.value,
        target: target.value,
        start: start.value,
        starter: await starter(),
        available: offer.value.items,
        answers: answers.value,
        title: title.value,
        language: language.value,
      })
      if (n === asked) preview.value = p
    } catch {
      if (n === asked) preview.value = null
    }
  }, 80)
}
watch([chosen, book, sceneId, start, answers, target, open], refreshPreview, { deep: true })

/** The picks that change the book, for the line under the outline: "Lead and antagonist · Then and now". */
const picked = computed(() => {
  const t = chosen.value
  if (!t) return []
  return t.ask.flatMap((q) => {
    const on = q.type === 'tropes' ? answerList(answers.value[q.id]) : [answers.value[q.id]]
    return q.type === 'choice' || q.type === 'tropes'
      ? q.choices.filter((c) => c.id !== q.default && on.includes(c.id)).map((c) => c.label)
      : []
  })
})

// ---------------------------------------------------------------- open, back, create

watch(open, (o) => {
  if (!o) return
  error.value = null
  busy.value = false
  adding.value = []
  extras.opened()
  query.value = ''
  more.value = false
  preview.value = null
  const from = props.initial
  const all = projects.value
  const pick =
    (from?.template && all.find((x) => x.id === from.template)) ||
    all.find((x) => x.type === from?.type) ||
    all[0]
  if (!pick) return
  choose(pick.id)
  // From the title page's sentence: its answers and length, over the template's.
  if (from?.template === pick.id) {
    if (from.answers) {
      answers.value = { ...answers.value, ...from.answers }
      extensions.value = templateExtensions(
        pick,
        answers.value,
        defaultExtensions({ fiction: pick.fiction, genre: pick.genre }),
      )
    }
    if (from.target) target.value = from.target
  }
  // From a link into the app: the structure it names, over the template's.
  const s = from?.structure
  if (s) {
    const asBook = structures.value.books.find((x) => x.id === s)
    if (asBook) book.value = asBook
    else if (structures.value.scenes.some((x) => x.id === s)) sceneId.value = s
  }
})

/** File names follow the project's language, not the interface's. */
async function starter() {
  const inText = await wordsIn(t, language.value)
  return {
    chapter: inText('write.firstChapter'),
  }
}

function back() {
  open.value = false
  emit('back')
}

async function submit() {
  const tpl = chosen.value
  if (!tpl || busy.value) return
  busy.value = true
  error.value = null
  try {
    const from = props.initial
    const sealed = from?.series === undefined && !!from?.e2e
    // An encrypted book is made on an unlocked device (docs/sync/e2e.md).
    if (sealed && !(await useEncryptionStore().ready())) return
    const opts = {
      title: title.value,
      type: tpl.type,
      language: language.value,
      ...(from?.spelling ? { spelling: from.spelling } : {}),
      // A new series stays on this device: cloud projects have no series yet.
      storage: from?.series !== undefined ? 'local' : (from?.storage ?? 'local'),
      ...(sealed ? { e2e: true } : {}),
      origin: 'template' as const,
      fill: async (fs: VaultFs) => {
        // What the book is comes from the template: its genre, or fiction and shape, and its
        // readers. Its format is the template's when it names one (a saved poetry book), else the
        // writer's, from the title page's sentence.
        const v = await Vault.create(fs, {
          title: title.value,
          book: templateBook(tpl, { format: from?.book?.format ?? 'prose' }),
          start: true,
          language: language.value,
          ...(from?.spelling ? { spelling: from.spelling } : {}),
        })
        await applyBookTemplate(v, {
          template: tpl,
          book: book.value,
          scene: scene.value,
          target: target.value && target.value > 0 ? Math.round(target.value) : null,
          start: start.value,
          starter: await starter(),
          available: offer.value.items,
          answers: answers.value,
        })
        // The writer's choice of extensions, over the template's.
        await v.saveProject({ extensions: extensions.value })
      },
    }
    // A series' next book joins the series; New series makes its book 1; any other book stands
    // alone.
    const id = props.series
      ? await workspace.addBook(opts.title, opts.fill)
      : await workspace.create(
          opts,
          from?.series !== undefined
            ? { series: from.series || t('home.create.series.untitled') }
            : {},
        )
    // A series' next book runs on the setup of the book it follows (docs/ai/setups.md).
    const setup = props.series ? ai.activeSetup?.id : props.initial?.aiSetup
    if (id && setup && !ai.off) await ai.notedNewBook(id, setup, !props.series)
    if (id) {
      // As from the title page: a new book's first page is quiet until its first words.
      if (ui.shiroOpen) {
        ui.shiroOpen = false
        ui.shiroAfterWords = id
      }
      open.value = false
      emit('created', id, chosen.value ? 'board' : 'write')
      void installAdded()
    }
  } catch (e) {
    error.value = String(e)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog new-project" data-testid="new-project">
        <div class="head">
          <DialogTitle class="shiro-dialog-title">{{ t('templates.sheet.title') }}</DialogTitle>
          <span class="for">{{ t('templates.sheet.for', { title }) }}</span>
        </div>
        <DialogDescription class="sr-only">{{
          t('templates.sheet.description')
        }}</DialogDescription>
        <form class="sheet" data-testid="template-sheet" @submit.prevent="submit">
          <div class="pick">
            <label class="search">
              <Search :size="14" :stroke-width="1.8" aria-hidden="true" />
              <input
                v-model="query"
                class="search-input"
                type="search"
                data-testid="template-search"
                :placeholder="t('templates.sheet.search')"
                :aria-label="t('templates.sheet.search')"
              />
            </label>
            <nav ref="templateList" class="list" :aria-label="t('templates.sheet.list')">
              <template v-for="(g, gi) in groups" :key="g.id">
                <span class="nav-group" :class="{ first: gi === 0 }"
                  ><span class="t-section-title">{{
                    t(`templates.sheet.groups.${g.id}`)
                  }}</span></span
                >
                <button
                  v-for="x in g.items"
                  :key="x.id"
                  type="button"
                  class="nav-row item"
                  :class="{ on: x.id === chosenId }"
                  :aria-pressed="x.id === chosenId"
                  :data-template="x.id"
                  @click="choose(x.id)"
                >
                  <component
                    :is="TEMPLATE_ICON_COMPONENTS[x.icon]"
                    v-if="x.icon"
                    class="item-icon"
                    :size="14"
                    :stroke-width="1.8"
                    aria-hidden="true"
                  />
                  {{ x.name }}
                  <small v-if="x.plugin && g.id === 'plugins'">{{ x.plugin.name }}</small>
                </button>
              </template>
              <p v-if="!groups.length" class="none">
                {{ t('templates.sheet.noMatch', { q: query.trim() }) }}
              </p>
            </nav>
          </div>

          <div v-if="chosen" class="detail">
            <div class="intro">
              <h3>{{ chosen.name }}</h3>
              <p v-if="chosen.description" class="desc">{{ chosen.description }}</p>
            </div>

            <div
              v-for="q in chosen.ask.filter((x) => x.type === 'choice' && x.choices.length <= 5)"
              :key="q.id"
              class="field"
              :data-testid="`template-question-${q.id}`"
            >
              <span :id="`tq-${q.id}`" class="lbl">{{ q.question }}</span>
              <div class="shiro-segmented" role="radiogroup" :aria-labelledby="`tq-${q.id}`">
                <button
                  v-for="c in q.choices"
                  :key="c.id"
                  type="button"
                  role="radio"
                  :aria-checked="answers[q.id] === c.id"
                  :data-choice="c.id"
                  @click="answer(q.id, c.id)"
                >
                  {{ c.label }}
                </button>
              </div>
            </div>

            <div v-if="lengths.length" class="field" data-testid="template-length">
              <span id="tq-length" class="lbl">{{ t('templates.sheet.length') }}</span>
              <div class="shiro-segmented" role="radiogroup" aria-labelledby="tq-length">
                <button
                  v-for="l in lengths"
                  :key="l.id"
                  type="button"
                  role="radio"
                  :aria-checked="target === l.words"
                  @click="target = l.words"
                >
                  {{ t(`templates.sheet.lengths.${l.id}`, { n: n(l.words / 1000) }) }}
                </button>
              </div>
            </div>

            <div v-if="hasDepth" class="field" data-testid="template-start">
              <span id="tq-start" class="lbl">{{ t('templates.sheet.start') }}</span>
              <div class="shiro-segmented" role="radiogroup" aria-labelledby="tq-start">
                <button
                  v-for="s in starts"
                  :key="s"
                  type="button"
                  role="radio"
                  :aria-checked="start === s"
                  :data-start="s"
                  :disabled="s === 'scenes' && !scene"
                  @click="start = s"
                >
                  {{ t(`templates.sheet.starts.${s}`) }}
                </button>
              </div>
              <small class="hint">{{ t(`templates.sheet.startHints.${start}`) }}</small>
            </div>

            <div class="field" data-testid="template-notebook">
              <span id="tq-notebook" class="lbl">{{ t('templates.sheet.notebook') }}</span>
              <div class="extensions" role="group" aria-labelledby="tq-notebook">
                <button
                  v-for="x in EXTENSION_IDS"
                  :key="x"
                  type="button"
                  class="extension"
                  :aria-pressed="extensions.includes(x)"
                  :data-extension="x"
                  @click="toggleExtension(x)"
                >
                  <b>{{ t(`world.extensions.${x}`) }}</b>
                  <small>{{ t(`notebook.about.${x}`) }}</small>
                </button>
              </div>
              <small class="hint">{{ t('templates.sheet.notebookHint') }}</small>
            </div>

            <div v-if="cloud && suggested.length" class="field" data-testid="template-plugins">
              <span id="tq-plugins" class="lbl">{{ t('templates.sheet.plugins') }}</span>
              <template v-if="!extras.allowed">
                <small class="hint">{{ t('templates.sheet.pluginsAsk') }}</small>
                <button
                  type="button"
                  class="shiro-button see"
                  data-testid="template-plugins-see"
                  @click="extras.seeOnline()"
                >
                  {{ t('extras.seeOnline') }}
                </button>
              </template>
              <small v-else-if="extras.state === 'loading'" class="hint" role="status">{{
                t('templates.sheet.pluginsLoading')
              }}</small>
              <small v-else-if="!offered.length" class="hint">{{
                t('templates.sheet.pluginsNone')
              }}</small>
              <ul v-else class="plugins" aria-labelledby="tq-plugins">
                <li v-for="l in offered" :key="l.id" class="plugin" :data-listing="l.pluginId">
                  <div class="plugin-text">
                    <b>{{ listingTitle(l) }}</b>
                    <small>{{ listingText(l) }}</small>
                    <small class="plugin-meta">
                      {{
                        [
                          t(
                            l.status === 'official'
                              ? 'settings.plugins.official'
                              : l.reviewed
                                ? 'settings.plugins.reviewed'
                                : 'settings.plugins.community',
                          ),
                          ...(l.runsCode ? [t('settings.plugins.runsCode')] : []),
                          ...(l.ai ? [t('extras.usesAi')] : []),
                        ].join(' · ')
                      }}
                    </small>
                  </div>
                  <span v-if="l.pluginId && have.has(l.pluginId)" class="plugin-have">{{
                    t('settings.plugins.isInstalled')
                  }}</span>
                  <button
                    v-else
                    type="button"
                    class="shiro-button"
                    :class="{ primary: !adding.includes(l.id) }"
                    :aria-pressed="adding.includes(l.id)"
                    :disabled="!extras.signedIn"
                    @click="toggleAdd(l)"
                  >
                    {{
                      adding.includes(l.id)
                        ? t('templates.sheet.pluginsAdded')
                        : t('templates.sheet.pluginsAdd')
                    }}
                  </button>
                </li>
              </ul>
              <small v-if="extras.allowed && offered.length" class="hint">{{
                extras.signedIn
                  ? t('templates.sheet.pluginsHint')
                  : t('templates.sheet.pluginsSignIn')
              }}</small>
            </div>

            <details
              class="more"
              :open="more"
              @toggle="more = ($event.target as HTMLDetailsElement).open"
            >
              <summary>{{ t('templates.sheet.more') }}</summary>
              <div class="more-body">
                <div class="field">
                  <span class="lbl">{{ t('structures.book') }}</span>
                  <div class="row">
                    <b data-testid="template-book">{{ book?.name ?? t('templates.sheet.none') }}</b>
                    <span class="grow" />
                    <button type="button" class="shiro-button" @click="picking = true">
                      {{ t('structures.change') }}
                    </button>
                    <button
                      v-if="book"
                      type="button"
                      class="shiro-button"
                      @click="((book = null), start !== 'beats' && (start = 'chapters'))"
                    >
                      {{ t('templates.sheet.noStructure') }}
                    </button>
                  </div>
                </div>
                <label class="field">
                  <span class="lbl">{{ t('structures.scene') }}</span>
                  <ShiroSelect v-model="sceneId" data-testid="template-scene">
                    <option value="">{{ t('structures.sceneNone') }}</option>
                    <option v-for="s in structures.scenes" :key="s.id" :value="s.id">
                      {{ s.name }}
                    </option>
                  </ShiroSelect>
                </label>
                <label class="field">
                  <span class="lbl">{{ t('templates.sheet.target') }}</span>
                  <input
                    :value="target ? n(target, 'count') : ''"
                    class="shiro-input"
                    inputmode="numeric"
                    autocomplete="off"
                    data-testid="template-target"
                    :placeholder="t('templates.sheet.noTarget')"
                    @beforeinput="skipSeparator"
                    @input="
                      target =
                        Number(regroup($event.target as HTMLInputElement, (x) => n(x, 'count'))) ||
                        null
                    "
                  />
                </label>
                <p class="hint">{{ t('templates.sheet.defaultsHint') }}</p>
              </div>
            </details>
          </div>

          <TemplatePreviewPane
            v-if="chosen"
            class="preview"
            :book="book"
            :parts="parts"
            :preview="preview"
            :picked="picked"
            :research="!(chosen.type === 'novel' || chosen.type === 'short-stories')"
          />

          <StructurePicker
            v-model:open="picking"
            :current="book?.id ?? null"
            :books="structures.books"
            @pick="(s) => (book = s)"
          />

          <p v-if="error" class="err" role="alert">{{ t('states.error') }}</p>
          <div class="shiro-dialog-actions actions">
            <button type="button" class="shiro-button" @click="back">
              {{ t('home.create.back') }}
            </button>
            <button type="submit" class="shiro-button primary" :disabled="!chosen || busy">
              {{ t('home.create.submit') }}
            </button>
          </div>
        </form>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.item-icon {
  flex: none;
  margin-right: var(--space-1);
  vertical-align: -2px;
  color: var(--ink-muted);
}
.see {
  align-self: flex-start;
}
.plugins {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}
.plugin {
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
  padding: var(--space-3);
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
}
.plugin-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 0;
}
.plugin-text b {
  font: var(--type-ui-body-strong);
}
.plugin-text small {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.plugin-text .plugin-meta {
  color: var(--ink-faint);
}
.plugin-have {
  font: var(--type-ui-caption);
  color: var(--ink-faint);
  padding-top: 4px;
}
.extensions {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: var(--space-2);
}
.extension {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: var(--space-2) var(--space-3);
  border: 0;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  color: var(--ink-muted);
  text-align: left;
  cursor: pointer;
}
.extension b {
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.extension small {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.extension[aria-pressed='true'] {
  background: var(--sheet);
  box-shadow: inset 0 0 0 1.5px var(--ink);
}
.extension:hover {
  color: var(--ink);
}
.new-project {
  width: min(1120px, calc(100 * var(--vw) - 32px));
  max-height: calc(100 * var(--vh) - 48px);
  display: flex;
  flex-direction: column;
}
.head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--space-2) var(--space-3);
}
.for {
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.sheet {
  display: grid;
  grid-template-columns: 210px minmax(0, 1fr) minmax(0, 1.1fr);
  grid-template-rows: minmax(0, 1fr) auto auto;
  gap: var(--space-4);
  margin-top: var(--space-3);
  min-height: 0;
  flex: 1;
}
.pick,
.detail,
.preview {
  min-width: 0;
  min-height: 0;
  max-height: min(560px, calc(100 * var(--vh) - 220px));
  overflow-y: auto;
}
.pick {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding-right: var(--space-2);
}
.search {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 10px;
  border-radius: var(--radius-md);
  background: var(--lift);
  box-shadow: inset 0 0 0 1px var(--field-edge);
  color: var(--ink-faint);
}
.search-input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body);
}
.search:focus-within {
  box-shadow: inset 0 0 0 1px var(--focus);
}
.list {
  display: flex;
  flex-direction: column;
}
.item {
  flex-direction: column;
  align-items: flex-start;
  gap: 0;
  cursor: pointer;
}
.item small {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.none {
  margin: var(--space-2) 0 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.detail {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}
.intro {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.detail h3 {
  margin: 0;
  font: var(--type-card-title);
  font-size: 20px;
}
.desc,
.hint {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.lbl {
  font: var(--type-ui-caption);
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
.row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}
.row b {
  font: var(--type-ui-body);
  font-weight: 600;
}
.grow {
  flex: 1;
}
.more summary {
  cursor: pointer;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.more summary:hover {
  color: var(--ink);
}
.more-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  margin-top: var(--space-3);
}
.err {
  grid-column: 1 / -1;
  margin: 0;
  color: var(--danger);
  font: var(--type-ui-body);
}
.actions {
  grid-column: 1 / -1;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}
@media (max-width: 900px) {
  .sheet {
    grid-template-columns: 180px minmax(0, 1fr);
  }
  .preview {
    grid-column: 1 / -1;
  }
}
@media (max-width: 640px) {
  .new-project {
    max-height: none;
  }
  .sheet {
    grid-template-columns: 1fr;
  }
  .pick,
  .detail,
  .preview {
    max-height: none;
  }
  .list {
    max-height: 180px;
    overflow-y: auto;
  }
}
</style>
