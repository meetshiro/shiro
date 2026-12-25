<script setup lang="ts">
import {
  bookOf,
  clearTemplateDefault,
  setTemplateDefault,
  takeTemplate,
  templateDefaultsOf,
  type AvailableTemplate,
  type DefaultFor,
  type ItemTemplate,
} from '@shiro/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { wordsInEvery } from '../../i18n/messages'
import { useBackend } from '../../backend/types'
import { useProjectRole } from '../../composables/useProjectRole'
import { useNoticesStore } from '../../stores/notices'
import { useTemplatesStore } from '../../stores/templates'
import { useWorkspaceStore } from '../../stores/workspace'
import NameDialog from '../base/NameDialog.vue'
import TemplateFileDialog from '../templates/TemplateFileDialog.vue'
import TemplateImport from '../templates/TemplateImport.vue'
import TemplateRowMenu from '../templates/TemplateRowMenu.vue'
import { useTemplateLibrary, type TemplateAction } from '../templates/templateLibrary'
import {
  defaultChange,
  duplicateTemplate,
  libraryList,
  ownTemplateFile,
  removeTemplate,
  renamedSource,
  rolesFor,
  takenIds,
  templateRows,
} from '../templates/templateSettings'

// Settings › Book › Templates (docs/templates/README.md, “Templates in Settings”): the book's own
// templates by kind, each with its default switches and its ⋯ menu (TemplateRowMenu: Edit,
// Duplicate, Rename, Export template…, Show file, Remove from this book); Add from the library,
// this genre first, and Import template…; and the templates Shiro does not offer, with what is
// wrong with them. What the rows are and what each action writes is in templateSettings.ts.
const { t, te } = useI18n()
const workspace = useWorkspaceStore()
const templates = useTemplatesStore()
const notices = useNoticesStore()
const role = useProjectRole()
const editable = role.full
const backend = useBackend()
const myLibrary = useTemplateLibrary()
/** Show file: on desktop, for a book on this computer, where the file manager can show it. */
const canReveal = computed(
  () => !!backend.reveal && !!workspace.currentId && !!backend.location?.(workspace.currentId),
)
const rowActions = computed<TemplateAction[]>(() => [
  'edit',
  'duplicate',
  'rename',
  'export',
  ...(canReveal.value ? (['reveal'] as const) : []),
  'remove',
])

const defaults = computed(() => {
  void workspace.version
  const v = workspace.vault
  return v ? templateDefaultsOf(v.project) : {}
})
const genre = computed(() => {
  void workspace.version
  const v = workspace.vault
  return v ? bookOf(v.project, v.series).genre : null
})
const roles = computed(() => rolesFor(workspace.cast, defaults.value))
const groups = computed(() => templateRows(templates.available, defaults.value, roles.value))

const query = ref('')
const library = computed(() => libraryList(templates.available, genre.value, query.value))
const libraryAny = computed(() => libraryList(templates.available, genre.value))
const said = ref('')
const busy = ref(false)

/**
 * A kind as the page names it: Shiro's, the book's own by its name, or one the book does not have,
 * which no New entry offers its templates for (docs/templates/README.md,
 * “Scene, entry and note templates”).
 */
function kindLabel(id: string, plural: boolean): string {
  if (te(`world.kind.${id}`)) return t(`world.${plural ? 'kinds' : 'kind'}.${id}`)
  const own = workspace.customKinds.find((k) => k.id === id)
  return own ? own.name : t('templates.settings.noKind', { kind: id })
}
/** A switch's words: what it is the default for. */
function targetLabel(at: DefaultFor): string {
  if (at.kind === 'entry')
    return t('templates.settings.defaultFor.entry', { kind: kindLabel(at.entryKind, true) })
  if (at.kind === 'role') return t(`templates.settings.defaultFor.role.${at.role}`)
  return t(`templates.settings.defaultFor.${at.kind}`)
}
/** The short name of a target, for the notice after a removal. */
function targetName(at: DefaultFor): string {
  if (at.kind === 'entry')
    return t('templates.addFromTemplate.defaultTargets.entry', {
      kind: kindLabel(at.entryKind, true),
    })
  if (at.kind === 'role') return t(`templates.addFromTemplate.defaultTargets.role.${at.role}`)
  return t(`templates.addFromTemplate.defaultTargets.${at.kind}`)
}
/** What a template is, under its name: its kind of entry, and its description. */
function about(x: AvailableTemplate<ItemTemplate>): string {
  return [x.kind === 'entry' ? kindLabel(x.entryKind, false) : '', x.description]
    .filter(Boolean)
    .join(' · ')
}

async function run(work: () => Promise<void>) {
  if (busy.value || !editable.value) return
  busy.value = true
  try {
    await work()
  } catch {
    notices.say({ text: t('states.error'), colour: 'vermilion' })
  } finally {
    busy.value = false
  }
}
/** A notice, which the notice stack reads out, so `said` stays for the quiet changes. */
function say(text: string, action?: { label: string; run: () => void }) {
  notices.say({ text, ...(action ? { action } : {}) })
}

function toggle(x: AvailableTemplate<ItemTemplate>, at: DefaultFor, on: boolean) {
  void run(async () => {
    const v = workspace.vault
    if (!v) return
    const c = defaultChange(x.id, on)
    if ('set' in c) await setTemplateDefault(v, at, c.set)
    else await clearTemplateDefault(v, at)
    workspace.touch()
    said.value = t('book.saved')
  })
}

function duplicate(x: AvailableTemplate<ItemTemplate>) {
  void run(async () => {
    const v = workspace.vault
    if (!v) return
    const taken = takenIds(
      x.kind,
      templates.available,
      templates.refused.map((r) => r.template),
    )
    const inEvery = await wordsInEvery(t)
    const copy = await duplicateTemplate(v, x, taken, (name, language) =>
      inEvery(language, 'templates.settings.copyName', { name }),
    )
    await templates.reload()
    workspace.touch()
    say(t('templates.settings.duplicated', { name: copy.name }))
  })
}

function remove(x: AvailableTemplate<ItemTemplate>) {
  void run(async () => {
    const v = workspace.vault
    if (!v) return
    const { removed, undo } = await removeTemplate(v, x)
    await templates.reload()
    workspace.touch()
    const words = [t('templates.settings.removed', { name: x.name })]
    if (removed.defaults.length)
      words.push(
        t('templates.settings.cleared', { targets: removed.defaults.map(targetName).join(', ') }),
      )
    if (removed.folders.length)
      words.push(
        t(
          x.kind === 'chapter'
            ? 'templates.chapter.clearedParts'
            : 'templates.settings.clearedFolders',
          { n: removed.folders.length },
          removed.folders.length,
        ),
      )
    say(words.join(' '), {
      label: t('confirm.undo'),
      run: () =>
        void run(async () => {
          await undo()
          await templates.reload()
          workspace.touch()
          say(t('templates.settings.restored', { name: x.name }))
        }),
    })
  })
}

function add(x: AvailableTemplate<ItemTemplate>) {
  void run(async () => {
    const v = workspace.vault
    if (!v) return
    await templates.action(x, () => takeTemplate(v, x))
    await templates.reload()
    // It is the book's now, above: the search that found it would find nothing
    // (docs/templates/README.md, “Templates in Settings”).
    query.value = ''
    workspace.touch()
    say(t('templates.settings.added', { name: x.name }))
  })
}

/** The file Edit opens: the book's own template, or one of its files Shiro refused. */
const editing = ref<{
  path: string
  id: string
  name: string
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
} | null>(null)
const editOpen = computed({
  get: () => !!editing.value,
  set: (o: boolean) => {
    if (!o) editing.value = null
  },
})
async function edit(x: AvailableTemplate<ItemTemplate>) {
  const v = workspace.vault
  const path = v ? await ownTemplateFile(v, x) : null
  if (path) editing.value = { path, id: x.id, name: x.name, language: x.language }
}
function editRefused(r: (typeof templates.refused)[number]) {
  editing.value = {
    path: r.path,
    id: r.template.id,
    name: r.template.name,
    language: r.template.language,
  }
}
async function saved() {
  const name = editing.value?.name ?? ''
  await templates.reload()
  said.value = t('templates.settings.saved', { name })
}

/** A row's ⋯ menu. */
function act(x: AvailableTemplate<ItemTemplate>, a: TemplateAction) {
  if (a === 'edit') void edit(x)
  else if (a === 'duplicate') duplicate(x)
  else if (a === 'rename') renaming.value = x
  else if (a === 'remove') remove(x)
  else if (a === 'export')
    void run(async () => {
      if (await myLibrary.exportItem(x)) say(t('templates.library.exported', { name: x.name }))
    })
  else if (a === 'reveal')
    void run(async () => {
      const v = workspace.vault
      const path = v ? await ownTemplateFile(v, x) : null
      if (path && workspace.currentId) await backend.reveal?.(workspace.currentId, path)
    })
}

/** Rename, in the language the book reads it in; the other language's file keeps its name. */
const renaming = ref<AvailableTemplate<ItemTemplate> | null>(null)
const renameOpen = computed({
  get: () => !!renaming.value,
  set: (o: boolean) => {
    if (!o) renaming.value = null
  },
})
function rename(name: string) {
  const x = renaming.value
  if (!x) return
  void run(async () => {
    const v = workspace.vault
    const path = v ? await ownTemplateFile(v, x) : null
    if (!v || !path) return
    await v.fs.write(path, renamedSource(await v.fs.read(path), name))
    await templates.reload()
    workspace.touch()
    say(t('templates.library.renamed', { name }))
  })
}

const search = ref<HTMLInputElement>()
function toLibrary() {
  search.value?.scrollIntoView({ block: 'center' })
  search.value?.focus()
}
</script>

<template>
  <div class="templates-settings shiro-islands" data-testid="template-settings">
    <p class="intro">{{ t('templates.settings.intro') }}</p>

    <section v-if="!groups.length" class="shiro-island" data-testid="template-settings-empty">
      <div class="none">
        <p>{{ t('templates.settings.empty') }}</p>
        <button class="shiro-button primary" type="button" @click="toLibrary">
          {{ t('templates.settings.emptyAction') }}
        </button>
      </div>
    </section>

    <section
      v-for="g in groups"
      :key="g.kind"
      class="shiro-island"
      :data-testid="`template-kind-${g.kind}`"
    >
      <h3 class="t-section-title">{{ t(`templates.settings.kinds.${g.kind}`) }}</h3>
      <div
        v-for="r in g.rows"
        :key="r.template.id"
        class="row"
        data-testid="template-row"
        :data-template="r.template.id"
      >
        <div>
          <b>
            {{ r.template.name }}
            <span v-if="r.switches.some((s) => s.on)" class="badge" data-testid="template-default">
              {{ t('templates.settings.isDefault') }}
            </span>
          </b>
          <small v-if="about(r.template)">{{ about(r.template) }}</small>
          <div class="switches">
            <label v-for="s in r.switches" :key="s.key" class="sw">
              <button
                type="button"
                role="switch"
                class="switch"
                :aria-checked="s.on"
                :aria-label="
                  t('templates.settings.switchLabel', {
                    target: targetLabel(s.at),
                    name: r.template.name,
                  })
                "
                :disabled="!editable || busy"
                :data-default="s.key"
                @click="toggle(r.template, s.at, !s.on)"
              />
              <span aria-hidden="true">{{ targetLabel(s.at) }}</span>
            </label>
          </div>
        </div>
        <TemplateRowMenu
          :name="r.template.name"
          :actions="rowActions"
          :disabled="!editable || busy"
          @select="(a) => act(r.template, a)"
        />
      </div>
    </section>

    <section class="shiro-island" data-testid="template-library">
      <div class="library-head">
        <h3 class="t-section-title">{{ t('templates.settings.library') }}</h3>
        <TemplateImport quiet @imported="templates.reload()" />
      </div>
      <p class="hint">{{ t('templates.settings.libraryHint') }}</p>
      <input
        ref="search"
        v-model="query"
        type="search"
        class="shiro-input search"
        :placeholder="t('templates.settings.search')"
        :aria-label="t('templates.settings.search')"
        data-testid="template-library-search"
      />
      <p v-if="!libraryAny.more.length && !libraryAny.elsewhere.length" class="hint" role="status">
        {{ t('templates.settings.libraryEmpty') }}
      </p>
      <p v-else-if="!library.more.length && !library.elsewhere.length" class="hint" role="status">
        {{ t('templates.settings.noMatch', { q: query.trim() }) }}
      </p>
      <template
        v-for="part in [
          { id: 'more', list: library.more },
          { id: 'elsewhere', list: library.elsewhere },
        ]"
        :key="part.id"
      >
        <h4 v-if="part.id === 'elsewhere' && part.list.length" class="sub">
          {{ t('templates.settings.otherGenres') }}
        </h4>
        <div
          v-for="x in part.list"
          :key="`${x.kind}:${x.id}`"
          class="row"
          data-testid="library-row"
          :data-template="x.id"
          :data-kind="x.kind"
        >
          <div>
            <b>{{ x.name }}</b>
            <small>{{
              [
                t(`templates.settings.kindOne.${x.kind}`),
                x.plugin ? t('templates.settings.fromPlugin', { name: x.plugin.name }) : '',
                about(x),
              ]
                .filter(Boolean)
                .join(' · ')
            }}</small>
          </div>
          <button
            type="button"
            class="action"
            :aria-label="t('templates.settings.addLabel', { name: x.name })"
            :disabled="!editable || busy"
            data-testid="library-add"
            @click="add(x)"
          >
            {{ t('templates.settings.add') }}
          </button>
        </div>
      </template>
    </section>

    <section v-if="templates.refused.length" class="shiro-island" data-testid="template-problems">
      <h3 class="t-section-title">{{ t('templates.settings.problems') }}</h3>
      <p class="hint">{{ t('templates.settings.problemsHint') }}</p>
      <div
        v-for="r in templates.refused"
        :key="`${r.template.where}:${r.path}`"
        class="row"
        data-testid="template-problem"
        :data-template="r.template.id"
      >
        <div>
          <b>{{ r.template.name || r.path }}</b>
          <small>{{
            r.template.where === 'own'
              ? t('templates.settings.inBook', { path: r.path })
              : t('templates.settings.inPlugin', {
                  name: r.template.plugin?.name ?? '',
                  path: r.path,
                })
          }}</small>
          <ul class="problems">
            <li v-for="p in r.problems" :key="p">{{ p }}</li>
          </ul>
        </div>
        <button
          v-if="r.template.where === 'own'"
          type="button"
          class="action"
          :aria-label="t('templates.settings.editLabel', { name: r.template.name || r.path })"
          :disabled="!editable"
          data-testid="template-problem-edit"
          @click="editRefused(r)"
        >
          {{ t('templates.settings.edit') }}
        </button>
      </div>
    </section>

    <p class="sr-only" role="status">{{ said }}</p>
    <TemplateFileDialog
      v-if="editing"
      :id="editing.id"
      v-model:open="editOpen"
      :path="editing.path"
      :name="editing.name"
      :language="editing.language"
      @saved="saved"
    />
    <NameDialog
      v-model:open="renameOpen"
      :title="t('templates.library.renameTitle', { name: renaming?.name ?? '' })"
      :label="t('templates.library.renameLabel')"
      :initial="renaming?.name ?? ''"
      @submit="rename"
    />
  </div>
</template>

<style scoped>
.intro {
  margin: 0 0 var(--space-1);
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.hint {
  margin: 0 0 var(--space-3);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.sub {
  margin: var(--space-4) 0 var(--space-1);
  font: var(--type-ui-label);
  color: var(--ink-muted);
}
.badge {
  flex: none;
  order: 1;
  padding: 0 var(--space-2);
  border-radius: var(--radius-pill);
  background: var(--panel);
  color: var(--ink-muted);
  font: var(--type-ui-caption);
  line-height: 20px;
}
.switches {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-4);
  margin-top: var(--space-2);
}
.sw {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  cursor: pointer;
}
.library-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}
.search {
  width: 100%;
  max-width: 360px;
  margin-bottom: var(--space-2);
}
.problems {
  margin: var(--space-1) 0 0;
  padding-left: var(--space-4);
  font: var(--type-ui-meta);
  color: var(--warning);
}
.none {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-3);
  border: 1px dashed var(--line-strong);
  border-radius: var(--radius-lg);
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.none p {
  margin: 0;
}
</style>
