<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

// In a shared project, a change the writer's role does not allow is refused before it leaves the
// device (roles.ts in core). Whatever tried it, this says why, for a few seconds.
const { t } = useI18n()
const shown = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined

function onRejection(e: PromiseRejectionEvent) {
  if ((e.reason as { code?: string } | null)?.code !== 'read_only') return
  e.preventDefault()
  shown.value = true
  clearTimeout(timer)
  timer = setTimeout(() => (shown.value = false), 5000)
}
onMounted(() => window.addEventListener('unhandledrejection', onRejection))
onBeforeUnmount(() => {
  window.removeEventListener('unhandledrejection', onRejection)
  clearTimeout(timer)
})
</script>

<template>
  <p v-if="shown" class="refused" role="status" data-testid="role-refused">
    {{ t('roles.refused') }}
  </p>
</template>

<style scoped>
.refused {
  position: fixed;
  left: 50%;
  bottom: 24px;
  z-index: 40;
  max-width: calc(100 * var(--vw) - 32px);
  margin: 0;
  padding: 10px 14px;
  border-radius: var(--radius-lg);
  background: var(--sheet);
  box-shadow:
    0 0 0 1px var(--edge),
    var(--shadow-float);
  font: var(--type-ui-body);
  color: var(--ink);
  transform: translateX(-50%);
}
</style>
