<script setup lang="ts">
import RichField from '../base/RichField.vue'
import ShiroSelect from '../base/ShiroSelect.vue'
import {
  DialogClose,
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWorkspaceStore } from '../../stores/workspace'

// Make this a scene: the note's first line as the title, the rest as the synopsis (formatted, as
// the note was), and the chapter the note sits nearest to, all of which the writer can change first.
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{
  proposal: { title: string; synopsis: string; chapter: string }
  /** The chapters the writer's role lets them add a scene to. */
  chapters: { id: string; title: string }[]
}>()
const emit = defineEmits<{ submit: [v: { title: string; synopsis: string; chapter: string }] }>()
const { t } = useI18n()
const uid = useId()
const workspace = useWorkspaceStore()
const synopsisField = ref<InstanceType<typeof RichField>>()
const title = ref('')
const synopsis = ref('')
const chapter = ref('')
watch(open, (o) => {
  if (!o) return
  title.value = props.proposal.title
  synopsis.value = props.proposal.synopsis
  chapter.value = props.proposal.chapter
})
function submit() {
  if (!title.value.trim() || !chapter.value) return
  // Before closing: closing lets go of the note the dialog is for.
  emit('submit', {
    title: title.value.trim(),
    synopsis: synopsis.value.trim(),
    chapter: chapter.value,
  })
  open.value = false
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog">
        <DialogTitle class="shiro-dialog-title">{{ t('whiteboard.makeScene') }}</DialogTitle>
        <form @submit.prevent="submit">
          <label class="shiro-field">
            {{ t('whiteboard.sceneTitle') }}
            <input v-model="title" class="shiro-input" autofocus />
          </label>
          <div class="shiro-field">
            <span :id="`${uid}-synopsis`" @click="synopsisField?.focus()">{{
              t('whiteboard.sceneSynopsis')
            }}</span>
            <div class="shiro-input synopsis" @mousedown.self.prevent="synopsisField?.focus()">
              <RichField
                ref="synopsisField"
                v-model="synopsis"
                :labelledby="`${uid}-synopsis`"
                :lang="workspace.vault?.project.language"
                testid="canvas-scene-synopsis"
              />
            </div>
          </div>
          <label class="shiro-field">
            {{ t('whiteboard.sceneChapter') }}
            <ShiroSelect v-model="chapter">
              <option v-for="c in chapters" :key="c.id" :value="c.id">{{ c.title }}</option>
            </ShiroSelect>
          </label>
          <div class="shiro-dialog-actions">
            <DialogClose class="shiro-button" type="button">{{ t('scene.cancel') }}</DialogClose>
            <button type="submit" class="shiro-button primary" :disabled="!title.trim()">
              {{ t('whiteboard.sceneCreate') }}
            </button>
          </div>
        </form>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
/* The text box a text area would be: three lines and more as the text grows. */
.synopsis {
  height: auto;
  min-height: 72px;
  max-height: calc(40 * var(--vh));
  padding: 8px 12px;
  overflow-y: auto;
  cursor: text;
}
.synopsis:hover {
  border-color: var(--field-edge-hover);
}
.synopsis:focus-within {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
</style>
