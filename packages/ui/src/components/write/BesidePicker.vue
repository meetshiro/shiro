<script setup lang="ts">
import { allNotes, fold } from '@shiro/core'
import { DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Beside } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'

// Chooses what opens beside the text: a scene, a note, an entry, a file from a media board. One
// field to search, arrows to move, Enter to open. A new tab has its own picker (TabPicker).
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{ current?: string | null }>()
const emit = defineEmits<{ choose: [what: Beside] }>()
const { t, te } = useI18n()
const workspace = useWorkspaceStore()

const query = ref('')
const active = ref(0)
const input = ref<HTMLInputElement>()

type Group = 'scenes' | 'notes' | 'entries' | 'media'
interface Option {
  key: string
  group: Group
  title: string
  detail: string
  what: Beside
}

const options = computed<Option[]>(() => {
  void workspace.version
  void workspace.worldVersion
  const v = workspace.vault
  if (!v) return []
  const out: Option[] = []
  for (const s of v.scenes())
    out.push({
      key: s.id,
      group: 'scenes',
      title: s.title || t('write.untitled'),
      detail: v.parentOf(s.id)?.title ?? '',
      what: { kind: 'doc', id: s.id },
    })
  for (const n of allNotes(v.notes))
    out.push({
      key: n.id,
      group: 'notes',
      title: n.title || t('notes.untitled'),
      detail: v.parentOf(n.id)?.id === v.notes.id ? '' : (v.parentOf(n.id)?.title ?? ''),
      what: { kind: 'doc', id: n.id },
    })
  if (workspace.world) {
    for (const e of workspace.world.list())
      out.push({
        key: e.id,
        group: 'entries',
        title: e.name,
        detail: te(`world.kind.${e.kind}`) ? t(`world.kind.${e.kind}`) : e.kind,
        what: { kind: 'entry', id: e.id },
      })
    for (const b of workspace.world.boards)
      for (const i of b.items)
        out.push({
          key: `${b.id}/${i.id}`,
          group: 'media',
          title: i.caption,
          detail: `${t(`beside.kinds.${i.type}`)} · ${b.name}`,
          what: { kind: 'media', board: b.id, item: i.id },
        })
  }
  const q = fold(query.value.trim())
  return out
    .filter((o) => o.key !== props.current)
    .filter((o) => !q || fold(`${o.title} ${o.detail}`).includes(q))
})

const groups = computed(() => {
  const out: { name: Group; items: { o: Option; index: number }[] }[] = []
  options.value.forEach((o, index) => {
    let g = out.find((x) => x.name === o.group)
    if (!g) out.push((g = { name: o.group, items: [] }))
    g.items.push({ o, index })
  })
  return out
})
const groupName = (g: Group) =>
  g === 'entries'
    ? t(`lens.${workspace.world?.root === 'Research' ? 'research' : 'world'}`)
    : t(`beside.groups.${g}`)

watch(query, () => (active.value = 0))
watch(
  open,
  async (o) => {
    if (!o) return
    query.value = ''
    active.value = 0
    await nextTick()
    input.value?.focus()
  },
  { immediate: true },
)

function choose(i: number) {
  const o = options.value[i]
  if (!o) return
  open.value = false
  emit('choose', o.what)
}
function onKey(e: KeyboardEvent) {
  const max = options.value.length
  if (e.key === 'ArrowDown') active.value = (active.value + 1) % Math.max(1, max)
  else if (e.key === 'ArrowUp') active.value = (active.value - 1 + max) % Math.max(1, max)
  else if (e.key === 'Enter') choose(active.value)
  else return
  e.preventDefault()
  void nextTick(() =>
    document.getElementById(`bp-${active.value}`)?.scrollIntoView({ block: 'nearest' }),
  )
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="picker" :aria-describedby="undefined" data-testid="beside-picker">
        <DialogTitle class="sr-only">{{ t('beside.pick') }}</DialogTitle>
        <input
          ref="input"
          v-model="query"
          class="field"
          role="combobox"
          aria-expanded="true"
          aria-controls="beside-options"
          :aria-activedescendant="options.length ? `bp-${active}` : undefined"
          :aria-label="t('beside.pick')"
          :placeholder="t('beside.search')"
          spellcheck="false"
          @keydown="onKey"
        />
        <div id="beside-options" class="list" role="listbox" :aria-label="t('beside.results')">
          <div v-for="g in groups" :key="g.name" role="group" :aria-label="groupName(g.name)">
            <p class="group" aria-hidden="true">{{ groupName(g.name) }}</p>
            <div
              v-for="{ o, index } in g.items"
              :id="`bp-${index}`"
              :key="o.key"
              role="option"
              class="row"
              :class="{ on: index === active }"
              :aria-selected="index === active"
              @mousemove="active = index"
              @click="choose(index)"
            >
              <span class="title">{{ o.title }}</span>
              <span v-if="o.detail" class="detail">{{ o.detail }}</span>
            </div>
          </div>
          <p v-if="!options.length" class="none" role="status">{{ t('notes.noMatch') }}</p>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.picker {
  position: fixed;
  z-index: 41;
  top: calc(12 * var(--vh));
  left: 50%;
  transform: translateX(-50%);
  width: min(560px, calc(100 * var(--vw) - 32px));
  max-height: calc(70 * var(--vh));
  display: flex;
  flex-direction: column;
  border-radius: var(--radius-lg);
  background: var(--sheet);
  color: var(--ink);
  box-shadow: var(--shadow-float);
  overflow: hidden;
}
.field {
  height: 52px;
  padding: 0 16px;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body);
}
.field::placeholder {
  color: var(--ink-faint);
}
.list {
  overflow-y: auto;
  padding: 6px;
}
.group {
  margin: 8px 10px 4px;
  font: var(--type-overline);
  color: var(--ink-faint);
}
.row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 36px;
  padding: 6px 10px;
  border-radius: var(--radius-md);
  cursor: pointer;
}
.row.on {
  background: var(--hover);
}
.title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: var(--type-ui-body);
}
.detail {
  flex: none;
  max-width: 45%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: var(--type-ui-body);
  color: var(--ink-faint);
}
.none {
  margin: 16px 10px;
  color: var(--ink-faint);
}
</style>
