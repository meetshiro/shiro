<script setup lang="ts">
import { fits, LOCAL_MODELS, recommend, sameRef, type Hardware, type ModelRef } from '@shiro/ai'
import { Download } from 'lucide-vue-next'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useBackend } from '../../../backend/types'
import { useSetupName } from '../../../composables/useSetups'
import { useAiStore } from '../../../stores/ai'

/**
 * A Local setup and the models this computer could run (docs/ai/setups.md, 2026-11-16):
 * when Shiro's pick for this computer writes better than every model already on it, the page
 * offers it with Download, and never downloads by itself (these are several gigabytes). Once it is
 * here, a Local setup left alone writes with it on its own (SetupNotices says so); one the writer
 * edited is asked first, here, with Use.
 */
const props = defineProps<{ setup: string }>()
const { t } = useI18n()
const ai = useAiStore()
const backend = useBackend()
const route = useRoute()
const router = useRouter()
const setupName = useSetupName()
const hw = ref<Hardware | null>(null)
const busy = ref(false)
const error = ref('')
onMounted(async () => {
  hw.value = (await backend.hardware?.().catch(() => null)) ?? null
})

const prose = (file: string) =>
  LOCAL_MODELS.find((m) => m.files.some((f) => f.file === file))?.profile.prose.en ?? 0
const pick = computed(() => (hw.value ? recommend(hw.value).write : null))
const pickFile = computed(() => pick.value?.files[0]?.file ?? '')
const here = computed(() => ai.installed.includes(pickFile.value))
const pickRef = computed<ModelRef>(() => ({
  route: 'local',
  provider: 'llamacpp',
  modelId: pickFile.value,
}))
/** Shiro's pick for this computer, not here yet, and better than what is. */
const toDownload = computed(() => {
  if (!pick.value || !hw.value || !fits(pick.value, hw.value) || here.value) return false
  const best = Math.max(0, ...ai.installed.map(prose))
  return pick.value.profile.prose.en > best
})
/** It is here, but the writer chose this setup's models themselves: ask before using it. */
const toUse = computed(() => {
  const s = ai.setupOf(props.setup)
  if (!pick.value || !here.value || !s || (ai.isBuilt('write', s.id) && !s.leads?.write))
    return false
  return !sameRef(ai.categoryChain('write', s.id)[0], pickRef.value)
})

async function download() {
  const m = pick.value
  const f = m?.files[0]
  if (!m || !f || !backend.local) return
  busy.value = true
  try {
    error.value = ''
    await ai.download(
      `https://huggingface.co/${m.repo}/resolve/main/${f.file}`,
      f.file,
      f.sha256 || undefined,
    )
  } catch (e) {
    error.value = String(e instanceof Error ? e.message : e)
    return
  } finally {
    busy.value = false
  }
  // Local models shows the download as it goes.
  void router.push({
    name: route.name ?? 'settings',
    params: { ...route.params, section: 'models' },
  })
}
</script>

<template>
  <p v-if="toDownload" class="offer" data-testid="local-offer">
    <span>{{ t('setups.betterLocal', { name: pick!.name }) }}</span>
    <button type="button" class="shiro-button" :disabled="busy" @click="download">
      <Download :size="14" :stroke-width="1.8" aria-hidden="true" />{{ t('setups.download') }}
    </button>
    <span v-if="error" role="alert">{{ error }}</span>
  </p>
  <p v-else-if="toUse" class="offer" data-testid="local-use">
    <span>{{
      t('setups.useLocal', { name: pick!.name, setup: setupName(ai.setupOf(setup)) })
    }}</span>
    <button type="button" class="shiro-button" @click="ai.setMain(pickRef, setup)">
      {{ t('setups.use') }}
    </button>
  </p>
</template>

<style scoped>
.offer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin: 0;
  padding: 10px 12px 10px 16px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  font: var(--type-ui-body);
  color: var(--ink);
}
.offer .shiro-button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
</style>
