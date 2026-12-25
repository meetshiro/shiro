<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { DefaultOffer } from './additionLines'

// The defaults Add from a template and Set up again offer (docs/templates/README.md,
// “Add from a template”): one checkbox each, ticked unless the writer unticks it; the dialog
// applies those left ticked.
defineProps<{ offers: DefaultOffer[] }>()
/** The offers the writer unticked, by key. */
const declined = defineModel<string[]>('declined', { required: true })
const { t } = useI18n()

function toggle(key: string, on: boolean) {
  declined.value = on ? declined.value.filter((k) => k !== key) : [...declined.value, key]
}
</script>

<template>
  <fieldset v-if="offers.length" class="offers" data-testid="template-default-offers">
    <legend class="lbl">{{ t('templates.addFromTemplate.defaults') }}</legend>
    <label v-for="o in offers" :key="o.key" class="check">
      <input
        type="checkbox"
        :checked="!declined.includes(o.key)"
        :data-default="o.key"
        @change="toggle(o.key, ($event.target as HTMLInputElement).checked)"
      />
      <span>{{ o.label }}</span>
    </label>
    <small class="hint">{{ t('templates.addFromTemplate.defaultsHint') }}</small>
  </fieldset>
</template>

<style scoped>
.offers {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  border: 0;
}
.lbl {
  margin-bottom: 6px;
  padding: 0;
  font: var(--type-ui-caption);
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
.check {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  font: var(--type-ui-body);
  color: var(--ink);
}
.hint {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
</style>
