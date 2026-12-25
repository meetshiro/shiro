<script setup lang="ts">
import type { SpellChecker } from '@shiro/editor'
import type { Editor } from '@tiptap/core'
import { setComments } from '@shiro/editor'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useCommentAuthor } from '../../composables/useCommentAuthor'
import { useEditorText } from '../../composables/useEditorText'
import { pageStore } from '../../composables/pageStore'
import { useProjectRole } from '../../composables/useProjectRole'
import { useReferences } from '../../composables/useReferences'
import { useSceneSession } from '../../composables/useSceneSession'
import { useCommentsStore } from '../../stores/comments'
import { useGrammarStore } from '../../stores/grammar'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'
import SceneEditor from '../write/SceneEditor.vue'

// A Carnet's page in Write's editor (docs/specs/2026-12-06-carnet.md, "Editing pages"): saved
// while the writer types, merged with what changed elsewhere meanwhile, a recovery copy between
// saves; the `[[` menu, spelling and grammar in the Carnet's language, tables, footnotes,
// pictures, callouts and diagrams, as a scene has them. What reads a scene's place in a book
// (chapter, number, story time, labels) is not here: a page has none. Comments sit beside the
// text as in Write, and a co-author who may only suggest proposes new words for a passage.
// Shiro's tools in the text act on scenes and are not offered yet; the chat panel reads the page
// as it reads any entry.
const props = defineProps<{
  /** The page's id; one that had none is found by its file (`path:`) until its first save. */
  id: string
  /** Its path, for the writer's role on it in a shared Carnet. */
  path: string
  name: string
  readonly?: boolean
}>()
const emit = defineEmits<{
  /** A link to a page that does not exist yet was opened: what it names. */
  missing: [target: string]
}>()
const { t } = useI18n()
const workspace = useWorkspaceStore()
const ui = useUiStore()
const grammar = useGrammarStore()
const role = useProjectRole()

const scene = ref<InstanceType<typeof SceneEditor>>()
const editor = shallowRef<Editor | null>(null)
const store = () => {
  const v = workspace.vault
  const w = workspace.world
  return v && w ? pageStore(v, w) : null
}
/**
 * A save changes what the World knows of the page (its links, its words), which the outline and
 * the other pages' backlinks read. A page being typed in is saved at every pause: the World is
 * told at most once in a while, and at once when the save gave the page its id.
 */
const TOUCH_MS = 2000
let known = props.id
let touch: ReturnType<typeof setTimeout> | null = null
function saved(id: string) {
  if (id !== known) {
    known = id
    if (touch) clearTimeout(touch)
    touch = null
    workspace.touchWorld()
    return
  }
  touch ??= setTimeout(() => {
    touch = null
    workspace.touchWorld()
  }, TOUCH_MS)
}
onBeforeUnmount(() => {
  if (!touch) return
  clearTimeout(touch)
  workspace.touchWorld()
})
const session = useSceneSession(store, {
  idleMs: 800,
  onSaved: saved,
  onMerged: (_id, r) => {
    // What came in from elsewhere shows, once nothing typed waits.
    if (session.pending() === null) show(r.body)
  },
})
const body = useEditorText()
/** [[Links]] to any page, drawn and opened as in Write; one to nothing yet makes the page. */
const references = {
  ...useReferences(() => props.id),
  onMissing: (target: string) => emit('missing', target),
}
const lang = computed(() => workspace.vault?.project.language ?? 'en')
const spell = shallowRef<SpellChecker | null>(null)
const can = computed(() => (props.readonly ? 'view' : role.can(props.path)))

onMounted(async () => {
  spell.value = ui.editor.spellcheck ? await workspace.spellChecker().catch(() => null) : null
  const { body: text } = await session.load(props.id)
  body.value = text
})

function onChange(md: string) {
  body.value = md
  session.change(md)
}

/**
 * The page changed elsewhere while it is open (Shiro, another app, an agent): the editor takes the
 * file's text in place, the caret where it was. Not while text typed here waits, which the next
 * save merges.
 */
async function reload() {
  const w = workspace.world
  if (!w?.get(props.id) || body.value === null) return
  if (session.state.value !== 'saved' || session.pending() !== null) return
  const text = await w.readPage(props.id).catch(() => null)
  if (text === null || text === body.value || session.own(text)) return
  if (session.state.value !== 'saved' || session.pending() !== null) return
  show(text)
  session.rebase(text)
}
watch(() => workspace.externalChange, reload)
watch(() => workspace.textChange, reload)

// ---------------------------------------------------------------- comments

const comments = useCommentsStore()
const { isCloud } = useCommentAuthor()
/**
 * What the page's threads are kept by: its id, or its file (`path:`) while it has none. A page
 * another app wrote has no id until Shiro saves it, and a reader who may not write gives it none.
 */
const docs = computed(() => {
  void workspace.worldVersion
  const e = workspace.world?.get(props.id)
  return e ? [...new Set([e.id, `path:${e.path}`])] : [props.id]
})
// Threads started while the page had no id go by its id once it has one.
watch(
  docs,
  ([id, file]) => {
    if (id && file && can.value !== 'view') void comments.redoc(file, id).catch(() => undefined)
  },
  { immediate: true },
)
/** The id a new thread is kept by. A page the writer may edit is given its id first. */
async function docId(): Promise<string> {
  const w = workspace.world
  const e = w?.get(props.id)
  if (!w || !e) return props.id
  if (!e.id.startsWith('path:') || can.value !== 'edit') return e.id
  await session.flush()
  const next = await w.update(e.id, {}).catch(() => null)
  if (!next) return e.id
  saved(next.id)
  return next.id
}
const anchors = computed(() =>
  docs.value
    .flatMap((d) => comments.forDoc(d))
    .filter((c) => !c.resolved && c.quote)
    .map((c) => ({ id: c.id, quote: c.quote, ...(c.pos !== undefined ? { from: c.pos } : {}) }))
    // The passage of a comment being written, while it is written.
    .concat(comments.draftAnchors(docs.value)),
)
watch([anchors, () => comments.active], ([list, active]) => scene.value?.comments(list, active))
// A quote clicked in the panel: show the passage.
watch(
  () => comments.active,
  async (id) => {
    const c = id ? comments.list.find((x) => x.id === id) : null
    if (!c || !docs.value.includes(c.doc) || !c.quote) return
    await nextTick()
    scene.value?.revealComment(c.quote, c.id)
  },
)
function onReady(ed: Editor) {
  editor.value = ed
  if (anchors.value.length) setComments(ed.view, anchors.value, comments.active)
}
async function onComment(quote: string, suggest = false, pos?: number) {
  if (!quote.trim()) return
  comments.start(await docId(), quote, suggest, pos)
}

function show(text: string) {
  body.value = text
  scene.value?.setText(text)
}

const failed = ref<{ expected: number; got: number } | null>(null)
function onLoadFailed(c: { expected: number; got: number }) {
  failed.value = c
  session.block(`Editor holds ${c.got} of ${c.expected} words`)
}

defineExpose({ flush: () => session.flush() })
</script>

<template>
  <div class="page-text" data-testid="page-text">
    <SceneEditor
      v-if="body !== null"
      ref="scene"
      :markdown="body"
      :scene="id"
      :lang="lang"
      :placeholder="t('carnet.page.placeholder')"
      :label="t('carnet.page.label', { name })"
      :spell="spell"
      :grammar="ui.editor.grammar && grammar.enabled"
      :references="references"
      :typography="ui.editor.typography"
      :dashes="ui.editor.dashes"
      :system-spellcheck="ui.editor.systemSpellcheck"
      :highlight-key="workspace.vault?.project.highlights"
      :can="can"
      :locked="readonly"
      no-shiro
      :comment-docs="docs"
      :shared="isCloud"
      @ready="onReady"
      @comment="onComment"
      @open-comment="(c: string) => (comments.active = c)"
      @detached="
        (ids: string[]) =>
          comments.setDetached(
            ids,
            anchors.map((a) => a.id),
          )
      "
      @change="onChange"
      @load-failed="onLoadFailed"
      @add-word="(w: string) => workspace.addToDictionary(w)"
    />
    <p v-if="failed" class="status" role="alert">{{ t('notes.loadFailed', failed) }}</p>
    <p v-else-if="session.state.value === 'error'" class="status" role="status">
      {{ t('write.save.error') }}
    </p>
  </div>
</template>

<style scoped>
.page-text {
  min-width: 0;
}
.status {
  margin: 6px 0 0;
  font: var(--type-ui-meta);
  color: var(--danger);
}
</style>
