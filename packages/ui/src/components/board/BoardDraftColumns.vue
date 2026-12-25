<script setup lang="ts">
import { isLoose, outlineText } from '@shiro/ai'
import { Check, X } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'
import { useBoardRights } from '../../composables/useBoardRights'
import { useBoardReviewStore } from '../../stores/boardReview'
import { useOutlineDraftStore } from '../../stores/outlineDraft'
import { useShiroStore } from '../../stores/shiro'
import { useUiStore } from '../../stores/ui'
import { useWaitingCards } from '../../composables/useWaitingCards'
import { useBoardStore } from '../../stores/board'
import AiMark from '../base/AiMark.vue'
import BoardCard from './BoardCard.vue'
import IconButton from '../base/IconButton.vue'
import KeepMarks from '../base/KeepMarks.vue'

// The outline Shiro proposes, as dashed columns after the book's own (docs/board, "Outline";
// docs/review): each chapter keeps or goes from its head, each scene from the ✓ ✕ at its card's
// bottom right, and everything from the review pill. Nothing here is in the book yet. Shiro's mark
// in the head opens the conversation the outline came from, to change it by talking.
const { t } = useI18n()
const draft = useOutlineDraftStore()
const review = useBoardReviewStore()
const shiro = useShiroStore()
const ui = useUiStore()
const rights = useBoardRights()

// Each waiting scene is the Board's own card, as it will be once kept, dashed in Shiro's colour.
const cards = useWaitingCards()
const board = useBoardStore()

/** What a chapter is called: its name, or "No chapter" for scenes outside chapters. */
const nameOf = (c: { title: string }) => (isLoose(c) ? t('board.outline.noChapter') : c.title)

function discuss() {
  const from = draft.from
  if (from && from === shiro.conv.id) return void (ui.shiroOpen = true)
  if (from && shiro.list.some((c) => c.id === from)) {
    shiro.open(from)
    ui.shiroOpen = true
    return
  }
  const o = draft.current()
  if (!o) return
  void shiro
    .discussIdeas({
      title: t('starts.outline.title'),
      ask: t('board.outline.discussAsk'),
      answer: `${t('board.outline.discussAnswer')}\n\n${outlineText(o)}`,
    })
    .then(() => (draft.from = shiro.conv.id))
}
</script>

<template>
  <section
    v-for="(c, ci) in draft.chapters"
    :key="c.key"
    class="draft-column"
    role="listitem"
    :aria-label="
      c.part
        ? t('board.outline.chapterInPart', { title: nameOf(c), part: c.part })
        : t('board.outline.chapter', { title: nameOf(c) })
    "
    data-testid="draft-column"
  >
    <header class="draft-head">
      <button
        type="button"
        class="draft-tag"
        :title="t('board.outline.discuss')"
        data-testid="outline-discuss"
        @click="discuss"
      >
        <AiMark :size="13" />{{ t('board.suggest.tag') }}
      </button>
      <!-- A part's name heads its first chapter; the chapters after it in the part keep the line,
           so their titles stay level. -->
      <span
        v-if="draft.chapters.some((x) => x.part)"
        class="draft-part"
        :class="{ again: !c.part || draft.chapters[ci - 1]?.part === c.part }"
        aria-hidden="true"
        data-testid="draft-part"
        >{{ c.part || '\u00a0' }}</span
      >
      <div class="draft-row">
        <span v-if="draft.headOf(c).number" class="draft-num" data-testid="draft-number">{{
          draft.headOf(c).number
        }}</span>
        <h2 class="draft-title" :class="{ none: isLoose(c) }">
          {{ isLoose(c) ? nameOf(c) : draft.headOf(c).title }}
        </h2>
        <button
          v-if="rights.book"
          type="button"
          class="shiro-button small keep-chapter"
          :disabled="review.busy"
          data-testid="draft-keep"
          @click="review.keepChapter(c.key)"
        >
          <Check :size="14" :stroke-width="2.2" aria-hidden="true" />{{
            t(isLoose(c) ? 'board.outline.keepLoose' : 'board.outline.keep')
          }}
        </button>
        <IconButton
          :label="t('board.outline.discardChapter', { title: nameOf(c) })"
          :size="26"
          data-testid="draft-dismiss"
          @click="review.discardChapter(c.key)"
        >
          <X :size="15" aria-hidden="true" />
        </IconButton>
      </div>
    </header>
    <div
      v-for="s in c.scenes"
      :key="s.key"
      class="draft-card"
      :class="{ lit: review.lit === s.key }"
      tabindex="-1"
      :data-waiting="s.key"
      data-testid="draft-scene"
    >
      <BoardCard
        :scene="cards.sceneOf(s)"
        :number="cards.numberOf(s)"
        :untitled="t('write.untitled')"
        :face="board.face"
        waiting
      />
      <KeepMarks
        class="marks"
        :no-keep="!rights.book"
        :busy="review.busy"
        :keep-label="t('board.outline.keepScene', { title: s.title })"
        :discard-label="t('board.outline.discardScene', { title: s.title })"
        @keep="review.keepScene(c.key, s.key)"
        @discard="review.discard(s.key)"
      />
    </div>
  </section>
</template>

<style scoped>
.draft-column {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  min-height: 80px;
}
.draft-head {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 2px 8px;
  border-bottom: 1.5px dashed color-mix(in srgb, var(--ai) 55%, var(--line));
}
.draft-tag {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  gap: 4px;
  padding: 0;
  border: 0;
  background: none;
  font: var(--type-ui-caption);
  color: var(--ai);
  cursor: pointer;
}
.draft-tag:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.draft-part {
  font: var(--type-ui-caption);
  color: var(--ink-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.draft-part.again {
  visibility: hidden;
}
.draft-row {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}
.draft-num {
  flex: none;
  font: var(--type-mono-count);
  font-variant-numeric: tabular-nums;
  color: var(--ink-faint);
}
.draft-title {
  flex: 1;
  min-width: 0;
  margin: 0;
  font: var(--type-ui-heading);
  color: var(--ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.draft-title.none {
  color: var(--ink-faint);
}
.keep-chapter {
  flex: none;
  color: var(--ai);
  background: var(--ai-soft);
}
.keep-chapter:hover {
  background: color-mix(in srgb, var(--ai) 16%, var(--ai-soft));
}
.draft-card {
  position: relative;
  border-radius: 10px;
  outline: none;
}
.draft-card.lit,
.draft-card:focus-visible {
  outline: 2px solid var(--ai);
  outline-offset: 2px;
}
/* ✓ ✕ at the card's bottom right: on hover, focus or when lit; always on touch. */
.marks {
  position: absolute;
  right: 6px;
  bottom: 6px;
  opacity: 0;
  pointer-events: none;
  transition: opacity var(--dur-press) var(--ease);
}
.draft-card:hover .marks,
.draft-card:focus-within .marks,
.draft-card.lit .marks {
  opacity: 1;
  pointer-events: auto;
}
@media (hover: none) {
  .marks {
    position: static;
    align-self: flex-end;
    opacity: 1;
    pointer-events: auto;
  }
}
</style>
