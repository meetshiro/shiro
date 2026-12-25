<script setup lang="ts">
import { DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import DialogHeron from '../base/DialogHeron.vue'
import { useConnectorsStore } from '../../stores/connectors'

// Asks before a connector's tool changes something (plugins spec section 8): once per
// conversation, or every time for a tool the connector marks destructive.
const { t } = useI18n()
const connectors = useConnectorsStore()
const ask = computed(() => connectors.asking)
const input = computed(() => {
  const v = ask.value?.input
  if (v === undefined || v === null) return ''
  const s = JSON.stringify(v, null, 2)
  return s.length > 1200 ? `${s.slice(0, 1200)}…` : s
})
</script>

<template>
  <DialogRoot :open="!!ask" @update:open="(o) => !o && ask?.answer(false)">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent v-if="ask" class="shiro-dialog consent" data-testid="tool-consent">
        <!-- Shiro asks first, as with the keychain: the heron waits on the edge. -->
        <DialogHeron name="heron-waiting" />
        <DialogTitle class="shiro-dialog-title">
          {{ t('connectors.consent.title', { source: ask.tool.source }) }}
        </DialogTitle>
        <p class="what">
          {{ ask.tool.spec.description }}
        </p>
        <pre v-if="input" class="input">{{ input }}</pre>
        <p class="note">
          {{ ask.each ? t('connectors.consent.each') : t('connectors.consent.once') }}
        </p>
        <div class="shiro-dialog-actions">
          <button type="button" class="shiro-button" @click="ask.answer(false)">
            {{ t('connectors.consent.refuse') }}
          </button>
          <button
            type="button"
            class="shiro-button primary"
            data-testid="tool-consent-allow"
            @click="ask.answer(true)"
          >
            {{ t('connectors.consent.allow') }}
          </button>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.consent {
  overflow: visible;
}
.what,
.note {
  margin: 0 0 12px;
  font: var(--type-ui-body);
  color: var(--ink);
}
.note {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.input {
  margin: 0 0 12px;
  max-height: 200px;
  overflow: auto;
  padding: 8px 10px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  font: 12px/1.5 var(--font-mono);
  color: var(--ink);
  white-space: pre-wrap;
  word-break: break-word;
}
</style>
