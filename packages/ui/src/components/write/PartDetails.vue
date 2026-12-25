<script setup lang="ts">
import { statusesFor, type BinderNode } from '@shiro/core'
import { CircleDashed, Layers, Target, WholeWord } from 'lucide-vue-next'
import { computed, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { digitsOf, regroup, skipSeparator } from '../../composables/groupedDigits'
import { statusSteps } from '../../composables/statusSteps'
import { useBoardRights } from '../../composables/useBoardRights'
import { useReferences } from '../../composables/useReferences'
import { useWorkspaceStore } from '../../stores/workspace'
import RichField from '../base/RichField.vue'

// A part's details in Write's panel, beside its page (PartPage.vue), as a scene's are beside its
// text (board/SceneDetailsPanel.vue): what the writer plans for the part rather than what prints.
// What happens in it, its chapters and words against a target, and how far its scenes have come,
// by status from the first (not begun) to the last (done). Summary and target live in the part
// folder's `.folder.json` (Vault.updateFolder), as a chapter's do.
const props = defineProps<{ id: string }>()
const { t, n } = useI18n()
const workspace = useWorkspaceStore()
const rights = useBoardRights()
const uid = useId()

const folder = computed<BinderNode | null>(() => {
  void workspace.version
  const f = workspace.vault?.node(props.id)
  return f?.kind === 'folder' ? f : null
})
const canEdit = computed(() => !!folder.value && rights.value.folder(folder.value.path))
const scenes = computed(() => {
  void workspace.version
  const f = folder.value
  return f ? (workspace.vault?.scenes(f) ?? []) : []
})
const chapters = computed(() => {
  void workspace.version
  return folder.value?.children.filter((c) => c.kind === 'folder').length ?? 0
})
const words = computed(() => {
  void workspace.version
  return folder.value?.words ?? 0
})

// ---------------------------------------------------------------- summary

const summary = ref('')
const focused = ref(false)
watch(
  () => (void workspace.version, folder.value?.meta.summary),
  (s) => {
    if (!focused.value) summary.value = typeof s === 'string' ? s : ''
  },
  { immediate: true },
)
const summaryField = ref<InstanceType<typeof RichField>>()
/** [[Links]] drawn as in a scene, and opened with Cmd-click. */
const references = useReferences(() => null)
/** A press on the box's edge goes to the text, as a press inside it does. */
function pressSummary(e: MouseEvent) {
  if (e.target !== e.currentTarget || !canEdit.value) return
  e.preventDefault()
  summaryField.value?.focus()
}
function leaveSummary(e: KeyboardEvent) {
  if (e.key !== 'Escape') return
  e.stopPropagation()
  ;(e.target as HTMLElement).blur()
}
async function saveSummary() {
  focused.value = false
  const v = workspace.vault
  const f = folder.value
  if (!v || !f || !canEdit.value) return
  const now = typeof f.meta.summary === 'string' ? f.meta.summary : ''
  if (summary.value.trim() === now.trim()) return
  await v.updateFolder(f.id, { summary: summary.value.trim() })
  workspace.touch()
}

// ---------------------------------------------------------------- target

const target = computed(() => {
  void workspace.version
  const x = folder.value?.meta.target
  return typeof x === 'number' && x > 0 ? x : null
})
const percent = computed(() =>
  target.value ? Math.min(100, Math.round((100 * words.value) / target.value)) : 0,
)
/** As the writer types, the target takes the language's separators (85,000; 85 000). */
function digitsOnly(e: Event) {
  regroup(e.target as HTMLInputElement, (x) => n(x, 'count'))
}
async function setTarget(e: Event) {
  const v = workspace.vault
  const f = folder.value
  if (!v || !f || !canEdit.value) return
  const x = Number(digitsOf((e.target as HTMLInputElement).value))
  const next = Number.isFinite(x) && x > 0 ? x : null
  if (next === target.value) return
  await v.updateFolder(f.id, { target: next })
  workspace.touch()
}
function targetKey(e: KeyboardEvent) {
  const el = e.target as HTMLInputElement
  if (e.key === 'Enter') el.blur()
  else if (e.key === 'Escape') {
    e.stopPropagation()
    el.value = target.value ? n(target.value, 'count') : ''
    el.blur()
  }
}

// ---------------------------------------------------------------- status

/** The part's scenes by status, in the book's order of statuses, those with none last. */
const byStatus = computed(() => {
  void workspace.version
  const v = workspace.vault
  if (!v) return []
  return statusSteps(scenes.value, statusesFor(v.project)).map((s) => ({
    ...s,
    name: s.key || t('partPage.noStatus'),
  }))
})
</script>

<template>
  <section
    v-if="folder"
    class="part-details"
    :aria-label="t('partPage.details', { name: folder.title })"
    data-testid="part-details"
  >
    <span :id="`${uid}-summary`" class="sr-only">{{ t('partPage.summaryLabel') }}</span>
    <!-- Formatted as it is typed (bold, italics, lists), kept as Markdown. -->
    <div class="summary" :class="{ editable: canEdit }" @mousedown="pressSummary">
      <RichField
        ref="summaryField"
        v-model="summary"
        :lang="workspace.vault?.project.language"
        :readonly="!canEdit"
        :labelledby="`${uid}-summary`"
        :placeholder="canEdit ? t('partPage.summary') : ''"
        :references="references"
        testid="part-summary"
        @focus="focused = true"
        @blur="saveSummary"
        @keydown="leaveSummary"
      />
    </div>

    <section class="group">
      <h3 class="ghead">{{ t('partPage.progress') }}</h3>
      <div class="row">
        <span class="lbl"
          ><Layers class="ico" :size="16" :stroke-width="1.7" aria-hidden="true" /><span>{{
            t('partPage.chaptersRow')
          }}</span></span
        >
        <span class="value" data-testid="part-chapters">{{ n(chapters) }}</span>
      </div>
      <div class="row">
        <span :id="`${uid}-words`" class="lbl"
          ><WholeWord class="ico" :size="16" :stroke-width="1.7" aria-hidden="true" /><span>{{
            t('partPage.words')
          }}</span></span
        >
        <span class="words" role="group" :aria-labelledby="`${uid}-words`"
          ><span class="count" data-testid="part-words"
            >{{ n(words) }}<template v-if="target"> / {{ n(target) }}</template></span
          ><span
            v-if="target"
            class="track"
            role="progressbar"
            :aria-label="t('partPage.target')"
            :aria-valuenow="words"
            aria-valuemin="0"
            :aria-valuemax="target"
            ><i :style="{ width: `${percent}%` }"
          /></span>
        </span>
      </div>
      <div class="row">
        <label class="lbl" :for="`${uid}-target`"
          ><Target class="ico" :size="16" :stroke-width="1.7" aria-hidden="true" /><span>{{
            t('partPage.target')
          }}</span></label
        >
        <input
          :id="`${uid}-target`"
          class="val"
          inputmode="numeric"
          autocomplete="off"
          :readonly="!canEdit"
          :value="target ? n(target, 'count') : ''"
          :placeholder="t('scene.empty')"
          data-testid="part-target"
          @beforeinput="skipSeparator"
          @input="digitsOnly"
          @change="setTarget"
          @keydown="targetKey"
        />
      </div>
    </section>

    <section v-if="byStatus.length" class="group">
      <h3 class="ghead">
        <CircleDashed class="ico" :size="14" :stroke-width="1.8" aria-hidden="true" />{{
          t('partPage.status')
        }}
      </h3>
      <div class="stack" aria-hidden="true">
        <i v-for="s in byStatus" :key="s.key" :style="{ flexGrow: s.count, background: s.tone }" />
      </div>
      <ul class="legend" :aria-label="t('partPage.statusLabel')" data-testid="part-status">
        <li v-for="s in byStatus" :key="s.key">
          <i class="dot" :style="{ background: s.tone }" aria-hidden="true" /><span class="name">{{
            s.name
          }}</span
          ><span class="value">{{ n(s.count) }}</span>
        </li>
      </ul>
    </section>
  </section>
</template>

<style scoped>
.part-details {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: 0 var(--space-4) var(--space-4);
}
.summary {
  display: block;
  width: calc(100% + 16px);
  min-height: 32px;
  margin: 0 0 0 -8px;
  padding: 6px 8px;
  border-radius: var(--radius-md);
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.summary.editable {
  cursor: text;
}
.summary :deep(.rich-field .field-text),
.summary :deep(.rich-field.plain) {
  color: inherit;
}
.summary :deep(.rich-field.plain)::placeholder {
  color: var(--ink-faint);
}
.summary.editable:hover {
  background: var(--hover);
}
.summary:focus-within {
  background: var(--paper);
  box-shadow: inset 0 0 0 1px var(--line-control);
  color: var(--ink);
}
.group {
  display: flex;
  flex-direction: column;
}
.group + .group {
  margin-top: var(--space-2);
}
.ghead {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  padding: var(--space-2) 0 var(--space-1);
  font: var(--type-ui-label);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--ink-muted);
}
.row {
  display: grid;
  grid-template-columns: minmax(0, 44%) minmax(0, 1fr);
  align-items: center;
  gap: var(--space-2);
  min-height: 32px;
}
.lbl {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.ico {
  flex: none;
}
.value,
.words {
  font: var(--type-ui-body);
  color: var(--ink);
  font-variant-numeric: tabular-nums;
}
.words {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}
.words .count {
  flex: none;
}
.track {
  flex: 1;
  height: 4px;
  overflow: hidden;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
}
.track i {
  display: block;
  height: 100%;
  background: var(--ink-muted);
}
/* A value reads as text until it is pointed at or edited, as a scene's do. */
.val {
  min-width: 0;
  width: 100%;
  height: 30px;
  padding: 0 8px;
  margin-left: -8px;
  border: 1px solid transparent;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body);
  font-variant-numeric: tabular-nums;
}
.val::placeholder {
  color: var(--ink-faint);
}
.val:not([readonly]):hover {
  background: var(--hover);
}
.val:focus-visible {
  outline: none;
  border-color: var(--line-control);
  background: var(--paper);
}
.summary:has(:focus-visible) {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
.stack {
  display: flex;
  gap: 2px;
  height: 6px;
  margin: var(--space-1) 0 var(--space-2);
  overflow: hidden;
  border-radius: var(--radius-pill);
}
.stack i {
  flex-basis: 0;
  min-width: 4px;
}
.legend {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.legend li {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 28px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.legend .name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dot {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 50%;
}
</style>
