<script setup lang="ts">
import { Download, Ellipsis, Trash2, X } from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { useBackend, type Download as Dl } from '../../backend/types'
import { recommendedSpeechModel, SPEECH_MODELS, type SpeechModel } from '../../dictation'
import { useUiStore } from '../../stores/ui'
import ConfirmDialog from '../base/ConfirmDialog.vue'
import ModelRow from './ModelRow.vue'
import ProviderLogo from './ProviderLogo.vue'

// Settings › Local models › Speech to text: Whisper's sizes, one row each, like the writing
// models above (ModelRow): the maker on the header, the size dictation listens with tagged, Remove
// in the ⋯ menu. Dictation listens with the one in use; how it listens stays in Editor › Dictation.
const { t, n } = useI18n()
const ui = useUiStore()
const backend = useBackend()
const route = useRoute()
const whisper = backend.dictation?.kind === 'whisper' ? backend.dictation : null
const installed = ref<{ file: string; size: number }[]>([])
const downloads = ref<Dl[]>([])
const recommended = ref<SpeechModel | null>(null)
const island = ref<HTMLElement | null>(null)
let timer: ReturnType<typeof setTimeout> | undefined
let disposed = false
let generation = 0

async function refresh() {
  if (!whisper || !backend.local || disposed) return
  clearTimeout(timer)
  const id = ++generation
  const [have, all] = await Promise.all([
    whisper.models?.() ?? Promise.resolve([]),
    backend.local.downloads(),
  ])
  if (disposed || id !== generation) return
  installed.value = have
  downloads.value = all.filter((d) => SPEECH_MODELS.some((m) => m.file === d.file))
  if (downloads.value.some((d) => d.state === 'running' || d.state === 'checking'))
    timer = setTimeout(() => void refresh(), 1000)
  // The first model downloaded is the one dictation listens with.
  if (!ui.dictation.model || !have.some((m) => m.file === ui.dictation.model))
    ui.setDictation({ model: have[0]?.file ?? null })
}
onMounted(async () => {
  if (!whisper) return
  const hw = await backend.hardware?.().catch(() => null)
  recommended.value = hw ? recommendedSpeechModel(hw) : SPEECH_MODELS[0]!
  await refresh()
  if (disposed) return
  // Editor › Dictation's "Local models" lands here.
  if (route.query.show === 'speech') {
    await nextTick()
    island.value?.scrollIntoView({ block: 'start' })
  }
})
onBeforeUnmount(() => {
  disposed = true
  clearTimeout(timer)
})

const has = (m: SpeechModel) => installed.value.some((x) => x.file === m.file)
const loading = (m: SpeechModel) => downloads.value.find((d) => d.file === m.file)
const percent = (d: Dl) => (d.total ? Math.floor((d.done / d.total) * 100) : 0)
const models = computed(() => SPEECH_MODELS)
async function download(m: SpeechModel) {
  await backend.local?.download(m.url, m.file)
  await refresh()
}
// Removing asks first, as for the writing models.
const removing = ref<SpeechModel | null>(null)
const removeOpen = computed({
  get: () => !!removing.value,
  set: (v) => {
    if (!v) removing.value = null
  },
})
function confirmRemove() {
  const m = removing.value
  removing.value = null
  if (m) void remove(m)
}
async function remove(m: SpeechModel) {
  await backend.local?.remove(m.file)
  if (ui.dictation.model === m.file) ui.setDictation({ model: null })
  await refresh()
}
async function cancel(m: SpeechModel) {
  await backend.local?.cancel(m.file)
  await refresh()
}
</script>

<template>
  <section
    v-if="whisper && backend.local"
    ref="island"
    class="shiro-island"
    data-family="speech"
    data-testid="speech-models"
  >
    <div class="source">
      <ProviderLogo id="openai" :size="16" />
      <div class="what">
        <b role="heading" aria-level="3">{{ t('settings.ai.models.speech.title') }}</b>
        <small>{{ t('settings.ai.models.speech.hint') }}</small>
      </div>
    </div>
    <ModelRow
      v-for="m in models"
      :key="m.id"
      :data-model="m.id"
      :data-testid="`speech-model-${m.id}`"
      :name="t(`settings.ai.models.speech.size.${m.id}`)"
      :current="
        has(m) && ui.dictation.model === m.file ? t('settings.ai.models.speech.current') : undefined
      "
      :recommended="!has(m) && recommended?.id === m.id"
    >
      <template #meta>
        {{ t(`settings.ai.models.speech.note.${m.id}`) }} ·
        {{ t('settings.ai.models.speech.memory', { gb: n(m.memory) }) }} ·
        {{ t('settings.ai.models.speech.mb', { mb: n(m.size) }) }}
      </template>
      <template v-if="loading(m)" #below>
        <div class="progress" :class="{ failed: loading(m)!.state === 'error' }" role="status">
          <span class="bar"><i :style="{ width: `${percent(loading(m)!)}%` }" /></span>
          <small v-if="loading(m)!.waiting">{{ t('settings.ai.models.waitingConnection') }}</small>
          <small v-else-if="loading(m)!.error">{{ loading(m)!.error }}</small>
          <small v-else-if="loading(m)!.state === 'paused'">{{
            t('settings.ai.models.paused')
          }}</small>
          <small v-else
            >{{ t('settings.ai.models.downloading') }} · {{ percent(loading(m)!) }}%</small
          >
        </div>
      </template>
      <template #end>
        <button
          v-if="loading(m)?.state === 'paused' || loading(m)?.state === 'error'"
          type="button"
          class="action"
          @click="download(m)"
        >
          {{ t('settings.ai.models.resume') }}
        </button>
        <button
          v-if="loading(m)"
          type="button"
          class="icon"
          :aria-label="t('settings.ai.models.cancel')"
          @click="cancel(m)"
        >
          <X :size="14" :stroke-width="1.8" />
        </button>
        <template v-else-if="has(m)">
          <button
            v-if="ui.dictation.model !== m.file"
            type="button"
            class="action"
            @click="ui.setDictation({ model: m.file })"
          >
            {{ t('settings.ai.models.speech.use') }}
          </button>
          <DropdownMenuRoot :modal="false">
            <DropdownMenuTrigger
              class="icon reveal"
              :aria-label="
                t('settings.ai.models.more', { name: t(`settings.ai.models.speech.size.${m.id}`) })
              "
            >
              <Ellipsis :size="16" :stroke-width="1.8" aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuPortal>
              <DropdownMenuContent class="shiro-menu" align="end" :side-offset="4">
                <DropdownMenuItem class="shiro-menu-item with-icon danger" @select="removing = m">
                  <Trash2 :size="16" :stroke-width="1.8" aria-hidden="true" />{{
                    t('settings.ai.models.remove')
                  }}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenuPortal>
          </DropdownMenuRoot>
        </template>
        <button v-else type="button" class="action" @click="download(m)">
          <Download :size="14" :stroke-width="1.8" aria-hidden="true" />{{
            t('settings.ai.models.download')
          }}
        </button>
      </template>
    </ModelRow>
    <ConfirmDialog
      v-model:open="removeOpen"
      :title="
        removing
          ? t('settings.ai.models.removeTitle', {
              name: t(`settings.ai.models.speech.size.${removing.id}`),
            })
          : ''
      "
      :message="removing ? t('settings.ai.models.speech.removeHint', { mb: n(removing.size) }) : ''"
      :action="t('settings.ai.models.remove')"
      danger
      @confirm="confirmRemove"
    />
  </section>
</template>

<style scoped>
.source {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0 0 6px;
  color: var(--ink-muted);
}
.what {
  flex: 1;
  min-width: 0;
}
.what b {
  display: block;
  font: var(--type-ui-body);
  color: var(--ink);
}
.what small {
  display: block;
  font: var(--type-ui-meta);
}
</style>
