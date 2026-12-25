<script setup lang="ts">
import type { Op, Proposal } from '@shiro/ai'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { opScene, plain, trackedShown, unpad, useOpText } from '../../composables/changeOps'
import { useRelativeTime } from '../../composables/useRelativeTime'
import { useAgentsStore } from '../../stores/agents'
import { useShiroStore } from '../../stores/shiro'
import { useWorkspaceStore } from '../../stores/workspace'
import AgentFace from '../write/AgentFace.vue'
import { agentBrand } from '../write/agentBrand'

// What an agent suggests, or a co-author who may only suggest proposes, as a comment in Comments:
// who, the passage it is about, the change word by word, why the agent suggests it, and Apply or
// Reject for whoever may edit the book. Never in the Ask Shiro chat, which is the writer's and Shiro's. Each change waiting in the
// proposal is its own row, so one can go in and another not.
const props = defineProps<{
  proposal: Proposal
  /** The scenes the panel shows: only the proposal's changes to them, or all of them. */
  docs?: string[]
  /** Whoever reads it may apply it; otherwise it waits for someone who may. */
  canApply: boolean
}>()
const { t } = useI18n()
const ago = useRelativeTime()
const agents = useAgentsStore()
const shiro = useShiroStore()
const workspace = useWorkspaceStore()
const { opLabel, opDetail } = useOpText()

const cs = computed(() => props.proposal.change)
const sceneOf = opScene
/** The changes still waiting that belong where the panel is. */
const rows = computed(() =>
  cs.value.ops
    .map((op, i) => ({ op, i }))
    .filter(
      ({ op, i }) =>
        cs.value.opState[i] === 'waiting' &&
        (!props.docs || props.docs.includes(sceneOf(op) ?? '')),
    ),
)
const tone = computed(() => agentBrand(props.proposal.client).tone)
const many = computed(() => !props.docs || props.docs.length > 1)
const sceneTitle = (op: Op) => {
  const s = sceneOf(op)
  return s ? (workspace.vault?.node(s)?.title ?? '') : ''
}
/** The words the change is about, as the scene has them now: shown like a comment's quote. */
function quoteOf(op: Op): string {
  if (op.kind === 'text' && !op.alternative) return unpad(plain(op.old))
  if (op.kind === 'insert')
    return (
      unpad(plain(op.before))
        .split(/\n\s*\n/)
        .at(-1)
        ?.slice(-160) ?? ''
    )
  return ''
}
function reveal(op: Op) {
  const s = sceneOf(op)
  if (s) shiro.goToScene(s, quoteOf(op) || undefined)
}
const problem = computed(() =>
  agents.problem?.id === cs.value.id
    ? t(
        agents.problem.reason === 'signIn'
          ? 'shiro.agentApplySignIn'
          : agents.problem.reason === 'elsewhere'
            ? 'shiro.agentApplyElsewhere'
            : 'shiro.agentApplyFailed',
      )
    : '',
)
</script>

<template>
  <article
    v-if="rows.length"
    class="proposal"
    :data-agent="tone"
    :aria-label="t('comments.proposal.by', { name: proposal.client })"
    data-testid="proposal-comment"
  >
    <p class="who">
      <AgentFace :name="proposal.client" :size="20" />
      <b>{{ proposal.client }}</b>
      <span class="kind">{{ t('comments.proposal.kind') }}</span>
      <span class="when">{{ ago(proposal.at) }}</span>
    </p>
    <div v-for="{ op, i } in rows" :key="i" class="row" data-testid="proposal-op">
      <button v-if="quoteOf(op)" type="button" class="quote" @click="reveal(op)">
        {{ quoteOf(op) }}
      </button>
      <p v-if="many && sceneTitle(op)" class="where">{{ sceneTitle(op) }}</p>
      <p v-if="op.kind !== 'text' && op.kind !== 'insert'" class="label">{{ opLabel(op) }}</p>
      <p v-if="op.kind === 'insert'" class="change">
        <ins>{{ unpad(plain(op.text)) }}</ins>
      </p>
      <p v-else-if="op.kind === 'text'" class="change">
        <template v-for="(d, di) in trackedShown(op)" :key="di"
          ><del v-if="d.kind === 'del'">{{ d.text }}</del
          ><ins v-else-if="d.kind === 'add'">{{ d.text }}</ins
          ><span v-else>{{ d.text }}</span></template
        >
      </p>
      <p v-else-if="opDetail(op)" class="detail">{{ opDetail(op) }}</p>
      <p v-if="proposal.notes?.[i]" class="why" data-testid="proposal-why">
        {{ proposal.notes[i] }}
      </p>
      <div v-if="canApply" class="actions">
        <button
          type="button"
          class="shiro-button small quiet"
          data-testid="proposal-reject"
          @click="agents.reject(cs.id, i)"
        >
          {{ t('shiro.changes.reject') }}
        </button>
        <button
          type="button"
          class="shiro-button small primary"
          data-testid="proposal-apply"
          @click="agents.apply(cs.id, i)"
        >
          {{ t('shiro.changes.apply') }}
        </button>
      </div>
    </div>
    <p v-if="!canApply" class="waiting">{{ t('roles.waiting') }}</p>
    <p v-if="problem" class="problem" role="alert" data-testid="agent-apply-problem">
      {{ problem }}
    </p>
  </article>
</template>

<style scoped>
.proposal {
  position: relative;
  padding: 10px 12px 10px 14px;
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--agent, var(--ai)) 6%, var(--sheet-sunken));
  overflow: hidden;
}
/* The agent's colour runs down the card's edge, the way a tracked change is ruled in a margin. */
.proposal::before {
  content: '';
  position: absolute;
  inset: 0 auto 0 0;
  width: 3px;
  background: var(--agent, var(--ai));
}
.who {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0 0 8px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.who b {
  color: var(--ink);
  font-weight: 500;
}
.who .kind::before,
.who .when::before {
  content: '·';
  margin-right: 6px;
}
.row + .row {
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--line);
}
.quote {
  display: block;
  width: 100%;
  margin: 0 0 6px;
  padding: 0 0 0 8px;
  border: 0;
  border-left: 2px solid var(--line-control);
  background: none;
  text-align: left;
  font: var(--type-ui-body);
  font-style: italic;
  color: var(--ink-muted);
  cursor: pointer;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
}
.quote:hover {
  color: var(--ink);
}
.where,
.label {
  margin: 0 0 4px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.label {
  color: var(--ink);
  font-weight: 500;
}
.change {
  margin: 0;
  font-family: var(--font-serif);
  font-size: 15px;
  line-height: 1.55;
  color: var(--ink);
  white-space: pre-wrap;
}
.change del {
  color: var(--ink-muted);
  text-decoration-color: color-mix(in srgb, var(--danger) 70%, transparent);
}
.change ins {
  text-decoration: none;
  background: color-mix(in srgb, var(--agent, var(--ai)) 16%, transparent);
  border-radius: 2px;
}
.detail {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink);
  white-space: pre-wrap;
}
/* Why the agent suggests it, in its words. */
.why {
  margin: 6px 0 0;
  font: var(--type-ui-meta);
  font-style: italic;
  color: var(--ink-muted);
  white-space: pre-wrap;
}
.actions {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
  margin-top: 8px;
}
.waiting,
.problem {
  margin: 8px 0 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.problem {
  color: var(--danger);
}
</style>
