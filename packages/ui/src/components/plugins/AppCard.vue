<script setup lang="ts">
import type { AppCard } from '@shiro/ai'
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'
import { useConnectorsStore } from '../../stores/connectors'
import HtmlFrame from './HtmlFrame.vue'

// A page a connector's tool sent (MCP Apps), inline in the chat and sandboxed like an HTML panel
// (plugins spec section 8). It gets the tool's input and result, and may call the connector's
// tools: read-only ones freely, the others after the writer allows them. An app from a phone store
// runs no page it did not ship with: it says so, and the tool's answer is in the chat as text.
const props = defineProps<{ card: AppCard }>()
const { t } = useI18n()
const connectors = useConnectorsStore()
const store = !!useBackend().store
const html = ref<string | null>(null)
const failed = ref(false)
let call: ((name: string, args: unknown) => Promise<Record<string, unknown>>) | null = null

const notifications = [
  { method: 'ui/notifications/tool-input', params: { arguments: props.card.input ?? {} } },
  {
    method: 'ui/notifications/tool-result',
    params: {
      content: [{ type: 'text', text: props.card.result.text }],
      ...(props.card.result.structured !== undefined
        ? { structuredContent: props.card.result.structured }
        : {}),
    },
  },
]

onMounted(async () => {
  if (store) return
  try {
    const app = await connectors.app(props.card.connector, props.card.uri)
    call = async (name, args) => {
      const r = await app.callTool(name, args)
      return {
        content: [{ type: 'text', text: r.text }],
        isError: r.isError,
        ...(r.structured !== undefined ? { structuredContent: r.structured } : {}),
      }
    }
    html.value = app.html
  } catch {
    failed.value = true
  }
})

const callTool = (name: string, args: unknown) => {
  if (!call) throw new Error('The page is not ready')
  return call(name, args)
}
</script>

<template>
  <section class="card app" :aria-label="t('connectors.app', { source: card.source })">
    <small>{{ t('connectors.app', { source: card.source }) }}</small>
    <HtmlFrame
      v-if="html"
      :html="html"
      :title="t('connectors.app', { source: card.source })"
      :call-tool="callTool"
      :notifications="notifications"
    />
    <p v-else-if="store" class="failed" data-testid="app-card-held">
      {{ t('connectors.appNotHere') }}
    </p>
    <p v-else-if="failed" class="failed">{{ t('connectors.appFailed') }}</p>
  </section>
</template>

<style scoped>
.app {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
small,
.failed {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
</style>
