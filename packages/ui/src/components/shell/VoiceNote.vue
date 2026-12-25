<script setup lang="ts">
/**
 * A voice message in the conversation: the shape of its sound, its length, and Play where its
 * recording is, which is only the device it was made on (docs/ai/chat-voice.md).
 */
import type { VoiceNote } from '@shiro/ai'
import { Pause, Play } from 'lucide-vue-next'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { memoClock } from '../../dictation/memo'
import { recordingOf } from '../../voice/notes'

const props = defineProps<{
  note: Pick<VoiceNote, 'seconds' | 'peaks'> & { id?: string }
  /** Still being written out: no recording to play yet. */
  pending?: boolean
}>()
const { t } = useI18n()

const here = ref<boolean | null>(null)
const playing = ref(false)
/** How far the recording has played, 0 to 1. */
const played = ref(0)
let audio: HTMLAudioElement | null = null
let url = ''

watch(
  () => props.note.id,
  async (id) => {
    here.value = id ? !!(await recordingOf(id)) : null
  },
  { immediate: true },
)

function drop() {
  audio?.pause()
  audio = null
  if (url) URL.revokeObjectURL(url)
  url = ''
  playing.value = false
}
async function toggle() {
  if (audio) {
    if (audio.paused) void audio.play().catch(() => {})
    else audio.pause()
    return
  }
  const rec = props.note.id ? await recordingOf(props.note.id) : null
  if (!rec) return void (here.value = false)
  url = URL.createObjectURL(new Blob([rec.data.slice().buffer], { type: rec.mime }))
  const a = new Audio(url)
  audio = a
  a.onplay = () => (playing.value = true)
  a.onpause = () => (playing.value = false)
  a.ontimeupdate = () =>
    (played.value = Math.min(1, a.currentTime / Math.max(props.note.seconds, 0.1)))
  a.onended = () => {
    played.value = 0
    drop()
  }
  void a.play().catch(drop)
}
onBeforeUnmount(drop)

const clock = computed(() => memoClock(props.note.seconds))
const lit = computed(() => Math.round(played.value * props.note.peaks.length))
</script>

<template>
  <div
    class="voice-note"
    :class="{ pending }"
    role="group"
    :aria-label="t('shiro.voice.message', { time: clock })"
    data-testid="voice-note"
  >
    <button
      type="button"
      class="voice-play"
      :disabled="pending || here === false"
      :aria-label="playing ? t('shiro.voice.pause') : t('shiro.voice.play')"
      :title="here === false ? t('shiro.voice.elsewhere') : undefined"
      data-testid="voice-play"
      @click="toggle"
    >
      <Pause v-if="playing" :size="14" :stroke-width="1.8" aria-hidden="true" />
      <Play v-else :size="14" :stroke-width="1.8" aria-hidden="true" />
    </button>
    <span class="voice-wave" aria-hidden="true">
      <i
        v-for="(p, i) in note.peaks"
        :key="i"
        :class="{ lit: i < lit }"
        :style="{ height: `${Math.max(12, Math.round(p * 100))}%` }"
      />
    </span>
    <span class="voice-clock">{{ clock }}</span>
  </div>
</template>

<style scoped>
.voice-note {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 36px;
  padding: 0 12px 0 6px;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
  color: var(--ink-muted);
}
.voice-note.pending {
  opacity: 0.6;
}
.voice-play {
  display: inline-grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border: 0;
  border-radius: var(--radius-pill);
  background: var(--sheet);
  color: var(--ink);
}
.voice-play:disabled {
  background: transparent;
  color: var(--ink-faint);
}
.voice-play:not(:disabled):hover {
  color: var(--ai);
}
.voice-wave {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  height: 20px;
}
.voice-wave i {
  width: 2px;
  border-radius: 1px;
  background: var(--ink-faint);
}
.voice-wave i.lit {
  background: var(--ai);
}
.voice-clock {
  font: var(--type-ui-caption);
  font-variant-numeric: tabular-nums;
}
</style>
