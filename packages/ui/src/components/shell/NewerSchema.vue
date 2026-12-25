<script setup lang="ts">
import { X } from 'lucide-vue-next'
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWorkspaceStore } from '../../stores/workspace'

// A project a newer Shiro wrote (docs/analysis section 25): it opens, with a notice to update
// before editing what this version cannot read, such as facts that change from a scene.
const { t } = useI18n()
const workspace = useWorkspaceStore()
const dismissed = ref(false)
watch(
  () => workspace.currentId,
  () => (dismissed.value = false),
)
</script>

<template>
  <div
    v-if="workspace.newerSchema && !dismissed"
    class="newer"
    role="status"
    data-testid="newer-schema"
  >
    <p>{{ t('shell.newerSchema') }}</p>
    <button
      type="button"
      class="close"
      :aria-label="t('shell.newerSchemaClose')"
      @click="dismissed = true"
    >
      <X :size="14" aria-hidden="true" />
    </button>
  </div>
</template>

<style scoped>
.newer {
  position: fixed;
  left: 50%;
  top: 56px;
  z-index: 40;
  display: flex;
  gap: 8px;
  align-items: center;
  max-width: calc(100 * var(--vw) - 32px);
  padding: 10px 10px 10px 14px;
  border-radius: var(--radius-lg);
  background: var(--sheet);
  box-shadow:
    0 0 0 1px var(--edge),
    var(--shadow-float);
  font: var(--type-ui-body);
  color: var(--ink);
  transform: translateX(-50%);
}
.newer p {
  margin: 0;
}
.close {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  color: var(--ink-muted);
  cursor: pointer;
}
.close:hover {
  background: var(--hover);
}
.close:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
</style>
