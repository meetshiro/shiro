<script setup lang="ts">
import type { LexWord } from '@shiro/core'
import { nextTick, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { pageRect, pageWindow } from '../../uiZoom'

/**
 * A word of one of the World's invented languages, looked up in Write: its part of speech,
 * meaning and pronunciation from the lexicon, and the way to its language. Escape closes.
 * `x` and `y` are where the word is, in the page's own pixels (the editor reads them through
 * uiZoom).
 */
const props = defineProps<{ x: number; y: number; language: string; word: LexWord }>()
const emit = defineEmits<{ open: []; close: [] }>()
const { t, te } = useI18n()
const pos = (p: string) => (te(`world.language.pos.${p}`) ? t(`world.language.pos.${p}`) : p)

const el = ref<HTMLElement>()
const place = ref({ left: props.x, top: props.y + 4 })
onMounted(async () => {
  await nextTick()
  const box = el.value ? pageRect(el.value) : null
  if (box) {
    const { width: w, height: h } = pageWindow()
    place.value = {
      left: Math.max(8, Math.min(props.x, w - box.width - 8)),
      top: props.y + 4 + box.height > h ? Math.max(8, props.y - box.height - 28) : props.y + 4,
    }
  }
  el.value?.querySelector<HTMLElement>('button')?.focus()
})
function onKey(e: KeyboardEvent) {
  if (e.key !== 'Escape') return
  e.preventDefault()
  emit('close')
}
</script>

<template>
  <Teleport to="body">
    <div class="lexicon-backdrop" @mousedown="emit('close')" />
    <div
      ref="el"
      class="shiro-menu lexicon-card"
      role="dialog"
      tabindex="-1"
      :aria-label="t('write.lexicon.title', { word: word.word, name: language })"
      data-testid="lexicon-card"
      :style="{ left: `${place.left}px`, top: `${place.top}px` }"
      @keydown="onKey"
    >
      <header class="head">
        <b>{{ word.word }}</b>
        <span class="note">{{
          word.pos ? t('write.lexicon.posIn', { pos: pos(word.pos), name: language }) : language
        }}</span>
      </header>
      <p v-if="word.meaning" class="meaning">{{ word.meaning }}</p>
      <p v-if="word.say" class="say">{{ word.say }}</p>
      <p v-if="word.note" class="say">{{ word.note }}</p>
      <p v-if="word.loan" class="say">{{ t('write.lexicon.loan') }}</p>
      <button type="button" class="shiro-menu-item open" @click="emit('open')">
        {{ t('write.lexicon.open', { name: language }) }}
      </button>
    </div>
  </Teleport>
</template>

<style scoped>
.lexicon-backdrop {
  position: fixed;
  inset: 0;
  z-index: 49;
}
.lexicon-card {
  position: fixed;
  z-index: 50;
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: min(300px, calc(100 * var(--vw) - 16px));
  outline: none;
}
.head {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 8px;
  padding: 6px 10px 2px;
}
.head b {
  font: var(--type-ui-heading);
  font-family: var(--font-serif);
  font-style: italic;
}
.note,
.say {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.say {
  padding: 0 10px 2px;
}
.meaning {
  margin: 0;
  padding: 2px 10px 4px;
  font: var(--type-ui-body);
  color: var(--ink);
}
.open {
  margin-top: 4px;
}
</style>
