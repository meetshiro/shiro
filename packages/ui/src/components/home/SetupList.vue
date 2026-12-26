<script setup lang="ts">
import { listRows, listText, type SetupQuestion } from '@shiro/core'
import { ChevronRight, GripVertical, MessageSquare, Plus, Undo2, X } from 'lucide-vue-next'
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { composing } from '../../composables/composing'
import { rowThread, useSetupCommentsStore } from '../../stores/setupComments'
import AiMark from '../base/AiMark.vue'

/**
 * A `list` question on a setup screen (docs/start-with-ai, "The steps Shiro writes"): the parts of
 * what the book argues, the movements of a story. Each row is a name and what it covers ("Name:
 * what it does", as Shiro writes them), the line wrapping under the name. Rows move by their grip
 * (drag) or Alt+↑/↓; ✕ sets a row aside, under the list, to drag or put back. On Shiro's steps
 * (`shiro`), Shiro also sees offers rows to add, from a line told to it under the list (SetupTell).
 */
const props = defineProps<{
  q: SetupQuestion
  labelledby: string
  testid: string
  language?: string
  /** Shiro's steps: the row's ensō, Shiro also sees and More ideas. */
  shiro?: boolean
  /** What Shiro is writing of this list now: all of it, one row, or more rows. */
  busy?: 'all' | 'more' | number | null
  /** The words of the row Shiro is writing again: the row held, wherever it has moved. */
  busyText?: string | null
}>()
const value = defineModel<string>({ required: true })
/** Rows let go of, newest first. Kept by the parent on Shiro's steps, here otherwise. */
const aside = defineModel<string[]>('aside', { default: () => [] })
/** Rows Shiro also sees, to add with one click. */
const extras = defineModel<string[]>('extras', { default: () => [] })
const { t } = useI18n()
/** In With AI, a row takes a comment for Shiro, in the margin beside it (pick 2A). */
const setupComments = useSetupCommentsStore()

// ---------------------------------------------------------------- a row: its name and its line

interface Row {
  name: string
  line: string
  /** Between them, as written: French puts a space before the colon, Japanese has its own. */
  sep: string
}
const sepOf = () => (props.language === 'fr' ? '\u00a0: ' : props.language === 'ja' ? '：' : ': ')
/**
 * "Name: what it does" split; a row with no name is all line when long (`asLine`), else all name.
 * A whole list is split with one choice (`splitAll`), so plain rows never alternate between the
 * two fields by their length.
 */
function split(r: string, asLine = r.length > 48): Row {
  const m = /^([^:：\n]{1,60}?)(\s?)[:：]\s+([\s\S]+)$/.exec(r)
  if (m) return { name: m[1]!.trim(), line: m[3]!.trim(), sep: `${m[2]}: ` }
  return asLine ? { name: '', line: r, sep: sepOf() } : { name: r, line: '', sep: sepOf() }
}
const named = (r: string) => /^([^:：\n]{1,60}?)\s?[:：]\s+\S/.test(r)
function splitAll(rs: string[]): Row[] {
  const asLine = rs.some((r) => !named(r) && r.length > 48)
  return rs.map((r) => split(r, asLine))
}
const join = (r: Row) =>
  r.name.trim() && r.line.trim() ? `${r.name.trim()}${r.sep}${r.line.trim()}` : r.name || r.line

/** The rows as typed: kept here while the writer types, so an empty row can stand a moment. */
const rows = ref<Row[]>(splitAll(listRows(value.value)))
watch(value, (v) => {
  if (v !== listText(rows.value.map(join))) rows.value = splitAll(listRows(v))
})
const save = () => (value.value = listText(rows.value.map(join)))
/** A row with nothing in it yet: the answer leaves it out until it holds something. */
const blank = (i: number) => !join(rows.value[i]!).trim()
/** Where a row is in the answer, which keeps no empty rows: what a comment and Shiro go by. */
const at = (i: number) => rows.value.slice(0, i).filter((r) => join(r).trim()).length
/**
 * A row Shiro is writing again, found by its words (by its place when they are not known), or every
 * row while it writes the whole list: held as it is.
 */
const locked = (i: number) =>
  props.busy === 'all' ||
  (typeof props.busy === 'number' &&
    !blank(i) &&
    (props.busyText ? join(rows.value[i]!).trim() === props.busyText.trim() : at(i) === props.busy))
/** The thread on a row: the one that holds its words, wherever the row has moved. */
const threadOn = (i: number) =>
  blank(i) ? undefined : rowThread(setupComments.threads, props.q.id, join(rows.value[i]!))
/** Where a row's comment is drawn: its thread's own place, else the row's place in the answer. */
const commentKey = (i: number) => threadOn(i)?.key ?? `q:${props.q.id}:${at(i)}`
function comment(i: number) {
  setupComments.start({
    kind: 'question',
    q: props.q.id,
    row: at(i),
    text: join(rows.value[i]!).trim(),
  })
}

const list = ref<HTMLElement>()
function focusRow(i: number, field: 'name' | 'line' | 'grip' = 'name', end = false) {
  void nextTick(() => {
    const el = list.value?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
      field === 'name' ? '.row-name' : field === 'line' ? '.row-line' : '.grip',
    )[i]
    el?.focus()
    if (end && el) el.setSelectionRange(el.value.length, el.value.length)
  })
}

/** A line grows to what it holds: no row is cut off. */
function grow(el: HTMLTextAreaElement) {
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight}px`
}
const growAll = () =>
  void nextTick(() => list.value?.querySelectorAll<HTMLTextAreaElement>('.row-line').forEach(grow))
let ro: ResizeObserver | null = null
onMounted(() => {
  growAll()
  if (list.value && typeof ResizeObserver !== 'undefined') {
    let w = 0
    ro = new ResizeObserver(([e]) => {
      if (e && Math.round(e.contentRect.width) !== w) {
        w = Math.round(e.contentRect.width)
        growAll()
      }
    })
    ro.observe(list.value)
  }
})
onBeforeUnmount(() => ro?.disconnect())
watch(rows, growAll, { deep: false })

function edit(i: number, field: 'name' | 'line', text: string) {
  if (locked(i)) return
  const th = threadOn(i)
  rows.value = rows.value.map((r, k) => (k === i ? { ...r, [field]: text } : r))
  // A row with a comment on it keeps it as the writer changes its words.
  if (th && !blank(i)) setupComments.retarget(th.id, join(rows.value[i]!).trim())
  save()
}
function move(i: number, d: 1 | -1, field: 'name' | 'line' | 'grip' = 'name') {
  const j = i + d
  if (j < 0 || j >= rows.value.length || locked(i)) return
  const next = [...rows.value]
  ;[next[i], next[j]] = [next[j]!, next[i]!]
  rows.value = next
  save()
  focusRow(j, field)
}
/** ✕: the row goes to Set aside (an empty one just goes). */
function drop(i: number) {
  if (locked(i)) return
  const r = join(rows.value[i]!)
  rows.value = rows.value.filter((_, k) => k !== i)
  if (r.trim()) aside.value = [r, ...aside.value.filter((x) => x !== r)].slice(0, 20)
  save()
  // The last row gone, Add takes the focus: never the page behind the sheet.
  if (rows.value.length) focusRow(Math.max(0, i - 1))
  else void nextTick(() => adder.value?.focus())
}
const adder = ref<HTMLButtonElement>()
function add(text = '') {
  if (props.busy === 'all') return
  rows.value = [...rows.value, text ? split(text) : { name: '', line: '', sep: sepOf() }]
  if (text) save()
  else focusRow(rows.value.length - 1)
}
function onKey(e: KeyboardEvent, i: number, field: 'name' | 'line') {
  if (composing(e)) return
  if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
    e.preventDefault()
    move(i, e.key === 'ArrowUp' ? -1 : 1, field)
    return
  }
  const r = rows.value[i]!
  // Cmd+Enter (Ctrl+Enter) is left to the screen, which goes on: Enter alone makes a row.
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) return
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    if (field === 'name') return focusRow(i, 'line', true)
    rows.value = [
      ...rows.value.slice(0, i + 1),
      { name: '', line: '', sep: sepOf() },
      ...rows.value.slice(i + 1),
    ]
    focusRow(i + 1)
  } else if (e.key === 'Backspace' && field === 'line' && !r.line) {
    e.preventDefault()
    focusRow(i, 'name', true)
  } else if (e.key === 'Backspace' && !r.name && !r.line && rows.value.length > 1) {
    e.preventDefault()
    drop(i)
  }
}

// ---------------------------------------------------------------- drag: by the grip, and from Set aside

/** The row whose grip is held: only it can be dragged, so text in the others selects as usual. */
const armed = ref<number | null>(null)
/** Where the row being dragged is now, in the list; it moves as the pointer goes. */
const from = ref<number | null>(null)
/** A row of Set aside being dragged in. */
const fromAside = ref<number | null>(null)
function dragStart(e: DragEvent, i: number) {
  from.value = i
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', join(rows.value[i]!))
  }
}
function asideStart(e: DragEvent, k: number) {
  if (held()) return void e.preventDefault()
  fromAside.value = k
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', aside.value[k] ?? '')
  }
}
function dragOver(e: DragEvent, j: number) {
  if (from.value === null && fromAside.value === null) return
  if (fromAside.value !== null && held()) return
  e.preventDefault()
  if (fromAside.value !== null) {
    // Back from Set aside: it joins the list where the pointer is, then moves like the others.
    const text = aside.value[fromAside.value]!
    aside.value = aside.value.filter((_, k) => k !== fromAside.value)
    fromAside.value = null
    rows.value = [...rows.value.slice(0, j), split(text), ...rows.value.slice(j)]
    from.value = j
    return
  }
  if (j === from.value) return
  const next = [...rows.value]
  const [r] = next.splice(from.value!, 1)
  next.splice(j, 0, r!)
  rows.value = next
  from.value = j
}
/** Over the list where no row is (an empty list, under the last row): to the end. */
function dragOverList(e: DragEvent) {
  if (fromAside.value === null || e.defaultPrevented) return
  dragOver(e, rows.value.length)
}
function dragEnd() {
  if (from.value !== null) save()
  armed.value = null
  from.value = null
  fromAside.value = null
}

// ---------------------------------------------------------------- Set aside, Shiro also sees

const asideOpen = ref(false)
/**
 * While Shiro writes the whole list again, no row comes into it: its reply replaces the rows, and
 * a row taken out of Set aside or Shiro also sees first would be in neither place.
 */
const held = () => props.busy === 'all'
function putBack(k: number) {
  if (held()) return
  const text = aside.value[k]!
  aside.value = aside.value.filter((_, x) => x !== k)
  add(text)
}
const forget = (k: number) => (aside.value = aside.value.filter((_, x) => x !== k))
function take(k: number) {
  if (held()) return
  const text = extras.value[k]!
  extras.value = extras.value.filter((_, x) => x !== k)
  add(text)
}
</script>

<template>
  <div class="list" role="group" :aria-labelledby="labelledby" :data-testid="testid">
    <ol ref="list" @dragover="dragOverList" @drop.prevent>
      <template v-for="(r, i) in rows" :key="i">
        <li
          class="row"
          :class="{
            dragging: from === i,
            asking: locked(i),
            armed: armed === i,
          }"
          :draggable="armed === i && !locked(i)"
          :aria-busy="locked(i) || undefined"
          :data-comment-at="setupComments.on && shiro && !blank(i) ? commentKey(i) : undefined"
          :data-testid="`${testid}-row`"
          @dragstart="dragStart($event, i)"
          @dragover="dragOver($event, i)"
          @dragend="dragEnd"
        >
          <span class="lead">
            <span class="n" aria-hidden="true">{{ i + 1 }}</span>
            <button
              type="button"
              class="grip"
              :aria-label="t('home.create.setup.grip', { n: i + 1 })"
              :title="t('home.create.setup.gripHint')"
              :data-testid="`${testid}-grip`"
              @pointerdown="armed = i"
              @pointerup="armed = null"
              @keydown.up.prevent="move(i, -1, 'grip')"
              @keydown.down.prevent="move(i, 1, 'grip')"
            >
              <GripVertical :size="14" :stroke-width="1.8" aria-hidden="true" />
            </button>
          </span>
          <span class="text">
            <input
              class="row-name"
              :value="r.name"
              :readonly="locked(i)"
              :placeholder="t('home.create.setup.rowNamePh')"
              :aria-label="t('home.create.setup.row', { n: i + 1 })"
              :data-testid="`${testid}-name`"
              @input="edit(i, 'name', ($event.target as HTMLInputElement).value)"
              @keydown="onKey($event, i, 'name')"
            />
            <textarea
              class="row-line"
              rows="1"
              :value="r.line"
              :readonly="locked(i)"
              :placeholder="t('home.create.setup.rowLinePh')"
              :aria-label="t('home.create.setup.rowLine', { n: i + 1 })"
              :data-testid="`${testid}-line`"
              @input="
                (edit(i, 'line', ($event.target as HTMLTextAreaElement).value),
                grow($event.target as HTMLTextAreaElement))
              "
              @keydown="onKey($event, i, 'line')"
            />
          </span>
          <span class="tools">
            <button
              v-if="setupComments.on && shiro && !blank(i)"
              type="button"
              class="tool"
              :aria-label="t('start.comments.onRow', { n: i + 1 })"
              :title="t('start.comments.comment')"
              :data-testid="`${testid}-comment`"
              @click="comment(i)"
            >
              <MessageSquare :size="13" :stroke-width="2" aria-hidden="true" />
            </button>
            <button
              type="button"
              class="tool"
              :aria-label="t('home.create.setup.removeRow', { n: i + 1 })"
              :title="t('home.create.setup.setAsideHint')"
              :data-testid="`${testid}-remove`"
              :disabled="locked(i)"
              @click="drop(i)"
            >
              <X :size="13" :stroke-width="2" aria-hidden="true" />
            </button>
          </span>
        </li>
      </template>
    </ol>

    <div class="foot">
      <button
        ref="adder"
        type="button"
        class="add"
        :disabled="busy === 'all'"
        :data-testid="`${testid}-add`"
        @click="add()"
      >
        <Plus :size="13" :stroke-width="2" aria-hidden="true" />{{ t('home.create.setup.addRow') }}
      </button>
    </div>

    <!-- Rows Shiro also sees: dashed, each added with one click. -->
    <section v-if="shiro && extras.length" class="fold" :data-testid="`${testid}-extras`">
      <p class="label"><AiMark :size="13" />{{ t('home.create.setup.alsoSees') }}</p>
      <ul>
        <li v-for="(x, k) in extras" :key="x" class="ghost" :data-testid="`${testid}-extra`">
          <span class="text">
            <b>{{ split(x).name }}</b>
            <span class="sub">{{ split(x).line }}</span>
          </span>
          <button
            type="button"
            class="tool"
            :aria-label="t('home.create.setup.addIdea', { name: split(x).name || x })"
            :title="t('home.create.setup.add')"
            :disabled="busy === 'all'"
            @click="take(k)"
          >
            <Plus :size="14" :stroke-width="2" aria-hidden="true" />
          </button>
        </li>
      </ul>
    </section>

    <!-- Set aside: what ✕ and Another let go of, closed, to drag back or put back. -->
    <section v-if="aside.length" class="fold" :data-testid="`${testid}-aside`">
      <button
        type="button"
        class="label toggle"
        :aria-expanded="asideOpen"
        :data-testid="`${testid}-aside-toggle`"
        @click="asideOpen = !asideOpen"
      >
        <ChevronRight :size="13" :stroke-width="2" class="chev" aria-hidden="true" />
        {{ t('home.create.setup.aside', { n: aside.length }) }}
      </button>
      <ul v-if="asideOpen">
        <li
          v-for="(x, k) in aside"
          :key="x"
          class="aside-row"
          :draggable="busy !== 'all'"
          :data-testid="`${testid}-aside-row`"
          @dragstart="asideStart($event, k)"
          @dragend="dragEnd"
        >
          <span class="grip still" aria-hidden="true">
            <GripVertical :size="14" :stroke-width="1.8" />
          </span>
          <span class="text">
            <b>{{ split(x).name }}</b>
            <span class="sub">{{ split(x).line }}</span>
          </span>
          <button
            type="button"
            class="tool"
            :aria-label="t('home.create.setup.putBack')"
            :title="t('home.create.setup.putBack')"
            :data-testid="`${testid}-put-back`"
            :disabled="busy === 'all'"
            @click="putBack(k)"
          >
            <Undo2 :size="13" :stroke-width="2" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="tool"
            :aria-label="t('home.create.setup.forget')"
            :title="t('home.create.setup.forget')"
            @click="forget(k)"
          >
            <X :size="13" :stroke-width="2" aria-hidden="true" />
          </button>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
ol,
ul {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}
.row,
.ghost,
.aside-row {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  padding: 6px var(--space-1) 6px var(--space-2);
  border: 1px solid var(--field-edge);
  border-radius: var(--radius-md);
  background: var(--lift);
}
.row:focus-within {
  border-color: var(--field-edge-hover);
}
.row.dragging {
  opacity: 0.45;
  border-style: dashed;
}
.row.asking {
  border-color: color-mix(in srgb, var(--ai) 45%, var(--field-edge));
}
/* The number, turned into the grip when the row is pointed at or the grip is focused. */
.lead {
  position: relative;
  flex: none;
  width: 22px;
  height: 22px;
  margin-top: 2px;
}
.n {
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  margin: 1px;
  border-radius: 50%;
  border: 1px solid var(--line-strong);
  font: var(--type-ui-caption);
  font-variant-numeric: tabular-nums;
  color: var(--ink-muted);
}
.grip {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm, 6px);
  background: none;
  color: var(--ink-muted);
  cursor: grab;
  opacity: 0;
  touch-action: none;
}
.grip.still {
  position: static;
  width: 22px;
  height: 22px;
  margin-top: 2px;
  opacity: 1;
  color: var(--ink-faint);
  flex: none;
}
.row:hover .grip,
.grip:focus-visible,
.row.armed .grip,
.row.dragging .grip {
  opacity: 1;
}
.row:hover .n,
.row:has(.grip:focus-visible) .n,
.row.armed .n,
.row.dragging .n {
  opacity: 0;
}
.grip:hover {
  background: var(--hover);
  color: var(--ink);
}
.text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.row-name,
.row-line {
  width: 100%;
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink);
  outline: none;
}
.row-name {
  height: 26px;
  font: var(--type-synopsis);
  font-style: normal;
  font-weight: 600;
}
.row-line {
  display: block;
  resize: none;
  overflow: hidden;
  min-height: 20px;
  field-sizing: content;
  font: var(--type-ui-body);
  color: var(--ink-muted);
  padding-bottom: 2px;
}
.row-line:focus {
  color: var(--ink);
}
.row-name::placeholder,
.row-line::placeholder {
  color: var(--ink-faint);
  font-weight: 400;
}
.text b {
  font: var(--type-synopsis);
  font-style: normal;
  font-weight: 600;
  line-height: 26px;
}
.text .sub {
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
/* The × shows only on the row under the pointer, or when it has the keyboard focus itself, not
   while its row's text is being typed in (2026-12-04). */
.tools {
  flex: none;
  display: flex;
  opacity: 0;
  transition: opacity var(--dur-fast) ease;
}
.row:hover .tools,
.tools:focus-within,
.row.asking .tools {
  opacity: 1;
}
.tool {
  flex: none;
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border: 0;
  border-radius: var(--radius-sm, 6px);
  background: none;
  color: var(--ink-muted);
  cursor: pointer;
}
.tool:hover:not(:disabled) {
  background: var(--hover);
  color: var(--ink);
}
.foot {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}
.add {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 12px;
  border-radius: var(--radius-pill);
  background: none;
  color: var(--ink-muted);
  font: var(--type-ui-body);
  cursor: pointer;
}
.add {
  border: 1px dashed var(--line-strong);
}
.add:hover:not(:disabled) {
  color: var(--ink);
}
.add:disabled,
.tool:disabled {
  opacity: 0.4;
  cursor: default;
}
.fold {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}
.fold .label {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.toggle {
  align-self: flex-start;
  padding: 2px 6px 2px 2px;
  border: 0;
  border-radius: var(--radius-sm, 6px);
  background: none;
  cursor: pointer;
}
.toggle:hover {
  color: var(--ink);
  background: var(--hover);
}
.chev {
  transition: transform 0.15s;
}
.toggle[aria-expanded='true'] .chev {
  transform: rotate(90deg);
}
.ghost {
  border-style: dashed;
  background: none;
  padding-left: var(--space-3);
}
.ghost .text b,
.ghost .text .sub {
  color: var(--ink-muted);
}
.aside-row {
  border-color: transparent;
  background: var(--sheet-sunken);
  cursor: grab;
}
.aside-row .text b {
  color: var(--ink-muted);
}
@media (hover: none) {
  .tools,
  .tool.ai {
    opacity: 1;
  }
  .grip {
    opacity: 1;
  }
  .n {
    opacity: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .chev {
    transition: none;
  }
}
</style>
