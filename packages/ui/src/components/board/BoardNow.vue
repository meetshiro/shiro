<script setup lang="ts">
import { bookNames, scenesInPass, unitWord } from '@shiro/core'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useProcess } from '../../composables/useProcess'
import { useBoardStore } from '../../stores/board'
import { usePassesStore } from '../../stores/passes'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'

// What the book is on right now, as one line at the top of the Board, and only while something
// runs: the revision pass under way, or with none, the process's next step. Everything else about
// them (every pass, the process's path, the book's progress) is in the drawer of the whole project,
// which the line opens; its button is the next step, as Write would give it.
const { t } = useI18n()
const passes = usePassesStore()
const ui = useUiStore()
const board = useBoardStore()
const workspace = useWorkspaceStore()
const router = useRouter()
const process = useProcess()

const unit = computed(() => {
  void workspace.version
  const v = workspace.vault
  return v ? bookNames(v.project, v.series).scene : unitWord(workspace.current?.type ?? 'novel')
})
const pass = computed(() => passes.active)
const progress = computed(() => (pass.value ? passes.progress(pass.value) : null))
/** Done and skipped both count as through. */
const through = computed(() => (progress.value ? progress.value.done + progress.value.skip : 0))
const pct = (x: number) => `${Math.round((x / (progress.value?.total || 1)) * 100)}%`
/** The scene to work on next: the one in progress, or the first not started. */
const nextScene = computed(() => {
  void workspace.version
  const v = workspace.vault
  const p = pass.value
  if (!v || !p) return null
  const list = scenesInPass(v, p)
  const step = (id: string) => passes.stepOf(id, p.id).step
  return list.find((n) => step(n.id) === 'doing') ?? list.find((n) => step(n.id) === 'todo') ?? null
})
const shown = computed(() => !!pass.value || !!process.next.value)

/** The line itself opens the drawer where the thing it shows lives. */
function reveal() {
  board.selected = null
  ui.openBoardSection(pass.value ? 'pass' : null)
}
function goOn() {
  const s = nextScene.value
  if (!s) return
  void router.push({
    name: 'lens',
    params: { projectId: workspace.currentId, lens: 'write' },
    query: { scene: s.id },
  })
}
</script>

<template>
  <section
    v-if="shown"
    class="now"
    :aria-label="t('revise.board.now')"
    :style="pass ? { '--rv': `var(--label-${pass.color})` } : undefined"
    data-testid="board-now"
  >
    <template v-if="pass && progress">
      <button
        type="button"
        class="what"
        :title="t('revise.board.reveal', { name: pass.name })"
        data-testid="board-now-open"
        @click="reveal"
      >
        <span class="dot" aria-hidden="true" />
        <b>{{ pass.name }}</b>
        <span class="count">{{
          t(
            `revise.board.through.${unit}`,
            { done: through, total: progress.total },
            progress.total,
          )
        }}</span>
        <span class="bar" aria-hidden="true">
          <i class="done" :style="{ width: pct(through) }" />
          <i class="doing" :style="{ width: pct(progress.doing) }" />
        </span>
      </button>
      <button
        v-if="nextScene"
        type="button"
        class="shiro-button primary small"
        data-testid="board-now-next"
        @click="goOn"
      >
        {{ t('revise.board.continue', { title: nextScene.title || t('write.untitled') }) }}
      </button>
      <button
        v-else
        type="button"
        class="shiro-button primary small"
        data-testid="board-now-finish"
        @click="passes.finish(pass.id)"
      >
        {{ t('revise.panel.finish') }}
      </button>
    </template>
    <template v-else-if="process.active.value && process.next.value">
      <button
        type="button"
        class="what"
        :title="t('revise.board.reveal', { name: process.active.value.def.name })"
        data-testid="board-now-open"
        @click="reveal"
      >
        <b>{{ process.active.value.def.name }}</b>
        <span class="count">{{
          t('process.nextIs', { n: process.nextNumber.value, step: process.next.value.name })
        }}</span>
      </button>
      <button
        type="button"
        class="shiro-button primary small"
        data-testid="board-now-next"
        @click="process.go(process.next.value)"
      >
        {{ t('process.next') }}
      </button>
    </template>
  </section>
</template>

<style scoped>
.now {
  /* Its text never widens the Board: the line takes the width it is given. */
  contain: inline-size;
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 8px 20px 0;
  padding: 6px 8px 6px 4px;
  border-radius: var(--radius-card);
  background: var(--sheet-sunken);
}
.what {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: 1;
  min-width: 0;
  padding: 4px 8px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
  font: var(--type-ui-body);
  text-align: start;
  cursor: pointer;
}
.what:hover {
  background: var(--hover);
}
.what:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
.what b {
  flex: none;
  color: var(--ink);
  font-weight: 600;
  white-space: nowrap;
}
.dot {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--rv);
}
.count {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: var(--type-mono-count);
  color: var(--ink-faint);
}
.bar {
  display: flex;
  flex: 1;
  min-width: 40px;
  max-width: 240px;
  height: 6px;
  margin-inline-start: auto;
  overflow: hidden;
  border-radius: var(--radius-pill);
  background: var(--line-strong);
}
.bar .done {
  background: var(--rv);
}
.bar .doing {
  background: color-mix(in srgb, var(--rv) 40%, var(--sheet));
}
.now > .shiro-button {
  flex: none;
  max-width: 45%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
@media (max-width: 640px) {
  .bar {
    display: none;
  }
}
</style>
