<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBlocksStore } from '../../stores/blocks'
import { useNoticesStore } from '../../stores/notices'
import ConfirmDialog from '../base/ConfirmDialog.vue'

// Asks before someone is blocked, wherever the writer meets them: an invite, a co-author, a
// reader, a comment, a gallery item. It says what changes, and where to undo it.
const { t } = useI18n()
const blocks = useBlocksStore()
const notices = useNoticesStore()
const busy = ref(false)
const error = ref<string | null>(null)
watch(
  () => blocks.asking,
  () => (error.value = null),
)
const open = computed({
  get: () => !!blocks.asking,
  set: (o) => {
    if (!o && !busy.value) blocks.asking = null
  },
})

async function block() {
  const a = blocks.asking
  if (!a || busy.value) return
  busy.value = true
  error.value = null
  try {
    await blocks.block(a.who)
    blocks.asking = null
    notices.say({ text: t('blocking.done', { name: a.name }) })
    await a.after?.()
  } catch (e) {
    error.value = t(blocks.errorKey(e))
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <ConfirmDialog
    v-model:open="open"
    :title="t('blocking.ask', { name: blocks.asking?.name ?? '' })"
    :message="t('blocking.what')"
    :action="t('blocking.block')"
    danger
    stay
    :busy="busy"
    :error="error"
    @confirm="block"
  >
    <p class="shared">{{ t('blocking.shared') }}</p>
  </ConfirmDialog>
</template>

<style scoped>
.shared {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
</style>
