<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAgentNewsStore } from '../../stores/agentNews'
import { useBoardStore } from '../../stores/board'
import AgentFace from '../write/AgentFace.vue'
import { agentBrand } from '../write/agentBrand'

// What outside agents changed across the book that the writer has not looked at yet, in one quiet
// line above the Board: who, in how many scenes. Its words ring those scenes and bring the first
// into view; "Mark as seen" lets go of all of them at once, for an agent that changed many (each
// scene is otherwise seen one at a time, as the writer looks at it).
const { t, locale } = useI18n()
const news = useAgentNewsStore()
const board = useBoardStore()

const scenes = computed(() => Object.values(news.news).sort((a, b) => b.at.localeCompare(a.at)))
/** The agents behind it, the newest first. */
const agents = computed(() => [
  ...new Set(scenes.value.map((s) => s.by || t('alternatives.anAgent'))),
])
const text = computed(() =>
  t(
    'agentNews.board.changed',
    {
      by: new Intl.ListFormat(locale.value, { type: 'conjunction' }).format(agents.value),
      n: scenes.value.length,
    },
    scenes.value.length,
  ),
)

const lit = ref(false)
function show() {
  lit.value = !lit.value
  board.lit = lit.value ? scenes.value.map((s) => s.scene) : []
  if (lit.value && scenes.value[0]) board.revealCard(scenes.value[0].scene)
}
function unlight() {
  if (!lit.value) return
  lit.value = false
  board.lit = []
}
function seen() {
  unlight()
  news.markAllSeen()
}
// Seen one by one elsewhere, or all gone: nothing stays ringed.
watch(
  () => scenes.value.length,
  (n) => {
    if (!n) unlight()
    else if (lit.value) board.lit = scenes.value.map((s) => s.scene)
  },
)
onBeforeUnmount(unlight)
</script>

<template>
  <div
    v-if="scenes.length"
    class="agent-line"
    :data-agent="agentBrand(agents[0]!).tone"
    role="status"
    data-testid="board-agent-news"
  >
    <AgentFace :name="agents[0]!" :size="18" />
    <button
      type="button"
      class="what"
      :aria-pressed="lit"
      :title="t('agentNews.board.show')"
      data-testid="board-agent-show"
      @click="show"
    >
      {{ text }}
    </button>
    <button type="button" class="shiro-button small" data-testid="board-agent-seen" @click="seen">
      {{ t('agentNews.board.seen') }}
    </button>
  </div>
</template>

<style scoped>
.agent-line {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 28px;
  padding: 4px 20px 0;
  font: var(--type-ui-body);
}
.what {
  padding: 3px 8px;
  margin-left: -2px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: color-mix(in srgb, var(--agent) 62%, var(--ink));
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.what:hover,
.what[aria-pressed='true'] {
  background: color-mix(in srgb, var(--agent) 12%, transparent);
}
.what:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
</style>
