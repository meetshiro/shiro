<script setup lang="ts">
import { Check, MoreHorizontal } from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import { useI18n } from 'vue-i18n'
import { useProcess } from '../../composables/useProcess'
import { useProjectRole } from '../../composables/useProjectRole'

// The book's process in its drawer (docs/book, "Processes"): its path, a dot per step (filled when
// done, ringed for the next one), and Next step, which opens where the step is worked on: its note
// in Write, or the manuscript. Ticking a step done or skipping it, and stopping the process, sit
// in its menu. Started from Settings › Book; its next step also shows on the Board's line.
const { t } = useI18n()
const role = useProjectRole()
const { active, steps, next, nextNumber, doneCount, go, mark, stop } = useProcess()
</script>

<template>
  <section
    v-if="active"
    class="process"
    :aria-label="t('process.label', { name: active.def.name })"
    data-testid="book-process"
  >
    <h3 class="ghead">{{ t('process.title') }}</h3>
    <div class="head">
      <b>{{ active.def.name }}</b>
      <span class="count">{{ t('process.count', { done: doneCount, total: steps.length }) }}</span>
      <DropdownMenuRoot v-if="role.full.value">
        <DropdownMenuTrigger class="more" :aria-label="t('process.menu')">
          <MoreHorizontal :size="16" :stroke-width="1.8" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent class="shiro-menu" align="end" :side-offset="4">
            <template v-if="next">
              <DropdownMenuItem class="shiro-menu-item" @select="mark(next, 'done')">{{
                t('process.markDone', { step: next.name })
              }}</DropdownMenuItem>
              <DropdownMenuItem class="shiro-menu-item" @select="mark(next, 'skipped')">{{
                t('process.skip', { step: next.name })
              }}</DropdownMenuItem>
              <DropdownMenuSeparator class="shiro-menu-sep" />
            </template>
            <DropdownMenuItem class="shiro-menu-item" data-testid="process-stop" @select="stop">{{
              t('process.stop')
            }}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </DropdownMenuRoot>
    </div>
    <ol class="path">
      <li
        v-for="(s, i) in steps"
        :key="s.id"
        :class="[s.state, { next: next?.id === s.id }]"
        :data-step="s.id"
      >
        <button
          type="button"
          class="step"
          :title="s.name"
          :aria-label="`${i + 1}. ${s.name}: ${t(`process.states.${s.state}`)}`"
          @click="go(s)"
        >
          <span class="dot" aria-hidden="true"
            ><Check v-if="s.state === 'done'" :size="10" :stroke-width="2.4"
          /></span>
        </button>
      </li>
    </ol>
    <p v-if="next" class="next">
      <span>{{ t('process.nextIs', { n: nextNumber, step: next.name }) }}</span>
      <button
        type="button"
        class="shiro-button primary small"
        data-testid="process-next"
        @click="go(next)"
      >
        {{ t('process.next') }}
      </button>
    </p>
    <p v-else class="next done">{{ t('process.finished') }}</p>
  </section>
</template>

<style scoped>
.process {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.ghead {
  margin: 0;
  padding: var(--space-2) 0 0;
  color: var(--ink-muted);
  font: var(--type-ui-label);
  letter-spacing: 0.06em;
  text-transform: uppercase;
}
.head {
  display: flex;
  align-items: center;
  gap: 10px;
}
.head b {
  color: var(--ink);
  font-weight: 600;
}
.count {
  flex: 1;
  font: var(--type-mono-count);
  color: var(--ink-faint);
}
.more {
  display: inline-flex;
  padding: 4px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink-muted);
  cursor: pointer;
}
.more:hover {
  background: var(--hover);
}
.path {
  display: flex;
  align-items: center;
  margin: 0;
  padding: 0;
  list-style: none;
}
.path li {
  display: flex;
  align-items: center;
  flex: 1;
}
.path li:last-child {
  flex: 0;
}
/* The line from one step to the next, filled up to the last step done. */
.path li:not(:last-child)::after {
  content: '';
  flex: 1;
  height: 2px;
  margin: 0 2px;
  background: var(--line-strong);
}
.path li.done:not(:last-child)::after,
.path li.skipped:not(:last-child)::after {
  background: var(--ink-muted);
}
.step {
  display: inline-flex;
  padding: 4px;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  cursor: pointer;
}
.step:focus-visible {
  outline: 2px solid var(--focus);
}
.dot {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 14px;
  height: 14px;
  border: 2px solid var(--line-strong);
  border-radius: 50%;
  background: var(--sheet);
  color: var(--on-ink);
}
.done .dot {
  border-color: var(--ink);
  background: var(--ink);
}
.skipped .dot {
  border-style: dashed;
  border-color: var(--ink-muted);
}
.next .dot {
  border-color: var(--ink);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--ink) 12%, transparent);
}
p.next {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 0;
  color: var(--ink);
}
p.next.done {
  color: var(--ink-muted);
}
</style>
