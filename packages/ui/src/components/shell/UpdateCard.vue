<script setup lang="ts">
import { langOf } from '@shiro/core'
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'
import { restorePlace } from '../../updates/place'
import { indexUrl } from '../../whatsNew/fresh'
import { useAttentionClaim } from '../../stores/attention'
import { useUpdatesStore } from '../../stores/updates'
import UpdatePond from './UpdatePond.vue'

// A newer version of Shiro is ready (stores/updates.ts): a card painted as a pond at dawn, in the
// page's bottom left corner (the bottom right is the tips' and Ask Shiro's). It never interrupts
// a sentence, and once shown it stays: there is no Later and no close. On the web it offers
// Refresh, on the Mac Restart; nothing changes until the writer clicks. The same card says when
// the Mac app sits where it cannot update itself.
const { t, locale } = useI18n()
const updates = useUpdatesStore()
const backend = useBackend()
useAttentionClaim(
  'update',
  'needed',
  computed(() => updates.visible),
)
onMounted(() => {
  updates.start()
  // The page was just reloaded onto a new build, or the app restarted into its update: back to
  // the same line.
  void restorePlace(document, updates.kind === 'restart' ? localStorage : sessionStorage)
})

const restart = computed(() => updates.kind === 'restart')
const unmovable = computed(() => updates.state.status === 'unmovable')
const broken = computed(() => !!updates.ready?.broken)
const title = computed(() =>
  unmovable.value
    ? t('update.mac.move')
    : broken.value
      ? t('update.chunk.title')
      : restart.value
        ? t('update.mac.title', { version: updates.ready?.version ?? '' })
        : t('update.web.title'),
)
const body = computed(() =>
  unmovable.value
    ? ''
    : broken.value
      ? t('update.chunk.body')
      : restart.value
        ? updates.quit
          ? t('update.mac.body')
          : t('update.mac.restartBody')
        : t('update.web.body'),
)
// Offline, a reload would leave the writer with no app at all.
const offline = computed(() => !restart.value && !updates.online)
const label = computed(() =>
  updates.applying
    ? t('update.saving')
    : offline.value
      ? t('update.offline')
      : restart.value
        ? t('update.restart')
        : t('update.refresh'),
)
/** What the new version brings: the What's new page on meetshiro.com. */
function whatsNew() {
  const url = indexUrl(langOf(locale.value))
  if (backend.openExternal) backend.openExternal(url)
  else window.open(url, '_blank', 'noopener')
}
</script>

<template>
  <Transition name="update">
    <div
      v-if="updates.visible"
      class="update"
      role="status"
      aria-labelledby="update-title"
      data-testid="update-card"
    >
      <UpdatePond />
      <div class="words">
        <b id="update-title">{{ title }}</b>
        <p v-if="body">{{ body }}</p>
      </div>
      <div class="actions">
        <button
          v-if="restart && !unmovable && !broken"
          type="button"
          class="link"
          data-testid="update-whats-new"
          @click="whatsNew"
        >
          {{ t('update.whatsNew') }}
        </button>
        <span class="gap" />
        <button
          v-if="!unmovable"
          type="button"
          class="action primary"
          data-testid="update-apply"
          :disabled="offline || updates.applying"
          @click="updates.apply()"
        >
          {{ label }}
        </button>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
/* The window's bottom left corner (--corner-left, base.css), clear of the rail. The notice card's
   layout, shared with Confirm your email: a painted band across the top, the words, then the footer (a quiet way at
   the start, the filled button last on the right). */
.update {
  position: fixed;
  left: var(--corner-left);
  bottom: var(--corner-bottom);
  z-index: 38;
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: min(330px, calc(100 * var(--vw) - 32px));
  padding: 0 16px 14px;
  overflow: hidden;
  border-radius: var(--radius-lg);
  background: var(--sheet);
  box-shadow:
    0 0 0 1px var(--edge),
    var(--shadow-float);
  color: var(--ink);
}
.update :deep(.pond) {
  flex: none;
  width: calc(100% + 32px);
  height: 112px;
  margin: 0 -16px;
}
b {
  display: block;
  font: var(--type-ui-body-strong);
}
p {
  margin: 6px 0 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 2px;
}
.gap {
  flex: 1;
}
.link {
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}
.link:hover {
  color: var(--ink);
}
.link:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.action.primary {
  border-color: var(--ink);
  background: var(--ink);
  color: var(--on-ink);
}
.action:disabled {
  opacity: 0.55;
  cursor: default;
}
.update-enter-active,
.update-leave-active {
  transition:
    opacity var(--dur-press) var(--ease),
    transform var(--dur-press) var(--ease);
}
.update-enter-from,
.update-leave-to {
  opacity: 0;
  transform: translateY(6px);
}
@media (prefers-reduced-motion: reduce) {
  .update-enter-active,
  .update-leave-active {
    transition: none;
  }
}
</style>
