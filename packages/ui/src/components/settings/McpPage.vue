<script setup lang="ts">
import {
  Check,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  ExternalLink,
  KeyRound,
  MoreHorizontal,
} from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import type { AgentRole } from '@shiro/core'
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend, type LocalApiClient } from '../../backend/types'
import { useAgentsStore } from '../../stores/agents'
import { useWorkspaceStore } from '../../stores/workspace'
import { useConfirm } from '../../composables/useConfirm'
import ConfirmDialog from '../base/ConfirmDialog.vue'
import InlineValue from '../base/InlineValue.vue'
import ShiroSelect from '../base/ShiroSelect.vue'
import AgentMark from './AgentMark.vue'
import CloudAgents from './CloudAgents.vue'
import {
  AGENT_TOOLS,
  SERVER_NAME,
  TOOL_NAMES,
  agoText,
  apiUrl,
  claudeCodeCommand,
  claudeDesktopConfig,
  claudeAddLink,
  claudeListed,
  cloudToolOf,
  CONNECTOR_NAME,
  cloudMcpUrl,
  codexCommand,
  codexLogin,
  geminiCommand,
  cursorConfig,
  cursorInstallLink,
  isAgentTool,
  maskKey,
  mcpUrl,
  nextName,
  vscodeCommand,
  vscodeInstallLink,
  type AgentToolId,
} from './agentTools'

// Settings › MCP: the tools a writer connects to Shiro, one Settings row each: its mark, how it
// connects and whether it is connected. A row opens in place on a numbered checklist that ends
// with "You're done." and notices the tool's first call. Two places can serve them: Shiro Cloud's
// MCP server, which a tool signs in to (OAuth, no key), and the desktop app's local server (spec
// section 13), off until the writer turns it on, where each tool gets its own key, shown only on
// this page. Where both exist, a switch picks which projects the tools should reach.
const { t, d, locale } = useI18n()
const { asking, askOpen, ask, confirmAsk } = useConfirm()
const backend = useBackend()
const agents = useAgentsStore()

/** The row open on its checklist; one at a time. */
const open = ref<AgentToolId | null>(null)
const tool = computed<AgentToolId>(() => open.value ?? AGENT_TOOLS[0])
/** Keys made on this visit, by tool. Leaving the page forgets them; Shiro keeps only hashes. */
const keys = reactive<Partial<Record<AgentToolId, { client: string; token: string }>>>({})
const reveal = ref(false)
const port = ref<number | null>(null)
const copied = ref<string | null>(null)
const now = ref(Date.now())

const portNow = computed(() => agents.local?.port ?? 7341)
/** Shiro Cloud's address for the tools: no key, the app signs in to Shiro itself. */
// Agents that come through Shiro Cloud never see an end-to-end encrypted book (docs/sync/e2e.md).
const hasSealed = computed(() => useWorkspaceStore().projects.some((p) => p.e2e))
const cloudMcp = computed(() => (backend.cloud ? cloudMcpUrl(backend.cloud.api.base) : null))
const hasLocal = computed(() => !!(backend.localApi && agents.local))
type Where = 'cloud' | 'local'
/** Cloud first for a signed-in writer, or where there is no local server (the web). */
const where = ref<Where>(
  cloudMcp.value && (backend.cloud?.state.account || !backend.localApi) ? 'cloud' : 'local',
)
const place = computed<Where>(() =>
  where.value === 'cloud' && cloudMcp.value ? 'cloud' : hasLocal.value ? 'local' : 'cloud',
)
const name = (id: AgentToolId) => (id === 'other' ? t('settings.agents.other') : TOOL_NAMES[id])
const key = computed(() => keys[tool.value])
/**
 * The local client the last step reports on: the one this page just made a key for, else the
 * tool's most recently used client, so a tool connected on an earlier visit shows as connected.
 */
const client = computed(() => {
  const clients = agents.local?.clients ?? []
  if (key.value) return clients.find((c) => c.id === key.value?.client)
  return clients
    .filter((c) => toolOf(c) === tool.value && !!c.lastUsedAt)
    .sort((a, b) => b.lastUsedAt!.localeCompare(a.lastUsedAt!))
    .at(0)
})
const url = computed(() => mcpUrl(portNow.value, key.value?.token ?? 'shiro_••••••••'))
/** On this computer, the fields wait for a key; on Shiro Cloud there is none to wait for. */
const locked = computed(() => place.value === 'local' && !key.value)
/** How a tool connects and roughly how long it takes, under its name. */
function how(id: AgentToolId) {
  const h = 'settings.agents.how'
  const cloud = place.value === 'cloud'
  const [text, mins] =
    id === 'claude-desktop'
      ? cloud
        ? [t(`${h}.button`, { name: 'Claude' }), 1]
        : [t(`${h}.file`), 3]
      : id === 'gemini'
        ? [t(`${h}.gemini`), 1]
        : id === 'cline'
          ? [t(`${h}.cline`), 2]
          : id === 'cursor' || id === 'vscode'
            ? [t(`${h}.button`, { name: name(id) }), id === 'cursor' ? 1 : 2]
            : id === 'other'
              ? [t(`${h}.any`), 2]
              : [t(`${h}.terminal`), 1]
  return `${text} · ${t(`${h}.mins`, { n: mins })}`
}

/** When the tool last called Shiro where the switch points, if it ever did. */
function lastCall(id: AgentToolId): string | null {
  const times =
    place.value === 'cloud'
      ? (agents.cloudAgents ?? []).filter((a) => cloudToolOf(a.name) === id).map((a) => a.lastUsed)
      : (agents.local?.clients ?? []).filter((c) => toolOf(c) === id).map((c) => c.lastUsedAt)
  return (
    times
      .filter((x): x is string => !!x)
      .sort()
      .at(-1) ?? null
  )
}

/**
 * On Shiro Cloud, the open row's most recently used agent: the same signal as the row's
 * "Connected …" header, so the last step never waits for a tool the header calls connected
 * (a tool added through Claude's directory, or connected before the row was opened).
 */
const cloudNow = computed(() =>
  place.value === 'cloud' && open.value
    ? (agents.cloudAgents ?? [])
        .filter((a) => cloudToolOf(a.name) === open.value && !!a.lastUsed)
        .sort((a, b) => b.lastUsed!.localeCompare(a.lastUsed!))
        .at(0)
    : undefined,
)

function toggle(id: AgentToolId) {
  open.value = open.value === id ? null : id
}

function toolOf(c: LocalApiClient): AgentToolId {
  return isAgentTool(c.tool) ? c.tool : 'other'
}

interface Field {
  id: string
  label?: string
  text: string
  /** Long text that wraps instead of scrolling. */
  block?: boolean
}
interface Step {
  /** The step's own block: the local server switch, making a key, or the last step. */
  kind?: 'server' | 'key' | 'final'
  key?: string
  bold?: string
  fields?: Field[]
  install?: { label: string; href: string }
  note?: string
  /** Text between the install button and the fields below it. */
  or?: string
  /** A second, quieter link under the step, for the less common case. */
  alt?: { text: string; label: string; href: string }
  done?: boolean
}

const S = 'settings.agents.steps'
const C = 'settings.agents.cloud'

/** What each tool needs pasted, given the address it should reach. */
function toolSteps(u: string): Step[] {
  const cloud = place.value === 'cloud'
  switch (tool.value) {
    case 'claude-code':
      return [
        {
          key: `${S}.terminal`,
          fields: [{ id: 'cmd', text: claudeCodeCommand(u) }],
          note: cloud ? t(`${C}.claudeCodeShared`) : undefined,
        },
      ]
    case 'cursor':
      return [
        {
          key: `${S}.cursorAdd`,
          bold: t('settings.agents.install'),
          install: {
            label: t('settings.agents.addTo', { name: 'Cursor' }),
            href: cursorInstallLink(u),
          },
          or: t(`${S}.cursorOr`),
          fields: [{ id: 'json', label: '~/.cursor/mcp.json', text: cursorConfig(u), block: true }],
        },
      ]
    case 'codex':
      return [
        {
          key: `${S}.terminal`,
          fields: [{ id: 'cmd', text: codexCommand(u) }],
          note: t(`${S}.codexNote`),
        },
      ]
    case 'gemini':
      return [
        {
          key: `${S}.terminal`,
          fields: [{ id: 'cmd', text: geminiCommand(u) }],
          note: t(`${S}.geminiNote`),
        },
      ]
    case 'claude-desktop':
      // The button opens Shiro's page in Claude's directory: Add there, then Connect if Claude
      // asks for it. A server the directory doesn't list gets Add custom connector filled in,
      // then Connect. The fields stay below for a writer who would rather paste them.
      if (cloud) {
        const listed = claudeListed(u)
        const add: Step = {
          key: listed ? `${C}.claudeListed` : `${C}.claudeAdd`,
          bold: t(`${C}.addLabel`),
          install: {
            label: t('settings.agents.addTo', { name: 'Claude' }),
            href: claudeAddLink(u),
          },
          or: t(listed ? `${C}.claudeListedOr` : `${C}.claudeOr`, { where: t(`${C}.where`) }),
          fields: [
            { id: 'name', label: t('settings.agents.fieldName'), text: CONNECTOR_NAME },
            { id: 'url', label: t(`${C}.url`), text: u },
          ],
          alt: {
            text: t(`${C}.claudeTeam`),
            label: t(`${C}.claudeTeamLink`),
            href: claudeAddLink(u, true),
          },
        }
        const everywhere = t(`${C}.everywhere`)
        return listed
          ? [{ ...add, note: everywhere }]
          : [add, { key: `${C}.add`, bold: t(`${C}.connectLabel`), note: everywhere }]
      }
      return [
        {
          key: `${S}.desktopOpen`,
          bold: t(`${S}.desktopWhere`),
          note: t(`${S}.desktopOlder`),
        },
        {
          key: `${S}.desktopPaste`,
          fields: [
            {
              id: 'json',
              label: 'claude_desktop_config.json',
              text: claudeDesktopConfig(u),
              block: true,
            },
          ],
          note: t(`${S}.desktopNote`),
        },
        { key: `${S}.desktopRestart` },
      ]
    case 'vscode':
      return [
        {
          key: `${S}.vscodeAdd`,
          bold: t('settings.agents.install'),
          install: {
            label: t('settings.agents.addTo', { name: 'VS Code' }),
            href: vscodeInstallLink(u),
          },
          or: t(`${S}.vscodeOr`),
          fields: [{ id: 'cmd', text: vscodeCommand(u) }],
        },
      ]
    case 'cline':
      // Cline's Remote Servers tab, in the editor; its CLI asks the same in its own words.
      return [
        {
          key: `${S}.clineAdd`,
          bold: 'Remote Servers',
          fields: [
            {
              id: 'name',
              label: t('settings.agents.fieldName'),
              text: cloud ? CONNECTOR_NAME : SERVER_NAME,
            },
            { id: 'url', label: t('settings.agents.fieldUrl'), text: u },
          ],
          note: t(`${S}.clineCli`),
        },
        {
          key: `${S}.clineType`,
          bold: 'Streamable HTTP',
          note: t(cloud ? `${S}.clineOauth` : `${S}.clineNoAuth`),
        },
      ]
    default:
      if (cloud)
        return [
          {
            key: `${C}.other`,
            fields: [
              { id: 'name', label: t('settings.agents.fieldName'), text: CONNECTOR_NAME },
              { id: 'url', label: t(`${C}.url`), text: u },
            ],
          },
        ]
      return [
        {
          key: `${S}.otherMcp`,
          fields: [
            { id: 'name', label: t('settings.agents.fieldName'), text: SERVER_NAME },
            { id: 'url', label: t('settings.agents.fieldUrl'), text: u },
          ],
        },
        {
          key: `${S}.otherApi`,
          fields: [
            { id: 'base', label: t('settings.agents.fieldBase'), text: apiUrl(portNow.value) },
            {
              id: 'curl',
              text: `curl -H "Authorization: Bearer ${key.value?.token ?? 'shiro_••••••••'}" ${apiUrl(portNow.value)}/outline`,
            },
          ],
        },
      ]
  }
}

/** On Shiro Cloud, how the tool signs in once it is added: its own step, then the browser. */
function signIn(): Step[] {
  const allow: Step =
    tool.value === 'claude-desktop'
      ? { key: `${C}.claudeAllow`, bold: t(`${C}.allowLabel`) }
      : { key: `${C}.signIn`, bold: t(`${C}.allowLabel`) }
  switch (tool.value) {
    case 'claude-code':
      return [{ key: `${C}.claudeCode`, bold: '/mcp' }, allow]
    case 'codex':
      return [{ key: `${C}.codex`, fields: [{ id: 'login', text: codexLogin() }] }, allow]
    case 'gemini':
      return [{ key: `${C}.gemini`, bold: `/mcp auth ${SERVER_NAME}` }, allow]
    case 'cursor':
      return [{ key: `${C}.cursor`, bold: t(`${C}.cursorWhere`) }, allow]
    case 'vscode':
      return [{ key: `${C}.vscode`, bold: t(`${C}.allowLabel`) }, allow]
    default:
      return [allow]
  }
}

/** Whether the open tool has called Shiro where the switch points: then every step is done. */
const connected = computed(() =>
  place.value === 'cloud' ? !!cloudNow.value : !!client.value?.lastUsedAt,
)

const steps = computed<Step[]>(() => {
  const extra: Step[] = tool.value === 'vscode' ? [{ key: `${S}.vscodeAgent`, bold: 'Agent' }] : []
  const list: Step[] =
    place.value === 'cloud'
      ? [...toolSteps(cloudMcp.value ?? ''), ...signIn(), ...extra, { kind: 'final' }]
      : [
          { kind: 'server', done: !!agents.local?.enabled && !!agents.local?.running },
          { kind: 'key', done: !!key.value },
          ...toolSteps(url.value),
          ...extra,
          { kind: 'final' },
        ]
  return connected.value ? list.map((st) => ({ ...st, done: true })) : list
})

/** The key shown as its start and end until the writer asks to see it whole. */
function shown(text: string) {
  return reveal.value || !key.value ? text : maskKey(text, key.value.token)
}

async function copy(id: string, text: string) {
  await navigator.clipboard?.writeText(text).catch(() => undefined)
  copied.value = id
  setTimeout(() => (copied.value = copied.value === id ? null : copied.value), 1500)
}

function openLink(href: string) {
  if (backend.openExternal) backend.openExternal(href)
  else window.open(href, '_blank', 'noopener')
}

async function make() {
  if (!agents.local?.enabled) return
  const id = tool.value
  const taken = agents.local?.clients.map((c) => c.name) ?? []
  const made = await agents.connect(nextName(name(id), taken), id)
  if (made) keys[id] = { client: made.id, token: made.token }
}

async function newKey(c: LocalApiClient) {
  const token = await agents.newKey(c.id)
  if (!token) return
  const id = toolOf(c)
  keys[id] = { client: c.id, token }
  open.value = id
  where.value = 'local'
  document.querySelector('[data-testid="agent-connect-card"]')?.scrollIntoView({ block: 'start' })
}

function disconnect(c: LocalApiClient) {
  for (const id of AGENT_TOOLS) if (keys[id]?.client === c.id) delete keys[id]
  void agents.disconnect(c.id)
}

/** "4 minutes ago", "yesterday", or the date once it is more than a week old. */
function ago(iso: string) {
  return agoText(iso, now.value, {
    locale: locale.value,
    justNow: t('settings.agents.justNow'),
    date: (x) => d(x, 'short'),
  })
}

// While a new key waits for its tool, ask the app every two seconds whether it has been used.
const waiting = computed(() =>
  AGENT_TOOLS.some((id) => {
    const k = keys[id]
    const c = k && agents.local?.clients.find((x) => x.id === k.client)
    return c && !c.lastUsedAt
  }),
)
// On Shiro Cloud, while a row is open and its tool has not called yet, ask every three seconds.
const cloudWaiting = computed(
  () =>
    place.value === 'cloud' && !!open.value && !!backend.cloud?.state.account && !cloudNow.value,
)
let cloudPoll: ReturnType<typeof setInterval> | undefined
watch(
  cloudWaiting,
  (w) => {
    clearInterval(cloudPoll)
    cloudPoll = w ? setInterval(() => void agents.loadCloud(), 3000) : undefined
  },
  { immediate: true },
)
let poll: ReturnType<typeof setInterval> | undefined
let tick: ReturnType<typeof setInterval> | undefined
watch(
  waiting,
  (w) => {
    clearInterval(poll)
    poll = w ? setInterval(() => void agents.load(), 2000) : undefined
  },
  { immediate: true },
)
onMounted(async () => {
  await agents.load()
  // Open on the first tool, unless one is already connected: then the list is what matters.
  if (!AGENT_TOOLS.some((id) => lastCall(id))) open.value = AGENT_TOOLS[0]
  tick = setInterval(() => (now.value = Date.now()), 30_000)
})
onBeforeUnmount(() => {
  clearInterval(cloudPoll)
  clearInterval(poll)
  clearInterval(tick)
})
</script>

<template>
  <p class="intro">{{ t('settings.agents.intro') }}</p>
  <p v-if="hasSealed" class="intro sealed-note" data-testid="mcp-sealed">
    {{ t('encryption.mcp.note') }}
  </p>

  <div class="shiro-islands">
    <section class="shiro-island connect" data-testid="agent-connect-card">
      <div class="head-row">
        <h3 class="t-section-title">{{ t('settings.agents.connectTool') }}</h3>
        <div
          v-if="cloudMcp && hasLocal"
          class="shiro-segmented small"
          role="radiogroup"
          :aria-label="t('settings.agents.where.label')"
          data-testid="mcp-where"
        >
          <button
            v-for="w in ['cloud', 'local'] as const"
            :key="w"
            type="button"
            role="radio"
            :aria-checked="place === w"
            @click="where = w"
          >
            {{ t(`settings.agents.where.${w}`) }}
          </button>
        </div>
      </div>

      <div class="rows">
        <div
          v-for="id in AGENT_TOOLS"
          :key="id"
          class="tool"
          :class="{ open: open === id }"
          :data-testid="`agent-row-${id}`"
        >
          <button
            :id="`agent-head-${id}`"
            type="button"
            class="tool-head"
            :aria-expanded="open === id"
            :aria-controls="`agent-steps-${id}`"
            @click="toggle(id)"
          >
            <span class="tile"><AgentMark :tool="id" :size="16" /></span>
            <span class="what">
              <b>{{ name(id) }}</b>
              <small>{{ how(id) }}</small>
            </span>
            <span class="state">
              <template v-if="lastCall(id)">
                <span class="ok-dot" aria-hidden="true" />
                {{ t('settings.agents.connectedAgo', { when: ago(lastCall(id)!) }) }}
              </template>
              <template v-else>{{ t('settings.agents.setUp') }}</template>
            </span>
            <ChevronRight class="chev" :size="16" :stroke-width="1.8" aria-hidden="true" />
          </button>

          <div
            v-if="open === id"
            :id="`agent-steps-${id}`"
            role="region"
            :aria-labelledby="`agent-head-${id}`"
            data-testid="agent-steps"
          >
            <ol class="steps">
              <li
                v-for="(st, i) in steps"
                :key="`${place}-${tool}-${i}`"
                :class="{ done: st.done }"
              >
                <span class="n" aria-hidden="true">
                  <Check v-if="st.done || st.kind === 'final'" :size="14" :stroke-width="2" />
                  <template v-else>{{ i + 1 }}</template>
                </span>

                <!-- On this computer: Shiro's local server, off until the writer turns it on. -->
                <div v-if="st.kind === 'server' && agents.local" class="st">
                  <div class="row">
                    <div>
                      <b>{{ t('settings.agents.local') }}</b>
                      <small>{{ t('settings.agents.localHint', { port: portNow }) }}</small>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      class="switch"
                      data-testid="local-api"
                      :aria-checked="agents.local.enabled"
                      :aria-label="t('settings.agents.local')"
                      @click="agents.setEnabled(!agents.local.enabled)"
                    />
                  </div>
                  <div
                    v-if="
                      agents.error === 'port' || (agents.local.enabled && !agents.local.running)
                    "
                    class="row warn"
                  >
                    <div>
                      <b>{{ t('settings.agents.portBusy', { port: agents.local.port }) }}</b>
                      <small>{{ t('settings.agents.portHint') }}</small>
                    </div>
                    <form class="inline" @submit.prevent="port && agents.setEnabled(true, port)">
                      <input
                        v-model.number="port"
                        type="number"
                        min="1024"
                        max="65535"
                        :aria-label="t('settings.agents.port')"
                      />
                      <button type="submit" class="action">
                        {{ t('settings.agents.usePort') }}
                      </button>
                    </form>
                  </div>
                </div>

                <!-- On this computer: a key of its own for this tool. -->
                <div v-else-if="st.kind === 'key'" class="st">
                  <template v-if="!key">
                    <p>{{ t('settings.agents.make', { name: name(tool) }) }}</p>
                    <span>
                      <button
                        type="button"
                        class="action"
                        :class="{ primary: agents.local?.enabled }"
                        :disabled="!agents.local?.enabled"
                        data-testid="agent-make-key"
                        @click="make"
                      >
                        <KeyRound :size="14" :stroke-width="1.8" aria-hidden="true" />
                        {{ t('settings.agents.makeKey') }}
                      </button>
                    </span>
                  </template>
                  <i18n-t v-else keypath="settings.agents.made" tag="p" scope="global">
                    <template #b>
                      <b>{{ t('settings.agents.madeLabel') }}</b>
                    </template>
                    <template #name>{{ client?.name ?? name(tool) }}</template>
                  </i18n-t>
                </div>

                <!-- The end of the list: what to ask, and on this computer, whether it came. -->
                <div v-else-if="st.kind === 'final'" class="st" data-testid="agent-check">
                  <i18n-t keypath="settings.agents.done" tag="p" scope="global">
                    <template #b>
                      <b>{{ t('settings.agents.doneLabel') }}</b>
                    </template>
                    <template #name>{{ name(tool) }}</template>
                  </i18n-t>
                  <template v-if="place === 'cloud'">
                    <template v-if="cloudNow">
                      <div class="ok-line">
                        <Check :size="16" :stroke-width="1.8" aria-hidden="true" />
                        <span class="grow">
                          <b>{{ t('settings.agents.connectedNow', { name: name(tool) }) }}</b>
                          · {{ ago(cloudNow.lastUsed!) }}
                        </span>
                        <ShiroSelect
                          v-if="cloudNow.scope.split(/\s+/).includes('shiro')"
                          :value="cloudNow.role === 'suggest' ? 'suggest' : 'edit'"
                          :aria-label="t('settings.agents.roleFor', { name: cloudNow.name })"
                          @change="
                            agents.setCloudAgent(cloudNow.clientId, {
                              role: $event as AgentRole,
                            })
                          "
                        >
                          <option value="edit">{{ t('settings.agents.roles.edit') }}</option>
                          <option value="suggest">
                            {{ t('settings.agents.roles.suggest') }}
                          </option>
                        </ShiroSelect>
                      </div>
                      <p class="note">{{ t('settings.agents.cloud.after') }}</p>
                    </template>
                    <p v-else-if="cloudWaiting" class="wait">
                      <span class="pulse" aria-hidden="true" />
                      {{ t('settings.agents.waiting', { name: name(tool) }) }}
                    </p>
                  </template>
                  <template v-else-if="client?.lastUsedAt">
                    <div class="ok-line">
                      <Check :size="16" :stroke-width="1.8" aria-hidden="true" />
                      <span class="grow">
                        <b>{{ t('settings.agents.connectedNow', { name: client.name }) }}</b>
                        · {{ ago(client.lastUsedAt) }}
                      </span>
                      <ShiroSelect
                        :value="client.role === 'suggest' ? 'suggest' : 'edit'"
                        :aria-label="t('settings.agents.roleFor', { name: client.name })"
                        @change="agents.setRole(client.id, $event as AgentRole)"
                      >
                        <option value="edit">{{ t('settings.agents.roles.edit') }}</option>
                        <option value="suggest">{{ t('settings.agents.roles.suggest') }}</option>
                      </ShiroSelect>
                    </div>
                    <p class="note">
                      {{
                        client.role === 'suggest'
                          ? t('settings.agents.suggestsHint')
                          : t('settings.agents.actsHint')
                      }}
                    </p>
                  </template>
                  <p v-else-if="key" class="wait">
                    <span class="pulse" aria-hidden="true" />
                    {{ t('settings.agents.waiting', { name: name(tool) }) }}
                  </p>
                </div>

                <div v-else class="st">
                  <i18n-t :keypath="st.key!" tag="p" scope="global">
                    <template #b>
                      <b>{{ st.bold }}</b>
                    </template>
                    <template #name>{{ name(tool) }}</template>
                  </i18n-t>
                  <span v-if="st.install">
                    <button
                      type="button"
                      class="action"
                      :class="{ primary: !locked }"
                      :disabled="locked"
                      :data-testid="`agent-install-${tool}`"
                      @click="openLink(st.install.href)"
                    >
                      {{ st.install.label }}
                      <ExternalLink :size="14" :stroke-width="1.8" aria-hidden="true" />
                    </button>
                  </span>
                  <p v-if="st.or" class="note">{{ st.or }}</p>
                  <div
                    v-for="f in st.fields"
                    :key="f.id"
                    class="field"
                    :class="{ off: locked }"
                    data-testid="agent-field"
                  >
                    <div class="grow">
                      <span v-if="f.label" class="lab">{{ f.label }}</span>
                      <code :class="{ block: f.block }">{{ shown(f.text) }}</code>
                    </div>
                    <button
                      v-if="place === 'local' && key && key.token && f.text.includes(key.token)"
                      type="button"
                      class="icon"
                      :aria-label="reveal ? t('settings.agents.hide') : t('settings.agents.show')"
                      :title="reveal ? t('settings.agents.hide') : t('settings.agents.show')"
                      @click="reveal = !reveal"
                    >
                      <EyeOff v-if="reveal" :size="16" :stroke-width="1.8" aria-hidden="true" />
                      <Eye v-else :size="16" :stroke-width="1.8" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      class="icon"
                      :class="{ ok: copied === `${tool}-${f.id}` }"
                      :disabled="locked"
                      :aria-label="t('settings.agents.copy')"
                      :title="
                        copied === `${tool}-${f.id}`
                          ? t('settings.agents.copied')
                          : t('settings.agents.copy')
                      "
                      :data-testid="`agent-copy-${f.id}`"
                      @click="copy(`${tool}-${f.id}`, f.text)"
                    >
                      <Check
                        v-if="copied === `${tool}-${f.id}`"
                        :size="16"
                        :stroke-width="1.8"
                        aria-hidden="true"
                      />
                      <Copy v-else :size="16" :stroke-width="1.8" aria-hidden="true" />
                    </button>
                  </div>
                  <p v-if="st.note" class="note">{{ st.note }}</p>
                  <p v-if="st.alt" class="note">
                    {{ st.alt.text }}
                    <button
                      type="button"
                      class="link"
                      :data-testid="`agent-alt-${tool}`"
                      @click="openLink(st.alt.href)"
                    >
                      {{ st.alt.label }}
                      <ExternalLink :size="12" :stroke-width="1.8" aria-hidden="true" />
                    </button>
                  </p>
                </div>
              </li>
            </ol>
          </div>
        </div>
      </div>
    </section>

    <section v-if="hasLocal && agents.local?.enabled" class="shiro-island">
      <h3 class="t-section-title">{{ t('settings.agents.clients') }}</h3>
      <p v-if="!agents.local.clients.length" class="none">{{ t('settings.agents.noClients') }}</p>
      <div v-for="c in agents.local.clients" :key="c.id" class="client" data-testid="agent-client">
        <span class="tile"><AgentMark :tool="toolOf(c)" :size="16" /></span>
        <div class="what">
          <InlineValue
            :value="c.name"
            :label="t('settings.agents.rename')"
            @save="agents.rename(c.id, $event)"
          />
          <small>
            {{
              c.lastUsedAt
                ? t('settings.agents.lastUsed', { when: ago(c.lastUsedAt) })
                : t('settings.agents.notUsed')
            }}
            · {{ t('settings.agents.since', { date: d(new Date(c.createdAt), 'short') }) }}
          </small>
        </div>
        <ShiroSelect
          :value="c.role === 'suggest' ? 'suggest' : 'edit'"
          :aria-label="t('settings.agents.roleFor', { name: c.name })"
          data-testid="agent-role"
          @change="agents.setRole(c.id, $event as AgentRole)"
        >
          <option value="edit">{{ t('settings.agents.roles.edit') }}</option>
          <option value="suggest">{{ t('settings.agents.roles.suggest') }}</option>
        </ShiroSelect>
        <DropdownMenuRoot>
          <DropdownMenuTrigger
            class="more"
            :aria-label="t('settings.agents.rowMenu', { name: c.name })"
          >
            <MoreHorizontal :size="16" :stroke-width="1.8" aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuPortal>
            <DropdownMenuContent class="shiro-menu" align="end" :side-offset="4">
              <DropdownMenuItem class="shiro-menu-item" @select="newKey(c)">
                <KeyRound :size="16" :stroke-width="1.8" aria-hidden="true" />
                {{ t('settings.agents.newKey') }}
              </DropdownMenuItem>
              <DropdownMenuSeparator class="shiro-menu-sep" />
              <DropdownMenuItem
                class="shiro-menu-item danger"
                @select="
                  ask({
                    title: t('confirm.disconnectTitle', { name: c.name }),
                    message: t('confirm.agent'),
                    action: t('confirm.disconnect'),
                    run: () => disconnect(c),
                  })
                "
              >
                {{ t('settings.agents.disconnect') }}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenuPortal>
        </DropdownMenuRoot>
      </div>
    </section>

    <CloudAgents v-if="backend.cloud?.state.account" />
  </div>

  <ConfirmDialog
    v-model:open="askOpen"
    :title="asking?.title ?? ''"
    :message="asking?.message"
    :action="asking?.action ?? ''"
    :cancel="asking?.cancel"
    danger
    @confirm="confirmAsk"
  />
  <p class="cli">{{ t('settings.agents.cli') }} <code>npx @meetshiro/cli mcp ./MyNovel</code></p>
</template>

<style scoped>
.intro,
.none {
  margin: -12px 0 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.intro + .intro {
  margin-top: 0;
}
.none {
  margin: 0 0 6px;
}
.lede {
  margin: 0 0 14px;
}
p {
  margin: 0;
}
code {
  font: 12px/1.5 var(--font-mono);
  color: var(--ink);
}

.head-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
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

/* One row per tool, like every Settings list; the open one lifts into a sheet with its steps. */
.rows {
  display: grid;
  gap: 2px;
  margin: 0 -6px;
}
.tool {
  border-radius: var(--radius-lg, 12px);
}
.tool.open {
  background: var(--sheet);
  box-shadow: var(--shadow-card);
}
.tool.open .tile {
  background: var(--sheet-sunken);
}
.tool-head {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 8px 10px 8px 6px;
  border: 0;
  border-radius: inherit;
  background: none;
  color: var(--ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.tool:not(.open) .tool-head:hover {
  background: var(--hover);
}
.tool-head .what {
  flex: 1;
  min-width: 0;
  display: grid;
}
.tool-head .what b {
  font: var(--type-ui-body-strong);
}
.tool-head .what small,
.state {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.state {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
}
.ok-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--success);
}
.chev {
  flex: none;
  color: var(--ink-faint);
  transition: rotate var(--dur-press, 0.15s) var(--ease, ease);
}
.tool.open .chev {
  rotate: 90deg;
}

/* The steps, numbered in the margin like a manuscript's lines: no circles, no thread. */
.steps {
  display: grid;
  gap: 14px;
  margin: 0;
  padding: 4px 16px 16px 6px;
  list-style: none;
}
.steps > li {
  display: grid;
  grid-template-columns: 28px minmax(0, 1fr);
  gap: 0 12px;
}
.n {
  display: flex;
  justify-content: flex-end;
  padding-top: 3px;
  color: var(--ink-faint);
  font: var(--type-mono-count);
  font-variant-numeric: tabular-nums;
  line-height: 20px;
}
.n svg {
  margin-top: 3px;
}
.done > .n {
  color: var(--success);
}
.st {
  display: grid;
  gap: 8px;
  min-width: 0;
  padding-top: 3px;
  font: var(--type-ui-body);
  color: var(--ink);
}
.st b {
  font-weight: 600;
}
/* The local server's switch sits in its step like a Settings row, without the row's gaps. */
.st .row {
  padding: 0;
}
.st .row.warn {
  padding-top: 4px;
}
.note {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
/* A quieter way in, inside a note: text that reads as a link. */
.note .link {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  color: var(--ink);
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
}

/* A value to copy: what it is, the value in mono, then show and copy. */
.field {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  padding: 6px 6px 6px 12px;
  border-radius: var(--radius-md);
  background: var(--sheet);
  box-shadow: inset 0 0 0 1px var(--field-edge);
}
.field .grow {
  flex: 1;
  min-width: 0;
}
.field .lab {
  display: block;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.field code {
  display: block;
  overflow-x: auto;
  white-space: nowrap;
  scrollbar-width: none;
}
.field code.block {
  white-space: pre-wrap;
  word-break: break-all;
}
.field.off code {
  color: var(--ink-faint);
}
.icon {
  flex: none;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink-muted);
  cursor: pointer;
}
.icon:hover:not(:disabled) {
  background: var(--hover);
  color: var(--ink);
}
.icon:disabled {
  opacity: 0.4;
  cursor: default;
}
.icon.ok {
  color: var(--success);
}

.wait {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--ink-muted);
}
.pulse {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--ink-faint);
  animation: pulse 1.4s ease-in-out infinite;
}
@keyframes pulse {
  50% {
    opacity: 0.25;
  }
}
@media (prefers-reduced-motion: reduce) {
  .pulse {
    animation: none;
  }
}
.ok-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 6px 6px 6px 10px;
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--success) 12%, transparent);
}
.ok-line > svg {
  color: var(--success);
}
.ok-line .grow {
  flex: 1;
  min-width: 0;
}

.client {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 0;
}
.what {
  flex: 1;
  min-width: 140px;
}
/* The name renames in place; at rest it reads as the row's title. */
.what :deep(.inline-value) {
  display: flex;
  align-items: flex-start;
}
.what :deep(.iv-rest) {
  min-height: 24px;
  padding: 2px 8px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font: var(--type-ui-body-strong);
}
.what small {
  display: block;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.more {
  flex: none;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
  cursor: pointer;
}
.more:hover,
.more[data-state='open'] {
  background: var(--hover);
  color: var(--ink);
}

.inline {
  display: flex;
  gap: 8px;
  align-items: center;
}
input[type='number'] {
  width: 96px;
  height: 32px;
  padding: 0 10px;
  border: 1px solid var(--field-edge);
  border-radius: var(--radius-md);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-body);
}
.cli {
  margin: 4px 0 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.action {
  gap: 6px;
}
.action.primary {
  background: var(--ink);
  color: var(--on-ink);
}
.action:disabled {
  opacity: 0.45;
  cursor: default;
}
</style>
