<script setup lang="ts">
import { copyParts, thirdLens, unitWord, type CopyPart, type ProjectSummary } from '@shiro/core'
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'
import { useWorkspaceStore } from '../../stores/workspace'

// Duplicate, from a project card's menu: the copy's name and which parts of the project it keeps.
// Only the parts that hold something are offered, all ticked.
const props = defineProps<{ project: ProjectSummary }>()
const open = defineModel<boolean>('open', { required: true })
const { t, n } = useI18n()
const backend = useBackend()
const workspace = useWorkspaceStore()

const name = ref('')
const parts = ref<CopyPart[]>([])
const keep = ref<Record<string, boolean>>({})
const busy = ref(false)
const failed = ref(false)

watch(open, async (o) => {
  if (!o) return
  name.value = t('home.menu.copyTitle', { title: props.project.title })
  failed.value = false
  parts.value = []
  keep.value = {}
  try {
    // A Carnet's folders are the writer's own, whatever their names: its copy takes everything.
    parts.value =
      props.project.type === 'carnet' ? [] : await copyParts(await backend.fs(props.project.id))
  } catch {
    // Unreadable here: the copy then takes everything, as it always did.
  }
  keep.value = Object.fromEntries(parts.value.map((p) => [p, true]))
})

function label(p: CopyPart) {
  if (p === 'world') return t(`home.duplicate.parts.${thirdLens(props.project.type)}`)
  return t(`home.duplicate.parts.${p}`)
}

function hint(p: CopyPart) {
  if (p !== 'manuscript') return ''
  const words = props.project.words
  return t(`home.duplicate.manuscriptHint.${unitWord(props.project.type)}`, {
    words: t('home.wordsN', { n: n(words, 'count') }, words),
  })
}

async function submit() {
  const title = name.value.trim()
  if (!title || busy.value) return
  busy.value = true
  failed.value = false
  try {
    const leave = parts.value.filter((p) => !keep.value[p])
    await workspace.duplicate(props.project.id, title, leave)
    open.value = false
  } catch {
    failed.value = true
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog" data-testid="duplicate-project">
        <DialogTitle class="shiro-dialog-title">{{
          t('home.duplicate.title', { title: project.title })
        }}</DialogTitle>
        <DialogDescription class="shiro-dialog-text">{{
          t('home.duplicate.hint')
        }}</DialogDescription>
        <form class="body" @submit.prevent="submit">
          <label class="shiro-field">
            {{ t('home.duplicate.name') }}
            <input v-model="name" class="shiro-input" name="duplicate-name" required />
          </label>
          <fieldset v-if="parts.length" class="parts">
            <legend class="legend">{{ t('home.duplicate.keep') }}</legend>
            <label v-for="p in parts" :key="p" class="check">
              <input v-model="keep[p]" type="checkbox" :data-part="p" />
              <span
                >{{ label(p) }}<small v-if="hint(p)">{{ hint(p) }}</small></span
              >
            </label>
          </fieldset>
          <p v-if="failed" class="failed" role="alert">{{ t('home.menu.failed') }}</p>
          <div class="shiro-dialog-actions">
            <DialogClose class="shiro-button" type="button">{{ t('scene.cancel') }}</DialogClose>
            <button
              type="submit"
              class="shiro-button primary"
              :disabled="!name.trim() || busy"
              data-testid="confirm-duplicate"
            >
              {{ t('home.duplicate.submit') }}
            </button>
          </div>
        </form>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.body {
  margin-top: var(--space-4);
}
.parts {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  border: 0;
}
.legend {
  margin-bottom: var(--space-2);
  padding: 0;
  font: var(--type-ui-label);
}
.check {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  font: var(--type-ui-body);
}
.check small {
  display: block;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.failed {
  margin: var(--space-3) 0 0;
  font: var(--type-ui-body);
  color: var(--danger);
}
</style>
