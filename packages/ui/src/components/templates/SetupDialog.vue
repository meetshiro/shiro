<script setup lang="ts">
import { langOf } from '@shiro/core'
import {
  addFromTemplate,
  fillNames,
  castNames,
  templateAdditions,
  setupOf,
  templateStructures,
  type TemplateAdditions,
  type BookTemplate,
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
import { additionLines, applyOffers, defaultOffers, namesIn } from './additionLines'
import DefaultOffers from './DefaultOffers.vue'
import { useTemplatesStore } from '../../stores/templates'
import { useWorkspaceStore } from '../../stores/workspace'
import SetupScreen from '../home/SetupScreen.vue'

// Settings › Book › Setup (docs/templates, "Setup screens"): the book template's setup screen
// opened again on the answers the book was made with. Below it, what the new answers change: the
// cards they add, which come in as chapters where they fall, and the leads the template named,
// named again. It never removes anything: a trope taken off leaves its chapters to the writer.
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{
  template: BookTemplate
  /**
   * A setup not finished (docs/start-with-ai, "From a template, resumable"): the answers, step and
   * length it was left at. The book is still empty, so applying makes it from the template.
   */
  resume?: { answers?: Record<string, string>; step?: string; target?: number | null }
}>()
const emit = defineEmits<{
  done: []
  /** The answers or the step changed, for a setup not finished to keep. */
  changed: [answers: Record<string, string>, step: string]
}>()
const { t, n } = useI18n()
const workspace = useWorkspaceStore()
const templates = useTemplatesStore()

const language = computed<'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'>(() =>
  langOf(workspace.vault?.project.language),
)
const answers = ref<Record<string, string>>({})
const step = ref('')
const adds = ref<TemplateAdditions | null>(null)
const busy = ref(false)
const failed = ref(false)
const book = computed(() => templateStructures(props.template, language.value).book)

watch(
  open,
  (o) => {
    if (!o) return
    const v = workspace.vault
    const was = v ? setupOf(v.project) : null
    answers.value = {
      ...Object.fromEntries(
        props.template.ask
          .filter((q) => !props.template.ask.some((x) => x.after === q.id))
          .map((q) => [q.id, q.default]),
      ),
      ...(was?.answers ?? {}),
      ...(props.resume?.answers ?? {}),
    }
    step.value =
      (props.resume?.step && props.template.steps.some((x) => x.id === props.resume!.step)
        ? props.resume.step
        : props.template.steps[0]?.id) ?? ''
    failed.value = false
    busy.value = false
  },
  { immediate: true },
)

watch(
  [answers, step],
  () => {
    if (open.value && props.resume) emit('changed', { ...answers.value }, step.value)
  },
  { deep: true },
)

let asked = 0
watch(
  [answers, open],
  async () => {
    const v = workspace.vault
    if (!open.value || !v) return
    const n = ++asked
    const a = await templateAdditions(
      v,
      props.template,
      answers.value,
      workspace.world ?? undefined,
      book.value,
    )
    if (n === asked) adds.value = a
  },
  { deep: true, immediate: true },
)

/** What setting it up again changes, one line each. */
const lines = computed(() => {
  const a = adds.value
  if (!a) return []
  const names = castNames(props.template, answers.value)
  const out: { id: string; label: string; items: string[] }[] = []
  if (a.cards.length)
    out.push({
      id: 'cards',
      label: t('templates.setupAgain.cards'),
      items: a.cards.map((c) => fillNames(c.name, names)),
    })
  if (a.renames.length)
    out.push({
      id: 'renames',
      label: t('templates.setupAgain.renames'),
      items: a.renames.map((r) => `${r.from} → ${r.to}`),
    })
  if (a.cast.length)
    out.push({
      id: 'cast',
      label: t('templates.addFromTemplate.cast'),
      items: a.cast.map((c) => c.name),
    })
  if (a.notes.length)
    out.push({
      id: 'notes',
      label: t('templates.addFromTemplate.notes'),
      items: a.notes.map((x) => x.title),
    })
  out.push(...additionLines(a, t, (x) => n(x)))
  return out
})

/** The template's defaults the book has none of, offered with a checkbox each (3.8). */
const offers = computed(() => {
  const a = adds.value
  if (!a) return []
  const own = templates.available.filter((x) => x.where === 'own')
  return defaultOffers(a, namesIn(a.templates, own), t, workspace.customKinds)
})
const declined = ref<string[]>([])
watch(open, (o) => {
  if (o) declined.value = []
})

const screen = ref<InstanceType<typeof SetupScreen>>()

async function apply() {
  const v = workspace.vault
  if (!v || busy.value) return
  busy.value = true
  failed.value = false
  try {
    // The template's defaults too: one change in the book's history (docs/templates/README.md,
    // “History”).
    await templates.action(props.template, async () => {
      await addFromTemplate(v, {
        template: props.template,
        answers: answers.value,
        available: templates.forNewProject(language.value).items,
        book: book.value,
        ...(workspace.world ? { world: workspace.world } : {}),
        ...(props.resume?.target ? { target: props.resume.target } : {}),
      })
      await applyOffers(v, offers.value, declined.value)
    })
    workspace.touch()
    workspace.touchWorld()
    emit('done')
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
      <DialogContent class="shiro-dialog setup-dialog" data-testid="setup-again">
        <DialogTitle class="shiro-dialog-title">{{ t('templates.setupAgain.title') }}</DialogTitle>
        <DialogDescription class="shiro-dialog-text">{{
          t('templates.setupAgain.hint')
        }}</DialogDescription>
        <div class="scroll">
          <SetupScreen
            ref="screen"
            v-model:answers="answers"
            v-model:step="step"
            :template="template"
            :language="language"
          />
        </div>
        <div class="adds" data-testid="setup-again-adds">
          <dl v-if="lines.length">
            <template v-for="l in lines" :key="l.id">
              <dt>{{ l.label }}</dt>
              <dd :data-adds="l.id">{{ l.items.join(' · ') }}</dd>
            </template>
          </dl>
          <p v-else-if="!offers.length" class="hint">{{ t('templates.setupAgain.nothing') }}</p>
          <DefaultOffers v-model:declined="declined" :offers="offers" />
          <p class="hint">{{ t('templates.setupAgain.keeps') }}</p>
        </div>
        <p v-if="failed" class="err" role="alert">{{ t('states.error') }}</p>
        <div class="shiro-dialog-actions">
          <DialogClose as-child>
            <button type="button" class="shiro-button">{{ t('home.create.cancel') }}</button>
          </DialogClose>
          <!-- One question at a time, as on the new book's page: Back and Next between them. -->
          <span class="spacer" />
          <button
            v-if="(screen?.index ?? 0) > 0"
            type="button"
            class="shiro-button"
            data-testid="setup-again-back"
            @click="screen?.back()"
          >
            {{ t('home.create.setup.back') }}
          </button>
          <button
            v-if="!screen?.last"
            type="button"
            class="shiro-button"
            data-testid="setup-again-next"
            @click="screen?.next()"
          >
            {{ screen?.skippable ? t('home.create.setup.skip') : t('home.create.setup.next') }}
          </button>
          <button
            type="button"
            class="shiro-button primary"
            data-testid="setup-again-apply"
            :disabled="busy"
            @click="apply"
          >
            {{ t('templates.setupAgain.apply') }}
          </button>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.spacer {
  flex: 1;
}
.setup-dialog {
  width: min(1180px, calc(100 * var(--vw) - 32px));
  max-height: calc(100 * var(--vh) - 48px);
  display: flex;
  flex-direction: column;
}
.scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: var(--space-2) 0;
}
.adds {
  border-top: 1px solid var(--line);
  padding-top: var(--space-3);
  margin-top: var(--space-3);
}
.adds dl {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: var(--space-1) var(--space-4);
  margin: 0 0 var(--space-2);
  font: var(--type-ui-body);
}
.adds dt {
  color: var(--ink-muted);
}
.adds dd {
  margin: 0;
}
.hint {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.err {
  color: var(--danger);
  font: var(--type-ui-meta);
}
</style>
