<script setup lang="ts">
import InlineValue from '../base/InlineValue.vue'
import ShiroSelect from '../base/ShiroSelect.vue'
import SpellingFlag from '../base/SpellingFlag.vue'
import {
  bookOf,
  bookString,
  readOwn,
  spellingOf,
  spellingsFor,
  STORE_NAMES,
  STORES,
  type StoreId,
  type Spelling,
} from '@shiro/core'
import { Plus, X } from 'lucide-vue-next'
import { computed, nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { usePenNamesStore } from '../../stores/pennames'
import { usePublishStore } from '../../stores/publish'
import { useWorkspaceStore } from '../../stores/workspace'
import PublishBlurbKit from './PublishBlurbKit.vue'
import PublishTitleIdeas from './PublishTitleIdeas.vue'
import PublishSubmission from './PublishSubmission.vue'
import PublishCoverTile from './PublishCoverTile.vue'

// Publish › Details: the cover beside a title page, the book's details as rows that turn into a
// field when clicked. What is left before publishing is Amazon KDP's checklist, not repeated here. An empty detail hides its row and waits as a
// "+" chip under its group, as on the scene drawer.
const { t, locale } = useI18n()
const pub = usePublishStore()
const workspace = useWorkspaceStore()
const penNames = usePenNamesStore()
const router = useRouter()
defineEmits<{ go: [section: string] }>()

// ---------------------------------------------------------------- the pen name

const who = computed(() => pub.author)
const own = computed(() => readOwn(pub.info.own))
/** The book has a pen name that is not in this writer's list (a co-author's book). */
const foreign = computed(() => !!who.value.penName && !pub.penName)
const seriesPen = computed(() => workspace.series?.file.penName ?? null)
/** Where the book's pen name comes from, for the line under the menu. */
const source = computed(() => {
  if (!who.value.penName) return null
  if (!pub.info.penNameOwn && seriesPen.value === who.value.penName)
    return t('publish.details.penFromSeries', { series: workspace.series?.file.name ?? '' })
  if (seriesPen.value && seriesPen.value !== who.value.penName)
    return t('publish.details.penDiffers')
  return t('publish.details.penOwn')
})
const making = ref(false)
const newName = ref('')
function pick(id: string) {
  if (id === '__new') {
    making.value = true
    newName.value = ''
    return
  }
  if (id) void pub.choosePenName(id)
}
async function makePenName() {
  const name = newName.value.trim()
  if (!name) return
  const p = await pub.newPenName(name)
  making.value = false
  editPenName(p.id)
}
function editPenName(id = who.value.penName) {
  void router.push({
    name: 'settings',
    params: { section: 'penNames' },
    query: id ? { penName: id } : {},
  })
}

// ---------------------------------------------------------------- what the book sets for itself

const lang = computed(() => project.value?.language ?? 'en')
const languageName = computed(() => t(`publish.details.bioLanguages.${lang.value}`))
/** The pen name's bio in the book's language, from the book's copy. */
const theirBio = computed(() => pub.info.penName?.bio?.[lang.value] ?? '')
const writingBio = ref(false)
const bioEditor = ref<InstanceType<typeof InlineValue> | null>(null)
async function writeBio() {
  writingBio.value = true
  await nextTick()
  void bioEditor.value?.edit()
}
function saveBio(v: string) {
  // The pen name's own words, unchanged, are no bio of the book's own.
  void pub.saveOwn({ bio: v && v !== theirBio.value ? v : undefined })
}
const addingTitles = ref(false)
const titlesEditor = ref<InstanceType<typeof InlineValue> | null>(null)
async function addTitles() {
  addingTitles.value = true
  await nextTick()
  void titlesEditor.value?.edit()
}
function saveTitles(v: string) {
  const list = v
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean)
  void pub.saveOwn({ alsoBy: list.length ? list : undefined })
}
/** Titles the series adds to Also by: its other books. */
const seriesTitles = computed(() => pub.series?.books.filter((b) => !b.current).length ?? 0)
const theirTitles = computed(() => pub.info.penName?.alsoBy ?? [])
const ownNewsletter = ref(false)
const newsletterEditor = ref<InstanceType<typeof InlineValue> | null>(null)
async function otherNewsletter() {
  ownNewsletter.value = true
  await nextTick()
  void newsletterEditor.value?.edit()
}
function useTheirNewsletter() {
  ownNewsletter.value = false
  void pub.saveOwn({ newsletter: undefined })
}
function saveNewsletter(patch: { url?: string; text?: string }) {
  const cur = own.value.newsletter ?? { url: '' }
  const next = { ...cur, ...patch }
  void pub.saveOwn({ newsletter: next.url.trim() ? next : undefined })
}
const copyrightLine = computed(() =>
  who.value.copyright
    ? bookString(lang.value, 'copyright', {
        year: pub.info.year?.trim() || String(new Date().getFullYear()),
        author: who.value.copyright,
      })
    : '',
)

const project = computed(() => {
  void pub.version
  return workspace.vault?.project
})
/** The variants of the project's language, shown only when there is a choice. */
const spellings = computed(() => (project.value ? spellingsFor(project.value.language) : []))
const spelling = computed(() => (project.value ? spellingOf(project.value) : undefined))

// ---------------------------------------------------------------- details at rest, edited on click

/** The details that hide when empty and wait as a "+" chip under their group. */
type Slot =
  | 'subtitle'
  | 'genre'
  | 'target'
  | 'description'
  | 'keywords'
  | 'isbn'
  | 'ebookIsbn'
  | 'publisher'
  | 'year'
  | 'dedication'
  | 'epigraph'
const TOP: Slot[] = ['subtitle', 'genre', 'target']
const STORE: Slot[] = ['description', 'keywords', 'isbn', 'ebookIsbn', 'publisher', 'year']
const MATTER: Slot[] = ['dedication', 'epigraph']
const nameOf = (s: Slot) => t(`publish.details.${s}`)

function valueOf(s: Slot): string {
  const i = pub.info
  if (s === 'keywords') return (i.keywords ?? []).join(', ')
  if (s === 'target') return workspace.goals.target ? String(workspace.goals.target) : ''
  return String(i[s] ?? '')
}
/** Rows opened from a chip stay while their field is open, even before anything is typed. */
const opened = ref(new Set<Slot>())
const shown = (s: Slot) => !!valueOf(s) || opened.value.has(s)
const waiting = (list: Slot[]) => list.filter((s) => !shown(s))
const editors: Partial<Record<Slot, InstanceType<typeof InlineValue> | null>> = {}
const keep = (s: Slot) => (el: unknown) => {
  editors[s] = el as InstanceType<typeof InlineValue> | null
}
async function openSlot(s: Slot) {
  opened.value = new Set(opened.value).add(s)
  await nextTick()
  if (s === 'keywords') return startKeyword()
  void editors[s]?.edit()
}
function closeSlot(s: Slot) {
  const next = new Set(opened.value)
  next.delete(s)
  opened.value = next
}

function save(key: Exclude<Slot, 'keywords' | 'target'>, v: string) {
  void pub.saveInfo({ [key]: v || undefined })
}
/** The book's target, the same one Goals sets: one number for the book's length. */
function saveTarget(v: string) {
  const n = Number(v.replace(/\D/g, ''))
  const next = { ...workspace.goals, target: n || undefined }
  if (!next.target) delete next.target
  void workspace.setGoals(next)
}
const targetShown = computed(() =>
  workspace.goals.target
    ? t('publish.details.targetWords', {
        n: new Intl.NumberFormat(locale.value).format(workspace.goals.target),
      })
    : '',
)

// Keywords sit as chips, as in the Labels list, with an add field at the end.
const keywordList = computed(() => pub.info.keywords ?? [])
const addingKeyword = ref(false)
const keywordDraft = ref('')
const keywordInput = ref<HTMLInputElement | null>(null)
async function startKeyword() {
  addingKeyword.value = true
  keywordDraft.value = ''
  await nextTick()
  keywordInput.value?.focus()
}
function saveKeywords(list: string[]) {
  const seen = new Set<string>()
  const next = list.filter((k) => {
    const key = k.toLowerCase()
    if (!k || seen.has(key)) return false
    seen.add(key)
    return true
  })
  void pub.saveInfo({ keywords: next.length ? next : undefined })
}
function addKeyword() {
  const more = keywordDraft.value
    .split(/[,;]/)
    .map((k) => k.trim())
    .filter(Boolean)
  if (more.length) saveKeywords([...keywordList.value, ...more])
  keywordDraft.value = ''
}
function endKeyword() {
  addKeyword()
  addingKeyword.value = false
  closeSlot('keywords')
}
function cancelKeyword() {
  keywordDraft.value = ''
  endKeyword()
}
function removeKeyword(k: string) {
  saveKeywords(keywordList.value.filter((x) => x !== k))
}

/** Store links (docs/export-styles, 10A): what store EPUBs and the back matter point to. */
const openStores = ref(new Set<StoreId>())
const storeName = (id: StoreId) => STORE_NAMES[id] || t('publish.export.storeNames.other')
const storeShown = (id: StoreId) => !!pub.info.stores?.[id] || openStores.value.has(id)
const storesWaiting = computed(() => STORES.filter((id) => !storeShown(id)))
const storeEditors: Partial<Record<StoreId, InstanceType<typeof InlineValue> | null>> = {}
const keepStore = (id: StoreId) => (el: unknown) => {
  storeEditors[id] = el as InstanceType<typeof InlineValue> | null
}
async function openStore(id: StoreId) {
  openStores.value = new Set(openStores.value).add(id)
  await nextTick()
  void storeEditors[id]?.edit()
}
function closeStore(id: StoreId) {
  const next = new Set(openStores.value)
  next.delete(id)
  openStores.value = next
}
function storeLink(id: StoreId, v: string) {
  const next = { ...(pub.info.stores ?? {}) }
  if (v) next[id] = v
  else delete next[id]
  void pub.saveInfo({ stores: Object.keys(next).length ? next : undefined })
}
const badLink = (v: string | undefined) => !!v && !/^https?:\/\//i.test(v)

const seriesLine = computed(() =>
  pub.series
    ? t('publish.details.seriesValue', { name: pub.series.name, n: pub.series.number ?? '' })
    : t('publish.details.standalone'),
)
/**
 * What the book is, in a line: its genre (or fiction and non-fiction) and its chapters. It is set
 * in Settings › Book, which the line opens; the old project type is only worked out from it now.
 */
const bookLine = computed(() => {
  const v = workspace.vault
  if (!project.value || !v) return ''
  const b = bookOf(project.value, v.series)
  const kind = b.genre
    ? t(`book.genres.${b.genre}`)
    : b.fiction
      ? t('home.create.fictionNoGenre')
      : t('home.create.nonFictionNoGenre')
  return t('publish.details.bookValue', { kind, chapters: t(`book.shapeChips.${b.shape}`) })
})
const toBook = () => router.push({ query: { section: 'book' } })
</script>

<template>
  <section class="pub details" :aria-label="t('publish.sections.details')">
    <div class="shiro-islands">
      <section class="shiro-island">
        <div class="top">
          <PublishCoverTile />
          <div class="book">
            <!-- The title page: the setting says what each line is. -->
            <div class="title-page">
              <InlineValue
                class="book-title"
                :value="project?.title ?? ''"
                :label="t('publish.details.title')"
                :placeholder="t('publish.details.addTitle')"
                data-testid="publish-title"
                @save="(v) => v && pub.saveProject({ title: v })"
              />
              <InlineValue
                v-if="shown('subtitle')"
                :ref="keep('subtitle')"
                class="book-subtitle"
                :value="valueOf('subtitle')"
                :label="t('publish.details.subtitle')"
                :placeholder="t('publish.details.addSubtitle')"
                data-testid="publish-subtitle"
                @save="save('subtitle', $event)"
                @done="closeSlot('subtitle')"
              />
              <div class="pen" data-testid="publish-pen-name">
                <div class="by">
                  <span class="by-word">{{ t('publish.details.by') }}</span>
                  <span v-if="foreign" class="pen-text">{{ who.name }}</span>
                  <ShiroSelect
                    v-else
                    class="value"
                    :class="{ unset: !who.penName }"
                    :value="who.penName ?? ''"
                    :aria-label="t('publish.details.penName')"
                    data-testid="publish-pen-select"
                    @change="pick"
                  >
                    <option v-if="!who.penName" value="" disabled>
                      {{ t('publish.details.penChoose') }}
                    </option>
                    <option v-for="p in penNames.list" :key="p.id" :value="p.id">
                      {{ p.name }}
                    </option>
                    <option value="__new">{{ t('publish.details.penNew') }}</option>
                  </ShiroSelect>
                </div>
                <form v-if="making" class="inline-new" @submit.prevent="makePenName">
                  <input
                    v-model="newName"
                    class="shiro-input"
                    :aria-label="t('publish.details.penNewName')"
                    :placeholder="t('publish.details.penNewName')"
                    data-testid="publish-pen-new-name"
                  />
                  <button type="submit" class="shiro-button primary" :disabled="!newName.trim()">
                    {{ t('publish.details.penCreate') }}
                  </button>
                  <button type="button" class="shiro-button" @click="making = false">
                    {{ t('publish.details.penCancel') }}
                  </button>
                </form>
                <small v-if="foreign">{{ t('publish.details.penForeign') }}</small>
                <small v-else-if="source">
                  {{ source }} ·
                  <button type="button" class="link" @click="editPenName()">
                    {{ t('publish.details.penEdit') }}
                  </button>
                </small>
                <small v-else>{{ t('publish.details.penNone') }}</small>
              </div>
            </div>
            <PublishTitleIdeas />

            <div class="props">
              <div class="prop">
                <span class="prop-label">{{ t('publish.details.book') }}</span>
                <span class="prop-text" data-testid="publish-book">
                  {{ bookLine }}
                  <button type="button" class="book-link" @click="toBook">
                    {{ t('home.create.change') }}
                  </button>
                </span>
              </div>
              <div class="prop">
                <span class="prop-label">{{ t('publish.details.series') }}</span>
                <span class="prop-text" data-testid="publish-series">{{ seriesLine }}</span>
              </div>
              <div class="prop">
                <span class="prop-label">{{ t('publish.details.language') }}</span>
                <ShiroSelect
                  class="value"
                  :value="project?.language"
                  :aria-label="t('publish.details.language')"
                  @change="
                    pub.saveProject({ language: $event as 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' })
                  "
                >
                  <option value="en">{{ t('languages.en') }}</option>
                  <option value="fr">{{ t('languages.fr') }}</option>
                  <option value="de">{{ t('languages.de') }}</option>
                  <option value="es">{{ t('languages.es') }}</option>
                  <option value="hi">{{ t('languages.hi') }}</option>
                  <option value="ja">{{ t('languages.ja') }}</option>
                </ShiroSelect>
              </div>
              <div v-if="spellings.length > 1" class="prop">
                <span class="prop-label">{{ t('publish.details.spelling') }}</span>
                <ShiroSelect
                  class="value"
                  :value="spelling"
                  :aria-label="t('publish.details.spelling')"
                  @change="pub.saveProject({ spelling: $event as Spelling })"
                >
                  <template #lead="{ value }"><SpellingFlag :spelling="String(value)" /></template>
                  <option v-for="s in spellings" :key="s" :value="s">
                    {{ t(`spellings.${s}`) }}
                  </option>
                </ShiroSelect>
              </div>
              <div v-if="shown('genre')" class="prop">
                <span class="prop-label">{{ t('publish.details.genre') }}</span>
                <InlineValue
                  :ref="keep('genre')"
                  :value="valueOf('genre')"
                  :label="t('publish.details.genre')"
                  :placeholder="t('publish.details.genre')"
                  data-testid="publish-genre"
                  @save="save('genre', $event)"
                  @done="closeSlot('genre')"
                />
              </div>
              <div v-if="shown('target')" class="prop">
                <span class="prop-label">{{ t('publish.details.target') }}</span>
                <InlineValue
                  :ref="keep('target')"
                  numeric
                  :value="valueOf('target')"
                  :shown="targetShown"
                  :label="t('publish.details.target')"
                  placeholder="90000"
                  data-testid="publish-target"
                  @save="saveTarget"
                  @done="closeSlot('target')"
                />
              </div>
            </div>
            <div v-if="waiting(TOP).length" class="tray">
              <button
                v-for="s in waiting(TOP)"
                :key="s"
                type="button"
                class="chip"
                :data-testid="`publish-add-${s}`"
                :aria-label="t('publish.details.addField', { name: nameOf(s) })"
                @click="openSlot(s)"
              >
                <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />{{ nameOf(s) }}
              </button>
            </div>
          </div>
        </div>
      </section>

      <section class="shiro-island">
        <h3 class="t-section-title">{{ t('publish.details.store') }}</h3>
        <div class="props">
          <div v-if="shown('description')" class="prop">
            <span class="prop-label">{{ t('publish.details.description') }}</span>
            <InlineValue
              :ref="keep('description')"
              class="prose"
              multiline
              :value="valueOf('description')"
              :label="t('publish.details.description')"
              :placeholder="t('publish.details.description')"
              data-testid="publish-description"
              @save="save('description', $event)"
              @done="closeSlot('description')"
            />
          </div>
          <div v-if="shown('keywords')" class="prop">
            <span class="prop-label">{{ t('publish.details.keywords') }}</span>
            <div class="keywords" data-testid="publish-keywords">
              <span v-for="k in keywordList" :key="k" class="keyword">
                {{ k }}
                <button
                  type="button"
                  class="keyword-remove"
                  :aria-label="t('publish.details.removeKeyword', { name: k })"
                  @click="removeKeyword(k)"
                >
                  <X :size="12" :stroke-width="1.8" aria-hidden="true" />
                </button>
              </span>
              <input
                v-if="addingKeyword"
                ref="keywordInput"
                v-model="keywordDraft"
                class="keyword-field"
                :aria-label="t('publish.details.addKeyword')"
                :placeholder="t('publish.details.addKeyword')"
                data-testid="publish-keyword-new"
                @keydown.enter.prevent="addKeyword"
                @keydown.esc.prevent.stop="cancelKeyword"
                @blur="endKeyword"
              />
              <button
                v-else-if="keywordList.length < 7"
                type="button"
                class="chip"
                :aria-label="t('publish.details.addKeyword')"
                @click="startKeyword"
              >
                <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />{{
                  t('publish.details.keyword')
                }}
              </button>
              <small class="keywords-hint">{{ t('publish.details.keywordsHint') }}</small>
            </div>
          </div>
          <template v-for="s in ['isbn', 'ebookIsbn', 'publisher', 'year'] as const" :key="s">
            <div v-if="shown(s)" class="prop">
              <span class="prop-label">{{ nameOf(s) }}</span>
              <InlineValue
                :ref="keep(s)"
                :numeric="s !== 'publisher'"
                :value="valueOf(s)"
                :label="nameOf(s)"
                :placeholder="s === 'year' ? String(new Date().getFullYear()) : nameOf(s)"
                :data-testid="`publish-${s}`"
                @save="save(s, $event)"
                @done="closeSlot(s)"
              />
            </div>
          </template>
        </div>
        <div v-if="waiting(STORE).length" class="tray">
          <button
            v-for="s in waiting(STORE)"
            :key="s"
            type="button"
            class="chip"
            :data-testid="`publish-add-${s}`"
            :aria-label="t('publish.details.addField', { name: nameOf(s) })"
            @click="openSlot(s)"
          >
            <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />{{ nameOf(s) }}
          </button>
        </div>
        <PublishBlurbKit />
      </section>

      <PublishSubmission />

      <section class="shiro-island" data-testid="store-links">
        <h3 class="t-section-title">{{ t('publish.details.storeLinks') }}</h3>
        <p class="hint">{{ t('publish.details.storeLinksHint') }}</p>
        <div class="props">
          <template v-for="id in STORES" :key="id">
            <div v-if="storeShown(id)" class="prop">
              <span class="prop-label">{{ storeName(id) }}</span>
              <div class="store-value">
                <InlineValue
                  :ref="keepStore(id)"
                  :value="pub.info.stores?.[id] ?? ''"
                  :label="storeName(id)"
                  :placeholder="t(`publish.details.storePlaceholders.${id}`)"
                  :data-testid="`store-link-${id}`"
                  @save="storeLink(id, $event)"
                  @done="closeStore(id)"
                />
                <small v-if="badLink(pub.info.stores?.[id])" class="bad">{{
                  t('publish.details.storeLinkBad')
                }}</small>
              </div>
            </div>
          </template>
        </div>
        <div v-if="storesWaiting.length" class="tray">
          <button
            v-for="id in storesWaiting"
            :key="id"
            type="button"
            class="chip"
            :data-testid="`publish-add-store-${id}`"
            :aria-label="t('publish.details.addField', { name: storeName(id) })"
            @click="openStore(id)"
          >
            <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />{{ storeName(id) }}
          </button>
        </div>
      </section>

      <section class="shiro-island">
        <h3 class="t-section-title">{{ t('publish.details.matter') }}</h3>
        <div class="props">
          <template v-for="s in MATTER" :key="s">
            <div v-if="shown(s)" class="prop">
              <span class="prop-label">{{ nameOf(s) }}</span>
              <InlineValue
                :ref="keep(s)"
                class="prose italic"
                multiline
                :value="valueOf(s)"
                :label="nameOf(s)"
                :placeholder="nameOf(s)"
                :data-testid="`publish-${s}`"
                @save="save(s as 'dedication' | 'epigraph', $event)"
                @done="closeSlot(s)"
              />
            </div>
          </template>
        </div>
        <div v-if="waiting(MATTER).length" class="tray">
          <button
            v-for="s in waiting(MATTER)"
            :key="s"
            type="button"
            class="chip"
            :data-testid="`publish-add-${s}`"
            :aria-label="t('publish.details.addField', { name: nameOf(s) })"
            @click="openSlot(s)"
          >
            <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />{{ nameOf(s) }}
          </button>
        </div>

        <div class="authored" data-testid="publish-authored">
          <p v-if="!who.name" class="none">{{ t('publish.details.needsPen') }}</p>
          <template v-else>
            <section
              class="card"
              :aria-label="t('publish.details.about')"
              data-testid="publish-about"
            >
              <div class="head">
                <b class="shiro-group-label">{{ t('publish.details.about') }}</b>
                <span v-if="who.bioFrom === 'own'" class="tag">{{
                  t('publish.details.setHere')
                }}</span>
                <span v-else-if="theirBio" class="from">
                  {{ t('publish.details.bioFrom', { name: who.name, language: languageName }) }}
                </span>
                <button
                  v-if="who.bioFrom === 'own'"
                  type="button"
                  class="shiro-button"
                  @click="pub.saveOwn({ bio: undefined })"
                >
                  {{ t('publish.details.usePen') }}
                </button>
              </div>
              <InlineValue
                v-if="who.bioFrom === 'own' || theirBio || writingBio"
                ref="bioEditor"
                class="prose"
                multiline
                :value="own.bio ?? theirBio"
                :label="t('publish.details.about')"
                :placeholder="t('publish.details.about')"
                data-testid="publish-bio"
                @save="saveBio"
                @done="writingBio = false"
              />
              <p v-else class="none">
                {{ t('publish.details.noBio', { name: who.name, language: languageName }) }}
                <button type="button" class="link" data-testid="publish-bio-own" @click="writeBio">
                  {{ t('publish.details.writeBio') }}
                </button>
                <template v-if="!foreign">
                  ·
                  <button type="button" class="link" @click="editPenName()">
                    {{ t('publish.details.writeInSettings') }}
                  </button>
                </template>
              </p>
            </section>

            <div class="pair">
              <section
                class="card"
                :aria-label="t('publish.details.alsoByName', { name: who.name })"
              >
                <div class="head">
                  <b class="shiro-group-label">{{
                    t('publish.details.alsoByName', { name: who.name })
                  }}</b>
                </div>
                <p v-if="theirTitles.length" class="titles">{{ theirTitles.join(' · ') }}</p>
                <small v-if="seriesTitles">
                  {{ t('publish.details.seriesTitles', { n: seriesTitles }, seriesTitles) }}
                </small>
                <small v-if="!theirTitles.length && !seriesTitles && !own.alsoBy?.length">
                  {{ t('publish.details.noTitles') }}
                </small>
                <div v-if="addingTitles || own.alsoBy?.length" class="own-titles">
                  <span class="prop-label">{{ t('publish.details.ownTitles') }}</span>
                  <InlineValue
                    ref="titlesEditor"
                    class="titles-own"
                    multiline
                    :value="(own.alsoBy ?? []).join('\n')"
                    :label="t('publish.details.ownTitles')"
                    :placeholder="t('publish.details.alsoByHint')"
                    @save="saveTitles"
                    @done="addingTitles = false"
                  />
                </div>
                <div v-else>
                  <button type="button" class="chip" @click="addTitles">
                    <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />{{
                      t('publish.details.addTitles')
                    }}
                  </button>
                </div>
              </section>

              <section
                class="card"
                data-card="newsletter"
                :aria-label="t('publish.details.newsletterTitle')"
              >
                <div class="head">
                  <b class="shiro-group-label">{{ t('publish.details.newsletterTitle') }}</b>
                  <span v-if="who.newsletterFrom === 'own'" class="tag">
                    {{ t('publish.details.setHere') }}
                  </span>
                </div>
                <template v-if="who.newsletterFrom === 'own' || ownNewsletter">
                  <div class="own-titles">
                    <span class="prop-label">{{ t('publish.details.newsletter') }}</span>
                    <InlineValue
                      ref="newsletterEditor"
                      :value="own.newsletter?.url ?? ''"
                      :label="t('publish.details.newsletter')"
                      placeholder="https://"
                      @save="saveNewsletter({ url: $event })"
                      @done="ownNewsletter = !!own.newsletter?.url"
                    />
                  </div>
                  <div v-if="own.newsletter?.url" class="own-titles">
                    <span class="prop-label">{{ t('publish.details.newsletterText') }}</span>
                    <InlineValue
                      :value="own.newsletter?.text ?? ''"
                      :label="t('publish.details.newsletterText')"
                      :placeholder="t('publish.details.newsletterText')"
                      @save="saveNewsletter({ text: $event })"
                    />
                  </div>
                  <small v-if="pub.info.penName?.newsletter">
                    {{ t('publish.details.penLink', { url: pub.info.penName.newsletter.url }) }} ·
                    <button type="button" class="link" @click="useTheirNewsletter">
                      {{ t('publish.details.useItInstead') }}
                    </button>
                  </small>
                </template>
                <template v-else>
                  <p v-if="who.newsletter" class="link-line">{{ who.newsletter.url }}</p>
                  <small v-else>{{ t('publish.details.noNewsletter', { name: who.name }) }}</small>
                  <div>
                    <button type="button" class="chip" @click="otherNewsletter">
                      <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />{{
                        t('publish.details.otherNewsletter')
                      }}
                    </button>
                  </div>
                </template>
              </section>
            </div>

            <div class="card line" data-testid="publish-copyright">
              <b class="shiro-group-label">{{ t('publish.details.copyrightLine') }}</b>
              <span>{{ copyrightLine }}</span>
              <small>{{ t('publish.details.fromPen', { name: who.name }) }}</small>
            </div>
          </template>
        </div>
      </section>
    </div>
  </section>
</template>

<style scoped src="./publish.css"></style>
<style scoped src="../base/details.css"></style>
<style scoped>
.top {
  display: flex;
  gap: 32px;
  align-items: flex-start;
}
.book {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

/* The title page */
.title-page {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.book-title {
  font: var(--type-page-title);
  letter-spacing: -0.01em;
}
.book-subtitle {
  font: var(--type-book-title);
  font-style: italic;
  font-weight: 400;
  color: var(--ink-muted);
}
.pen {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 10px;
}
.by {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.by-word {
  font: var(--type-synopsis);
  color: var(--ink-muted);
}
/* The author's name is set as it prints, in the book's serif, like the title above it. */
.pen-text,
.pen .by :deep(.shiro-select.value:not(.unset)) {
  font: var(--type-card-title);
  font-weight: 400;
}
.pen small,
.card small {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}

.shiro-select.value.unset {
  color: var(--ink-faint);
}

.book-link {
  margin-left: var(--space-2);
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink);
  font: inherit;
  text-decoration: underline;
  text-decoration-color: var(--line-strong);
  text-underline-offset: 3px;
  cursor: pointer;
}
.book-link:hover {
  text-decoration-color: currentColor;
}
/* Keywords, as chips */
.keywords {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
  padding: 2px 0;
}
.keyword {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  height: 28px;
  padding: 0 4px 0 10px;
  border-radius: var(--radius-pill);
  background: var(--lift);
  font: var(--type-ui-body);
}
.keyword-remove {
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  border: 0;
  border-radius: var(--radius-pill);
  background: none;
  color: var(--ink-muted);
  cursor: pointer;
}
.keyword-remove:hover {
  background: var(--hover);
  color: var(--ink);
}
.keyword-field {
  height: 28px;
  min-width: 160px;
  padding: 0 10px;
  border: 1px solid var(--field-edge-hover);
  border-radius: var(--radius-pill);
  background: var(--lift);
  color: var(--ink);
  font: var(--type-ui-body);
}
.keywords-hint {
  flex-basis: 100%;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}

/* Store links */
.hint {
  margin: -4px 0 12px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.store-value {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.bad {
  font: var(--type-ui-meta);
  color: var(--danger);
}

.inline-new {
  display: flex;
  gap: 8px;
  align-items: center;
}
.inline-new input {
  flex: 1;
  min-width: 0;
}
.authored {
  display: flex;
  flex-direction: column;
  gap: 18px;
  margin-top: 24px;
  margin-bottom: 8px;
}
.pair {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 18px 20px;
}
.card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.card .head {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.card b.shiro-group-label {
  margin: 0;
}
.card .head b {
  flex: 1;
}
.card .from {
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.card .tag {
  padding: 1px 8px;
  border-radius: var(--radius-pill);
  background: var(--vermilion-soft);
  color: var(--vermilion-text);
  font: var(--type-ui-body);
}
.card .titles {
  margin: 0;
  font: var(--type-card-title);
  font-weight: 400;
  font-style: italic;
  color: var(--ink-muted);
}
.own-titles {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.own-titles .prop-label {
  padding-top: 0;
  font: var(--type-ui-meta);
}
.own-titles :deep(.inline-value) {
  font: var(--type-ui-body);
}
.card .link-line {
  margin: 0;
  font: var(--type-ui-body);
  overflow-wrap: anywhere;
}
.card.line {
  flex-direction: row;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 4px 12px;
}
.card.line span {
  flex: 1;
  font: var(--type-ui-body);
}
.none {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
@media (max-width: 899px) {
  .top {
    flex-direction: column;
  }
  .pair {
    grid-template-columns: 1fr;
  }
}
</style>
