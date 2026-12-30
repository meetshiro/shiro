<script setup lang="ts">
import { Pause, Play, X } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Download } from '../../backend/types'
import ModelRow from './ModelRow.vue'

const props = defineProps<{ name: string; transfer: Download; size?: number }>()
defineEmits<{ pause: []; resume: []; cancel: [] }>()
const { t } = useI18n()
const total = computed(() => props.transfer.total || props.size || 0)
const percent = computed(() =>
  total.value ? Math.min(100, Math.floor((props.transfer.done / total.value) * 100)) : 0,
)
const gb = (bytes: number) => (bytes / 1024 ** 3).toFixed(1)
const labels = {
  running: 'settings.ai.models.downloading',
  checking: 'settings.ai.models.checking',
  paused: 'settings.ai.models.paused',
  error: 'settings.ai.models.failed',
} as const

let at = Date.now()
const rate = ref(0)
watch(
  () => props.transfer,
  (d, prev) => {
    const now = Date.now()
    const seconds = (now - at) / 1000
    at = now
    if (
      d.waiting ||
      prev.waiting ||
      d.state !== 'running' ||
      prev.state !== 'running' ||
      d.done < prev.done ||
      seconds <= 0
    ) {
      rate.value = 0
      return
    }
    const speed = (d.done - prev.done) / seconds
    rate.value = rate.value ? rate.value * 0.8 + speed * 0.2 : speed
  },
)
function timeLeft() {
  if (!rate.value || !total.value) return null
  const minutes = (total.value - props.transfer.done) / rate.value / 60
  if (minutes < 1) return t('settings.ai.models.leftSoon')
  if (minutes < 90) {
    const n = Math.round(minutes)
    return t('settings.ai.models.leftMinutes', { n }, n)
  }
  const n = Math.round(minutes / 60)
  return t('settings.ai.models.leftHours', { n }, n)
}
const progress = computed(() => {
  const d = props.transfer
  if (d.state === 'error') return [t(labels.error), d.error].filter(Boolean).join(' · ')
  return [
    d.waiting ? t('settings.ai.models.waitingConnection') : t(labels[d.state]),
    d.error,
    total.value && t('settings.ai.models.progress', { done: gb(d.done), total: gb(total.value) }),
    !d.waiting && timeLeft(),
  ]
    .filter(Boolean)
    .join(' · ')
})
</script>

<template>
  <ModelRow :name="name">
    <template #meta>
      <span role="status" :class="{ failed: transfer.state === 'error' }">{{ progress }}</span>
    </template>
    <template #end>
      <button
        v-if="transfer.state === 'running' || transfer.state === 'checking'"
        type="button"
        class="icon"
        :aria-label="t('settings.ai.models.pause')"
        @click="$emit('pause')"
      >
        <Pause :size="14" :stroke-width="1.8" />
      </button>
      <button
        v-else-if="transfer.state === 'paused' || transfer.state === 'error'"
        type="button"
        class="icon"
        :aria-label="t('settings.ai.models.resume')"
        @click="$emit('resume')"
      >
        <Play :size="14" :stroke-width="1.8" />
      </button>
      <button
        type="button"
        class="icon"
        :aria-label="t('settings.ai.models.cancel')"
        @click="$emit('cancel')"
      >
        <X :size="14" :stroke-width="1.8" />
      </button>
    </template>
    <template #below>
      <div
        class="progress"
        :class="{ paused: transfer.state === 'paused', failed: transfer.state === 'error' }"
        role="progressbar"
        :aria-label="name"
        :aria-valuenow="total ? percent : undefined"
      >
        <span class="bar"><i :style="{ width: percent + '%' }" /></span>
        <small v-if="total">{{ percent }}%</small>
      </div>
    </template>
  </ModelRow>
</template>

<style scoped>
.failed {
  color: var(--danger);
  overflow-wrap: anywhere;
}
</style>
