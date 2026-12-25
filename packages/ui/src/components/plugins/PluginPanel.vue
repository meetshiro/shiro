<script setup lang="ts">
import type { UiNode } from '@shiro/sdk'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePluginsStore } from '../../stores/plugins'
import HtmlFrame from './HtmlFrame.vue'
import UiNodeView from './UiNodeView.vue'
import { toolResult } from './frame'

// One plugin panel (plugins spec section 7): drawn from Shiro's components by the script, or an
// HTML page in a sandboxed frame that calls the plugin's tools.
const props = defineProps<{ panelKey: string; fill?: boolean }>()
const { t } = useI18n()
const plugins = usePluginsStore()
const x = computed(() => plugins.panelOf(props.panelKey))
const installed = computed(() =>
  x.value ? plugins.active.find((p) => p.manifest.id === x.value!.plugin.id) : undefined,
)

const html = computed(() => {
  const file = x.value?.panel.html
  return file ? (installed.value?.files[file] ?? null) : null
})

const node = ref<UiNode | null>(null)
const error = ref<string | null>(null)
const busy = ref(false)

async function draw() {
  if (!x.value || x.value.panel.html) return
  error.value = null
  try {
    const host = await plugins.hostOf(x.value.plugin.id)
    if (!host) throw new Error(t('plugins.panel.notRunning', { plugin: x.value.plugin.name }))
    node.value = await host.renderPanel(x.value.panel.id)
  } catch (e) {
    error.value = (e as Error).message
  }
}
watch(
  () => [props.panelKey, plugins.panelVersion[props.panelKey]],
  () => void draw(),
  { immediate: true },
)

async function run(action: string, value?: unknown) {
  if (!x.value || busy.value) return
  busy.value = true
  try {
    const host = await plugins.hostOf(x.value.plugin.id)
    await host?.panelAction(x.value.panel.id, action, value)
    await draw()
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    busy.value = false
  }
}

async function callTool(name: string, args: unknown) {
  if (!x.value) throw new Error('This panel is gone')
  const host = await plugins.hostOf(x.value.plugin.id)
  if (!host) throw new Error(t('plugins.panel.notRunning', { plugin: x.value.plugin.name }))
  return toolResult(await plugins.inlineMedia(await host.runTool(name, args)))
}
</script>

<template>
  <div v-if="x" class="plugin-panel" :class="{ fill }" :aria-busy="busy" data-testid="plugin-panel">
    <HtmlFrame
      v-if="x.panel.html && html !== null"
      :html="html"
      :title="x.panel.title"
      :files="installed?.files"
      :base="x.panel.html"
      :fill="fill"
      :call-tool="callTool"
      :notifications="plugins.panelPosts[panelKey] ?? []"
    />
    <p v-else-if="x.panel.html" class="error" role="alert">
      {{ t('plugins.panel.missing', { file: x.panel.html }) }}
    </p>
    <template v-else>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <UiNodeView v-if="node" :node="node" :run="run" />
    </template>
  </div>
</template>

<style scoped>
.plugin-panel {
  padding: var(--space-3) var(--space-4);
  overflow-y: auto;
}
.plugin-panel.fill {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}
.plugin-panel.fill:has(> iframe) {
  padding: 0;
}
.error {
  margin: 0 0 var(--space-2);
  font: var(--type-ui-body);
  color: var(--danger);
}
</style>
