<script setup lang="ts">
import { X } from 'lucide-vue-next'
import { computed, onBeforeUnmount, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import IconButton from '../base/IconButton.vue'
import AgentFace from '../write/AgentFace.vue'
import { agentBrand } from '../write/agentBrand'
import { useRelativeTime } from '../../composables/useRelativeTime'
import { ENTRY_NOTES, useAgentNewsStore } from '../../stores/agentNews'

/**
 * What an outside agent changed in a Notebook page since the writer last looked (agentNews), as a
 * soft line under the page's tools in the agent's colour, as Write says it under a scene's title:
 * who, which fields, when. The fields themselves wash in its colour with its face by their name
 * and what they held before (AgentFieldMark); Show brings the first one into view. Closing it, or
 * moving on to another page after it showed, makes it seen: the row's dot in the outline goes.
 */
const props = defineProps<{ entry: string }>()
const { t, locale } = useI18n()
const ago = useRelativeTime()
const news = useAgentNewsStore()

const item = computed(() => news.entryOf(props.entry))
const by = computed(() => item.value?.by || t('alternatives.anAgent'))
const tone = computed(() => agentBrand(by.value).tone)
const keys = computed(() => Object.keys(item.value?.fields ?? {}))
const head = computed(() => {
  const i = item.value
  if (!i) return ''
  if (i.page === 'added') return t('agentNews.entry.added', { by: by.value })
  if (!keys.value.length) return t('agentNews.entry.changed', { by: by.value })
  const names = new Intl.ListFormat(locale.value, { type: 'conjunction' }).format(
    keys.value.map((k) => news.entryFieldName(k)),
  )
  return t('agentNews.entry.changedFields', { by: by.value, fields: names })
})

function seen() {
  news.markEntrySeen(props.entry)
}
/** Brings the first changed field into view, where its wash and mark say what it held. */
function show() {
  const key = keys.value[0]
  if (!key) return
  const sel = key === ENTRY_NOTES ? '[data-entry-notes]' : `[data-field="${CSS.escape(key)}"]`
  document
    .querySelector<HTMLElement>(`[data-entry-page="${CSS.escape(props.entry)}"] ${sel}`)
    ?.scrollIntoView({ block: 'center', behavior: 'smooth' })
}

// Seen once it showed a moment and the writer moved on to another page.
let shownAt = Date.now()
const SHOWN_MS = 1500
watch(
  () => props.entry,
  (_now, before) => {
    if (before && Date.now() - shownAt >= SHOWN_MS) news.markEntrySeen(before)
    shownAt = Date.now()
  },
)
// Shown since it came: a newer change starts the count again.
watch(
  () => item.value?.at,
  () => (shownAt = Date.now()),
)
onBeforeUnmount(() => {
  if (item.value && Date.now() - shownAt >= SHOWN_MS) news.markEntrySeen(props.entry)
})
</script>

<template>
  <section
    v-if="item"
    class="entry-news"
    :data-agent="tone"
    role="status"
    :aria-label="head"
    data-testid="entry-agent-news"
  >
    <AgentFace :name="by" :size="24" />
    <p class="line">
      <span class="head">{{ head }}</span>
      <span class="when">{{ ago(item.at) }}</span>
    </p>
    <button
      v-if="keys.length"
      type="button"
      class="shiro-button small"
      data-testid="entry-agent-news-show"
      @click="show"
    >
      {{ t('agentNews.show') }}
    </button>
    <IconButton
      class="close"
      :label="t('states.dismiss')"
      :size="28"
      data-testid="entry-agent-news-close"
      @click="seen"
    >
      <X :size="16" :stroke-width="1.8" aria-hidden="true" />
    </IconButton>
  </section>
</template>

<style scoped>
/* The line under a scene's title, made small: a wash of the agent's colour, its face, the words. */
.entry-news {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0 0 16px;
  padding: 6px 6px 6px 8px;
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--agent) 8%, var(--sheet));
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--agent) 18%, transparent);
  color: var(--ink);
  font: var(--type-ui-body);
  animation: entry-news-in var(--dur-enter, 220ms) var(--ease) both;
}
.line {
  display: flex;
  flex: 1;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 8px;
  min-width: 0;
  margin: 0;
}
.head {
  font: var(--type-ui-body-strong);
  overflow-wrap: anywhere;
}
.when {
  color: var(--ink-muted);
  font: var(--type-ui-meta);
}
.entry-news .shiro-button {
  flex: none;
  background: var(--lift);
  box-shadow: 0 0 0 1px var(--edge);
}
.entry-news .shiro-button:hover {
  background: var(--hover);
}
.close {
  flex: none;
}
@keyframes entry-news-in {
  from {
    opacity: 0;
    transform: translateY(-4px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .entry-news {
    animation: none;
  }
}
</style>
