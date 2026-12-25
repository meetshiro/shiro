<script setup lang="ts">
import {
  parseItemTemplate,
  promptsIn,
  renderTemplateBody,
  TEMPLATE_DIRS,
  templateId,
} from '@shiro/core'
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useEncryptionStore } from '../../stores/encryption'
import { usePluginsStore } from '../../stores/plugins'
import { useTemplatesStore } from '../../stores/templates'
import { useWorkspaceStore } from '../../stores/workspace'

// Save as template (docs/templates), from a scene's, entry's, note's or chapter's menu: headings
// stay and every paragraph becomes a prompt; an entry keeps its fields, never their values; a
// scene keeps what its checklist says of its metadata, its synopsis only when ticked; a chapter
// keeps its scenes' titles and what its checklist says of them, never their text. The template
// goes to this project's Templates/ folder, or to My library for every book. My library goes up
// to Shiro Cloud readable: from an encrypted book, the writer confirms that once per book.
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{
  kind: 'chapter' | 'scene' | 'entry' | 'note'
  /** The name it starts with: the scene's, entry's or note's title. */
  name: string
  /** The template file for a name and description, and what of the checklist is ticked. */
  source: (name: string, description: string, keep: readonly string[]) => string
  /**
   * A scene's metadata it can keep (`sceneKeeps`), or a chapter's (`chapterKeeps`), each ticked
   * to start with or not.
   */
  keeps?: readonly { key: string; value: string; on: boolean }[]
}>()
const emit = defineEmits<{ saved: [where: 'project' | 'library', name: string] }>()
const { t } = useI18n()
const workspace = useWorkspaceStore()
const plugins = usePluginsStore()
const templates = useTemplatesStore()

const title = ref('')
const description = ref('')
const where = ref<'project' | 'library'>('project')
const busy = ref(false)
const keep = ref<string[]>([])
watch(open, (o) => {
  if (!o) return
  title.value = props.name
  description.value = ''
  where.value = 'project'
  keep.value = (props.keeps ?? []).filter((k) => k.on).map((k) => k.key)
})

const text = computed(() => props.source(title.value || props.name, description.value, keep.value))
const parsed = computed(() => parseItemTemplate(text.value, templateId(title.value)).template)
/** How many prompts it will leave, and how many fields (an entry). */
const prompts = computed(() => {
  const p = parsed.value
  if (!p) return 0
  return promptsIn(renderTemplateBody(p.body)).length + (p.kind === 'entry' ? p.fields.length : 0)
})
/** A chapter's scenes, which it keeps by title. */
const scenes = computed(() => (parsed.value?.kind === 'chapter' ? parsed.value.scenes.length : 0))
/** A checklist row's words: a chapter's speak of all its scenes. */
const keepWords = (key: string) =>
  props.kind === 'chapter' ? `templates.chapter.keep.${key}` : `templates.save.keep.${key}`
const taken = computed(() =>
  templates.available.some(
    (x) =>
      x.kind === props.kind &&
      x.id === templateId(title.value) &&
      // Saved to this project, it is one of the book's own templates.
      x.where === (where.value === 'project' ? 'own' : where.value),
  ),
)

async function save() {
  const n = title.value.trim()
  if (!n || busy.value) return
  busy.value = true
  try {
    const id = templateId(n)
    if (where.value === 'library') {
      if (!(await useEncryptionStore().mayShare('library'))) return
      await plugins.saveLibraryTemplate(props.kind, id, text.value)
    } else {
      const fs = workspace.vault?.fs
      if (!fs) return
      const dir = TEMPLATE_DIRS[props.kind]
      await fs.mkdir(dir)
      await fs.write(`${dir}/${id}.md`, text.value)
      await templates.reload()
    }
    emit('saved', where.value, n)
    open.value = false
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog" data-testid="save-template">
        <DialogTitle class="shiro-dialog-title">{{
          t(`templates.save.title.${kind}`)
        }}</DialogTitle>
        <DialogDescription class="shiro-dialog-text">{{
          t(`templates.save.hint.${kind}`)
        }}</DialogDescription>
        <form @submit.prevent="save">
          <label class="shiro-field">
            {{ t('templates.save.name') }}
            <input v-model="title" class="shiro-input" name="template-name" required autofocus />
          </label>
          <label class="shiro-field">
            {{ t('templates.save.description') }}
            <input v-model="description" class="shiro-input" name="template-description" />
          </label>
          <fieldset class="where">
            <legend class="shiro-group-label">{{ t('templates.save.where') }}</legend>
            <label
              ><input v-model="where" type="radio" value="project" />
              {{ t('templates.save.project') }}</label
            >
            <label
              ><input v-model="where" type="radio" value="library" />
              {{ t('templates.save.library') }}</label
            >
          </fieldset>
          <fieldset v-if="keeps?.length" class="keep" data-testid="save-template-keep">
            <legend class="shiro-group-label">{{ t('templates.save.keep.legend') }}</legend>
            <label v-for="k in keeps" :key="k.key"
              ><input v-model="keep" type="checkbox" :value="k.key" :name="`keep-${k.key}`" />
              <span class="keep-text">{{ t(keepWords(k.key), { value: k.value }) }}</span></label
            >
          </fieldset>
          <p class="sum" data-testid="save-template-sum">
            <template v-if="kind === 'chapter'"
              >{{ t('templates.chapter.scenes', scenes) }}
            </template>
            {{ t('templates.save.prompts', prompts) }}
            <template v-if="taken"> {{ t('templates.save.replaces') }}</template>
          </p>
          <div class="shiro-dialog-actions">
            <DialogClose class="shiro-button" type="button">{{
              t('home.create.cancel')
            }}</DialogClose>
            <button type="submit" class="shiro-button primary" :disabled="!title.trim() || busy">
              {{ t('templates.save.save') }}
            </button>
          </div>
        </form>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.where {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-4);
  margin: var(--space-3) 0 0;
  padding: 0;
  border: 0;
  font: var(--type-ui-body);
}
.where label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.keep {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin: var(--space-3) 0 0;
  padding: 0;
  border: 0;
  font: var(--type-ui-body);
}
.keep label {
  display: flex;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
}
.keep-text {
  overflow-wrap: anywhere;
}
.sum {
  margin: var(--space-3) 0 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
</style>
