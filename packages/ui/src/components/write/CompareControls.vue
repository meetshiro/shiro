<script setup lang="ts">
import ShiroSelect from '../base/ShiroSelect.vue'
import { useI18n } from 'vue-i18n'

// Which versions Compare shows, and how: in the drawer beside a comparison in the pane, or atop it
// in its window on a phone.
defineProps<{
  versions: { key: string; label: string }[]
  currentLabel: string
  /** Takes against the book: the picker names an alternative. */
  forward?: boolean
  /** One column, for the drawer. */
  narrow?: boolean
  /** Always against the current text: no picker for it. */
  noWith?: boolean
}>()
const base = defineModel<string>('base', { required: true })
const other = defineModel<string>('other', { required: true })
const view = defineModel<'inline' | 'side'>('view', { required: true })
const { t } = useI18n()
const CURRENT = 'current'
</script>

<template>
  <div class="controls" :class="{ narrow }" data-testid="compare-controls">
    <label class="shiro-field">
      {{ forward ? t('alternatives.compareTake') : t('write.compare.version') }}
      <ShiroSelect v-model="base" name="version">
        <option v-for="v in versions" :key="v.key" :value="v.key">{{ v.label }}</option>
      </ShiroSelect>
    </label>
    <label v-if="!noWith" class="shiro-field">
      {{ t('write.compare.with') }}
      <ShiroSelect v-model="other" name="with">
        <option :value="CURRENT">{{ currentLabel }}</option>
        <template v-for="v in versions" :key="v.key">
          <option v-if="v.key !== base" :value="v.key">{{ v.label }}</option>
        </template>
      </ShiroSelect>
    </label>
    <div class="shiro-segmented" role="radiogroup" :aria-label="t('write.compare.view')">
      <button
        v-for="m in ['side', 'inline'] as const"
        :key="m"
        type="button"
        role="radio"
        :aria-checked="view === m"
        :class="{ on: view === m }"
        :data-testid="`compare-view-${m}`"
        @click="view = m"
      >
        {{ t(`write.compare.${m}`) }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.controls {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--space-3);
}
.controls .shiro-field {
  flex: 1 1 200px;
  min-width: 0;
}
.shiro-segmented {
  margin-bottom: var(--space-4);
}
.narrow {
  flex-direction: column;
  align-items: stretch;
  gap: var(--space-2);
}
.narrow .shiro-field {
  flex: none;
}
.narrow .shiro-segmented {
  margin: var(--space-1) 0 0;
  align-self: flex-start;
}
</style>
