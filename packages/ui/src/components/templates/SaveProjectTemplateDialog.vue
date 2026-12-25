<script setup lang="ts">
import { langOf } from '@shiro/core'
import {
  bookNames,
  setupOf,
  keywordsFor,
  parseBookTemplate,
  previewBookTemplate,
  bookTemplateFiles,
  readStyles,
  templateDefaultsOf,
  templateId,
  thirdLens,
  typeOf,
  type TemplateKeep,
  type TemplateKeepWords,
  type TemplatePreview,
} from '@shiro/core'
import TemplatePreviewPane from './TemplatePreviewPane.vue'
import { KEEP_ALL, keepGroups, keepSub, keptOf, type KeepBook, type KeepKey } from './keepGroups'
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
import { bookLocale, wordsIn } from '../../i18n/messages'
import { useEncryptionStore } from '../../stores/encryption'
import { usePluginsStore } from '../../stores/plugins'
import { useStructuresStore } from '../../stores/structures'
import { useTemplatesStore } from '../../stores/templates'
import { useWorkspaceStore } from '../../stores/workspace'

// Save project as template (docs/templates), from the book bar's menu: what to keep of this
// project's set-up, never its text, notes, comments or World entries. It goes to My library as a
// small plugin of its own, where New project finds it and from which it can go to the gallery.
// My library goes up to Shiro Cloud readable: from an encrypted book, the writer confirms that
// once per book.
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ saved: [name: string] }>()
const { t } = useI18n()
const workspace = useWorkspaceStore()
const plugins = usePluginsStore()
const structures = useStructuresStore()
const templates = useTemplatesStore()

/**
 * The template the book was made from, when it is still installed: Keep the setup copies its
 * setup from it (when the book was set up with one), and the cast it made keeps its slots.
 */
const source = computed(() => {
  void workspace.version
  const v = workspace.vault
  if (!v || typeof v.project.template !== 'string') return null
  const lang = langOf(v.project.language)
  return templates.forNewProject(lang).projects.find((x) => x.id === v.project.template) ?? null
})

const name = ref('')
const description = ref('')
const keep = ref<TemplateKeep>({ ...KEEP_ALL })
const busy = ref(false)
const failed = ref(false)
watch(open, (o) => {
  if (!o) return
  name.value = workspace.vault?.project.title ?? ''
  description.value = ''
  failed.value = false
  keep.value = { ...KEEP_ALL }
  void loadStyles()
})

/** The book's own export styles, by name, for the Publish group's line (4.8). */
const ownStyles = ref<string[]>([])
async function loadStyles() {
  const v = workspace.vault
  ownStyles.value = v ? (await readStyles(v.fs).catch(() => [])).map((x) => x.name) : []
}

/** The book's own templates, by name, for the Templates group's line. */
const ownTemplates = computed(() => templates.available.filter((x) => x.where === 'own'))
/** What the book has, which decides the lines and what each says it holds. */
const book = computed<KeepBook>(() => {
  void workspace.version
  const p = workspace.vault?.project
  const d = p ? templateDefaultsOf(p) : {}
  const names = p ? bookNames(p, workspace.vault?.series) : null
  const g = p?.goals
  return {
    setup: !!source.value && !!p && !!setupOf(p),
    cast: workspace.cast.length,
    leads: workspace.cast.filter((c) => c.role === 'lead').length,
    templates: ownTemplates.value.length,
    defaults:
      ['chapter', 'scene', 'note'].filter((k) => d[k as 'scene'] !== undefined).length +
      Object.keys(d.entry ?? {}).length +
      Object.keys(d.role ?? {}).length,
    fields: p?.fields?.length ?? 0,
    kinds: workspace.customKinds.length,
    keywords: p ? keywordsFor(p).length : 0,
    plotlines: p?.plotlines?.length ?? 0,
    names: !!names && (names.own.chapter || names.own.scene),
    details: !!p?.details,
    goals: !!g && !!(g.target || g.daily || g.writingDays?.length),
    styles: ownStyles.value.length,
  }
})
const groups = computed(() => keepGroups(keep.value, book.value))
/** What a line says it holds, with the book's own counts and names. */
function lineOf(k: KeepKey): string {
  const b = book.value
  const p = workspace.vault?.project
  switch (k) {
    case 'setup':
      return t('templates.project.keep.setup', { name: source.value?.name ?? '' })
    case 'styles':
      return t('templates.project.keep.styles', { names: ownStyles.value.join(', ') })
    case 'templates':
      return ownTemplates.value.length
        ? t('templates.project.keep.templates', {
            names: ownTemplates.value.map((x) => x.name).join(', '),
          })
        : t('templates.project.keep.templatesNone')
    case 'fields':
      return t('templates.project.keep.fields', b.fields)
    case 'kinds':
      return t('templates.project.keep.kinds', {
        names: workspace.customKinds.map((k) => k.name).join(', '),
      })
    case 'keywords':
      return t('templates.project.keep.keywords', b.keywords)
    case 'plotlines':
      return t('templates.project.keep.plotlines', {
        names: (p?.plotlines ?? []).map((x) => x.name).join(', '),
      })
    case 'names': {
      const n = p ? bookNames(p, workspace.vault?.series) : null
      return t('templates.project.keep.names', {
        chapter: t(`templates.project.words.chapter.${n?.chapter ?? 'chapter'}`),
        scene: t(`templates.project.words.scene.${n?.scene ?? 'scene'}`),
      })
    }
    default:
      return t(`templates.project.keep.${k}`)
  }
}
/** What is kept: a line not shown keeps nothing, synopses only with the binder. */
const kept = computed(() => keptOf(keep.value, book.value))
/** The cast slots and the question in the book's language. */
async function words(): Promise<TemplateKeepWords> {
  const inBook = await wordsIn(t, workspace.vault?.project.language)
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

// The same preview as the template sheet: what a book started from this template will hold.
const preview = ref<TemplatePreview | null>(null)
let asked = 0
let timer: ReturnType<typeof setTimeout> | undefined
watch(
  [open, keep, name],
  () => {
    clearTimeout(timer)
    if (!open.value) return
    timer = setTimeout(async () => {
      const v = workspace.vault
      if (!v) return
      const n = ++asked
      try {
        const { files } = await bookTemplateFiles(
          v,
          { id: 'preview', name: name.value.trim() || v.project.title },
          kept.value,
          await words(),
          source.value,
          workspace.world ?? undefined,
        )
        const lang = bookLocale(v.project.language)
        const inBook = await wordsIn(t, lang)
        const tpl = parseBookTemplate(files, 'preview', lang).template
        if (!tpl) return
        const p = await previewBookTemplate({
          template: tpl,
          title: v.project.title,
          language: lang,
          book: keep.value.structures ? structures.book : null,
          scene: keep.value.structures ? structures.defaultScene : null,
          target: null,
          start: tpl.start,
          starter: {
            chapter: inBook('write.firstChapter'),
            scene: inBook('write.firstScene'),
          },
          answers: {},
        })
        if (n === asked) preview.value = p
      } catch {
        if (n === asked) preview.value = null
      }
    }, 120)
  },
  { deep: true, immediate: true },
)
const previewBook = computed(() => (keep.value.structures ? structures.book : null))
const target = computed(() => {
  const x = workspace.vault?.project.goals?.target
  return kept.value.goals && typeof x === 'number' && x > 0 ? x : null
})
const parts = computed(() => {
  const b = previewBook.value
  if (!b) return []
  let from = 0
  return b.parts.map((p) => {
    const share = (p.to - from) / 100
    from = p.to
    return {
      name: p.name,
      words: target.value ? Math.round((share * target.value) / 1000) * 1000 : null,
    }
  })
})
const research = computed(() => thirdLens(typeOf(workspace.vault?.project ?? {})) !== 'world')
/** The book's structures, for the checklist's line. */
const structureLine = computed(() =>
  t('templates.project.structuresOf', {
    book: structures.book?.name ?? t('templates.sheet.none'),
    scene: structures.defaultScene?.name ?? t('templates.sheet.none'),
  }),
)

async function save() {
  const v = workspace.vault
  const n = name.value.trim()
  if (!v || !n || busy.value) return
  busy.value = true
  failed.value = false
  try {
    if (!(await useEncryptionStore().mayShare('library'))) return
    const id = templateId(n)
    // A book made from a template of the writer's keeps its shelf group and icon (4.10).
    const look = {
      ...(source.value?.category ? { category: source.value.category } : {}),
      ...(source.value?.icon ? { icon: source.value.icon } : {}),
    }
    const { files, structures: copies } = await bookTemplateFiles(
      v,
      { id, name: n, description: description.value.trim(), ...look },
      kept.value,
      await words(),
      source.value,
      workspace.world ?? undefined,
    )
    // Saved over the template it was made from, or one of the same name: the template's other
    // language stays (docs/templates/README.md, "Two languages").
    await plugins.saveProjectTemplate(
      { id, name: n, description: description.value.trim() },
      files,
      copies,
      { language: langOf(v.project.language), madeFrom: v.project.template === id },
    )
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
      <DialogContent class="shiro-dialog wide" data-testid="save-project-template">
        <DialogTitle class="shiro-dialog-title">{{
          t('templates.project.title', { title: workspace.vault?.project.title ?? '' })
        }}</DialogTitle>
        <DialogDescription class="shiro-dialog-text">{{
          t('templates.project.hint')
        }}</DialogDescription>
        <form class="body" @submit.prevent="save">
          <div class="keep">
            <fieldset
              v-for="g in groups"
              :key="g.id"
              class="group"
              :data-keep-group="g.id"
              :aria-describedby="`keep-${g.id}-hint`"
            >
              <legend class="group-title">{{ t(`templates.project.groups.${g.id}.title`) }}</legend>
              <p :id="`keep-${g.id}-hint`" class="group-hint">
                {{ t(`templates.project.groups.${g.id}.hint`) }}
              </p>
              <label v-for="k in g.keys" :key="k" class="check" :class="{ sub: keepSub(k) }">
                <input v-model="keep[k]" type="checkbox" :data-keep="k" />
                <span
                  >{{ lineOf(k) }}
                  <small v-if="k === 'structures'">{{ structureLine }}</small></span
                >
              </label>
              <p v-if="!g.keys.length" class="group-none">
                {{ t('templates.project.groups.none') }}
              </p>
            </fieldset>
            <p class="never">{{ t('templates.project.never') }}</p>
          </div>
          <div class="meta">
            <label class="shiro-field">
              {{ t('templates.save.name') }}
              <input v-model="name" class="shiro-input" name="template-name" required />
            </label>
            <label class="shiro-field">
              {{ t('templates.save.description') }}
              <input v-model="description" class="shiro-input" name="template-description" />
            </label>
            <p class="where">{{ t('templates.project.where') }}</p>
          </div>
          <TemplatePreviewPane
            class="preview"
            :book="previewBook"
            :parts="parts"
            :preview="preview"
            :research="research"
            data-testid="save-template-preview"
          />
          <p v-if="failed" class="err" role="alert">{{ t('states.error') }}</p>
          <div class="shiro-dialog-actions">
            <DialogClose class="shiro-button" type="button">{{
              t('home.create.cancel')
            }}</DialogClose>
            <button type="submit" class="shiro-button primary" :disabled="!name.trim() || busy">
              {{ t('templates.save.save') }}
            </button>
          </div>
        </form>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.wide {
  width: min(980px, calc(100 * var(--vw) - 32px));
}
.body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 220px minmax(0, 1.2fr);
  gap: var(--space-3) var(--space-5);
  margin-top: var(--space-3);
}
.keep {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  grid-row: span 2;
  max-height: min(520px, calc(100 * var(--vh) - 240px));
  overflow-y: auto;
  padding-right: var(--space-1);
}
.group {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  border: 0;
}
.group-title {
  padding: 0;
  font: var(--type-ui-caption);
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
.group-hint,
.group-none {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.check {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  font: var(--type-ui-body);
}
.check.sub {
  padding-left: var(--space-5);
}
.preview {
  grid-row: span 2;
  max-height: min(520px, calc(100 * var(--vh) - 240px));
  overflow-y: auto;
}
.check small {
  display: block;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.never {
  margin: var(--space-1) 0 0;
  padding: var(--space-2);
  border-radius: var(--radius-md);
  background: var(--panel);
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.meta {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.where {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.err {
  grid-column: 1 / -1;
  color: var(--danger);
  font: var(--type-ui-body);
}
.shiro-dialog-actions {
  grid-column: 1 / -1;
}
@media (max-width: 860px) {
  .body {
    grid-template-columns: minmax(0, 1fr) 220px;
  }
  .preview {
    grid-column: 1 / -1;
  }
}
@media (max-width: 560px) {
  .body {
    grid-template-columns: 1fr;
  }
}
</style>
