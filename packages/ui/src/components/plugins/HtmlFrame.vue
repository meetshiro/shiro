<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'
import { useConfirm } from '../../composables/useConfirm'
import { useUiStore } from '../../stores/ui'
import ConfirmDialog from '../base/ConfirmDialog.vue'
import { asksBeforeOpening, bridge, framePage, tokenMap } from './frame'

// An HTML panel or an MCP Apps page (plugins spec 7.2 and 8): sandboxed with a unique origin and
// no network, talking to Shiro with JSON-RPC over postMessage. `notifications` are sent once the
// page is ready, such as the tool input and result an MCP Apps page shows.
const props = defineProps<{
  html: string
  title: string
  files?: Record<string, string>
  base?: string
  /** Fills its container (a panel) instead of growing with the page (inline in the chat). */
  fill?: boolean
  callTool: (name: string, args: unknown) => Promise<Record<string, unknown>>
  notifications?: { method: string; params: unknown }[]
}>()
const { t, locale } = useI18n()
const { asking, askOpen, ask, confirmAsk } = useConfirm()
const ui = useUiStore()
const backend = useBackend()
const frame = ref<HTMLIFrameElement | null>(null)
const height = ref(240)

const dark = () =>
  ui.theme === 'ink' ||
  (ui.theme === 'system' && !!globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches)
const context = () => ({
  theme: dark() ? 'dark' : 'light',
  locale: locale.value,
  displayMode: props.fill ? 'fullscreen' : 'inline',
  platform: 'web',
  styles: { variables: tokenMap() },
})

// The page is built once per html: theme changes reach it as notifications, not reloads.
const page = computed(() =>
  framePage(props.html, {
    ...(props.files ? { files: props.files } : {}),
    ...(props.base ? { base: props.base } : {}),
    theme: dark() ? 'dark' : 'light',
    tokens: tokenMap(),
  }),
)

// Where the app has a content security policy (desktop), a srcdoc page would inherit it and its
// scripts would not run: the page is served from the app's panel scheme with its own policy.
const src = ref<string | null>(null)
let release: (() => void) | null = null
watch(
  page,
  async (html) => {
    if (!backend.panelUrl) return
    release?.()
    const p = await backend.panelUrl(html)
    release = p.release
    src.value = p.url
  },
  { immediate: true },
)
onBeforeUnmount(() => release?.())

const link = bridge(() => frame.value?.contentWindow ?? null, {
  callTool: (name, args) => props.callTool(name, args),
  openLink(url) {
    // In the browser, a page that opens by itself is stopped by the browser. The desktop app
    // opens what it is asked to: the writer sees the address first, unless it is one of Shiro's.
    const open = backend.openExternal
    if (!open) window.open(url, '_blank', 'noopener')
    else if (!asksBeforeOpening(url)) open(url)
    else
      ask({
        title: t('plugins.panel.openLinkTitle'),
        message: t('plugins.panel.openLinkBody', { url }),
        action: t('plugins.panel.openLink'),
        run: () => open(url),
      })
  },
  resize: (h) => (height.value = Math.min(Math.max(h, 80), 900)),
  hostContext: context,
  initialized: send,
})

// MCP Apps pages say when they are ready; a plain page gets its data shortly after loading.
let sent = false
function send() {
  if (sent) return
  sent = true
  for (const n of props.notifications ?? []) link.notify(n.method, n.params)
}
function loaded() {
  sent = false
  setTimeout(send, 400)
}
watch(
  () => props.notifications,
  (n, old) => {
    if (sent && old && n) for (const x of n.slice(old.length)) link.notify(x.method, x.params)
  },
)
watch(
  () => [ui.theme, ui.contrast, ui.tint, locale.value],
  () =>
    // Tokens follow the theme on the next frame, once the root's attribute changed.
    requestAnimationFrame(() => link.notify('ui/notifications/host-context-changed', context())),
)
onBeforeUnmount(() => link.close())
</script>

<template>
  <iframe
    ref="frame"
    class="frame"
    :class="{ fill }"
    :style="fill ? undefined : { height: `${height}px` }"
    :title="title"
    sandbox="allow-scripts"
    referrerpolicy="no-referrer"
    :srcdoc="backend.panelUrl ? undefined : page"
    :src="src ?? undefined"
    data-testid="html-frame"
    @load="loaded"
  />
  <ConfirmDialog
    v-model:open="askOpen"
    :title="asking?.title ?? ''"
    :message="asking?.message"
    :action="asking?.action ?? ''"
    @confirm="confirmAsk"
  />
</template>

<style scoped>
.frame {
  display: block;
  width: 100%;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
}
.frame.fill {
  height: 100%;
  border-radius: 0;
}
</style>
