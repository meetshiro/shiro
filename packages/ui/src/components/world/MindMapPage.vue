<script setup lang="ts">
import {
  isPageKind,
  mindLabel,
  nodeAt,
  setIdea,
  type Entry,
  type EntryKind,
  type MindPath,
} from '@shiro/core'
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed, ref, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { entryLocked, useWorld } from '../../composables/useWorld'
import { useWorkspaceStore } from '../../stores/workspace'
import { KIND_ICONS } from './kindIcons'
import MindMapCanvas from './MindMapCanvas.vue'
import MindMapOutline from './MindMapOutline.vue'
import { useMindMap } from './useMindMap'

// A mind map page (options M1 A to M5 B): the same file as a map or as an outline, the writer's
// choice kept for every map. "Make it an entry" turns an idea into an entry it then links to.
const props = defineProps<{ entry: Entry }>()
const { t } = useI18n()
const w = useWorld()
const workspace = useWorkspaceStore()
const map = useMindMap(toRef(props, 'entry'))
const locked = computed(() => entryLocked(props.entry))

const VIEW_KEY = 'shiro.mindmap.view'
const view = ref<'map' | 'outline'>(
  (() => {
    try {
      return localStorage.getItem(VIEW_KEY) === 'outline' ? 'outline' : 'map'
    } catch {
      return 'map'
    }
  })(),
)
function setView(v: 'map' | 'outline') {
  void map.flush()
  view.value = v
  try {
    localStorage.setItem(VIEW_KEY, v)
  } catch {
    // The choice of view is a convenience of this browser.
  }
}

// ---------------------------------------------------------------- make it an entry (M4 A)

const making = ref<MindPath | null>(null)
const makingName = computed(() =>
  making.value ? mindLabel(nodeAt(map.root.value, making.value)?.text ?? '') : '',
)
const kinds = computed(() =>
  [...w.kinds.value, 'custom' as const].filter((k) => !isPageKind(k) && k !== 'source'),
)
const said = ref('')
async function makeEntry(kind: EntryKind) {
  const path = making.value
  const name = makingName.value.trim()
  making.value = null
  const world = workspace.world
  if (!path || !name || !world) return
  const e = await world.create(kind, name)
  workspace.touchWorld()
  map.set(setIdea(map.root.value, path, `[[${e.name}]]`), true)
  said.value = t('mindmap.made', { name: e.name })
}
</script>

<template>
  <div class="mm-page">
    <div class="mm-switch shiro-segmented" role="radiogroup" :aria-label="t('mindmap.view')">
      <button
        v-for="v in ['map', 'outline'] as const"
        :key="v"
        type="button"
        role="radio"
        :aria-checked="view === v"
        :class="{ on: view === v }"
        :data-testid="`mindmap-view-${v}`"
        @click="setView(v)"
      >
        {{ t(`mindmap.views.${v}`) }}
      </button>
    </div>
    <MindMapCanvas
      v-if="view === 'map'"
      :root="map.root.value"
      :folded="map.folded.value"
      :label="entry.name"
      :readonly="locked"
      @change="(r, now) => map.set(r, now)"
      @fold="map.toggleFold"
      @busy="(on) => (map.busy.value = on)"
      @make-entry="(p) => (making = p)"
    />
    <MindMapOutline
      v-else
      :root="map.root.value"
      :folded="map.folded.value"
      :label="entry.name"
      :readonly="locked"
      @change="(r, now) => map.set(r, now)"
      @fold="map.toggleFold"
      @busy="(on) => (map.busy.value = on)"
    />
    <p v-if="said" class="sr-only" role="status">{{ said }}</p>

    <DialogRoot :open="!!making" @update:open="(o) => !o && (making = null)">
      <DialogPortal>
        <DialogOverlay class="shiro-overlay" />
        <DialogContent class="shiro-dialog" data-testid="mindmap-make-entry">
          <DialogTitle class="shiro-dialog-title">{{
            t('mindmap.kindTitle', { name: makingName })
          }}</DialogTitle>
          <DialogDescription class="shiro-dialog-text">{{
            t('mindmap.kindBody')
          }}</DialogDescription>
          <div class="mm-kinds">
            <button
              v-for="k in kinds"
              :key="k"
              type="button"
              class="mm-kind"
              :data-testid="`mindmap-kind-${k}`"
              @click="makeEntry(k)"
            >
              <component :is="KIND_ICONS[k]" :size="16" :stroke-width="1.8" aria-hidden="true" />
              {{ t(`world.kind.${k}`) }}
            </button>
          </div>
          <div class="shiro-dialog-actions">
            <DialogClose class="shiro-button" type="button">{{ t('scene.cancel') }}</DialogClose>
          </div>
        </DialogContent>
      </DialogPortal>
    </DialogRoot>
  </div>
</template>

<style scoped>
.mm-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.mm-switch {
  align-self: flex-start;
}
.mm-kinds {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 4px;
  margin: 12px 0 4px;
}
.mm-kind {
  display: flex;
  align-items: center;
  gap: 8px;
  border: 0;
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink);
  font: inherit;
  font-size: 14px;
  text-align: left;
  cursor: pointer;
}
.mm-kind:hover,
.mm-kind:focus-visible {
  outline: none;
  background: var(--sheet-sunken);
}
</style>
