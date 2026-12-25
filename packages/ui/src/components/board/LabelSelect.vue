<script setup lang="ts">
import { LABEL_COLORS, nextLabelColor, type LabelColor, type LabelDef } from '@shiro/core'
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronLeft,
  Ellipsis,
  GripVertical,
  Plus,
  Trash2,
} from 'lucide-vue-next'
import { PopoverAnchor, PopoverContent, PopoverPortal, PopoverRoot } from 'reka-ui'
import { computed, getCurrentInstance, nextTick, ref, useAttrs, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { returnFocusTo } from '../../composables/focusReturn'
import { useLabelList } from '../../composables/useLabelList'
import IconButton from '../base/IconButton.vue'
import OdometerText from '../base/OdometerText.vue'

// A scene's label, picked and managed in one place. The field at the top finds a label or creates
// one; each label has its options (rename, recolour, move, delete) behind "More", reachable by the
// right arrow; labels reorder by their handle or by Alt and an arrow. A label the scene has that the
// project does not list shows as current, with a neutral dot, and can be added to the list.
// The trigger takes the classes and scoped styles of its parent, as ShiroSelect does.
defineOptions({ inheritAttrs: false })
const props = defineProps<{
  value: string | null
  disabled?: boolean
  /** The scene panel's scene: moving to another rolls the label to the next (OdometerText). */
  roll?: string | null
}>()
const emit = defineEmits<{ change: [value: string | null] }>()
const { t } = useI18n()
const attrs = useAttrs()
const { labels, use, busy, save, taken } = useLabelList()

const scope = getCurrentInstance()?.vnode.scopeId
const triggerAttrs = computed(() => ({ ...attrs, ...(scope ? { [scope]: '' } : {}) }))

const uid = useId()
const open = ref(false)
const query = ref('')
const active = ref(0)
const announce = ref('')
const error = ref('')
const field = ref<HTMLInputElement | null>(null)
const button = ref<HTMLButtonElement | null>(null)
const list = ref<HTMLElement | null>(null)

const current = computed(() => labels.value.find((l) => l.name === props.value) ?? null)
/** The scene's label when the project does not list it (hand-edited front matter, an import). */
const stray = computed(() => (props.value && !current.value ? props.value : null))

type Option =
  | { kind: 'create'; name: string }
  | { kind: 'none' }
  | { kind: 'stray'; name: string }
  | { kind: 'adopt'; name: string }
  | { kind: 'label'; label: LabelDef; index: number }

const options = computed<Option[]>(() => {
  const q = query.value.trim()
  const lower = q.toLowerCase()
  const out: Option[] = []
  if (q && !taken(q)) out.push({ kind: 'create', name: q })
  if (!q) out.push({ kind: 'none' })
  if (stray.value && (!q || stray.value.toLowerCase().includes(lower))) {
    out.push({ kind: 'stray', name: stray.value })
    out.push({ kind: 'adopt', name: stray.value })
  }
  labels.value.forEach((label, index) => {
    if (!q || label.name.toLowerCase().includes(lower)) out.push({ kind: 'label', label, index })
  })
  return out
})
const optionId = (i: number) => `${uid}-o${i}`
const activeOption = computed(() => options.value[active.value] ?? null)

watch(query, () => (active.value = 0))
watch(open, (o) => {
  if (o) {
    query.value = ''
    editing.value = null
    error.value = ''
    // Start on the scene's label, so Enter keeps it and the arrows go from there.
    const at = options.value.findIndex((x) =>
      props.value
        ? (x.kind === 'label' && x.label.name === props.value) ||
          (x.kind === 'stray' && x.name === props.value)
        : x.kind === 'none',
    )
    active.value = Math.max(0, at)
  }
})
watch(active, async () => {
  await nextTick()
  list.value
    ?.querySelector(`#${CSS.escape(optionId(active.value))}`)
    ?.scrollIntoView({ block: 'nearest' })
})

/** A click on an option keeps focus in the field; the handle still starts a drag. */
function keepFocus(e: MouseEvent) {
  if (!(e.target as Element).closest('.grip')) e.preventDefault()
}

function pick(name: string | null) {
  open.value = false
  if (name !== props.value) emit('change', name)
}

async function choose(o: Option | null) {
  if (!o || busy.value) return
  if (o.kind === 'none') pick(null)
  else if (o.kind === 'label') pick(o.label.name)
  else if (o.kind === 'stray') open.value = false
  else if (o.kind === 'adopt') {
    if (await save([...labels.value, { name: o.name, color: nextLabelColor(labels.value.length) }]))
      announce.value = t('labelMenu.added', { name: o.name })
    else error.value = t('values.failed')
  } else {
    const name = o.name.trim()
    const next = [...labels.value, { name, color: nextLabelColor(labels.value.length) }]
    if (!(await save(next))) {
      error.value = t('values.failed')
      return
    }
    announce.value = t('labelMenu.created', { name })
    pick(name)
  }
}

function onKey(e: KeyboardEvent) {
  const n = options.value.length
  const o = activeOption.value
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault()
    if (e.altKey) {
      if (o?.kind === 'label' && !query.value.trim())
        void move(o.index, e.key === 'ArrowUp' ? -1 : 1)
      return
    }
    if (n) active.value = (active.value + (e.key === 'ArrowDown' ? 1 : n - 1)) % n
  } else if (e.key === 'Enter') {
    e.preventDefault()
    void choose(o)
  } else if (e.key === 'ArrowRight' && o?.kind === 'label') {
    const input = e.target as HTMLInputElement
    if (input.selectionStart === input.value.length) {
      e.preventDefault()
      void edit(o.label.name)
    }
  }
}

// ---------------------------------------------------------------- one label's options

const editing = ref<string | null>(null)
const draft = ref('')
const confirming = ref(false)
const edited = computed(() => labels.value.find((l) => l.name === editing.value) ?? null)
const editedIndex = computed(() => labels.value.findIndex((l) => l.name === editing.value))
const editedUse = computed(() => (editing.value ? (use.value.get(editing.value) ?? 0) : 0))
const editPanel = ref<HTMLElement | null>(null)

async function edit(name: string) {
  editing.value = name
  draft.value = name
  confirming.value = false
  error.value = ''
  await nextTick()
  editPanel.value?.querySelector<HTMLInputElement>('input')?.focus()
}

async function back() {
  const name = editing.value
  editing.value = null
  error.value = ''
  query.value = ''
  await nextTick()
  const at = options.value.findIndex((x) => x.kind === 'label' && x.label.name === name)
  if (at >= 0) active.value = at
  field.value?.focus()
}

async function rename() {
  const from = editing.value
  const to = draft.value.trim()
  if (!from || to === from) return
  if (!to || taken(to, from)) {
    error.value = to ? t('values.taken', { name: to }) : t('values.empty')
    return
  }
  const next = labels.value.map((l) => (l.name === from ? { ...l, name: to } : l))
  if (await save(next, { [from]: to })) {
    editing.value = to
    error.value = ''
    announce.value = t('labelMenu.renamed', { from, to })
  } else error.value = t('values.failed')
}

async function recolour(color: LabelColor) {
  const name = editing.value
  if (!name) return
  const ok = await save(labels.value.map((l) => (l.name === name ? { ...l, color } : l)))
  if (ok) announce.value = t('values.colour', { name, colour: t(`values.colours.${color}`) })
}

/** Arrow keys walk the swatches, as in any radio group. */
function swatchKey(e: KeyboardEvent, i: number) {
  const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
  if (!by) return
  e.preventDefault()
  const j = (i + by + LABEL_COLORS.length) % LABEL_COLORS.length
  void recolour(LABEL_COLORS[j]!)
  void nextTick(() => editPanel.value?.querySelectorAll<HTMLElement>('[role="radio"]')[j]?.focus())
}

async function move(i: number, by: -1 | 1) {
  const j = i + by
  if (j < 0 || j >= labels.value.length) return
  const name = labels.value[i]!.name
  const next = [...labels.value]
  ;[next[i], next[j]] = [next[j]!, next[i]!]
  if (!(await save(next))) return
  announce.value = t('values.moved', { name, n: j + 1 })
  if (!editing.value) {
    await nextTick()
    const at = options.value.findIndex((x) => x.kind === 'label' && x.label.name === name)
    if (at >= 0) active.value = at
  }
}

async function remove() {
  const name = editing.value
  if (!name) return
  if (editedUse.value && !confirming.value) {
    confirming.value = true
    await nextTick()
    editPanel.value?.querySelector<HTMLElement>('[data-confirm]')?.focus()
    return
  }
  const ok = await save(
    labels.value.filter((l) => l.name !== name),
    { [name]: null },
  )
  if (!ok) {
    error.value = t('values.failed')
    return
  }
  announce.value = t('values.deleted', { name })
  confirming.value = false
  await back()
}

function onEscape(e: KeyboardEvent) {
  if (!editing.value) return
  e.preventDefault()
  if (confirming.value) {
    confirming.value = false
    void nextTick(() =>
      editPanel.value?.querySelector<HTMLElement>('[data-action="delete"]')?.focus(),
    )
  } else void back()
}

// ---------------------------------------------------------------- dragging a label by its handle

const dragging = ref<number | null>(null)
const over = ref<number | null>(null)
function dragStart(e: DragEvent, index: number) {
  dragging.value = index
  e.dataTransfer?.setData('text/plain', labels.value[index]!.name)
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
}
function dragOver(e: DragEvent, index: number) {
  if (dragging.value === null) return
  e.preventDefault()
  over.value = index
}
async function drop(index: number) {
  const from = dragging.value
  dragging.value = null
  over.value = null
  if (from === null || from === index) return
  const next = [...labels.value]
  const [moved] = next.splice(from, 1)
  next.splice(index, 0, moved!)
  if (await save(next)) announce.value = t('values.moved', { name: moved!.name, n: index + 1 })
}
function dragEnd() {
  dragging.value = null
  over.value = null
}

const tone = computed(() =>
  current.value ? { '--tone': `var(--label-${current.value.color})` } : undefined,
)
</script>

<template>
  <PopoverRoot v-model:open="open">
    <!-- An anchor and a plain button, not PopoverTrigger: Reka gives its trigger its own id, which
         would break the row's <label for>. -->
    <PopoverAnchor as-child>
      <button
        ref="button"
        type="button"
        v-bind="triggerAttrs"
        :class="['shiro-select', 'label-select', attrs.class]"
        :style="tone"
        :disabled="disabled"
        aria-haspopup="dialog"
        :aria-expanded="open"
        :data-state="open ? 'open' : 'closed'"
        :data-value="value ?? ''"
        :data-stray="stray ? '' : undefined"
        @click="open = !open"
      >
        <span class="shiro-select-value">
          <span class="shiro-select-text"
            ><OdometerText
              v-if="roll !== undefined"
              :text="value ?? t('scene.noLabel')"
              :scope="roll"
            /><template v-else>{{ value ?? t('scene.noLabel') }}</template></span
          >
        </span>
        <ChevronDown
          class="shiro-select-chevron"
          :size="14"
          :stroke-width="1.8"
          aria-hidden="true"
        />
      </button>
    </PopoverAnchor>
    <PopoverPortal>
      <PopoverContent
        class="shiro-menu label-menu"
        align="end"
        :side-offset="6"
        :aria-label="t('scene.label')"
        data-testid="label-menu"
        @open-auto-focus.prevent="field?.focus()"
        @close-auto-focus="(e: Event) => returnFocusTo(e, button)"
        @interact-outside="(e) => button?.contains(e.target as Node) && e.preventDefault()"
        @escape-key-down="onEscape"
      >
        <template v-if="!editing">
          <input
            ref="field"
            v-model="query"
            class="shiro-input find"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded="true"
            :aria-controls="`${uid}-list`"
            :aria-activedescendant="activeOption ? optionId(active) : undefined"
            :aria-describedby="`${uid}-keys`"
            :aria-label="t('labelMenu.find')"
            :placeholder="t('labelMenu.find')"
            :disabled="busy"
            @keydown="onKey"
          />
          <p v-if="!labels.length && !query.trim()" class="empty">{{ t('labelMenu.empty') }}</p>
          <ul
            :id="`${uid}-list`"
            ref="list"
            role="listbox"
            class="options"
            :aria-label="t('values.labels')"
          >
            <li
              v-for="(o, i) in options"
              :id="optionId(i)"
              :key="o.kind === 'label' ? `l:${o.label.name}` : `${o.kind}`"
              role="option"
              class="option"
              :class="{
                active: i === active,
                over: o.kind === 'label' && over === o.index && dragging !== o.index,
              }"
              :aria-selected="
                (o.kind === 'label' && o.label.name === value) ||
                (o.kind === 'stray' && o.name === value) ||
                (o.kind === 'none' && !value)
              "
              :data-option="o.kind === 'label' ? o.label.name : o.kind"
              @mousedown="keepFocus"
              @mousemove="active = i"
              @click="choose(o)"
              @dragover="o.kind === 'label' && dragOver($event, o.index)"
              @drop.prevent="o.kind === 'label' && drop(o.index)"
            >
              <template v-if="o.kind === 'label'">
                <span
                  class="grip"
                  draggable="true"
                  aria-hidden="true"
                  :title="t('labelMenu.drag')"
                  @dragstart="dragStart($event, o.index)"
                  @dragend="dragEnd"
                  ><GripVertical :size="14" :stroke-width="1.8"
                /></span>
                <span class="dot" :style="{ background: `var(--label-${o.label.color})` }" />
                <span class="name">{{ o.label.name }}</span>
                <Check
                  v-if="o.label.name === value"
                  class="tick"
                  :size="14"
                  :stroke-width="1.8"
                  aria-hidden="true"
                />
                <button
                  type="button"
                  class="more"
                  tabindex="-1"
                  :aria-label="t('labelMenu.more', { name: o.label.name })"
                  :title="t('labelMenu.more', { name: o.label.name })"
                  @click.stop="edit(o.label.name)"
                >
                  <Ellipsis :size="16" :stroke-width="1.8" aria-hidden="true" />
                </button>
              </template>
              <template v-else-if="o.kind === 'create'">
                <Plus class="lead" :size="14" :stroke-width="1.8" aria-hidden="true" />
                <span class="name">{{ t('labelMenu.create', { name: o.name }) }}</span>
              </template>
              <template v-else-if="o.kind === 'none'">
                <span class="dot hollow" />
                <span class="name">{{ t('scene.noLabel') }}</span>
                <Check
                  v-if="!value"
                  class="tick"
                  :size="14"
                  :stroke-width="1.8"
                  aria-hidden="true"
                />
              </template>
              <template v-else-if="o.kind === 'stray'">
                <span class="dot neutral" />
                <span class="name"
                  >{{ o.name }}<span class="meta">{{ t('labelMenu.notListed') }}</span></span
                >
                <Check class="tick" :size="14" :stroke-width="1.8" aria-hidden="true" />
              </template>
              <template v-else>
                <Plus class="lead" :size="14" :stroke-width="1.8" aria-hidden="true" />
                <span class="name">{{ t('labelMenu.adopt', { name: o.name }) }}</span>
              </template>
            </li>
          </ul>
          <p :id="`${uid}-keys`" class="sr-only">{{ t('labelMenu.keys') }}</p>
        </template>

        <div
          v-else-if="edited"
          ref="editPanel"
          class="edit"
          role="group"
          :aria-label="t('labelMenu.options', { name: edited.name })"
        >
          <div class="head">
            <IconButton :label="t('labelMenu.back')" :size="28" @click="back">
              <ChevronLeft :size="16" :stroke-width="1.8" aria-hidden="true" />
            </IconButton>
            <span class="dot" :style="{ background: `var(--label-${edited.color})` }" />
            <span class="title">{{ edited.name }}</span>
          </div>
          <form @submit.prevent="rename">
            <input
              v-model="draft"
              class="shiro-input rename"
              :aria-label="t('values.rename', { name: edited.name })"
              :disabled="busy"
              @blur="rename"
            />
          </form>
          <div class="swatches" role="radiogroup" :aria-label="t('labelMenu.colour')">
            <button
              v-for="(c, i) in LABEL_COLORS"
              :key="c"
              type="button"
              role="radio"
              class="swatch"
              :aria-checked="edited.color === c"
              :aria-label="t(`values.colours.${c}`)"
              :title="t(`values.colours.${c}`)"
              :tabindex="edited.color === c ? 0 : -1"
              :disabled="busy"
              @click="recolour(c)"
              @keydown="swatchKey($event, i)"
            >
              <span class="dot" :style="{ background: `var(--label-${c})` }" />
            </button>
          </div>
          <div class="shiro-menu-sep" />
          <button
            type="button"
            class="shiro-menu-item with-icon"
            :disabled="editedIndex <= 0 || busy"
            @click="move(editedIndex, -1)"
          >
            <ArrowUp :size="16" :stroke-width="1.8" aria-hidden="true" />{{ t('labelMenu.moveUp') }}
          </button>
          <button
            type="button"
            class="shiro-menu-item with-icon"
            :disabled="editedIndex >= labels.length - 1 || busy"
            @click="move(editedIndex, 1)"
          >
            <ArrowDown :size="16" :stroke-width="1.8" aria-hidden="true" />{{
              t('labelMenu.moveDown')
            }}
          </button>
          <button
            v-if="!confirming"
            type="button"
            class="shiro-menu-item with-icon danger"
            data-action="delete"
            :disabled="busy"
            @click="remove"
          >
            <Trash2 :size="16" :stroke-width="1.8" aria-hidden="true" />{{ t('labelMenu.delete') }}
          </button>
          <div v-else class="confirm" role="alertdialog" :aria-labelledby="`${uid}-used`">
            <p :id="`${uid}-used`">
              {{ t('labelMenu.used', { count: editedUse }, editedUse) }}
            </p>
            <div class="actions">
              <button type="button" class="shiro-button small" @click="confirming = false">
                {{ t('scene.cancel') }}
              </button>
              <button
                type="button"
                class="shiro-button small primary"
                data-confirm
                :disabled="busy"
                @click="remove"
              >
                {{ t('values.delete') }}
              </button>
            </div>
          </div>
        </div>
        <p v-if="error" class="err" role="alert">{{ error }}</p>
        <div class="sr-only" aria-live="polite">{{ announce }}</div>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>

<style scoped>
.label-menu {
  width: 280px;
  max-width: calc(100 * var(--vw) - 32px);
}
.find,
.rename {
  width: 100%;
  height: 32px;
}
.empty {
  margin: var(--space-2) 4px 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.options {
  margin: 6px 0 0;
  padding: 0;
  list-style: none;
}
.option {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 32px;
  padding: 0 4px 0 6px;
  border-radius: var(--radius-sm);
  font: var(--type-ui-body);
  color: var(--ink);
  cursor: pointer;
  user-select: none;
}
.option.active {
  background: var(--hover);
}
.option[aria-selected='true'] {
  font-weight: 500;
}
.option.over {
  box-shadow: inset 0 2px 0 var(--line-strong);
}
.name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.meta {
  margin-left: 8px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.grip {
  display: inline-flex;
  margin-left: -2px;
  color: var(--ink-faint);
  cursor: grab;
  opacity: 0;
}
.lead {
  flex: none;
  margin: 0 3px 0 16px;
  color: var(--ink-muted);
}
.dot {
  width: 8px;
  height: 8px;
  flex: none;
  border-radius: 50%;
}
.dot.neutral {
  margin-left: 16px;
  background: var(--ink-faint);
}
.dot.hollow {
  margin-left: 16px;
  box-shadow: inset 0 0 0 1.5px var(--ink-faint);
}
.tick {
  flex: none;
  color: var(--ink-muted);
}
.more {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  flex: none;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink-muted);
  cursor: pointer;
  opacity: 0;
}
/* Shown under the pointer and on the label the arrows are on, so a keyboard sees it too. */
.option:hover :is(.more, .grip),
.option.active :is(.more, .grip) {
  opacity: 1;
}
.more:hover {
  background: var(--hover);
  color: var(--ink);
}
.option.active .more:hover {
  background: color-mix(in srgb, var(--ink) 8%, transparent);
}
.edit {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  font: var(--type-ui-body-strong);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.swatches {
  display: flex;
  gap: 4px;
  padding: 2px 0;
}
.swatch {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  cursor: pointer;
}
.swatch:hover {
  background: var(--hover);
}
.swatch .dot {
  width: 14px;
  height: 14px;
}
.swatch[aria-checked='true'] .dot {
  box-shadow:
    0 0 0 2px var(--lift),
    0 0 0 3.5px var(--ink);
}
.edit .shiro-menu-item {
  width: 100%;
}
.edit .shiro-menu-item:disabled {
  color: var(--ink-faint);
  cursor: default;
}
.edit .shiro-menu-item:disabled:hover {
  background: transparent;
}
.danger.shiro-menu-item {
  color: var(--danger);
}
.danger.shiro-menu-item > svg {
  color: var(--danger);
}
.confirm {
  padding: 6px 10px 4px;
}
.confirm p {
  margin: 0 0 var(--space-2);
  font: var(--type-ui-body);
}
.actions {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
}
.err {
  margin: 6px 4px 0;
  font: var(--type-ui-meta);
  color: var(--danger);
}
</style>
