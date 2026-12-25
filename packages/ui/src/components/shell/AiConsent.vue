<script setup lang="ts">
import { langOf } from '@shiro/core'
import { DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { AI_COMPANIES } from '../../ai-consent'
import { useBackend } from '../../backend/types'
import { LEGAL_PAGES } from '../../legal'
import { useAiStore } from '../../stores/ai'

// In a phone app from a store: which companies Shiro's AI sends the writer's words to, asked once
// for each account before anything goes (ai-consent.ts). It waits for an answer, and a no keeps AI
// off on this device only; the account's other devices keep their choice.
const { t, locale } = useI18n()
const ai = useAiStore()
const backend = useBackend()
const policy = computed(() => LEGAL_PAGES[langOf(locale.value)].privacy)
function openPolicy(e: MouseEvent) {
  if (!backend.openExternal) return
  e.preventDefault()
  backend.openExternal(policy.value)
}
</script>

<template>
  <DialogRoot :open="true">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent
        class="shiro-dialog ai-consent"
        :aria-describedby="undefined"
        data-testid="ai-consent"
        @escape-key-down.prevent
        @interact-outside.prevent
      >
        <DialogTitle class="shiro-dialog-title">{{ t('settings.ai.consent.title') }}</DialogTitle>
        <p>{{ t('settings.ai.consent.body', { companies: AI_COMPANIES }) }}</p>
        <p>{{ t('settings.ai.consent.note') }}</p>
        <p>
          <a :href="policy" target="_blank" rel="noopener" @click="openPolicy">{{
            t('settings.ai.consent.policy')
          }}</a>
        </p>
        <div class="shiro-dialog-actions">
          <button
            type="button"
            class="shiro-button"
            data-testid="ai-consent-no"
            @click="ai.setConsent('no')"
          >
            {{ t('settings.ai.consent.refuse') }}
          </button>
          <button
            type="button"
            class="shiro-button primary"
            data-testid="ai-consent-yes"
            @click="ai.setConsent('yes')"
          >
            {{ t('settings.ai.consent.allow') }}
          </button>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.ai-consent p {
  margin: 0 0 var(--space-3);
  font: var(--type-ui-body);
  color: var(--ink-muted);
  text-wrap: pretty;
}
.ai-consent a {
  color: var(--ink);
  text-underline-offset: 3px;
}
</style>
