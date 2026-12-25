<script setup lang="ts">
import { ACCENTS, langOf } from '@shiro/core'
import {
  allLabels,
  knowsLabel,
  lineOf,
  RELATION_LINES,
  RELATION_TYPES,
  type RelationLabel,
  type RelationLine,
  type RelationType,
  type RelationVocab,
} from '@shiro/core'
import { ChevronRight, Plus } from 'lucide-vue-next'
import { PopoverAnchor, PopoverContent, PopoverPortal, PopoverRoot } from 'reka-ui'
import { computed, nextTick, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import LineSample from './LineSample.vue'

// The relationship in the add form's sentence: free text, with the labels the World and Shiro
// know listed under the families the map draws them in (Family, Love, Allies…), the typed part in
// bold. A label nobody knows ends the list with "New: “mentor of”", whose submenu picks its kind,
// so the form never asks while the writer is still typing (docs/world/relationship-map.md).

defineOptions({ inheritAttrs: false })
const kind = defineModel<string>({ required: true })
/** The kind picked for a label Shiro does not know, with the label it was picked for. */
const picked = defineModel<{ label: string; type: RelationType } | null>('picked', {
  default: null,
})
const props = defineProps<{ vocab: RelationVocab | null; label: string; placeholder?: string }>()
const { t, locale } = useI18n()
const uid = useId()

/** The list is open: the writer is still choosing, so the form says nothing about the label yet. */
const open = defineModel<boolean>('open', { default: false })
const subOpen = ref(false)
const active = ref(0)
const subActive = ref(0)
const field = ref<HTMLInputElement | null>(null)
const list = ref<HTMLElement | null>(null)
const newRow = ref<HTMLElement | null>(null)

const fold = (s: string) => s.normalize('NFD').replace(ACCENTS, '').toLowerCase().trim()
const lang = computed(() => langOf(locale.value))
const typed = computed(() => kind.value.trim())
const unknown = computed(() => !!typed.value && !knowsLabel(props.vocab, typed.value))

interface Row {
  label: RelationLabel
  /** The label split around what was typed, for the bold part. */
  parts: [string, string, string]
}
const groups = computed(() => {
  const q = fold(kind.value)
  const rows = new Map<RelationLine, Row[]>()
  for (const l of allLabels(props.vocab)) {
    const f = fold(l.label)
    const at = q ? f.indexOf(q) : 0
    // At rest: the World's own labels and Shiro's in the writer's language. Typed: every match.
    if (q ? at < 0 : l.lang && l.lang !== lang.value) continue
    const parts: Row['parts'] = q
      ? [l.label.slice(0, at), l.label.slice(at, at + q.length), l.label.slice(at + q.length)]
      : [l.label, '', '']
    const line = lineOf(l.type)
    rows.set(line, [...(rows.get(line) ?? []), { label: l, parts }])
  }
  // The World's own labels first, then Shiro's in the writer's language, then the other one.
  const rank = (r: Row) => (!r.label.lang ? 0 : r.label.lang === lang.value ? 1 : 2)
  return RELATION_LINES.filter((l) => rows.has(l)).map((line) => ({
    line,
    rows: rows.get(line)!.sort((a, b) => rank(a) - rank(b)),
  }))
})
/** Every row in order, for the arrows; the "New" row last. */
const flat = computed(() => [
  ...groups.value.flatMap((g) => g.rows.map((r) => r.label.label)),
  ...(unknown.value ? [null] : []),
])
const indexOf = (label: string | null) => flat.value.indexOf(label)
const optionId = (i: number) => `${uid}-o${i}`
const newIndex = computed(() => (unknown.value ? flat.value.length - 1 : -1))

/** The kinds a new label can take, family by family, as the map draws them. */
const kinds = computed(() =>
  RELATION_LINES.map((line) => RELATION_TYPES.filter((x) => lineOf(x) === line)),
)
const kindList = computed(() => kinds.value.flat())
const subId = (i: number) => `${uid}-k${i}`

watch(kind, () => {
  active.value = 0
  subOpen.value = false
})
watch(open, (o) => {
  if (!o) subOpen.value = false
})
watch(active, async () => {
  await nextTick()
  list.value
    ?.querySelector(`#${CSS.escape(optionId(active.value))}`)
    ?.scrollIntoView({ block: 'nearest' })
})

function onInput() {
  open.value = true
}
function take(label: string) {
  kind.value = label
  open.value = false
}
function openKinds() {
  if (!unknown.value) return
  active.value = newIndex.value
  const was = picked.value?.label === typed.value ? kindList.value.indexOf(picked.value.type) : -1
  subActive.value = Math.max(0, was)
  subOpen.value = true
}
function pickKind(type: RelationType) {
  picked.value = { label: typed.value, type }
  subOpen.value = false
  open.value = false
}
function choose(i: number) {
  const row = flat.value[i]
  if (row === undefined) return
  if (row === null) openKinds()
  else take(row)
}
function onKey(e: KeyboardEvent) {
  const n = flat.value.length
  if (subOpen.value) {
    const m = kindList.value.length
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      subActive.value = (subActive.value + (e.key === 'ArrowDown' ? 1 : m - 1)) % m
    } else if (e.key === 'Enter') {
      e.preventDefault()
      pickKind(kindList.value[subActive.value]!)
    } else if (e.key === 'ArrowLeft' || e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      subOpen.value = false
    }
    return
  }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault()
    if (!open.value) open.value = true
    else if (n) active.value = (active.value + (e.key === 'ArrowDown' ? 1 : n - 1)) % n
  } else if (e.key === 'Enter' && open.value && n) {
    e.preventDefault()
    choose(active.value)
  } else if (e.key === 'ArrowRight' && open.value && active.value === newIndex.value) {
    const input = e.target as HTMLInputElement
    if (input.selectionStart === input.value.length) {
      e.preventDefault()
      openKinds()
    }
  } else if (e.key === 'Tab' && open.value) open.value = false
}
/** A click in the lists keeps the focus in the field. */
const keepFocus = (e: MouseEvent) => e.preventDefault()

/** Opens the list on its "New" row with the kinds beside it, from the form's preview. */
async function chooseKind() {
  field.value?.focus()
  open.value = true
  await nextTick()
  openKinds()
}
defineExpose({ chooseKind, focus: () => field.value?.focus() })
</script>

<template>
  <PopoverRoot v-model:open="open">
    <PopoverAnchor as-child>
      <input
        ref="field"
        v-bind="$attrs"
        v-model="kind"
        class="shiro-input relation-label"
        role="combobox"
        autocomplete="off"
        aria-autocomplete="list"
        :aria-label="label"
        :aria-expanded="open"
        :aria-controls="open ? `${uid}-list` : undefined"
        :aria-activedescendant="
          subOpen ? subId(subActive) : open && flat.length ? optionId(active) : undefined
        "
        :placeholder="placeholder"
        @input="onInput"
        @click="open = !open"
        @keydown="onKey"
        @blur="open = false"
      />
    </PopoverAnchor>
    <PopoverPortal>
      <PopoverContent
        v-if="flat.length"
        class="shiro-menu relation-labels"
        align="start"
        :side-offset="6"
        data-testid="relation-labels"
        @open-auto-focus.prevent
        @close-auto-focus.prevent
        @interact-outside="(e) => e.target === field && e.preventDefault()"
      >
        <ul :id="`${uid}-list`" ref="list" role="listbox" :aria-label="label">
          <template v-for="g in groups" :key="g.line">
            <li role="presentation" class="shiro-menu-label family">
              <LineSample :line="g.line" :width="16" />{{ t(`world.map.lines.${g.line}`) }}
            </li>
            <li
              v-for="r in g.rows"
              :id="optionId(indexOf(r.label.label))"
              :key="r.label.label"
              role="option"
              class="shiro-menu-item"
              :data-highlighted="indexOf(r.label.label) === active ? '' : undefined"
              :aria-selected="r.label.label === kind"
              @mousedown="keepFocus"
              @mousemove="active = indexOf(r.label.label)"
              @click="take(r.label.label)"
            >
              <span class="shiro-menu-text"
                >{{ r.parts[0] }}<b>{{ r.parts[1] }}</b
                >{{ r.parts[2] }}</span
              >
            </li>
          </template>
          <li v-if="unknown && groups.length" role="presentation" class="shiro-menu-sep" />
          <li
            v-if="unknown"
            :id="optionId(newIndex)"
            ref="newRow"
            role="option"
            class="shiro-menu-item with-icon new"
            aria-haspopup="listbox"
            :aria-expanded="subOpen"
            :aria-selected="false"
            :data-highlighted="active === newIndex ? '' : undefined"
            :data-state="subOpen ? 'open' : 'closed'"
            data-testid="new-relation-kind"
            @mousedown="keepFocus"
            @mousemove="active = newIndex"
            @mouseenter="openKinds"
            @click="openKinds"
          >
            <Plus :size="16" :stroke-width="1.8" aria-hidden="true" />
            <span class="shiro-menu-text">{{ t('world.map.newKind', { label: typed }) }}</span>
            <ChevronRight class="chev" :size="14" :stroke-width="1.8" aria-hidden="true" />
          </li>
        </ul>
        <PopoverRoot v-if="subOpen && newRow" :open="true">
          <PopoverAnchor :reference="newRow" />
          <PopoverPortal>
            <PopoverContent
              class="shiro-menu relation-kinds"
              side="right"
              align="start"
              :side-offset="8"
              :align-offset="-6"
              @open-auto-focus.prevent
              @close-auto-focus.prevent
              @interact-outside="
                (e) =>
                  (e.target === field || newRow?.contains(e.target as Node)) && e.preventDefault()
              "
              @pointer-down-outside="subOpen = false"
              @escape-key-down="subOpen = false"
            >
              <ul role="listbox" :aria-label="t('world.map.kindOf', { label: typed })">
                <template v-for="(family, f) in kinds" :key="f">
                  <li v-if="f > 0" role="presentation" class="shiro-menu-sep" />
                  <li
                    v-for="x in family"
                    :id="subId(kindList.indexOf(x))"
                    :key="x"
                    role="option"
                    class="shiro-menu-item with-icon"
                    :data-highlighted="kindList.indexOf(x) === subActive ? '' : undefined"
                    :aria-selected="picked?.label === typed && picked.type === x"
                    @mousedown="keepFocus"
                    @mousemove="subActive = kindList.indexOf(x)"
                    @click="pickKind(x)"
                  >
                    <LineSample :line="lineOf(x)" :width="16" />
                    <span class="shiro-menu-text">{{ t(`world.map.types.${x}`) }}</span>
                  </li>
                </template>
              </ul>
            </PopoverContent>
          </PopoverPortal>
        </PopoverRoot>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>

<style scoped>
.relation-labels {
  min-width: max(240px, var(--reka-popper-anchor-width));
  max-width: min(400px, calc(100 * var(--vw) - 32px));
}
.relation-kinds {
  min-width: 180px;
}
ul {
  margin: 0;
  padding: 0;
  list-style: none;
}
.family {
  display: flex;
  align-items: center;
  gap: 8px;
}
.family:not(:first-child) {
  margin-top: 6px;
}
.shiro-menu-item b {
  font-weight: 600;
}
.shiro-menu-item[aria-selected='true'] {
  font-weight: 500;
}
.shiro-menu-item.with-icon > .line-sample {
  width: 16px;
}
.new .chev {
  margin-left: auto;
  color: var(--ink-muted);
}
.new[data-state='open'] {
  background: var(--hover);
}
</style>
