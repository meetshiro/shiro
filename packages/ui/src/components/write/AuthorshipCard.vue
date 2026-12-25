<script setup lang="ts">
import type { AuthorEvent, AuthorKind } from '@shiro/core'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { KIND_COLOR, KNOWN_SOURCES } from '../../authorship'
import { pageWindow } from '../../uiZoom'

// What a passage is, under the pointer in the provenance overlay: how it arrived, from where or
// which model, and when.
const props = defineProps<{
  kind: string
  event: AuthorEvent | null
  /** Where the passage is, in the page's own pixels: the editor reads it through uiZoom. */
  x: number
  y: number
  /** Cloud books: who wrote it, by the name the project knows them by. */
  by?: string | null
}>()
const { t, d } = useI18n()

const kind = computed(() => props.kind as AuthorKind)
const source = (src: string) => (KNOWN_SOURCES.includes(src) ? t(`authorship.src.${src}`) : src)
const facts = computed(() => {
  const e = props.event
  if (!e) return []
  const out: string[] = []
  if (e.via && e.via !== 'paste') out.push(t(`authorship.via.${e.via}`))
  if (e.src) out.push(e.o === 'pasted' ? t('authorship.from', { src: source(e.src) }) : e.src)
  if (e.at) out.push(d(new Date(e.at), 'long'))
  return out
})
const style = computed(() => {
  const win = pageWindow()
  return {
    left: `${Math.min(Math.max(props.x, 150), win.width - 150)}px`,
    top: `${Math.min(props.y, win.height - 96)}px`,
  }
})
</script>

<template>
  <Teleport to="body">
    <div class="au-card" role="tooltip" :style="style" data-testid="authorship-card">
      <p class="head">
        <span class="dot" :style="{ background: KIND_COLOR[kind] }" aria-hidden="true" />
        {{ t(`authorship.long.${kind}`) }}
      </p>
      <p v-if="by" class="facts" data-testid="authorship-by">
        {{ t('whoWrote.by', { name: by }) }}
      </p>
      <p v-if="facts.length" class="facts">{{ facts.join(' · ') }}</p>
      <p class="hint">{{ t(`authorship.hints.${kind}`) }}</p>
    </div>
  </Teleport>
</template>

<style scoped>
.au-card {
  position: fixed;
  z-index: 45;
  width: max-content;
  max-width: 280px;
  padding: 10px 12px;
  transform: translateX(-50%);
  border-radius: var(--radius-lg);
  background: var(--sheet);
  box-shadow: var(--shadow-float);
  pointer-events: none;
  animation: au-in 140ms ease-out;
}
.au-card p {
  margin: 0;
}
.head {
  display: flex;
  align-items: center;
  gap: 8px;
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.dot {
  width: 8px;
  height: 8px;
  flex: none;
  border-radius: 50%;
}
.facts {
  margin-top: 4px !important;
  padding-left: 16px;
  font: var(--type-ui-body);
  color: var(--ink);
}
.hint {
  margin-top: 2px !important;
  padding-left: 16px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
@keyframes au-in {
  from {
    opacity: 0;
    transform: translate(-50%, -4px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .au-card {
    animation: none;
  }
}
</style>
