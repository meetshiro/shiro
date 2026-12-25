<script setup lang="ts">
import { BUILTIN_STYLES, shareableStyle } from '@shiro/core'
import {
  DialogClose,
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useBackend } from '../../backend/types'
import { sampleFamily } from '../../compile/font-samples'
import { usePublishStore } from '../../stores/publish'

// Sharing a style in the gallery (docs/export-styles, X8). Other writers' styles are found in
// Extras (docs/extras.md). A shared style takes fonts from Shiro's library only; its heading image
// stays in the book.
const open = defineModel<boolean>('open', { required: true })
const { t } = useI18n()
const pub = usePublishStore()
const backend = useBackend()
const router = useRouter()
const cloud = backend.cloud

const signedIn = computed(() => !!cloud?.state.account && !!cloud.reachable)
const error = ref(false)

// ------------------------------------------------------------ share
const BUILTIN = new Set(BUILTIN_STYLES.map((s) => s.id))
const mine = computed(() => pub.style.home !== 'builtin' && !BUILTIN.has(pub.style.style.id))
const share = computed(() => shareableStyle(pub.style.style))
const blocked = computed(() => share.value.problems.some((p) => p.code === 'font'))
const description = ref('')
const sent = ref<'community' | 'pending' | null>(null)
const sending = ref(false)
async function submit() {
  if (!cloud || blocked.value || !mine.value) return
  sending.value = true
  error.value = false
  try {
    const r = await cloud.api.submitStyle(share.value.style, description.value.trim())
    sent.value = r.listing.status === 'pending' ? 'pending' : 'community'
  } catch {
    error.value = true
  } finally {
    sending.value = false
  }
}

function profile() {
  open.value = false
  void router.push({ name: 'settings', params: { section: 'profile' } })
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog gallery" data-testid="style-gallery-dialog">
        <DialogTitle class="shiro-dialog-title">{{
          t('publish.export.styleGallery.share')
        }}</DialogTitle>
        <template v-if="!signedIn">
          <p class="msg">
            {{
              cloud && !cloud.reachable && cloud.state.account
                ? t('publish.export.styleGallery.offline')
                : t('publish.export.styleGallery.signIn')
            }}
          </p>
          <div class="shiro-dialog-actions">
            <DialogClose class="shiro-button">{{ t('scene.cancel') }}</DialogClose>
            <button type="button" class="shiro-button primary" @click="profile">
              {{ t('publish.export.styleGallery.openProfile') }}
            </button>
          </div>
        </template>
        <template v-else>
          <p v-if="error" class="msg error" role="alert">
            {{ t('publish.export.styleGallery.offline') }}
          </p>
          <div class="share">
            <p v-if="!mine" class="msg">{{ t('publish.export.styleGallery.builtin') }}</p>
            <template v-else>
              <p class="name" :style="{ fontFamily: sampleFamily(pub.style.style.fonts.heading) }">
                {{ pub.style.style.name }}
              </p>
              <label class="shiro-field">
                {{ t('publish.export.styleGallery.description') }}
                <input
                  v-model="description"
                  class="shiro-input"
                  :placeholder="t('publish.export.styleGallery.descriptionPlaceholder')"
                />
              </label>
              <ul v-if="share.problems.length" class="problems">
                <li v-for="(p, i) in share.problems" :key="i" :class="{ error: p.code === 'font' }">
                  {{ t(`publish.export.styleGallery.problems.${p.code}`, p) }}
                </li>
              </ul>
              <p v-if="sent" class="msg" role="status">
                {{
                  t(`publish.export.styleGallery.${sent === 'pending' ? 'pending' : 'submitted'}`)
                }}
              </p>
              <div class="shiro-dialog-actions">
                <DialogClose class="shiro-button">{{ t('scene.cancel') }}</DialogClose>
                <button
                  type="button"
                  class="shiro-button primary"
                  :disabled="blocked || sending || !!sent"
                  data-testid="share-style"
                  @click="submit"
                >
                  {{ t('publish.export.styleGallery.submit') }}
                </button>
              </div>
            </template>
          </div>
        </template>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.gallery {
  width: min(560px, calc(100 * var(--vw) - 32px));
}
.msg {
  margin: 12px 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.msg.error,
.problems .error {
  color: var(--danger);
}
.listings {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: calc(60 * var(--vh));
  margin: 12px 0 0;
  padding: 0;
  overflow: auto;
  list-style: none;
}
.listing {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
}
.what {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.name {
  font: var(--type-card-title);
}
.desc,
.meta {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.share {
  margin-top: 12px;
}
.problems {
  margin: 8px 0;
  padding-left: 18px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
</style>
