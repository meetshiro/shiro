<script setup lang="ts">
import { ACCENTS } from '@shiro/core'
import type { Entry, EntryKind } from '@shiro/core'
import { Plus, X } from 'lucide-vue-next'
import { computed, nextTick, ref, toRef, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWorkspaceStore } from '../../stores/workspace'
import { KIND_ICONS } from '../world/kindIcons'
import { useSceneKnowledge } from '../../composables/useSceneKnowledge'
import KnowsPopover from './KnowsPopover.vue'

// Names from World (or Research) for a scene's point of view, cast, mentions and place: chosen
// ones show as tags, the field below filters the entries of the right kinds as it is typed, and a
// name World does not have yet can be created there. A name typed by hand in front matter, with no
// entry, still shows, as a quiet tag that offers to create its entry. The list always ends on
// "New character" (or place…): chosen with nothing typed, it asks for the name and creates the
// entry on Enter. Fully usable from the
// keyboard: arrows move in the list, Enter adds, Backspace on an empty field removes the last tag.
// Nothing in the list is highlighted until a name is typed or an arrow is pressed, so Enter with
// nothing highlighted and nothing typed leaves the field, as Escape always does.
const props = defineProps<{
  /** Given to the text field, so the row's label names it. */
  id: string
  /** The names chosen, without their [[ ]]. */
  modelValue: string[]
  /** The kinds of entry offered, the first being the one a new name creates. */
  kinds: EntryKind[]
  /** One name at most: choosing another replaces it. */
  single?: boolean
  /** Names chosen elsewhere that this list leaves out (the point of view, for the cast). */
  exclude?: string[]
  readOnly?: boolean
  placeholder?: string
  /** The scene these people are in: each name opens what they know as of it. */
  scene?: string | null
}>()
const emit = defineEmits<{ 'update:modelValue': [names: string[]] }>()
const { t } = useI18n()
const workspace = useWorkspaceStore()
const uid = useId()
const knowledge = useSceneKnowledge(toRef(() => props.scene ?? null))
const personOf = (name: string) => (props.scene ? knowledge.of(name) : null)

const query = ref('')
const open = ref(false)
/** The highlighted option, or -1 for none. */
const active = ref(-1)
/** "New character" was chosen with nothing typed: the field now asks for the new name. */
const naming = ref(false)
const input = ref<HTMLInputElement>()

/** The first kind the picker takes. */
const createKind = computed<EntryKind>(() => {
  const first = props.kinds[0]!
  return first
})
const entries = computed<Entry[]>(() => {
  void workspace.worldVersion
  const w = workspace.world
  if (!w) return []
  return props.kinds.flatMap((k) => w.list(k))
})
const entryOf = (name: string) => {
  void workspace.worldVersion
  return workspace.world?.find(name) ?? null
}
const fold = (s: string) => s.normalize('NFD').replace(ACCENTS, '').toLowerCase().trim()

interface Option {
  key: string
  name: string
  kind: EntryKind
  create?: boolean
  /** The "New character" row, which asks for a name. */
  blank?: boolean
}
const options = computed<Option[]>(() => {
  const q = fold(query.value)
  const taken = new Set([...props.modelValue, ...(props.exclude ?? [])].map(fold))
  const typed = query.value.trim()
  const exists = typed && (entryOf(typed) || taken.has(fold(typed)))
  const create: Option | null = !workspace.world
    ? null
    : typed
      ? exists
        ? null
        : { key: '+new', name: typed, kind: createKind.value, create: true }
      : naming.value
        ? null
        : { key: '+blank', name: '', kind: createKind.value, create: true, blank: true }
  // While a new name is asked for, the list only offers to create it.
  if (naming.value) return create ? [create] : []
  const found = entries.value
    .filter((e) => !taken.has(fold(e.name)))
    .map((e) => {
      const names = [e.name, ...e.aliases].map(fold)
      const rank = !q
        ? 1
        : names.some((n) => n.startsWith(q))
          ? 0
          : names.some((n) => n.includes(q))
            ? 1
            : -1
      return { e, rank }
    })
    .filter((x) => x.rank >= 0)
    .sort((a, b) => a.rank - b.rank)
    .map(({ e }): Option => ({ key: e.id, name: e.name, kind: e.kind }))
  if (create) found.push(create)
  return found
})
const optionId = (i: number) => `${uid}-opt-${i}`

function set(names: string[]) {
  emit('update:modelValue', names)
}
async function choose(o: Option) {
  if (o.blank) {
    naming.value = true
    open.value = true
    active.value = -1
    await nextTick()
    input.value?.focus()
    return
  }
  let name = o.name
  if (o.create) {
    const w = workspace.world
    if (!w) return
    name = (await w.create(o.kind, name)).name
    workspace.touchWorld()
  }
  set(props.single ? [name] : [...props.modelValue, name])
  query.value = ''
  active.value = -1
  naming.value = false
  if (props.single) open.value = false
  await nextTick()
  input.value?.focus()
}
/** Enter with nothing in the list (no World): the name is kept as typed. */
function keepTyped() {
  const typed = query.value.trim()
  if (!typed || props.modelValue.some((n) => fold(n) === fold(typed))) return
  set(props.single ? [typed] : [...props.modelValue, typed])
  query.value = ''
}
function remove(name: string) {
  set(props.modelValue.filter((n) => n !== name))
  void nextTick(() => input.value?.focus())
}
async function createFor(name: string) {
  const w = workspace.world
  if (!w || entryOf(name)) return
  await w.create(createKind.value, name)
  workspace.touchWorld()
}

function onKey(e: KeyboardEvent) {
  const n = options.value.length
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault()
    if (!open.value) open.value = true
    else if (n) {
      const down = e.key === 'ArrowDown'
      active.value = active.value < 0 ? (down ? 0 : n - 1) : (active.value + (down ? 1 : n - 1)) % n
    }
  } else if (e.key === 'Enter') {
    if (e.isComposing) return
    e.preventDefault()
    const o = open.value ? options.value[active.value] : undefined
    if (o) void choose(o)
    else if (query.value.trim()) keepTyped()
    // While a new name is asked for, Enter waits for it rather than dropping the question.
    else if (!naming.value) input.value?.blur()
  } else if (e.key === 'Escape') {
    // Leaving the field closes the list and forgets what was typed (onBlur).
    e.stopPropagation()
    input.value?.blur()
  } else if (e.key === 'Backspace' && !query.value && props.modelValue.length) {
    remove(props.modelValue[props.modelValue.length - 1]!)
  } else if (e.key === 'Tab') {
    open.value = false
  }
}
function onInput() {
  open.value = true
  // A name typed highlights its best match, so Enter adds it; an emptied field highlights nothing.
  active.value = query.value.trim() || naming.value ? 0 : -1
}
function onBlur() {
  // A choice in the list is made on mousedown, before this; a name typed and left stays typed.
  open.value = false
  naming.value = false
  query.value = ''
  active.value = -1
}
const emptyHint = computed(() => {
  if (!workspace.world) return t('scene.picker.typed')
  if (naming.value) return t('scene.picker.naming')
  if (!entries.value.length) return t('scene.picker.none')
  return query.value.trim() ? t('scene.picker.noMatch') : t('scene.picker.allChosen')
})
const fieldPlaceholder = computed(() =>
  naming.value
    ? t('scene.picker.namePlaceholder', { name: t(`world.newName.${createKind.value}`) })
    : props.modelValue.length
      ? ''
      : (props.placeholder ?? t('scene.empty')),
)
/** A line under the list when it has no name to offer and nothing typed to create. */
const showHint = computed(() => !workspace.world || !options.value.some((o) => !o.blank))
const showField = computed(() => !props.readOnly && (!props.single || !props.modelValue.length))
</script>

<template>
  <div
    class="picker"
    :class="{ single, 'read-only': readOnly }"
    :data-testid="`picker-${id.split('-').pop()}`"
    @click.self="input?.focus()"
  >
    <span
      v-for="name in modelValue"
      :key="name"
      class="tag"
      :class="{ loose: !entryOf(name) }"
      :title="entryOf(name) ? undefined : t('scene.picker.noEntry')"
    >
      <component
        :is="KIND_ICONS[entryOf(name)?.kind ?? createKind]"
        class="tag-ico"
        :size="14"
        :stroke-width="1.8"
        aria-hidden="true"
      />
      <span class="tag-name"
        ><KnowsPopover
          v-if="personOf(name)"
          :name="name"
          :person="personOf(name)!"
          :stance="knowledge.stance"
        /><template v-else>{{ name }}</template></span
      >
      <span v-if="!readOnly" class="tag-actions">
        <button
          v-if="!readOnly && !entryOf(name) && workspace.world"
          type="button"
          class="tag-btn tap-tall"
          :aria-label="t('scene.picker.createFor', { name })"
          :title="t('scene.picker.createFor', { name })"
          @click="createFor(name)"
        >
          <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />
        </button>
        <button
          v-if="!readOnly"
          type="button"
          class="tag-btn tap-tall"
          :aria-label="t('scene.removeKeyword', { name })"
          @click="remove(name)"
        >
          <X :size="14" :stroke-width="1.8" aria-hidden="true" />
        </button>
      </span>
    </span>
    <span v-if="readOnly && !modelValue.length" class="none">{{ t('scene.empty') }}</span>
    <span v-if="showField" class="field">
      <input
        :id="id"
        ref="input"
        v-model="query"
        class="picker-input"
        role="combobox"
        autocomplete="off"
        :aria-expanded="open"
        :aria-controls="`${uid}-list`"
        aria-autocomplete="list"
        :aria-activedescendant="open && options[active] ? optionId(active) : undefined"
        :aria-describedby="`${uid}-hint`"
        :placeholder="fieldPlaceholder"
        @focus="open = true"
        @click="open = true"
        @input="onInput"
        @keydown="onKey"
        @blur="onBlur"
      />
      <ul
        v-show="open"
        :id="`${uid}-list`"
        role="listbox"
        class="list shiro-menu"
        :aria-label="placeholder"
      >
        <li
          v-for="(o, i) in options"
          :id="optionId(i)"
          :key="o.key"
          role="option"
          class="shiro-menu-item with-icon"
          :class="{ create: o.create }"
          :aria-selected="i === active"
          :data-highlighted="i === active ? '' : undefined"
          @mousedown.prevent="choose(o)"
          @mousemove="active = i"
        >
          <Plus v-if="o.create" :size="16" :stroke-width="1.8" aria-hidden="true" />
          <component
            :is="KIND_ICONS[o.kind]"
            v-else
            :size="16"
            :stroke-width="1.8"
            aria-hidden="true"
          />
          <span class="opt-name">{{
            o.blank
              ? t(`world.newName.${o.kind}`)
              : o.create
                ? t('scene.picker.create', { name: o.name })
                : o.name
          }}</span>
        </li>
        <li v-if="showHint" class="empty" role="presentation">{{ emptyHint }}</li>
      </ul>
      <span :id="`${uid}-hint`" class="sr-only">{{ t('scene.picker.hint') }}</span>
    </span>
  </div>
</template>

<style scoped>
.picker {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  min-width: 0;
  min-height: 30px;
  margin-left: -8px;
  padding: 2px 8px;
  border: 1px solid transparent;
  border-radius: var(--radius-md);
}
.picker:not(.read-only):hover {
  background: var(--hover);
}
.picker:focus-within,
.picker:focus-within:hover {
  border-color: var(--line-control);
  background: var(--paper);
}
.picker:has(.tag) {
  padding-left: 4px;
}
.tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 100%;
  height: 24px;
  padding: 0 4px 0 6px;
  border: 1px solid transparent;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
  color: var(--ink);
  font: var(--type-ui-body);
}
.tag.loose {
  border: 1px dashed var(--line-strong);
  background: transparent;
  color: var(--ink-muted);
}
.tag-ico {
  flex: none;
  color: var(--ink-muted);
}
.tag-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* The tag's buttons (remove, and create for a name with no entry) keep their place but show only
   while the tag is pointed at or holds the focus, so nothing moves. Without a pointer that hovers
   (a tablet), they always show. */
.tag-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
@media (hover: hover) {
  .tag-actions {
    opacity: 0;
  }
  .tag:hover .tag-actions,
  .tag:focus-within .tag-actions {
    opacity: 1;
  }
}
.tag-btn {
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-pill);
  background: none;
  color: var(--ink-faint);
}
.tag-btn:hover {
  background: var(--hover);
  color: var(--ink);
}
/* By touch, wider (the mark keeps its size) and a finger's height (.tap-tall). */
@media (pointer: coarse) {
  .tag-btn {
    width: 28px;
  }
}
.field {
  flex: 1;
  min-width: 80px;
}
/* Once names are chosen, the empty field takes what is left of their line and no more: it does
   not wrap onto a line of its own and leave a gap under them. Chosen, it gets its room back. */
.picker:has(.tag):not(:focus-within) .field {
  flex-basis: 0;
  min-width: 0;
}
.picker-input {
  width: 100%;
  height: 24px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body);
  outline: none;
}
.picker-input::placeholder {
  color: var(--ink-faint);
}
.list {
  position: absolute;
  top: calc(100% + 4px);
  left: -1px;
  right: -1px;
  max-height: 240px;
  margin: 0;
  list-style: none;
}
.opt-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.create {
  color: var(--ink-muted);
}
.empty {
  padding: 6px 10px;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.none {
  font: var(--type-ui-body);
  color: var(--ink-faint);
}
</style>
