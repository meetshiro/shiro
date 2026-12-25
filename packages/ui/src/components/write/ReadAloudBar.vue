<script setup lang="ts">
import { ChevronDown, Pause, Play, SkipBack, SkipForward, X } from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { useI18n } from 'vue-i18n'
import type { Voice } from '../../speech'
import { SPEECH_RATES } from '../../stores/ui'

// The read aloud player, at the foot of the sheet: the sentence before, play or pause, the
// sentence after, the speed, the voice, where the reading is, and stop.
const props = defineProps<{
  playing: boolean
  rate: number
  voice: Voice | null
  voices: Voice[]
  /** Where the reading is: "Selection", "Scene", "Chapter 2 · scene 3 of 7". */
  where: string
  /** The writer scrolled away from the words being read. */
  away: boolean
  /** Empty once the writer took the keys away. */
  keys: string
}>()
const emit = defineEmits<{
  toggle: []
  skip: [by: -1 | 1]
  rate: [rate: number]
  voice: [id: string]
  back: []
  stop: []
}>()
const { t, n } = useI18n()

function nextRate() {
  const i = SPEECH_RATES.findIndex((r) => r >= props.rate)
  emit('rate', SPEECH_RATES[(i + 1) % SPEECH_RATES.length] ?? 1)
}
// Space plays and pauses from anywhere in the player but its other buttons.
function onKey(e: KeyboardEvent) {
  const el = e.target as HTMLElement
  if (e.key !== ' ' || (el.closest('button') && !el.closest('.play'))) return
  e.preventDefault()
  emit('toggle')
}
</script>

<template>
  <div
    class="read-bar"
    role="toolbar"
    :aria-label="t('read.player')"
    data-testid="read-bar"
    @keydown="onKey"
  >
    <button
      type="button"
      :aria-label="t('read.back')"
      :title="t('read.back')"
      @click="emit('skip', -1)"
    >
      <SkipBack :size="16" :stroke-width="1.8" aria-hidden="true" />
    </button>
    <button
      type="button"
      class="play"
      :aria-label="playing ? t('read.pause') : t('read.play')"
      :title="
        keys
          ? `${playing ? t('read.pause') : t('read.play')} (${keys})`
          : playing
            ? t('read.pause')
            : t('read.play')
      "
      @click="emit('toggle')"
    >
      <Pause v-if="playing" :size="16" :stroke-width="1.8" aria-hidden="true" />
      <Play v-else :size="16" :stroke-width="1.8" aria-hidden="true" />
    </button>
    <button
      type="button"
      :aria-label="t('read.forward')"
      :title="t('read.forward')"
      @click="emit('skip', 1)"
    >
      <SkipForward :size="16" :stroke-width="1.8" aria-hidden="true" />
    </button>
    <button
      type="button"
      class="rate mono-count"
      :aria-label="t('read.speed', { rate: n(rate) })"
      :title="t('read.speedHint')"
      @click="nextRate"
    >
      {{ t('read.rate', { rate: n(rate) }) }}
    </button>
    <DropdownMenuRoot>
      <DropdownMenuTrigger class="voice" :aria-label="t('read.voice', { name: voice?.name ?? '' })">
        <span>{{ voice?.name }}</span>
        <ChevronDown :size="14" :stroke-width="1.8" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent class="shiro-menu read-voices" side="top" :side-offset="8">
          <DropdownMenuRadioGroup
            :model-value="voice?.id"
            @update:model-value="(id) => emit('voice', String(id))"
          >
            <DropdownMenuRadioItem
              v-for="v in voices"
              :key="v.id"
              :value="v.id"
              class="shiro-menu-item"
            >
              {{ v.name }}
              <span class="lang">{{ v.lang }}</span>
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </DropdownMenuRoot>
    <span class="where">{{ where }}</span>
    <button v-if="away" type="button" class="follow" @click="emit('back')">
      {{ t('read.backToReading') }}
    </button>
    <button
      type="button"
      :aria-label="t('read.stop')"
      :title="t('read.stopHint')"
      @click="emit('stop')"
    >
      <X :size="16" :stroke-width="1.8" aria-hidden="true" />
    </button>
  </div>
</template>

<style scoped>
.read-bar {
  display: flex;
  align-items: center;
  gap: 2px;
  max-width: calc(100 * var(--vw) - 32px);
  padding: 4px 6px;
  border-radius: var(--radius-pill);
  background: var(--ink);
  color: var(--on-ink);
  box-shadow: var(--shadow-float);
  font: var(--type-ui-body);
}
.read-bar button,
.read-bar .voice {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-width: 30px;
  height: 30px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  color: inherit;
  font: inherit;
  white-space: nowrap;
}
.read-bar button:hover,
.read-bar .voice:hover,
.read-bar .voice[data-state='open'] {
  background: color-mix(in srgb, var(--on-ink) 14%, transparent);
}
.read-bar :focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
.read-bar .play {
  background: var(--on-ink);
  color: var(--ink);
}
.read-bar .play:hover {
  background: var(--on-ink);
  opacity: 0.9;
}
.rate {
  min-width: 46px;
}
.voice span {
  max-width: 140px;
  overflow: hidden;
  text-overflow: ellipsis;
}
.where {
  padding: 0 8px;
  opacity: 0.7;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.read-bar .follow {
  text-decoration: underline;
}
.read-voices {
  max-height: calc(50 * var(--vh));
  overflow-y: auto;
}
.read-voices .lang {
  margin-left: auto;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
@media (max-width: 699px) {
  .read-bar {
    max-width: none;
    justify-content: space-between;
  }
  .where {
    display: none;
  }
  .voice span {
    max-width: 88px;
  }
}
</style>
