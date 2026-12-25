<script setup lang="ts">
import type { UiNode } from '@shiro/sdk'
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePluginsStore } from '../../stores/plugins'
import { useStoryStore } from '../../stores/story'
import UiNodeView from './UiNodeView.vue'

// A view a plugin's script draws with Shiro's components (docs/analysis 20.2), shown in the
// Board's Charts mode. It is drawn again when the story changes.
const props = defineProps<{ plugin: string; name: string; view: string }>()
const { t } = useI18n()
const plugins = usePluginsStore()
const story = useStoryStore()
const node = ref<UiNode | null>(null)
const error = ref<string | null>(null)
const busy = ref(false)

async function draw() {
  error.value = null
  try {
    const host = await plugins.hostOf(props.plugin)
    if (!host) throw new Error(t('plugins.panel.notRunning', { plugin: props.name }))
    node.value = await host.renderView(props.view)
  } catch (e) {
    error.value = (e as Error).message
  }
}
let timer: ReturnType<typeof setTimeout> | undefined
watch(
  () => [props.plugin, props.view, story.data, plugins.panelVersion[`view:${props.view}`]],
  () => {
    clearTimeout(timer)
    timer = setTimeout(() => void draw(), 150)
  },
  { immediate: true },
)

async function run(action: string, value?: unknown) {
  if (busy.value) return
  busy.value = true
  try {
    const host = await plugins.hostOf(props.plugin)
    await host?.viewAction(props.view, action, value)
    await draw()
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="plugin-view" :aria-busy="busy" data-testid="plugin-view">
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <UiNodeView v-if="node" :node="node" :run="run" />
  </div>
</template>

<style scoped>
.plugin-view {
  padding: var(--space-2) 0;
}
.error {
  margin: 0 0 var(--space-2);
  font: var(--type-ui-body);
  color: var(--danger);
}
</style>
