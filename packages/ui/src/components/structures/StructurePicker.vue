<script setup lang="ts">
import type { AvailableStructure, BookStructure } from '@shiro/core'
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useOpenExtras } from '../../extras/open'
import { useStructuresStore } from '../../stores/structures'
import StructureArt from './StructureArt.vue'

// The structure picker (docs/structures): every book structure the writer has, grouped by kind of
// book, each drawn in its own geometry, with its beats. Choosing one only proposes it; the page
// that opened the picker asks before changing anything.
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{
  current?: string | null
  /** The structures to choose from; the open project's when absent (New project has none open). */
  books?: (BookStructure & AvailableStructure)[]
}>()
const emit = defineEmits<{ pick: [s: BookStructure] }>()
const { t } = useI18n()
const structures = useStructuresStore()

type Book = BookStructure & AvailableStructure
const GROUPS = [
  'project',
  'skills',
  'novel',
  'memoir',
  'short-stories',
  'non-fiction',
  'plugins',
] as const
const groupOf = (s: Book): (typeof GROUPS)[number] =>
  s.where === 'project'
    ? 'project'
    : s.where === 'skill'
      ? 'skills'
      : s.where === 'plugin'
        ? 'plugins'
        : ((s.for[0] as (typeof GROUPS)[number] | undefined) ?? 'novel')
const books = computed(() => props.books ?? structures.books)
const groups = computed(() =>
  GROUPS.map((g) => ({ id: g, items: books.value.filter((s) => groupOf(s) === g) })).filter(
    (g) => g.items.length,
  ),
)
const selected = ref<string>('')
watch(open, (o) => {
  if (o) selected.value = props.current || books.value[0]?.id || ''
})
const chosen = computed(() => books.value.find((s) => s.id === selected.value) ?? null)

const openExtras = useOpenExtras()
/** More structures are found in Extras, which opens once the picker is closed. */
function findMore() {
  open.value = false
  void openExtras('structures')
}

function use() {
  if (!chosen.value) return
  emit('pick', chosen.value)
  open.value = false
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog picker" data-testid="structure-picker">
        <DialogTitle class="shiro-dialog-title">{{ t('structures.picker.title') }}</DialogTitle>
        <DialogDescription class="shiro-dialog-text">{{
          t('structures.picker.hint')
        }}</DialogDescription>
        <div class="body">
          <div class="list pane-edge-end" role="listbox" :aria-label="t('structures.picker.title')">
            <template v-for="g in groups" :key="g.id">
              <p class="group shiro-group-label">{{ t(`structures.picker.groups.${g.id}`) }}</p>
              <button
                v-for="s in g.items"
                :key="s.id"
                type="button"
                role="option"
                class="option"
                :aria-selected="s.id === selected"
                @click="selected = s.id"
                @dblclick="use"
              >
                <span>{{ s.name }}</span>
                <small>{{ t('structures.beats', s.beats.length) }}</small>
              </button>
            </template>
          </div>
          <div v-if="chosen" class="detail">
            <h3>{{ chosen.name }}</h3>
            <p v-if="chosen.by" class="by">{{ chosen.by }}</p>
            <StructureArt :structure="chosen" class="drawing" />
            <p class="parts">
              {{ chosen.parts.map((p) => p.name).join(' · ') }}
            </p>
            <ol class="beats">
              <li v-for="b in chosen.beats" :key="b.name">
                <span>{{ b.name }}</span>
                <span class="at">{{ b.at }}%</span>
              </li>
            </ol>
          </div>
        </div>
        <div class="shiro-dialog-actions">
          <button
            type="button"
            class="link find-more"
            data-testid="structure-find-more"
            @click="findMore"
          >
            {{ t('extras.moreStructures') }}
          </button>
          <DialogClose class="shiro-button" type="button">{{ t('structures.cancel') }}</DialogClose>
          <button
            class="shiro-button primary"
            type="button"
            :disabled="!chosen || chosen.id === current"
            data-testid="structure-use"
            @click="use"
          >
            {{ t('structures.picker.use', { name: chosen?.name ?? '' }) }}
          </button>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.find-more {
  margin-right: auto;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.picker {
  width: min(760px, calc(100 * var(--vw) - 32px));
}
.body {
  display: grid;
  grid-template-columns: 200px minmax(0, 1fr);
  gap: var(--space-4);
  margin-top: var(--space-4);
  min-height: 320px;
}
.list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: 420px;
  overflow-y: auto;
  padding-right: var(--space-2);
}
.group {
  margin: var(--space-3) 0 var(--space-1);
}
.group:first-child {
  margin-top: 0;
}
.option {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: var(--space-2);
  padding: 6px 8px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body);
  text-align: left;
  cursor: pointer;
}
.option small {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
  white-space: nowrap;
}
.option:hover {
  background: var(--hover);
}
.option[aria-selected='true'] {
  background: var(--sheet-sunken);
  font-weight: 600;
}
.detail {
  min-width: 0;
}
.detail h3 {
  margin: 0;
  font: var(--type-card-title);
}
.by,
.parts {
  margin: 2px 0 var(--space-2);
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.drawing {
  margin: var(--space-2) 0;
  padding: var(--space-2);
  border-radius: var(--radius-md);
  background: var(--panel);
}
.beats {
  margin: 0;
  padding: 0;
  list-style: none;
  max-height: 180px;
  overflow-y: auto;
  font: var(--type-ui-body);
}
.beats li {
  display: flex;
  justify-content: space-between;
  gap: var(--space-2);
  padding: 3px 0;
}
.at {
  font: var(--type-mono-count);
  color: var(--ink-faint);
}
@media (max-width: 620px) {
  .body {
    grid-template-columns: 1fr;
  }
  .list {
    max-height: 160px;
    background-image: none;
  }
}
</style>
