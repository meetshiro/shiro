<script setup lang="ts">
import { refKey, type ModelRef, type WriteLength } from '@shiro/ai'
import {
  ChevronLeft,
  ChevronRight,
  CloudOff,
  Eye,
  FileSearch,
  Search,
  SlidersHorizontal,
  Square,
  X,
} from 'lucide-vue-next'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDock } from '../../composables/useDock'
import AiMark from '../base/AiMark.vue'
import ShiroSelect from '../base/ShiroSelect.vue'

// Shiro's tray: the Write bar on a touch screen, docked on the keyboard in the row of keys' place,
// or at the foot of the screen when there is no keyboard. One thing a row, each a thumb high, and
// the text above it is never covered. Four states, in the same place: what to ask, writing, what
// Shiro wrote (read in the page, above), and a rewrite to keep or not. ShiroInline holds what it
// shows and does the work.
type Length = WriteLength | 'scenes'
interface Row {
  key: string
  title: string
  description?: string
}
const props = defineProps<{
  stage: 'ask' | 'writing' | 'done' | 'review'
  mode: 'write' | 'rewrite'
  /** The keyboard's height: the tray sits on it. */
  inset: number
  /** The actions, in order; the first few are chips, the rest are behind More. */
  actions: Row[]
  actionKey: string
  lengths: { value: Length; label: string }[]
  /** The action writes prose: it has a length. */
  sized?: boolean
  /** The action gives takes to choose from. */
  takes?: boolean
  hasBeats?: boolean
  models: { ref: ModelRef; name: string }[]
  go: string
  /** Everything needed is there. */
  ready?: boolean
  /** The model needs a connection and there is none. */
  far?: boolean
  /** What was written: its versions, and the beats it can be kept up to. */
  index?: number
  count?: number
  beat?: number
  beats?: string[]
  /** What the guards noticed, or why a change is proposed. */
  note?: string
  error?: string
  alternative?: boolean
  inspect?: string
  again?: boolean
}>()
const emit = defineEmits<{
  close: []
  pick: [key: string]
  submit: []
  typed: []
  fieldKey: [e: KeyboardEvent]
  stop: []
  keep: []
  retry: []
  discard: []
  step: [by: 1 | -1]
  beat: [n: number]
  keepTo: [n: number]
  retryFrom: [n: number]
  asAlternative: []
  inspect: []
  change: [note: string]
  peek: [on: boolean]
}>()
const guide = defineModel<string>('guide', { required: true })
const length = defineModel<Length>('length', { required: true })
const variants = defineModel<number>('variants', { required: true })
const creativity = defineModel<'low' | 'medium' | 'high'>('creativity', { required: true })
const modelKey = defineModel<string>('modelKey', { required: true })
const followBeats = defineModel<boolean>('followBeats', { required: true })

const { t } = useI18n()
const root = ref<HTMLElement>()
useDock(root)

/** Which page of the tray shows while asking: itself, every action, or the options. */
const page = ref<'main' | 'actions' | 'options'>('main')
watch(
  () => props.stage,
  () => (page.value = 'main'),
)

// What was used last comes first after the default, on this device.
const RECENT = 'shiro.tray.recent'
const recent = ref<string[]>(readRecent())
function readRecent(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT) ?? '[]') as unknown
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}
const CHIPS = 5
const chips = computed(() => {
  const [first, ...rest] = props.actions
  if (!first) return []
  const rank = (r: Row) => {
    const i = recent.value.indexOf(r.key)
    return i < 0 ? recent.value.length : i
  }
  const list = [first, ...[...rest].sort((a, b) => rank(a) - rank(b))]
  const shown = list.slice(0, CHIPS)
  // The one chosen from More stands among the chips, so the choice is always in sight.
  const on = list.find((r) => r.key === props.actionKey)
  if (on && !shown.includes(on)) shown.splice(1, 0, on)
  return shown
})
function choose(key: string) {
  emit('pick', key)
  page.value = 'main'
}
function submit() {
  if (!props.ready || props.far) return
  try {
    const ids = [props.actionKey, ...readRecent().filter((k) => k !== props.actionKey)].slice(0, 8)
    localStorage.setItem(RECENT, JSON.stringify(ids))
    recent.value = ids
  } catch {
    // No storage: the order stays as it is.
  }
  emit('submit')
}

const filter = ref('')
const found = computed(() => {
  const q = filter.value.trim().toLowerCase()
  return q
    ? props.actions.filter((a) => `${a.title} ${a.description ?? ''}`.toLowerCase().includes(q))
    : props.actions
})
watch(page, (p) => {
  if (p === 'actions') filter.value = ''
})

// The field: full width, as tall as its words up to three lines.
const field = ref<HTMLTextAreaElement>()
function fit() {
  const el = field.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight}px`
}
watch([guide, field], () => void nextTick(fit), { flush: 'post' })
function onKey(e: KeyboardEvent) {
  emit('fieldKey', e)
  if (e.defaultPrevented || e.isComposing || e.keyCode === 229) return
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    submit()
  }
}

const words = ref('')
function change() {
  const note = words.value.trim()
  if (!note) return
  words.value = ''
  emit('change', note)
}

// A swipe down on the head closes the tray, but never throws away what Shiro wrote.
let from: number | null = null
const pull = ref(0)
function down(e: PointerEvent) {
  if (props.stage !== 'ask' || (e.target as HTMLElement).closest('button')) return
  from = e.clientY
  ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
}
function move(e: PointerEvent) {
  if (from !== null) pull.value = Math.max(0, e.clientY - from)
}
function up() {
  const far = pull.value > 48
  from = null
  pull.value = 0
  if (far) emit('close')
}

const title = computed(() =>
  props.mode === 'rewrite' ? t('inline.rewriteBar') : t('inline.writeBar'),
)
defineExpose({ field })
</script>

<template>
  <Teleport to="body">
    <!-- Buttons never take the focus: the keyboard would go, and the page would jump. -->
    <section
      ref="root"
      class="shiro-tray"
      :class="[stage, { lifted: inset > 0 }]"
      role="dialog"
      :aria-label="stage === 'done' || stage === 'review' ? t('inline.ghost') : title"
      data-testid="shiro-tray"
      :data-stage="stage"
      :style="{ bottom: `${inset}px`, ...(pull ? { translate: `0 ${pull}px` } : {}) }"
      @mousedown="
        !($event.target as HTMLElement).closest('textarea, input') && $event.preventDefault()
      "
      @keydown.escape.prevent.stop="
        stage === 'writing' ? emit('stop') : stage === 'ask' ? emit('close') : emit('discard')
      "
    >
      <template v-if="stage === 'ask'">
        <header
          class="head"
          @pointerdown="down"
          @pointermove="move"
          @pointerup="up"
          @pointercancel="up"
        >
          <button
            v-if="page !== 'main'"
            type="button"
            class="icon"
            :aria-label="t('tray.back')"
            @click="page = 'main'"
          >
            <ChevronLeft :size="20" aria-hidden="true" />
          </button>
          <AiMark v-else :size="18" class="mark" aria-hidden="true" />
          <p class="title">
            {{
              page === 'actions'
                ? t('inline.actions')
                : page === 'options'
                  ? t('tray.options')
                  : title
            }}
          </p>
          <button
            v-if="page === 'main'"
            type="button"
            class="icon"
            :aria-label="t('inline.more')"
            data-testid="tray-options"
            @click="page = 'options'"
          >
            <SlidersHorizontal :size="18" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="icon"
            :aria-label="t('tray.close')"
            data-testid="tray-close"
            @click="emit('close')"
          >
            <X :size="20" aria-hidden="true" />
          </button>
        </header>

        <div v-if="page === 'main'" class="body">
          <div class="chips" role="radiogroup" :aria-label="t('inline.actions')">
            <button
              v-for="a in chips"
              :key="a.key"
              type="button"
              class="chip"
              role="radio"
              :aria-checked="a.key === actionKey"
              @click="choose(a.key)"
            >
              {{ a.title }}
            </button>
            <button
              v-if="actions.length > chips.length"
              type="button"
              class="chip more"
              data-testid="tray-more"
              @click="page = 'actions'"
            >
              {{ t('inline.moreQuick') }}<ChevronRight :size="16" aria-hidden="true" />
            </button>
          </div>
          <slot name="above" />
          <textarea
            ref="field"
            v-model="guide"
            class="field"
            rows="1"
            enterkeyhint="go"
            data-testid="tray-guide"
            :placeholder="mode === 'write' ? t('tray.next') : t('tray.how')"
            :aria-label="mode === 'write' ? t('tray.next') : t('tray.how')"
            @input="emit('typed')"
            @keydown="onKey"
          />
          <div v-if="sized || takes" class="settings">
            <ShiroSelect
              v-if="sized"
              v-model="length"
              class="chip"
              :aria-label="t('inline.lengthLabel')"
            >
              <option v-for="l in lengths" :key="l.value" :value="l.value">{{ l.label }}</option>
            </ShiroSelect>
            <span v-if="takes && length !== 'scenes'" class="takes-label" aria-hidden="true">{{
              t('tray.takes')
            }}</span>
            <div
              v-if="takes && length !== 'scenes'"
              class="takes"
              role="radiogroup"
              :aria-label="t('tray.takes')"
            >
              <button
                v-for="n in 3"
                :key="n"
                type="button"
                role="radio"
                :aria-checked="variants === n"
                :aria-label="t('inline.variants', n)"
                @click="variants = n"
              >
                {{ n }}
              </button>
            </div>
          </div>
          <slot name="below" />
          <p v-if="far" class="note" role="status">
            <CloudOff :size="16" :stroke-width="1.8" aria-hidden="true" />{{ t('offline.needs') }}
          </p>
          <button
            type="button"
            class="main"
            data-testid="tray-write"
            :disabled="!ready || far"
            @click="submit"
          >
            {{ go }}
          </button>
        </div>

        <div v-else-if="page === 'actions'" class="body">
          <label class="search">
            <Search :size="16" aria-hidden="true" />
            <input
              v-model="filter"
              type="search"
              :placeholder="t('inline.searchActions')"
              :aria-label="t('inline.searchActions')"
            />
          </label>
          <ul class="list" role="listbox" :aria-label="t('inline.actions')">
            <li
              v-for="a in found"
              :key="a.key"
              role="option"
              :aria-selected="a.key === actionKey"
              @click="choose(a.key)"
            >
              <b>{{ a.title }}</b>
              <small v-if="a.description">{{ a.description }}</small>
            </li>
            <li v-if="!found.length" class="none" role="presentation">{{ t('slash.none') }}</li>
          </ul>
        </div>

        <div v-else class="body">
          <div v-if="mode === 'write' && hasBeats" class="line">
            <span>{{ t('inline.followBeats') }}</span>
            <button
              type="button"
              class="switch"
              role="switch"
              :aria-checked="followBeats"
              :aria-label="t('inline.followBeats')"
              @click="followBeats = !followBeats"
            />
          </div>
          <div class="line">
            <span>{{ t('inline.creativity') }}</span>
            <ShiroSelect v-model="creativity" :aria-label="t('inline.creativity')">
              <option v-for="c in ['low', 'medium', 'high'] as const" :key="c" :value="c">
                {{ t(`inline.creativityValues.${c}`) }}
              </option>
            </ShiroSelect>
          </div>
          <div class="line">
            <span>{{ t('inline.model') }}</span>
            <ShiroSelect v-model="modelKey" :aria-label="t('inline.model')">
              <option value="">{{ t('inline.defaultModel') }}</option>
              <option v-for="c in models" :key="refKey(c.ref)" :value="refKey(c.ref)">
                {{ c.name }}
              </option>
            </ShiroSelect>
          </div>
        </div>
      </template>

      <div v-else-if="stage === 'writing'" class="row" role="status">
        <AiMark :size="20" busy class="mark" aria-hidden="true" />
        <span class="say">{{ t('tray.writing') }}</span>
        <button type="button" class="quiet" data-testid="tray-stop" @click="emit('stop')">
          <Square :size="14" fill="currentColor" aria-hidden="true" />{{ t('inline.stop') }}
        </button>
      </div>

      <div v-else class="body result">
        <p v-if="error" class="note error" role="alert">{{ error }}</p>
        <p v-if="note" class="note">{{ note }}</p>
        <div
          v-if="(count ?? 1) > 1 || alternative || inspect || stage === 'review'"
          class="settings"
        >
          <span v-if="(count ?? 1) > 1" class="stepper" role="group" :aria-label="t('tray.takes')">
            <button
              type="button"
              class="icon"
              :aria-label="t('inline.previousVariant')"
              @click="emit('step', -1)"
            >
              <ChevronLeft :size="20" aria-hidden="true" />
            </button>
            <span aria-live="polite">{{
              t('tray.of', { n: (index ?? 0) + 1, total: count ?? 1 })
            }}</span>
            <button
              type="button"
              class="icon"
              :aria-label="t('inline.nextVariant')"
              @click="emit('step', 1)"
            >
              <ChevronRight :size="20" aria-hidden="true" />
            </button>
          </span>
          <button
            v-if="stage === 'review'"
            type="button"
            class="quiet"
            @pointerdown="emit('peek', true)"
            @pointerup="emit('peek', false)"
            @pointercancel="emit('peek', false)"
            @pointerleave="emit('peek', false)"
            @contextmenu.prevent
          >
            <Eye :size="18" aria-hidden="true" />{{ t('tray.original') }}
          </button>
          <button
            v-if="alternative"
            type="button"
            class="quiet"
            :title="t('inline.alternativeHint')"
            @click="emit('asAlternative')"
          >
            {{ t('inline.alternative') }}
          </button>
          <button
            v-if="inspect"
            type="button"
            class="icon options"
            :aria-label="t('inspect.open')"
            :data-inspect-for="inspect"
            @click="emit('inspect')"
          >
            <FileSearch :size="18" aria-hidden="true" />
          </button>
        </div>
        <template v-if="beats && beats.length > 1">
          <div class="settings" role="group" :aria-label="t('inline.beatChoice')">
            <button
              type="button"
              class="icon"
              :aria-label="t('inline.previousBeat')"
              :disabled="(beat ?? 0) <= 0"
              @click="emit('beat', (beat ?? 0) - 1)"
            >
              <ChevronLeft :size="20" aria-hidden="true" />
            </button>
            <span class="beat" aria-live="polite"
              >{{ t('inline.beatOf', { n: (beat ?? 0) + 1, total: beats.length }) }}:
              {{ beats[beat ?? 0] }}</span
            >
            <button
              type="button"
              class="icon"
              :aria-label="t('inline.nextBeat')"
              :disabled="(beat ?? 0) >= beats.length - 1"
              @click="emit('beat', (beat ?? 0) + 1)"
            >
              <ChevronRight :size="20" aria-hidden="true" />
            </button>
          </div>
          <div class="settings wide">
            <button type="button" class="quiet" @click="emit('keepTo', (beat ?? 0) + 1)">
              {{ t('inline.acceptUpTo', { n: (beat ?? 0) + 1 }) }}
            </button>
            <button type="button" class="quiet" @click="emit('retryFrom', beat ?? 0)">
              {{ t('inline.againFrom', { n: (beat ?? 0) + 1 }) }}
            </button>
          </div>
        </template>
        <input
          v-if="stage === 'review' && !note"
          v-model="words"
          class="field one"
          type="text"
          enterkeyhint="go"
          :placeholder="t('inline.changeIt')"
          :aria-label="t('inline.changeIt')"
          @keydown.enter.prevent="change"
        />
        <div class="choices">
          <button type="button" class="main" data-testid="tray-keep" @click="emit('keep')">
            {{ t('inline.keep') }}
          </button>
          <button
            v-if="again"
            type="button"
            class="quiet"
            data-testid="tray-again"
            @click="emit('retry')"
          >
            {{ t('tray.again') }}
          </button>
          <button type="button" class="quiet" data-testid="tray-discard" @click="emit('discard')">
            {{ t('inline.dismiss') }}
          </button>
        </div>
      </div>
    </section>
  </Teleport>
</template>

<style scoped>
.shiro-tray {
  position: fixed;
  z-index: 50;
  left: 0;
  right: 0;
  display: flex;
  flex-direction: column;
  /* Never more than half of what the keyboard leaves: the page above is what is being written. */
  max-height: calc(var(--viewport-height, 100svh) * 0.62);
  padding: 0 env(safe-area-inset-right, 0) env(safe-area-inset-bottom, 0)
    env(safe-area-inset-left, 0);
  background: var(--sheet);
  box-shadow:
    0 -1px 0 var(--line),
    0 -8px 20px color-mix(in srgb, var(--ink) 6%, transparent);
  color: var(--ink);
  font: var(--type-ui-body);
}
/* On the keyboard, the home indicator is under the keys. */
.shiro-tray.lifted {
  padding-bottom: 0;
}
.head {
  display: flex;
  align-items: center;
  flex: none;
  gap: 8px;
  height: var(--touch-target);
  padding: 0 4px 0 16px;
  touch-action: none;
}
.head > .icon:first-child {
  margin-left: -12px;
}
.head .title {
  flex: 1;
  margin: 0;
  font: var(--type-ui-body);
  font-weight: 600;
}
.mark {
  flex: none;
}
.body {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 0;
  padding: 0 16px 10px;
  overflow-y: auto;
  overscroll-behavior: contain;
}
.body > * {
  flex: none;
}
.body.result {
  padding-top: 8px;
}
button {
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
}
button:focus-visible,
.field:focus-visible,
li:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
button:disabled {
  opacity: 0.4;
}
.icon {
  display: grid;
  flex: none;
  place-items: center;
  width: var(--touch-target);
  height: var(--touch-target);
  border-radius: var(--radius-sm);
  color: var(--ink-muted);
}
.chips {
  display: flex;
  gap: 6px;
  margin: 0 -16px;
  padding: 0 16px;
  overflow-x: auto;
  scrollbar-width: none;
}
.chip,
.settings :deep(.shiro-select.chip) {
  display: inline-flex;
  align-items: center;
  flex: none;
  gap: 2px;
  height: var(--touch-target);
  padding: 0 14px;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
  font: var(--type-ui-body);
  color: var(--ink);
  white-space: nowrap;
}
.chip[aria-checked='true'] {
  background: var(--ai-soft);
  color: var(--ai);
  font-weight: 600;
}
.chip.more {
  background: transparent;
  color: var(--ink-muted);
}
.field {
  box-sizing: border-box;
  width: 100%;
  min-height: var(--touch-target);
  /* Three lines, then it scrolls. */
  max-height: calc(3 * 22px + 22px);
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: var(--sheet);
  /* Under 16px iOS zooms the page in. */
  font: 400 16px/22px var(--font-sans);
  color: var(--ink);
  resize: none;
}
.field::placeholder {
  color: var(--ink-muted);
}
.settings {
  display: flex;
  align-items: center;
  gap: 8px;
}
.settings.wide > * {
  flex: 1;
}
.takes {
  display: flex;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
}
.takes-label {
  margin-left: auto;
  color: var(--ink-muted);
}
.takes button {
  width: var(--touch-target);
  height: var(--touch-target);
  border-radius: 50%;
  color: var(--ink-muted);
}
.takes button[aria-checked='true'] {
  background: var(--ai-soft);
  color: var(--ai);
  font-weight: 600;
}
.options {
  margin-left: auto;
}
.main {
  min-height: 48px;
  padding: 0 16px;
  border-radius: var(--radius-md);
  background: var(--ai);
  color: var(--on-ai);
  font-weight: 600;
}
.quiet {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: var(--touch-target);
  padding: 0 14px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  -webkit-touch-callout: none;
  user-select: none;
}
.row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 4px 8px 4px 16px;
}
.say {
  flex: 1;
  color: var(--ink-muted);
}
.choices {
  display: flex;
  gap: 8px;
}
.choices .quiet {
  min-height: 48px;
}
.choices .main {
  flex: 1;
}
.stepper {
  display: inline-flex;
  align-items: center;
  margin-left: -12px;
  font-variant-numeric: tabular-nums;
}
.beat {
  flex: 1;
  overflow: hidden;
  text-align: center;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.note {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.note.error {
  color: var(--danger);
}
.search {
  display: flex;
  align-items: center;
  gap: 8px;
  height: var(--touch-target);
  padding: 0 12px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  color: var(--ink-muted);
}
.search input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: none;
  background: transparent;
  font: 400 16px/22px var(--font-sans);
  color: var(--ink);
}
.search input::-webkit-search-cancel-button {
  display: none;
}
.list {
  margin: 0 -8px;
  padding: 0;
  list-style: none;
}
.list li {
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-height: var(--touch-target);
  padding: 4px 8px;
  border-radius: var(--radius-md);
}
.list li[aria-selected='true'] {
  background: var(--ai-soft);
}
.list b {
  font-weight: 500;
}
.list small {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.list .none {
  color: var(--ink-muted);
}
.line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 48px;
  border-bottom: 1px solid var(--line);
}
.line:last-child {
  border-bottom: 0;
}
/* A tablet held in the hand: the tray stays a hand's width, in the middle. */
@media (min-width: 700px) {
  .shiro-tray {
    right: auto;
    left: 50%;
    width: 640px;
    margin-left: -320px;
    border-radius: var(--radius-sheet) var(--radius-sheet) 0 0;
  }
}
@media (prefers-reduced-motion: no-preference) {
  .shiro-tray {
    animation: tray-up var(--dur-slide) var(--ease-out);
  }
}
@keyframes tray-up {
  from {
    opacity: 0;
  }
}
</style>
