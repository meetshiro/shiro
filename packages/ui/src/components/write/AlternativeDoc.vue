<script setup lang="ts">
import { saveAlternative } from '@shiro/core'
import type { CompareWith, SpellChecker } from '@shiro/editor'
import { onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { registerSaver } from '../../composables/saving'
import { useAlternativesStore } from '../../stores/alternatives'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'
import SceneEditor from './SceneEditor.vue'

// An alternative of a scene that is not in the book, open to write in: in place of the scene's
// text in Write, or beside it. Saved to its own file as the writer types; the book and its counts
// do not change, today's words do. Shiro's tools stay with the text in the book.
const props = defineProps<{
  scene: string
  alternative: string
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  spell: SpellChecker | null
  locked?: boolean
  /** Its own title line, beside the text. */
  label: string
  placeholder?: string
  simple?: boolean
  /** Compare while writing: the book's text, its differences marked here. */
  compareWith?: CompareWith | null
}>()
const emit = defineEmits<{
  /** Its text as the writer types, for the book's side to mark what differs. */
  text: [markdown: string]
}>()
const { t } = useI18n()
const workspace = useWorkspaceStore()
const ui = useUiStore()
const alts = useAlternativesStore()

const IDLE = 800
const MAX = 5000
const body = ref<string | null>(null)
/** The text this editor started from, to merge with a change made elsewhere since. */
let base = ''
let pending: string | null = null
let timer: ReturnType<typeof setTimeout> | undefined
let since = 0
let saving: Promise<void> = Promise.resolve()
const editorKey = ref(0)
const editor = ref<InstanceType<typeof SceneEditor>>()
const state = ref<'saved' | 'dirty' | 'saving' | 'error'>('saved')

async function load() {
  await flush()
  body.value = null
  const text = await alts.read(props.scene, props.alternative).catch(() => '')
  base = text
  body.value = text
  emit('text', text)
  editorKey.value++
}
watch(
  () => [props.scene, props.alternative],
  () => void load(),
  { immediate: true },
)
// Shiro or an agent changed it: read again, unless the writer has text waiting.
watch(
  () => alts.textChanged,
  async () => {
    if (pending !== null) return
    const text = await alts.read(props.scene, props.alternative).catch(() => null)
    if (text === null || text === base) return
    base = text
    body.value = text
    editorKey.value++
  },
)

function onChange(md: string) {
  emit('text', md)
  pending = md
  state.value = 'dirty'
  clearTimeout(timer)
  if (!since) since = Date.now()
  timer = setTimeout(() => void flush(), Date.now() - since > MAX ? 0 : IDLE)
}

async function flush(): Promise<void> {
  clearTimeout(timer)
  await saving
  const v = workspace.vault
  const text = pending
  if (text === null || !v) return
  pending = null
  since = 0
  state.value = 'saving'
  saving = (async () => {
    try {
      const r = await saveAlternative(v, props.scene, props.alternative, text, {
        typing: true,
        base,
      })
      if (r.body === text) base = text
      else if (pending === null) {
        // A change made elsewhere was merged in: the editor shows it, and goes on from it.
        base = r.body
        if (!editor.value?.setText(r.body)) {
          body.value = r.body
          editorKey.value++
        }
      }
      // Merged, and the writer typed on since: the editor still holds their own text, which the
      // next save is measured from. Measured from the merged text, the other change would read
      // as one the writer took out, and that save would take it out of the file.
      else base = text
      if (pending === null) state.value = 'saved'
      void workspace.refreshToday()
    } catch {
      // Kept here to try again with the next change.
      if (pending === null) pending = text
      state.value = 'error'
    }
  })()
  await saving
}

const unregister = registerSaver({
  flush,
  unsaved: () => pending !== null || state.value === 'saving',
})
onBeforeUnmount(() => {
  void flush()
  unregister()
})

defineExpose({ flush, state })
</script>

<template>
  <div class="alternative-doc" data-testid="alternative-doc">
    <SceneEditor
      v-if="body !== null"
      ref="editor"
      :key="`${scene}:${alternative}:${editorKey}`"
      :markdown="body"
      :lang="lang"
      :placeholder="placeholder ?? t('write.startWriting')"
      :label="label"
      :spell="spell"
      :typography="ui.editor.typography"
      :dashes="ui.editor.dashes"
      :indented="ui.editor.paragraphs === 'indented'"
      :ruler="ui.editor.ruler"
      :locked="locked"
      no-shiro
      :simple="simple"
      :compare-with="compareWith"
      @change="onChange"
      @add-word="(w: string) => workspace.addToDictionary(w)"
    />
    <p v-if="state === 'error'" class="error" role="status">{{ t('write.save.error') }}</p>
  </div>
</template>

<style scoped>
.error {
  margin: 0;
  padding: 8px 0;
  font: var(--type-ui-body);
  color: var(--danger);
}
</style>
