<script setup lang="ts">
/**
 * Why a run over the book's scenes (Fill the beats, the first draft) stopped, or why scenes were
 * left: no model or the keychain locked as Shiro says it everywhere (ModelNote), the run's own
 * reasons in a plain line, a provider's words as every AI failure (ShiroError). With Try again.
 */
import { FREE_ALLOWANCE } from '@shiro/core'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import ModelNote from '../shell/ModelNote.vue'
import ShiroError from '../shell/ShiroError.vue'

const props = defineProps<{ reason: string; say: string }>()
const emit = defineEmits<{ retry: [] }>()
const { t, n } = useI18n()

/** The run's own reasons, in words; null for a provider's. */
const own = computed(() => {
  switch (props.reason) {
    case 'off':
      return t('shiro.off')
    case 'needsVision':
      return t('inline.needsVision')
    case 'unconfirmed':
      return t('credit.confirm.action', { n: n(FREE_ALLOWANCE) })
    case 'empty':
      return t('start.why.empty')
    case 'notApplied':
      return t('start.why.notApplied')
    default:
      return null
  }
})
</script>

<template>
  <div class="job-reason" data-testid="job-reason">
    <ModelNote
      v-if="reason === 'noModel' || reason === 'locked'"
      :kind="reason"
      @allowed="emit('retry')"
    />
    <p v-else-if="own" class="say" role="alert">
      {{ say }} {{ own }}
      <button type="button" class="act" data-testid="error-retry" @click="emit('retry')">
        {{ t('shiro.errors.tryAgain') }}
      </button>
    </p>
    <ShiroError v-else :error="reason" :say="{ other: say }" retry @retry="emit('retry')" />
  </div>
</template>

<style scoped>
.say {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--danger);
}
.act {
  margin-left: 4px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink);
  font: inherit;
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 2px;
  white-space: nowrap;
  cursor: pointer;
}
</style>
