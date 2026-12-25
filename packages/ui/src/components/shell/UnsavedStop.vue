<script setup lang="ts">
import { onBeforeUnmount, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { anyUnsaved, closeBlocked, saveEverything } from '../../composables/saving'

// Closing the window stopped because the latest text could not be saved (a disk gone, full or
// read-only). Shiro keeps trying; once it is saved the notice goes, and closing again closes.
const { t } = useI18n()
let timer: ReturnType<typeof setInterval> | undefined
watch(closeBlocked, (on) => {
  clearInterval(timer)
  if (!on) return
  timer = setInterval(() => {
    void saveEverything(4000).then((ok) => {
      if (ok && !anyUnsaved()) closeBlocked.value = false
    })
  }, 5000)
})
onBeforeUnmount(() => clearInterval(timer))
</script>

<template>
  <div v-if="closeBlocked" class="unsaved" role="alert" data-testid="close-blocked">
    <b>{{ t('shell.closeBlocked.title') }}</b>
    <span>{{ t('shell.closeBlocked.body') }}</span>
  </div>
</template>

<style scoped>
.unsaved {
  position: fixed;
  left: 50%;
  top: 24px;
  z-index: 60;
  display: grid;
  gap: 4px;
  max-width: min(480px, calc(100 * var(--vw) - 32px));
  padding: 12px 16px;
  border-radius: var(--radius-lg);
  background: var(--sheet);
  box-shadow:
    0 0 0 1px var(--edge),
    var(--shadow-float);
  font: var(--type-ui-body);
  color: var(--ink);
  transform: translateX(-50%);
}
.unsaved b {
  font: var(--type-ui-body-strong);
}
</style>
