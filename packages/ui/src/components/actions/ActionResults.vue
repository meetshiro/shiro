<script setup lang="ts">
import { explainError } from '@shiro/ai'
import { DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { useOpenSettings } from '../../composables/useOpenSettings'
import { useAccountStore } from '../../stores/account'
import { useActionsStore } from '../../stores/actions'
import { FREE_ALLOWANCE } from '@shiro/core'
import { useShiroStore } from '../../stores/shiro'

// What Analyze actions report back (AI spec section 5.1): a short notice with Undo when fields
// changed, an error, and reports in a sheet with Copy and Save as note.
defineProps<{
  /** A phone's tabs are at the foot of the screen: the notice sits above them. */
  lifted?: boolean
}>()
const { t, n } = useI18n()
const actions = useActionsStore()
const shiro = useShiroStore()
const account = useAccountStore()

const message = computed(() => {
  const n = actions.notice
  if (!n) return ''
  const [kind, count] = n.text.split(':')
  return t(`inline.notice.${kind}`, { n: Number(count) }, Number(count))
})
let timer: ReturnType<typeof setTimeout> | undefined
watch(
  () => actions.notice,
  (n) => {
    clearTimeout(timer)
    if (n) timer = setTimeout(() => (actions.notice = null), n.undo ? 10_000 : 5_000)
  },
)
// An error belongs to the place the action ran in: going somewhere else leaves it there, so it
// does not follow the writer to the book's page or another lens.
const route = useRoute()
watch(
  () => route.fullPath,
  () => (actions.error = null),
)
const errorText = computed(() => {
  const e = actions.error
  if (!e || e.message === 'noModel') return e ? t('inline.noModel') : ''
  if (e.message === 'needsVision') return t('inline.needsVision')
  if (e.message === 'locked') return t('secrets.locked')
  // Waits for the address: it runs by itself once it is confirmed (pick 3A).
  if (e.message === 'unconfirmed') return t('credit.confirm.action', { n: n(FREE_ALLOWANCE) })
  // A provider's error ("400 {"type":"error",…}") is said in plain words, as in the chat.
  const x = explainError(e.message)
  if (x.kind !== 'other' || /^\d{3}\b/.test(e.message.trim())) return t(`shiro.errors.${x.kind}`)
  return e.message
})

/**
 * Where the error is fixed, for its button: no model, or none that reads images, in Models; a
 * refused key in Hosted models.
 */
const fix = computed(() => {
  const m = actions.error?.message ?? ''
  if (m === 'noModel' || m === 'needsVision') return 'tasks'
  if (m && m !== 'locked' && explainError(m).kind === 'key') return 'keys'
  return null
})
const openSettings = useOpenSettings()
function confirmEmail() {
  actions.error = null
  account.confirmOpen = true
}
function openFix() {
  const section = fix.value
  actions.error = null
  if (section) void openSettings({ section })
}

const open = computed({
  get: () => !!actions.report,
  set: (v) => {
    if (!v) actions.report = null
  },
})
async function copy() {
  if (actions.report) await navigator.clipboard?.writeText(actions.report.markdown)
}
async function saveNote() {
  const r = actions.report
  const v = shiro.book()?.vault
  if (!r || !v) return
  await v.createScene(v.notes.id, r.title, undefined, r.markdown)
  actions.report = null
  actions.notice = { text: 'note:1' }
}
</script>

<template>
  <div
    v-if="message || errorText"
    class="action-notice"
    :class="{ lifted }"
    role="status"
    aria-live="polite"
  >
    <span class="text">{{ errorText || message }}</span>
    <button v-if="actions.notice?.undo" type="button" @click="actions.notice.undo()">
      {{ t('shiro.changes.undo') }}
    </button>
    <button
      v-if="actions.error?.message === 'unconfirmed'"
      type="button"
      data-testid="action-confirm-email"
      @click="confirmEmail"
    >
      {{ t('credit.confirm.open') }}
    </button>
    <button v-if="errorText && fix" type="button" @click="openFix">
      {{ t('settings.openPage', { page: t(`settings.sections.${fix}`) }) }}
    </button>
    <button
      type="button"
      :aria-label="t('inline.dismiss')"
      @click="((actions.notice = null), (actions.error = null))"
    >
      ×
    </button>
  </div>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog report">
        <DialogTitle class="shiro-dialog-title">{{ actions.report?.title }}</DialogTitle>
        <div class="markdown">{{ actions.report?.markdown }}</div>
        <div class="shiro-dialog-actions">
          <button type="button" class="shiro-button" @click="copy">{{ t('inline.copy') }}</button>
          <button type="button" class="shiro-button" @click="saveNote">
            {{ t('inline.saveNote') }}
          </button>
          <button type="button" class="shiro-button primary" @click="open = false">
            {{ t('inline.close') }}
          </button>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.action-notice {
  position: fixed;
  bottom: 24px;
  left: 50%;
  z-index: 60;
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: calc(100 * var(--vw) - 32px);
  padding: 6px 6px 6px 14px;
  transform: translateX(-50%);
  border-radius: var(--radius-pill);
  background: var(--ink);
  color: var(--sheet);
  font: var(--type-ui-body);
}
.action-notice .text {
  flex: 1 1 auto;
  min-width: 0;
}
.action-notice button {
  flex: none;
  white-space: nowrap;
  height: 26px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  color: inherit;
  font: inherit;
  font-weight: 500;
}
.action-notice button:hover {
  background: color-mix(in srgb, var(--sheet) 16%, transparent);
}
/* A phone: a card across the foot of the screen, above Safari's bar or the tabs, its words on as
   few lines as the width allows and its buttons on the right, never squeezed to a word a line. */
@media (max-width: 699px) {
  .action-notice {
    left: max(12px, env(safe-area-inset-left, 0px));
    right: max(12px, env(safe-area-inset-right, 0px));
    bottom: max(16px, calc(env(safe-area-inset-bottom, 0px) + 8px));
    max-width: none;
    padding: 10px 6px 10px 16px;
    transform: none;
    border-radius: 16px;
    line-height: 1.35;
  }
  .action-notice.lifted {
    bottom: calc(max(10px, env(safe-area-inset-bottom, 0px)) + 68px);
  }
  .action-notice button {
    height: 36px;
  }
}
.report {
  max-width: 640px;
}
.markdown {
  max-height: calc(60 * var(--vh));
  overflow: auto;
  white-space: pre-wrap;
  font: var(--type-ui-body);
  color: var(--ink);
}
</style>
