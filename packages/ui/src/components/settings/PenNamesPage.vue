<script setup lang="ts">
import InlineValue from '../base/InlineValue.vue'
import ShiroSelect from '../base/ShiroSelect.vue'
import AuthorPageTab from './AuthorPageTab.vue'
import {
  addressText,
  PEN_NAME_LINK_KINDS,
  sortNameFrom,
  type PenName,
  type PenNameLink,
  type ReviewLink,
  LANGUAGES,
} from '@shiro/core'
import { BookOpen, Link2, Plus, UserRound, X } from 'lucide-vue-next'
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { BackendKey } from '../../backend/types'
import { usePenNamesStore, type PhotoError } from '../../stores/pennames'
import { useWorkspaceStore } from '../../stores/workspace'
import { useConfirm } from '../../composables/useConfirm'
import ConfirmDialog from '../base/ConfirmDialog.vue'
import ImageSlot from '../base/ImageSlot.vue'

// Settings › Pen names (docs/pen-names): the author identities the writer publishes under. A book
// or a series uses one; its exports, back matter and review links follow it. Kept on this device
// and, signed in, in the account.
const { t, d } = useI18n()
const { asking, askOpen, ask, confirmAsk } = useConfirm()
const route = useRoute()
const router = useRouter()
const penNames = usePenNamesStore()
const workspace = useWorkspaceStore()
const cloud = inject(BackendKey, null)?.cloud ?? null

onMounted(() => {
  void cloud?.refresh()
  // Which books use each pen name: read again, as Publish may have just changed one.
  void workspace.refresh()
})

const selectedId = ref<string | null>(
  typeof route.query.penName === 'string' ? route.query.penName : null,
)
const selected = computed<PenName | null>(
  () => penNames.get(selectedId.value) ?? penNames.list[0] ?? null,
)
function select(id: string) {
  selectedId.value = id
  tab.value = 'details'
  void router.replace({ query: { ...route.query, penName: id } })
}

const nameEditor = ref<InstanceType<typeof InlineValue> | null>(null)
async function create(name?: string) {
  const typed = name?.trim()
  const p = penNames.create(typed || t('settings.penNames.newName'))
  select(p.id)
  // A placeholder name opens as a field, selected, to be typed over; a name the writer gave is kept.
  if (typed) return
  await nextTick()
  void nameEditor.value?.edit()
}

// The empty page: the first pen name is typed in place, or taken from the account.
const firstName = ref('')
const ownName = computed(() => cloud?.state.account?.name?.trim() || '')
const shownName = computed(() => firstName.value.trim())

// New pen name from Cmd+K (`?new=1`): a new one named in place, or the first one typed on the
// empty page. Once only: the query goes.
onMounted(async () => {
  if (route.query.new === undefined) return
  await router.replace({
    query: Object.fromEntries(Object.entries(route.query).filter(([k]) => k !== 'new')),
  })
  if (penNames.list.length) await create()
  else document.getElementById('pen-name-first')?.focus()
})

type Tab = 'details' | 'books' | 'page' | 'links'
const TABS: readonly string[] = ['details', 'books', 'page', 'links']
// Publish's Author page row opens here on that tab (`?tab=page`).
const tab = ref<Tab>(
  typeof route.query.tab === 'string' && TABS.includes(route.query.tab)
    ? (route.query.tab as Tab)
    : 'details',
)

// ---------------------------------------------------------------- details

function save(patch: Partial<Omit<PenName, 'id' | 'rev'>>) {
  if (selected.value) penNames.update(selected.value.id, patch)
}
// A pen name always has a name: clearing it keeps the one it had.
function saveName(v: string) {
  if (v) save({ name: v })
}
const bioLang = ref<'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'>('en')
function saveBio(v: string) {
  const p = selected.value
  if (!p) return
  const next = { ...p.bio }
  if (v) next[bioLang.value] = v
  else delete next[bioLang.value]
  save({ bio: next })
}
function saveAlsoBy(v: string) {
  save({
    alsoBy: v
      .split('\n')
      .map((x) => x.trim())
      .filter(Boolean),
  })
}
function saveNewsletter(patch: { url?: string; text?: string }) {
  const p = selected.value
  if (!p) return
  const next = { ...(p.newsletter ?? { url: '' }), ...patch }
  if (next.url) next.url = withScheme(next.url)
  if (!next.text) delete next.text
  save({ newsletter: next.url ? next : undefined })
}

// The details that hide when empty and wait as a "+" chip, as in Publish › Details.
type Slot = 'copyright' | 'alsoBy' | 'newsletter'
const has = (s: Slot) => {
  const p = selected.value
  if (!p) return false
  if (s === 'copyright') return !!p.copyrightHolder
  if (s === 'alsoBy') return p.alsoBy.length > 0
  return !!p.newsletter
}
/** Rows opened from a chip stay while their field is open, even before anything is typed. */
const opened = ref(new Set<Slot>())
const shown = (s: Slot) => has(s) || opened.value.has(s)
const editors: Partial<Record<Slot, InstanceType<typeof InlineValue> | null>> = {}
const keep = (s: Slot) => (el: unknown) => {
  editors[s] = el as InstanceType<typeof InlineValue> | null
}
async function openSlot(s: Slot) {
  opened.value = new Set(opened.value).add(s)
  await nextTick()
  void editors[s]?.edit()
}
function closeSlot(s: Slot) {
  const next = new Set(opened.value)
  next.delete(s)
  opened.value = next
}

// Links: a kind and an address each, as rows. A new one waits in a row of its own, with its kind
// to choose, until it has an address.
/** What an empty address shows. Bound, not written as an attribute, which vue-tsc misreads. */
const WEB = 'https://'
const withScheme = (url: string) => (/^https?:\/\//i.test(url) ? url : `https://${url}`)
const draft = ref<PenNameLink | null>(null)
const draftEditor = ref<InstanceType<typeof InlineValue> | null>(null)
const linkError = ref(false)
/** Saves the links and says whether all of them were kept (an address that is not one is not). */
function saveLinks(links: PenNameLink[]): boolean {
  const p = selected.value
  if (!p) return false
  save({ links })
  linkError.value = (penNames.get(p.id)?.links.length ?? 0) < links.length
  return !linkError.value
}
function setLink(i: number, url: string) {
  const p = selected.value
  if (!p) return
  if (!url) return removeLink(i)
  saveLinks(p.links.map((l, j) => (j === i ? { ...l, url: withScheme(url) } : l)))
}
function removeLink(i: number) {
  const p = selected.value
  if (p) save({ links: p.links.filter((_, j) => j !== i) })
}
async function addDraft() {
  draft.value = { kind: 'website', url: '' }
  linkError.value = false
  await nextTick()
  void draftEditor.value?.edit()
}
function keepDraft(url: string) {
  const p = selected.value
  const l = draft.value
  if (!p || !l) return
  l.url = url
  if (!url) return
  if (saveLinks([...p.links, { kind: l.kind, url: withScheme(url) }])) draft.value = null
}

// The photo, read from this device or the account, shown as the cover is (ImageSlot).
const photoUrl = ref<string | null>(null)
const photoError = ref<PhotoError | null>(null)
const photoBusy = ref(false)
let photoShown: string | null = null
watch(
  () => [selected.value?.photo?.hash, penNames.photoVersion] as const,
  async ([hash]) => {
    if (photoShown) URL.revokeObjectURL(photoShown)
    photoShown = null
    photoUrl.value = null
    if (!hash) return
    const data = await penNames.photoBytes(hash)
    const photo = selected.value?.photo
    if (!data || photo?.hash !== hash) return
    photoShown = URL.createObjectURL(
      new Blob([data as Uint8Array<ArrayBuffer>], { type: photo.type }),
    )
    photoUrl.value = photoShown
  },
  { immediate: true },
)
onBeforeUnmount(() => {
  if (photoShown) URL.revokeObjectURL(photoShown)
})
async function pickPhoto(file: File) {
  const p = selected.value
  if (!p) return
  photoBusy.value = true
  photoError.value = null
  try {
    photoError.value = await penNames.setPhoto(p.id, new Uint8Array(await file.arrayBuffer()))
  } finally {
    photoBusy.value = false
  }
}

// ---------------------------------------------------------------- books and review links

const books = computed(() =>
  selected.value ? workspace.projects.filter((b) => b.penName === selected.value!.id) : [],
)
function openBook(id: string) {
  void router.push({ name: 'lens', params: { projectId: id, lens: 'publish' } })
}

const links = ref<ReviewLink[] | null>(null)
const linksFailed = ref(false)
async function loadLinks() {
  links.value = null
  linksFailed.value = false
  const id = selected.value?.id
  if (!id || !cloud?.signedIn) return
  try {
    const list = await cloud.api.reviews(undefined, id)
    if (selected.value?.id === id) links.value = list
  } catch {
    linksFailed.value = true
  }
}
watch(
  () => [tab.value, selected.value?.id] as const,
  ([tb]) => tb === 'links' && void loadLinks(),
)
function bookTitle(id: string, fallback: string) {
  return workspace.projects.find((p) => p.id === id)?.title ?? fallback
}
function linkState(l: ReviewLink) {
  if (l.revokedAt) return t('settings.penNames.linkOff')
  if (l.expiresAt)
    return t('settings.penNames.linkUntil', { date: d(new Date(l.expiresAt), 'short') })
  return t('settings.penNames.linkOpen')
}
const copied = ref<string | null>(null)
async function copy(url: string) {
  try {
    await navigator.clipboard.writeText(url)
    copied.value = url
  } catch {
    copied.value = null
  }
}
async function turnOff(l: ReviewLink) {
  if (!cloud) return
  await cloud.api.revokeReview(l.id).catch(() => undefined)
  await loadLinks()
}

// ---------------------------------------------------------------- delete

function remove() {
  const p = selected.value
  if (!p || books.value.length) return
  ask({
    title: t('confirm.deleteTitle', { name: p.name }),
    message: t('confirm.penName'),
    action: t('confirm.delete'),
    run: () => {
      penNames.remove(p.id)
      selectedId.value = penNames.list[0]?.id ?? null
    },
  })
}
watch(
  () => selected.value?.id,
  () => {
    draft.value = null
    linkError.value = false
    photoError.value = null
    opened.value = new Set()
  },
)
</script>

<template>
  <p class="intro">{{ t('settings.penNames.intro') }}</p>

  <div v-if="!penNames.list.length" class="empty" data-testid="pen-names-empty">
    <div class="fan" aria-hidden="true">
      <div class="card side start">
        <span class="avatar">E</span>
        <span class="names">
          <b>Elena Marsh</b>
          <small>{{ t('settings.penNames.emptyExampleA') }}</small>
        </span>
      </div>
      <div class="card side end">
        <span class="avatar">R</span>
        <span class="names">
          <b>R. K. Vale</b>
          <small>{{ t('settings.penNames.emptyExampleB') }}</small>
        </span>
      </div>
      <div class="card slot">
        <span class="avatar">{{ shownName ? shownName.slice(0, 1).toUpperCase() : '+' }}</span>
        <span class="names">
          <b>{{ shownName || t('settings.penNames.emptySlot') }}</b>
          <small>{{ t('settings.penNames.bookCount', { n: 0 }, 0) }}</small>
        </span>
      </div>
    </div>

    <div class="welcome">
      <h2 class="title">{{ t('settings.penNames.emptyTitle') }}</h2>
      <ul class="follows">
        <li>
          <BookOpen :size="20" :stroke-width="1.8" aria-hidden="true" />
          <span>
            <b>{{ t('settings.penNames.followsExports') }}</b>
            {{ t('settings.penNames.followsExportsHint') }}
          </span>
        </li>
        <li>
          <UserRound :size="20" :stroke-width="1.8" aria-hidden="true" />
          <span>
            <b>{{ t('settings.penNames.followsBack') }}</b>
            {{ t('settings.penNames.followsBackHint') }}
          </span>
        </li>
        <li>
          <Link2 :size="20" :stroke-width="1.8" aria-hidden="true" />
          <span>
            <b>{{ t('settings.penNames.followsReview') }}</b>
            {{ t('settings.penNames.followsReviewHint') }}
          </span>
        </li>
      </ul>

      <form class="first" @submit.prevent="create(firstName)">
        <label for="pen-name-first" class="ask">{{ t('settings.penNames.emptyAsk') }}</label>
        <div class="first-row">
          <input
            id="pen-name-first"
            v-model="firstName"
            class="input serif"
            autocomplete="off"
            :placeholder="t('settings.penNames.emptyPlaceholder')"
            data-testid="pen-name-first"
          />
          <button type="submit" class="action primary" data-testid="pen-name-new">
            {{ t('settings.penNames.create') }}
          </button>
        </div>
        <div v-if="ownName" class="own">
          <span>{{ t('settings.penNames.or') }}</span>
          <button
            type="button"
            class="own-name"
            data-testid="pen-name-own"
            @click="create(ownName)"
          >
            {{ t('settings.penNames.useOwn', { name: ownName }) }}
          </button>
        </div>
      </form>
    </div>
  </div>

  <div v-else class="layout">
    <div class="list" role="tablist" :aria-label="t('settings.sections.penNames')">
      <button
        v-for="p in penNames.list"
        :key="p.id"
        type="button"
        role="tab"
        class="who"
        :aria-selected="selected?.id === p.id"
        data-testid="pen-name-item"
        @click="select(p.id)"
      >
        <span class="avatar" aria-hidden="true">{{ p.name.slice(0, 1).toUpperCase() }}</span>
        <span class="names">
          <b>{{ p.name }}</b>
          <small>{{
            t(
              'settings.penNames.bookCount',
              { n: workspace.projects.filter((b) => b.penName === p.id).length },
              workspace.projects.filter((b) => b.penName === p.id).length,
            )
          }}</small>
        </span>
      </button>
      <button type="button" class="action new" data-testid="pen-name-new" @click="create()">
        <Plus :size="14" aria-hidden="true" />
        {{ t('settings.penNames.new') }}
      </button>
    </div>

    <section v-if="selected" class="editor" :aria-label="selected.name">
      <div class="tabs" role="tablist">
        <button
          v-for="tb in ['details', 'books', 'page', 'links'] as const"
          :key="tb"
          type="button"
          role="tab"
          :aria-selected="tab === tb"
          :data-testid="`pen-name-tab-${tb}`"
          @click="tab = tb"
        >
          {{
            tb === 'books'
              ? t('settings.penNames.tabs.books', { n: books.length })
              : t(`settings.penNames.tabs.${tb}`)
          }}
        </button>
      </div>

      <div v-if="tab === 'details'" :key="selected.id" class="details">
        <!-- The name as it prints, beside the photo, as a book's title sits beside its cover. -->
        <div class="top">
          <div class="photo">
            <ImageSlot
              class="photo-slot"
              :src="photoUrl"
              :alt="t('settings.penNames.photoAlt', { name: selected.name })"
              :label="t('settings.penNames.noPhoto')"
              :hint="t('settings.penNames.photoChoose')"
              :choose-label="t('settings.penNames.photo')"
              :replace-label="t('settings.penNames.replacePhoto')"
              :remove-label="t('settings.penNames.removePhoto')"
              :drop-label="t('settings.penNames.photoDrop')"
              :drop-replace-label="t('settings.penNames.photoDropReplace')"
              :refuse-label="t('dropSpot.coverOnly')"
              :busy="photoBusy"
              testid="pen-name-photo"
              @file="pickPhoto"
              @remove="penNames.removePhoto(selected.id)"
            />
            <small v-if="photoError" class="error" role="alert">
              {{ t(`settings.penNames.photoErrors.${photoError}`) }}
            </small>
          </div>
          <div class="who-page">
            <InlineValue
              ref="nameEditor"
              class="pen-title"
              :value="selected.name"
              :label="t('settings.penNames.name')"
              :placeholder="t('settings.penNames.name')"
              data-testid="pen-name-name"
              @save="saveName"
            />
            <div class="props">
              <div class="prop">
                <span class="prop-label">{{ t('settings.penNames.sortName') }}</span>
                <div class="prop-value">
                  <InlineValue
                    :value="selected.sortName ?? ''"
                    :label="t('settings.penNames.sortName')"
                    :placeholder="sortNameFrom(selected.name)"
                    data-testid="pen-name-sort"
                    @save="save({ sortName: $event || undefined })"
                  />
                  <small>{{ t('settings.penNames.sortNameHint') }}</small>
                </div>
              </div>
              <div v-if="shown('copyright')" class="prop">
                <span class="prop-label">{{ t('settings.penNames.copyrightHolder') }}</span>
                <div class="prop-value">
                  <InlineValue
                    :ref="keep('copyright')"
                    :value="selected.copyrightHolder ?? ''"
                    :label="t('settings.penNames.copyrightHolder')"
                    :placeholder="selected.name"
                    data-testid="pen-name-copyright"
                    @save="save({ copyrightHolder: $event || undefined })"
                    @done="closeSlot('copyright')"
                  />
                  <small>{{ t('settings.penNames.copyrightHint') }}</small>
                </div>
              </div>
            </div>
            <div v-if="!shown('copyright')" class="tray">
              <button
                type="button"
                class="chip"
                data-testid="pen-name-add-copyright"
                :aria-label="
                  t('publish.details.addField', { name: t('settings.penNames.copyrightHolder') })
                "
                @click="openSlot('copyright')"
              >
                <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />{{
                  t('settings.penNames.copyrightHolder')
                }}
              </button>
            </div>
          </div>
        </div>

        <section class="group" :aria-label="t('settings.penNames.bio')">
          <div class="group-head">
            <h3 class="t-section-title">{{ t('settings.penNames.bio') }}</h3>
            <div
              class="shiro-segmented"
              role="radiogroup"
              :aria-label="t('settings.penNames.bioLanguage')"
            >
              <button
                v-for="l in LANGUAGES"
                :key="l"
                type="button"
                role="radio"
                :aria-checked="bioLang === l"
                :class="{ on: bioLang === l }"
                @click="bioLang = l"
              >
                {{ t(`languages.${l}`) }}
              </button>
            </div>
          </div>
          <InlineValue
            :key="bioLang"
            class="prose"
            multiline
            :value="selected.bio[bioLang] ?? ''"
            :label="t('settings.penNames.bioIn', { language: t(`languages.${bioLang}`) })"
            :placeholder="t('settings.penNames.bioPlaceholder')"
            data-testid="pen-name-bio"
            @save="saveBio"
          />
          <div v-if="shown('alsoBy')" class="props also">
            <div class="prop">
              <span class="prop-label">{{ t('settings.penNames.alsoBy') }}</span>
              <div class="prop-value">
                <InlineValue
                  :ref="keep('alsoBy')"
                  class="prose italic"
                  multiline
                  :value="selected.alsoBy.join('\n')"
                  :label="t('settings.penNames.alsoBy')"
                  :placeholder="t('settings.penNames.alsoByPlaceholder')"
                  data-testid="pen-name-also-by"
                  @save="saveAlsoBy"
                  @done="closeSlot('alsoBy')"
                />
                <small>{{ t('settings.penNames.alsoByHint') }}</small>
              </div>
            </div>
          </div>
          <div v-else class="tray">
            <button
              type="button"
              class="chip"
              data-testid="pen-name-add-also-by"
              :aria-label="t('publish.details.addField', { name: t('settings.penNames.alsoBy') })"
              @click="openSlot('alsoBy')"
            >
              <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />{{
                t('settings.penNames.alsoBy')
              }}
            </button>
          </div>
        </section>

        <section class="group" :aria-label="t('settings.penNames.reach')">
          <h3 class="t-section-title">{{ t('settings.penNames.reach') }}</h3>
          <p class="hint">{{ t('settings.penNames.reachHint') }}</p>
          <div class="props">
            <div v-if="shown('newsletter')" class="prop">
              <span class="prop-label">{{ t('settings.penNames.newsletter') }}</span>
              <InlineValue
                :ref="keep('newsletter')"
                :value="selected.newsletter?.url ?? ''"
                :shown="selected.newsletter ? addressText(selected.newsletter.url) : undefined"
                :label="t('settings.penNames.newsletter')"
                :placeholder="WEB"
                data-testid="pen-name-newsletter"
                @save="saveNewsletter({ url: $event })"
                @done="closeSlot('newsletter')"
              />
            </div>
            <div v-if="shown('newsletter') && selected.newsletter" class="prop">
              <span class="prop-label">{{ t('settings.penNames.newsletterText') }}</span>
              <InlineValue
                :value="selected.newsletter.text ?? ''"
                :label="t('settings.penNames.newsletterText')"
                :placeholder="t('settings.penNames.newsletterTextPlaceholder')"
                data-testid="pen-name-newsletter-text"
                @save="saveNewsletter({ text: $event })"
              />
            </div>
            <div
              v-for="(l, i) in selected.links"
              :key="`${i}-${l.kind}`"
              class="prop"
              data-testid="pen-name-link-row"
            >
              <span class="prop-label">{{ t(`settings.penNames.kinds.${l.kind}`) }}</span>
              <div class="link-value">
                <InlineValue
                  :value="l.url"
                  :shown="addressText(l.url)"
                  :label="t(`settings.penNames.kinds.${l.kind}`)"
                  :placeholder="WEB"
                  @save="setLink(i, $event)"
                />
                <button
                  type="button"
                  class="remove"
                  :aria-label="t('settings.penNames.removeLink', { url: l.url })"
                  :title="t('settings.penNames.remove')"
                  @click="removeLink(i)"
                >
                  <X :size="14" :stroke-width="1.8" aria-hidden="true" />
                </button>
              </div>
            </div>
            <div v-if="draft" class="prop draft">
              <ShiroSelect
                v-model="draft.kind"
                class="value kind"
                :aria-label="t('settings.penNames.linkKind')"
              >
                <option v-for="k in PEN_NAME_LINK_KINDS" :key="k" :value="k">
                  {{ t(`settings.penNames.kinds.${k}`) }}
                </option>
              </ShiroSelect>
              <div class="link-value">
                <InlineValue
                  ref="draftEditor"
                  :value="draft.url"
                  :label="t('settings.penNames.linkUrl')"
                  :placeholder="WEB"
                  data-testid="pen-name-link-url"
                  @save="keepDraft"
                />
                <button
                  type="button"
                  class="remove"
                  :aria-label="t('settings.penNames.cancelLink')"
                  :title="t('settings.penNames.cancelLink')"
                  @click="draft = null"
                >
                  <X :size="14" :stroke-width="1.8" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
          <small v-if="linkError" class="error" role="alert">
            {{ t('settings.penNames.linkInvalid') }}
          </small>
          <div class="tray">
            <button
              v-if="!shown('newsletter')"
              type="button"
              class="chip"
              data-testid="pen-name-add-newsletter"
              :aria-label="
                t('publish.details.addField', { name: t('settings.penNames.newsletter') })
              "
              @click="openSlot('newsletter')"
            >
              <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />{{
                t('settings.penNames.newsletter')
              }}
            </button>
            <button
              v-if="!draft && selected.links.length < 12"
              type="button"
              class="chip"
              data-testid="pen-name-add-link"
              @click="addDraft"
            >
              <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />{{
                t('settings.penNames.addLink')
              }}
            </button>
          </div>
        </section>
      </div>

      <div v-else-if="tab === 'books'" class="pane">
        <p v-if="!books.length" class="none">{{ t('settings.penNames.noBooks') }}</p>
        <ul v-else class="rows">
          <li v-for="b in books" :key="b.id" class="row">
            <div class="what">
              <b class="serif">{{ b.title }}</b>
              <small>{{
                b.series
                  ? t('settings.penNames.inSeries', { series: b.series.name, n: b.series.index })
                  : t('settings.penNames.standalone')
              }}</small>
            </div>
            <button type="button" class="action" @click="openBook(b.id)">
              {{ t('settings.penNames.open') }}
            </button>
          </li>
        </ul>
      </div>

      <AuthorPageTab
        v-else-if="tab === 'page'"
        :key="`page-${selected.id}`"
        :pen-name="selected"
        :books="books"
      />

      <div v-else class="pane" data-testid="pen-name-links">
        <p class="none">{{ t('settings.penNames.linksIntro', { name: selected.name }) }}</p>
        <p v-if="!penNames.signedIn" class="none">{{ t('settings.penNames.linksSignedOut') }}</p>
        <p v-else-if="linksFailed" class="error" role="alert">
          {{ t('settings.penNames.linksFailed') }}
        </p>
        <p v-else-if="links && !links.length" class="none">{{ t('settings.penNames.noLinks') }}</p>
        <ul v-else-if="links" class="rows">
          <li v-for="l in links" :key="l.id" class="row" data-testid="pen-name-link">
            <div class="what">
              <b class="serif">{{ bookTitle(l.project, l.title) }}</b>
              <small>
                {{
                  [
                    l.chapters.map((c) => c.title).join(', '),
                    t('settings.penNames.linkComments', { n: l.comments }, l.comments),
                    linkState(l),
                  ].join(' · ')
                }}
              </small>
            </div>
            <template v-if="!l.revokedAt">
              <button type="button" class="action" @click="copy(l.url)">
                {{ copied === l.url ? t('settings.penNames.copied') : t('settings.penNames.copy') }}
              </button>
              <button type="button" class="action" @click="turnOff(l)">
                {{ t('settings.penNames.turnOff') }}
              </button>
            </template>
          </li>
        </ul>
      </div>

      <footer class="foot">
        <small>{{
          penNames.signedIn ? t('settings.penNames.savedBoth') : t('settings.penNames.savedHere')
        }}</small>
        <button
          type="button"
          class="action danger"
          :disabled="books.length > 0"
          data-testid="pen-name-delete"
          @click="remove"
        >
          {{
            books.length
              ? t('settings.penNames.deleteUsed', { n: books.length }, books.length)
              : t('settings.penNames.delete')
          }}
        </button>
      </footer>
    </section>
    <ConfirmDialog
      v-model:open="askOpen"
      :title="asking?.title ?? ''"
      :message="asking?.message"
      :action="asking?.action ?? ''"
      :cancel="asking?.cancel"
      danger
      @confirm="confirmAsk"
    />
  </div>
</template>

<style scoped>
.intro {
  margin: -12px 0 16px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
/* Empty: a fan of author cards beside what a pen name does and the way to make the first one.
   They stack, cards first, when the page is narrow. */
.empty {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 40px 56px;
  padding: 24px 0;
  max-width: 920px;
}
.fan {
  position: relative;
  flex: none;
  width: 340px;
  max-width: 100%;
  height: 184px;
}
.card {
  position: absolute;
  top: 0;
  left: 50%;
  width: 216px;
  margin-left: -108px;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px;
  border-radius: var(--radius-card);
  background: var(--sheet);
  box-shadow: var(--shadow-float);
}
.card.side {
  opacity: 0.55;
}
.card.side.start {
  transform: translateX(-44px) rotate(-5deg);
}
.card.side.end {
  top: 54px;
  transform: translateX(44px) rotate(4deg);
}
/* The empty slot: the one card drawn by its edge, as it has nothing in it yet. */
.card.slot {
  z-index: 1;
  top: 112px;
  outline: 1.5px dashed var(--line-strong);
  outline-offset: -1.5px;
}
.card .names {
  min-width: 0;
}
.card .names b {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: var(--type-card-title);
  font-size: 16px;
}
.welcome {
  flex: 1 1 340px;
  min-width: 0;
  max-width: 520px;
  display: flex;
  flex-direction: column;
  gap: 20px;
}
.title {
  margin: 0;
  font: var(--type-card-title);
  font-size: 24px;
  line-height: 30px;
  text-wrap: balance;
}
.follows {
  display: flex;
  flex-direction: column;
  gap: 14px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.follows li {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.follows svg {
  flex: none;
}
.follows b {
  display: block;
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.first {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 4px;
}
.ask {
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.first-row {
  display: flex;
  gap: 8px;
}
.first-row .input {
  flex: 1;
  min-width: 0;
}
.own {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.own-name {
  min-height: 26px;
  padding: 3px 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: var(--rail);
  color: var(--ink);
  font: var(--type-ui-meta);
  cursor: pointer;
}
.own-name:hover {
  background: var(--hover);
}
.own-name:focus-visible {
  outline: 2px solid var(--focus, var(--ink));
  outline-offset: 2px;
}
.layout {
  display: flex;
  gap: 20px;
  align-items: flex-start;
  flex-wrap: wrap;
}
.list {
  flex: 0 0 200px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.who {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border: 1px solid transparent;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  color: var(--ink);
  text-align: left;
}
.who[aria-selected='true'] {
  border-color: var(--ink);
  background: var(--sheet);
}
.avatar {
  flex: none;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: var(--rail);
  font: var(--type-card-title);
  font-size: 15px;
}
.names {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.names b {
  font: var(--type-card-title);
  font-size: 16px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.names small,
.prop-value small,
.foot small {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.new {
  align-self: flex-start;
}
.editor {
  flex: 1 1 380px;
  min-width: 0;
  border: 1px solid transparent;
  border-radius: var(--radius-lg);
  background: var(--sheet-sunken);
}
.tabs {
  display: flex;
  gap: 4px;
  padding: 6px 12px 0;
}
.tabs button {
  padding: 6px 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: none;
  color: var(--ink-muted);
  font: var(--type-ui-body);
}
.tabs button[aria-selected='true'] {
  background: var(--nav-selected);
  color: var(--ink);
  font: var(--type-ui-body-strong);
}
.pane {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 16px;
}
/* Details: the name beside the photo, then each group under its title, as in Publish › Details. */
.details {
  --prop-label-width: 136px;
  display: flex;
  flex-direction: column;
  gap: 28px;
  padding: 20px 18px 8px;
}
.top {
  display: flex;
  flex-wrap: wrap;
  gap: 20px 24px;
  align-items: flex-start;
}
/* The photo is drawn as the Publish cover is (ImageSlot), a card lifted off the panel. */
.photo {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 128px;
}
.photo-slot {
  --image-slot-surface: var(--lift);
  width: 128px;
  height: 160px;
}
.photo-slot :deep(.choose) {
  padding: 16px 12px;
}
.photo .error {
  font: var(--type-ui-meta);
}
.who-page {
  flex: 1 1 260px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.pen-title {
  font: var(--type-book-title);
  letter-spacing: -0.005em;
}
.prop-value,
.link-value {
  display: flex;
  min-width: 0;
}
.prop-value {
  flex-direction: column;
}
.prop-value small {
  margin-bottom: 4px;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.link-value {
  align-items: flex-start;
  gap: 8px;
}
.link-value > :deep(.inline-value) {
  flex: 1;
}
.remove {
  display: grid;
  place-items: center;
  flex: none;
  width: 28px;
  height: 28px;
  margin-top: 2px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  background: none;
  color: var(--ink-faint);
  cursor: pointer;
}
.remove:hover {
  background: var(--hover);
  color: var(--ink);
}
.draft .kind {
  align-self: start;
  color: var(--ink-muted);
}
.group {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.group .t-section-title {
  margin: 0;
}
.group-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 4px;
}
.group > :deep(.inline-value.prose) {
  display: flex;
}
.also {
  margin-top: 8px;
}
.hint {
  margin: 0 0 6px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.rows {
  margin: 0;
  padding: 0;
  list-style: none;
}
.row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 0;
}
.row .what {
  flex: 1;
  min-width: 0;
}
.row b {
  display: block;
  font: var(--type-card-title);
  font-size: 15px;
}
.none {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.error {
  color: var(--danger);
}
.foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 16px;
}

.action.primary {
  border-color: var(--ink);
  background: var(--ink);
  color: var(--on-ink);
}
.action:disabled {
  opacity: 0.5;
}
@media (max-width: 720px) {
  .list {
    flex-basis: 100%;
  }
}
.row > div:first-child > b {
  display: inline;
  min-height: 0;
}
.row > div:first-child > b::after {
  content: none;
}
</style>
<style scoped src="../base/details.css"></style>
