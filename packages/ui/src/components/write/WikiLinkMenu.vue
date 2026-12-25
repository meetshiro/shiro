<script setup lang="ts">
import { BookMarked, FileText, NotebookPen, Sparkle } from 'lucide-vue-next'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useLinks, type LinkOption } from '../../composables/useLinks'
import { useMoreBelow } from '../../composables/useMoreBelow'
import { pageWindow } from '../../uiZoom'

// The `[[` menu at the caret: scenes, notes, World entries and Research sources to link to. The
// words after the brackets are typed in the text, so the menu never takes the focus: the editor
// hands it the arrows, Enter, Tab and Escape, as for the slash menu.
const props = defineProps<{
  query: string
  /** The scene or note being written, which does not link to itself. */
  self: string | null
  /** The caret's box, in the page's own pixels: the editor reads it through uiZoom. */
  at: { x: number; top: number; bottom: number }
}>()
const emit = defineEmits<{ pick: [o: LinkOption]; close: [] }>()
const { t } = useI18n()
const links = useLinks()

const shown = computed(() => links.options(props.query, props.self))
const index = ref(0)
watch(
  () => props.query,
  () => (index.value = 0),
)
const active = computed(() => shown.value[index.value])
const list = ref<HTMLElement>()
const more = useMoreBelow(list)
watch(index, async () => {
  await nextTick()
  list.value?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
})

const optionId = (o: LinkOption) => `link-${o.target.id.replace(/[^\w-]/g, '-')}`
const activeId = computed(() => (active.value ? optionId(active.value) : null))
const ICONS = { scene: FileText, note: NotebookPen, entry: Sparkle, source: BookMarked }

const HEIGHT = 340
const place = computed(() => {
  const win = pageWindow()
  const below = props.at.bottom + 6 + HEIGHT < win.height
  return {
    left: `${Math.max(8, Math.min(props.at.x, win.width - 328))}px`,
    ...(below
      ? { top: `${props.at.bottom + 6}px` }
      : { bottom: `${win.height - props.at.top + 6}px` }),
  }
})

/** Keys from the editor while the menu is open; true when the menu used it. */
function onKey(e: KeyboardEvent): boolean {
  const n = shown.value.length
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (n) index.value = (index.value + (e.key === 'ArrowDown' ? 1 : -1) + n) % n
    return true
  }
  if (e.key === 'Enter' || e.key === 'Tab') {
    // Nothing matches: the brackets and words stay as typed, a link to write later.
    if (!active.value) {
      emit('close')
      return false
    }
    emit('pick', active.value)
    return true
  }
  if (e.key === 'Escape') {
    emit('close')
    return true
  }
  return false
}

defineExpose({ onKey, activeId })
</script>

<template>
  <Teleport to="body">
    <div class="link-menu" :style="place" data-testid="link-menu" @mousedown.prevent>
      <ul id="link-menu" ref="list" role="listbox" :aria-label="t('links.menu')">
        <li
          v-for="(o, i) in shown"
          :id="optionId(o)"
          :key="o.target.id"
          role="option"
          :aria-selected="i === index"
          @mousemove="index = i"
          @click="emit('pick', o)"
        >
          <component
            :is="ICONS[o.group]"
            :size="16"
            :stroke-width="1.6"
            class="icon"
            aria-hidden="true"
          />
          <span class="text">
            <b>{{ o.target.title || t('write.untitled') }}</b>
            <small>{{ o.detail }}</small>
          </span>
        </li>
        <li v-if="!shown.length" class="empty" role="presentation">
          {{ t('links.none', { query }) }}
        </li>
      </ul>
      <p class="keys key-legend" :class="{ fade: more }" aria-hidden="true">
        <span><kbd>↑</kbd><kbd>↓</kbd>{{ t('slash.keys.move') }}</span>
        <span><kbd>↵</kbd>{{ t('links.keys.link') }}</span>
      </p>
    </div>
  </Teleport>
</template>

<style scoped>
.link-menu {
  position: fixed;
  z-index: 46;
  display: flex;
  flex-direction: column;
  width: min(320px, calc(100 * var(--vw) - 32px));
  max-height: 340px;
  border-radius: var(--radius-card);
  background: var(--sheet);
  box-shadow: var(--shadow-float);
  font: var(--type-ui-body);
  color: var(--ink);
}
ul {
  flex: 1;
  margin: 0;
  padding: 6px;
  overflow-y: auto;
  list-style: none;
  scroll-padding-bottom: 20px;
}
[role='option'] {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 8px;
  border-radius: var(--radius-md);
  cursor: default;
}
[role='option'][aria-selected='true'] {
  background: var(--hover);
}
.icon {
  flex: none;
  color: var(--ink-muted);
}
[role='option'][aria-selected='true'] .icon {
  color: var(--ink);
}
.text {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  line-height: 1.35;
}
.text b {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 500;
}
.text small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--ink-muted);
}
.empty {
  padding: 8px;
  color: var(--ink-muted);
}
/* While rows go on below, the list fades out into the sheet above the legend. */
.keys {
  position: relative;
  padding: 6px 12px 10px;
}
.keys::before {
  content: '';
  position: absolute;
  inset: auto 0 100%;
  height: 28px;
  background: linear-gradient(to bottom, transparent, var(--sheet));
  opacity: 0;
  pointer-events: none;
  transition: opacity var(--dur-press) var(--ease);
}
.keys.fade::before {
  opacity: 1;
}
</style>
