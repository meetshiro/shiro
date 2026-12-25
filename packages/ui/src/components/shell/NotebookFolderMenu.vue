<script setup lang="ts">
import { FileText, Folder } from 'lucide-vue-next'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useItemDrops } from '../../composables/useItemDrops'
import { useNotebookName } from '../../composables/useNotebookName'
import { useWorld, type OutlineGroup } from '../../composables/useWorld'
import { folderMenu } from '../../drop/itemDrag'
import { pageRect, pageWindow } from '../../uiZoom'
import { customKindIcon, KIND_ICONS } from '../world/kindIcons'

// After an item of the book's was let go on the Notebook's icon (pick 6A): which folder it goes
// in. Everything else waits under a blurred scrim until a folder is picked or the writer cancels,
// so the drop is never left half done; a click outside shakes the menu instead of closing it.
// Cancel or Esc leave the item in Write.
const { t } = useI18n()
const w = useWorld()
const drops = useItemDrops()
const notebook = useNotebookName()

const open = computed(() => !!folderMenu.value)
const label = (g: OutlineGroup) => g.own ?? t(`world.kinds.${g.kind}`)
const icon = (g: OutlineGroup) =>
  g.custom ? customKindIcon(g.custom) : g.own ? Folder : KIND_ICONS[g.kind]
/** The folders at the root: the kinds' and the writer's own, as the outline shows them. */
const groups = computed(() => w.outline.value.filter((g) => g.kind !== 'custom' || g.own))

const what = computed(() => {
  const i = folderMenu.value?.item
  if (!i) return ''
  return i.kind === 'passage' ? `“${i.label}”` : i.title
})
const verb = computed(() => (folderMenu.value?.copy ? t('drag.copyTo') : t('drag.moveTo')))

const box = ref<HTMLElement>()
const shaking = ref(false)
const busy = ref(false)
/** Beside the icon it was let go on, kept on screen. */
const place = computed(() => {
  const read = folderMenu.value?.at
  if (!read) return {}
  const at = pageRect(read)
  const top = Math.max(12, Math.min(at.top - 8, pageWindow().height - 420))
  return { left: `${at.right + 12}px`, top: `${top}px` }
})

watch(open, async (on) => {
  if (!on) return
  await nextTick()
  box.value?.querySelector<HTMLElement>('button')?.focus()
})

function cancel() {
  if (busy.value) return
  folderMenu.value = null
}
function shake() {
  shaking.value = false
  requestAnimationFrame(() => (shaking.value = true))
}

async function pick(dir: string) {
  const m = folderMenu.value
  if (!m || busy.value) return
  busy.value = true
  try {
    const done = await drops.entryFromItem(m.item, dir, m.copy)
    folderMenu.value = null
    if (done) drops.say(done)
  } finally {
    busy.value = false
  }
}

function onKey(e: KeyboardEvent) {
  if (!open.value) return
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    cancel()
  } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    const all = [...(box.value?.querySelectorAll<HTMLElement>('button.row') ?? [])]
    const i = all.indexOf(document.activeElement as HTMLElement)
    const n = all.length
    if (!n) return
    e.preventDefault()
    all[(i + (e.key === 'ArrowDown' ? 1 : -1) + n) % n]?.focus()
  }
}
watch(open, (on) => {
  if (on) window.addEventListener('keydown', onKey, true)
  else window.removeEventListener('keydown', onKey, true)
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKey, true))
</script>

<template>
  <Teleport to="body">
    <Transition name="folder-menu">
      <div v-if="open" class="scrim" data-testid="notebook-menu-scrim" @pointerdown.self="shake">
        <div
          ref="box"
          class="menu"
          :class="{ shaking }"
          :style="place"
          role="dialog"
          aria-modal="true"
          :aria-label="t('drag.folderMenu.title', { notebook })"
          data-testid="notebook-menu"
          @animationend="shaking = false"
        >
          <p class="head">
            <span class="verb">{{ verb }}</span>
            <span class="what">{{ what }}</span>
          </p>
          <p class="ask">{{ t('drag.folderMenu.ask', { notebook }) }}</p>
          <div class="rows" role="menu">
            <button
              v-for="g in groups"
              :key="g.key"
              type="button"
              class="row"
              role="menuitem"
              :disabled="busy"
              data-testid="notebook-menu-row"
              :data-folder="g.folder"
              @click="pick(g.folder)"
            >
              <component :is="icon(g)" :size="15" :stroke-width="1.8" aria-hidden="true" />
              <span>{{ label(g) }}</span>
            </button>
            <span class="sep" aria-hidden="true" />
            <button
              type="button"
              class="row"
              role="menuitem"
              :disabled="busy"
              data-testid="notebook-menu-root"
              @click="pick('')"
            >
              <FileText :size="15" :stroke-width="1.8" aria-hidden="true" />
              <span>{{ t('drag.folderMenu.page') }}</span>
            </button>
          </div>
          <div class="foot">
            <button
              type="button"
              class="shiro-button"
              data-testid="notebook-menu-cancel"
              @click="cancel"
            >
              {{ t('drag.folderMenu.cancel') }}
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.scrim {
  position: fixed;
  inset: 0;
  z-index: 1003;
  /* The modal veil of every dialog (docs/design, "Switch, dialogs"): the window blurred, not greyed. */
  background: var(--veil);
  -webkit-backdrop-filter: var(--modal-blur);
  backdrop-filter: var(--modal-blur);
}
.menu {
  position: fixed;
  width: 260px;
  max-height: min(420px, calc(100 * var(--vh) - 24px));
  display: flex;
  flex-direction: column;
  padding: 10px 6px 8px;
  border-radius: var(--radius-lg, 12px);
  background: var(--sheet);
  color: var(--ink);
  box-shadow:
    0 0 0 1px var(--edge, transparent),
    var(--shadow-modal);
}
.head {
  display: flex;
  gap: 6px;
  align-items: baseline;
  margin: 0 8px;
  font: var(--type-ui-label);
  min-width: 0;
}
.verb {
  color: var(--ink-muted);
  flex: none;
}
.what {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ask {
  margin: 2px 8px 8px;
  color: var(--ink-muted);
  font: var(--type-ui-meta);
}
.rows {
  display: flex;
  flex-direction: column;
  overflow-y: auto;
}
.row {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 32px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--radius-sm, 6px);
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-label);
  text-align: left;
}
.row:hover,
.row:focus-visible {
  background: var(--hover);
  outline: none;
}
.row svg {
  color: var(--ink-muted);
  flex: none;
}
.sep {
  height: 1px;
  margin: 4px 10px;
  background: var(--line);
}
.foot {
  display: flex;
  justify-content: flex-end;
  padding: 8px 4px 0;
}
.shaking {
  animation: shake 360ms var(--ease, ease);
}
@keyframes shake {
  20% {
    transform: translateX(-6px);
  }
  40% {
    transform: translateX(5px);
  }
  60% {
    transform: translateX(-3px);
  }
  80% {
    transform: translateX(2px);
  }
}
.folder-menu-enter-active,
.folder-menu-leave-active {
  transition: opacity 160ms var(--ease, ease);
}
.folder-menu-enter-active .menu {
  transition: transform 200ms var(--ease, ease);
}
.folder-menu-enter-from,
.folder-menu-leave-to {
  opacity: 0;
}
.folder-menu-enter-from .menu {
  transform: translateX(-8px) scale(0.98);
}
@media (prefers-reduced-motion: reduce) {
  .shaking {
    animation: none;
  }
  .folder-menu-enter-from .menu {
    transform: none;
  }
}
</style>
