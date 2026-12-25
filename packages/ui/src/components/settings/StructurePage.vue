<script setup lang="ts">
import ShiroSelect from '../base/ShiroSelect.vue'
import { structureBeatsOf, type BookStructure } from '@shiro/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useStructuresStore } from '../../stores/structures'
import { useWorkspaceStore } from '../../stores/workspace'
import StructureArt from '../structures/StructureArt.vue'
import StructureCopyDialog from '../structures/StructureCopyDialog.vue'
import StructurePicker from '../structures/StructurePicker.vue'
import AddFromTemplateDialog from '../templates/AddFromTemplateDialog.vue'

// Settings › Project › Structure (docs/structures): the book structure and the default scene
// structure, metadata that is only ever an indication. Any book can have them, and they can change
// at any time; changing or removing the book structure clears the scenes' beat tags, after asking,
// in one step that Undo reverses.
const { t, n } = useI18n()
const workspace = useWorkspaceStore()
const structures = useStructuresStore()

const book = computed(() => structures.book)
const tagged = computed(() => {
  void workspace.version
  return workspace.vault?.scenes().filter((s) => structureBeatsOf(s).length).length ?? 0
})
const target = computed(() => {
  const v = workspace.vault?.project.goals?.target
  return typeof v === 'number' && v > 0 ? v : null
})

const picking = ref(false)
/** Add from a template (10A): a template's cast, notes, labels and kinds, never the text. */
const adding = ref(false)
const added = ref('')
const editing = ref(false)
/** A change waiting for the writer's yes: a new structure, or none. */
const asking = ref<{ to: BookStructure | null } | null>(null)

function picked(s: BookStructure) {
  // A book with no beat tags loses nothing: change at once, with Undo.
  if (!book.value || !tagged.value) void structures.setBook(s)
  else asking.value = { to: s }
}
function remove() {
  if (!tagged.value) void structures.setBook(null)
  else asking.value = { to: null }
}
async function confirm() {
  const a = asking.value
  asking.value = null
  if (a) await structures.setBook(a.to)
}

const sceneId = computed({
  get: () => structures.defaultScene?.id ?? '',
  set: (id: string) =>
    void structures.setDefaultScene(structures.scenes.find((s) => s.id === id) ?? null),
})

/** The notice for the last change, in words. */
const notice = computed(() => {
  const x = structures.notice
  if (!x) return ''
  const [kind, name] = [x.text.split(':')[0]!, x.text.slice(x.text.indexOf(':') + 1)]
  if (kind === 'book')
    return name ? t('structures.notice.book', { name }) : t('structures.notice.bookNone')
  if (kind === 'scene')
    return name ? t('structures.notice.scene', { name }) : t('structures.notice.sceneNone')
  if (kind === 'saved') return t('structures.notice.saved')
  return ''
})
</script>

<template>
  <div class="structure shiro-islands" data-testid="structure-settings">
    <section class="shiro-island">
      <h3 class="t-section-title">{{ t('structures.book') }}</h3>
      <p class="hint">{{ t('structures.bookHint') }}</p>
      <div v-if="book" class="current">
        <StructureArt :structure="book" class="drawing" />
        <div class="facts">
          <b>{{ book.name }}</b>
          <span>
            {{
              [
                book.by,
                t('structures.beats', book.beats.length),
                t('structures.tagged', { n: tagged }),
              ]
                .filter(Boolean)
                .join(' · ')
            }}
          </span>
          <span>{{
            target ? t('structures.target', { n: n(target) }) : t('structures.noTarget')
          }}</span>
        </div>
        <div class="actions">
          <button class="shiro-button" type="button" @click="picking = true">
            {{ t('structures.change') }}
          </button>
          <button class="shiro-button" type="button" @click="editing = true">
            {{ t('structures.editCopy') }}
          </button>
          <button class="shiro-button" type="button" @click="remove">
            {{ t('structures.remove') }}
          </button>
        </div>
      </div>
      <div v-else class="none">
        <p>{{ t('structures.none') }}</p>
        <button
          class="shiro-button primary"
          type="button"
          data-testid="structure-choose"
          @click="picking = true"
        >
          {{ t('structures.choose') }}
        </button>
      </div>

      <div
        v-if="asking"
        class="confirm"
        role="alertdialog"
        :aria-label="t('structures.confirm.title')"
      >
        <b>{{
          asking.to
            ? t('structures.confirm.change', { name: asking.to.name })
            : t('structures.confirm.remove', { name: book?.name ?? '' })
        }}</b>
        <p>{{ t('structures.confirm.text', tagged) }}</p>
        <div class="row">
          <button class="shiro-button" type="button" @click="asking = null">
            {{ t('structures.cancel') }}
          </button>
          <button
            class="shiro-button primary"
            type="button"
            data-testid="structure-confirm"
            @click="confirm"
          >
            {{
              asking.to
                ? t('structures.confirm.changeAction')
                : t('structures.confirm.removeAction')
            }}
          </button>
        </div>
      </div>
    </section>

    <section class="shiro-island">
      <h3 class="t-section-title">{{ t('structures.scene') }}</h3>
      <p class="hint">{{ t('structures.sceneHint') }}</p>
      <label class="shiro-field">
        <span class="sr-only">{{ t('structures.scene') }}</span>
        <ShiroSelect v-model="sceneId" data-testid="scene-structure">
          <option value="">{{ t('structures.sceneNone') }}</option>
          <option v-for="s in structures.scenes" :key="s.id" :value="s.id">
            {{ s.name }} ({{ s.slots.map((x) => x.name).join(', ') }})
          </option>
        </ShiroSelect>
      </label>
    </section>

    <section class="shiro-island">
      <h3 class="t-section-title">{{ t('templates.addFromTemplate.section') }}</h3>
      <p class="hint">{{ t('templates.addFromTemplate.sectionHint') }}</p>
      <div>
        <button
          class="shiro-button"
          type="button"
          data-testid="add-from-template-open"
          @click="adding = true"
        >
          {{ t('templates.addFromTemplate.open') }}
        </button>
      </div>
      <p v-if="added" class="template-added" role="status">
        {{ t('templates.addFromTemplate.added', { name: added }) }}
      </p>
    </section>

    <p v-if="notice" class="notice" role="status">
      {{ notice }}
      <button class="link" type="button" @click="structures.notice?.undo()">
        {{ t('structures.undo') }}
      </button>
    </p>

    <StructurePicker v-model:open="picking" :current="book?.id ?? null" @pick="picked" />
    <StructureCopyDialog v-if="book" :id="book.id" v-model:open="editing" :name="book.name" />
    <AddFromTemplateDialog v-model:open="adding" @added="added = $event" />
  </div>
</template>

<style scoped>
.hint {
  margin: 0 0 var(--space-3);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.current {
  display: grid;
  grid-template-columns: 140px minmax(0, 1fr);
  gap: var(--space-3) var(--space-4);
  align-items: center;
  padding: var(--space-3);
  border-radius: var(--radius-lg);
  background: var(--sheet-sunken);
}
.drawing {
  padding: 4px;
  border-radius: var(--radius-md);
  background: var(--panel);
}
.facts {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.facts b {
  font: var(--type-card-title);
  color: var(--ink);
}
.actions {
  grid-column: 1 / -1;
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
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
.confirm {
  margin-top: var(--space-3);
  padding: var(--space-3);
  border: 1px solid var(--ink);
  border-radius: var(--radius-lg);
  font: var(--type-ui-body);
}
.confirm p {
  margin: var(--space-1) 0 var(--space-3);
  color: var(--ink-muted);
}
.row {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
}
.template-added {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.notice {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.link {
  margin-left: var(--space-2);
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink);
  font: inherit;
  font-weight: 600;
  text-decoration: underline;
  cursor: pointer;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}
@media (max-width: 560px) {
  .current {
    grid-template-columns: 1fr;
  }
}
</style>
