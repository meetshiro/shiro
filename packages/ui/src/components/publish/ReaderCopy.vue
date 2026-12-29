<script setup lang="ts">
import { langOf } from '@shiro/core'
import ShiroSelect from '../base/ShiroSelect.vue'
import BetaRound from './BetaRound.vue'
import {
  agreementTemplate,
  authorOf,
  readerState,
  readPublish,
  REVIEW_AGREEMENT_MAX,
  reviewChapters,
  reviewImages,
  type ReviewLink,
  type ReviewReader,
  type ReviewReaderNew,
} from '@shiro/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'
import { screenImage } from '../../composables/useManuscriptImages'
import { useRelativeTime } from '../../composables/useRelativeTime'
import { useBlocksStore } from '../../stores/blocks'
import { useCommentsStore } from '../../stores/comments'
import { useWorkspaceStore } from '../../stores/workspace'

// One copy in Publish › Readers (docs/reader-delivery, step 2): what readers get, its readers and
// how far each read, the answers to its questions, and the actions Invite readers, Release, Send
// a new version, Copy link and Turn off.
const props = defineProps<{ link: ReviewLink }>()
const { t, d } = useI18n()
const comments = useCommentsStore()
const blocks = useBlocksStore()
const workspace = useWorkspaceStore()
const cloud = useBackend().cloud ?? null
const l = computed(() => props.link)
const when = (iso: string) => d(new Date(iso), 'short')
const ago = useRelativeTime()
const total = computed(() => l.value.chapters.length)
const off = computed(() => !!l.value.revokedAt)

const summary = computed(() =>
  [
    t(`publish.review.kinds.${l.value.kind}`),
    l.value.kind === 'copy'
      ? [
          ...(Object.keys(l.value.files) as string[]).map((k) => k.toUpperCase()),
          ...(total.value ? [t('publish.review.inBrowser')] : []),
        ].join(', ')
      : '',
    l.value.kind === 'copy'
      ? t('publish.review.downloads', { n: l.value.downloads }, l.value.downloads)
      : l.value.gets === 'parts'
        ? t('publish.review.releasedOf', { n: l.value.released, total: total.value })
        : l.value.gets === 'upto'
          ? t('publish.review.upToShort', { title: l.value.chapters.at(-1)?.title ?? '' })
          : t('publish.review.chaptersCount', { n: total.value }, total.value),
    t(`publish.review.accessKinds.${l.value.access}`),
    l.value.protected ? t('publish.review.protected') : '',
    off.value
      ? t('publish.review.off')
      : l.value.expiresAt
        ? t('publish.review.until', { date: when(l.value.expiresAt) })
        : '',
    t('publish.review.comments', { n: l.value.comments }, l.value.comments),
    l.value.updatedAt ? t('publish.review.updatedOn', { date: when(l.value.updatedAt) }) : '',
    l.value.penName?.name ?? t('publish.review.noPenShort'),
  ]
    .filter(Boolean)
    .join(' · '),
)

const open = ref(false)
const readers = ref<ReviewReader[] | null>(null)
const failed = ref(false)
async function toggle() {
  open.value = !open.value
  if (open.value && !readers.value) await loadReaders()
}
async function loadReaders() {
  if (!cloud) return
  failed.value = false
  try {
    readers.value = await cloud.api.reviewReaders(l.value.id)
  } catch {
    failed.value = true
  }
}

// ---------------------------------------------------------------- invite

const inviting = ref(false)
const inviteText = ref('')
const inviteError = ref<string | null>(null)
/** One reader per line: a name, then an email address if they should get it by mail. */
function parse(text: string): ReviewReaderNew[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const email = /[^\s,;<>]+@[^\s,;<>]+/.exec(line)?.[0]
      const name = line
        .replace(email ?? '', '')
        .replace(/[<>,;]/g, ' ')
        .trim()
      return { name: name || (email?.split('@')[0] ?? ''), ...(email ? { email } : {}) }
    })
    .filter((r) => r.name)
}
const busy = ref(false)
async function invite() {
  if (!cloud) return
  const list = parse(inviteText.value)
  if (!list.length) return
  busy.value = true
  inviteError.value = null
  try {
    const made = await cloud.api.inviteReaders(l.value.id, list)
    readers.value = [...(readers.value ?? []), ...made]
    inviteText.value = ''
    inviting.value = false
    comments.linkUpdated({ ...l.value, readers: l.value.readers + made.length })
  } catch (e) {
    inviteError.value =
      (e as { status?: number }).status === 400
        ? t('publish.review.inviteBad')
        : (e as { code?: string }).code === 'blocked'
          ? t('publish.coauthors.errors.blocked')
          : t('publish.review.inviteFailed')
  } finally {
    busy.value = false
  }
}
async function revokeReader(r: ReviewReader) {
  if (!cloud) return
  await cloud.api.revokeReader(l.value.id, r.id).catch(() => undefined)
  await loadReaders()
}
/** A reader is blocked by their address; one who gave none can only be turned off. */
const blockReader = (r: ReviewReader) =>
  blocks.ask({ name: r.name, who: { email: r.email!, name: r.name }, after: loadReaders })
function readUpTo(r: ReviewReader) {
  if (l.value.kind === 'copy')
    return r.downloads
      ? t('publish.review.downloads', { n: r.downloads }, r.downloads)
      : r.invitedAt
        ? t('publish.review.notOpened')
        : t('publish.review.notOpenedLink')
  const s = readerState(r, l.value)
  if (s === 'waiting')
    return r.invitedAt ? t('publish.review.notOpened') : t('publish.review.notOpenedLink')
  const title = l.value.chapters[r.furthest]?.title ?? String(r.furthest + 1)
  return [
    t(`publish.review.states.${s}`, { title }),
    s !== 'finished' && r.seenAt ? t('publish.review.lastRead', { when: ago(r.seenAt) }) : '',
  ]
    .filter(Boolean)
    .join(', ')
}
/** Their signature on the link's terms, when it asks for one. */
function signed(r: ReviewReader) {
  if (!l.value.agreement) return ''
  if (!r.agreed) return t('publish.review.notSigned')
  return r.agreed.current
    ? t('publish.review.signed', { date: when(r.agreed.at) })
    : t('publish.review.signedEarlier')
}

// ---------------------------------------------------------------- terms before reading

const editingTerms = ref(false)
const termsText = ref('')
const termsError = ref(false)
function editTerms() {
  const v = workspace.vault
  const lang = langOf(v?.project.language)
  termsText.value =
    l.value.agreement ??
    agreementTemplate(
      lang,
      l.value.title,
      v ? authorOf(readPublish(v.project), lang).name : (l.value.penName?.name ?? ''),
    )
  editingTerms.value = true
}
async function saveTerms(text: string | null) {
  if (!cloud) return
  termsError.value = false
  try {
    comments.linkUpdated(await cloud.api.updateReview(l.value.id, { agreement: text }))
    editingTerms.value = false
    if (readers.value) await loadReaders()
  } catch {
    termsError.value = true
  }
}

// ---------------------------------------------------------------- release

const releaseTo = ref(Math.min(l.value.released + 1, total.value))
const canRelease = computed(
  () => !off.value && l.value.gets === 'parts' && l.value.released < total.value,
)
async function release() {
  if (!cloud) return
  busy.value = true
  try {
    comments.linkUpdated(await cloud.api.releaseReview(l.value.id, releaseTo.value))
    releaseTo.value = Math.min(l.value.released + 1, total.value)
  } finally {
    busy.value = false
  }
}
const releaseOptions = computed(() =>
  l.value.chapters
    .map((c, i) => ({ n: i + 1, title: c.title }))
    .filter((c) => c.n > l.value.released),
)

// ---------------------------------------------------------------- a new version

const versionState = ref<'idle' | 'busy' | 'done' | 'failed'>('idle')
async function newVersion() {
  const v = workspace.vault
  if (!cloud || !v) return
  versionState.value = 'busy'
  try {
    const { chapters, images } = await reviewImages(
      await reviewChapters(
        v,
        l.value.chapters.map((c) => c.id),
      ),
      v.fs,
      screenImage,
    )
    const next = await cloud.api.replaceReviewChapters(l.value.id, chapters)
    for (const [hash, data] of images) await cloud.api.putReviewImage(l.value.id, hash, data)
    comments.linkUpdated(next)
    versionState.value = 'done'
  } catch {
    versionState.value = 'failed'
  }
}

// ---------------------------------------------------------------- answers and the shared link

const answers = computed(() =>
  l.value.questions.map((q) => ({
    ...q,
    title: l.value.chapters.find((c) => c.id === q.chapter)?.title ?? '',
    answers: comments.list.filter(
      (c) => c.review?.link === l.value.id && c.review.answer === q.chapter,
    ),
  })),
)
async function setOpen(on: boolean) {
  if (!cloud) return
  comments.linkUpdated(await cloud.api.updateReview(l.value.id, { open: on }))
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
</script>

<template>
  <div class="copy" data-testid="review-link">
    <div class="row">
      <div class="what">
        <b>{{ l.kind === 'copy' ? l.title : l.chapters.map((c) => c.title).join(', ') }}</b>
        <small>{{ summary }}</small>
      </div>
      <template v-if="!off">
        <button type="button" class="shiro-button" @click="copy(l.url)">
          {{ copied === l.url ? t('publish.review.copied') : t('publish.review.copy') }}
        </button>
        <button
          type="button"
          class="shiro-button"
          :aria-expanded="open"
          data-testid="review-link-more"
          @click="toggle"
        >
          {{
            open
              ? t('publish.review.less')
              : t('publish.review.readersCount', { n: l.readers }, l.readers)
          }}
        </button>
      </template>
    </div>

    <div v-if="open && !off" class="more">
      <div class="actions">
        <button type="button" class="shiro-button" @click="inviting = !inviting">
          {{ t('publish.review.invite') }}
        </button>
        <span v-if="canRelease" class="release">
          <ShiroSelect v-model.number="releaseTo" :aria-label="t('publish.review.releaseUpTo')">
            <option v-for="o in releaseOptions" :key="o.n" :value="o.n">
              {{ t('publish.review.upToChapter', { n: o.n, title: o.title }) }}
            </option>
          </ShiroSelect>
          <button type="button" class="shiro-button" :disabled="busy" @click="release">
            {{ t('publish.review.release') }}
          </button>
        </span>
        <button
          v-if="total > 0"
          type="button"
          class="shiro-button"
          :disabled="versionState === 'busy' || !workspace.vault"
          @click="newVersion"
        >
          {{
            versionState === 'busy'
              ? t('publish.review.sending')
              : versionState === 'done'
                ? t('publish.review.versionSent')
                : t('publish.review.newVersion')
          }}
        </button>
        <button type="button" class="shiro-button" @click="comments.revoke(l.id)">
          {{ t('publish.review.turnOff') }}
        </button>
      </div>
      <p v-if="versionState === 'failed'" class="error" role="alert">
        {{ t('publish.review.versionFailed') }}
      </p>

      <form v-if="inviting" class="invite" @submit.prevent="invite">
        <label class="field">
          {{ t('publish.review.inviteLabel') }}
          <textarea
            v-model="inviteText"
            rows="4"
            :placeholder="t('publish.review.invitePlaceholder')"
            data-testid="review-invite"
          />
        </label>
        <small>{{ t('publish.review.inviteHint') }}</small>
        <p v-if="inviteError" class="error" role="alert">{{ inviteError }}</p>
        <div>
          <button type="submit" class="shiro-button primary" :disabled="busy || !inviteText.trim()">
            {{ t('publish.review.inviteSend') }}
          </button>
        </div>
      </form>

      <div class="terms" data-testid="review-terms">
        <div class="row">
          <div class="what">
            <b>{{ t('publish.review.terms') }}</b>
            <small>{{
              l.agreement ? t('publish.review.termsOn') : t('publish.review.termsOff')
            }}</small>
          </div>
          <button v-if="!editingTerms" type="button" class="shiro-button" @click="editTerms">
            {{ l.agreement ? t('publish.review.termsEdit') : t('publish.review.termsAdd') }}
          </button>
        </div>
        <form v-if="editingTerms" class="invite" @submit.prevent="saveTerms(termsText)">
          <label class="field">
            {{ t('publish.review.termsLabel') }}
            <textarea
              v-model="termsText"
              rows="10"
              :maxlength="REVIEW_AGREEMENT_MAX"
              data-testid="review-terms-text"
            />
          </label>
          <small>{{ t('publish.review.termsHint') }}</small>
          <p v-if="termsError" class="error" role="alert">{{ t('publish.review.termsFailed') }}</p>
          <div class="actions">
            <button type="submit" class="shiro-button primary" :disabled="!termsText.trim()">
              {{ t('publish.review.termsSave') }}
            </button>
            <button v-if="l.agreement" type="button" class="shiro-button" @click="saveTerms(null)">
              {{ t('publish.review.termsRemove') }}
            </button>
            <button type="button" class="shiro-button" @click="editingTerms = false">
              {{ t('scene.cancel') }}
            </button>
          </div>
        </form>
      </div>

      <label class="check">
        <input type="checkbox" :checked="l.open" @change="setOpen(!l.open)" />
        {{ t('publish.review.openLink') }}
      </label>

      <p v-if="failed" class="error" role="alert">{{ t('publish.review.readersFailed') }}</p>
      <p v-else-if="readers && !readers.length" class="hint">{{ t('publish.review.noReaders') }}</p>
      <ul v-else-if="readers" class="readers">
        <li v-for="r in readers" :key="r.id" class="row" :class="{ gone: !!r.revokedAt }">
          <div class="what">
            <b>{{ r.name }}</b>
            <small>{{
              [
                r.email ?? '',
                r.via === 'link' ? t('publish.review.joined') : '',
                r.revokedAt ? t('publish.review.off') : readUpTo(r),
                t('publish.review.comments', { n: r.comments }, r.comments),
                signed(r),
              ]
                .filter(Boolean)
                .join(' · ')
            }}</small>
          </div>
          <template v-if="!r.revokedAt">
            <button type="button" class="shiro-button" @click="copy(r.url)">
              {{ copied === r.url ? t('publish.review.copied') : t('publish.review.copyTheirs') }}
            </button>
            <button type="button" class="shiro-button" @click="revokeReader(r)">
              {{ t('publish.review.turnOff') }}
            </button>
            <button
              v-if="r.email"
              type="button"
              class="shiro-button"
              :aria-label="t('blocking.blockName', { name: r.name })"
              data-testid="review-reader-block"
              @click="blockReader(r)"
            >
              {{ t('blocking.block') }}
            </button>
          </template>
        </li>
      </ul>

      <BetaRound v-if="readers && l.kind !== 'copy'" :link="l" :readers="readers" />

      <section v-for="q in answers" :key="q.chapter" class="answers">
        <b>{{ q.title }}</b>
        <p class="q">{{ q.text }}</p>
        <p v-if="!q.answers.length" class="hint">{{ t('publish.review.noAnswers') }}</p>
        <blockquote v-for="a in q.answers" :key="a.id">
          {{ a.text }}
          <small>{{ a.author }}</small>
        </blockquote>
      </section>
    </div>
  </div>
</template>

<style scoped src="./publish.css"></style>
<style scoped>
.more {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 4px 0 16px;
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}
.release {
  display: inline-flex;
  gap: 6px;
  align-items: center;
}
.release select {
  height: 32px;
  border: 1px solid var(--field-edge);
  border-radius: var(--radius-md);
  background: var(--lift);
  color: var(--ink);
  font: var(--type-ui-body);
}
.invite {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.invite .field {
  margin-bottom: 0;
}
.invite small,
.hint {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.check {
  display: flex;
  gap: 8px;
  align-items: center;
  font: var(--type-ui-body);
  color: var(--ink);
}
.readers {
  margin: 0;
  padding: 0;
  list-style: none;
}
.readers .gone {
  opacity: 0.55;
}
.answers {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.answers .q {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.answers blockquote {
  margin: 0;
  padding: 8px 12px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  font: var(--type-ui-body);
}
.answers blockquote small {
  display: block;
  color: var(--ink-muted);
}
.error {
  margin: 0;
  color: var(--danger);
  font: var(--type-ui-body);
}
</style>
