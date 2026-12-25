<script setup lang="ts">
import type { SceneFieldDef } from '@shiro/core'
import { X } from 'lucide-vue-next'
import { computed, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'

// A tags property in a file's details (docs/fields): its values as chips, each with a × while
// pointed at, then a box to add more. Enter or a comma adds what is typed; a name the property
// does not have yet joins its options (`grow`), as keywords join the project's list.
const props = defineProps<{
  def: SceneFieldDef
  values: string[]
  readOnly?: boolean
  inputId?: string
}>()
const emit = defineEmits<{ change: [values: string[]]; grow: [names: string[]] }>()
const { t } = useI18n()
const uid = useId()
const draft = ref('')

const colourOf = (name: string) => props.def.colors?.[name]
const left = computed(() => (props.def.options ?? []).filter((o) => !props.values.includes(o)))

function add(raw = draft.value) {
  draft.value = ''
  const list = [...props.values]
  const fresh: string[] = []
  for (const part of raw.split(',')) {
    const x = part.trim()
    if (!x) continue
    const known = props.def.options?.find((o) => o.toLowerCase() === x.toLowerCase())
    const name = known ?? x
    if (!known && !fresh.includes(name)) fresh.push(name)
    if (!list.includes(name)) list.push(name)
  }
  if (fresh.length) emit('grow', fresh)
  if (list.length !== props.values.length) emit('change', list)
}
const remove = (name: string) =>
  emit(
    'change',
    props.values.filter((x) => x !== name),
  )
function onKey(e: KeyboardEvent) {
  if (e.key === 'Enter') {
    e.preventDefault()
    if (draft.value.trim()) add()
  } else if (e.key === ',') {
    e.preventDefault()
    add()
  } else if (e.key === 'Backspace' && !draft.value && props.values.length) {
    remove(props.values[props.values.length - 1]!)
  }
}
</script>

<template>
  <div class="tags" :data-testid="`field-tags-${def.key}`">
    <span
      v-for="v in values"
      :key="v"
      class="tag"
      :class="{ plain: !colourOf(v) }"
      :style="colourOf(v) ? { '--tone': `var(--label-${colourOf(v)})` } : undefined"
      :data-tag="v"
    >
      <span class="tag-name">{{ v }}</span>
      <button
        v-if="!readOnly"
        type="button"
        class="tag-x"
        :aria-label="t('scene.removeKeyword', { name: v })"
        @click="remove(v)"
      >
        <X :size="14" :stroke-width="1.8" aria-hidden="true" />
      </button>
    </span>
    <input
      v-if="!readOnly"
      :id="inputId"
      v-model="draft"
      class="val tag-input"
      :list="`${uid}-options`"
      :placeholder="values.length ? '' : t('scene.empty')"
      autocomplete="off"
      @keydown="onKey"
      @blur="add()"
    />
    <span v-else-if="!values.length" class="none">{{ t('scene.empty') }}</span>
    <datalist :id="`${uid}-options`">
      <option v-for="o in left" :key="o" :value="o" />
    </datalist>
  </div>
</template>

<style scoped>
.tags {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  min-width: 0;
  padding: 2px 0;
}
.tag {
  position: relative;
  display: inline-flex;
  align-items: center;
  padding: 1px 8px;
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--tone, var(--ink-faint)) 16%, transparent);
  font: var(--type-ui-body);
  line-height: 20px;
  color: var(--ink);
}
.tag.plain {
  background: var(--paper-sunken);
}
/* The × floats at the chip's end while it is pointed at, as on keywords: the row never reflows. */
.tag-x {
  position: absolute;
  top: 50%;
  left: calc(100% - 6px);
  z-index: 2;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: var(--lift);
  box-shadow:
    0 0 0 1px var(--edge),
    0 1px 4px rgb(0 0 0 / 0.08);
  color: var(--ink-faint);
  opacity: 0;
  pointer-events: none;
  transform: translateY(-50%);
  transition: opacity 0.12s ease;
}
.tag:hover .tag-x,
.tag:focus-within .tag-x {
  opacity: 1;
  pointer-events: auto;
}
.tag-x:hover {
  color: var(--ink);
}
@media (hover: none) {
  .tag:has(.tag-x) {
    padding-right: 2px;
  }
  .tag-x {
    position: static;
    margin-left: 2px;
    background: none;
    box-shadow: none;
    opacity: 1;
    pointer-events: auto;
    transform: none;
  }
}
.tag-input {
  flex: 1;
  min-width: 80px;
  width: auto;
}
.none {
  font: var(--type-ui-body);
  color: var(--ink-faint);
}
</style>
