<script setup lang="ts">
import {
  SCENE_NAMINGS,
  isSceneNaming,
  type SceneNaming,
  TEMPLATE_ICONS,
  type Template,
  type TemplateIcon,
} from '@shiro/core'
import { frontMatterOf } from '@shiro/sdk'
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
import IconGrid from '../base/IconGrid.vue'
import ShiroSelect from '../base/ShiroSelect.vue'
import TemplateFileDialog from './TemplateFileDialog.vue'
import { TEMPLATE_ICON_COMPONENTS } from './templateIcons'
import { useTemplateLibrary } from './templateLibrary'

// Edit template (docs/templates/README.md, “Edit template”), on an item template of the writer's in
// My library: its name, description and Markdown in the template file dialog. On a book template,
// opened from the banner of the book it is edited as (TemplateEditBanner): its name, description,
// shelf group and icon. Saving changes only the template: a book made from it keeps what it was
// given.
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{
  template: {
    kind: Template['kind']
    id: string
    name: string
    description: string
    category?: string | null
    icon?: TemplateIcon | null
  }
}>()
const emit = defineEmits<{ saved: [name: string] }>()
const { t } = useI18n()
const library = useTemplateLibrary()

const name = ref('')
const description = ref('')
const category = ref('')
const icon = ref<TemplateIcon | null>(null)
// A scene template's way of naming the scenes it makes (`names`, docs/specs/2026-11-22-scene-names.md):
// none (after the template when picked, else the book's way), one of the book's, or a pattern.
const names = ref<'' | SceneNaming | 'pattern'>('')
const pattern = ref('')
const scene = computed(() => props.template.kind === 'scene')
/** The pattern's examples, in the interface's words: "Day {n}", "Day {n:book}". */
const patternWord = computed(() => t('templates.library.namesPatternWord'))
const namesHint = computed(() =>
  names.value === 'pattern'
    ? t('templates.library.namesPatternHint', {
        token: '{n}',
        inChapter: `${patternWord.value} {n}`,
        inBook: `${patternWord.value} {n:book}`,
      })
    : t('templates.library.namesHint'),
)
const patternOk = computed(() => names.value !== 'pattern' || isSceneNaming(pattern.value.trim()))
const busy = ref(false)
const failed = ref(false)
watch(
  open,
  (o) => {
    if (!o) return
    name.value = props.template.name
    description.value = props.template.description
    category.value = props.template.category ?? ''
    icon.value = props.template.icon ?? null
    failed.value = false
  },
  { immediate: true },
)
const book = computed(() => props.template.kind === 'book')
// A book template's own templates are edited in the book it opens as (Edit template), in Settings ›
// Book › Templates, and saved with it: here, only an item template's Markdown.
const files = computed(() =>
  open.value && !book.value ? library.filesOf(props.template.kind, props.template.id) : [],
)

// What the scene template's file says now, each time the dialog opens.
watch(
  open,
  (o) => {
    if (!o) return
    const own = scene.value ? frontMatterOf(files.value[0]?.text, 'names') : ''
    names.value = !own
      ? ''
      : (SCENE_NAMINGS as readonly string[]).includes(own)
        ? (own as SceneNaming)
        : 'pattern'
    pattern.value = names.value === 'pattern' ? own : ''
  },
  { immediate: true },
)

/** The Markdown being edited: a subtemplate's, or an item template's own. */
const editing = ref<{
  path: string
  id: string
  text: string
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
} | null>(null)
const editOpen = computed({
  get: () => !!editing.value,
  set: (o: boolean) => {
    if (!o) editing.value = null
  },
})
async function savedFile(text: string) {
  const f = editing.value
  if (f) await library.writeFile(props.template.kind, props.template.id, f.path, text)
}

async function save() {
  const n = name.value.trim()
  if (!n || busy.value || !patternOk.value) return
  busy.value = true
  failed.value = false
  try {
    await library.edit(props.template.kind, props.template.id, {
      name: n,
      description: description.value,
      ...(book.value ? { category: category.value, icon: icon.value } : {}),
      ...(scene.value
        ? { names: names.value === 'pattern' ? pattern.value.trim() : names.value || null }
        : {}),
    })
    emit('saved', n)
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
      <DialogContent class="shiro-dialog edit" data-testid="edit-template">
        <DialogTitle class="shiro-dialog-title">{{
          t('templates.library.editTitle', { name: template.name })
        }}</DialogTitle>
        <DialogDescription class="shiro-dialog-text">{{
          t('templates.library.editHint')
        }}</DialogDescription>
        <form class="body" @submit.prevent="save">
          <label class="shiro-field">
            {{ t('templates.save.name') }}
            <input v-model="name" class="shiro-input" name="template-name" required />
          </label>
          <label class="shiro-field">
            {{ t('templates.save.description') }}
            <input v-model="description" class="shiro-input" name="template-description" />
          </label>
          <template v-if="scene">
            <label class="shiro-field">
              {{ t('templates.library.names') }}
              <ShiroSelect
                :value="names"
                :aria-label="t('templates.library.names')"
                name="template-names"
                aria-describedby="template-names-hint"
                data-testid="template-names"
                @change="(w: string) => (names = w as typeof names)"
              >
                <option value="">{{ t('templates.library.namesModes.own') }}</option>
                <option v-for="w in SCENE_NAMINGS" :key="w" :value="w">
                  {{ t(`book.newScenesModes.${w}`) }}
                </option>
                <option value="pattern">{{ t('templates.library.namesModes.pattern') }}</option>
              </ShiroSelect>
            </label>
            <label v-if="names === 'pattern'" class="shiro-field">
              {{ t('templates.library.namesPattern') }}
              <input
                v-model="pattern"
                class="shiro-input"
                name="template-names-pattern"
                :placeholder="`${patternWord} {n}`"
                :aria-invalid="!patternOk"
                aria-describedby="template-names-hint"
                data-testid="template-names-pattern"
              />
            </label>
            <small id="template-names-hint" class="hint">{{ namesHint }}</small>
          </template>
          <template v-if="book">
            <label class="shiro-field">
              {{ t('templates.library.category') }}
              <input
                v-model="category"
                class="shiro-input"
                name="template-category"
                maxlength="40"
                list="template-categories"
                aria-describedby="template-category-hint"
              />
            </label>
            <small id="template-category-hint" class="hint">{{
              t('templates.library.categoryHint')
            }}</small>
            <datalist id="template-categories">
              <option v-for="c in library.categories.value" :key="c" :value="c" />
            </datalist>
            <fieldset class="icons">
              <legend class="shiro-field">{{ t('templates.library.icon') }}</legend>
              <IconGrid
                v-model="icon"
                :icons="TEMPLATE_ICONS"
                :components="TEMPLATE_ICON_COMPONENTS"
                :label="t('templates.library.icon')"
                :name-of="(i) => t(`templates.library.icons.${i}`)"
                :none="t('templates.library.noIcon')"
              />
            </fieldset>
          </template>
          <section v-if="files.length" class="files">
            <h3 class="t-section-title">
              {{ book ? t('templates.library.subtemplates') : t('templates.library.markdown') }}
            </h3>
            <div v-for="f in files" :key="f.path" class="file">
              <code>{{ f.path }}</code>
              <button
                type="button"
                class="shiro-button small"
                data-testid="edit-template-file"
                @click="editing = f"
              >
                {{ t('templates.settings.edit') }}
              </button>
            </div>
          </section>
          <p v-if="failed" class="err" role="alert">{{ t('states.error') }}</p>
          <div class="shiro-dialog-actions">
            <DialogClose class="shiro-button" type="button">{{
              t('templates.settings.cancel')
            }}</DialogClose>
            <button
              type="submit"
              class="shiro-button primary"
              data-testid="edit-template-save"
              :disabled="!name.trim() || busy"
            >
              {{ t('templates.library.save') }}
            </button>
          </div>
        </form>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
  <TemplateFileDialog
    v-if="editing"
    :id="editing.id"
    v-model:open="editOpen"
    :path="editing.path"
    :name="template.name"
    :language="editing.language"
    :source="editing.text"
    :hint="t('templates.library.fileHint')"
    @saved="savedFile"
  />
</template>

<style scoped>
.edit {
  width: min(560px, calc(100 * var(--vw) - 32px));
}
.body {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  margin-top: var(--space-3);
}
.hint {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.icons {
  margin: 0;
  padding: 0;
  border: 0;
}
.files {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}
.file {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}
code {
  font: var(--type-mono-count);
  color: var(--ink-muted);
  overflow-wrap: anywhere;
}
.err {
  color: var(--danger);
  font: var(--type-ui-body);
}
</style>
