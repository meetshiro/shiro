<script setup lang="ts">
import { langOf } from '@shiro/core'
import {
  AUTHOR_PAGE_THEMES,
  CloudError,
  Vault,
  addressFrom,
  addressProblem,
  authorPageFrom,
  authorPageHtml,
  authorPageImages,
  authorPageSwatch,
  cleanAuthorPageChoices,
  defaultAuthorPageChoices,
  hideByDefault,
  orderBooks,
  readPublish,
  sha256,
  type AuthorPage,
  type AuthorPageChoices,
  type AuthorPageNew,
  type AuthorPageSource,
  type AuthorPageTheme,
  type PenName,
  type ProjectSummary,
} from '@shiro/core'
import { computed, inject, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { BackendKey } from '../../backend/types'
import { useAppStoreStore } from '../../stores/appStore'
import { useEncryptionStore } from '../../stores/encryption'
import { usePenNamesStore } from '../../stores/pennames'

// Settings › Pen names › Author page (docs/reader-delivery, step 1): one public page for the pen
// name, at /a/{address} on Shiro Cloud, with its books in reading order and where to get each. Nothing
// leaves this device until the writer presses Publish: the page is a snapshot, sent again on
// Update. The choices are read back from the published page, and kept here while not yet sent.
const props = defineProps<{ penName: PenName; books: ProjectSummary[] }>()
const { t, locale } = useI18n()
const backend = inject(BackendKey, null)
const cloud = backend?.cloud ?? null
const penNames = usePenNamesStore()

const signedIn = computed(() => !!cloud?.signedIn)
const shop = useAppStoreStore()
/** The page comes with a plan, which a store's app that sells none does not name. */
const needsPlan = computed(() =>
  t(shop.offersPlans ? 'settings.penNames.page.plan' : 'settings.penNames.page.planStore'),
)
const free = computed(() => cloud?.state.account?.plan === 'free')

// ---------------------------------------------------------------- the books, read from each project

interface Read {
  source: AuthorPageSource
  cover?: Uint8Array
}
const read = ref<Read[]>([])
const reading = ref(false)
async function readBooks() {
  if (!backend) return
  reading.value = true
  const out: Read[] = []
  for (const b of props.books) {
    const base: AuthorPageSource = {
      id: b.id,
      title: b.title,
      language: b.language,
      ...(b.series ? { series: { name: b.series.name, index: b.series.index } } : {}),
    }
    try {
      const v = await Vault.open(await backend.fs(b.id))
      const pub = readPublish(v.project)
      let cover: Uint8Array | undefined
      if (pub.cover) cover = await v.fs.readBytes(pub.cover).catch(() => undefined)
      out.push({
        source: {
          ...base,
          ...(pub.description ? { description: pub.description } : {}),
          ...(cover ? { cover: await sha256(cover) } : {}),
          stores: Object.fromEntries(Object.entries(pub.stores ?? {}).filter(([, u]) => !!u)),
        },
        ...(cover ? { cover } : {}),
      })
    } catch {
      // A book that cannot be opened shows by its title alone.
      out.push({ source: base })
    }
  }
  read.value = out
  reading.value = false
}

// ---------------------------------------------------------------- the published page and the choices

const published = ref<AuthorPage | null>(null)
const loaded = ref(false)
const failed = ref(false)
const choices = ref<AuthorPageChoices>(defaultAuthorPageChoices(props.penName))
const key = () => `shiro.authorPage.${props.penName.id}`

function fromPublished(p: AuthorPage, sources: AuthorPageSource[]): AuthorPageChoices {
  const shown = new Set(p.books.map((b) => b.id))
  return {
    address: p.address,
    theme: p.theme,
    hidden: sources.filter((s) => !shown.has(s.id)).map((s) => s.id),
    showBio: !!(p.bio.en || p.bio.fr) || !(props.penName.bio.en || props.penName.bio.fr),
    showNewsletter: !!p.newsletter || !props.penName.newsletter,
    showLinks: p.links.length > 0 || !props.penName.links.length,
    showAlsoBy: p.alsoBy.length > 0 || !props.penName.alsoBy.length,
    showSignup: !!p.signups,
  }
}
function draft(): AuthorPageChoices | null {
  try {
    const raw = localStorage.getItem(key())
    return raw ? cleanAuthorPageChoices(JSON.parse(raw), props.penName) : null
  } catch {
    return null
  }
}
function keep() {
  try {
    localStorage.setItem(key(), JSON.stringify(choices.value))
  } catch {
    // The choices stay for this visit.
  }
}

async function load() {
  loaded.value = false
  failed.value = false
  published.value = null
  await readBooks()
  const sources = read.value.map((r) => r.source)
  if (cloud?.signedIn && !free.value)
    try {
      published.value = await cloud.api.authorPage(props.penName.id)
    } catch (e) {
      if (!(e instanceof CloudError && e.status === 404)) failed.value = true
    }
  const kept = draft()
  if (kept) choices.value = kept
  else if (published.value) choices.value = fromPublished(published.value, sources)
  else {
    const c = defaultAuthorPageChoices(props.penName)
    c.hidden = hideByDefault(c, sources)
    choices.value = c
  }
  addressText.value = choices.value.address
  loaded.value = true
}
watch(
  () => [props.penName.id, signedIn.value] as const,
  () => void load(),
  { immediate: true },
)

function choose(patch: Partial<AuthorPageChoices>) {
  choices.value = { ...choices.value, ...patch }
  keep()
}
function toggleBook(id: string) {
  const hidden = choices.value.hidden.includes(id)
    ? choices.value.hidden.filter((h) => h !== id)
    : [...choices.value.hidden, id]
  choose({ hidden })
}

// ---------------------------------------------------------------- the address

const addressText = ref('')
const taken = ref(false)
let checkTimer: ReturnType<typeof setTimeout> | null = null
const addressIssue = computed(() => {
  const p = addressProblem(addressText.value)
  if (p) return t(`settings.penNames.page.address.${p}`)
  if (taken.value) return t('settings.penNames.page.address.taken')
  return null
})
function typeAddress(e: Event) {
  const v = (e.target as HTMLInputElement).value.toLowerCase().replace(/\s+/g, '-')
  addressText.value = v
  taken.value = false
  if (checkTimer) clearTimeout(checkTimer)
  if (addressProblem(v)) return
  choose({ address: v })
  checkTimer = setTimeout(() => void checkAddress(v), 400)
}
async function checkAddress(v: string) {
  if (!cloud?.signedIn || v === published.value?.address) return
  try {
    const r = await cloud.api.authorPageAddress(v, props.penName.id)
    if (addressText.value === v) taken.value = !r.free
  } catch {
    // Checked again on Publish.
  }
}
onBeforeUnmount(() => {
  if (checkTimer) clearTimeout(checkTimer)
})
const publicBase = computed(() => cloud?.api.base.replace(/\/v1\/?$/, '') ?? '')
const pageUrl = computed(
  () => published.value?.url ?? `${publicBase.value}/a/${choices.value.address}`,
)

// ---------------------------------------------------------------- the page and its preview

const page = computed<AuthorPageNew>(() =>
  authorPageFrom(
    props.penName,
    choices.value,
    read.value.map((r) => r.source),
  ),
)
function same(a: AuthorPageNew, b: AuthorPageNew) {
  const strip = (p: AuthorPageNew) => {
    const { address, name, bio, newsletter, links, alsoBy, photo, theme, books } = p
    return JSON.stringify({ address, name, bio, newsletter, links, alsoBy, photo, theme, books })
  }
  return strip(a) === strip(b)
}
const changed = computed(() => !!published.value && !same(page.value, published.value))

// Images in the preview: data URLs from this device, never a request.
const images = ref<Map<string, string>>(new Map())
async function bytesFor(hash: string): Promise<Uint8Array | null> {
  const book = read.value.find((r) => r.source.cover === hash)
  if (book?.cover) return book.cover
  if (props.penName.photo?.hash === hash) return penNames.photoBytes(hash)
  return null
}
function dataUrl(data: Uint8Array): string {
  let s = ''
  for (let i = 0; i < data.length; i += 0x8000)
    s += String.fromCharCode(...data.subarray(i, i + 0x8000))
  const type = data[0] === 0x89 ? 'image/png' : data[0] === 0x52 ? 'image/webp' : 'image/jpeg'
  return `data:${type};base64,${btoa(s)}`
}
watch(
  () => authorPageImages(page.value).join(),
  async () => {
    const next = new Map<string, string>()
    for (const h of authorPageImages(page.value)) {
      const known = images.value.get(h)
      if (known) next.set(h, known)
      else {
        const b = await bytesFor(h)
        if (b) next.set(h, dataUrl(b))
      }
    }
    images.value = next
  },
  { immediate: true },
)
const lang = computed(() => langOf(locale.value))
const preview = computed(() =>
  authorPageHtml(page.value, lang.value, pageUrl.value, (h) => images.value.get(h) ?? ''),
)

// ---------------------------------------------------------------- publish, update, take down

const busy = ref(false)
const problem = ref<string | null>(null)
async function publish() {
  if (!cloud || addressIssue.value) return
  // The page shows each book's title, description and cover to everyone, Shiro Cloud included:
  // an encrypted book joins it only once the writer said so (docs/sync/e2e.md).
  if (!(await useEncryptionStore().mayShareBooks(page.value.books.map((b) => b.id)))) return
  busy.value = true
  problem.value = null
  try {
    let done = await cloud.api.publishAuthorPage(props.penName.id, page.value)
    for (const h of done.missing) {
      const b = await bytesFor(h)
      if (b) await cloud.api.putAuthorPageImage(props.penName.id, h, b)
    }
    if (done.missing.length) done = { ...done, missing: [] }
    published.value = done
    try {
      localStorage.removeItem(key())
    } catch {
      // Nothing kept.
    }
  } catch (e) {
    problem.value =
      e instanceof CloudError && e.status === 409
        ? t('settings.penNames.page.address.taken')
        : e instanceof CloudError && e.status === 402
          ? needsPlan.value
          : t('settings.penNames.page.failed')
    if (e instanceof CloudError && e.status === 409) taken.value = true
  } finally {
    busy.value = false
  }
}
const confirmDown = ref(false)
async function takeDown() {
  if (!cloud || !published.value) return
  if (!confirmDown.value) {
    confirmDown.value = true
    return
  }
  confirmDown.value = false
  busy.value = true
  try {
    await cloud.api.takeDownAuthorPage(props.penName.id)
    published.value = null
  } catch {
    problem.value = t('settings.penNames.page.failed')
  } finally {
    busy.value = false
  }
}
const copied = ref(false)
async function copy() {
  try {
    await navigator.clipboard.writeText(pageUrl.value)
    copied.value = true
    setTimeout(() => (copied.value = false), 1600)
  } catch {
    copied.value = false
  }
}

const ordered = computed(() => orderBooks(read.value.map((r) => r.source)))
function bookLine(b: AuthorPageSource) {
  const parts: string[] = []
  if (b.series)
    parts.push(t('settings.penNames.inSeries', { series: b.series.name, n: b.series.index }))
  const stores = Object.keys(b.stores ?? {}).length
  parts.push(
    stores
      ? t('settings.penNames.page.stores', { n: stores }, stores)
      : t('settings.penNames.page.noStores'),
  )
  if (!b.cover) parts.push(t('settings.penNames.page.noCover'))
  return parts.join(' · ')
}
const themeName = (th: AuthorPageTheme) => t(`settings.penNames.page.themes.${th}`)
const suggested = computed(() => addressFrom(props.penName.name))
</script>

<template>
  <div class="pane page" data-testid="pen-name-page">
    <p class="none">{{ t('settings.penNames.page.intro', { name: penName.name }) }}</p>

    <p v-if="!signedIn" class="none">{{ t('settings.penNames.page.signedOut') }}</p>
    <p v-else-if="free" class="none">{{ needsPlan }}</p>
    <p v-else-if="failed" class="error" role="alert">
      {{ t('settings.penNames.page.loadFailed') }}
    </p>

    <template v-if="loaded && signedIn && !free && !failed">
      <div class="status" :class="{ live: !!published }">
        <span class="dot" aria-hidden="true" />
        <span class="state">
          <b>{{
            published
              ? changed
                ? t('settings.penNames.page.changed')
                : t('settings.penNames.page.live')
              : t('settings.penNames.page.notYet')
          }}</b>
          <a v-if="published" :href="pageUrl" target="_blank" rel="noopener" class="url">{{
            pageUrl
          }}</a>
        </span>
        <button v-if="published" type="button" class="action" @click="copy">
          {{ copied ? t('settings.penNames.copied') : t('settings.penNames.copy') }}
        </button>
        <button
          type="button"
          class="action primary"
          :disabled="busy || !!addressIssue || (!!published && !changed)"
          data-testid="author-page-publish"
          @click="publish"
        >
          {{ published ? t('settings.penNames.page.update') : t('settings.penNames.page.publish') }}
        </button>
      </div>
      <p v-if="problem" class="error" role="alert">{{ problem }}</p>

      <div class="layout">
        <div class="choices">
          <label class="field">
            {{ t('settings.penNames.page.address.label') }}
            <span class="address">
              <span class="prefix">{{ publicBase.replace(/^https?:\/\//, '') }}/a/</span>
              <input
                class="input"
                :value="addressText"
                :placeholder="suggested"
                spellcheck="false"
                autocomplete="off"
                data-testid="author-page-address"
                @input="typeAddress"
              />
            </span>
            <small v-if="addressIssue" class="error">{{ addressIssue }}</small>
            <small v-else>{{ t('settings.penNames.page.address.hint') }}</small>
          </label>

          <fieldset class="field themes">
            <legend>{{ t('settings.penNames.page.theme') }}</legend>
            <div class="swatches">
              <button
                v-for="th in AUTHOR_PAGE_THEMES"
                :key="th"
                type="button"
                class="swatch"
                :style="{
                  background: `linear-gradient(135deg, ${authorPageSwatch(th).paper} 55%, ${authorPageSwatch(th).accent} 55%)`,
                }"
                :aria-pressed="choices.theme === th"
                :title="themeName(th)"
                @click="choose({ theme: th })"
              >
                <span class="sr">{{ themeName(th) }}</span>
              </button>
            </div>
          </fieldset>

          <fieldset class="field">
            <legend>{{ t('settings.penNames.page.shows') }}</legend>
            <label class="check">
              <input
                type="checkbox"
                :checked="choices.showBio"
                @change="choose({ showBio: !choices.showBio })"
              />
              {{ t('settings.penNames.bio') }}
            </label>
            <label class="check">
              <input
                type="checkbox"
                :checked="choices.showNewsletter"
                :disabled="!penName.newsletter"
                @change="choose({ showNewsletter: !choices.showNewsletter })"
              />
              {{ t('settings.penNames.newsletter') }}
            </label>
            <label class="check">
              <input
                type="checkbox"
                :checked="choices.showLinks"
                :disabled="!penName.links.length"
                @change="choose({ showLinks: !choices.showLinks })"
              />
              {{ t('settings.penNames.links') }}
            </label>
            <label class="check">
              <input
                type="checkbox"
                :checked="choices.showAlsoBy"
                :disabled="!penName.alsoBy.length"
                @change="choose({ showAlsoBy: !choices.showAlsoBy })"
              />
              {{ t('settings.penNames.alsoBy') }}
            </label>
          </fieldset>

          <fieldset class="field">
            <legend>{{ t('settings.penNames.page.signup') }}</legend>
            <label class="check">
              <input
                type="checkbox"
                :checked="choices.showSignup"
                data-testid="author-page-signup"
                @change="choose({ showSignup: !choices.showSignup })"
              />
              {{ t('settings.penNames.page.signup') }}
            </label>
            <small>{{ t('settings.penNames.page.signupHint', { name: penName.name }) }}</small>
          </fieldset>

          <fieldset class="field">
            <legend>{{ t('settings.penNames.page.books') }}</legend>
            <p v-if="reading" class="none">{{ t('settings.penNames.page.reading') }}</p>
            <p v-else-if="!ordered.length" class="none">{{ t('settings.penNames.noBooks') }}</p>
            <label
              v-for="b in ordered"
              :key="b.id"
              class="check book"
              data-testid="author-page-book"
            >
              <input
                type="checkbox"
                :checked="!choices.hidden.includes(b.id)"
                @change="toggleBook(b.id)"
              />
              <span>
                <b class="serif">{{ b.title }}</b>
                <small>{{ bookLine(b) }}</small>
              </span>
            </label>
            <small>{{ t('settings.penNames.page.booksHint') }}</small>
          </fieldset>

          <button
            v-if="published"
            type="button"
            class="action danger"
            :disabled="busy"
            data-testid="author-page-down"
            @click="takeDown"
          >
            {{
              confirmDown
                ? t('settings.penNames.page.downConfirm')
                : t('settings.penNames.page.down')
            }}
          </button>
        </div>

        <figure class="preview">
          <figcaption>{{ t('settings.penNames.page.preview') }}</figcaption>
          <iframe
            :srcdoc="preview"
            sandbox=""
            :title="t('settings.penNames.page.preview')"
            data-testid="author-page-preview"
          />
        </figure>
      </div>
    </template>
  </div>
</template>

<style scoped>
.pane {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 16px;
}
.none {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.error {
  margin: 0;
  color: var(--danger);
}
.status {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
}
.dot {
  width: 8px;
  height: 8px;
  flex: none;
  border-radius: 50%;
  background: var(--line-strong);
}
.status.live .dot {
  background: var(--ink);
}
.state {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  font: var(--type-ui-body);
}
.state b {
  font: var(--type-ui-body-strong);
}
.url {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--ink-muted);
}
.layout {
  display: grid;
  grid-template-columns: minmax(260px, 1fr) minmax(280px, 1.2fr);
  gap: 20px;
  align-items: start;
}
.choices {
  display: flex;
  flex-direction: column;
  gap: 18px;
  min-width: 0;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  border: 0;
  font: var(--type-ui-label);
  color: var(--ink-muted);
}
.field legend {
  margin-bottom: 6px;
  padding: 0;
}
.field small {
  font: var(--type-ui-caption, var(--type-ui-label));
  color: var(--ink-muted);
}
.field small.error {
  color: var(--danger);
}
.address {
  display: flex;
  align-items: center;
  border: 1px solid var(--field-edge);
  border-radius: var(--radius-md);
  background: var(--sheet);
}
.prefix {
  padding-left: 10px;
  color: var(--ink-muted);
  font: var(--type-ui-body);
  white-space: nowrap;
}
.address .input {
  flex: 1;
  min-width: 0;
  min-height: 34px;
  padding: 6px 10px 6px 0;
  border: 0;
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body);
}
.address .input:focus {
  outline: none;
}
.address:focus-within {
  outline: 2px solid var(--focus-ring, var(--ink));
  outline-offset: 1px;
}
.swatches {
  display: flex;
  gap: 8px;
}
.swatch {
  width: 28px;
  height: 28px;
  padding: 0;
  border: 1px solid var(--line-control);
  border-radius: 50%;
  cursor: pointer;
}
.swatch[aria-pressed='true'] {
  outline: 2px solid var(--ink);
  outline-offset: 2px;
}
.sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}
.check {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font: var(--type-ui-body);
  color: var(--ink);
}
.check input {
  margin-top: 3px;
}
.check.book span {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.check.book b {
  font: var(--type-card-title);
  font-size: 15px;
}
.check.book small {
  color: var(--ink-muted);
}
.preview {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
  position: sticky;
  top: 0;
}
.preview figcaption {
  font: var(--type-ui-label);
  color: var(--ink-muted);
}
.preview iframe {
  width: 100%;
  height: 560px;
  border: 1px solid var(--line-control);
  border-radius: var(--radius-card);
  background: var(--sheet);
}
.action.primary {
  border-color: var(--ink);
  background: var(--ink);
  color: var(--on-ink);
}
.action.danger {
  align-self: flex-start;
  color: var(--danger);
}
.action:disabled {
  opacity: 0.5;
}
@media (max-width: 860px) {
  .layout {
    grid-template-columns: 1fr;
  }
  .preview {
    position: static;
  }
}
</style>
