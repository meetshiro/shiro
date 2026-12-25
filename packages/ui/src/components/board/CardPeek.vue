<script setup lang="ts">
import { BookOpenText, PenLine } from 'lucide-vue-next'
import { openingParagraphs } from '@shiro/core'
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { BoardScene } from '../../composables/useBoard'
import { useWorkspaceStore } from '../../stores/workspace'
import MarkdownText from '../base/MarkdownText.vue'

// A peek at a scene from its card on the Board (docs/board, "Hover actions"): its description and the first
// paragraphs of its text, as a reader sees them, with its status, words, point of view and when it
// last changed, so a writer can remember what happens in it without leaving the Board. The button
// shows beside the card's menu under the pointer; Shift and Space on the card open it too. The text
// scrolls, with the wheel, a trackpad or the arrow and Page keys, and fades only where more of it is
// hidden.
const props = defineProps<{
  scene: BoardScene
  number: number | null
  untitled: string
}>()
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ write: [] }>()
const { t, n } = useI18n()
const workspace = useWorkspaceStore()

const title = computed(() => props.scene.node.title || props.untitled)
/** Read only while the peek is open: its content is not drawn otherwise. */
const paragraphs = computed(() => {
  void workspace.version
  const v = workspace.vault
  return v ? openingParagraphs(v.bodyOf(props.scene.node.id)) : []
})
const edited = computed(() => {
  void workspace.version
  const at = workspace.vault?.editedAt(props.scene.node.id)
  if (!at) return ''
  const days = Math.floor((Date.now() - at) / 86_400_000)
  if (days < 1) return t('board.edited.today')
  if (days < 14) return t('board.edited.days', { n: days }, days)
  const weeks = Math.floor(days / 7)
  return t('board.edited.weeks', { n: weeks }, weeks)
})
const facts = computed(() =>
  [
    props.scene.info.status ?? '',
    t('board.wordsLong', { n: n(props.scene.node.words, 'count') }),
    props.scene.info.pov ? t('board.peek.pov', { name: props.scene.info.pov }) : '',
    edited.value,
  ].filter(Boolean),
)
function write() {
  open.value = false
  emit('write')
}

const prose = ref<HTMLElement | null>(null)
/** More of the text above or below what shows, for the fades and the scroll hint. */
const above = ref(false)
const below = ref(false)
function measure() {
  const el = prose.value
  above.value = !!el && el.scrollTop > 1
  below.value = !!el && el.scrollTop + el.clientHeight < el.scrollHeight - 1
}
function setProse(el: unknown) {
  prose.value = el instanceof HTMLElement ? el : null
  measure()
}
/** The arrow and Page keys scroll the text, wherever the focus is in the peek. */
function scrollKeys(e: KeyboardEvent) {
  const el = prose.value
  if (!el || e.altKey || e.ctrlKey || e.metaKey) return
  const page = el.clientHeight - 26
  const by: Record<string, number> = {
    ArrowDown: 52,
    ArrowUp: -52,
    PageDown: page,
    PageUp: -page,
    Home: -el.scrollHeight,
    End: el.scrollHeight,
  }
  const top = by[e.key]
  if (top === undefined) return
  e.preventDefault()
  el.scrollBy({ top, behavior: 'smooth' })
}
</script>

<template>
  <PopoverRoot v-model:open="open">
    <PopoverTrigger
      class="card-act"
      tabindex="-1"
      :aria-label="t('board.peek.label', { title })"
      :title="t('board.peek.tip')"
      data-testid="card-peek"
      @keydown.stop
      @click.stop
      @dblclick.stop
    >
      <BookOpenText :size="14" :stroke-width="1.8" aria-hidden="true" />
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent
        class="card-peek"
        side="right"
        align="start"
        :side-offset="16"
        :align-offset="-8"
        :collision-padding="12"
        :aria-label="t('board.peek.label', { title })"
        data-testid="card-peek-content"
        @keydown.enter.prevent="write"
        @keydown="scrollKeys"
        @click.stop
        @dblclick.stop
      >
        <h3 class="head">
          <span v-if="number !== null" class="num">{{ number }}</span>
          <span class="name">{{ title }}</span>
        </h3>
        <p class="facts">
          <span v-for="f in facts" :key="f">{{ f }}</span>
        </p>
        <MarkdownText
          v-if="scene.info.synopsis"
          class="synopsis"
          :text="scene.info.synopsis"
          compact
        />
        <div
          v-if="paragraphs.length"
          :ref="setProse"
          class="prose"
          :class="{ above, below }"
          data-testid="card-peek-prose"
          @scroll.passive="measure"
        >
          <p v-for="(p, i) in paragraphs" :key="i">{{ p }}</p>
        </div>
        <p v-else class="none">{{ t('board.peek.empty') }}</p>
        <div class="foot">
          <span class="keys" aria-hidden="true"
            ><template v-if="above || below"><kbd>↑↓</kbd>{{ t('board.peek.scroll') }}</template
            ><kbd>↵</kbd>{{ t('board.peek.openKey') }}<kbd>Esc</kbd
            >{{ t('board.peek.close') }}</span
          >
          <button
            type="button"
            class="shiro-button primary"
            data-testid="card-peek-write"
            @click="write"
          >
            <PenLine :size="14" :stroke-width="1.8" aria-hidden="true" />{{ t('board.open') }}
          </button>
        </div>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>

<!-- Unscoped: Reka draws the popover's content inside a wrapper of its own. -->
<style>
.card-peek {
  z-index: 45;
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: min(380px, calc(100 * var(--vw) - 24px));
  padding: 16px 18px 14px;
  border-radius: var(--radius-card);
  background: var(--lift);
  box-shadow:
    0 0 0 1px var(--edge),
    var(--shadow-float);
  color: var(--ink);
  font: var(--type-ui-body);
}
.card-peek .head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 0;
  font: var(--type-card-title);
  text-wrap: balance;
}
.card-peek .num {
  font: var(--type-ui-caption);
  color: var(--ink-faint);
  font-variant-numeric: tabular-nums;
}
.card-peek .facts {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 12px;
  margin: 0;
  font: var(--type-ui-caption);
  color: var(--ink-faint);
  font-variant-numeric: tabular-nums;
}
.card-peek .synopsis {
  margin: 0;
  font: var(--type-synopsis);
  color: var(--ink-muted);
}
/* The text as the manuscript sets it, a size down, scrolling, fading at an edge with more past it. */
.card-peek .prose {
  --fade-top: 0px;
  --fade-bottom: 0px;
  max-height: min(312px, calc(100 * var(--vh) - 300px));
  margin-right: -10px;
  padding-right: 10px;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  font: normal 400 16px/26px var(--font-serif);
  mask-image: linear-gradient(
    transparent,
    black var(--fade-top),
    black calc(100% - var(--fade-bottom)),
    transparent
  );
}
.card-peek .prose.above {
  --fade-top: 28px;
}
.card-peek .prose.below {
  --fade-bottom: 48px;
}
.card-peek .prose p {
  margin: 0;
  text-indent: 1.2em;
}
.card-peek .prose p:first-child {
  text-indent: 0;
}
.card-peek .none {
  margin: 0;
  color: var(--ink-faint);
}
.card-peek .foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 10px;
  border-top: 1px solid var(--line);
}
.card-peek .keys {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font: var(--type-ui-caption);
  color: var(--ink-faint);
}
.card-peek .keys kbd {
  padding: 0 4px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-sm);
  font: var(--type-ui-caption);
  color: var(--ink-muted);
}
.card-peek .keys kbd:not(:first-child) {
  margin-left: 8px;
}
.card-peek .foot .shiro-button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
</style>
