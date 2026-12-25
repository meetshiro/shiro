<script setup lang="ts">
import {
  isCardTip,
  isQuestion,
  structureBeatsOf,
  tipParts,
  tipsMeta,
  tipsOf,
  type SceneTip,
} from '@shiro/core'
import { Plus, X } from 'lucide-vue-next'
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBoardRights } from '../../composables/useBoardRights'
import { useNotesFold } from '../../composables/useNotesFold'
import { useNoticesStore } from '../../stores/notices'
import { useTemplatesStore } from '../../stores/templates'
import { useWorkspaceStore } from '../../stores/workspace'
import AgentFieldMark from './AgentFieldMark.vue'
import FoldTitle from './FoldTitle.vue'

// The scene's tips, the third part of its plan in the drawer's Notes (docs/templates/README.md,
// “The scene's plan”): what its book beat's card or its scene template advises, never in the
// text. Each tip is a small sticky note, tinted by where it comes from (the beat card warm, the
// template and the writer's own cool), named above by its beat and template, as many to a row as
// the drawer's width holds. A click on a note edits it, × takes it away with Undo in the notice,
// and + adds one of the writer's own. The title folds them away.
const props = defineProps<{ scene: string }>()
const { t, n } = useI18n()
const workspace = useWorkspaceStore()
const templates = useTemplatesStore()
const notices = useNoticesStore()
const rights = useBoardRights()
const uid = useId()
const folded = useNotesFold('tips')

const node = computed(() => {
  void workspace.version
  const x = workspace.vault?.node(props.scene)
  return x?.kind === 'scene' ? x : null
})
const readOnly = computed(() => !node.value || !rights.value.scene(node.value.path))
const saved = computed(() => {
  // The node is the same object when its front matter changes: the version says it did.
  void workspace.version
  return node.value ? tipsOf(node.value.meta) : []
})

/** Where the tips come from: the book beat the scene stands on, and the template it was made from. */
const beatName = computed(() => {
  void workspace.version
  return node.value ? (structureBeatsOf(node.value)[0] ?? '') : ''
})
const templateName = computed(() => {
  void workspace.version
  const id = node.value?.meta.template
  if (typeof id !== 'string') return ''
  return templates.scenes.find((x) => x.id === id)?.name ?? ''
})

/**
 * The tips as shown: the writer's edit or × shows at once, and is saved behind it. What another
 * device or Shiro changes shows too, unless a change of the writer's is still being saved or they
 * are typing here.
 */
const list = ref<SceneTip[]>([])
const card = ref<HTMLElement>()
let pending = 0
watch(
  () => `${props.scene}\u0000${JSON.stringify(saved.value)}`,
  (now, was) => {
    const moved = !was || now.split('\u0000')[0] !== was.split('\u0000')[0]
    if (moved || (!pending && !card.value?.contains(document.activeElement)))
      list.value = saved.value.map((x) => ({ ...x }))
  },
  { immediate: true },
)

let saving: Promise<void> = Promise.resolve()
function save(scene = props.scene) {
  const tips = list.value.filter((x) => x.text.trim()).map((x) => ({ ...x, text: x.text.trim() }))
  pending++
  saving = saving
    .then(async () => {
      const v = workspace.vault
      const at = v?.node(scene)
      if (!v || !at || readOnly.value) return
      if (JSON.stringify(tipsOf(at.meta)) === JSON.stringify(tips)) return
      await v.updateMeta(scene, { tips: tipsMeta(tips) })
      workspace.touch()
    })
    .finally(() => pending--)
  return saving
}

// ---------------------------------------------------------------- editing a note

/** The note being edited, and its text before, for Escape. */
const editing = ref<number | null>(null)
let before = ''
async function edit(i: number) {
  if (readOnly.value || !list.value[i]) return
  editing.value = i
  before = list.value[i]!.text
  await nextTick()
  const el = card.value?.querySelector<HTMLTextAreaElement>(`[data-tip="${i}"]`)
  if (!el) return
  el.focus()
  el.setSelectionRange(el.value.length, el.value.length)
  grow(el)
}
function onInput(i: number, e: Event) {
  const el = e.target as HTMLTextAreaElement
  const x = list.value[i]
  if (!x) return
  x.text = el.value
  grow(el)
}
function editKeys(i: number, e: KeyboardEvent) {
  if (e.isComposing) return
  if (e.key === 'Escape') {
    e.preventDefault()
    const x = list.value[i]
    if (x) x.text = before
    ;(e.target as HTMLTextAreaElement).blur()
  } else if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    ;(e.target as HTMLTextAreaElement).blur()
  }
}
/** Done editing: kept as typed; emptied, the note goes, quietly if it was a new one. */
function done(i: number) {
  if (editing.value !== i) return
  editing.value = null
  const x = list.value[i]
  if (x && !x.text.trim()) {
    if (before.trim()) return remove(i, before)
    list.value.splice(i, 1)
  }
  void save()
}
/** A note of the writer's own, at the end, ready to type. */
function add() {
  if (readOnly.value) return
  folded.value = false
  list.value.push({ text: '' })
  void edit(list.value.length - 1)
}
watch(
  () => props.scene,
  (_, was) => {
    if (editing.value !== null && was) void save(was)
    editing.value = null
  },
)
onBeforeUnmount(() => {
  if (editing.value !== null) void save()
})
function grow(el: HTMLTextAreaElement) {
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight}px`
}

function remove(i: number, text?: string) {
  const scene = props.scene
  const at = list.value[i]
  if (!at || readOnly.value) return
  const gone = { ...at, ...(text ? { text } : {}) }
  list.value.splice(i, 1)
  void save()
  notices.say({
    text: t('scenePlan.tipGone'),
    action: {
      label: t('scenePlan.undo'),
      run: () => {
        if (props.scene === scene) {
          list.value.splice(Math.min(i, list.value.length), 0, gone)
          return void save()
        }
        // Undone from another scene: put back in the file as it is now.
        const v = workspace.vault
        const node = v?.node(scene)
        if (!v || !node) return
        const tips = tipsOf(node.meta)
        tips.splice(Math.min(i, tips.length), 0, gone)
        void v.updateMeta(scene, { tips: tipsMeta(tips) }).then(() => workspace.touch())
      },
    },
  })
}

const parts = (x: SceneTip) => tipParts(x.text)
/** “Trap:”, or “Piège :” with French spacing before the colon. */
const kindLabel = (x: SceneTip) => t('scenePlan.kind', { kind: parts(x).kind })
const fromCard = (x: SceneTip) => isCardTip(x.text)
</script>

<template>
  <section
    v-if="list.length"
    ref="card"
    class="tips-card"
    :aria-labelledby="`${uid}-title`"
    data-testid="tips-card"
  >
    <header class="head">
      <FoldTitle
        :id="`${uid}-title`"
        :title="t('scenePlan.tips')"
        :folded="folded"
        @toggle="folded = !folded"
      />
      <AgentFieldMark :scene="scene" field="tips" :hold="folded" />
      <span v-if="folded" class="meta" data-testid="tips-count">{{
        t('scenePlan.count', { n: n(list.length) }, list.length)
      }}</span>
      <span v-else class="from" data-testid="tips-from">
        <span v-if="beatName" class="src card-src">{{ beatName }}</span>
        <span v-if="templateName" class="src tpl-src">{{ templateName }}</span>
      </span>
      <span class="spacer" />
      <button
        v-if="!readOnly"
        type="button"
        class="add"
        :aria-label="t('scenePlan.addTip')"
        :title="t('scenePlan.addTip')"
        data-testid="tip-add"
        @click="add"
      >
        <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />
      </button>
    </header>
    <ul v-if="!folded" class="notes">
      <li
        v-for="(x, i) in list"
        :key="i"
        class="note"
        :class="{ warm: fromCard(x), done: x.done, editing: editing === i }"
        data-testid="tip-row"
      >
        <textarea
          v-if="editing === i"
          class="edit"
          rows="2"
          :value="x.text"
          :data-tip="i"
          :aria-label="t('scenePlan.editTip')"
          :placeholder="t('scenePlan.newTip')"
          data-testid="tip-edit"
          @input="onInput(i, $event)"
          @keydown="editKeys(i, $event)"
          @blur="done(i)"
        />
        <button
          v-else
          type="button"
          class="body"
          :disabled="readOnly"
          :aria-label="readOnly ? undefined : t('scenePlan.editTip')"
          data-testid="tip-open"
          @click="edit(i)"
        >
          <span v-if="parts(x).kind" class="kind">{{ kindLabel(x) }}</span>
          <span class="text" :class="{ question: isQuestion(x) }">{{
            parts(x).kind ? parts(x).rest : x.text
          }}</span>
          <span v-if="x.answer?.trim()" class="answered">{{ x.answer }}</span>
        </button>
        <button
          v-if="!readOnly && editing !== i"
          type="button"
          class="x"
          :aria-label="t('scenePlan.remove')"
          :title="t('scenePlan.remove')"
          data-testid="tip-remove"
          @click="remove(i)"
        >
          <X :size="12" :stroke-width="1.8" aria-hidden="true" />
        </button>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.tips-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  /* Sticky-note paper: warm for the beat card's, cool for the template's and the writer's own. */
  --note-warm: color-mix(in srgb, var(--tip-note-warm) 26%, var(--sheet));
  --note-cool: color-mix(in srgb, var(--tip-note-cool) 18%, var(--sheet));
}
.head {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 24px;
  margin: 0 0 2px;
  padding-left: 8px;
}
.meta {
  font: var(--type-ui-caption);
  color: var(--ink-faint);
}
.from {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  min-width: 0;
}
/* The beat and the template, each with its note colour, so a note says where it is from. */
.src {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font: var(--type-ui-caption);
  color: var(--ink-faint);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.src::before {
  content: '';
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 2px;
}
.card-src::before {
  background: var(--note-warm);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ink) 12%, transparent);
}
.tpl-src::before {
  background: var(--note-cool);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ink) 12%, transparent);
}
.spacer {
  flex: 1;
}
.add {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-faint);
  cursor: pointer;
}
.add:hover {
  color: var(--ink);
  background: var(--hover);
}
/* As many notes to a row as the drawer's width holds: one when it is narrow. */
.notes {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 150px), 1fr));
  gap: 10px;
  margin: 0;
  padding: 4px 4px 4px 8px;
  list-style: none;
}
.note {
  position: relative;
  min-width: 0;
  border-radius: 3px;
  background: var(--note-cool);
  box-shadow:
    0 1px 2px rgb(0 0 0 / 0.1),
    0 0 0 1px color-mix(in srgb, var(--ink) 5%, transparent);
  transform: rotate(-0.8deg);
  transition: transform 0.15s ease;
}
.note:nth-child(2n) {
  transform: rotate(0.7deg);
}
.note.warm {
  background: var(--note-warm);
}
.note:hover,
.note:focus-within,
.note.editing {
  transform: none;
}
@media (prefers-reduced-motion: reduce) {
  .note {
    transition: none;
  }
}
.body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: 100%;
  padding: 8px 22px 9px 10px;
  border: 0;
  background: transparent;
  text-align: left;
  font: var(--type-ui-body);
  font-size: 13px;
  line-height: 18px;
  color: var(--ink);
  cursor: text;
}
.body:disabled {
  cursor: default;
}
.kind {
  font: var(--type-ui-caption);
  font-weight: 600;
  color: var(--ink);
}
.text {
  overflow-wrap: anywhere;
}
.question {
  font-family: var(--font-serif);
  font-size: 15px;
  line-height: 19px;
  font-style: italic;
}
.answered {
  margin-top: 4px;
  padding-left: 8px;
  border-left: 2px solid color-mix(in srgb, var(--ink) 20%, transparent);
  color: var(--ink-muted);
}
.done .text,
.done .kind {
  color: var(--ink-muted);
  text-decoration: line-through;
}
.edit {
  display: block;
  width: 100%;
  min-height: 52px;
  padding: 8px 10px 9px;
  border: 0;
  border-radius: 3px;
  background: transparent;
  resize: none;
  overflow: hidden;
  font: var(--type-ui-body);
  font-size: 13px;
  line-height: 18px;
  color: var(--ink);
  outline: 2px solid var(--focus);
}
.edit::placeholder {
  color: var(--ink-faint);
}
.x {
  position: absolute;
  top: 3px;
  right: 3px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
  opacity: 0;
  cursor: pointer;
}
.note:hover .x,
.note:focus-within .x,
.x:focus-visible {
  opacity: 1;
}
.x:hover {
  color: var(--ink);
  background: color-mix(in srgb, var(--ink) 8%, transparent);
}
.x:focus-visible,
.body:focus-visible,
.add:focus-visible {
  outline: 2px solid var(--focus);
}
</style>
