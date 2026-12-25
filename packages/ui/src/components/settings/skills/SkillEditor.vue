<script setup lang="ts">
import type { Skill } from '@shiro/ai'
import { DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { SkillDraft } from '../../../stores/skills'
import SkillPage from './SkillPage.vue'

// The skill page in a sheet, for a skill made away from Settings (Make a skill from this, over the
// book): the same page as Settings › Skills shows, so the book stays open behind it. Closing it
// with changes asks first, as the page does.
const props = defineProps<{
  editing: Skill | null
  start: SkillDraft | null
}>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ saved: [name: string] }>()
const { t } = useI18n()
const page = ref<InstanceType<typeof SkillPage>>()

/** Esc or a click outside closes through the page, which asks when there are changes. */
function closing(e: Event) {
  e.preventDefault()
  // Esc in the text's / menu closes the menu, not the sheet.
  if (e instanceof KeyboardEvent && document.querySelector('[data-testid="skill-slash-menu"]'))
    return
  page.value?.close()
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent
        class="shiro-dialog skill-sheet"
        :aria-describedby="undefined"
        @escape-key-down="closing"
        @pointer-down-outside="closing"
      >
        <DialogTitle class="sr-only">{{
          props.editing
            ? t('settings.skills.editor.editTitle', {
                name: props.editing.title || props.editing.name,
              })
            : t('settings.skills.editor.newTitle')
        }}</DialogTitle>
        <SkillPage
          v-if="open"
          ref="page"
          sheet
          :editing="props.editing"
          :start="props.start"
          @saved="(n: string) => emit('saved', n)"
          @close="open = false"
        />
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.skill-sheet {
  width: min(980px, calc(100 * var(--vw) - 32px));
  max-height: calc(100 * var(--vh) - 48px);
  overflow-y: auto;
}
</style>
