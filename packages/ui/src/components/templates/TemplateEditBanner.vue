<script setup lang="ts">
import type { TemplateKeepWords } from '@shiro/core'
import { LayoutTemplate } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { wordsIn } from '../../i18n/messages'
import { useRoute, useRouter } from 'vue-router'
import { useNoticesStore } from '../../stores/notices'
import { useTemplateEditStore } from '../../stores/templateEdit'
import ConfirmDialog from '../base/ConfirmDialog.vue'
import EditTemplateDialog from './EditTemplateDialog.vue'

// The banner of a template being edited as a book (Edit template, docs/templates/README.md,
// “Edit template”): which template it is, Save template, Close without saving (asked first when
// something changed), and the template's name and look in the Edit template dialog. While it shows,
// the shell hides what makes no sense for a template: Publish, the word goal, switching books.
const { t, locale } = useI18n()
const QUOTES: Partial<Record<string, [string, string]>> = {
  fr: ['«\u00a0', '\u00a0»'],
  de: ['„', '“'],
  es: ['«', '»'],
  ja: ['「', '」'],
}
/** Titles quoted as the interface's language quotes them, in a list: “The wall” and “Storm”. */
const list = (names: string[]) =>
  new Intl.ListFormat(locale.value, { type: 'conjunction' }).format(
    names.map((x) => (QUOTES[locale.value] ?? ['“', '”']).join(x)),
  )
const router = useRouter()
const route = useRoute()
/**
 * Settings › Book › Templates, where a scene's prompts come from: under Publish, which edit mode
 * hides from the lenses, so the banner opens it (docs/templates/README.md, “Edit template”).
 */
function openTemplates() {
  const projectId = route.params.projectId
  if (typeof projectId !== 'string') return
  void router.push({
    name: 'lens',
    params: { projectId, lens: 'publish' },
    query: { section: 'templates' },
  })
}
const edit = useTemplateEditStore()
const notices = useNoticesStore()

const template = computed(() => edit.editing?.template ?? null)
const busy = ref(false)
/** What the last save left out or changed, until the next. */
const left = ref<{ text: string[]; prompted: string[] } | null>(null)

/** The cast slots and the question in the book's language, as Save project as template has them. */
async function words(): Promise<TemplateKeepWords> {
  const inBook = await wordsIn(t, edit.editing?.language)
  const w = (k: string) => inBook(`templates.project.words.${k}`, { n: '{n}' })
  return {
    role: {
      lead: w('lead'),
      supporting: w('supporting'),
      mentioned: w('mentioned'),
      new: w('new'),
    },
    pov: { question: w('povQuestion'), one: w('povOne'), turns: w('povTurns') },
  }
}

async function save() {
  if (busy.value) return
  busy.value = true
  try {
    const saved = await edit.save(await words())
    if (!saved) return
    left.value = saved.text.length || saved.prompted.length ? saved : null
    notices.say(t('templates.editing.saved', { name: saved.name }))
  } catch {
    notices.say({ text: t('templates.editing.failed'), colour: 'vermilion' })
  } finally {
    busy.value = false
  }
}

const asking = ref(false)
async function close() {
  if (await edit.changed()) asking.value = true
  else leave()
}
function leave() {
  edit.stop()
  left.value = null
  void router.push('/')
}

const looking = ref(false)
</script>

<template>
  <div
    v-if="edit.active && template"
    class="template-edit"
    role="region"
    :aria-label="t('templates.editing.banner', { name: template.name })"
    data-testid="template-edit-banner"
  >
    <LayoutTemplate class="mark" :size="16" :stroke-width="1.8" aria-hidden="true" />
    <div class="words">
      <p class="what">{{ t('templates.editing.banner', { name: template.name }) }}</p>
      <p class="hint">{{ t('templates.editing.hint') }}</p>
      <p v-if="left?.text.length" class="left" role="status" data-testid="template-edit-text">
        {{ t('templates.editing.notSaved', { names: list(left.text) }) }}
      </p>
      <p v-if="left?.prompted.length" class="left" role="status">
        {{ t('templates.editing.prompted', { names: list(left.prompted) }) }}
      </p>
    </div>
    <div class="actions">
      <button
        type="button"
        class="shiro-button small"
        data-testid="template-edit-templates"
        @click="openTemplates"
      >
        {{ t('templates.editing.templates') }}
      </button>
      <button
        type="button"
        class="shiro-button small"
        data-testid="template-edit-look"
        @click="looking = true"
      >
        {{ t('templates.editing.look') }}
      </button>
      <button
        type="button"
        class="shiro-button small"
        data-testid="template-edit-close"
        @click="close"
      >
        {{ t('templates.editing.close') }}
      </button>
      <button
        type="button"
        class="shiro-button small primary"
        data-testid="template-edit-save"
        :disabled="busy"
        @click="save"
      >
        {{ t('templates.editing.save') }}
      </button>
    </div>
    <ConfirmDialog
      v-model:open="asking"
      :title="t('templates.editing.closeTitle', { name: template.name })"
      :message="t('templates.editing.closeMessage')"
      :action="t('templates.editing.close')"
      :cancel="t('templates.editing.keep')"
      danger
      @confirm="leave"
    />
    <EditTemplateDialog
      v-model:open="looking"
      :template="template"
      @saved="(name) => (edit.refresh(), notices.say(t('templates.library.saved', { name })))"
    />
  </div>
</template>

<style scoped>
/* On the sheet, not the window: the assistant beside it keeps its own foot, and covers the
   banner when it lies over the sheet on a narrow window (the shell's panel is 10). */
.template-edit {
  position: absolute;
  left: 50%;
  bottom: 16px;
  z-index: 7;
  display: flex;
  flex-wrap: wrap;
  gap: 8px 12px;
  align-items: center;
  width: max-content;
  max-width: calc(100% - 32px);
  padding: 10px 12px 10px 14px;
  border-radius: var(--radius-lg);
  background: var(--sheet);
  box-shadow:
    0 0 0 1px var(--edge),
    var(--shadow-float);
  color: var(--ink);
  transform: translateX(-50%);
}
.mark {
  flex: none;
  color: var(--ink-muted);
}
.words {
  flex: 1 1 260px;
  min-width: 0;
}
.words p {
  margin: 0;
}
.what {
  font: var(--type-ui-body-strong);
}
.hint,
.left {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
</style>
