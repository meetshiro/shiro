<script setup lang="ts">
import {
  DialogClose,
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

// Asks for one name: a new collection, a renamed chapter. Resolves through `submit`.
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{ title: string; label: string; initial?: string }>()
const emit = defineEmits<{ submit: [name: string] }>()
const { t } = useI18n()
const name = ref('')
watch(open, (o) => o && (name.value = props.initial ?? ''))

function submit() {
  const v = name.value.trim()
  if (!v) return
  // Said before it closes: whoever opened it may forget what it was for once it is closed.
  emit('submit', v)
  open.value = false
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog">
        <DialogTitle class="shiro-dialog-title">{{ title }}</DialogTitle>
        <form @submit.prevent="submit">
          <label class="shiro-field">
            {{ label }}
            <input v-model="name" class="shiro-input" name="name" autofocus />
          </label>
          <div class="shiro-dialog-actions">
            <DialogClose class="shiro-button" type="button">{{ t('scene.cancel') }}</DialogClose>
            <button type="submit" class="shiro-button primary" :disabled="!name.trim()">
              {{ t('scene.save') }}
            </button>
          </div>
        </form>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
