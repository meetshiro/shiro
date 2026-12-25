<script setup lang="ts">
import { ClipboardPaste, Eye, EyeOff } from 'lucide-vue-next'
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

// The field an API key is typed or pasted into: hidden by default, a Paste button while it is empty,
// then an eye to check what was pasted. Adding a key in its card and replacing one in its dialog
// both use it.
const key = defineModel<string>({ required: true })
defineProps<{ placeholder: string; label: string; bad?: boolean }>()
const { t } = useI18n()
const shown = ref(false)
const input = ref<HTMLInputElement | null>(null)
const canPaste = typeof navigator !== 'undefined' && !!navigator.clipboard?.readText
watch(key, (k) => !k && (shown.value = false))

async function paste() {
  try {
    const text = (await navigator.clipboard.readText()).trim()
    if (text) key.value = text
  } catch {
    // The clipboard can be refused; Cmd V in the field still works.
  }
  input.value?.focus()
}
defineExpose({ focus: () => input.value?.focus() })
</script>

<template>
  <span class="key" :class="{ bad }">
    <input
      ref="input"
      v-model="key"
      :type="shown ? 'text' : 'password'"
      autocomplete="off"
      spellcheck="false"
      :placeholder="placeholder"
      :aria-label="label"
      :aria-invalid="bad"
      data-testid="key-field"
    />
    <button
      v-if="!key && canPaste"
      type="button"
      class="in paste"
      data-testid="key-paste"
      @click="paste"
    >
      <ClipboardPaste :size="14" :stroke-width="1.8" aria-hidden="true" />{{
        t('settings.ai.keys.paste')
      }}
    </button>
    <button
      v-else-if="key"
      type="button"
      class="in eye"
      :aria-label="shown ? t('settings.ai.keys.hide') : t('settings.ai.keys.show')"
      :aria-pressed="shown"
      @click="shown = !shown"
    >
      <component :is="shown ? EyeOff : Eye" :size="16" :stroke-width="1.8" />
    </button>
  </span>
</template>

<style scoped>
.key {
  position: relative;
  display: flex;
}
.key input {
  flex: 1;
  min-width: 0;
  height: 34px;
  padding: 0 84px 0 10px;
  border: 1px solid var(--field-edge);
  border-radius: var(--radius-md);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-body);
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: 13px;
}
.key input::placeholder {
  color: var(--ink-faint);
}
.key.bad input {
  border-color: var(--danger);
}
.key .in {
  position: absolute;
  top: 5px;
  right: 5px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--radius-sm);
  background: var(--sheet-sunken);
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  cursor: pointer;
}
.key .in:hover {
  color: var(--ink);
}
.key .eye {
  width: 24px;
  padding: 0;
  justify-content: center;
  background: none;
}
</style>
