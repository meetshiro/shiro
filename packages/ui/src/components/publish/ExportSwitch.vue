<script setup lang="ts">
import { useId } from 'vue'

// One on-or-off setting of an edition (Publish › Export): its name, an optional line under it, and
// the app's switch on the right. The whole row is the target, as a label is.
defineProps<{ label: string; hint?: string; checked: boolean; disabled?: boolean }>()
const emit = defineEmits<{ toggle: [] }>()
const uid = useId()
</script>

<template>
  <div class="opt switch-row" :class="{ disabled }" @click.self="!disabled && emit('toggle')">
    <span class="what" @click="!disabled && emit('toggle')">
      <span :id="`${uid}-label`">{{ label }}</span>
      <small v-if="hint" :id="`${uid}-hint`">{{ hint }}</small>
    </span>
    <button
      type="button"
      role="switch"
      class="switch"
      :aria-checked="checked"
      :aria-labelledby="`${uid}-label`"
      :aria-describedby="hint ? `${uid}-hint` : undefined"
      :disabled="disabled"
      @click="emit('toggle')"
    />
  </div>
</template>

<style scoped>
.switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 7px 0;
  font: var(--type-ui-body);
  cursor: pointer;
}
.switch-row.disabled {
  cursor: default;
}
.switch-row.disabled .what {
  color: var(--ink-muted);
}
.what {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}
.what small {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
</style>
