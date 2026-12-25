<script setup lang="ts">
import {
  planCanvasOrder,
  type CanvasScope,
  type CommitPlan,
  type JsonCanvas,
  type ReadingDirection,
} from '@shiro/core'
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
import { useWorkspaceStore } from '../../stores/workspace'

// Commit to manuscript: how the canvas's scene cards would reorder the book, read in rows, in
// columns or along the arrows, with the chapters that change. Nothing moves until the writer
// commits. With arrows on the canvas, reading along them is the first choice.
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{
  canvas: JsonCanvas
  scope: CanvasScope | null
  /** Whether the writer's role lets them reorder this chapter or folder, by path. */
  mayReorder: (path: string) => boolean
  /** Whether it lets them add chapters (the book's own role). */
  mayCreate: boolean
}>()
const emit = defineEmits<{ apply: [plan: CommitPlan] }>()
const { t } = useI18n()
const workspace = useWorkspaceStore()
const dir = ref<ReadingDirection>('rows')
watch(open, (o) => {
  if (o) dir.value = props.canvas.edges.length ? 'arrows' : 'rows'
})

const plan = computed<CommitPlan | null>(() => {
  void workspace.version
  return props.scope && open.value ? planCanvasOrder(props.canvas, props.scope, dir.value) : null
})
/** The chapters the commit would change that the writer may not. */
const refused = computed(() =>
  (plan.value?.folders ?? []).filter((f) => {
    const path = f.id ? workspace.vault?.node(f.id)?.path : null
    return f.id ? !path || !props.mayReorder(path) : !props.mayCreate
  }),
)
const onBoard = computed(() => new Set(plan.value?.order ?? []))
const moved = computed(() => new Set(plan.value?.moved ?? []))
function titleOf(id: string) {
  return workspace.vault?.node(id)?.title || t('write.untitled')
}
function submit() {
  if (!plan.value?.moved.length || refused.value.length) return
  open.value = false
  emit('apply', plan.value)
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog wide">
        <DialogTitle class="shiro-dialog-title">{{ t('whiteboard.commit') }}</DialogTitle>
        <p class="shiro-dialog-text">{{ t('whiteboard.commitView.intro') }}</p>
        <fieldset class="read">
          <legend class="shiro-group-label">{{ t('whiteboard.commitView.read') }}</legend>
          <label v-for="d in ['rows', 'columns', 'arrows'] as const" :key="d">
            <input v-model="dir" type="radio" name="read" :value="d" />
            {{ t(`whiteboard.commitView.${d}`) }}
          </label>
        </fieldset>
        <template v-if="plan">
          <p v-if="!plan.order.length" class="shiro-dialog-empty">
            {{ t('whiteboard.commitView.noScenes') }}
          </p>
          <p v-else-if="refused.length && plan.moved.length" class="refused" role="alert">
            {{
              t('whiteboard.commitView.notAllowed', {
                chapters: refused.map((f) => f.title).join(', '),
              })
            }}
          </p>
          <p v-if="plan.order.length && !plan.moved.length" class="shiro-dialog-empty">
            {{ t('whiteboard.commitView.none') }}
          </p>
          <template v-else-if="plan.order.length">
            <p class="summary" role="status">
              {{ t('whiteboard.commitView.moves', { n: plan.moved.length }, plan.moved.length) }}
            </p>
            <section
              v-for="(f, i) in plan.folders"
              :key="f.id ?? `new-${i}`"
              class="chapter"
              :aria-label="f.title"
            >
              <h3>
                {{ f.title }}
                <span v-if="!f.id" class="new">{{ t('whiteboard.commitView.newChapter') }}</span>
              </h3>
              <ol>
                <li
                  v-for="k in f.children"
                  :key="k"
                  :class="{ board: onBoard.has(k), moved: moved.has(k) }"
                >
                  {{ titleOf(k) }}
                </li>
              </ol>
            </section>
          </template>
        </template>
        <div class="shiro-dialog-actions">
          <DialogClose class="shiro-button" type="button">{{ t('scene.cancel') }}</DialogClose>
          <button
            type="button"
            class="shiro-button primary"
            :disabled="!plan?.moved.length || !!refused.length"
            @click="submit"
          >
            {{ t('whiteboard.commitView.apply') }}
          </button>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.refused {
  margin: 0 0 var(--space-3);
  font: var(--type-ui-body);
  color: var(--danger);
}
.wide {
  width: min(560px, calc(100 * var(--vw) - 32px));
}
.read {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 16px;
  margin: var(--space-4) 0;
  padding: 0;
  border: 0;
  font: var(--type-ui-body);
}
.read label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.summary {
  margin: 0 0 var(--space-3);
  font: var(--type-ui-body-strong);
}
.chapter h3 {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: var(--space-3) 0 4px;
  font: var(--type-ui-heading);
}
.new {
  padding: 1px 8px;
  border-radius: var(--radius-pill);
  background: var(--ai-soft);
  color: var(--ai);
  font: var(--type-ui-label);
}
ol {
  margin: 0;
  padding-left: 24px;
  font: var(--type-ui-body);
  color: var(--ink-faint);
}
li.board {
  color: var(--ink);
}
li.moved {
  font-weight: 500;
}
</style>
