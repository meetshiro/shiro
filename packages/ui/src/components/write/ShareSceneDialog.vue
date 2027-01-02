<script setup lang="ts">
import type { ReviewAccess } from '@shiro/core'
import { ChevronRight, Copy, Share } from 'lucide-vue-next'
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
import { useRouter } from 'vue-router'
import { useAiStore } from '../../stores/ai'
import { useAppStoreStore } from '../../stores/appStore'
import { useShareSceneStore, type ShareEnds } from '../../stores/shareScene'
import { useWorkspaceStore } from '../../stores/workspace'
import ShiroSelect from '../base/ShiroSelect.vue'

// Share this scene (stores/shareScene): one scene as a review link. Readers can comment by default;
// a password and an end wait under More options. Once made, the link is copied, and a phone offers
// its share sheet. Without a paid Cloud plan it says so and points to the plans. Mounted once, by
// the scene menu's host.
const { t } = useI18n()
const router = useRouter()
const share = useShareSceneStore()
const ai = useAiStore()
const shop = useAppStoreStore()
const workspace = useWorkspaceStore()

const open = computed({
  get: () => share.asking !== null,
  set: (o) => {
    if (!o) share.asking = null
  },
})
const scene = ref<{ id: string; title: string } | null>(null)
const access = ref<ReviewAccess>('comment')
const password = ref('')
const ends = ref<ShareEnds>('never')
const more = ref(false)
const state = ref<'idle' | 'busy' | 'failed' | 'tooLarge'>('idle')
const url = ref<string | null>(null)
const copied = ref(false)
watch(
  () => share.asking,
  (a) => {
    if (!a) return
    scene.value = a
    access.value = 'comment'
    password.value = ''
    ends.value = 'never'
    more.value = false
    state.value = 'idle'
    url.value = null
    copied.value = false
  },
)

/** A phone or tablet hands the link to its share sheet; a computer copies it. */
const sheet =
  typeof navigator !== 'undefined' &&
  typeof navigator.share === 'function' &&
  typeof matchMedia === 'function' &&
  matchMedia('(pointer: coarse)').matches

async function create() {
  const s = scene.value
  if (!s || state.value === 'busy') return
  state.value = 'busy'
  try {
    const link = await share.create(s.id, {
      access: access.value,
      password: password.value,
      ends: ends.value,
    })
    state.value = 'idle'
    if (!link) return
    url.value = link.url
    if (!sheet) await copy()
  } catch (e) {
    state.value = (e as { status?: number }).status === 413 ? 'tooLarge' : 'failed'
  }
}
async function copy() {
  if (!url.value) return
  try {
    await navigator.clipboard.writeText(url.value)
    copied.value = true
  } catch {
    copied.value = false
  }
}
async function shareSheet() {
  if (!url.value || !scene.value) return
  try {
    await navigator.share({ title: scene.value.title, url: url.value })
  } catch {
    // Closed without sharing: the link stays on screen to copy.
  }
}
/** Publish › Readers › Feedback, where the link is listed with the others. */
function manage() {
  go({
    name: 'lens',
    params: { projectId: workspace.currentId, lens: 'publish' },
    query: { section: 'feedback' },
  })
}
function go(to: Parameters<typeof router.push>[0]) {
  open.value = false
  void router.push(to)
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog share-scene" data-testid="share-scene">
        <DialogTitle class="shiro-dialog-title">{{
          t('shareScene.title', { title: scene?.title || t('write.untitled') })
        }}</DialogTitle>
        <!-- Without a paid Cloud plan: what it needs, and the way to it. -->
        <template v-if="!ai.hasCloud">
          <DialogDescription class="msg">{{ t('shareScene.needsPlan') }}</DialogDescription>
          <div class="shiro-dialog-actions">
            <DialogClose class="shiro-button" type="button">{{ t('scene.cancel') }}</DialogClose>
            <button
              v-if="shop.offersPlans"
              type="button"
              class="shiro-button primary"
              @click="go({ name: 'settings', params: { section: 'plan' } })"
            >
              {{ t('publish.review.seePlans') }}
            </button>
          </div>
        </template>
        <!-- Made: the link, to copy or hand to the share sheet. -->
        <template v-else-if="url">
          <DialogDescription class="msg">{{
            copied ? t('publish.review.copiedNew') : t('publish.review.made')
          }}</DialogDescription>
          <div class="link">
            <input
              class="shiro-input"
              :value="url"
              readonly
              name="link"
              data-testid="share-scene-url"
              @focus="($event.target as HTMLInputElement).select()"
            />
          </div>
          <button type="button" class="link manage" @click="manage">
            {{ t('shareScene.manage') }}
          </button>
          <div class="shiro-dialog-actions">
            <button v-if="sheet" type="button" class="shiro-button" @click="copy">
              <Copy :size="16" :stroke-width="1.8" aria-hidden="true" />{{
                copied ? t('publish.review.copied') : t('publish.review.copy')
              }}
            </button>
            <button
              v-if="sheet"
              type="button"
              class="shiro-button primary"
              data-testid="share-scene-sheet"
              @click="shareSheet"
            >
              <Share :size="16" :stroke-width="1.8" aria-hidden="true" />{{ t('shareScene.share') }}
            </button>
            <template v-else>
              <button type="button" class="shiro-button" @click="copy">
                {{ copied ? t('publish.review.copied') : t('publish.review.copy') }}
              </button>
              <DialogClose class="shiro-button primary" type="button">{{
                t('shareScene.done')
              }}</DialogClose>
            </template>
          </div>
        </template>
        <!-- The form: who may comment, then More options. -->
        <form v-else @submit.prevent="create">
          <DialogDescription class="msg">{{ t('shareScene.hint') }}</DialogDescription>
          <div class="shiro-field">
            {{ t('publish.review.access') }}
            <div class="shiro-segmented" role="radiogroup" :aria-label="t('publish.review.access')">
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
          </div>
          <button
            type="button"
            class="more"
            :aria-expanded="more"
            data-testid="share-scene-more"
            @click="more = !more"
          >
            <ChevronRight
              :size="14"
              :stroke-width="2"
              :class="{ turned: more }"
              aria-hidden="true"
            />
            {{ t('shareScene.more') }}
          </button>
          <div v-if="more" class="options">
            <label class="shiro-field">
              {{ t('publish.review.password') }}
              <input
                v-model="password"
                class="shiro-input"
                type="text"
                name="password"
                autocomplete="off"
              />
            </label>
            <label class="shiro-field">
              {{ t('publish.review.expires') }}
              <ShiroSelect v-model="ends" name="expires">
                <option value="never">{{ t('publish.review.never') }}</option>
                <option value="7">{{ t('publish.review.days', { n: 7 }) }}</option>
                <option value="30">{{ t('publish.review.days', { n: 30 }) }}</option>
              </ShiroSelect>
            </label>
          </div>
          <p v-if="state === 'failed' || state === 'tooLarge'" class="err" role="alert">
            {{ state === 'tooLarge' ? t('shareScene.tooLarge') : t('publish.review.failed') }}
          </p>
          <div class="shiro-dialog-actions">
            <DialogClose class="shiro-button" type="button">{{ t('scene.cancel') }}</DialogClose>
            <button
              type="submit"
              class="shiro-button primary"
              :disabled="state === 'busy'"
              data-testid="share-scene-create"
            >
              {{ state === 'busy' ? t('publish.review.creating') : t('publish.review.create') }}
            </button>
          </div>
        </form>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.msg {
  margin: 0 0 16px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.err {
  margin: 0 0 var(--space-3);
  font: var(--type-ui-meta);
  color: var(--danger);
}
.link .shiro-input {
  width: 100%;
  font-family: var(--font-mono, ui-monospace, monospace);
}
.manage {
  margin: 10px 0 0;
  font: var(--type-ui-meta);
}
.more {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin: 0 0 var(--space-3);
  padding: 0;
  border: 0;
  background: none;
  font: var(--type-ui-label);
  color: var(--ink-muted);
  cursor: pointer;
}
.more:hover {
  color: var(--ink);
}
.more svg {
  transition: rotate var(--dur-press) var(--ease);
}
.more svg.turned {
  rotate: 90deg;
}
.shiro-dialog-actions button svg {
  margin-right: 6px;
  vertical-align: -3px;
}
</style>
