<script setup lang="ts">
import type { Op, Task, TaskItem } from '@shiro/ai'
import { Check, RotateCcw, X } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSkillLabels } from '../../composables/useSkillLabels'
import { useAiStore } from '../../stores/ai'
import { useShiroStore } from '../../stores/shiro'
import ChatText from './ChatText.vue'
import ShiroError from './ShiroError.vue'

// A Max task (AI System section 7, board ChatA): the plan card with its checklist ticking as Shiro
// goes, the latest checkpoint, what Shiro is working on, and the Review view, where the writer
// keeps everything, reverts one change set or rolls back to a checkpoint.
const props = defineProps<{ turnId: string; task: Task; v: number }>()
const skillLabel = useSkillLabels()
const { t, n } = useI18n()
const shiro = useShiroStore()
const ai = useAiStore()
/** Why it waits: an app that spends no extra credits does not offer to go on with them. */
const pausedKey = computed(() =>
  props.task.waitingFor !== 'credits'
    ? 'shiro.task.paused'
    : ai.spendsExtra
      ? 'shiro.task.pausedCredits'
      : 'shiro.task.pausedCreditsStore',
)

// The engine mutates the task in place: every view of it reads `v` so it follows.
const task = computed(() => {
  void props.v
  return props.task
})
const live = <T,>(f: () => T) =>
  computed(() => {
    void props.v
    return f()
  })
const reviewing = ref(false)
const adding = ref('')

const status = live(() => {
  const s = task.value.state
  if (s === 'running') return task.value.needsOk ? 'approved' : 'running'
  return s
})

function money(v: number | null, unit: Task['costUnit']) {
  if (v === null || !unit) return ''
  if (unit === 'credits') return t('shiro.task.credits', { n: n(Math.ceil(v)) }, Math.ceil(v))
  return n(v, { style: 'currency', currency: 'USD' })
}
function kTokens(v: number) {
  return v >= 1000 ? `${n(Math.round(v / 1000))}K` : n(v)
}
const estimate = live(() => {
  const e = task.value.estimate
  const parts: string[] = []
  if (task.value.costUnit !== 'credits')
    parts.push(t('shiro.task.tokens', { n: kTokens(e.inputTokens + e.outputTokens) }))
  const cost = money(e.cost, task.value.costUnit)
  if (cost) parts.push(cost)
  parts.push(t('shiro.task.minutes', { n: e.minutes }, e.minutes))
  return t('shiro.task.estimate', { what: parts.join(' · ') })
})

const current = live(() => task.value.items.find((i) => i.state === 'doing'))
/** Independent steps run side by side: how many are at work now. */
const lanes = live(() => task.value.items.filter((i) => i.state === 'doing').length)
/** Nothing in the book changed: the task closes on a report of what it found, not a review. */
const changed = live(() =>
  task.value.items.some((i) => i.changes.some((cs) => cs.opState.some((s) => s === 'applied'))),
)
const closing = live(() =>
  changed.value || (!task.value.review && task.value.chapters.length) ? 'finalReview' : 'report',
)
/** The phase a step opens, for long work: shown once, above its first step. */
function opens(it: TaskItem): string {
  const i = task.value.items.indexOf(it)
  return it.phase && it.phase !== task.value.items[i - 1]?.phase ? it.phase : ''
}
const gateItem = live(() => task.value.items.find((i) => i.id === task.value.gate))
const why = live(() => {
  if (task.value.deletes) return 'shiro.task.okDeletes'
  if (task.value.chapters.length > 1) return 'shiro.task.okChapters'
  return 'shiro.task.okPhases'
})
const limit = live(() => money(task.value.limit ?? null, task.value.costUnit))
function setLimit(e: Event) {
  const v = Number((e.target as HTMLInputElement).value)
  void shiro.setTaskLimit(props.turnId, Number.isFinite(v) && v > 0 ? v : null)
}
const lastCheckpoint = live(() =>
  [...task.value.items].reverse().find((i) => i.checkpoint && i.state === 'done'),
)

function itemNote(it: TaskItem): string {
  if (it.state === 'undone') return t('shiro.task.undone')
  if (it.state === 'doing') return it.receipts.at(-1) ?? ''
  const c = it.checkpoint
  if (!c) return ''
  if (c.words) return t('shiro.task.words', { n: n(c.words) }, c.words)
  const ops = it.changes.reduce((s, cs) => s + cs.ops.length, 0)
  return ops ? t('shiro.changes.count', { n: ops }, ops) : t('shiro.task.noChanges')
}
function checks(it: TaskItem): string {
  const f = it.checkpoint?.flags ?? 0
  return f ? t('shiro.changes.toCheck', { n: f }, f) : t('shiro.task.guardsPassed')
}
const editable = live(() => task.value.state === 'waiting' || task.value.state === 'paused')
const done = live(() => task.value.items.filter((i) => i.state === 'done').length)

function edit(it: TaskItem, e: Event) {
  void shiro.editPlan(props.turnId, { item: it.id, text: (e.target as HTMLInputElement).value })
}
function add() {
  void shiro.editPlan(props.turnId, { add: adding.value })
  adding.value = ''
}

function opText(op: Op): { old: string; new: string } | null {
  if (op.kind !== 'text') return null
  return {
    old: op.old,
    new: op.old && op.new.startsWith(op.old) ? op.new.slice(op.old.length) : op.new,
  }
}
</script>

<template>
  <section
    class="task"
    :aria-label="t('shiro.task.plan')"
    data-testid="task"
    :data-state="task.state"
  >
    <div class="card">
      <header>
        <span class="lbl">{{ t('shiro.task.plan') }}</span>
        <span class="tag" :class="status">{{ t(`shiro.task.state.${status}`) }}</span>
        <span class="spacer" />
        <span class="est">{{ estimate }}</span>
      </header>
      <h3>{{ task.goal }}</h3>
      <ChatText v-if="task.approach" class="approach" :text="task.approach" quiet />
      <ol class="items">
        <template v-for="it in task.items" :key="it.id">
          <li v-if="opens(it)" class="phase">{{ opens(it) }}</li>
          <li :data-state="it.state">
            <span class="ck" :class="it.state" aria-hidden="true"
              ><Check v-if="it.state === 'done'" :size="14" :stroke-width="1.8"
            /></span>
            <input
              v-if="editable && it.state === 'todo'"
              class="item-text"
              :value="it.text"
              :aria-label="t('shiro.task.step', { n: task.items.indexOf(it) + 1 })"
              @change="edit(it, $event)"
            />
            <span v-else class="item-text">{{ it.text }}</span>
            <span v-if="it.gate && it.state !== 'done'" class="gate">{{
              t('shiro.task.gate')
            }}</span>
            <span class="spacer" />
            <span class="note">{{ itemNote(it) }}</span>
            <button
              v-if="editable && it.state === 'todo'"
              type="button"
              class="icon"
              :aria-label="t('shiro.task.removeStep', { text: it.text })"
              @click="shiro.editPlan(turnId, { item: it.id, remove: true })"
            >
              <X :size="14" :stroke-width="1.8" />
            </button>
          </li>
        </template>
        <li :data-state="task.review ? 'done' : 'todo'">
          <span class="ck" :class="task.review ? 'done' : 'todo'" aria-hidden="true"
            ><Check v-if="task.review" :size="14" :stroke-width="1.8"
          /></span>
          <span class="item-text">{{ t(`shiro.task.${closing}`) }}</span>
          <span class="spacer" />
          <span class="note">{{
            t(closing === 'report' ? 'shiro.task.reportNote' : 'shiro.task.wholeBook')
          }}</span>
        </li>
      </ol>
      <form v-if="editable" class="add" @submit.prevent="add">
        <input
          v-model="adding"
          :placeholder="t('shiro.task.addStep')"
          :aria-label="t('shiro.task.addStep')"
        />
      </form>
      <p v-if="task.skills.length" class="meta">
        {{ t('shiro.task.skills', { names: skillLabel.titles(task.skills) }) }}
      </p>
      <p v-if="task.untouched.length" class="meta">
        {{ t('shiro.task.untouched', { names: task.untouched.join(', ') }) }}
      </p>
      <p class="meta">{{ t('shiro.task.model', { name: task.model }) }}</p>
      <label v-if="editable && task.costUnit" class="meta limit">
        {{ t(task.costUnit === 'credits' ? 'shiro.task.limitCredits' : 'shiro.task.limitUsd') }}
        <input
          type="number"
          min="0"
          :step="task.costUnit === 'credits' ? 1 : 0.01"
          :value="task.limit ?? ''"
          :placeholder="t('shiro.task.noLimit')"
          data-testid="task-limit"
          @change="setLimit"
        />
      </label>
      <p v-else-if="limit" class="meta">{{ t('shiro.task.limit', { cost: limit }) }}</p>

      <div v-if="task.state === 'waiting'" class="actions">
        <button type="button" class="primary" @click="shiro.startTask(turnId)">
          {{ t('shiro.task.start') }}
        </button>
        <button type="button" @click="shiro.stopTask(turnId)">{{ t('shiro.task.dismiss') }}</button>
        <span class="why">{{ t(why) }}</span>
      </div>
    </div>

    <div v-if="lastCheckpoint" class="card checkpoint">
      <span class="diamond" aria-hidden="true" />
      <div class="grow">
        <b>{{ t('shiro.task.checkpoint', { item: lastCheckpoint.text }) }}</b>
        <small>{{ itemNote(lastCheckpoint) }} · {{ checks(lastCheckpoint) }}</small>
        <small v-if="lastCheckpoint.checkpoint?.short?.length" class="short">{{
          t('shiro.task.short')
        }}</small>
      </div>
      <button type="button" class="line" :aria-expanded="reviewing" @click="reviewing = !reviewing">
        {{ t('shiro.task.review') }}
      </button>
    </div>

    <div v-if="task.question" class="card ask">
      <ChatText :text="task.question.text" />
      <div class="actions">
        <button
          v-for="o in task.question.options"
          :key="o"
          type="button"
          @click="shiro.answerTask(turnId, o)"
        >
          {{
            task.question.confirm
              ? t(/^(yes|oui)$/i.test(o) ? 'shiro.cards.yes' : 'shiro.cards.no')
              : o
          }}
        </button>
      </div>
    </div>

    <p v-if="task.state === 'running' && lanes > 1" class="working" role="status">
      <span class="ck doing" aria-hidden="true" />{{
        t('shiro.task.workingMany', { n: lanes }, lanes)
      }}
    </p>
    <p v-else-if="task.state === 'running' && current" class="working" role="status">
      <span class="ck doing" aria-hidden="true" />{{
        t('shiro.task.working', { item: current.text })
      }}
    </p>
    <p v-else-if="task.state === 'running'" class="working" role="status">
      <span class="ck doing" aria-hidden="true" />{{
        t(closing === 'report' ? 'shiro.task.reporting' : 'shiro.task.reviewing')
      }}
    </p>
    <div v-else-if="task.state === 'paused' && !task.question" class="paused">
      <p v-if="task.waitingFor === 'gate' && gateItem" role="status" data-testid="task-gate">
        {{ t('shiro.task.pausedGate', { item: gateItem.text }) }}
      </p>
      <p v-else-if="task.waitingFor === 'limit'" role="status" data-testid="task-at-limit">
        {{ t('shiro.task.pausedLimit', { limit }) }}
      </p>
      <p v-else role="status">
        {{
          t(pausedKey, {
            done,
            total: task.items.length,
          })
        }}
      </p>
      <div class="actions">
        <button type="button" class="primary" @click="shiro.startTask(turnId)">
          {{ t('shiro.task.resume') }}
        </button>
        <button type="button" @click="shiro.stopTask(turnId)">{{ t('shiro.task.stop') }}</button>
      </div>
    </div>
    <p v-else-if="task.state === 'stopped'" class="ended" role="status">
      {{ t('shiro.task.stopped', { done, total: task.items.length }) }}
    </p>
    <ShiroError v-else-if="task.state === 'failed'" :error="task.error ?? ''" />

    <div v-if="task.review" class="card final">
      <small>{{ t(`shiro.task.${closing}`) }}</small>
      <ChatText :text="task.review" data-testid="final-review" />
      <button
        v-if="!lastCheckpoint"
        type="button"
        class="line"
        :aria-expanded="reviewing"
        @click="reviewing = !reviewing"
      >
        {{ t('shiro.task.review') }}
      </button>
    </div>

    <section v-if="reviewing" class="card review" :aria-label="t('shiro.task.review')">
      <header>
        <b>{{ t('shiro.task.review') }}</b>
        <span class="spacer" />
        <span v-if="task.kept" class="state"
          ><Check :size="14" :stroke-width="1.8" aria-hidden="true" />{{
            t('shiro.task.kept')
          }}</span
        >
        <button
          v-else
          type="button"
          class="primary"
          :disabled="task.state === 'running'"
          @click="shiro.keepTask(turnId)"
        >
          {{ t('shiro.task.keepAll') }}
        </button>
      </header>
      <article
        v-for="it in task.items.filter((x) => x.checkpoint || x.changes.length)"
        :key="it.id"
        class="point"
        :aria-label="t('shiro.task.checkpoint', { item: it.text })"
        :data-state="it.state"
      >
        <div class="point-head">
          <b>{{ t('shiro.task.checkpoint', { item: it.text }) }}</b>
          <span class="spacer" />
          <button
            v-if="it.state === 'done' && it !== lastCheckpoint"
            type="button"
            :disabled="task.state === 'running'"
            :title="t('shiro.task.rollbackHint')"
            @click="shiro.rollback(turnId, it.id)"
          >
            <RotateCcw :size="14" :stroke-width="1.8" aria-hidden="true" />{{
              t('shiro.task.rollback')
            }}
          </button>
          <span v-else-if="it.state === 'undone'" class="state">{{ t('shiro.task.undone') }}</span>
        </div>
        <ChatText v-if="it.checkpoint" class="recap" :text="it.checkpoint.recap" quiet />
        <p v-if="it.checkpoint?.short?.length" class="short">{{ t('shiro.task.short') }}</p>
        <div v-for="cs in it.changes" :key="cs.id" class="cs" :data-state="cs.state">
          <div class="cs-head">
            <span>{{ cs.title }}</span>
            <span class="spacer" />
            <button
              v-if="cs.state === 'applied'"
              type="button"
              :disabled="task.state === 'running'"
              @click="shiro.revertTask(turnId, cs.id)"
            >
              {{ t('shiro.task.revert') }}
            </button>
            <span v-else class="state">{{ t(`shiro.changes.${cs.state}`) }}</span>
          </div>
          <template v-for="(op, oi) in cs.ops" :key="oi">
            <template v-if="opText(op)">
              <p v-if="opText(op)!.old.trim()" class="old">{{ opText(op)!.old }}</p>
              <p class="new">{{ opText(op)!.new }}</p>
            </template>
          </template>
        </div>
      </article>
    </section>
  </section>
</template>

<style scoped>
.task {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 14px;
  border-radius: var(--radius-lg);
  background: var(--sheet);
  box-shadow: var(--shadow-card);
}
header,
.point-head,
.cs-head,
.actions,
.items li {
  display: flex;
  align-items: center;
  gap: 8px;
}
.actions {
  flex-wrap: wrap;
  gap: 4px;
}
.spacer,
.grow {
  flex: 1;
}
.lbl {
  font: var(--type-ui-label);
  color: var(--ink-muted);
}
.tag {
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 8px;
  border-radius: var(--radius-pill);
  background: var(--hover);
  color: var(--ink-muted);
  font: var(--type-ui-caption);
}
.tag.approved,
.tag.running,
.tag.done {
  background: var(--ai-soft);
  color: var(--ai);
}
.tag.waiting {
  background: var(--ink);
  color: var(--on-ink);
}
.est,
.note,
.meta,
.why,
.card small {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.est {
  font-size: 12px;
  white-space: nowrap;
}
h3 {
  margin: 0;
  font: 500 16px/22px var(--font-serif);
  color: var(--ink);
}
.approach,
.meta,
.recap {
  margin: 0;
}
.items {
  margin: 0;
  padding: 0;
  list-style: none;
}
.items li {
  gap: 10px;
  padding: 5px 0;
}
.items li.phase {
  padding: 8px 0 0;
  font: var(--type-ui-label);
  color: var(--ink-muted);
}
.gate {
  flex: none;
  font: var(--type-ui-meta);
  color: var(--ai);
}
.short {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.limit {
  display: flex;
  align-items: center;
  gap: 8px;
}
.limit input {
  width: 96px;
  height: 24px;
  padding: 0 6px;
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  background: transparent;
  font: var(--type-ui-body);
  color: var(--ink);
}
.item-text {
  min-width: 0;
  font: var(--type-ui-body);
  color: var(--ink);
}
li[data-state='todo'] .item-text,
li[data-state='undone'] .item-text,
li[data-state='skipped'] .item-text {
  color: var(--ink-muted);
}
li[data-state='doing'] .item-text {
  font-weight: 600;
}
li[data-state='undone'] .item-text {
  text-decoration: line-through;
}
input.item-text,
.add input {
  flex: 1;
  height: 24px;
  padding: 0 6px;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: transparent;
  font: var(--type-ui-body);
  color: var(--ink);
}
input.item-text:hover,
input.item-text:focus,
.add input {
  border-color: var(--line);
}
.add input {
  width: 100%;
}
.note {
  text-align: right;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 55%;
}
.ck {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 16px;
  height: 16px;
  border: 1.5px solid var(--line-strong);
  border-radius: 50%;
}
.ck.done {
  border-color: var(--ai);
  background: var(--ai);
  color: var(--on-ink);
}
.ck.doing {
  border-color: var(--ai);
  border-top-color: transparent;
  animation: spin 1s linear infinite;
}
.ck.undone,
.ck.skipped {
  border-style: dashed;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .ck.doing {
    animation: none;
  }
}
.checkpoint {
  flex-direction: row;
  align-items: center;
  gap: 10px;
}
.checkpoint b {
  display: block;
  font: var(--type-ui-body-strong);
}
.diamond {
  flex: none;
  width: 10px;
  height: 10px;
  border-radius: 2px;
  background: var(--ink);
  transform: rotate(45deg);
}
button {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 28px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body-strong);
  line-height: 28px;
}
button:hover:not(:disabled) {
  background: var(--hover);
}
button:disabled {
  color: var(--ink-faint);
}
button.primary {
  background: var(--ink);
  color: var(--on-ink);
}
button.line {
  height: 26px;
  background: var(--sheet-sunken);
  font-size: 13px;
}
button.icon {
  width: 24px;
  height: 24px;
  padding: 0;
  justify-content: center;
  color: var(--ink-muted);
}
.working {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font: var(--type-ui-body-strong);
  color: var(--ai);
}
.paused p,
.ended,
.ask p,
.final p {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink);
}
.paused {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.ended {
  color: var(--ink-muted);
}
.state {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.point {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-top: 8px;
}
.point-head b {
  font: var(--type-ui-body-strong);
}
.cs {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.cs-head {
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.cs[data-state='undone'] .new {
  opacity: 0.5;
}
.old,
.new {
  margin: 0;
  font: 400 15px/22px var(--font-serif);
  white-space: pre-wrap;
}
.old {
  color: var(--ink-muted);
  text-decoration: line-through;
  text-decoration-color: var(--ink-faint);
}
.new {
  color: var(--ink);
}
</style>
