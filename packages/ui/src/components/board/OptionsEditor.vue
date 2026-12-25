<script setup lang="ts">
import { LABEL_COLORS, type LabelColor, type ValueMoves } from '@shiro/core'
import { GripVertical, MoreHorizontal, Plus, Trash2 } from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed, nextTick, ref, useId, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import ConfirmDialog from '../base/ConfirmDialog.vue'
import ShiroSelect from '../base/ShiroSelect.vue'

// A property's options, in Fields (docs/fields): one row each with its grip, its colour, its
// name and how many files use it, and a menu to delete it. Drag a row by its grip (or Alt+Up and
// Alt+Down) to reorder; click the dot for a colour, the name to rename. Deleting one some files use
// asks where they go. `colours`: `always` (labels, keywords), `optional` (the book's own choices,
// none at first), `none` (statuses, which are a sequence).
export interface OptionRow {
  name: string
  color?: LabelColor
}
const props = withDefaults(
  defineProps<{
    rows: OptionRow[]
    /** How many files use each option. */
    counts: Map<string, number>
    colours: 'always' | 'optional' | 'none'
    /** Whose options, for labels: "Outcome", "Status". */
    of: string
    /** At least this many stay (statuses keep one). */
    minimum?: number
    busy?: boolean
    /** Saves the whole list; files using an option in `moved` follow it. */
    save: (next: OptionRow[], moved: ValueMoves) => Promise<boolean>
  }>(),
  { minimum: 0, busy: false },
)
const { t, n } = useI18n()
const uid = useId()
const list = useTemplateRef<HTMLElement>('list')
const error = ref('')
const announce = ref('')

const taken = (name: string, except?: number) =>
  props.rows.some((r, i) => i !== except && r.name.toLowerCase() === name.toLowerCase())

async function rename(i: number, e: Event) {
  const input = e.target as HTMLInputElement
  const from = props.rows[i]!.name
  const to = input.value.trim()
  if (to === from) return
  if (!to || taken(to, i)) {
    error.value = to ? t('values.taken', { name: to }) : t('values.empty')
    input.value = from
    return
  }
  error.value = ''
  const next = props.rows.map((r, j) => (j === i ? { ...r, name: to } : r))
  if (!(await props.save(next, { [from]: to }))) input.value = from
}

function recolour(i: number, color: LabelColor | '') {
  void props.save(
    props.rows.map((r, j) => {
      if (j !== i) return r
      const { color: _c, ...rest } = r
      void _c
      return color ? { ...rest, color } : rest
    }),
    {},
  )
}

async function moveTo(from: number, to: number) {
  if (to < 0 || to >= props.rows.length || to === from) return
  const next = [...props.rows]
  const [r] = next.splice(from, 1)
  next.splice(to, 0, r!)
  if (!(await props.save(next, {}))) return
  announce.value = t('values.moved', { name: r!.name, n: to + 1 })
  await nextTick()
  list.value?.querySelectorAll<HTMLElement>('li .grip')[to]?.focus()
}
function onKey(e: KeyboardEvent, i: number) {
  if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return
  e.preventDefault()
  void moveTo(i, e.key === 'ArrowUp' ? i - 1 : i + 1)
}
const dragging = ref<number | null>(null)
const over = ref<number | null>(null)
function dragStart(e: DragEvent, i: number) {
  dragging.value = i
  e.dataTransfer?.setData('text/plain', props.rows[i]!.name)
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
}
function dragOver(e: DragEvent, i: number) {
  if (dragging.value === null) return
  e.preventDefault()
  over.value = i
}
async function drop(i: number) {
  const from = dragging.value
  dragging.value = null
  over.value = null
  if (from !== null) await moveTo(from, i)
}

const adding = ref('')
async function add() {
  const name = adding.value.trim()
  if (!name) return
  if (taken(name)) {
    error.value = t('values.taken', { name })
    return
  }
  error.value = ''
  const row: OptionRow =
    props.colours === 'always'
      ? { name, color: LABEL_COLORS[props.rows.length % LABEL_COLORS.length]! }
      : { name }
  if (await props.save([...props.rows, row], {})) adding.value = ''
}

// Deleting an option some files use asks where they go: another option, or none.
const deleting = ref<{ name: string; n: number } | null>(null)
const target = ref('')
const others = computed(() => props.rows.filter((r) => r.name !== deleting.value?.name))
const deleteOpen = computed({
  get: () => !!deleting.value,
  set: (o) => {
    if (!o) deleting.value = null
  },
})
function askDelete(i: number) {
  const name = props.rows[i]!.name
  const count = props.counts.get(name) ?? 0
  if (!count) {
    void props
      .save(
        props.rows.filter((_, j) => j !== i),
        { [name]: null },
      )
      .then((ok) => ok && (announce.value = t('values.deleted', { name })))
    return
  }
  target.value = props.minimum ? (props.rows[i - 1] ?? props.rows[i + 1])!.name : ''
  deleting.value = { name, n: count }
}
async function confirmDelete() {
  const d = deleting.value
  if (!d) return
  if (
    await props.save(
      props.rows.filter((r) => r.name !== d.name),
      { [d.name]: target.value || null },
    )
  )
    deleting.value = null
}
</script>

<template>
  <div class="options" :aria-label="t('fields.optionsOf', { name: of })" role="group">
    <ol ref="list" class="rows" data-testid="property-options">
      <li
        v-for="(r, i) in rows"
        :key="r.name"
        :class="{ over: over === i, dragging: dragging === i }"
        :data-option="r.name"
        @dragover="dragOver($event, i)"
        @drop.prevent="drop(i)"
      >
        <button
          type="button"
          class="grip"
          draggable="true"
          :aria-label="t('fields.optionMove', { name: r.name })"
          :title="t('fields.drag')"
          :disabled="busy"
          @dragstart="dragStart($event, i)"
          @dragend="dragging = over = null"
          @keydown="onKey($event, i)"
        >
          <GripVertical :size="14" :stroke-width="1.8" aria-hidden="true" />
        </button>
        <DropdownMenuRoot v-if="colours !== 'none'">
          <DropdownMenuTrigger
            class="swatch"
            :class="{ plain: !r.color }"
            :aria-label="
              r.color
                ? t('values.colour', { name: r.name, colour: t(`values.colours.${r.color}`) })
                : t('fields.noColourOf', { name: r.name })
            "
            :disabled="busy"
          >
            <span
              class="dot"
              :style="r.color ? { background: `var(--label-${r.color})` } : undefined"
            />
          </DropdownMenuTrigger>
          <DropdownMenuPortal>
            <DropdownMenuContent
              class="shiro-menu"
              style="z-index: 52"
              align="start"
              :side-offset="4"
            >
              <DropdownMenuRadioGroup
                :model-value="r.color ?? ''"
                @update:model-value="(c) => recolour(i, c as LabelColor | '')"
              >
                <DropdownMenuRadioItem
                  v-if="colours === 'optional'"
                  value=""
                  class="shiro-menu-item"
                >
                  <span class="colour"><span class="dot plain" />{{ t('fields.noColour') }}</span>
                </DropdownMenuRadioItem>
                <DropdownMenuRadioItem
                  v-for="c in LABEL_COLORS"
                  :key="c"
                  :value="c"
                  class="shiro-menu-item"
                >
                  <span class="colour">
                    <span class="dot" :style="{ background: `var(--label-${c})` }" />
                    {{ t(`values.colours.${c}`) }}
                  </span>
                </DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenuPortal>
        </DropdownMenuRoot>
        <span v-else class="step mono-count" aria-hidden="true">{{ i + 1 }}</span>
        <input
          class="name"
          :value="r.name"
          :aria-label="t('values.rename', { name: r.name })"
          :disabled="busy"
          @change="rename(i, $event)"
          @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
        />
        <span
          class="count"
          :title="t('fields.optionUse', { n: counts.get(r.name) ?? 0 }, counts.get(r.name) ?? 0)"
          >{{ n(counts.get(r.name) ?? 0, 'count') }}</span
        >
        <DropdownMenuRoot>
          <DropdownMenuTrigger
            class="more"
            :aria-label="t('fields.optionMenu', { name: r.name })"
            :disabled="busy"
          >
            <MoreHorizontal :size="16" :stroke-width="1.8" aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuPortal>
            <DropdownMenuContent class="shiro-menu" style="z-index: 52" align="end">
              <DropdownMenuItem
                class="shiro-menu-item"
                :disabled="i === 0"
                @select="moveTo(i, i - 1)"
                >{{ t('fields.optionUp') }}</DropdownMenuItem
              >
              <DropdownMenuItem
                class="shiro-menu-item"
                :disabled="i === rows.length - 1"
                @select="moveTo(i, i + 1)"
                >{{ t('fields.optionDown') }}</DropdownMenuItem
              >
              <DropdownMenuSeparator class="shiro-menu-sep" />
              <DropdownMenuItem
                class="shiro-menu-item danger"
                :disabled="rows.length <= minimum"
                @select="askDelete(i)"
              >
                <Trash2 :size="14" :stroke-width="1.8" aria-hidden="true" />{{
                  t('values.remove', { name: r.name })
                }}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenuPortal>
        </DropdownMenuRoot>
      </li>
    </ol>
    <form class="add" @submit.prevent="add">
      <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />
      <input
        :id="`${uid}-add`"
        v-model="adding"
        class="name"
        :aria-label="t('fields.newChoice', { name: of })"
        :placeholder="t('fields.addChoice')"
        :disabled="busy"
      />
    </form>
    <p v-if="error" class="err" role="alert">{{ error }}</p>
    <div class="sr-only" aria-live="polite">{{ announce }}</div>

    <ConfirmDialog
      v-model:open="deleteOpen"
      :title="t('values.deleteTitle', { name: deleting?.name ?? '' })"
      :message="
        t(
          'fields.optionDeleteText',
          { n: deleting?.n ?? 0, name: deleting?.name ?? '' },
          deleting?.n ?? 0,
        )
      "
      :action="t('values.delete')"
      danger
      stay
      :busy="busy"
      :error="error"
      @confirm="confirmDelete"
    >
      <label class="shiro-field move-to">
        {{ t('values.moveTo') }}
        <ShiroSelect v-model="target" name="target">
          <option v-if="!minimum" value="">{{ t('fields.noOption') }}</option>
          <option v-for="o in others" :key="o.name" :value="o.name">{{ o.name }}</option>
        </ShiroSelect>
      </label>
    </ConfirmDialog>
  </div>
</template>

<style scoped>
.options {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.rows {
  display: flex;
  flex-direction: column;
  gap: 1px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.rows li,
.add {
  display: flex;
  align-items: center;
  gap: 4px;
  min-height: 32px;
  padding: 0 4px 0 0;
  border-radius: var(--radius-sm);
}
.rows li:hover,
.rows li:focus-within {
  background: var(--hover);
}
.rows li.over {
  box-shadow: inset 0 2px 0 var(--focus);
}
.rows li.dragging {
  opacity: 0.5;
}
.grip,
.swatch,
.more,
.step {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 24px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  color: var(--ink-faint);
}
.grip {
  cursor: grab;
  opacity: 0;
}
.rows li:hover .grip,
.grip:focus-visible {
  opacity: 1;
}
.swatch:hover,
.swatch[data-state='open'],
.more:hover,
.more[data-state='open'] {
  background: var(--hover-strong, var(--hover));
  color: var(--ink);
}
.more {
  opacity: 0;
}
.rows li:hover .more,
.more:focus-visible,
.more[data-state='open'] {
  opacity: 1;
}
.dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  flex: none;
}
.dot.plain,
.swatch.plain .dot {
  box-shadow: inset 0 0 0 1.5px var(--line-strong);
}
.colour {
  display: inline-flex;
  align-items: center;
  gap: 10px;
}
.step {
  font: var(--type-ui-meta);
}
.name {
  flex: 1;
  min-width: 0;
  height: 28px;
  padding: 0 6px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  font: var(--type-ui-body);
  color: var(--ink);
}
.name:focus-visible {
  outline: none;
  background: var(--sheet);
  box-shadow: 0 0 0 1px var(--focus);
}
.count {
  flex: none;
  min-width: 24px;
  text-align: right;
  font: var(--type-ui-meta);
  font-variant-numeric: tabular-nums;
  color: var(--ink-faint);
}
.add {
  padding-left: 28px;
  color: var(--ink-faint);
}
.add .name::placeholder {
  color: var(--ink-faint);
}
.err {
  margin: var(--space-2) 0 0;
  font: var(--type-ui-meta);
  color: var(--danger);
}
.move-to {
  margin: var(--space-4) 0 0;
}
</style>
