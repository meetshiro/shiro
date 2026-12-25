<script setup lang="ts">
import {
  defaultAnswer,
  mergeValueText,
  type EntryConflicts,
  type FieldAnswer,
  type FieldConflict,
  type NotesAnswer,
} from '@shiro/core'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

// In the review step of Make a series and Add to a series: where two entries that become one
// disagree. Each field shows both values and what to keep (a value per book by default, where one
// can be made); differing notes show both and which to keep (both by default). Folded, with the
// number of differences, so a long review stays short.
const props = defineProps<{
  conflicts: EntryConflicts
  /** The joining book's title. */
  title: string
  /** Unique among the review's rows, for the radio groups' names. */
  uid: string
  fields: Readonly<Record<string, FieldAnswer>>
  notes: NotesAnswer | undefined
}>()
const emit = defineEmits<{ field: [key: string, answer: FieldAnswer]; notes: [NotesAnswer] }>()
const { t, te, n } = useI18n()

const count = computed(() => props.conflicts.fields.length + (props.conflicts.notes ? 1 : 0))
const name = (key: string) => (te(`world.fields.${key}`) ? t(`world.fields.${key}`) : key)
const options = (f: FieldConflict): FieldAnswer[] =>
  f.perBook ? ['perBook', 'series', 'book'] : ['note', 'series', 'book']
const answer = (f: FieldConflict) => {
  const a = props.fields[f.key] ?? defaultAnswer(f)
  return a === 'perBook' && !f.perBook ? 'note' : a
}
const NOTES: NotesAnswer[] = ['add', 'series', 'book']
</script>

<template>
  <details v-if="count" class="diff" data-testid="join-differences">
    <summary>{{ t('home.select.join.differences', { n: n(count, 'count') }, count) }}</summary>
    <fieldset v-for="f in conflicts.fields" :key="f.key" class="field" :data-field="f.key">
      <legend class="legend">{{ name(f.key) }}</legend>
      <p class="values">
        <span>{{ t('home.select.join.inSeries2', { value: mergeValueText(f.into) }) }}</span>
        <span>{{
          t('home.select.join.inBook', { title, value: mergeValueText(f.incoming) })
        }}</span>
      </p>
      <label v-for="a in options(f)" :key="a" class="check">
        <input
          type="radio"
          :name="`${uid}-${f.key}`"
          :value="a"
          :checked="answer(f) === a"
          @change="emit('field', f.key, a)"
        />
        <span>{{ t(`home.select.join.answers.${a}`) }}</span>
      </label>
    </fieldset>
    <fieldset v-if="conflicts.notes" class="field" data-field="notes">
      <legend class="legend">{{ t('home.select.join.notes') }}</legend>
      <p class="values">
        <span class="note">{{
          t('home.select.join.inSeries2', { value: conflicts.notes.into })
        }}</span>
        <span class="note">{{
          t('home.select.join.inBook', { title, value: conflicts.notes.incoming })
        }}</span>
      </p>
      <label v-for="a in NOTES" :key="a" class="check">
        <input
          type="radio"
          :name="`${uid}-notes`"
          :value="a"
          :checked="(notes ?? 'add') === a"
          @change="emit('notes', a)"
        />
        <span>{{ t(`home.select.join.notesAnswers.${a}`, { title }) }}</span>
      </label>
    </fieldset>
  </details>
</template>

<style scoped>
.diff {
  margin: var(--space-2) 0 0 26px;
}
.diff summary {
  width: fit-content;
  border-radius: var(--radius-sm);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  cursor: pointer;
}
.diff summary:hover {
  color: var(--ink);
}
.field {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
  margin: var(--space-3) 0 0;
  padding: 0;
  border: 0;
}
.legend {
  margin: 0 0 2px;
  padding: 0;
  font: var(--type-ui-label);
}
.values {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0 0 var(--space-1);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.values span {
  overflow-wrap: anywhere;
}
/* Notes can be long: three lines of each is enough to tell them apart. */
.note {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  white-space: pre-line;
}
.check {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  font: var(--type-ui-body);
}
</style>
