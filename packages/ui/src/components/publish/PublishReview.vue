<script setup lang="ts">
import { langOf } from '@shiro/core'
import { Plus } from 'lucide-vue-next'
import ShiroSelect from '../base/ShiroSelect.vue'
import ReaderCopy from './ReaderCopy.vue'
import {
  agreementTemplate,
  authorOf,
  readPublish,
  REVIEW_AGREEMENT_MAX,
  REVIEW_IMAGE_MAX_BYTES,
  reviewableChapters,
  reviewChapters,
  reviewImages,
  sha256,
  REVIEW_QUESTION_MAX,
  COPY_PER_READER,
  checkCopyFile,
  type CopyFileKind,
  type ReviewAccess,
  type ReviewGets,
  type ReviewKind,
  type ReviewPenName,
} from '@shiro/core'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useBackend } from '../../backend/types'
import { screenImage } from '../../composables/useManuscriptImages'
import { useAiStore } from '../../stores/ai'
import { useAppStoreStore } from '../../stores/appStore'
import { useCommentsStore } from '../../stores/comments'
import { useEncryptionStore } from '../../stores/encryption'
import { usePublishStore } from '../../stores/publish'
import { useWorkspaceStore } from '../../stores/workspace'

// Publish › Readers (spec 6.23, docs/reader-delivery steps 2 and 3), one page per job:
// - Feedback: a copy for review or a beta read, with what readers get (the whole book, up to a
//   chapter, in parts, or chosen chapters), who may comment, an optional password and expiry, and
//   questions at the end of chapters. Readers read in the browser with no account; their comments
//   come back to the Shiro panel, on the passage.
// - Copies to give: the finished book to download or send to a Kindle, with limits.
// The page opens on what is out with readers; the form opens from its New button, or straight
// away while nothing is out. Without a paid Cloud plan it shows a faded sample under one card.
const props = defineProps<{ mode: 'feedback' | 'copies' }>()
const giving = props.mode === 'copies'
const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const workspace = useWorkspaceStore()
const ai = useAiStore()
const comments = useCommentsStore()
const cloud = useBackend().cloud ?? null

const chapters = computed(() => {
  void workspace.version
  return workspace.vault ? reviewableChapters(workspace.vault) : []
})
const picked = ref<string[]>([])
const kind = ref<ReviewKind>(giving ? 'copy' : 'review')
const pub = usePublishStore()
// A copy to give (step 3): its files, the note on its download page, and its limits.
const buildEpub = ref(true)
const readable = ref(false)
const note = ref('')
const signups = ref(false)
const perReader = ref(COPY_PER_READER)
const maxDownloads = ref<number | null>(null)
const added = ref<Partial<Record<CopyFileKind, { name: string; data: Uint8Array }>>>({})
const fileError = ref(false)
async function addFile(e: Event) {
  const input = e.target as HTMLInputElement
  const f = input.files?.[0]
  input.value = ''
  if (!f) return
  const k: CopyFileKind = /\.pdf$/i.test(f.name) ? 'pdf' : 'epub'
  const data = new Uint8Array(await f.arrayBuffer())
  fileError.value = !checkCopyFile(k, data)
  if (fileError.value) return
  added.value = { ...added.value, [k]: { name: f.name, data } }
  if (k === 'epub') buildEpub.value = false
}
/** The book's store links name only Kindle: it may be in KDP Select. */
const kindleOnly = computed(() => {
  void workspace.version
  const v = workspace.vault
  const stores = v ? (readPublish(v.project).stores ?? {}) : {}
  const named = Object.entries(stores)
    .filter(([, u]) => !!u)
    .map(([k]) => k)
  return named.length > 0 && named.every((k) => k === 'kindle')
})
const select = ref<'unsure' | 'yes' | 'no'>('unsure')
/** A book in KDP Select can't be given: Feedback opens on a review of its first chapters. */
function sample() {
  if (giving) {
    void router.replace({ query: { ...route.query, section: 'feedback', sample: '1' } })
    return
  }
  kind.value = 'review'
  gets.value = 'upto'
  upTo.value = Math.min(2, Math.max(0, chapters.value.length - 1))
}
/** What readers get; `chosen` sends the chapters ticked, as review links always have. */
const gets = ref<ReviewGets | 'chosen'>(giving ? 'whole' : 'chosen')
const upTo = ref(0)
const startWith = ref(1)
const nextOn = ref('')
const nextUpTo = ref(2)
const questions = ref<Record<string, string>>({})
/** The chapters this copy holds, in book order. */
const sent = computed(() => {
  const all = chapters.value.map((c) => c.id)
  if (gets.value === 'chosen') return all.filter((id) => picked.value.includes(id))
  if (gets.value === 'upto') return all.slice(0, upTo.value + 1)
  return all
})
watch(kind, (k) => {
  if (k === 'beta' && gets.value === 'chosen') gets.value = 'whole'
  if (k === 'copy') {
    gets.value = 'whole'
    access.value = 'view'
  }
})
watch(
  chapters,
  (cs) => {
    const ids = new Set(cs.map((c) => c.id))
    picked.value = picked.value.filter((id) => ids.has(id))
    if (!picked.value.length && cs[0]) picked.value = [cs[0].id]
  },
  { immediate: true },
)
/** Who the page says wrote it (docs/pen-names), and what its About the author holds. */
const who = computed(() => {
  void workspace.version
  const v = workspace.vault
  return v ? authorOf(readPublish(v.project), v.project.language) : null
})
const about = ref(true)
const aboutHolds = computed(() => {
  const a = who.value
  if (!a) return ''
  const parts: string[] = []
  if (a.bio) parts.push(t('publish.review.holdsBio'))
  if (a.photo) parts.push(t('publish.review.holdsPhoto'))
  if (a.newsletter) parts.push(t('publish.review.holdsNewsletter'))
  if (a.links.length)
    parts.push(t('publish.review.holdsLinks', { n: a.links.length }, a.links.length))
  return parts.join(', ')
})
const access = ref<ReviewAccess>(giving ? 'view' : 'comment')
/** Terms readers accept before the first page (an NDA): Shiro's plain-words start, to change. */
const askTerms = ref(false)
const termsText = ref('')
watch(askTerms, (on) => {
  const v = workspace.vault
  if (!on || termsText.value.trim() || !v) return
  const lang = langOf(v.project.language)
  termsText.value = agreementTemplate(lang, v.project.title, who.value?.name ?? '')
})
const password = ref('')
const expires = ref<'never' | '7' | '30'>('never')
const state = ref<'idle' | 'busy' | 'failed' | 'tooLarge'>('idle')
const made = ref<string | null>(null)
const copied = ref<string | null>(null)

/** What this page has out with readers: copies here, reviews and beta reads on Feedback. */
const links = computed(() => comments.links.filter((l) => (l.kind === 'copy') === giving))
void comments.pull(true)
/** The form, opened by New; it shows by itself while nothing is out. */
const adding = ref(false)
const showForm = computed(() => adding.value || !links.value.length)
if (!giving && route.query.sample) {
  sample()
  adding.value = true
  const query = { ...route.query }
  delete query.sample
  void router.replace({ query })
}

async function create() {
  const v = workspace.vault
  const project = workspace.currentId
  if (!cloud || !v || !project) return
  if (!giving && !sent.value.length) return
  if (giving && !buildEpub.value && !added.value.epub && !added.value.pdf && !readable.value) return
  // What goes to readers is readable on Shiro Cloud: an encrypted book says so once first.
  if (!(await useEncryptionStore().mayShare())) return
  state.value = 'busy'
  made.value = null
  try {
    // Images go up once the link exists, a lighter copy of each, named by its hash.
    const { chapters: shared, images } =
      giving && !readable.value
        ? { chapters: [], images: new Map<string, Uint8Array>() }
        : await reviewImages(await reviewChapters(v, sent.value), v.fs, screenImage)
    // A copy's cover, a lighter copy of the one set in Details.
    let cover: { hash: string; data: Uint8Array } | null = null
    const coverPath = giving ? readPublish(v.project).cover : undefined
    if (coverPath)
      try {
        const data = await screenImage(await v.fs.readBytes(coverPath), 800)
        if (data.length <= REVIEW_IMAGE_MAX_BYTES) cover = { hash: await sha256(data), data }
      } catch {
        cover = null
      }
    // The files, built or read before anything is sent.
    const files: [CopyFileKind, Uint8Array][] = []
    if (giving) {
      if (added.value.epub) files.push(['epub', added.value.epub.data])
      else if (buildEpub.value) {
        const built = await pub.ebook(t('publish.snapshot'))
        if (built) files.push(['epub', built.data])
      }
      if (added.value.pdf) files.push(['pdf', added.value.pdf.data])
    }
    const a = who.value
    // The pen name's photo, a lighter copy, sent like the chapters' images.
    let photo: { hash: string; data: Uint8Array } | null = null
    if (a?.photo && about.value) {
      try {
        const data = await screenImage(await v.fs.readBytes(a.photo.path), 800)
        if (data.length <= REVIEW_IMAGE_MAX_BYTES) photo = { hash: await sha256(data), data }
      } catch {
        photo = null
      }
    }
    const penName: ReviewPenName | undefined =
      a?.name && a.penName
        ? {
            id: a.penName,
            name: a.name,
            ...(a.bio ? { bio: a.bio } : {}),
            ...(a.newsletter ? { newsletter: a.newsletter } : {}),
            links: a.links,
            ...(photo ? { photo: photo.hash } : {}),
          }
        : undefined
    const parts = gets.value === 'parts'
    const asked = sent.value
      .filter((id) => questions.value[id]?.trim())
      .map((id) => ({ chapter: id, text: questions.value[id]!.trim() }))
    const link = await cloud.api.createReview({
      kind: kind.value,
      gets: gets.value === 'chosen' ? 'whole' : gets.value,
      ...(parts ? { released: startWith.value } : {}),
      ...(parts && nextOn.value
        ? {
            schedule: [
              { at: new Date(`${nextOn.value}T09:00:00`).toISOString(), upTo: nextUpTo.value },
            ],
          }
        : {}),
      ...(asked.length && !giving ? { questions: asked } : {}),
      ...(askTerms.value && termsText.value.trim() ? { agreement: termsText.value.trim() } : {}),
      ...(giving
        ? {
            note: note.value.trim(),
            signups: !!penName && signups.value,
            perReader: perReader.value,
            maxDownloads: maxDownloads.value || null,
            ...(cover ? { cover: cover.hash } : {}),
          }
        : {}),
      project,
      title: v.project.title,
      ...(penName ? { penName } : {}),
      about: !!penName && about.value,
      language: v.project.language,
      access: access.value,
      ...(password.value ? { password: password.value } : {}),
      expiresAt:
        expires.value === 'never'
          ? null
          : new Date(Date.now() + Number(expires.value) * 86_400_000).toISOString(),
      chapters: shared,
    })
    let done = link
    for (const [k, data] of files) done = await cloud.api.putReviewFile(link.id, k, data)
    comments.linkCreated(done)
    for (const [hash, data] of images) await cloud.api.putReviewImage(link.id, hash, data)
    if (cover) await cloud.api.putReviewImage(link.id, cover.hash, cover.data)
    if (photo && penName && about.value)
      await cloud.api.putReviewImage(link.id, photo.hash, photo.data)
    made.value = link.url
    password.value = ''
    questions.value = {}
    askTerms.value = false
    termsText.value = ''
    added.value = {}
    note.value = ''
    state.value = 'idle'
    adding.value = false
    await copy(link.url)
  } catch (e) {
    state.value = (e as { status?: number }).status === 413 ? 'tooLarge' : 'failed'
  }
}
async function copy(url: string) {
  try {
    await navigator.clipboard.writeText(url)
    copied.value = url
  } catch {
    copied.value = null
  }
}
/** A phone app from a store that sells no plan says nothing of one (stores/appStore). */
const shop = useAppStoreStore()
function plans() {
  void router.push({ name: 'settings', params: { section: 'plan' } })
}
</script>

<template>
  <section class="pub" :aria-label="t(`publish.sections.${mode}`)">
    <p class="lede">{{ t(`publish.readers.${mode}.lede`) }}</p>
    <div v-if="!ai.hasCloud" class="shiro-islands" data-testid="readers-needs-plan">
      <div class="plan-card">
        <div class="what">
          <b>{{ t(shop.offersPlans ? 'publish.readers.needsPlan' : 'credit.store.notTitle') }}</b>
          <small>{{ t(`publish.readers.${mode}.needsPlanHint`) }}</small>
        </div>
        <button v-if="shop.offersPlans" type="button" class="shiro-button" @click="plans">
          {{ t('publish.review.seePlans') }}
        </button>
      </div>
      <!-- What readers would give back, faded: a sample, not the writer's own readers. -->
      <section class="shiro-island sample" aria-hidden="true" inert>
        <h3 class="t-section-title">{{ t('publish.readers.sampleTitle') }}</h3>
        <div v-for="n in giving ? 1 : 2" :key="n" class="sample-card">
          <div class="sample-top">
            <b>{{ t(`publish.readers.sample.${mode}${n}.title`) }}</b>
            <small>{{ t(`publish.readers.sample.${mode}${n}.line`) }}</small>
          </div>
          <div v-if="n === 1" class="sample-bar">
            <span v-for="c in 12" :key="c" :class="{ on: c <= 8 }" />
          </div>
          <small>{{ t(`publish.readers.sample.${mode}${n}.meta`) }}</small>
        </div>
      </section>
    </div>

    <div v-else class="shiro-islands">
      <div v-if="links.length && !adding" class="new-row">
        <button
          type="button"
          class="shiro-button primary"
          :data-testid="`readers-new-${mode}`"
          @click="adding = true"
        >
          <Plus :size="16" :stroke-width="1.8" aria-hidden="true" />
          {{ t(`publish.readers.${mode}.new`) }}
        </button>
        <span v-if="made" class="made" role="status">
          {{ copied === made ? t('publish.review.copiedNew') : t('publish.review.made') }}
          <code>{{ made }}</code>
        </span>
      </div>
      <form v-if="showForm" class="share shiro-islands" @submit.prevent="create">
        <section class="shiro-island">
          <h3 class="t-section-title">
            {{ giving ? t('publish.review.kinds.copy') : t('publish.review.kind') }}
          </h3>
          <div
            v-if="!giving"
            class="shiro-segmented"
            role="radiogroup"
            :aria-label="t('publish.review.kind')"
          >
            <button
              v-for="k in ['review', 'beta'] as const"
              :key="k"
              type="button"
              role="radio"
              :aria-checked="kind === k"
              :class="{ on: kind === k }"
              :data-testid="`review-kind-${k}`"
              @click="kind = k"
            >
              {{ t(`publish.review.kinds.${k}`) }}
            </button>
          </div>
          <p class="shiro-island-hint">{{ t(`publish.review.kindHints.${kind}`) }}</p>
          <div v-if="kind === 'copy' && kindleOnly" class="kdp" data-testid="review-kdp">
            <b>{{ t('publish.review.kdpAsk') }}</b>
            <div class="shiro-segmented" role="radiogroup" :aria-label="t('publish.review.kdpAsk')">
              <button
                v-for="o in ['yes', 'no'] as const"
                :key="o"
                type="button"
                role="radio"
                :aria-checked="select === o"
                :class="{ on: select === o }"
                @click="select = o"
              >
                {{ t(`publish.review.kdp.${o}`) }}
              </button>
            </div>
            <template v-if="select === 'yes'">
              <p class="warn" role="alert">{{ t('publish.review.kdpWarn') }}</p>
              <button type="button" class="shiro-button" @click="sample">
                {{ t('publish.review.kdpSample') }}
              </button>
            </template>
          </div>
        </section>

        <section v-if="kind === 'copy'" class="shiro-island" data-testid="review-files">
          <h3 class="t-section-title">{{ t('publish.review.files') }}</h3>
          <label class="check">
            <input v-model="buildEpub" type="checkbox" :disabled="!!added.epub" />
            {{ t('publish.review.buildEpub') }}
          </label>
          <label class="check">
            <input v-model="readable" type="checkbox" />
            {{ t('publish.review.readable') }}
          </label>
          <ul v-if="added.epub || added.pdf" class="added">
            <li v-for="(f, k) in added" :key="k">
              {{ f!.name }}
              <button type="button" class="shiro-button" @click="delete added[k]">
                {{ t('publish.review.removeFile') }}
              </button>
            </li>
          </ul>
          <label class="shiro-button add">
            {{ t('publish.review.addFile') }}
            <input type="file" accept=".epub,.pdf" hidden @change="addFile" />
          </label>
          <p v-if="fileError" class="error" role="alert">{{ t('publish.review.fileBad') }}</p>
          <p class="shiro-island-hint">{{ t('publish.review.filesHint') }}</p>
          <label class="field">
            {{ t('publish.review.note') }}
            <textarea
              v-model="note"
              maxlength="1000"
              :placeholder="t('publish.review.notePlaceholder')"
            />
          </label>
          <label class="check">
            <input v-model="signups" type="checkbox" :disabled="!who?.name" />
            {{ t('publish.review.signups') }}
          </label>
          <div class="grid">
            <label class="field">
              {{ t('publish.review.perReader') }}
              <input v-model.number="perReader" type="number" min="1" max="100" />
            </label>
            <label class="field">
              {{ t('publish.review.maxDownloads') }}
              <input
                v-model.number="maxDownloads"
                type="number"
                min="1"
                :placeholder="t('publish.review.noLimit')"
              />
            </label>
          </div>
        </section>

        <section v-if="kind !== 'copy'" class="shiro-island">
          <h3 class="t-section-title">{{ t('publish.review.gets') }}</h3>
          <p v-if="!chapters.length" class="shiro-island-hint">
            {{ t('publish.review.noChapters') }}
          </p>
          <div class="shiro-segmented" role="radiogroup" :aria-label="t('publish.review.gets')">
            <button
              v-for="g in ['whole', 'upto', 'parts', 'chosen'] as const"
              :key="g"
              type="button"
              role="radio"
              :aria-checked="gets === g"
              :class="{ on: gets === g }"
              :data-testid="`review-gets-${g}`"
              @click="gets = g"
            >
              {{ t(`publish.review.getsKinds.${g}`) }}
            </button>
          </div>
          <p class="shiro-island-hint">{{ t(`publish.review.getsHints.${gets}`) }}</p>
          <label v-if="gets === 'upto'" class="field">
            {{ t('publish.review.lastChapter') }}
            <ShiroSelect v-model.number="upTo" name="upto">
              <option v-for="(c, i) in chapters" :key="c.id" :value="i">
                {{ t('publish.review.upToChapter', { n: i + 1, title: c.title }) }}
              </option>
            </ShiroSelect>
          </label>
          <div v-if="gets === 'parts'" class="grid options">
            <label class="field">
              {{ t('publish.review.startWith') }}
              <ShiroSelect v-model.number="startWith" name="start">
                <option v-for="(c, i) in chapters" :key="c.id" :value="i + 1">
                  {{ t('publish.review.upToChapter', { n: i + 1, title: c.title }) }}
                </option>
              </ShiroSelect>
            </label>
            <label class="field">
              {{ t('publish.review.nextOn') }}
              <input v-model="nextOn" type="date" name="next" />
            </label>
            <label v-if="nextOn" class="field wide">
              {{ t('publish.review.nextUpTo') }}
              <ShiroSelect v-model.number="nextUpTo" name="nextUpTo">
                <option
                  v-for="(c, i) in chapters.slice(startWith)"
                  :key="c.id"
                  :value="i + startWith + 1"
                >
                  {{ t('publish.review.upToChapter', { n: i + startWith + 1, title: c.title }) }}
                </option>
              </ShiroSelect>
            </label>
          </div>
          <ul v-if="gets === 'chosen'" class="chapters">
            <li v-for="c in chapters" :key="c.id">
              <label>
                <input v-model="picked" type="checkbox" :value="c.id" />
                {{ c.title || t('write.untitled') }}
              </label>
            </li>
          </ul>
        </section>

        <section v-if="kind === 'beta' && access === 'comment'" class="shiro-island">
          <h3 class="t-section-title">{{ t('publish.review.questions') }}</h3>
          <p class="shiro-island-hint">{{ t('publish.review.questionsHint') }}</p>
          <label v-for="c in chapters.filter((x) => sent.includes(x.id))" :key="c.id" class="field">
            {{ c.title || t('write.untitled') }}
            <input
              v-model="questions[c.id]"
              type="text"
              :maxlength="REVIEW_QUESTION_MAX"
              :placeholder="t('publish.review.questionPlaceholder')"
            />
          </label>
        </section>

        <section class="shiro-island">
          <h3 class="t-section-title">{{ t('publish.review.access') }}</h3>
          <div
            v-if="kind !== 'copy'"
            class="shiro-segmented"
            role="radiogroup"
            :aria-label="t('publish.review.access')"
          >
            <button
              v-for="a in ['comment', 'view'] as const"
              :key="a"
              type="button"
              role="radio"
              :aria-checked="access === a"
              :class="{ on: access === a }"
              @click="access = a"
            >
              {{ t(`publish.review.accessKinds.${a}`) }}
            </button>
          </div>

          <div class="grid options">
            <label class="field">
              {{ t('publish.review.password') }}
              <input v-model="password" type="text" name="password" autocomplete="off" />
            </label>
            <label class="field">
              {{ t('publish.review.expires') }}
              <ShiroSelect v-model="expires" name="expires">
                <option value="never">{{ t('publish.review.never') }}</option>
                <option value="7">{{ t('publish.review.days', { n: 7 }) }}</option>
                <option value="30">{{ t('publish.review.days', { n: 30 }) }}</option>
              </ShiroSelect>
            </label>
          </div>
          <label class="check">
            <input v-model="askTerms" type="checkbox" data-testid="review-ask-terms" />
            {{ t('publish.review.termsCreate') }}
          </label>
          <template v-if="askTerms">
            <label class="field">
              {{ t('publish.review.termsLabel') }}
              <textarea v-model="termsText" rows="10" :maxlength="REVIEW_AGREEMENT_MAX" />
            </label>
            <p class="shiro-island-hint">{{ t('publish.review.termsHint') }}</p>
          </template>
        </section>

        <section
          class="readers shiro-island"
          :aria-label="t('publish.review.readersSee')"
          data-testid="readers-see"
        >
          <h3 class="t-section-title">{{ t('publish.review.readersSee') }}</h3>
          <div class="sees">
            <div class="page-head">
              <b class="serif">{{ workspace.vault?.project.title }}</b>
              <span v-if="who?.name" class="serif">{{
                t('publish.review.by', { name: who.name })
              }}</span>
              <span v-else class="none">{{ t('publish.review.noPen') }}</span>
            </div>
            <div class="about">
              <div class="row">
                <div class="what">
                  <b>{{ t('publish.review.aboutEnd') }}</b>
                  <small>{{ aboutHolds || t('publish.review.aboutEmpty') }}</small>
                </div>
                <button
                  type="button"
                  role="switch"
                  class="switch"
                  :aria-checked="!!who?.name && about"
                  :disabled="!who?.name"
                  :aria-label="t('publish.review.aboutEnd')"
                  data-testid="review-about"
                  @click="about = !about"
                />
              </div>
              <small>{{ t('publish.review.private') }}</small>
            </div>
          </div>
        </section>
        <div class="go">
          <button
            type="submit"
            class="shiro-button primary"
            :disabled="state === 'busy' || (kind !== 'copy' && !sent.length)"
          >
            {{ state === 'busy' ? t('publish.review.creating') : t('publish.review.create') }}
          </button>
          <button v-if="links.length" type="button" class="shiro-button" @click="adding = false">
            {{ t('scene.cancel') }}
          </button>
          <span v-if="made && !links.length" class="made" role="status">
            {{ copied === made ? t('publish.review.copiedNew') : t('publish.review.made') }}
            <code>{{ made }}</code>
          </span>
          <span v-else-if="state === 'failed' || state === 'tooLarge'" class="error" role="alert">
            {{ t(`publish.review.${state}`) }}
          </span>
        </div>
      </form>

      <section v-if="links.length" class="shiro-island">
        <h3 class="t-section-title">{{ t(`publish.readers.${mode}.out`) }}</h3>
        <ReaderCopy v-for="l in links" :key="l.id" :link="l" />
      </section>
    </div>
  </section>
</template>

<style scoped src="./publish.css"></style>
<style scoped>
.new-row {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.new-row .shiro-button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.plan-card {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 14px 16px;
  border-radius: var(--radius-md);
  background: var(--ai-soft);
}
.plan-card .what {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.plan-card b {
  font: var(--type-ui-body-strong);
}
.plan-card small {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.sample {
  opacity: 0.5;
  user-select: none;
}
.sample-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
}
.sample-top {
  display: flex;
  gap: 8px;
  align-items: baseline;
  flex-wrap: wrap;
}
.sample-card b {
  font: var(--type-ui-body-strong);
}
.sample-card small {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.sample-bar {
  display: flex;
  gap: 2px;
}
.sample-bar span {
  flex: 1;
  height: 6px;
  border-radius: 2px;
  background: var(--line-strong);
}
.sample-bar span.on {
  background: var(--ink-muted);
}
.sees {
  display: flex;
  gap: 20px;
  flex-wrap: wrap;
  padding-bottom: 6px;
}
.page-head {
  flex: 1 1 200px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.page-head b {
  font: var(--type-card-title);
  font-size: 22px;
  line-height: 28px;
}
.page-head .serif {
  font-family: var(--font-serif);
}
.page-head span {
  color: var(--ink-muted);
}
.page-head .none {
  font: var(--type-ui-body);
}
.about {
  flex: 1 1 260px;
  min-width: 0;
}
.about .row {
  padding-top: 0;
}
.about > small {
  display: block;
  margin-top: 8px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.chapters {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px 20px;
}
.chapters label {
  display: flex;
  align-items: center;
  gap: 8px;
  font: var(--type-ui-body);
  color: var(--ink);
}
.options {
  margin-top: 16px;
}
.kdp {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  margin-top: 12px;
}
.kdp b {
  font: var(--type-ui-body-strong);
}
.warn {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--danger);
}
.check {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
  font: var(--type-ui-body);
  color: var(--ink);
}
.added {
  margin: 0 0 8px;
  padding: 0;
  list-style: none;
  font: var(--type-ui-body);
}
.added li {
  display: flex;
  align-items: center;
  gap: 10px;
}
.add {
  display: inline-flex;
  align-items: center;
  margin: 4px 0 8px;
  cursor: pointer;
}
.go {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 6px;
}
.made,
.error {
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.made code {
  font: var(--type-mono-count);
  color: var(--ink);
  word-break: break-all;
}
.error {
  color: var(--danger);
}
</style>
