<script setup lang="ts">
import type { AgentCall, AgentRole, ConnectedAgent } from '@shiro/core'
import { Check, X } from 'lucide-vue-next'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'
import { useConfirm } from '../../composables/useConfirm'
import { useAgentsStore } from '../../stores/agents'
import { useWorkspaceStore } from '../../stores/workspace'
import ConfirmDialog from '../base/ConfirmDialog.vue'
import ShiroSelect from '../base/ShiroSelect.vue'
import AgentMark from './AgentMark.vue'
import { agoText, cloudToolOf } from './agentTools'

// Settings › MCP, for Shiro Cloud (docs/agents/mcp.md 7.1): the agents the writer connected to
// their account over OAuth, such as Claude on the web or the phone. Each says what it may do (read
// only, or read and write), its role (it edits as the writer would and suggests a change when it
// chooses to, or it only suggests, so every change waits as a proposal), the cloud project it
// works on, and its last calls; Disconnect signs it out everywhere.
const { t, d, locale } = useI18n()
const { asking, askOpen, ask, confirmAsk } = useConfirm()
const backend = useBackend()
const agents = useAgentsStore()
const workspace = useWorkspaceStore()
const now = ref(Date.now())

/**
 * The free account's calls this month, with the day they renew (in UTC, as the server counts).
 * From 80% used, what is left and the way to the plans, which an app from a store does not sell.
 */
const free = computed(() => {
  const a = agents.allowance
  if (a?.period !== 'month') return null
  const date = d(new Date(a.renewsAt), { key: 'dayMonth', timeZone: 'UTC' })
  return {
    ...a,
    // Always the first of a month, which French writes “1er”.
    date: locale.value === 'fr' ? date.replace(/^1(?= )/, '1er') : date,
    low: a.used >= a.limit * 0.8,
  }
})

/** The writer's cloud projects, for the project an agent works on. */
const projects = computed(() => workspace.projects.filter((p) => p.storage === 'cloud'))
/** An agent's project, kept as an option even when it is not in the list (not loaded yet). */
function options(a: ConnectedAgent) {
  const list = projects.value.map((p) => ({ id: p.id, title: p.title }))
  if (a.projectId && !list.some((p) => p.id === a.projectId))
    list.push({ id: a.projectId, title: a.projectTitle ?? a.projectId })
  return list
}

function ago(iso: string) {
  return agoText(iso, now.value, {
    locale: locale.value,
    justNow: t('settings.agents.justNow'),
    date: (x) => d(x, 'short'),
  })
}

const readOnly = (a: ConnectedAgent) => !a.scope.split(/\s+/).includes('shiro')
/** A server from before roles sends none: its agents edit. */
const roleOf = (a: ConnectedAgent): AgentRole => (a.role === 'suggest' ? 'suggest' : 'edit')

function callName(c: AgentCall) {
  return c.action ? `${c.tool} ${c.action}` : c.tool
}

function disconnect(a: ConnectedAgent) {
  ask({
    title: t('confirm.disconnectTitle', { name: a.name }),
    message: t('confirm.cloudAgent'),
    action: t('confirm.disconnect'),
    run: () => void agents.disconnectCloud(a.clientId),
  })
}

let tick: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  if (!workspace.loaded) void workspace.refresh()
  tick = setInterval(() => (now.value = Date.now()), 30_000)
})
onBeforeUnmount(() => clearInterval(tick))
// Again on signing in as someone else.
watch(
  () => backend.cloud?.state.account?.id ?? null,
  () => void agents.loadCloud(),
  { immediate: true },
)
</script>

<template>
  <section class="shiro-island" data-testid="cloud-agents">
    <h3 class="t-section-title">{{ t('settings.agents.account.title') }}</h3>
    <p class="note lede">{{ t('settings.agents.account.hint') }}</p>

    <p v-if="free" class="note allowance" data-testid="agent-allowance">
      {{ t('settings.agents.account.freeCalls', { used: free.used, limit: free.limit }) }}
      {{ t('settings.agents.account.renews', { date: free.date }) }}
      <template v-if="free.low">
        <b>{{ t('settings.agents.account.callsLeft', { n: free.left }, free.left) }}</b>
        <RouterLink
          v-if="!backend.store"
          :to="{ name: 'settings', params: { section: 'plan' } }"
          class="action"
          >{{ t('settings.agents.account.seePlans') }}</RouterLink
        >
      </template>
    </p>

    <p v-if="agents.cloudError" class="warn" role="alert">
      {{ t('settings.agents.account.failed') }}
      <button type="button" class="action" @click="agents.loadCloud()">
        {{ t('settings.agents.account.retry') }}
      </button>
    </p>
    <p v-if="agents.cloudAgents && !agents.cloudAgents.length" class="none">
      {{ t('settings.agents.account.none') }}
    </p>

    <article
      v-for="a in agents.cloudAgents ?? []"
      :key="a.clientId"
      class="agent"
      data-testid="cloud-agent"
    >
      <div class="client">
        <span class="tile"><AgentMark :tool="cloudToolOf(a.name)" :size="16" /></span>
        <div class="what">
          <b>{{ a.name }}</b>
          <small>
            {{
              readOnly(a)
                ? t('settings.agents.account.scopeRead')
                : t('settings.agents.account.scopeWrite')
            }}
            ·
            {{
              a.lastUsed
                ? t('settings.agents.lastUsed', { when: ago(a.lastUsed) })
                : t('settings.agents.notUsed')
            }}
          </small>
        </div>
        <button
          type="button"
          class="action danger"
          data-testid="cloud-agent-disconnect"
          :aria-label="t('settings.agents.account.disconnectName', { name: a.name })"
          @click="disconnect(a)"
        >
          {{ t('settings.agents.disconnect') }}
        </button>
      </div>

      <div class="project">
        <span class="lab" aria-hidden="true">{{ t('settings.agents.account.project') }}</span>
        <ShiroSelect
          :value="a.projectId ?? ''"
          :aria-label="t('settings.agents.account.projectFor', { name: a.name })"
          data-testid="cloud-agent-project"
          @change="agents.setCloudAgent(a.clientId, { projectId: $event || null })"
        >
          <option value="">{{ t('settings.agents.account.firstProject') }}</option>
          <option v-for="p in options(a)" :key="p.id" :value="p.id">{{ p.title }}</option>
        </ShiroSelect>
      </div>
      <div v-if="!readOnly(a)" class="project">
        <span class="lab" aria-hidden="true">{{ t('settings.agents.account.role') }}</span>
        <ShiroSelect
          :value="roleOf(a)"
          :aria-label="t('settings.agents.roleFor', { name: a.name })"
          data-testid="cloud-agent-role"
          @change="agents.setCloudAgent(a.clientId, { role: $event as AgentRole })"
        >
          <option value="edit">{{ t('settings.agents.roles.edit') }}</option>
          <option value="suggest">{{ t('settings.agents.roles.suggest') }}</option>
        </ShiroSelect>
      </div>
      <p v-if="!readOnly(a)" class="note">
        {{
          roleOf(a) === 'suggest'
            ? t('settings.agents.suggestsHint')
            : t('settings.agents.actsHint')
        }}
      </p>

      <details class="calls">
        <summary>
          {{ t('settings.agents.account.calls', { n: a.calls.length }, a.calls.length) }}
        </summary>
        <p v-if="!a.calls.length" class="none">{{ t('settings.agents.account.noCalls') }}</p>
        <ol v-else :aria-label="t('settings.agents.account.callsOf', { name: a.name })">
          <li v-for="(c, i) in a.calls" :key="`${c.at}-${i}`" data-testid="cloud-agent-call">
            <span class="mark" :class="{ ok: c.ok, bad: !c.ok }">
              <Check v-if="c.ok" :size="14" :stroke-width="2" aria-hidden="true" />
              <X v-else :size="14" :stroke-width="2" aria-hidden="true" />
            </span>
            <code>{{ callName(c) }}</code>
            <span class="result">
              {{
                c.ok
                  ? t('settings.agents.account.ok')
                  : c.error
                    ? t('settings.agents.account.error', { error: c.error })
                    : t('settings.agents.account.failedCall')
              }}
            </span>
            <time :datetime="c.at">{{ ago(c.at) }}</time>
          </li>
        </ol>
      </details>
    </article>

    <ConfirmDialog
      v-model:open="askOpen"
      :title="asking?.title ?? ''"
      :message="asking?.message"
      :action="asking?.action ?? ''"
      :cancel="asking?.cancel"
      danger
      @confirm="confirmAsk"
    />
  </section>
</template>

<style scoped>
p {
  margin: 0;
}
.lede {
  margin: 0 0 14px;
}
.allowance {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  margin: 0 0 10px;
}
.allowance b {
  color: var(--ink);
}
.note,
.none {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.none {
  margin: 0 0 6px;
  font: var(--type-ui-body);
}
.warn {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 0 0 10px;
  font: var(--type-ui-body);
  color: var(--ink);
}
.agent {
  display: grid;
  gap: 8px;
  padding: 10px 0 14px;
}
.agent + .agent {
  border-top: 1px solid var(--line);
}
.client {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}
.tile {
  flex: none;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background: var(--sheet);
  color: var(--ink);
}
.what {
  flex: 1;
  min-width: 140px;
}
.what b {
  display: block;
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.what small {
  display: block;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.project {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding-left: 40px;
}
.project .lab {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.agent > .note {
  padding-left: 40px;
}
.calls {
  padding-left: 40px;
}
.calls summary {
  width: fit-content;
  border-radius: var(--radius-sm);
  font: var(--type-ui-body);
  color: var(--ink-muted);
  cursor: pointer;
}
.calls summary:hover {
  color: var(--ink);
}
.calls ol {
  display: grid;
  gap: 4px;
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
}
.calls li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.calls code {
  font: 12px/1.5 var(--font-mono);
  color: var(--ink);
}
.calls .result {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.mark {
  display: grid;
  place-items: center;
}
.mark.ok {
  color: var(--success);
}
.mark.bad {
  color: var(--danger);
}
.action {
  gap: 6px;
}
.action.danger {
  color: var(--danger);
}
</style>
