<script setup lang="ts">
import type { Entry, EntryKind } from '@shiro/core'
import {
  DialogClose,
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWorld } from '../../composables/useWorld'
import { KIND_ICONS } from './kindIcons'

// Picks one World entry (Use as… on a picture page): the entries of the given kinds, or every
// entry, with a field to narrow them by name. Arrows move through them; Enter picks. Entries that
// already use the picture this way cannot be picked.
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{
  title: string
  kinds?: EntryKind[]
  /** Ids that cannot be picked. */
  off?: string[]
}>()
const emit = defineEmits<{ pick: [entry: Entry] }>()
const { t } = useI18n()
const w = useWorld()
const query = ref('')
const active = ref(0)
watch(open, (o) => {
  if (o) {
    query.value = ''
    active.value = 0
  }
})
const all = computed(() =>
  w.entries.value.filter((e) => !props.kinds || props.kinds.includes(e.kind)),
)
const shown = computed(() => {
  const q = query.value.trim().toLowerCase()
  return q
    ? all.value.filter(
        (e) =>
          e.name.toLowerCase().includes(q) || e.aliases.some((a) => a.toLowerCase().includes(q)),
      )
    : all.value
})
const isOff = (e: Entry) => !!props.off?.includes(e.id)
const usable = computed(() => shown.value.filter((e) => !isOff(e)))
function pick(e: Entry) {
  if (isOff(e)) return
  emit('pick', e)
  open.value = false
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault()
    const n = usable.value.length
    if (n) active.value = (active.value + (e.key === 'ArrowDown' ? 1 : n - 1)) % n
  } else if (e.key === 'Enter') {
    e.preventDefault()
    const x = usable.value[active.value]
    if (x) pick(x)
  }
}
watch(query, () => (active.value = 0))
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog pick" data-testid="entry-pick">
        <DialogTitle class="shiro-dialog-title">{{ title }}</DialogTitle>
        <input
          v-model="query"
          class="shiro-input"
          :placeholder="t('world.picture.find')"
          :aria-label="t('world.picture.find')"
          autofocus
          @keydown="onKey"
        />
        <ul class="list" role="listbox" :aria-label="title">
          <li
            v-for="e in shown"
            :key="e.id"
            role="option"
            class="item"
            :class="{ off: isOff(e), active: usable[active] === e }"
            :aria-selected="usable[active] === e"
            :aria-disabled="isOff(e) || undefined"
            @click="pick(e)"
          >
            <component :is="KIND_ICONS[e.kind]" :size="16" :stroke-width="1.8" aria-hidden="true" />
            <span class="label">{{ e.name }}</span>
            <span v-if="!kinds || kinds.length > 1" class="kind">{{
              t(`world.kind.${e.kind}`)
            }}</span>
          </li>
          <li v-if="!shown.length" class="none">{{ t('world.picture.noEntries') }}</li>
        </ul>
        <div class="shiro-dialog-actions">
          <DialogClose class="shiro-button" type="button">{{ t('scene.cancel') }}</DialogClose>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.pick {
  display: grid;
  gap: 12px;
}
.list {
  max-height: min(360px, 50 * var(--vh));
  overflow-y: auto;
  margin: 0;
  padding: 0;
  list-style: none;
}
.item {
  display: flex;
  align-items: center;
  gap: 10px;
  height: var(--nav-row-dense, 30px);
  padding: 0 10px;
  border-radius: var(--radius-sm, 4px);
  font: var(--type-ui-body);
  color: var(--ink);
  cursor: pointer;
}
.item svg {
  flex: none;
  color: var(--ink-muted);
}
.item:hover,
.item.active {
  background: var(--nav-hover);
}
.item.off {
  color: var(--ink-faint);
  cursor: default;
  background: none;
}
.label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.kind {
  margin-left: auto;
  color: var(--ink-faint);
  font: var(--type-ui-meta);
  white-space: nowrap;
}
.none {
  padding: 6px 10px;
  color: var(--ink-faint);
  font: var(--type-ui-body);
}
</style>
