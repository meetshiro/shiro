<script setup lang="ts">
import { FileDown, LayoutGrid, SquarePen } from 'lucide-vue-next'
import { computed, nextTick, onMounted, ref, type Component } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useBoardRights } from '../../composables/useBoardRights'
import { useBookNames } from '../../composables/useBookNames'
import { UPLOAD_ACCEPT, useWriteUpload } from '../../composables/useWriteUpload'
import { scanFiles } from '../../drop/scan'
import { usePlatform } from '../../platform'
import { useShortcutsStore } from '../../stores/shortcuts'
import { useWorkspaceStore } from '../../stores/workspace'
import BrandArt from '../base/BrandArt.vue'

// Write with nothing in the book yet: a small heron, “A blank page.”, and the three ways a book
// starts, as a keyboard list like the blank tab's: a new scene (or section, story… as the book
// names them), a manuscript brought in from the computer, or a plan on the Board first. The first
// row has the keyboard, so Enter starts writing; Up and Down move, Home and End jump.
const emit = defineEmits<{ scene: [] }>()
const { t } = useI18n()
const router = useRouter()
const workspace = useWorkspaceStore()
const platform = usePlatform()
const shortcuts = useShortcutsStore()
const names = useBookNames()
const rights = useBoardRights()
const upload = useWriteUpload()

interface Row {
  id: string
  label: string
  icon: Component
  keys?: string
  run: () => void
}

const files = ref<HTMLInputElement>()
function picked(e: Event) {
  const input = e.target as HTMLInputElement
  const scan = scanFiles(input.files ?? [])
  input.value = ''
  if (scan.files.length || scan.skipped.length) void upload.take(scan, { kind: 'here' })
}

const rows = computed<Row[]>(() => [
  // Who may only read, comment or suggest makes nothing here: the Board is still theirs to open.
  ...(rights.value.any
    ? [
        {
          id: 'scene',
          label: t(`write.new.main.${names.value.scene}`),
          icon: SquarePen,
          keys: shortcuts.show('new-scene', platform.mac),
          run: () => emit('scene'),
        },
        {
          id: 'import',
          label: t('write.emptyStart.import'),
          icon: FileDown,
          run: () => files.value?.click(),
        },
      ]
    : []),
  {
    id: 'board',
    label: t('write.emptyStart.board'),
    icon: LayoutGrid,
    run: () =>
      void router.push({
        name: 'lens',
        params: { projectId: workspace.currentId, lens: 'board' },
      }),
  },
])

const list = ref<HTMLElement>()
const buttons = () => [...(list.value?.querySelectorAll<HTMLElement>('[data-row]') ?? [])]

function onKey(e: KeyboardEvent) {
  const all = buttons()
  if (!all.length) return
  const i = all.indexOf(document.activeElement as HTMLElement)
  let next: number
  if (e.key === 'ArrowDown') next = i < 0 ? 0 : (i + 1) % all.length
  else if (e.key === 'ArrowUp') next = i < 0 ? all.length - 1 : (i - 1 + all.length) % all.length
  else if (e.key === 'Home') next = 0
  else if (e.key === 'End') next = all.length - 1
  else return
  e.preventDefault()
  all[next]?.focus()
}

onMounted(async () => {
  // The keyboard starts on the first row, unless a field, a menu or a dialog has it.
  await nextTick()
  const el = document.activeElement as HTMLElement | null
  const busy =
    !!el &&
    (el.isContentEditable ||
      el.matches('input, textarea, select') ||
      !!el.closest('[role="dialog"], [role="menu"]'))
  if (!busy) buttons()[0]?.focus({ preventScroll: true })
})
</script>

<template>
  <div class="write-empty" data-testid="write-empty">
    <div class="inner">
      <BrandArt name="heron-still" class="heron" />
      <h2 class="headline">{{ t('write.emptyStart.title') }}</h2>
      <ul ref="list" @keydown.capture="onKey">
        <li v-for="r in rows" :key="r.id">
          <button type="button" class="nav-row row" :data-action="r.id" data-row @click="r.run">
            <component :is="r.icon" :size="16" :stroke-width="1.8" aria-hidden="true" />
            <span class="label">{{ r.label }}</span>
            <kbd v-if="r.keys" class="keys-hint">{{ r.keys }}</kbd>
          </button>
        </li>
      </ul>
      <input
        ref="files"
        type="file"
        multiple
        hidden
        :accept="UPLOAD_ACCEPT"
        data-testid="write-empty-files"
        @change="picked"
      />
    </div>
  </div>
</template>

<style scoped>
.write-empty {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
}
/* Centred on the sheet; `margin: auto` keeps the top reachable when the sheet is short. */
.inner {
  margin: auto;
  width: 100%;
  max-width: 300px;
  padding: var(--space-6) var(--space-4);
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: var(--space-3);
}
.heron {
  align-self: center;
  width: 80px;
  height: 76px;
  color: var(--ink);
}
.headline {
  margin: 0 0 var(--space-2);
  text-align: center;
  font: var(--type-ui-heading);
  color: var(--ink);
}
ul {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.row {
  width: 100%;
  color: var(--ink);
  cursor: pointer;
}
.row:focus-visible {
  background: var(--nav-hover);
  outline: 2px solid var(--focus);
  outline-offset: -2px;
}
.label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: left;
}
</style>
