<script setup lang="ts">
import { langOf } from '@shiro/core'
import { fieldLabel } from '@shiro/ai'
import ShiroSelect from '../base/ShiroSelect.vue'
import type { Action, FormField } from '@shiro/ai'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useShiroStore } from '../../stores/shiro'
import { useStructuresStore } from '../../stores/structures'

// The few fields an action asks for before it runs (plugins spec section 5.1).
const props = defineProps<{ action: Action; modelValue: Record<string, unknown> }>()
const emit = defineEmits<{ 'update:modelValue': [v: Record<string, unknown>] }>()
const { locale } = useI18n()
const shiro = useShiroStore()
const structures = useStructuresStore()

const label = (f: FormField) => fieldLabel(f, langOf(locale.value))
const value = (f: FormField) =>
  props.modelValue[f.id] ??
  f.default ??
  (f.type === 'toggle'
    ? false
    : f.type === 'structure'
      ? (structures.book?.id ?? structures.books[0]?.id ?? '')
      : '')
function set(f: FormField, v: unknown) {
  emit('update:modelValue', { ...props.modelValue, [f.id]: v })
}
const entries = computed(
  () =>
    shiro
      .book()
      ?.world?.list()
      .map((e) => ({ id: e.id, name: e.name })) ?? [],
)
const scenes = computed(
  () =>
    shiro
      .book()
      ?.vault.scenes()
      .map((s) => ({ id: s.id, title: s.title })) ?? [],
)
</script>

<template>
  <div class="action-form">
    <label v-for="f in action.form" :key="f.id" :class="f.type">
      <span>{{ label(f) }}</span>
      <textarea
        v-if="f.type === 'longtext'"
        :value="String(value(f))"
        :placeholder="f.placeholder"
        rows="2"
        @input="set(f, ($event.target as HTMLTextAreaElement).value)"
      />
      <ShiroSelect
        v-else-if="f.type === 'choice'"
        :value="String(value(f))"
        @change="set(f, $event)"
      >
        <option v-for="o in f.options ?? []" :key="o" :value="o">{{ o }}</option>
      </ShiroSelect>
      <input
        v-else-if="f.type === 'toggle'"
        type="checkbox"
        :checked="!!value(f)"
        @change="set(f, ($event.target as HTMLInputElement).checked)"
      />
      <input
        v-else-if="f.type === 'number'"
        type="number"
        :value="value(f)"
        @input="set(f, Number(($event.target as HTMLInputElement).value))"
      />
      <ShiroSelect
        v-else-if="f.type === 'entry'"
        :value="String(value(f))"
        @change="set(f, $event)"
      >
        <option value="" />
        <option v-for="e in entries" :key="e.id" :value="e.id">{{ e.name }}</option>
      </ShiroSelect>
      <ShiroSelect
        v-else-if="f.type === 'scene'"
        :value="String(value(f))"
        @change="set(f, $event)"
      >
        <option value="" />
        <option v-for="s in scenes" :key="s.id" :value="s.id">{{ s.title }}</option>
      </ShiroSelect>
      <ShiroSelect
        v-else-if="f.type === 'structure'"
        :value="String(value(f))"
        data-testid="form-structure"
        @change="set(f, $event)"
      >
        <option v-for="s in structures.books" :key="s.id" :value="s.id">{{ s.name }}</option>
      </ShiroSelect>
      <input
        v-else
        :value="String(value(f))"
        :placeholder="f.placeholder"
        @input="set(f, ($event.target as HTMLInputElement).value)"
      />
    </label>
  </div>
</template>

<style scoped>
.action-form {
  display: grid;
  gap: 6px;
  margin-top: 6px;
  padding: 6px 8px 0;
}
label {
  display: grid;
  grid-template-columns: 120px 1fr;
  align-items: center;
  gap: 8px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
label.toggle {
  grid-template-columns: 120px auto;
  justify-content: start;
}
input:not([type='checkbox']),
textarea {
  min-width: 0;
  padding: 4px 8px;
  border: 1px solid var(--field-edge);
  border-radius: var(--radius-md);
  background: var(--sheet);
  font: var(--type-ui-body);
  color: var(--ink);
}
</style>
