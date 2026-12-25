<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useWorkspaceStore } from '../../stores/workspace'
import type { StartForm } from './useStartForm'

// The inputs of a start the composer's text box does not hold (picked 2026-11-23): each a compact
// row under the box, its label on the left. Choices are pills; another text input is a small box.
const props = defineProps<{ form: StartForm }>()
const { t } = useI18n()
const workspace = useWorkspaceStore()
const f = props.form
</script>

<template>
  <div v-if="f.rest.value.length" class="start-fields">
    <div
      v-for="i in f.rest.value"
      :key="i.id"
      class="field"
      :class="{ wide: i.type === 'text' }"
      :data-input="i.id"
    >
      <span :id="`start-${i.id}`" class="label"
        >{{ i.label }}<span v-if="f.source(i)" class="from">{{ f.source(i) }}</span
        ><span v-else-if="i.optional" class="from quiet">{{ t('starts.optional') }}</span></span
      >
      <textarea
        v-if="i.type === 'text'"
        class="text"
        rows="2"
        :aria-labelledby="`start-${i.id}`"
        :placeholder="i.placeholder"
        :value="String(f.values.value[i.id] ?? '')"
        :lang="workspace.vault?.project.language"
        :data-testid="`start-input-${i.id}`"
        @input="f.set(i.id, ($event.target as HTMLTextAreaElement).value)"
      />
      <div v-else class="chips" role="group" :aria-labelledby="`start-${i.id}`">
        <button
          v-for="o in i.options"
          :key="o.value"
          type="button"
          class="chip"
          :class="{ on: f.picked(i, o.value) }"
          :aria-pressed="f.picked(i, o.value)"
          :data-testid="`start-option-${i.id}-${o.value}`"
          @click="i.type === 'tags' ? f.toggle(i, o.value) : f.set(i.id, o.value)"
        >
          {{ o.label }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.start-fields {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 10px;
  border-top: 1px solid var(--line);
  font: var(--type-ui-body);
}
.field {
  display: grid;
  grid-template-columns: minmax(64px, auto) 1fr;
  align-items: baseline;
  gap: 4px 10px;
}
.field.wide {
  grid-template-columns: 1fr;
}
.label {
  display: flex;
  flex-direction: column;
  font: var(--type-ui-label);
  color: var(--ink-muted);
}
.field.wide .label {
  flex-direction: row;
  gap: 8px;
  align-items: baseline;
}
.from {
  font: var(--type-ui-meta);
  color: var(--ai);
}
.from.quiet {
  color: var(--ink-faint);
}
.text {
  width: 100%;
  padding: 6px 8px;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-body);
  resize: vertical;
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.chip {
  padding: 2px 10px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--sheet);
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  cursor: pointer;
}
.chip:hover {
  color: var(--ink);
  background: var(--hover);
}
.chip.on {
  border-color: var(--ai);
  background: var(--ai-soft);
  color: var(--ai);
}
.chip:focus-visible,
.text:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
</style>
