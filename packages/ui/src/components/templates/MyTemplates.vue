<script setup lang="ts">
import type { AvailableTemplate } from '@shiro/core'
import { LayoutTemplate } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useNoticesStore } from '../../stores/notices'
import { useUiStore } from '../../stores/ui'
import NameDialog from '../base/NameDialog.vue'
import EditTemplateDialog from './EditTemplateDialog.vue'
import { useEditAsBook } from './editAsBook'
import TemplateImport from './TemplateImport.vue'
import TemplateRowMenu from './TemplateRowMenu.vue'
import { TEMPLATE_ICON_COMPONENTS } from './templateIcons'
import { libraryActions, useTemplateLibrary, type TemplateAction } from './templateLibrary'

// My library's templates (docs/templates/README.md, “The library”): every template of the writer's,
// book templates first, each with the ⋯ menu the shelf's Your templates has (TemplateRowMenu), and
// Import template….
const { t } = useI18n()
const library = useTemplateLibrary()
const ui = useUiStore()
const notices = useNoticesStore()
const editAsBook = useEditAsBook()

const KINDS = ['book', 'chapter', 'scene', 'entry', 'note'] as const
const rows = computed(() =>
  [...library.mine.value].sort(
    (a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || a.name.localeCompare(b.name),
  ),
)
const about = (x: AvailableTemplate) =>
  [
    t(`templates.library.kinds.${x.kind}`),
    x.kind === 'book' ? (x.category ?? '') : '',
    x.description,
  ]
    .filter(Boolean)
    .join(' · ')

const editing = ref<AvailableTemplate | null>(null)
const editOpen = computed({
  get: () => !!editing.value,
  set: (o: boolean) => {
    if (!o) editing.value = null
  },
})
const renaming = ref<AvailableTemplate | null>(null)
const renameOpen = computed({
  get: () => !!renaming.value,
  set: (o: boolean) => {
    if (!o) renaming.value = null
  },
})

async function act(x: AvailableTemplate, a: TemplateAction) {
  // A book template opens as a book made from it; any other in the Edit template dialog.
  if (a === 'edit' && x.kind === 'book') await editAsBook(x.id)
  else if (a === 'edit') editing.value = x
  else if (a === 'rename') renaming.value = x
  else if (a === 'default') {
    const on = ui.defaultTemplate !== x.id
    library.setDefault(on ? x.id : null)
    notices.say(
      on
        ? t('templates.library.defaultSet', { name: x.name })
        : t('templates.library.defaultCleared'),
    )
  } else if (a === 'duplicate') {
    if (await library.duplicate(x.kind, x.id))
      notices.say(t('templates.library.duplicated', { name: x.name }))
  } else if (a === 'export') {
    if (await library.exportMine(x.kind, x.id))
      notices.say(t('templates.library.exported', { name: x.name }))
  } else if (a === 'delete') {
    await library.remove(x.kind, x.id)
    notices.say(t('templates.library.deleted', { name: x.name }))
  }
}
async function rename(name: string) {
  const x = renaming.value
  if (!x) return
  await library.rename(x.kind, x.id, name)
  notices.say(t('templates.library.renamed', { name }))
}
</script>

<template>
  <section class="shiro-island" data-testid="my-templates">
    <div class="head">
      <h3 class="t-section-title">{{ t('templates.library.section') }}</h3>
      <TemplateImport quiet />
    </div>
    <p class="hint">{{ t('templates.library.sectionHint') }}</p>
    <p v-if="!rows.length" class="hint">{{ t('templates.library.sectionEmpty') }}</p>
    <div
      v-for="x in rows"
      :key="`${x.kind}:${x.id}`"
      class="row"
      data-testid="my-template"
      :data-kind="x.kind"
      :data-template="x.id"
    >
      <component
        :is="x.kind === 'book' && x.icon ? TEMPLATE_ICON_COMPONENTS[x.icon] : LayoutTemplate"
        :size="18"
        :stroke-width="1.6"
        class="icon"
        aria-hidden="true"
      />
      <div class="body">
        <b>
          {{ x.name }}
          <span
            v-if="x.kind === 'book' && ui.defaultTemplate === x.id"
            class="badge"
            data-testid="template-default"
            >{{ t('templates.library.isDefault') }}</span
          >
        </b>
        <small>{{ about(x) }}</small>
      </div>
      <TemplateRowMenu
        :name="x.name"
        :actions="libraryActions(x.kind)"
        :is-default="x.kind === 'book' && ui.defaultTemplate === x.id"
        :share="{ kind: x.kind, id: x.id }"
        @select="(a) => act(x, a)"
      />
    </div>
    <EditTemplateDialog
      v-if="editing"
      v-model:open="editOpen"
      :template="editing"
      @saved="(name) => notices.say(t('templates.library.saved', { name }))"
    />
    <NameDialog
      v-model:open="renameOpen"
      :title="t('templates.library.renameTitle', { name: renaming?.name ?? '' })"
      :label="t('templates.library.renameLabel')"
      :initial="renaming?.name ?? ''"
      @submit="rename"
    />
  </section>
</template>

<style scoped>
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}
.hint {
  margin: 0 0 var(--space-3);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.row {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-2) 0;
  border-top: 1px solid var(--line);
}
.icon {
  flex: none;
  color: var(--ink-muted);
}
.body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.body b {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font: var(--type-ui-body);
  font-weight: 600;
}
.body small {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.badge {
  padding: 0 var(--space-2);
  border-radius: var(--radius-pill);
  background: var(--panel);
  color: var(--ink-muted);
  font: var(--type-ui-caption);
  font-weight: 400;
  line-height: 20px;
}
</style>
