<script setup lang="ts">
import AiButton from '../base/AiButton.vue'
import { langOf } from '@shiro/core'
import { boardGaps, type Gap } from '@shiro/core'
import { ChevronDown } from 'lucide-vue-next'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBoard } from '../../composables/useBoard'
import { useBoardRights } from '../../composables/useBoardRights'
import { useAiStore } from '../../stores/ai'
import { useBoardStore } from '../../stores/board'
import { useSuggestedScenesStore } from '../../stores/suggestedScenes'
import { useWorkspaceStore } from '../../stores/workspace'
import ModelNote from '../shell/ModelNote.vue'

// Gaps (docs/board, "Gaps"): what the Board notices across the book, in one quiet line above the
// columns. Opened, each gap is a button that rings its scenes and brings the first into view.
// Suggest scenes asks Shiro for the scenes the outline seems to miss; they come back as dashed
// cards in the columns.
const { t, locale } = useI18n()
const workspace = useWorkspaceStore()
const store = useBoardStore()
const board = useBoard()
const ai = useAiStore()
const suggested = useSuggestedScenesStore()
const rights = useBoardRights()

const gaps = computed<Gap[]>(() => {
  void workspace.version
  const v = workspace.vault
  return v ? boardGaps(v.scenes(), board.fields.value) : []
})
const titleOf = (id: string | null) =>
  (id && workspace.vault?.node(id)?.title) || t('write.untitled')
function textOf(g: Gap): string {
  const n = g.scenes.length
  switch (g.kind) {
    case 'away':
      return t('board.gaps.away', { who: g.who, n, title: titleOf(g.after) }, n)
    case 'pov':
      return t('board.gaps.pov', { who: g.who, n, title: titleOf(g.after) }, n)
    case 'flat':
      return t('board.gaps.flat', { n, title: titleOf(g.scenes[0]!) }, n)
    case 'still':
      return t('board.gaps.still', { n, title: titleOf(g.scenes[0]!) }, n)
  }
}
const keyOf = (g: Gap) => `${g.kind}:${'who' in g ? g.who : ''}:${g.scenes[0]}`

const open = ref(false)
const lit = ref<string | null>(null)
function show(g: Gap) {
  const k = keyOf(g)
  if (lit.value === k) {
    lit.value = null
    store.lit = []
    return
  }
  lit.value = k
  store.lit = [...g.scenes]
  store.revealCard(g.scenes[0]!)
}
function close() {
  open.value = false
  lit.value = null
  store.lit = []
}
watch(
  () => workspace.currentId,
  () => close(),
)
// Away from Cards, nothing stays ringed.
onBeforeUnmount(() => (store.lit = []))
// A gap that went away (the writer fixed it) lets go of its scenes.
watch(gaps, (list) => {
  if (lit.value && !list.some((g) => keyOf(g) === lit.value)) {
    lit.value = null
    store.lit = []
  }
})

const canSuggest = computed(
  () => !ai.toolsOff && (workspace.vault?.scenes().length ?? 0) >= 2 && rights.value.any,
)
const shows = computed(
  () => gaps.value.length || suggested.busy || !!suggested.failed || canSuggest.value,
)
function suggest() {
  void suggested.ask(langOf(locale.value))
}
</script>

<template>
  <div v-if="shows" class="gaps" data-testid="board-gaps">
    <div class="line">
      <button
        v-if="gaps.length"
        type="button"
        class="toggle"
        :aria-expanded="open"
        aria-controls="board-gap-list"
        data-testid="gaps-toggle"
        @click="open ? close() : (open = true)"
      >
        <span class="mark" aria-hidden="true" />
        {{ t('board.gaps.count', { n: gaps.length }, gaps.length) }}
        <ChevronDown :size="14" :stroke-width="1.8" :class="{ up: open }" aria-hidden="true" />
      </button>
      <span class="spacer" />
      <ModelNote
        v-if="suggested.failed === 'model'"
        kind="noModel"
        :text="t('board.suggest.failed.model')"
      />
      <span v-else-if="suggested.failed" class="note" role="status">{{
        t(`board.suggest.failed.${suggested.failed}`)
      }}</span>
      <AiButton
        v-if="canSuggest"
        small
        class="tap-tall"
        :busy="suggested.busy"
        data-testid="suggest-scenes"
        @click="suggest"
      >
        {{ suggested.busy ? t('board.suggest.busy') : t('board.suggest.ask') }}
      </AiButton>
    </div>
    <ul v-if="open && gaps.length" id="board-gap-list" class="list">
      <li v-for="g in gaps" :key="keyOf(g)">
        <button
          type="button"
          class="gap"
          :aria-pressed="lit === keyOf(g)"
          :data-gap="g.kind"
          @click="show(g)"
        >
          {{ textOf(g) }}
        </button>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.gaps {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 4px 20px 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.line {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 28px;
}
.spacer {
  flex: 1;
}
.toggle,
.gap {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 8px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.toggle {
  margin-left: -8px;
  color: var(--ink);
}
.toggle:hover,
.gap:hover {
  background: var(--hover);
  color: var(--ink);
}
.toggle .up {
  transform: rotate(180deg);
}
.mark {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--warning);
}
.note {
  color: var(--ink-faint);
}
.list {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 6px;
  margin: 0 0 4px -8px;
  padding: 0;
  list-style: none;
}
.gap {
  background: var(--sheet-sunken);
}
.gap[aria-pressed='true'] {
  background: color-mix(in srgb, var(--warning) 18%, var(--sheet));
  color: var(--ink);
}
@media (max-width: 699px) {
  .gaps {
    padding: 4px var(--space-4) 0;
  }
}
</style>
