<script setup lang="ts">
import {
  HIGHLIGHT_COLORS,
  bookMarkers,
  markerTally,
  readHighlightKey,
  type HighlightColor,
  type SceneMarkers,
} from '@shiro/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWorkspaceStore } from '../../stores/workspace'

// Markers in the book: every TK placeholder and highlight of the manuscript, scene by scene,
// filtered by kind or colour, each opening its place in Write. The colour key names what each
// colour means in this project, and the selection toolbar shows those names.
type Filter = 'all' | 'tk' | HighlightColor
/** Whose markers: these scenes, or the whole project's when left out. */
const props = defineProps<{ docs?: string[] }>()
const emit = defineEmits<{
  open: [scene: string, text: string, nth: number]
}>()
const { t } = useI18n()
const workspace = useWorkspaceStore()
const filter = ref<Filter>('all')
const naming = ref(false)

const all = computed<SceneMarkers[]>(() => {
  void workspace.version
  void workspace.textChange
  const v = workspace.vault
  if (!v) return []
  const list = bookMarkers(v, { kinds: ['tk', 'highlight'] })
  const docs = props.docs
  return docs ? list.filter((s) => docs.includes(s.id)) : list
})
const tally = computed(() => markerTally(all.value))
const shown = computed(() =>
  all.value
    .map((s) => ({
      ...s,
      markers: s.markers.filter((m) =>
        filter.value === 'all'
          ? true
          : filter.value === 'tk'
            ? m.kind === 'tk'
            : m.kind === 'highlight' && m.color === filter.value,
      ),
    }))
    .filter((s) => s.markers.length),
)

const key = computed(() => {
  void workspace.version
  return readHighlightKey(workspace.vault?.project.highlights)
})
const colourName = (c: HighlightColor) => t(`markers.colors.${c}`)
/**
 * What the writer is typing in a colour's name, until it is saved. The panel redraws whenever the
 * book changes (a save, a count); without this, a redraw put the saved name back in the field and
 * the name being typed was lost.
 */
const drafts = ref<Partial<Record<HighlightColor, string>>>({})
async function rename(c: HighlightColor, name: string) {
  const v = workspace.vault
  if (!v) return
  const next = { ...key.value, [c]: name.trim() }
  if (!name.trim()) delete next[c]
  await v.saveProject({ highlights: readHighlightKey(next) })
  workspace.touch()
  const rest = { ...drafts.value }
  delete rest[c]
  drafts.value = rest
}

const short = (s: string) => (s.length > 80 ? `${s.slice(0, 80)}…` : s) || '…'
</script>

<template>
  <aside class="markers-panel" :aria-label="t('markers.title')" data-testid="markers-panel">
    <div class="filters" role="radiogroup" :aria-label="t('markers.filter')">
      <button
        type="button"
        role="radio"
        :aria-checked="filter === 'all'"
        :class="{ on: filter === 'all' }"
        @click="filter = 'all'"
      >
        {{ t('markers.all', { n: tally.all }) }}
      </button>
      <button
        type="button"
        role="radio"
        :aria-checked="filter === 'tk'"
        :class="{ on: filter === 'tk' }"
        :disabled="!tally.tk"
        @click="filter = 'tk'"
      >
        {{ t('markers.tk', { n: tally.tk }) }}
      </button>
      <button
        v-for="c in HIGHLIGHT_COLORS"
        :key="c"
        type="button"
        role="radio"
        class="colour"
        :aria-checked="filter === c"
        :class="{ on: filter === c }"
        :disabled="!tally.colors[c]"
        :title="
          key[c]
            ? t('markers.colorMeaning', { color: colourName(c), meaning: key[c] })
            : colourName(c)
        "
        :data-testid="`markers-filter-${c}`"
        @click="filter = c"
      >
        <span class="dot" :data-color="c" aria-hidden="true" />
        <span class="sr-only">{{ colourName(c) }}</span>
        {{ tally.colors[c] }}
      </button>
    </div>

    <p v-if="!tally.all" class="empty">{{ t('markers.empty') }}</p>
    <section v-for="s in shown" :key="s.id">
      <h3>
        {{ s.title || t('write.untitled') }}
        <small v-if="s.chapter">{{ s.chapter }}</small>
      </h3>
      <button
        v-for="m in s.markers"
        :key="`${m.at}`"
        type="button"
        class="item"
        data-testid="marker-item"
        @click="emit('open', s.id, m.text, m.nth)"
      >
        <span v-if="m.kind === 'tk'" class="tk">TK</span>
        <span v-else class="dot" :data-color="m.color" aria-hidden="true" />
        <span v-if="m.kind === 'highlight' && m.color" class="sr-only">{{
          colourName(m.color)
        }}</span>
        {{ short(m.kind === 'tk' ? m.text.replace(/^\[\[TK:?\s*|\]\]$/g, '') || 'TK' : m.text) }}
      </button>
    </section>

    <details
      class="key"
      :open="naming"
      @toggle="naming = ($event.target as HTMLDetailsElement).open"
    >
      <summary>{{ t('markers.key') }}</summary>
      <p class="hint">{{ t('markers.keyHint') }}</p>
      <label v-for="c in HIGHLIGHT_COLORS" :key="c" class="name">
        <span class="dot" :data-color="c" aria-hidden="true" />
        <span class="sr-only">{{ colourName(c) }}</span>
        <input
          :value="drafts[c] ?? key[c] ?? ''"
          :placeholder="colourName(c)"
          :aria-label="t('markers.keyFor', { color: colourName(c) })"
          maxlength="40"
          @input="drafts = { ...drafts, [c]: ($event.target as HTMLInputElement).value }"
          @change="rename(c, ($event.target as HTMLInputElement).value)"
        />
      </label>
    </details>
  </aside>
</template>

<style scoped>
.markers-panel {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 0 var(--space-4) 24px;
  font: var(--type-ui-body);
  color: var(--ink);
}
.filters {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-bottom: 8px;
}
.filters button {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border: 0;
  border-radius: var(--radius-sm);
  background: var(--sheet-sunken);
  color: var(--ink);
  font: var(--type-ui-body);
  cursor: pointer;
}
.filters button.on {
  border-color: var(--ink);
  background: var(--sheet-sunken);
}
.filters button:disabled {
  opacity: 0.45;
  cursor: default;
}
h3 {
  display: flex;
  align-items: baseline;
  gap: 6px;
  margin: 12px 0 4px;
  font: var(--type-overline);
  color: var(--ink-muted);
}
h3 small {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.item {
  display: flex;
  align-items: baseline;
  gap: 6px;
  width: 100%;
  padding: 4px 8px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}
.item:hover,
.item:focus-visible {
  background: var(--sheet-sunken);
}
.tk {
  flex: none;
  font: var(--type-overline);
  color: var(--label-plum);
}
.dot {
  flex: none;
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 50%;
}
.dot[data-color='yellow'] {
  background: color-mix(in srgb, var(--label-ochre) 70%, transparent);
}
.dot[data-color='green'] {
  background: color-mix(in srgb, var(--label-moss) 70%, transparent);
}
.dot[data-color='blue'] {
  background: color-mix(in srgb, var(--label-indigo) 70%, transparent);
}
.dot[data-color='red'] {
  background: color-mix(in srgb, var(--label-vermilion) 70%, transparent);
}
.dot[data-color='purple'] {
  background: color-mix(in srgb, var(--label-plum) 70%, transparent);
}
.key {
  margin-top: 16px;
  padding-top: 8px;
}
.key summary {
  cursor: pointer;
  color: var(--ink-muted);
}
.hint {
  margin: 6px 0;
  color: var(--ink-muted);
}
.name {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 4px 0;
}
.name input {
  flex: 1;
  min-width: 0;
  padding: 3px 6px;
  border: 1px solid var(--field-edge);
  border-radius: var(--radius-sm);
  background: var(--paper);
  color: var(--ink);
  font: var(--type-ui-body);
}
.icon {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink-muted);
}
.empty {
  color: var(--ink-muted);
}
</style>
