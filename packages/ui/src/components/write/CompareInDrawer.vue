<script setup lang="ts">
import { X } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useCompareStore } from '../../stores/compare'
import IconButton from '../base/IconButton.vue'
import CompareControls from './CompareControls.vue'

// Atop History or Alternatives in the drawer, while the pane beside the text compares that part's
// versions: which ones, side by side or inline, and what ticking does.
const props = defineProps<{ part: 'history' | 'alternative' }>()
const { t } = useI18n()
const compare = useCompareStore()
const c = computed(() => (compare.shown?.id === props.part ? compare.shown : null))
const heading = computed(() =>
  props.part === 'alternative' ? t('alternatives.compare') : t('write.compare.title'),
)
const base = computed({
  get: () => c.value?.base ?? '',
  set: (k: string) => c.value?.pick(k),
})
</script>

<template>
  <section v-if="c" class="comparing" :aria-label="heading" data-testid="compare-in-drawer">
    <header>
      <h3 class="t-ui-label">{{ heading }}</h3>
      <IconButton
        :label="t('write.close')"
        :size="26"
        data-testid="compare-close"
        @click="c.close()"
      >
        <X :size="14" :stroke-width="1.8" />
      </IconButton>
    </header>
    <CompareControls
      v-model:base="base"
      v-model:other="compare.other"
      v-model:view="compare.view"
      :versions="c.versions"
      :current-label="c.currentLabel"
      :forward="c.forward"
      :no-with="c.id === 'alternative'"
      narrow
    />
    <p v-if="c.hint" class="hint">{{ c.hint }}</p>
  </section>
</template>

<style scoped>
.comparing {
  margin: 0 0 var(--space-4);
  padding: var(--space-3);
  border-radius: var(--radius-card);
  background: var(--sheet-sunken);
}
header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: -4px -4px var(--space-2) 0;
}
h3 {
  margin: 0;
  color: var(--ink);
}
.hint {
  margin: var(--space-3) 0 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
</style>
