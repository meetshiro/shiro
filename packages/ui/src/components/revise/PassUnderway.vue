<script setup lang="ts">
import {
  BOOK_ANSWERS,
  passQuestion,
  passStep,
  passWrapUp,
  scenesInPass,
  scenesMarked,
  type BookAnswer,
  type PassDef,
} from '@shiro/core'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePassChoices } from '../../composables/usePassChoices'
import { useCommentsStore } from '../../stores/comments'
import { useCommentWritersStore } from '../../stores/commentWriters'
import { usePassesStore } from '../../stores/passes'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'

// The pass under way, at the top of the Pass panel: its question and the three steps. While it
// reads: its checks about the book, answered once, and what reading has marked to fix, with Done
// reading to revise those scenes (or every scene). While it revises: how far it has got, and the
// scenes reading narrowed it to. When every scene is through: what the pass came to, and Finish.
const props = defineProps<{ pass: PassDef }>()
const emit = defineEmits<{ open: [scene: string] }>()
const { t } = useI18n()
const passes = usePassesStore()
const comments = useCommentsStore()
const writers = useCommentWritersStore()
const ui = useUiStore()
const workspace = useWorkspaceStore()
const { lang } = usePassChoices()

const step = computed(() => passStep(props.pass))
const reads = computed(() => props.pass.flow === 'read-first')
const question = computed(() => passQuestion(props.pass, lang.value))
const progress = computed(() => passes.progress(props.pass))
const through = computed(() => progress.value.total > 0 && progress.value.ratio === 1)
const shown = computed(() => (through.value ? 'finish' : step.value))

const marked = computed(() => {
  void workspace.version
  const v = workspace.vault
  return v ? scenesMarked(v, props.pass, comments.list) : []
})
const openTasks = computed(() =>
  comments.list.filter((c) => !c.resolved && c.task?.pass === props.pass.id),
)
const all = computed(() => {
  void workspace.version
  const v = workspace.vault
  return v ? scenesInPass(v, props.pass).length : 0
})
const wide = computed(() => {
  void workspace.version
  const v = workspace.vault
  const r = props.pass.readScope
  return v && r ? scenesInPass(v, { scope: r }).length : 0
})
const wrap = computed(() => {
  void workspace.version
  const v = workspace.vault
  return v ? passWrapUp(v, props.pass, comments.list) : null
})
const answerOf = (i: number) => props.pass.answers?.[i] ?? null
const answerKey = (a: BookAnswer) => (a === 'not-yet' ? 'notYet' : a)
const titleOf = (id: string) => workspace.vault?.node(id)?.title ?? id

async function doneReading(onlyMarked: boolean) {
  await passes.finishReading(props.pass.id, onlyMarked ? marked.value.map((n) => n.id) : undefined)
  const first = (onlyMarked ? marked.value[0]?.id : undefined) ?? null
  if (first) emit('open', first)
}
</script>

<template>
  <div class="underway" :data-rv="pass.color" data-testid="pass-underway">
    <div class="head">
      <p class="name"><i class="sw" aria-hidden="true" />{{ pass.name }}</p>
      <p v-if="question" class="question">{{ question }}</p>
    </div>
    <ol v-if="reads" class="steps" :aria-label="t('revise.step.label')">
      <li
        v-for="s in ['read', 'revise', 'finish'] as const"
        :key="s"
        :class="{
          on: shown === s,
          past: (s === 'read' && shown !== 'read') || (s === 'revise' && shown === 'finish'),
        }"
        :aria-current="shown === s ? 'step' : undefined"
        :data-testid="`pass-step-${s}`"
      >
        {{ t(`revise.step.${s}`) }}
      </li>
    </ol>

    <template v-if="shown === 'read'">
      <p class="hint">{{ t('revise.readStep.hint') }}</p>
      <section v-if="pass.bookChecks?.length" class="book">
        <p class="label">{{ t('revise.list.aboutBook') }}</p>
        <div v-for="(c, i) in pass.bookChecks" :key="i" class="q" :data-testid="`book-check-${i}`">
          <p class="qtext">{{ c }}</p>
          <div class="answers" role="radiogroup" :aria-label="c">
            <button
              v-for="a in BOOK_ANSWERS"
              :key="a"
              type="button"
              role="radio"
              :aria-checked="answerOf(i) === a"
              :class="{ on: answerOf(i) === a }"
              :data-testid="`book-answer-${i}-${a}`"
              @click="passes.answer(pass.id, i, answerOf(i) === a ? null : a)"
            >
              {{ t(`revise.answers.${answerKey(a)}`) }}
            </button>
          </div>
        </div>
      </section>
      <section class="marked">
        <p class="label">
          {{ t('revise.readStep.marked', { n: openTasks.length }, openTasks.length) }}
        </p>
        <p v-if="!openTasks.length" class="muted">{{ t('revise.readStep.none') }}</p>
        <button
          v-for="c in openTasks.slice(0, 8)"
          :key="c.id"
          type="button"
          class="mark"
          @click="emit('open', c.doc)"
        >
          <!-- Still a scene to fix, without the words of someone the writer blocked. -->
          <span>{{ writers.hides(c) ? t('blocking.comment') : c.text }}</span>
          <small>{{ titleOf(c.doc) }}</small>
        </button>
      </section>
      <div class="acts">
        <button
          v-if="marked.length"
          type="button"
          class="shiro-button primary"
          data-testid="reading-done"
          @click="doneReading(true)"
        >
          {{ t('revise.readStep.done', { n: marked.length }, marked.length) }}
        </button>
        <button
          type="button"
          :class="marked.length ? 'link' : 'shiro-button primary'"
          data-testid="reading-done-all"
          @click="doneReading(false)"
        >
          {{
            marked.length
              ? t('revise.readStep.doneAll', { n: all }, all)
              : t('revise.readStep.doneNothing', { n: all }, all)
          }}
        </button>
      </div>
    </template>

    <template v-else-if="shown === 'revise'">
      <div class="bar" aria-hidden="true">
        <i :style="{ width: `${Math.round(progress.ratio * 100)}%` }" class="fill" />
      </div>
      <p class="muted">
        {{
          t('revise.panel.progress', { done: progress.done + progress.skip, total: progress.total })
        }}
      </p>
      <p v-if="pass.readScope" class="muted" data-testid="pass-narrowed">
        {{ t('revise.readStep.narrowed', { n: all }, all) }}
        <button type="button" class="link" @click="passes.widen(pass.id)">
          {{ t('revise.readStep.widen', { n: wide }, wide) }}
        </button>
      </p>
      <button v-if="reads" type="button" class="link back" @click="passes.reread(pass.id)">
        {{ t('revise.readStep.back') }}
      </button>
    </template>

    <template v-else-if="wrap">
      <section class="finish" data-testid="pass-finish-card">
        <p class="ftitle">{{ t('revise.finish.title', { name: pass.name }) }}</p>
        <p class="muted">
          {{ t('revise.finish.scenes', { done: wrap.scenes.done, skip: wrap.scenes.skip }) }}
          ·
          {{ t('revise.finish.tasks', { open: wrap.tasks.open, resolved: wrap.tasks.resolved }) }}
        </p>
        <template v-if="wrap.answers.length">
          <p class="label">{{ t('revise.list.aboutBook') }}</p>
          <p v-for="(a, i) in wrap.answers" :key="i" class="ans">
            <span>{{ a.check }}</span>
            <em>{{
              a.answer ? t(`revise.answers.${answerKey(a.answer)}`) : t('revise.answers.none')
            }}</em>
          </p>
        </template>
        <div class="acts">
          <button
            type="button"
            class="shiro-button primary"
            data-testid="pass-finish"
            @click="passes.finish(pass.id)"
          >
            {{ t('revise.finish.done') }}
          </button>
          <button
            v-if="wrap.snapshot && workspace.lastScene"
            type="button"
            class="shiro-button"
            @click="ui.run('compare-pass')"
          >
            {{ t('revise.colours.compare', { name: wrap.snapshot }) }}
          </button>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.underway {
  --rv: var(--label-slate);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-3) var(--space-4);
}
[data-rv='vermilion'] {
  --rv: var(--label-vermilion);
}
[data-rv='ochre'] {
  --rv: var(--label-ochre);
}
[data-rv='moss'] {
  --rv: var(--label-moss);
}
[data-rv='indigo'] {
  --rv: var(--label-indigo);
}
[data-rv='plum'] {
  --rv: var(--label-plum);
}
.head {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.name {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font: var(--type-card-title);
}
.question {
  margin: 0;
  font-family: var(--font-serif);
  font-style: italic;
  font-size: 18px;
  line-height: 1.3;
  color: var(--ink);
}
.sw {
  flex: none;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--rv);
}
.steps {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 4px;
  margin: var(--space-1) 0 0;
  padding: 0;
  list-style: none;
}
.steps li {
  padding: 5px 8px;
  border-radius: var(--radius-sm);
  background: var(--sheet-sunken);
  color: var(--ink-muted);
  font: var(--type-ui-meta);
}
.steps li.past::after {
  content: ' ✓';
}
.steps li.on {
  background: var(--ink);
  color: var(--on-ink);
  font-weight: 600;
}
.hint,
.muted {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.hint {
  color: var(--ink-muted);
}
.label {
  margin: var(--space-2) 0 2px;
  font: var(--type-ui-label);
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
.book,
.marked,
.finish {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.q {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: var(--sheet);
}
.qtext {
  margin: 0;
  font: var(--type-ui-body);
}
.answers {
  display: inline-flex;
  align-self: flex-start;
  gap: 2px;
  padding: 2px;
  border-radius: var(--radius-sm);
  background: var(--sheet-sunken);
}
.answers button {
  padding: 3px 9px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink-muted);
  font: var(--type-ui-meta);
}
.answers button.on {
  background: var(--sheet);
  color: var(--ink);
  font-weight: 600;
  box-shadow: var(--shadow-card);
}
.mark {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 7px 9px;
  border: 0;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  color: var(--ink);
  font: var(--type-ui-body);
  text-align: left;
}
.mark small {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.mark:hover {
  background: var(--hover);
}
.acts {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
  margin-top: var(--space-2);
}
.bar {
  display: block;
  height: 6px;
  border-radius: var(--radius-pill);
  background: var(--line-strong);
  overflow: hidden;
}
.bar .fill {
  display: block;
  height: 100%;
  background: var(--rv);
}
.back {
  align-self: flex-start;
}
.ftitle {
  margin: 0;
  font: var(--type-ui-body-strong);
}
.ans {
  display: flex;
  justify-content: space-between;
  gap: var(--space-2);
  margin: 0;
  font: var(--type-ui-body);
}
.ans em {
  flex: none;
  font-style: normal;
  color: var(--ink-muted);
}
.link:hover {
  color: var(--ink);
}
button:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
</style>
