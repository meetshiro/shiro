<script setup lang="ts">
import {
  getSearch,
  replaceAll,
  replaceCurrent,
  revealSearch,
  searchStep,
  setSearch,
  type SearchQuery,
} from '@shiro/editor'
import type { Editor } from '@tiptap/core'
import {
  CaseSensitive,
  ChevronDown,
  ChevronUp,
  FolderSearch,
  Regex,
  WholeWord,
  X,
} from 'lucide-vue-next'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTooltip } from '../../composables/useTooltip'
import { formatKeys, usePlatform } from '../../platform'
import { useShortcutsStore } from '../../stores/shortcuts'
import type { ReplaceStart } from '../../stores/ui'
import Tooltip from '../base/Tooltip.vue'

// Find in the scene, or in the continuous view's text (Mod-F): a small bar over the text that
// leaves it free to type in. Every match is highlighted; Enter and Shift-Enter move between them;
// Replace and Replace all work in place, one undo step each. "In the project" hands the words, the
// options and the replacement to the project's find and replace, for every scene at once.
const props = defineProps<{
  editor: Editor
  /** The replace row shows at once (Mod-Shift-H). */
  replacing?: boolean
  /** The text can be changed here: Replace is offered. */
  editable?: boolean
  /** Words to look for, from the selection. */
  initial?: string
}>()
const emit = defineEmits<{ close: []; project: [start: ReplaceStart] }>()
const { t, n } = useI18n()

const query = ref(props.initial ?? '')
const replacement = ref('')
const caseSensitive = ref(false)
const wholeWord = ref(false)
const regex = ref(false)
const showReplace = ref(!!props.replacing)
const field = ref<HTMLInputElement>()
const replaceField = ref<HTMLInputElement>()
/** The search as the editor holds it, refreshed on every transaction. */
const state = shallowRef(getSearch(props.editor.state))
const done = ref('')

const q = computed<SearchQuery>(() => ({
  query: query.value,
  caseSensitive: caseSensitive.value,
  wholeWord: wholeWord.value,
  regex: regex.value,
}))
watch(
  q,
  (v) => {
    done.value = ''
    setSearch(props.editor.view, v.query ? v : null)
    // As in a browser, the text follows the words as they are typed to the nearest match.
    if (v.query) revealSearch(props.editor.view)
  },
  { immediate: true },
)
const refresh = () => (state.value = getSearch(props.editor.state))
onMounted(() => {
  props.editor.on('transaction', refresh)
  refresh()
  void focus()
})
onBeforeUnmount(() => {
  props.editor.off('transaction', refresh)
  if (!props.editor.isDestroyed) setSearch(props.editor.view, null)
})

const status = computed(() => {
  if (done.value) return done.value
  if (!query.value) return ''
  if (state.value.invalid) return t('find.invalid')
  if (!state.value.count) return t('find.none')
  return t('find.count', {
    i: n(state.value.current + 1),
    n: state.value.capped ? `${n(state.value.count)}+` : n(state.value.count),
  })
})

async function focus(replace = false) {
  if (replace) showReplace.value = true
  await nextTick()
  const f = replace ? replaceField.value : field.value
  f?.focus()
  f?.select()
}
function step(dir: 1 | -1) {
  searchStep(props.editor.view, dir)
}
function close() {
  emit('close')
  props.editor.commands.focus()
}
function one() {
  replaceCurrent(props.editor.view, replacement.value)
}
function all() {
  const count = replaceAll(props.editor.view, replacement.value)
  done.value = t('find.replaced', { n: n(count) }, count)
}
function toProject() {
  emit('project', {
    query: query.value,
    caseSensitive: caseSensitive.value,
    wholeWord: wholeWord.value,
    regex: regex.value,
    ...(showReplace.value && replacement.value ? { replacement: replacement.value } : {}),
  })
}
function onKey(e: KeyboardEvent) {
  if (e.isComposing) return
  if (e.key === 'Escape') {
    e.preventDefault()
    close()
  } else if (e.key === 'Enter' && e.target === replaceField.value) {
    e.preventDefault()
    if (e.metaKey || e.ctrlKey) all()
    else one()
  } else if (e.key === 'Enter') {
    e.preventDefault()
    step(e.shiftKey ? -1 : 1)
    // Enter keeps the caret in the field; the match is selected in the text behind it.
  }
}

// One tooltip for the whole bar, on whichever button the pointer or focus is on: its name, what it
// does, and its keys or, for the three options, whether it is on (the pressed look is quiet).
const platform = usePlatform()
const shortcuts = useShortcutsStore()
const tip = useTooltip()
type TipKey =
  'previous' | 'next' | 'case' | 'whole' | 'regex' | 'toggleReplace' | 'project' | 'close'
const keys = (inField: string, id: string) => {
  const global = shortcuts.show(id, platform.mac)
  const local = formatKeys(inField, platform.mac)
  return global ? t('find.keysOr', { a: local, b: global }) : local
}
const onOff = (on: boolean) => (on ? t('find.on') : t('find.off'))
const tipText = computed(() => {
  const key = tip.anchor.value?.dataset.tip as TipKey | undefined
  if (!key) return null
  const status: Partial<Record<TipKey, string>> = {
    previous: keys('shift+enter', 'find-previous'),
    next: keys('enter', 'find-next'),
    case: onOff(caseSensitive.value),
    whole: onOff(wholeWord.value),
    regex: onOff(regex.value),
    toggleReplace: shortcuts.show('find-replace', platform.mac),
    project: shortcuts.show('replace', platform.mac),
    close: t('settings.shortcuts.esc'),
  }
  return {
    label: t(`find.${key}`),
    hint:
      key === 'previous' || key === 'next' || key === 'close' ? undefined : t(`find.hints.${key}`),
    status: status[key] || undefined,
  }
})
const describedBy = (key: TipKey) => (tip.anchor.value?.dataset.tip === key ? tip.id : undefined)

defineExpose({ focus, step, setQuery: (s: string) => (query.value = s) })
</script>

<template>
  <div
    class="find-bar"
    role="search"
    :aria-label="t('find.label')"
    data-testid="find-bar"
    @keydown="onKey"
  >
    <div class="row">
      <!-- The three options sit in the field: they change how the words are looked for. -->
      <div class="field" :class="{ bad: state.invalid }">
        <input
          ref="field"
          v-model="query"
          class="input"
          type="search"
          :aria-label="t('find.find')"
          :placeholder="t('find.find')"
          :aria-invalid="state.invalid || undefined"
          spellcheck="false"
          autocomplete="off"
        />
        <button
          type="button"
          class="option"
          :aria-pressed="caseSensitive"
          :aria-label="t('find.case')"
          :aria-describedby="describedBy('case')"
          data-tip="case"
          v-on="tip.on"
          @click="caseSensitive = !caseSensitive"
        >
          <CaseSensitive :size="16" :stroke-width="1.8" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="option"
          :aria-pressed="wholeWord"
          :aria-label="t('find.whole')"
          :aria-describedby="describedBy('whole')"
          data-tip="whole"
          v-on="tip.on"
          @click="wholeWord = !wholeWord"
        >
          <WholeWord :size="16" :stroke-width="1.8" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="option"
          :aria-pressed="regex"
          :aria-label="t('find.regex')"
          :aria-describedby="describedBy('regex')"
          data-tip="regex"
          v-on="tip.on"
          @click="regex = !regex"
        >
          <Regex :size="16" :stroke-width="1.8" aria-hidden="true" />
        </button>
      </div>
      <span
        class="count"
        :class="{ bad: state.invalid }"
        aria-live="polite"
        data-testid="find-count"
      >
        {{ status }}
      </span>
      <button
        type="button"
        class="icon"
        :aria-label="t('find.previous')"
        :aria-describedby="describedBy('previous')"
        data-tip="previous"
        :disabled="!state.count"
        v-on="tip.on"
        @click="step(-1)"
      >
        <ChevronUp :size="16" :stroke-width="1.8" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="icon"
        :aria-label="t('find.next')"
        :aria-describedby="describedBy('next')"
        data-tip="next"
        :disabled="!state.count"
        v-on="tip.on"
        @click="step(1)"
      >
        <ChevronDown :size="16" :stroke-width="1.8" aria-hidden="true" />
      </button>
      <span class="sep" aria-hidden="true" />
      <button
        v-if="editable"
        type="button"
        class="shiro-button quiet small replace-toggle"
        :aria-expanded="showReplace"
        :aria-describedby="describedBy('toggleReplace')"
        data-tip="toggleReplace"
        v-on="tip.on"
        @click="showReplace = !showReplace"
      >
        {{ t('find.toggleReplace') }}
        <ChevronDown class="chevron" :size="14" :stroke-width="1.8" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="shiro-button quiet small in-project"
        :aria-describedby="describedBy('project')"
        data-tip="project"
        data-testid="find-in-project"
        v-on="tip.on"
        @click="toProject"
      >
        <FolderSearch :size="14" :stroke-width="1.8" aria-hidden="true" />
        {{ t('find.inProject') }}
      </button>
      <span class="sep" aria-hidden="true" />
      <button
        type="button"
        class="icon"
        :aria-label="t('find.close')"
        :aria-describedby="describedBy('close')"
        data-tip="close"
        v-on="tip.on"
        @click="close"
      >
        <X :size="16" :stroke-width="1.8" aria-hidden="true" />
      </button>
    </div>
    <div v-if="showReplace && editable" class="row">
      <div class="field">
        <input
          ref="replaceField"
          v-model="replacement"
          class="input"
          :aria-label="t('find.replaceWith')"
          :placeholder="t('find.replaceWith')"
          spellcheck="false"
          autocomplete="off"
        />
      </div>
      <button type="button" class="shiro-button small" :disabled="!state.count" @click="one">
        {{ t('find.replace') }}
      </button>
      <button type="button" class="shiro-button small" :disabled="!state.count" @click="all">
        {{ t('find.replaceAll') }}
      </button>
    </div>
    <Tooltip
      v-if="tipText"
      :id="tip.id"
      :anchor="tip.anchor.value"
      :label="tipText.label"
      :hint="tipText.hint"
      :status="tipText.status"
    />
  </div>
</template>

<style scoped>
/* A floating surface: the --edge ring and --shadow-float, radius-lg around radius-md controls
   (16 − 6 padding = 10). Controls are 32px with icons in full ink, so the bar holds its own over
   the prose. */
.find-bar {
  position: fixed;
  z-index: 40;
  top: calc(env(safe-area-inset-top, 0px) + 64px);
  right: 24px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  /* A set width: shrink-to-fit would size the field to the input's own width and wrap the row. */
  width: min(640px, calc(100 * var(--vw) - 32px));
  padding: 6px;
  border-radius: var(--radius-lg);
  background: var(--lift);
  box-shadow:
    0 0 0 1px var(--edge),
    var(--shadow-float);
  font: var(--type-ui-body);
  color: var(--ink);
}
.row {
  display: flex;
  align-items: center;
  gap: 2px;
  flex-wrap: wrap;
}
/* The field holds the input and, on its right, the options as pills. */
.field {
  flex: 1 1 200px;
  min-width: 180px;
  display: flex;
  align-items: center;
  gap: 2px;
  height: 32px;
  padding: 0 4px 0 10px;
  border: 1px solid var(--field-edge);
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
}
.field:has(.input:focus-visible) {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
.field.bad {
  border-color: var(--danger);
}
.input {
  flex: 1;
  min-width: 0;
  height: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--ink);
  font: inherit;
  outline: none;
}
/* The browser's clear button would crowd the options; select-all and delete clears instead. */
.input::-webkit-search-cancel-button {
  appearance: none;
}
.input::placeholder {
  color: var(--ink-faint);
}
/* An option is a pill: quiet when off, filled with ink when on, so on never looks like hover. */
.option {
  flex: none;
  display: grid;
  place-items: center;
  width: 26px;
  height: 24px;
  border: 1px solid transparent;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--ink-muted);
  cursor: pointer;
  transition:
    background var(--dur-press) var(--ease),
    color var(--dur-press) var(--ease);
}
.option:hover {
  background: var(--hover);
  color: var(--ink);
}
.option[aria-pressed='true'] {
  background: var(--ink);
  color: var(--on-ink);
}
.option:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
.count {
  min-width: 64px;
  padding: 0 6px 0 8px;
  color: var(--ink-muted);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.count.bad {
  color: var(--danger);
}
.sep {
  flex: none;
  width: 1px;
  height: 18px;
  margin: 0 4px;
  background: var(--line);
}
.icon {
  flex: none;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink);
  cursor: pointer;
  transition: background var(--dur-press) var(--ease);
}
.icon:hover:not(:disabled) {
  background: var(--hover);
}
.icon:disabled {
  opacity: 0.35;
  cursor: default;
}
.icon:focus-visible {
  outline: 2px solid var(--focus);
}
.shiro-button.small {
  height: 32px;
}
.replace-toggle,
.in-project {
  color: var(--ink);
}
.in-project {
  gap: 6px;
}
.replace-toggle[aria-expanded='true'] {
  background: var(--hover);
}
.replace-toggle .chevron {
  transition: transform var(--dur-press) var(--ease);
}
.replace-toggle[aria-expanded='true'] .chevron {
  transform: rotate(180deg);
}
/* High contrast: every control has a clear edge, and an option that is on keeps its fill. */
[data-contrast='high'] .option,
[data-contrast='high'] .icon {
  border: 1px solid var(--line-control);
}
@media (prefers-reduced-motion: reduce) {
  .replace-toggle .chevron {
    transition: none;
  }
}
@media (max-width: 599px) {
  .find-bar {
    left: 16px;
    right: 16px;
    width: auto;
  }
  .field {
    min-width: 0;
    flex-basis: 100%;
  }
}
</style>
