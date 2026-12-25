<script setup lang="ts">
import { Eye, EyeOff } from 'lucide-vue-next'
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

// A password or passphrase field with an eye to check what was typed. Every attribute (class,
// name, autocomplete, data-testid, placeholder) goes to the input itself. `code` turns it into the
// recovery code field the same form can swap to: shown in capitals, no eye. Emptying the field
// hides it again.
defineOptions({ inheritAttrs: false })
const value = defineModel<string>({ required: true })
const props = defineProps<{ passphrase?: boolean; code?: boolean }>()
const { t } = useI18n()
const shown = ref(false)
const input = ref<HTMLInputElement | null>(null)
watch(value, (v) => !v && (shown.value = false))
watch(
  () => props.code,
  () => (shown.value = false),
)
defineExpose({ focus: () => input.value?.focus() })
</script>

<template>
  <span class="secret" :class="{ eyed: !code, code }">
    <input
      v-bind="$attrs"
      ref="input"
      v-model="value"
      :type="code || shown ? 'text' : 'password'"
    />
    <button
      v-if="!code"
      type="button"
      class="eye"
      :aria-label="
        passphrase
          ? shown
            ? t('secretInput.hidePassphrase')
            : t('secretInput.showPassphrase')
          : shown
            ? t('secretInput.hidePassword')
            : t('secretInput.showPassword')
      "
      :aria-pressed="shown"
      data-testid="secret-show"
      @click="shown = !shown"
    >
      <EyeOff v-if="shown" :size="18" :stroke-width="1.8" aria-hidden="true" />
      <Eye v-else :size="18" :stroke-width="1.8" aria-hidden="true" />
    </button>
  </span>
</template>

<style scoped>
.secret {
  position: relative;
  display: flex;
}
.secret input {
  flex: 1;
  min-width: 0;
}
.secret.eyed input {
  padding-right: 44px;
}
.secret.code input {
  font-family: var(--font-mono);
  text-transform: uppercase;
}
.eye {
  position: absolute;
  top: 50%;
  right: 4px;
  transform: translateY(-50%);
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  color: var(--ink-muted);
  cursor: pointer;
}
.eye:hover {
  color: var(--ink);
}
.eye:focus-visible {
  outline: 2px solid var(--focus-ring, var(--accent));
  outline-offset: -2px;
}
</style>
