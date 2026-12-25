<script setup lang="ts">
import { langOf } from '@shiro/core'
import {
  addFromTemplate,
  templateAdditions,
  typeOf,
  type AvailableTemplate,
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
import { useStructuresStore } from '../../stores/structures'
import { useTemplatesStore } from '../../stores/templates'
import { useWorkspaceStore } from '../../stores/workspace'

// Add from a template (docs/templates, 10A): a book template's additions to a book that already
// exists. It lists what it adds, the cast, notes, labels, kinds and templates the book doesn't
// have yet and the structures when it has none, and never touches the chapters, scenes or text.
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{ initial?: string }>()
const emit = defineEmits<{ added: [name: string] }>()
const { t, n } = useI18n()
const workspace = useWorkspaceStore()
const templates = useTemplatesStore()
const structures = useStructuresStore()

const language = computed<'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'>(() =>
  langOf(workspace.vault?.project.language),
)
const offer = computed(() => templates.forNewProject(language.value))
/**
 * Book templates that bring something besides chapters: a cast, notes, labels, kinds, templates, scene
 * fields, lanes, statuses, compile settings, editions or export styles.
 */
const offered = computed(() =>
  offer.value.projects.filter(
    (x) =>
      x.binder?.cast.length ||
      x.binder?.notes.length ||
      x.ask.some((q) => q.choices.some((c) => c.cast?.length || c.notes?.length)) ||
      x.labels?.length ||
      x.templates.length ||
      x.fields.length ||
      x.lanes.length ||
      x.statuses?.length ||
      Object.keys(x.compile).length ||
      x.editions.length ||
      x.styles.length,
  ),
)
const chosenId = ref('')
const chosen = computed<AvailableTemplate<BookTemplate> | null>(
  () => offered.value.find((x) => x.id === chosenId.value) ?? null,
)
const answers = ref<Record<string, string>>({})
const adds = ref<TemplateAdditions | null>(null)
const busy = ref(false)
const failed = ref(false)

function choose(id: string) {
  chosenId.value = id
  answers.value = Object.fromEntries((chosen.value?.ask ?? []).map((q) => [q.id, q.default]))
}

watch(open, (o) => {
  if (!o) return
  failed.value = false
  busy.value = false
  const v = workspace.vault
  const own = typeof v?.project.template === 'string' ? v.project.template : ''
  const pick =
    offered.value.find((x) => x.id === props.initial) ??
    offered.value.find((x) => x.id === own) ??
    offered.value.find((x) => x.type === typeOf(v?.project ?? {})) ??
    offered.value[0]
  if (pick) choose(pick.id)
})

let asked = 0
watch(
  [chosen, answers, open],
  async () => {
    const v = workspace.vault
    const tpl = chosen.value
    if (!open.value || !v || !tpl) return
    const n = ++asked
    const a = await templateAdditions(v, tpl, answers.value, workspace.world ?? undefined)
    if (n === asked) adds.value = a
  },
  { deep: true },
)

const bookStructure = computed(
  () => structures.books.find((s) => s.id === adds.value?.structure) ?? null,
)
const sceneStructure = computed(
  () => structures.scenes.find((s) => s.id === adds.value?.sceneStructure) ?? null,
)
/** What the template adds, one line each. */
const lines = computed(() => {
  const a = adds.value
  if (!a) return []
  const out: { id: string; label: string; items: string[] }[] = []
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
  if (a.labels.length)
    out.push({
      id: 'labels',
      label: t('templates.addFromTemplate.labels'),
      items: a.labels.map((l) => l.name),
    })
  if (a.extensions.length)
    out.push({
      id: 'extensions',
      label: t('templates.addFromTemplate.extensions'),
      items: a.extensions.map((k) => t(`extensions.${k}`)),
    })
  const shapes = [bookStructure.value?.name, sceneStructure.value?.name].filter(
    (x): x is string => !!x,
  )
  if (shapes.length)
    out.push({ id: 'structures', label: t('templates.addFromTemplate.structures'), items: shapes })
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
watch(chosenId, () => (declined.value = []))
/** Something to add: a line, or a default to set. */
const anything = computed(() => lines.value.length > 0 || offers.value.length > 0)

async function add() {
  const v = workspace.vault
  const tpl = chosen.value
  if (!v || !tpl || busy.value || !anything.value) return
  busy.value = true
  failed.value = false
  try {
    // The template's defaults too: one change in the book's history (docs/templates/README.md,
    // “History”).
    await templates.action(tpl, async () => {
      await addFromTemplate(v, {
        template: tpl,
        answers: answers.value,
        available: offer.value.items,
        book: bookStructure.value,
        scene: sceneStructure.value,
        ...(workspace.world ? { world: workspace.world } : {}),
      })
      await applyOffers(v, offers.value, declined.value)
    })
    workspace.touch()
    workspace.touchWorld()
    await structures.reload()
    emit('added', tpl.name)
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
      <DialogContent class="shiro-dialog wide" data-testid="add-from-template">
        <DialogTitle class="shiro-dialog-title">{{
          t('templates.addFromTemplate.title', { title: workspace.vault?.project.title ?? '' })
        }}</DialogTitle>
        <DialogDescription class="shiro-dialog-text">{{
          t('templates.addFromTemplate.hint')
        }}</DialogDescription>
        <form class="body" @submit.prevent="add">
          <nav class="list" :aria-label="t('templates.sheet.list')">
            <button
              v-for="x in offered"
              :key="x.id"
              type="button"
              class="nav-row"
              :class="{ on: x.id === chosenId }"
              :aria-pressed="x.id === chosenId"
              :data-template="x.id"
              @click="choose(x.id)"
            >
              {{ x.name }}
            </button>
          </nav>
          <div v-if="chosen" class="detail">
            <div
              v-for="q in chosen.ask.filter((x) => x.type === 'choice' && x.choices.length <= 5)"
              :key="q.id"
              class="field"
              :data-testid="`add-from-template-question-${q.id}`"
            >
              <span :id="`kq-${q.id}`" class="lbl">{{ q.question }}</span>
              <div class="shiro-segmented" role="radiogroup" :aria-labelledby="`kq-${q.id}`">
                <button
                  v-for="c in q.choices"
                  :key="c.id"
                  type="button"
                  role="radio"
                  :aria-checked="answers[q.id] === c.id"
                  :data-choice="c.id"
                  @click="answers = { ...answers, [q.id]: c.id }"
                >
                  {{ c.label }}
                </button>
              </div>
            </div>
            <div class="adds" data-testid="add-from-template-adds">
              <span class="lbl">{{ t('templates.addFromTemplate.adds') }}</span>
              <dl v-if="lines.length">
                <template v-for="l in lines" :key="l.id">
                  <dt>{{ l.label }}</dt>
                  <dd :data-adds="l.id">{{ l.items.join(', ') }}</dd>
                </template>
              </dl>
              <p v-else-if="!offers.length" class="hint">
                {{ t('templates.addFromTemplate.nothing') }}
              </p>
            </div>
            <DefaultOffers v-model:declined="declined" :offers="offers" />
            <p class="keeps" data-testid="add-from-template-keeps">
              {{
                adds?.makes
                  ? t('templates.addFromTemplate.makes')
                  : t('templates.addFromTemplate.keeps')
              }}
            </p>
          </div>
          <p v-if="failed" class="err" role="alert">{{ t('states.error') }}</p>
          <div class="shiro-dialog-actions">
            <DialogClose class="shiro-button" type="button">{{
              t('home.create.cancel')
            }}</DialogClose>
            <button
              type="submit"
              class="shiro-button primary"
              data-testid="add-from-template-apply"
              :disabled="!anything || busy"
            >
              {{ t('templates.addFromTemplate.add') }}
            </button>
          </div>
        </form>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.wide {
  width: min(720px, calc(100 * var(--vw) - 32px));
}
.body {
  display: grid;
  grid-template-columns: 200px minmax(0, 1fr);
  gap: var(--space-3) var(--space-5);
  margin-top: var(--space-3);
}
.list {
  display: flex;
  flex-direction: column;
  max-height: 360px;
  overflow-y: auto;
}
.detail {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  min-width: 0;
}
.field,
.adds {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.lbl {
  font: var(--type-ui-caption);
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
dl {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: 6px var(--space-3);
  margin: 0;
  font: var(--type-ui-body);
}
dt {
  color: var(--ink-muted);
}
dd {
  margin: 0;
  color: var(--ink);
}
.hint,
.keeps {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.keeps {
  padding: var(--space-2);
  border-radius: var(--radius-md);
  background: var(--panel);
}
.err {
  grid-column: 1 / -1;
  color: var(--danger);
  font: var(--type-ui-body);
}
.shiro-dialog-actions {
  grid-column: 1 / -1;
}
@media (max-width: 560px) {
  .body {
    grid-template-columns: 1fr;
  }
}
</style>
