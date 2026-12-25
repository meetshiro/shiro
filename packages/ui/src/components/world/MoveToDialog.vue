<script setup lang="ts">
import { Folder, House } from 'lucide-vue-next'
import {
  DialogClose,
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed, ref, watch, type Component } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWorld } from '../../composables/useWorld'
import { KIND_ICONS } from './kindIcons'
import { useNotebookName } from '../../composables/useNotebookName'

// Move to… for an entry or a folder of the World (pick 3A): every place it can go, the root first,
// then each folder under its parent, with a field to narrow them by name. Where it already is,
// and a folder's own inside, cannot be picked. Arrows move through the places; Enter picks.
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{
  name: string
  /** Where it is now, under the root ('' for the root). */
  from: string
  /** A folder being moved: it cannot go inside itself. */
  folder?: string
}>()
const emit = defineEmits<{ pick: [dir: string] }>()
const { t } = useI18n()
const notebookName = useNotebookName()
const w = useWorld()
const query = ref('')
const active = ref(0)
watch(open, (o) => {
  if (o) {
    query.value = ''
    active.value = 0
  }
})

interface Place {
  dir: string
  label: string
  path: string
  depth: number
  icon: Component
  off: boolean
}
const places = computed<Place[]>(() => {
  const ww = w.world.value
  if (!ww) return []
  const top = (f: string) => {
    const g = w.outline.value.find((x) => x.folder === f)
    return g?.own ?? (g ? t(`world.kinds.${g.kind}`) : f)
  }
  const all: Place[] = [
    {
      dir: '',
      label: notebookName.value,
      path: '',
      depth: 0,
      icon: House,
      off: props.from === '' && !props.folder,
    },
  ]
  // In the outline's order: the top folders as shown, each followed by the folders inside it.
  const order = w.outline.value.map((g) => g.folder)
  const dirs = ww.allFolders().sort((a, b) => {
    const [ta, tb] = [a.split('/')[0]!, b.split('/')[0]!]
    return ta === tb ? a.localeCompare(b) : order.indexOf(ta) - order.indexOf(tb)
  })
  for (const dir of dirs) {
    const parts = dir.split('/')
    const g = w.outline.value.find((x) => x.folder === parts[0])
    if (!g && parts.length === 1) continue
    const label = parts.length === 1 ? top(dir) : parts[parts.length - 1]!
    const inside = !!props.folder && (dir === props.folder || dir.startsWith(`${props.folder}/`))
    // A kind's folder takes entries only; a folder moved stays out of the kinds' row of tops.
    all.push({
      dir,
      label,
      path: [top(parts[0]!), ...parts.slice(1, -1)].join(' › '),
      depth: parts.length,
      icon: parts.length === 1 && g && !g.own ? KIND_ICONS[g.kind] : Folder,
      off: inside || dir === props.from,
    })
  }
  return all
})
const shown = computed(() => {
  const q = query.value.trim().toLowerCase()
  return q ? places.value.filter((p) => p.label.toLowerCase().includes(q)) : places.value
})
const usable = computed(() => shown.value.filter((p) => !p.off))
function pick(p: Place) {
  if (p.off) return
  // Picked before it closes: closing lets go of what was being moved.
  emit('pick', p.dir)
  open.value = false
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault()
    const n = usable.value.length
    if (n) active.value = (active.value + (e.key === 'ArrowDown' ? 1 : n - 1)) % n
  } else if (e.key === 'Enter') {
    e.preventDefault()
    const p = usable.value[active.value]
    if (p) pick(p)
  }
}
watch(query, () => (active.value = 0))
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog move-to" data-testid="move-to">
        <DialogTitle class="shiro-dialog-title">{{ t('world.moveToTitle', { name }) }}</DialogTitle>
        <input
          v-model="query"
          class="shiro-input"
          :placeholder="t('world.moveToFind')"
          :aria-label="t('world.moveToFind')"
          autofocus
          @keydown="onKey"
        />
        <ul class="places" role="listbox" :aria-label="t('world.moveToTitle', { name })">
          <li
            v-for="p in shown"
            :key="p.dir || '/'"
            role="option"
            class="place"
            :class="{ off: p.off, active: usable[active] === p }"
            :aria-selected="usable[active] === p"
            :aria-disabled="p.off || undefined"
            :style="{ paddingLeft: `${10 + (query ? 0 : Math.max(0, p.depth - 1)) * 16}px` }"
            :data-dir="p.dir"
            @click="pick(p)"
          >
            <component :is="p.icon" :size="16" :stroke-width="1.8" aria-hidden="true" />
            <span class="label">{{ p.label }}</span>
            <span v-if="query && p.path" class="path">{{ p.path }}</span>
          </li>
        </ul>
        <div class="shiro-dialog-actions">
          <DialogClose class="shiro-button" type="button">{{ t('scene.cancel') }}</DialogClose>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.move-to {
  display: grid;
  gap: 12px;
}
.places {
  max-height: min(360px, 50 * var(--vh));
  overflow-y: auto;
  margin: 0;
  padding: 0;
  list-style: none;
}
.place {
  display: flex;
  align-items: center;
  gap: 10px;
  height: var(--nav-row-dense, 30px);
  padding-right: 10px;
  border-radius: var(--radius-sm, 4px);
  font: var(--type-ui-body);
  color: var(--ink);
  cursor: pointer;
}
.place svg {
  flex: none;
  color: var(--ink-muted);
}
.place:hover,
.place.active {
  background: var(--nav-hover);
}
.place.off {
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
.path {
  margin-left: auto;
  color: var(--ink-faint);
  font: var(--type-ui-meta);
  white-space: nowrap;
}
</style>
