<script setup lang="ts">
import {
  isDue,
  passStep,
  plainMarkdown,
  scenesInPass,
  type Comment,
  type SceneStep,
} from '@shiro/core'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAiStore } from '../../stores/ai'
import { useCommentsStore } from '../../stores/comments'
import { usePassesStore } from '../../stores/passes'
import { useWorkspaceStore } from '../../stores/workspace'

// The running pass in one scene, on the scene page: its checklist with one next step, and the
// scene's tasks. The scene is the one the caret is in, whatever the sheet shows; moving on goes
// through Write, which stays in the view it is in. Starting passes, progress over the project and
// the Worklist are in the whole project's view of the panel.
const props = defineProps<{ scene: string | null }>()
const emit = defineEmits<{ open: [id: string] }>()
const { t, d } = useI18n()
const passes = usePassesStore()
const comments = useCommentsStore()
const workspace = useWorkspaceStore()

const active = computed(() => passes.active)
const node = computed(() => {
  void workspace.version
  const n = props.scene ? workspace.vault?.node(props.scene) : null
  return n?.kind === 'scene' ? n : null
})
const inPass = computed(() => {
  void workspace.version
  const v = workspace.vault
  const p = active.value
  const s = node.value
  return !!(v && p && s && scenesInPass(v, p).some((n) => n.id === s.id))
})
const here = computed(() =>
  active.value && node.value ? passes.stepOf(node.value.id, active.value.id) : null,
)
/** The pass is reading: no ticking yet, the writer marks what to fix. */
const reading = computed(() => !!active.value && passStep(active.value) === 'read')
const tasks = computed(() =>
  comments.tasks.filter(
    (c) =>
      !c.resolved &&
      !!node.value &&
      (c.doc === node.value.id || !!c.task?.scenes?.includes(node.value.id)),
  ),
)
const today = new Date().toISOString().slice(0, 10)
const dayOf = (s: string) => d(new Date(`${s}T12:00:00`), 'short')
const sourceOf = (c: Comment) => c.task?.from ?? (c.source === 'shiro' ? 'shiro' : c.source)

// Shiro's answers to the checks here: asked for, never ticked.
const ai = useAiStore()
const answers = computed(() => (node.value ? passes.verdicts[node.value.id] : undefined))
const fresh = computed(() => !!node.value && passes.verdictsFresh(node.value.id))
const answerOf = (c: string) => answers.value?.checks[c]
const answerKey = (v: string) => (v === 'not-yet' ? 'notYet' : v)
const cost = ref('')
watch(
  () => [node.value?.id, active.value?.id],
  async () => {
    cost.value = ''
    const id = node.value?.id
    if (!id || ai.toolsOff) return
    const e = await passes.askCost(id)
    if (!e?.unit || e.cost == null) return
    const n = Math.max(1, Math.ceil(e.cost))
    cost.value =
      e.unit === 'credits' ? t('report.start.credits', { n }, n) : `$${e.cost.toFixed(2)}`
  },
  { immediate: true },
)
async function ask() {
  if (node.value) await passes.askShiro(node.value.id)
}

function tick(i: number, on: boolean) {
  if (node.value && active.value) void passes.tick(node.value.id, active.value.id, i, on)
}
/** Every scene in the pass is done or skipped: what is left is to finish it. */
const allDone = computed(() => {
  const p = active.value
  if (!p) return false
  const g = passes.progress(p)
  return g.total > 0 && g.done + g.skip === g.total
})
/** The next scene still to do after this one, then any left before it. */
const nextScene = computed(() => {
  void workspace.version
  const v = workspace.vault
  const p = active.value
  const s = node.value
  if (!v || !p || !s) return null
  const list = scenesInPass(v, p)
  const i = list.findIndex((n) => n.id === s.id)
  const todo = (n: { id: string }) => {
    const step = passes.stepOf(n.id, p.id).step
    return n.id !== s.id && step !== 'done' && step !== 'skip'
  }
  return list.slice(i + 1).find(todo) ?? list.slice(0, i).find(todo) ?? null
})
/** Sets this scene's step, then moves on: the rhythm of a pass. */
async function markAndGo(step: SceneStep) {
  const s = node.value
  const p = active.value
  if (!s || !p) return
  const next = nextScene.value
  await passes.setStep(s.id, p.id, step)
  if (next) emit('open', next.id)
}
function reopen() {
  if (node.value && active.value) void passes.setStep(node.value.id, active.value.id, 'doing')
}
function reveal(c: Comment) {
  comments.active = c.id
}
</script>

<template>
  <div v-if="active" class="scene-pass" :data-rv="active.color" data-testid="scene-pass">
    <p v-if="!node" class="muted">{{ t('revise.panel.noScene') }}</p>
    <p v-else-if="!inPass" class="muted">
      {{ t('revise.panel.notInPass', { name: active.name }) }}
    </p>
    <p v-else-if="reading" class="muted" data-testid="scene-pass-reading">
      {{ t('revise.readStep.scene') }}
    </p>
    <template v-else-if="here">
      <div v-for="(c, i) in active.checklist" :key="i" class="check-row">
        <label class="check">
          <input
            type="checkbox"
            :checked="here.checks.includes(i)"
            :aria-label="t('revise.panel.tick', { item: c })"
            @change="tick(i, ($event.target as HTMLInputElement).checked)"
          />
          <span :class="{ done: here.checks.includes(i) }">{{ c }}</span>
          <em
            v-if="answerOf(c)"
            class="verdict"
            :data-v="answerOf(c)!.verdict"
            :data-testid="`verdict-${i}`"
            >{{ t(`revise.ask.verdict.${answerKey(answerOf(c)!.verdict)}`) }}</em
          >
        </label>
        <p v-if="answerOf(c)?.why" class="why">
          <q v-if="answerOf(c)!.quote">{{ answerOf(c)!.quote }}</q> {{ answerOf(c)!.why }}
        </p>
      </div>
      <div v-if="!ai.toolsOff && active.checklist.length" class="ask">
        <span v-if="answers && !fresh" class="muted">{{ t('revise.ask.stale') }}</span>
        <button
          type="button"
          class="link"
          :disabled="!!passes.asking"
          data-testid="pass-ask-shiro"
          @click="ask"
        >
          {{
            passes.asking === node?.id
              ? t('revise.ask.asking')
              : cost
                ? t('revise.ask.buttonCost', { cost })
                : t('revise.ask.button')
          }}
        </button>
        <span class="muted">{{ t('revise.ask.never') }}</span>
      </div>
      <p v-if="allDone" class="muted" data-testid="pass-all-done">
        {{ t('revise.panel.allDone') }}
      </p>
      <div class="next">
        <button
          v-if="allDone"
          type="button"
          class="shiro-button primary"
          data-testid="pass-finish"
          @click="passes.finish(active.id)"
        >
          {{ t('revise.panel.finish') }}
        </button>
        <template v-else-if="here.step === 'done' || here.step === 'skip'">
          <span class="muted" :data-testid="`step-is-${here.step}`">{{
            t(`revise.steps.${here.step}`)
          }}</span>
          <button type="button" class="link" @click="reopen">
            {{ t('revise.panel.reopen') }}
          </button>
          <button
            v-if="nextScene"
            type="button"
            class="shiro-button"
            data-testid="pass-next"
            @click="emit('open', nextScene.id)"
          >
            {{ t('revise.panel.next') }}
          </button>
        </template>
        <template v-else>
          <button
            type="button"
            class="shiro-button primary"
            data-testid="step-done"
            @click="markAndGo('done')"
          >
            {{ nextScene ? t('revise.panel.doneNext') : t('revise.panel.doneLast') }}
          </button>
          <button type="button" class="link" data-testid="step-skip" @click="markAndGo('skip')">
            {{ t('revise.panel.skip') }}
          </button>
        </template>
      </div>
      <p class="muted" data-testid="pass-colour-note">{{ t('revise.colourNote') }}</p>
    </template>
    <div v-if="tasks.length" class="tasks">
      <p class="label">{{ t('revise.panel.tasks') }}</p>
      <button v-for="c in tasks" :key="c.id" type="button" class="task" @click="reveal(c)">
        <span>{{ plainMarkdown(c.text) }}</span>
        <span class="tmeta">
          {{ t(`worklist.from.${sourceOf(c)}`) }}
          <span v-if="c.task?.due" :class="{ late: isDue(c, today) }">{{
            t('worklist.due', { day: dayOf(c.task.due) })
          }}</span>
        </span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.scene-pass {
  --rv: var(--label-slate);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: 0 var(--space-4) var(--space-3);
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
.check-row {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.verdict {
  margin-left: auto;
  flex: none;
  padding: 1px 7px;
  border-radius: var(--radius-sm);
  font: var(--type-ui-meta);
  font-style: normal;
  font-weight: 600;
}
.verdict[data-v='holds'] {
  background: color-mix(in srgb, var(--success) 14%, var(--sheet));
  color: var(--success);
}
.verdict[data-v='shaky'] {
  background: color-mix(in srgb, var(--warning) 14%, var(--sheet));
  color: var(--warning);
}
.verdict[data-v='not-yet'] {
  background: var(--vermilion-soft);
  color: var(--vermilion-text);
}
.why {
  margin: 0 0 4px 22px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.why q {
  font-family: var(--font-serif);
  font-style: italic;
}
.ask {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--space-2);
}
.check {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  font: var(--type-ui-body);
}
.check input {
  margin-top: 3px;
  accent-color: var(--rv);
}
.check .done {
  color: var(--ink-faint);
  text-decoration: line-through;
}
.next {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
  margin-top: var(--space-1);
}
.muted {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.link:hover {
  color: var(--ink);
}
.tasks {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: var(--space-2);
}
.label {
  margin: 0;
  font: var(--type-ui-label);
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
.task {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 7px 9px;
  border: 1px solid transparent;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  color: var(--ink);
  font: var(--type-ui-body);
  text-align: left;
}
.tmeta {
  color: var(--ink-faint);
}
.late {
  color: var(--warning);
  font-weight: 500;
}
button:focus-visible,
input:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
</style>
