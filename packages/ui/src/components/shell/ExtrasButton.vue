<script setup lang="ts">
import { Shapes } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'
import { useOpenExtras } from '../../extras/open'

// Extras, in the rail just under the search: the same spot on Home, in every lens of a book and
// on the You and Settings pages, so nooks, templates, structures and styles are one click away
// wherever the writer is. On the phone, with no rail, it sits in the top bar beside the search.
const { t } = useI18n()
const openExtras = useOpenExtras()
</script>

<template>
  <button
    type="button"
    class="extras-button"
    :title="t('extras.title')"
    :aria-label="t('extras.open')"
    aria-haspopup="dialog"
    data-testid="rail-extras"
    @click="openExtras()"
  >
    <Shapes :size="16" :stroke-width="1.8" aria-hidden="true" />
  </button>
</template>

<style scoped>
.extras-button {
  flex: none;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--rail-fg);
  transition:
    background var(--dur-press) var(--ease),
    color var(--dur-press) var(--ease);
}
.extras-button:hover {
  background: var(--hover);
  color: var(--ink);
}
.extras-button:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
</style>
