<script setup lang="ts">
import { manyList, manyText, type SetupQuestion } from '@shiro/core'
import { Plus } from 'lucide-vue-next'
import { computed, nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { composing } from '../../composables/composing'

/**
 * A `many` question on a setup screen (docs/start-with-ai, "The steps Shiro writes"): any of its
 * choices, as chips, and the writer's own, added in place. Picked ones are dark, as tropes are.
 */
const props = defineProps<{ q: SetupQuestion; labelledby: string; testid: string }>()
const value = defineModel<string>({ required: true })
const { t } = useI18n()

const on = computed(() => manyList(value.value))
/** The choices, then what the writer added that is no choice. */
const chips = computed(() => [
  ...props.q.choices.map((c) => ({ id: c.id, label: c.label, title: c.description })),
  ...on.value
    .filter((x) => !props.q.choices.some((c) => c.id === x))
    .map((x) => ({ id: x, label: x, title: undefined })),
])
function toggle(id: string) {
  value.value = manyText(
    on.value.includes(id) ? on.value.filter((x) => x !== id) : [...on.value, id],
  )
}

const adding = ref(false)
const draft = ref('')
const field = ref<HTMLInputElement>()
const adder = ref<HTMLButtonElement>()
/** Done with the box by a key: the focus goes back to Add, never off the sheet. */
const backToAdd = () => void nextTick(() => adder.value?.focus())
function startAdding() {
  adding.value = true
  void nextTick(() => field.value?.focus())
}
function add() {
  const text = draft.value.trim()
  draft.value = ''
  adding.value = false
  if (!text) return
  const same = props.q.choices.find((c) => c.label.toLowerCase() === text.toLowerCase())
  const id = same?.id ?? text
  if (!on.value.includes(id)) value.value = manyText([...on.value, id])
}
function onKey(e: KeyboardEvent) {
  if (composing(e)) return
  // Enter adds the chip, and stays on this step.
  if (e.key === 'Enter') {
    e.preventDefault()
    add()
    backToAdd()
  } else if (e.key === 'Escape') {
    e.stopPropagation()
    draft.value = ''
    adding.value = false
    backToAdd()
  }
}
</script>

<template>
  <div class="many" role="group" :aria-labelledby="labelledby" :data-testid="testid">
    <button
      v-for="c in chips"
      :key="c.id"
      type="button"
      class="chip"
      :aria-pressed="on.includes(c.id)"
      :title="c.title"
      :data-testid="`${testid}-chip`"
      @click="toggle(c.id)"
    >
      {{ c.label }}
    </button>
    <input
      v-if="adding"
      ref="field"
      v-model="draft"
      class="chip adding"
      :aria-label="t('home.create.setup.addOne')"
      :placeholder="t('home.create.setup.addOne')"
      :data-testid="`${testid}-new`"
      @keydown="onKey"
      @blur="add"
    />
    <button
      v-else
      ref="adder"
      type="button"
      class="chip add"
      :data-testid="`${testid}-add`"
      @click="startAdding"
    >
      <Plus :size="13" :stroke-width="2" aria-hidden="true" />{{ t('home.create.setup.add') }}
    </button>
  </div>
</template>

<style scoped>
.many {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: 1px solid var(--line-strong);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-body);
  padding: 5px 12px;
  border-radius: var(--radius-pill);
  cursor: pointer;
}
.chip:hover {
  background: var(--sheet-sunken);
}
.chip[aria-pressed='true'] {
  background: var(--ink);
  border-color: var(--ink);
  color: var(--sheet);
}
.chip.add {
  border-style: dashed;
  color: var(--ink-muted);
}
.chip.adding {
  width: 220px;
  cursor: text;
  outline: none;
  border-color: var(--ink);
}
</style>
