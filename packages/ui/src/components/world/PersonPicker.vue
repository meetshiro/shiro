<script setup lang="ts">
import { ACCENTS } from '@shiro/core'
import type { Entry } from '@shiro/core'
import { UserPlus } from 'lucide-vue-next'
import { PopoverAnchor, PopoverContent, PopoverPortal, PopoverRoot } from 'reka-ui'
import { computed, nextTick, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import EntryFace from './EntryFace.vue'

// A person in the relationship form's sentence (docs/world/relationship-map.md, "The add form"):
// a field that shows the chosen person with their face and finds another as it is typed. With
// `allowNew`, the list ends on "Add <name> as a character" for a name the World does not have.

export interface MapPerson {
  id: string
  name: string
  entry?: Entry
  face?: string
}

defineOptions({ inheritAttrs: false })
const id = defineModel<string>({ required: true })
/** A name the World does not have yet, chosen from the "Add … as a character" row. */
const newName = defineModel<string | null>('newName', { default: null })
const props = defineProps<{
  people: MapPerson[]
  label: string
  /** Someone the list leaves out (the other side of the sentence). */
  exclude?: string
  allowNew?: boolean
}>()
const { t } = useI18n()
const uid = useId()

const open = ref(false)
const query = ref('')
/** The writer typed since the field took the focus, so the field shows what they typed. */
const typing = ref(false)
const active = ref(0)
const field = ref<HTMLInputElement | null>(null)
const list = ref<HTMLElement | null>(null)

const chosen = computed(() => props.people.find((p) => p.id === id.value) ?? null)
const shown = computed(() =>
  typing.value ? query.value : (newName.value ?? chosen.value?.name ?? ''),
)
const fold = (s: string) => s.normalize('NFD').replace(ACCENTS, '').toLowerCase().trim()

type Option = { kind: 'person'; person: MapPerson } | { kind: 'new'; name: string }
const options = computed<Option[]>(() => {
  const q = typing.value ? fold(query.value) : ''
  const out: Option[] = props.people
    .filter((p) => p.id !== props.exclude && (!q || fold(p.name).includes(q)))
    .map((person) => ({ kind: 'person', person }))
  const typed = query.value.trim()
  if (props.allowNew && typing.value && typed && !props.people.some((p) => fold(p.name) === q))
    out.push({ kind: 'new', name: typed })
  return out
})
const optionId = (i: number) => `${uid}-o${i}`

watch(options, () => (active.value = Math.min(active.value, Math.max(0, options.value.length - 1))))
watch(open, (o) => {
  if (o && !typing.value) {
    const at = options.value.findIndex((x) => x.kind === 'person' && x.person.id === id.value)
    active.value = Math.max(0, at)
  }
  if (!o) typing.value = false
})
watch(active, async () => {
  await nextTick()
  list.value
    ?.querySelector(`#${CSS.escape(optionId(active.value))}`)
    ?.scrollIntoView({ block: 'nearest' })
})

function onInput(e: Event) {
  query.value = (e.target as HTMLInputElement).value
  typing.value = true
  active.value = 0
  open.value = true
}
function choose(o: Option | undefined) {
  if (!o) return
  if (o.kind === 'person') {
    id.value = o.person.id
    newName.value = null
  } else {
    id.value = ''
    newName.value = o.name
  }
  open.value = false
}
function onKey(e: KeyboardEvent) {
  const n = options.value.length
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault()
    if (!open.value) open.value = true
    else if (n) active.value = (active.value + (e.key === 'ArrowDown' ? 1 : n - 1)) % n
  } else if (e.key === 'Enter' && open.value) {
    e.preventDefault()
    choose(options.value[active.value])
  } else if (e.key === 'Tab' && open.value) open.value = false
}
/** A click on a row keeps the focus in the field. */
const keepFocus = (e: MouseEvent) => e.preventDefault()
</script>

<template>
  <PopoverRoot v-model:open="open">
    <PopoverAnchor as-child>
      <span v-bind="$attrs" class="person" :class="{ fresh: !!newName }">
        <UserPlus v-if="newName" class="lead" :size="14" :stroke-width="1.8" aria-hidden="true" />
        <EntryFace
          v-else-if="chosen?.entry"
          class="lead"
          :entry="chosen.entry"
          :url="chosen.face"
        />
        <input
          ref="field"
          class="shiro-input"
          role="combobox"
          autocomplete="off"
          aria-autocomplete="list"
          :aria-label="label"
          :aria-expanded="open"
          :aria-controls="open ? `${uid}-list` : undefined"
          :aria-activedescendant="open && options.length ? optionId(active) : undefined"
          :placeholder="label"
          :value="shown"
          :data-testid="`person-${label}`"
          @focus="field?.select()"
          @click="open = !open"
          @input="onInput"
          @keydown="onKey"
          @blur="open = false"
        />
      </span>
    </PopoverAnchor>
    <PopoverPortal>
      <PopoverContent
        class="shiro-menu person-menu"
        align="start"
        :side-offset="6"
        @open-auto-focus.prevent
        @close-auto-focus.prevent
        @interact-outside="(e) => e.target === field && e.preventDefault()"
      >
        <ul :id="`${uid}-list`" ref="list" role="listbox" :aria-label="label">
          <li
            v-for="(o, i) in options"
            :id="optionId(i)"
            :key="o.kind === 'person' ? o.person.id : 'new'"
            role="option"
            class="shiro-menu-item with-icon"
            :data-highlighted="i === active ? '' : undefined"
            :aria-selected="o.kind === 'person' && o.person.id === id && !newName"
            @mousedown="keepFocus"
            @mousemove="active = i"
            @click="choose(o)"
          >
            <template v-if="o.kind === 'person'">
              <EntryFace v-if="o.person.entry" :entry="o.person.entry" :url="o.person.face" />
              <span class="shiro-menu-text">{{ o.person.name }}</span>
            </template>
            <template v-else>
              <UserPlus :size="16" :stroke-width="1.8" aria-hidden="true" />
              <span class="shiro-menu-text">{{
                t('world.map.focus.newPerson', { name: o.name })
              }}</span>
            </template>
          </li>
        </ul>
        <p v-if="!options.length" class="none">{{ t('world.map.noOne') }}</p>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>

<style scoped>
.person {
  position: relative;
  display: flex;
  min-width: 0;
}
.person > input {
  flex: 1;
  min-width: 0;
  width: 100%;
  padding-left: 38px;
  text-overflow: ellipsis;
}
.lead {
  position: absolute;
  top: 50%;
  left: 8px;
  translate: 0 -50%;
  width: 22px;
  height: 22px;
  pointer-events: none;
}
.fresh .lead {
  left: 12px;
  width: 14px;
  height: 14px;
  color: var(--ink-muted);
}
.person:not(:has(.lead)) > input {
  padding-left: 12px;
}
.person-menu {
  min-width: max(220px, var(--reka-popper-anchor-width));
  max-width: min(360px, calc(100 * var(--vw) - 32px));
}
ul {
  margin: 0;
  padding: 0;
  list-style: none;
}
.shiro-menu-item[aria-selected='true'] {
  font-weight: 500;
}
.shiro-menu-item :deep(.face) {
  width: 22px;
  height: 22px;
}
.none {
  margin: 0;
  padding: 6px 10px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
</style>
