<script setup lang="ts">
import type { TemplateSharePreview } from '@shiro/core'
import type { TemplateClash, TemplateShareProblem } from '@shiro/sdk'
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { shareLines, subtemplateLines } from '../../extras/catalogue'
import { useNoticesStore } from '../../stores/notices'
import { useTemplateSharesStore } from '../../stores/templateShares'
import { useTemplateLibrary, type ImportResult } from './templateLibrary'

// A template shared by link (docs/templates/README.md, “Sharing by link”), opened from its page's
// Add to my library (`?template-link=<token>` on any route) or pasted into Import template…: what
// it is, its description and what it brings, then Add to My library, which is an import like any
// other (the same checks, Replace or Keep both on an id the writer has). Signed out, it asks to
// sign in, or gives the file to import. The query parameter is the dialog's state: closing removes
// it.
const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()
const shares = useTemplateSharesStore()
const notices = useNoticesStore()
const library = useTemplateLibrary()

const token = computed(() => {
  const v = route.query['template-link']
  return typeof v === 'string' && v ? v : null
})
/** Gone to sign in: the dialog waits, hidden, and comes back once signed in. */
const away = ref(false)
const open = computed({
  get: () => !!token.value && !away.value,
  set: (v: boolean) => {
    if (!v) close()
  },
})
function close() {
  const query = { ...route.query }
  delete query['template-link']
  away.value = false
  void router.replace({ query })
}

const preview = ref<TemplateSharePreview | null>(null)
const state = ref<'loading' | 'ready' | 'gone' | 'offline'>('loading')
const busy = ref(false)
const problems = ref<TemplateShareProblem[]>([])
const clashes = ref<TemplateClash[]>([])
let resolve: Extract<ImportResult, { clashes: TemplateClash[] }>['resolve'] | null = null

watch(
  token,
  async (tk) => {
    preview.value = null
    problems.value = []
    clashes.value = []
    if (!tk) return
    state.value = 'loading'
    try {
      preview.value = await shares.preview(tk)
      state.value = 'ready'
    } catch (e) {
      state.value = (e as { status?: number }).status === 404 ? 'gone' : 'offline'
    }
  },
  { immediate: true },
)
watch(
  () => shares.signedIn,
  (yes) => {
    if (yes) away.value = false
  },
)

const fr = computed(() => locale.value.startsWith('fr'))
const listing = computed(() => preview.value?.listing ?? null)
const title = computed(() => (fr.value && listing.value?.titleFr) || listing.value?.title || '')
const about = computed(
  () => (fr.value && listing.value?.descriptionFr) || listing.value?.description || '',
)
const kind = computed(() => {
  const c = listing.value?.categories ?? []
  const of = [
    ['template-books', 'book'],
    ['template-chapters', 'chapter'],
    ['template-scenes', 'scene'],
    ['template-entries', 'entry'],
    ['template-notes', 'note'],
  ] as const
  return of.find(([x]) => c.includes(x))?.[1] ?? 'book'
})
const subtemplates = computed(() => subtemplateLines(listing.value?.subtemplates, locale.value))
const brings = computed(() => shareLines(listing.value?.brings, locale.value))

function done(names: string[]) {
  notices.say(
    t('templates.library.imported', { name: names[0] ?? '', n: names.length }, names.length),
  )
  close()
}
async function take() {
  if (!preview.value || busy.value) return
  busy.value = true
  problems.value = []
  try {
    const r = await library.takeShared(preview.value)
    if (r.done) done(r.names)
    else if ('problems' in r) problems.value = r.problems
    else {
      clashes.value = r.clashes
      resolve = r.resolve
    }
  } finally {
    busy.value = false
  }
}
async function keep(how: 'replace' | 'both') {
  if (!resolve || busy.value) return
  busy.value = true
  try {
    done(await resolve(how))
  } finally {
    busy.value = false
  }
}
async function download() {
  if (preview.value) await library.saveShared(preview.value)
}
function signIn() {
  away.value = true
  void router.push({ name: 'settings', params: { section: 'profile' }, query: route.query })
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog" data-testid="template-share-dialog">
        <template v-if="state !== 'ready' || !listing">
          <DialogTitle class="shiro-dialog-title">{{
            state === 'gone' ? t('templates.share.gone') : t('templates.share.opening')
          }}</DialogTitle>
          <DialogDescription v-if="state !== 'loading'" class="shiro-dialog-text">{{
            state === 'gone' ? t('templates.share.goneText') : t('templates.share.offline')
          }}</DialogDescription>
          <div class="shiro-dialog-actions">
            <DialogClose class="shiro-button" type="button">{{
              t('templates.share.close')
            }}</DialogClose>
          </div>
        </template>
        <template v-else-if="clashes.length">
          <DialogTitle class="shiro-dialog-title">{{
            t('templates.library.clashTitle', { name: clashes[0]!.name || clashes[0]!.id })
          }}</DialogTitle>
          <DialogDescription class="shiro-dialog-text">{{
            t('templates.library.clashMessage')
          }}</DialogDescription>
          <div class="shiro-dialog-actions">
            <DialogClose class="shiro-button" type="button">{{
              t('templates.settings.cancel')
            }}</DialogClose>
            <button
              type="button"
              class="shiro-button"
              data-testid="template-share-replace"
              :disabled="busy"
              @click="keep('replace')"
            >
              {{ t('templates.library.replace') }}
            </button>
            <button
              type="button"
              class="shiro-button primary"
              data-testid="template-share-both"
              :disabled="busy"
              @click="keep('both')"
            >
              {{ t('templates.library.keepBoth') }}
            </button>
          </div>
        </template>
        <template v-else>
          <p class="kind">{{ t(`templates.share.kinds.${kind}`) }}</p>
          <DialogTitle class="shiro-dialog-title" data-testid="template-share-title">{{
            title
          }}</DialogTitle>
          <p v-if="listing.author.name" class="by">
            {{ t('templates.share.by', { name: listing.author.name }) }}
          </p>
          <DialogDescription class="shiro-dialog-text">{{ about }}</DialogDescription>
          <dl
            v-if="subtemplates.length || brings.length"
            class="brings"
            data-testid="template-share-brings"
          >
            <template v-for="s in subtemplates" :key="s.list">
              <dt>{{ t(`extras.subtemplates.${s.list}`, s.names.length) }}</dt>
              <dd>{{ s.names.join(', ') }}</dd>
            </template>
            <template v-for="s in brings" :key="s.list">
              <dt>{{ t(`templates.share.lists.${s.list}`) }}</dt>
              <dd>{{ s.names.join(', ') }}</dd>
            </template>
          </dl>
          <div
            v-if="problems.length"
            class="refused"
            role="alert"
            data-testid="template-share-refused"
          >
            <p>{{ t('templates.library.refused') }}</p>
            <ul>
              <li v-for="(p, i) in problems" :key="i">{{ library.problemLine(p) }}</li>
            </ul>
          </div>
          <p class="hint">
            {{ shares.signedIn ? t('templates.share.takeHint') : t('templates.share.signInHint') }}
          </p>
          <div class="shiro-dialog-actions">
            <button type="button" class="shiro-button" @click="download">
              {{ t('templates.share.download') }}
            </button>
            <button
              v-if="shares.signedIn"
              type="button"
              class="shiro-button primary"
              data-testid="template-share-take"
              :disabled="busy"
              @click="take"
            >
              {{ t('templates.share.take') }}
            </button>
            <button
              v-else
              type="button"
              class="shiro-button primary"
              data-testid="template-share-sign-in"
              @click="signIn"
            >
              {{ t('templates.share.signIn') }}
            </button>
          </div>
        </template>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.kind,
.by,
.hint {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.by {
  margin-top: var(--space-1);
}
.hint {
  margin-top: var(--space-3);
}
.brings {
  margin: var(--space-3) 0 0;
  font: var(--type-ui-body);
}
.brings dt {
  margin-top: var(--space-2);
  font-weight: 600;
}
.brings dd {
  margin: 0;
  overflow-wrap: anywhere;
}
.refused {
  margin-top: var(--space-3);
  font: var(--type-ui-body);
  color: var(--danger);
}
.refused p {
  margin: 0;
}
.refused ul {
  margin: var(--space-1) 0 0;
  padding-left: var(--space-4);
  overflow-wrap: anywhere;
}
</style>
