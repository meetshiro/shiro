<script setup lang="ts">
import { ArrowUpRight, Check } from 'lucide-vue-next'
import ShiroSelect from '../base/ShiroSelect.vue'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import {
  CONNECTOR_PRESETS,
  hostOf,
  presetOf,
  useConnectorsStore,
  type ConnectorAuth,
  type ConnectorPreset,
} from '../../stores/connectors'
import { useBackend } from '../../backend/types'
import { useWorkspaceStore } from '../../stores/workspace'
import ConfirmDialog from '../base/ConfirmDialog.vue'
import ConnectorLogo from './ConnectorLogo.vue'
import KeyField from './KeyField.vue'
import { useConfirm } from '../../composables/useConfirm'

// Settings, AI, Connectors (plugins spec section 8): MCP servers the chat can use. Each is off in
// every project until the writer turns it on there; its row says which host it reaches.
// Laid out as Hosted models is: one row per connector with a line on what it is for, and Add
// opens its steps under the row (what to install or sign in to, a prompt to try). Another server,
// by address or command, is the last row, as Custom endpoint is there.
const { t } = useI18n()
const { asking, askOpen, ask, confirmAsk } = useConfirm()
const route = useRoute()
const workspace = useWorkspaceStore()
const connectors = useConnectorsStore()
const backend = useBackend()

/** The row whose steps are open: a preset's id, or `custom` for another server. */
const editing = ref<ConnectorPreset['id'] | 'custom' | null>(null)
function open(url: string) {
  if (backend.openExternal) backend.openExternal(url)
  else window.open(url, '_blank', 'noopener')
}

onMounted(async () => {
  const from = route.query.from
  if (typeof from === 'string' && workspace.currentId !== from) await workspace.open(from)
  for (const c of connectors.here) void connectors.connect(c.id)
})

const projectTitle = computed(() => workspace.current?.title ?? null)
const kind = ref<'remote' | 'local'>('remote')
const name = ref('')
const url = ref('')
const command = ref('')
const auth = ref<ConnectorAuth>('none')
const token = ref('')
const adding = ref(false)
const problem = ref<string | null>(null)

const valid = computed(() =>
  kind.value === 'remote' ? /^https:\/\//.test(url.value.trim()) : !!command.value.trim(),
)

async function add() {
  if (!valid.value) return
  adding.value = true
  problem.value = null
  try {
    const parts = command.value.trim().split(/\s+/)
    await connectors.add({
      name: name.value,
      ...(kind.value === 'remote'
        ? { url: url.value }
        : { command: parts[0]!, args: parts.slice(1) }),
      auth: kind.value === 'remote' ? auth.value : 'none',
      ...(auth.value === 'token' ? { token: token.value } : {}),
    })
    name.value = url.value = command.value = token.value = ''
    auth.value = 'none'
    editing.value = null
  } catch (e) {
    problem.value = (e as Error).message
  } finally {
    adding.value = false
  }
}

// Ready-made connectors: a line on what each is for; its steps and a prompt to try open with Add.
const folders = ref<Record<string, string>>({})
const presetProblem = ref<Record<string, string>>({})
const presetBusy = ref<string | null>(null)
const presetName = (p: ConnectorPreset) => t(`settings.connectors.presets.${p.id}.title`)
const presetLocalOnly = (p: ConnectorPreset) => !!p.command && !connectors.canRunLocal

async function addPreset(p: ConnectorPreset) {
  presetBusy.value = p.id
  presetProblem.value = { ...presetProblem.value, [p.id]: '' }
  try {
    await connectors.addPreset(p, presetName(p), folders.value[p.id])
    folders.value = { ...folders.value, [p.id]: '' }
    editing.value = null
  } catch (e) {
    presetProblem.value = { ...presetProblem.value, [p.id]: (e as Error).message }
  } finally {
    presetBusy.value = null
  }
}

const isOn = (onIn: string[]) => !!workspace.currentId && onIn.includes(workspace.currentId)
</script>

<template>
  <p class="intro">{{ t('settings.connectors.intro') }}</p>

  <div class="shiro-islands">
    <section v-if="connectors.list.length" class="shiro-island">
      <h3 class="t-section-title">{{ t('settings.connectors.yours') }}</h3>
      <div v-for="c in connectors.list" :key="c.id" class="connector-row" data-testid="connector">
        <div class="line">
          <ConnectorLogo :preset="presetOf(c)?.id" />
          <div class="what">
            <b>{{ c.name }}</b>
            <small>
              {{
                c.url
                  ? t('settings.connectors.reaches', { host: hostOf(c) })
                  : t('settings.connectors.runs', { command: hostOf(c) })
              }}
              <template v-if="connectors.stateOf(c.id).status === 'ready'">
                ·
                {{ t('settings.connectors.tools', { n: connectors.stateOf(c.id).tools.length }) }}
              </template>
              <template v-else-if="connectors.stateOf(c.id).status === 'connecting'">
                · {{ t('settings.connectors.connecting') }}
              </template>
              <template v-else-if="connectors.stateOf(c.id).status === 'locked'">
                · {{ t('secrets.locked') }}
              </template>
            </small>
            <small v-if="connectors.stateOf(c.id).status === 'error'" class="error">
              {{ connectors.stateOf(c.id).error }}
            </small>
            <small v-else-if="presetOf(c)" class="try">
              {{
                t('settings.connectors.try', {
                  prompt: t(`settings.connectors.presets.${presetOf(c)!.id}.prompt`),
                })
              }}
            </small>
          </div>
          <button
            v-if="connectors.stateOf(c.id).status === 'locked'"
            type="button"
            class="action"
            @click="connectors.unlock(c.id)"
          >
            {{ t('secrets.allow') }}
          </button>
          <button
            v-if="connectors.stateOf(c.id).status === 'signin'"
            type="button"
            class="action"
            @click="connectors.signIn(c.id)"
          >
            {{ t('settings.connectors.signIn') }}
          </button>
          <button
            v-if="workspace.currentId"
            type="button"
            role="switch"
            class="switch"
            data-testid="connector-on"
            :aria-checked="isOn(c.onIn)"
            :aria-label="t('settings.connectors.onHere', { project: projectTitle })"
            @click="connectors.setOnHere(c.id, !isOn(c.onIn))"
          />
          <button
            type="button"
            class="action danger"
            @click="
              ask({
                title: t('confirm.removeTitle', { name: c.name }),
                message: t('confirm.connector'),
                action: t('confirm.remove'),
                run: () => connectors.remove(c.id),
              })
            "
          >
            {{ t('settings.connectors.remove') }}
          </button>
        </div>
      </div>
      <p class="shiro-island-hint after">
        {{
          projectTitle
            ? t('settings.connectors.onHint', { project: projectTitle })
            : t('settings.connectors.openProject')
        }}
      </p>
    </section>

    <section v-if="connectors.offered.some((o) => !o.added)" class="shiro-island">
      <h3 class="t-section-title">{{ t('settings.connectors.fromPlugins') }}</h3>
      <div
        v-for="o in connectors.offered.filter((x) => !x.added)"
        :key="`${o.plugin}/${o.def.id}`"
        class="connector-row"
      >
        <div class="line">
          <ConnectorLogo :preset="presetOf({ ...o.def, id: '' })?.id" />
          <div class="what">
            <b>{{ o.def.title }}</b>
            <small>{{
              t('settings.connectors.fromPlugin', { plugin: o.pluginName, host: hostOf(o.def) })
            }}</small>
          </div>
          <button
            type="button"
            class="action"
            :disabled="!!o.def.command && !connectors.canRunLocal"
            @click="connectors.addOffered(o.plugin, o.def)"
          >
            {{ t('settings.connectors.add') }}
          </button>
        </div>
      </div>
    </section>

    <section class="shiro-island" data-testid="connector-presets">
      <h3 class="t-section-title">{{ t('settings.connectors.presetsTitle') }}</h3>
      <p class="shiro-island-hint">{{ t('settings.connectors.presetsHint') }}</p>
      <div
        v-for="p in CONNECTOR_PRESETS"
        :key="p.id"
        class="connector-row"
        :data-testid="`connector-preset-${p.id}`"
      >
        <div class="line">
          <ConnectorLogo :preset="p.id" />
          <div class="what">
            <b>{{ presetName(p) }}</b>
            <small>{{ t(`settings.connectors.presets.${p.id}.desc`) }}</small>
          </div>
          <span v-if="presetLocalOnly(p)" class="state">
            {{ t('settings.connectors.desktopOnly') }}
          </span>
          <span v-else-if="connectors.presetAdded(p)" class="state">
            <Check class="tick" :size="14" :stroke-width="1.8" aria-hidden="true" />
            {{ t('settings.connectors.added') }}
          </span>
          <button
            v-else-if="editing !== p.id"
            type="button"
            class="action"
            :data-testid="`connector-preset-${p.id}-open`"
            :aria-label="`${t('settings.connectors.add')} ${presetName(p)}`"
            @click="editing = p.id"
          >
            {{ t('settings.connectors.add') }}
          </button>
        </div>

        <form
          v-if="editing === p.id"
          class="form"
          novalidate
          :data-testid="`connector-preset-${p.id}-form`"
          @submit.prevent="addPreset(p)"
        >
          <ol class="steps">
            <li v-if="p.needs">
              <span class="n" aria-hidden="true">1</span>
              <a :href="p.needs.url" class="out" @click.prevent="open(p.needs.url)"
                >{{ t('settings.connectors.stepInstall', { tool: p.needs.tool })
                }}<ArrowUpRight :size="14" :stroke-width="1.8" aria-hidden="true"
              /></a>
            </li>
            <li v-if="p.auth === 'oauth'">
              <span class="n" aria-hidden="true">1</span>
              {{ t('settings.connectors.stepSignIn', { name: presetName(p) }) }}
            </li>
            <li v-if="p.note">
              <span class="n" aria-hidden="true">2</span>
              {{ t(`settings.connectors.presets.${p.id}.note`) }}
            </li>
          </ol>
          <label v-if="p.folder">
            <span>{{ t('settings.connectors.folder') }}</span>
            <input
              v-model="folders[p.id]"
              placeholder="~/Research"
              autocomplete="off"
              :data-testid="`connector-preset-${p.id}-path`"
            />
          </label>
          <p class="try">
            {{
              t('settings.connectors.try', {
                prompt: t(`settings.connectors.presets.${p.id}.prompt`),
              })
            }}
          </p>
          <small v-if="presetProblem[p.id]" class="error" role="alert">
            {{ presetProblem[p.id] }}
          </small>
          <div class="buttons">
            <span class="spacer" />
            <button type="button" class="action" @click="editing = null">
              {{ t('settings.connectors.cancel') }}
            </button>
            <button
              type="submit"
              class="action primary"
              :data-testid="`connector-preset-${p.id}-add`"
              :disabled="presetBusy === p.id || (p.folder && !folders[p.id]?.trim())"
            >
              {{ t('settings.connectors.add') }}
            </button>
          </div>
        </form>
      </div>

      <div class="connector-row">
        <div class="line">
          <ConnectorLogo />
          <div class="what">
            <b>{{ t('settings.connectors.new') }}</b>
            <small>{{ t('settings.connectors.newDesc') }}</small>
          </div>
          <button
            v-if="editing !== 'custom'"
            type="button"
            class="action"
            data-testid="connector-custom"
            :aria-label="`${t('settings.connectors.add')} ${t('settings.connectors.new')}`"
            @click="editing = 'custom'"
          >
            {{ t('settings.connectors.add') }}
          </button>
        </div>
        <form
          v-if="editing === 'custom'"
          class="form"
          novalidate
          data-testid="connector-form"
          @submit.prevent="add"
        >
          <div v-if="connectors.canRunLocal" class="kinds" role="radiogroup">
            <label>
              <input v-model="kind" type="radio" value="remote" />
              {{ t('settings.connectors.remote') }}
            </label>
            <label>
              <input v-model="kind" type="radio" value="local" />
              {{ t('settings.connectors.local') }}
            </label>
          </div>
          <label>
            <span>{{ t('settings.connectors.name') }}</span>
            <input v-model="name" autocomplete="off" data-testid="connector-name" />
          </label>
          <template v-if="kind === 'remote'">
            <label>
              <span>{{ t('settings.connectors.url') }}</span>
              <input
                v-model="url"
                type="url"
                placeholder="https://"
                autocomplete="off"
                data-testid="connector-url"
              />
            </label>
            <label>
              <span>{{ t('settings.connectors.auth') }}</span>
              <ShiroSelect v-model="auth" data-testid="connector-auth">
                <option value="none">{{ t('settings.connectors.authNone') }}</option>
                <option value="token">{{ t('settings.connectors.authToken') }}</option>
                <option value="oauth">{{ t('settings.connectors.authOauth') }}</option>
              </ShiroSelect>
            </label>
            <label v-if="auth === 'token'">
              <span>{{ t('settings.connectors.token') }}</span>
              <KeyField v-model="token" placeholder="" :label="t('settings.connectors.token')" />
            </label>
          </template>
          <label v-else>
            <span>{{ t('settings.connectors.command') }}</span>
            <input v-model="command" autocomplete="off" placeholder="npx -y @example/mcp-server" />
          </label>
          <small v-if="problem" class="error" role="alert">{{ problem }}</small>
          <div class="buttons">
            <span class="spacer" />
            <button type="button" class="action" @click="editing = null">
              {{ t('settings.connectors.cancel') }}
            </button>
            <button
              type="submit"
              class="action primary"
              data-testid="connector-add"
              :disabled="!valid || adding"
            >
              {{ t('settings.connectors.add') }}
            </button>
          </div>
        </form>
      </div>
      <p class="shiro-island-hint after">{{ t('settings.connectors.safety') }}</p>
    </section>
    <ConfirmDialog
      v-model:open="askOpen"
      :title="asking?.title ?? ''"
      :message="asking?.message"
      :action="asking?.action ?? ''"
      :cancel="asking?.cancel"
      danger
      @confirm="confirmAsk"
    />
  </div>
</template>

<style scoped>
/* The rows, steps and fields of Hosted models (AiKeys.vue), so the two pages read alike. */
.intro {
  margin: -12px 0 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.connector-row {
  padding: 10px 0;
}
.line {
  display: flex;
  align-items: center;
  gap: 12px;
  color: var(--ink-muted);
}
.what {
  flex: 1;
  min-width: 0;
}
.what b {
  display: block;
  font: var(--type-ui-body);
  color: var(--ink);
}
.what small {
  display: block;
  font: var(--type-ui-meta);
  overflow-wrap: anywhere;
}
.state {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 4px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.state .tick {
  color: var(--success);
}
.try {
  margin: 0;
  font: var(--type-ui-meta);
  font-style: italic;
  color: var(--ink-muted);
}
.error {
  display: block;
  font: var(--type-ui-meta);
  color: var(--danger);
}
.after {
  margin: 4px 0 0;
}
.action:disabled {
  opacity: 0.5;
}
.action.primary {
  background: var(--ink);
  color: var(--on-ink);
}
.form {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 0 4px 28px;
}
.steps {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0 0 4px;
  padding: 0;
  list-style: none;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.steps li {
  display: flex;
  align-items: center;
  gap: 8px;
}
.steps .n {
  display: inline-grid;
  flex: none;
  place-items: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-meta);
}
.out {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--ink);
  text-decoration: underline;
  text-decoration-color: var(--line-strong);
  text-underline-offset: 3px;
}
.out:hover {
  text-decoration-color: currentColor;
}
.kinds {
  display: flex;
  gap: 16px;
  font: var(--type-ui-body);
  color: var(--ink);
}
.kinds label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.form > label {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.form input:not([type='radio']) {
  height: 32px;
  padding: 0 10px;
  border: 1px solid var(--field-edge);
  border-radius: var(--radius-md);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-body);
}
.buttons {
  display: flex;
  gap: 6px;
}
.spacer {
  flex: 1;
}
</style>
