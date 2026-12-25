<script setup lang="ts">
import { noteLinks, spellingOf, thirdLens } from '@shiro/core'
import type { SpellChecker } from '@shiro/editor'
import { PenOff } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useEditorText } from '../../composables/useEditorText'
import { useLive } from '../../composables/useLive'
import { useSceneSession } from '../../composables/useSceneSession'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'
import SceneEditor from './SceneEditor.vue'

// A scene or a note beside the one being written: research, an outline, an earlier scene to match.
// Editable in place and saved like a scene, unless the text beside it shows the same scene.
const props = defineProps<{
  id: string
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  spell: SpellChecker | null
  /** The main view shows this scene too (the continuous view): it is edited there. */
  readOnly?: boolean
}>()
const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const workspace = useWorkspaceStore()
const ui = useUiStore()

const live = useLive()
const editor = ref<InstanceType<typeof SceneEditor>>()
const session = useSceneSession(() => workspace.vault, {
  onSaved: () => workspace.touch(),
  live: {
    has: (id) => !!live.textFor(id),
    body: (id) => (id === loaded.value ? (editor.value?.liveBody() ?? null) : null),
    text: (id) => (id === loaded.value ? (editor.value?.liveText() ?? null) : null),
  },
})
const body = useEditorText()
const editorKey = ref(0)
const loaded = ref<string | null>(null)
async function load(id: string) {
  body.value = null
  const { body: text } = await session.load(id)
  loaded.value = id
  body.value = text
  editorKey.value++
}
watch(
  () => props.id,
  (id) => void load(id),
  { immediate: true },
)
async function reload() {
  const v = workspace.vault
  const id = loaded.value
  if (!v || !id || session.state.value !== 'saved' || !v.node(id)) return
  // Live: the editor follows the shared text itself.
  if (editor.value?.liveBody() != null) return
  const doc = await v.readScene(id)
  if (doc.body === body.value) return
  body.value = doc.body
  editorKey.value++
}
watch(() => workspace.externalChange, reload)
// Typing follows the project's spelling (Quebec's spacing): a new one starts the editor again.
const spelling = computed(() => {
  void workspace.version
  return workspace.vault ? spellingOf(workspace.vault.project) : null
})
watch(spelling, () => loaded.value && void load(loaded.value))
watch(() => workspace.textChange, reload)
// Read only, it follows what the main view saves.
watch(
  () => workspace.version,
  () => props.readOnly && void reload(),
)

const node = computed(() => {
  void workspace.version
  return loaded.value ? (workspace.vault?.node(loaded.value) ?? null) : null
})
const title = computed(() => {
  void workspace.version
  const n = node.value
  return n?.title || (n?.kind === 'note' ? t('notes.untitled') : t('write.untitled'))
})

/** What a note is linked to, by name, each one opening where it lives. */
const links = computed(() => {
  void workspace.version
  void workspace.worldVersion
  const v = workspace.vault
  if (!v || node.value?.kind !== 'note') return []
  return noteLinks(node.value).flatMap((id) => {
    const scene = v.node(id)
    if (scene) return [{ id, title: scene.title || t('write.untitled'), scene: true }]
    const entry = workspace.world?.get(id)
    return entry ? [{ id, title: entry.name, scene: false }] : []
  })
})
function follow(l: { id: string; scene: boolean }) {
  const project = workspace.current
  if (!project) return
  if (l.scene) void router.push({ query: { ...route.query, scene: l.id, scope: undefined } })
  else
    void router.push({
      name: 'lens',
      params: { projectId: project.id, lens: thirdLens(project.type) },
      query: { entry: l.id },
    })
}

function onChange(md: string) {
  body.value = md
  session.change(md)
}

defineExpose({ flush: () => session.flush(), state: session.state })
</script>

<template>
  <div class="doc">
    <ul v-if="links.length" class="links" :aria-label="t('notes.links')">
      <li v-for="l in links" :key="l.id">
        <button type="button" @click="follow(l)">{{ l.title }}</button>
      </li>
    </ul>
    <p v-if="readOnly" class="note" role="status">
      <PenOff :size="12" :stroke-width="1.8" aria-hidden="true" />
      <span>{{ t('beside.editedThere') }}</span>
    </p>
    <SceneEditor
      v-if="body !== null"
      :key="`${loaded}:${editorKey}`"
      ref="editor"
      :markdown="body"
      :scene="loaded"
      :live="live.on.value ? live.textFor : null"
      :lang="lang"
      :placeholder="node?.kind === 'note' ? t('notes.placeholder') : t('write.startWriting')"
      :label="t('write.textLabel', { title })"
      :spell="spell"
      :typography="ui.editor.typography"
      :dashes="ui.editor.dashes"
      :indented="node?.kind === 'scene' && ui.editor.paragraphs === 'indented'"
      :ruler="ui.editor.ruler"
      :locked="readOnly"
      no-shiro
      simple
      @live="(_s: string | null, md: string) => (body = md)"
      @change="onChange"
      @add-word="(w: string) => workspace.addToDictionary(w)"
    />
    <p v-if="session.state.value === 'error'" class="error" role="status">
      {{ t('write.save.error') }}
    </p>
  </div>
</template>

<style scoped>
.links {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  list-style: none;
  margin: 0 0 8px;
  padding: 0;
}
.links button {
  height: 24px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.links button:hover {
  color: var(--ink);
}
.links button:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
/* Read only: a quiet tag over the text, not a sentence of the text. */
.note {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  margin: 0 0 16px;
  padding: 3px 10px 3px 8px;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.note svg {
  flex: none;
}
/* A template's prompts read as guidance in the pane's narrow column: the interface's type, upright
   and never hyphenated, and a prompt that opens on a name ("Must do: …") shows that name above the
   rest, like the drawer's labels over their values. */
.doc :deep(.manuscript p.shiro-prompt) {
  margin: 0 0 14px;
  text-indent: 0;
  hyphens: none;
}
.doc :deep(.manuscript p.shiro-prompt)::before {
  font: var(--type-ui-body);
  font-style: normal;
  color: var(--ink-muted);
  hyphens: none;
}
.doc :deep(.manuscript p.shiro-prompt[data-label]) {
  grid-template-rows: auto auto;
  row-gap: 2px;
}
.doc :deep(.manuscript p.shiro-prompt[data-label])::before {
  content: attr(data-label);
  font: var(--type-ui-label);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
.doc :deep(.manuscript p.shiro-prompt[data-label])::after {
  content: attr(data-rest);
  grid-area: 2 / 1;
  pointer-events: none;
  font: var(--type-ui-body);
  color: var(--ink-muted);
  hyphens: none;
}
.doc :deep(.manuscript p.shiro-prompt[data-label] > *) {
  grid-area: 2 / 1;
}
.error {
  margin: 0;
  padding: 8px 0;
  font: var(--type-ui-body);
  color: var(--danger);
}
</style>
