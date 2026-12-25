<script setup lang="ts">
import {
  bookVariables,
  choicesInBook,
  type ItemAnswers,
  type ItemTemplate,
  type TemplateQuestion,
  type TemplateVariables,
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
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTemplateQuestionsStore } from '../../stores/templateQuestions'
import { useTemplatesStore } from '../../stores/templates'
import { useWorkspaceStore } from '../../stores/workspace'
import SetupChoices from '../home/SetupChoices.vue'
import SetupField from '../home/SetupField.vue'
import { questionControl, questionPreview, startingAnswers } from './questionSheet'

// Questions when an item is made (docs/templates/README.md, “Questions when an item is made”): the
// sheet a scene, chapter, entry or note template that asks opens once the writer picks it from a
// menu, before anything is made. Its questions on one side, with the setup screen's controls;
// beside them what it makes, as the answers shape it. Confirm (or Enter) makes the item with the
// answers; Cancel or Escape makes nothing. Mounted once by the project view.
const { t } = useI18n()
const questions = useTemplateQuestionsStore()
const templates = useTemplatesStore()
const workspace = useWorkspaceStore()

const template = computed<ItemTemplate | null>(() => questions.asking?.template ?? null)
const open = computed({
  get: () => template.value !== null,
  set: (o) => {
    if (!o) questions.answer(null)
  },
})
const answers = ref<ItemAnswers>({})
/** The book's variables, so a cast slot reads the lead's name in the preview. */
const vars = shallowRef<Partial<TemplateVariables>>({})
watch(
  template,
  async (x) => {
    if (!x) return
    answers.value = startingAnswers(x)
    vars.value = {}
    const v = workspace.vault
    if (!v) return
    const read = await bookVariables(v, { world: workspace.world ?? undefined }).catch(() => null)
    if (read && template.value === x) vars.value = read
  },
  { immediate: true },
)

/** Where a choice's variant is found: the book's own templates, then its plugins' and Shiro's. */
const library = computed(
  () => templates.available.filter((x) => x.kind !== 'book') as readonly ItemTemplate[],
)
const preview = computed(() =>
  template.value ? questionPreview(template.value, answers.value, library.value, vars.value) : null,
)
const kind = computed(() => template.value?.kind ?? 'scene')

/** Its choices as this book can answer it: the cast it names, by name, and none it lacks (2.5). */
const inBook = (q: TemplateQuestion): TemplateQuestion => ({
  ...q,
  choices: choicesInBook(q, vars.value.values ?? {}),
})
// An answer left on a choice this book cannot give takes the first it can.
watch(vars, () => {
  const x = template.value
  if (!x?.ask) return
  for (const q of x.ask) {
    if (questionControl(q) !== 'choices') continue
    const shown = choicesInBook(q, vars.value.values ?? {})
    const at = answers.value[q.id] ?? q.default
    if (shown.length && !shown.some((c) => c.id === at))
      answers.value = { ...answers.value, [q.id]: shown[0]!.id }
  }
})

function set(q: TemplateQuestion, value: string) {
  answers.value = { ...answers.value, [q.id]: value }
}
const fieldId = (q: TemplateQuestion) => `template-q-${q.id}`

function confirm() {
  if (template.value) questions.answer({ ...answers.value })
}
/**
 * Enter on a choice picks it and confirms, as Enter in a field does. In an answer of several lines
 * Enter breaks the line, and Cmd+Enter (Ctrl+Enter) confirms.
 */
function onKey(e: KeyboardEvent) {
  if (e.key !== 'Enter' || e.isComposing || e.shiftKey) return
  if ((e.metaKey || e.ctrlKey) && e.target instanceof HTMLTextAreaElement) {
    e.preventDefault()
    return confirm()
  }
  const radio = (e.target as HTMLElement).closest<HTMLElement>('[role=radio]')
  if (!radio) return
  e.preventDefault()
  radio.click()
  void nextTick(confirm)
}

const form = ref<HTMLFormElement>()
/** The first question has the focus: its field, or its picked choice. */
function focusFirst(e: Event) {
  e.preventDefault()
  void nextTick(() =>
    form.value
      ?.querySelector<HTMLElement>(
        '.q:first-of-type input, .q:first-of-type textarea, .q:first-of-type [role=radio][aria-checked=true], .q:first-of-type [role=radio]',
      )
      ?.focus(),
  )
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent
        v-if="template"
        class="shiro-dialog questions-sheet"
        data-testid="template-questions"
        @open-auto-focus="focusFirst"
      >
        <DialogTitle class="shiro-dialog-title">{{
          t(`templates.questions.title.${kind}`, { name: template.name })
        }}</DialogTitle>
        <DialogDescription class="shiro-dialog-text">{{
          t('templates.questions.hint')
        }}</DialogDescription>
        <form ref="form" class="body" @submit.prevent="confirm" @keydown="onKey">
          <div class="asks" role="group" :aria-label="t('templates.questions.questions')">
            <div v-for="q in template.ask" :key="q.id" class="q" :data-question="q.id">
              <label v-if="questionControl(q) !== 'choices'" class="q-label" :for="fieldId(q)">{{
                q.question
              }}</label>
              <p v-else :id="`${fieldId(q)}-label`" class="q-label">{{ q.question }}</p>
              <p v-if="q.why" class="q-why">{{ q.why }}</p>
              <SetupChoices
                v-if="questionControl(q) === 'choices'"
                :q="inBook(q)"
                :picked="answers[q.id] ?? q.default"
                :labelledby="`${fieldId(q)}-label`"
                :testid="`template-q-${q.id}`"
                @pick="set(q, $event)"
              />
              <SetupField
                v-else
                :id="fieldId(q)"
                :model-value="answers[q.id] ?? ''"
                :placeholder="q.placeholder"
                :name="q.type === 'name'"
                :multiline="q.type === 'text'"
                :testid="`template-q-${q.id}`"
                @update:model-value="set(q, $event)"
              />
            </div>
          </div>

          <section
            v-if="preview"
            class="preview"
            data-testid="template-questions-preview"
            :aria-label="t('templates.questions.preview')"
            aria-live="polite"
          >
            <span class="lbl">{{ t('templates.questions.preview') }}</span>
            <p class="name" data-testid="template-questions-name">
              {{ preview.title || preview.name }}
            </p>
            <dl v-if="preview.pov || preview.label" class="meta">
              <template v-if="preview.pov">
                <dt>{{ t('templates.questions.pov') }}</dt>
                <dd data-testid="template-questions-pov">{{ preview.pov }}</dd>
              </template>
              <template v-if="preview.label">
                <dt>{{ t('templates.questions.label') }}</dt>
                <dd data-testid="template-questions-label">{{ preview.label }}</dd>
              </template>
            </dl>
            <p v-if="preview.synopsis" class="prompt synopsis">{{ preview.synopsis }}</p>
            <div v-if="preview.scenes.length" class="block">
              <span class="lbl">{{ t('templates.questions.scenes') }}</span>
              <ul class="plain">
                <li v-for="(s, i) in preview.scenes" :key="i">
                  {{ s.title }}
                  <span v-if="s.pov || s.label" class="faint">{{
                    [s.pov, s.label].filter(Boolean).join(' · ')
                  }}</span>
                </li>
              </ul>
            </div>
            <div v-if="preview.fields.length" class="block">
              <span class="lbl">{{ t('templates.questions.fields') }}</span>
              <ul class="plain" data-testid="template-questions-fields">
                <li v-for="f in preview.fields" :key="f.key" class="prompt">{{ f.prompt }}</li>
              </ul>
            </div>
            <div class="block">
              <span class="lbl">{{ t('templates.questions.prompts') }}</span>
              <ul
                v-if="preview.prompts.length"
                class="plain"
                data-testid="template-questions-prompts"
              >
                <li v-for="(p, i) in preview.prompts" :key="i" class="prompt">{{ p }}</li>
              </ul>
              <p v-else class="faint">{{ t('templates.questions.none') }}</p>
              <p v-if="preview.text" class="text">{{ preview.text }}</p>
            </div>
          </section>

          <div class="shiro-dialog-actions actions">
            <DialogClose
              class="shiro-button"
              type="button"
              data-testid="template-questions-cancel"
              >{{ t('templates.questions.cancel') }}</DialogClose
            >
            <button
              type="submit"
              class="shiro-button primary"
              data-testid="template-questions-confirm"
            >
              {{ t(`templates.questions.confirm.${kind}`) }}
            </button>
          </div>
        </form>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.questions-sheet {
  width: min(820px, calc(100 * var(--vw) - 32px));
}
.body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 300px);
  gap: var(--space-5);
  margin-top: var(--space-4);
  align-items: start;
}
@media (max-width: 720px) {
  .body {
    grid-template-columns: minmax(0, 1fr);
  }
}
.asks {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  min-width: 0;
}
.q {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.q-label {
  margin: 0;
  font: var(--type-ui-label);
  color: var(--ink-muted);
}
.q-why {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.preview {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-3);
  border-radius: var(--radius-lg);
  background: var(--sheet-sunken);
  min-width: 0;
}
.lbl {
  font: var(--type-ui-caption);
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
.name {
  margin: 0;
  font: var(--type-ui-body-strong);
  color: var(--ink);
  overflow-wrap: anywhere;
}
.meta {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 2px var(--space-3);
  margin: 0;
  font: var(--type-ui-meta);
}
.meta dt {
  color: var(--ink-faint);
}
.meta dd {
  margin: 0;
  color: var(--ink);
  overflow-wrap: anywhere;
}
.block {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.plain {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
  font: var(--type-ui-body);
  color: var(--ink);
}
/* A prompt as the editor shows one: faint and italic, the writer's to answer. */
.prompt {
  font-style: italic;
  color: var(--ink-muted);
  overflow-wrap: anywhere;
}
.synopsis {
  margin: 0;
  font: var(--type-ui-body);
  font-style: italic;
}
.text {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink);
  white-space: pre-wrap;
}
.faint {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.actions {
  grid-column: 1 / -1;
}
</style>
